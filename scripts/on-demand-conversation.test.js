// Executes the shared service with isolated database/provider substitutes.
// No network, production data, real keys, or real model calls.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('node:crypto');
const { loadTypescriptModule: load } = require('./typescript-module-loader');
let rows, notifications, events, versions, gate, startGate, syncing, denyContact, counter, lock, resultError;
const grants = [
  { enterpriseId:'tenant-a',userId:'sales-a',suiteId:'suite',corpId:'corp-a',agentId:'agent-a',wecomUserId:'member-a' },
  { enterpriseId:'tenant-a',userId:'sales-b',suiteId:'suite',corpId:'corp-a',agentId:'agent-a',wecomUserId:'member-b' },
  { enterpriseId:'tenant-b',userId:'sales-c',suiteId:'suite',corpId:'corp-b',agentId:'agent-b',wecomUserId:'member-c' }
];
const actor = i => ({enterpriseId:grants[i].enterpriseId,userId:grants[i].userId,role:'sales'});
const input = (i=0) => ({customerId:'customer-'+i,externalUserId:'external-'+i});
const match = (r,w) => Object.entries(w).every(([k,v]) => v && typeof v==='object'
  ? ('gt' in v ? r[k]>v.gt : true) : r[k]===v);
const find = ({where}) => rows.filter(r=>match(r,where)).sort((a,b)=>(b.messageSentAt?.getTime()||0)-(a.messageSentAt?.getTime()||0)||b.createdAt-a.createdAt)[0]||null;
const ledger = {
  findFirst:async args=>find(args),
  create:async({data})=>{const row={id:'row-'+(++counter),createdAt:new Date(),updatedAt:new Date(),jobId:null,...data};rows.push(row);return {...row};},
  update:async({where,data})=>{const row=rows.find(r=>match(r,where));assert.ok(row);Object.assign(row,data,{updatedAt:new Date()});return {...row};},
  updateMany:async({where,data})=>{const selected=rows.filter(r=>match(r,where));selected.forEach(r=>Object.assign(r,data,{updatedAt:new Date()}));return {count:selected.length};},
  upsert:async({where,create})=>{const prior=find({where:where.enterpriseId_customerId_conversationScope_messageId});return prior?{...prior}:ledger.create({data:create});}
};
const prisma = {
  wecomEmployeeBinding:{findMany:async({where})=>grants.filter(g=>g.enterpriseId===where.enterpriseId&&g.userId===where.userId&&g.agentId===where.authorization.agentId)},
  customer:{findFirst:async({where})=>where.id==='forbidden'?null:{id:where.id}},
  wecomSmartReplyResult:ledger,
  wecomDataZoneNotification:{findFirst:async({where})=>notifications.filter(r=>match(r,where)).at(-1)||null},
  $queryRaw:async()=>[],
  $transaction:async fn=>{const previous=lock;let release;lock=new Promise(r=>release=r);await previous;try{return await fn(prisma);}finally{release();}}
};
const transport=load(path.resolve(__dirname,'../lib/wecom/datazone-client.ts'),{
  '@/lib/wecom/provider-client':{getCorpAccessToken:async()=> 'synthetic',WecomProviderError:class extends Error{}}
});
const {DataZoneError}=transport;
const analysis = {intent_label:'intent',judgment:'judgment',next_action:'next',risk:'risk',reply_options:['short','standard','detailed'].map(text=>({status:'ready',text,source_refs:[]}))};
const service=load(path.resolve(__dirname,'../lib/sales/current-conversation-reply.ts'),{
  '@/lib/prisma':{prisma},
  '@/lib/wecom/configuration':{configuredSuiteId:()=> 'suite'},
  '@/lib/wecom/provider-client':{getVerifiedExternalContact:async(corp,member,external)=>{events.push({kind:'verify',corp,member,external});if(denyContact)throw new DataZoneError('MEMBER_FORBIDDEN');}},
  '@/lib/wecom/secret-store':{decryptWecomCredential:value=>value},
  '@/lib/wecom/datazone-knowledge':{
    ensureDataZoneKnowledge:async(tenant,corp)=>{events.push({kind:'knowledge',tenant,corp});return {revision:versions[tenant],kbId:'kb-'+tenant,sources:[{id:'source-'+tenant,contentHash:'hash-'+tenant,normalizedText:'authorized '+tenant}]};},
    assertKnowledgeCurrent:async(tenant,version)=>assert.equal(version,versions[tenant]),
    resolveDataZoneCitations:()=>[]
  },
  '@/lib/wecom/datazone-client':{
    DataZoneError,DATAZONE_REPLY_CONTRACT:'three-strategy-v4',DATAZONE_ABILITIES:{prepare:'prepare',start:'start',result:'result'},
    assertDataZoneAvailable:async corp=>events.push({kind:'authorize',corp}),
    dataZoneConfiguration:()=>({modelAbilityId:'model-ability',modelId:'model'}),
    opaqueHash:value=>crypto.createHash('sha256').update(value).digest('hex'),
    safeDataZoneError:error=>error.code||'DATAZONE_RESULT_FAILED',
    parseAnalysis:value=>value.status==='ANALYSIS_READY'?{status:'ready',analysis:value.analysis}:value,
    parsePreparedMessages:transport.parsePreparedMessages,
    decryptDataZoneSecretKey:()=> 'synthetic-decrypted-key',
    callDataZoneProgram:async(corp,kind,body,notify)=>{
      events.push({kind,corp,body,notify});
      if(kind==='prepare'){
        if(gate)await gate();
        if(syncing){syncing--;return {status:'SYNCING'};}
        const n=notifications.find(n=>n.notifyIdCiphertext===notify);
        return {status:'KEYS_REQUIRED',messages:n.messages.map(m=>({...m}))};
      }
      if(kind==='start'){if(startGate)await startGate();return {status:'ANALYSIS_STARTED',jobid:'job-'+counter};}
      if(resultError) throw new DataZoneError(resultError);
      return {status:'ready',analysis};
    }
  }
});
function reset(){rows=[];notifications=[];events=[];versions={'tenant-a':'v-a','tenant-b':'v-b'};gate=null;startGate=null;syncing=0;denyContact=false;counter=0;lock=Promise.resolve();process.env.WECOM_DATAZONE_PILOT_JSON=JSON.stringify(grants);}
function notify(n,i=0,message=n){const g=grants[i];notifications.push({id:'notify-'+n,enterpriseId:g.enterpriseId,suiteId:g.suiteId,corpId:g.corpId,notifyIdHash:'hash-'+n,notifyIdCiphertext:'token-'+n,receivedAt:new Date(),messages:[{msgid:'msg-'+message,send_time:100+message,msgtype:1,sender_type:2,public_key_ver:1,encrypted_secret_key:'synthetic-encrypted'}]});}
const call = (i=0,extra={},signal) => service.currentConversationReply(actor(i),{...input(i),...extra},signal);
const count=kind=>events.filter(e=>e.kind===kind).length;
async function ready(i=0){assert.equal((await call(i)).status,'ANALYZING');assert.equal((await call(i)).status,'READY');}
test.beforeEach(()=>{reset();resultError=null;});

// Regression fixtures for the December 7 recovery. No Tencent/model calls.
test('same-second later arrival with a lower message ID starts a new analysis',async()=>{
 notify(1);notifications[0].messages[0].msgid='z-first';await ready();
 notify(2);notifications[1].messages=[{...notifications[0].messages[0]},{...notifications[0].messages[0],msgid:'a-next'}];
 assert.equal((await call()).status,'ANALYZING');
 assert.equal((await call()).messageId,'a-next');assert.equal(count('start'),2);
 notify(3);notifications[2].messages=notifications[1].messages.map(m=>({...m}));
 assert.equal((await call()).status,'READY');assert.equal(count('start'),2);
});
test('same-second complete burst does not generate again for an older context member',async()=>{
 notify(1);const base=notifications[0].messages[0];notifications[0].messages=[{...base,msgid:'a'},{...base,msgid:'z'}];await ready();
 notify(2);notifications[1].messages=notifications[0].messages.map(m=>({...m}));
 assert.equal((await call()).status,'READY');assert.equal(count('start'),1);
});
test('terminal model result failure is persisted and a new message can proceed',async()=>{
 notify(1);await call();resultError='DATAZONE_MODEL_RESULT_FAILED';
 await assert.rejects(()=>call(),e=>e.code==='DATAZONE_MODEL_RESULT_FAILED');
 assert.equal(rows.find(r=>r.jobId).status,'failed');
 assert.equal((await call(0,{observeOnly:true})).pending,false);
 resultError=null;notify(2);await ready();assert.equal(count('start'),2);
});
test('temporary result transport error preserves the accepted job and never restarts it',async()=>{
 notify(1);await call();const job=rows.find(r=>r.jobId);resultError='DATAZONE_HTTP_503';
 await assert.rejects(()=>call(),e=>e.code==='DATAZONE_HTTP_503');
 assert.equal(job.status,'pending');
 resultError=null;assert.equal((await call()).status,'READY');assert.equal(count('start'),1);
});

test('a lower-ID same-second message can supersede a terminally failed context',async()=>{
 notify(1);notifications[0].messages[0].msgid='z-failed';await call();resultError='DATAZONE_MODEL_RESULT_FAILED';
 await assert.rejects(()=>call(),e=>e.code==='DATAZONE_MODEL_RESULT_FAILED');resultError=null;
 notify(2);notifications[1].messages=[{...notifications[0].messages[0]},{...notifications[0].messages[0],msgid:'a-followup'}];
 assert.equal((await call()).status,'ANALYZING');assert.equal((await call()).messageId,'a-followup');assert.equal(count('start'),2);
});
test('a strictly older unseen message does not replace the latest ready reply',async()=>{
 notify(10);await ready();notify(11,0,5);
 assert.equal((await call()).messageId,'msg-10');assert.equal(count('start'),1);
});
test('A no open request creates no knowledge/prepare/AI work',()=>{notify(1);assert.deepEqual(events,[]);assert.deepEqual(rows,[]);});
test('read-only observation does not sync knowledge, prepare, or create records',async()=>{notify(1);for(let i=0;i<5;i++)assert.equal((await call(0,{observeOnly:true})).status,'OBSERVED');assert.equal(count('knowledge'),0);assert.equal(count('prepare'),0);assert.equal(count('start'),0);assert.equal(rows.length,0);});
test('B first open starts one analysis; same version is reused without prepare',async()=>{notify(1);await ready();const result=await call();assert.equal(result.reused,true);assert.equal(count('prepare'),1);assert.equal(count('start'),1);});
test('C second notification with changed message starts one next analysis',async()=>{notify(1);await ready();notify(2);await ready();assert.equal(count('start'),2);assert.equal(count('prepare'),2);});
test('new notification during an old analysis is not acknowledged by the old result',async()=>{notify(1);await call();notify(2);const pending=await call(0,{observeOnly:true});assert.equal(pending.pending,true);assert.match(pending.workKey,/^analysis:/);assert.equal((await call()).messageId,'msg-1');const next=await call(0,{observeOnly:true});assert.notEqual(next.workKey,pending.workKey);assert.equal(next.pending,false);await ready();assert.equal(count('start'),2);});
test('D five notifications coalesce into latest complete snapshot and one AI task',async()=>{for(let i=1;i<=5;i++)notify(i);await ready();assert.equal(count('start'),1);assert.equal(count('prepare'),1);assert.equal(events.find(e=>e.kind==='prepare').notify,'token-5');assert.equal(events.find(e=>e.kind==='start').body.messages[0].msgid,'msg-5');});
test('E closed request cannot start knowledge or AI work',async()=>{notify(1);const c=new AbortController();c.abort();await assert.rejects(()=>call(0,{},c.signal),e=>e.code==='DATAZONE_CONVERSATION_CLOSED');assert.equal(events.length,0);});
test('F cancellation after prepare caches encrypted envelope; reopen never re-prepares',async()=>{notify(1);const c=new AbortController();gate=async()=>c.abort();await assert.rejects(()=>call(0,{},c.signal));assert.equal(count('start'),0);gate=null;await ready();assert.equal(count('prepare'),1);assert.equal(count('start'),1);assert.equal(JSON.stringify(rows).includes('synthetic-decrypted-key'),false);});
test('native fetch cancellation does not poison the message; reopen keeps the same operation identity',async()=>{
  notify(1);const controller=new AbortController();
  const previous=process.env.WECOM_DATAZONE_CORPS_JSON;
  process.env.WECOM_DATAZONE_CORPS_JSON=JSON.stringify({synthetic:{programId:'synthetic',modelAbilityId:'synthetic',privateKeys:{1:'synthetic'}}});
  try {
    startGate=()=>transport.callDataZoneProgram('synthetic','start',{},'',async(_url,options)=>{
      controller.abort();return fetch('data:application/json,{}',{signal:options.signal});
    },controller.signal);
    await assert.rejects(()=>call(0,{},controller.signal),error=>error.code==='DATAZONE_CONVERSATION_CLOSED');
    const queued=rows.find(row=>row.status==='queued');assert.ok(queued);
    assert.equal(rows.some(row=>row.status==='failed'),false);
    startGate=null;await ready();
    assert.equal(count('prepare'),1);
    const attempts=events.filter(event=>event.kind==='start');
    assert.equal(attempts.length,2);
    assert.ok(attempts.every(event=>event.body.operation_id===queued.id));
    assert.equal(rows.filter(row=>row.status==='ready').length,1);
  } finally {
    if(previous===undefined)delete process.env.WECOM_DATAZONE_CORPS_JSON;
    else process.env.WECOM_DATAZONE_CORPS_JSON=previous;
  }
});
test('G duplicate notify and distinct notify with unchanged message never duplicate AI',async()=>{notify(1);await ready();await call();notify(2,0,1);assert.equal((await call()).status,'READY');assert.equal(count('start'),1);assert.equal(count('prepare'),2);await call();assert.equal(count('prepare'),2);});
test('concurrent requests serialize prepare across tabs/process claims',async()=>{notify(1);let release,entered;const reached=new Promise(r=>entered=r);gate=()=>{entered();return new Promise(r=>release=r);};const first=call();await reached;assert.equal((await call()).status,'ANALYZING');assert.equal(count('prepare'),1);release();await first;assert.equal(count('start'),1);});
test('SYNCING resumes existing scan without starting premature AI',async()=>{notify(1);syncing=1;assert.equal((await call()).status,'ANALYZING');assert.equal(count('start'),0);await ready();assert.equal(count('start'),1);assert.equal(rows.filter(r=>r.conversationScope.startsWith('prepare:')).length,1);});
test('multi-tenant, multi-member and knowledge snapshots remain separate',async()=>{notify(1,0);notify(2,2);await ready(0);await ready(1);await ready(2);const starts=events.filter(e=>e.kind==='start');assert.equal(starts.length,3);assert.equal(new Set(starts.map(e=>e.body.member_userid)).size,3);for(const e of starts){const tenant=e.corp==='corp-a'?'tenant-a':'tenant-b';assert.equal(e.body.knowledge_revision,versions[tenant]);assert.equal(e.body.knowledge_base_id,'kb-'+tenant);assert.ok(e.body.source_documents.every(s=>s.source_id==='source-'+tenant&&s.content_hash==='hash-'+tenant));}assert.equal(new Set(rows.filter(r=>r.jobId).map(r=>r.conversationScope)).size,3);});
test('ungranted enterprise/member/admin rejected before provider reads',async()=>{for(const a of [{...actor(0),enterpriseId:'other'},{...actor(0),userId:'other'},{...actor(0),role:'admin'}])await assert.rejects(()=>service.currentConversationReply(a,input()),e=>e.status===403);assert.equal(events.length,0);});
test('duplicate or malformed grants fail closed; legacy single grant stays valid',async()=>{for(const value of [[],[grants[0],grants[0]],[grants[0],{}]]){process.env.WECOM_DATAZONE_PILOT_JSON=JSON.stringify(value);await assert.rejects(()=>call(),e=>e.status===403);}process.env.WECOM_DATAZONE_PILOT_JSON=JSON.stringify(grants[0]);notify(1);await ready();});
test('provider customer relationship denies observation and analysis',async()=>{notify(1);denyContact=true;await assert.rejects(()=>call(0,{observeOnly:true}));await assert.rejects(()=>call());assert.equal(count('prepare'),0);assert.equal(count('knowledge'),0);});
test('stale knowledge result fails closed rather than reusing a wrong hash/version',async()=>{notify(1);await ready();versions['tenant-a']='v-new';await assert.rejects(()=>call(),e=>e.code==='DATAZONE_KNOWLEDGE_REVISION_CHANGED');assert.equal(count('start'),1);});
test('closing while knowledge status resolves prevents media upload and further synchronization',async()=>{
  const controller=new AbortController();let uploads=0,calls=0;
  const text='synthetic approved knowledge';
  const knowledge=load(path.resolve(__dirname,'../lib/wecom/datazone-knowledge.ts'),{
    '@/lib/prisma':{prisma:{knowledgeSource:{findMany:async()=>[{id:'source',enterpriseId:'tenant-a',name:'approved',type:'text',normalizedText:text,contentHash:crypto.createHash('sha256').update(text).digest('hex'),updatedAt:new Date()}]}}},
    '@/lib/knowledge/knowledge-mvp':{knowledgeMvpEnabled:()=>true},
    '@/lib/wecom/provider-client':{getCorpAccessToken:async()=>{uploads++;throw Error('Upload must not start');}},
    '@/lib/wecom/datazone-client':{DataZoneError,DATAZONE_ABILITIES:{knowledge:'knowledge'},callDataZoneProgram:async()=>{calls++;controller.abort();return {status:'KNOWLEDGE_UPLOAD_REQUIRED'};}}
  });
  await assert.rejects(()=>knowledge.ensureDataZoneKnowledge('tenant-a','corp-a',controller.signal),e=>e.code==='DATAZONE_CONVERSATION_CLOSED');
  assert.equal(calls,1);assert.equal(uploads,0);
});
