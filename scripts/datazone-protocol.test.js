const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('node:crypto');
const { loadTypescriptModule } = require('./typescript-module-loader');
const file = p => path.resolve(__dirname, '..', p);
const xml = (corp = 'corp-a', extra = '') => `<xml><ToUserName><![CDATA[${corp}]]></ToUserName><FromUserName>sys</FromUserName><MsgType>event</MsgType><Event>program_notify</Event><CreateTime>${Math.floor(Date.now()/1000)}</CreateTime><NotifyId>synthetic-notify</NotifyId>${extra}</xml>`;

function notificationModule() {
  const writes = new Map();
  const queries = [];
  const mod = loadTypescriptModule(file('lib/wecom/datazone-notification.ts'), {
    '@/lib/prisma': { prisma: {
      wecomAuthorization: { findFirst: async ({where}) => {
        queries.push(where);
        assert.equal(where.suiteId, 'suite-test');
        assert.equal(where.authorizationStatus, 'active');
        assert.equal(where.cancelledAt, null);
        assert.equal(where.enterprise.enterpriseStatus, 'active');
        return {'corp-a': {enterpriseId:'tenant-a'}, 'corp-b': {enterpriseId:'tenant-b'}}[where.corpId] || null;
      } },
      wecomDataZoneNotification: { createMany: async ({data, skipDuplicates}) => {
        assert.equal(skipDuplicates, true);
        for (const row of data) writes.set(row.notifyIdHash, row);
      } }
    } },
    '@/lib/wecom/configuration': {configuredSuiteId: () => 'suite-test'},
    '@/lib/wecom/datazone-client': {opaqueHash: s => crypto.createHash('sha256').update(s).digest('hex')},
    '@/lib/wecom/secret-store': {encryptWecomCredential: () => 'synthetic-ciphertext'}
  });
  return {mod, writes, queries};
}

const notifications = notificationModule();
test('official ToUserName maps only through active suite+corp authorization; duplicates and tenants remain separate', async () => {
  const {mod,writes} = notifications;
  assert.equal(await mod.captureDataZoneNotification(xml()), true);
  assert.equal(await mod.captureDataZoneNotification(xml()), true);
  assert.equal(await mod.captureDataZoneNotification(xml('corp-b')), true);
  assert.equal(await mod.captureDataZoneNotification(xml('unauthorized')), false);
  assert.equal(writes.size, 2);
  assert.deepEqual([...writes.values()].map(x=>x.enterpriseId), ['tenant-a','tenant-b']);
});

test('wrong event, sender, ambiguous enterprise, duplicate field and stale notification fail before lookup', async () => {
  const {mod,queries} = notifications;
  const before = queries.length;
  const cases = [xml().replace('program_notify','change_contact'), xml().replace('>sys<','>evil<'),
    xml('corp-a','<CorpId>corp-b</CorpId>'), xml('corp-a','<ToUserName>corp-a</ToUserName>'),
    xml().replace(/<CreateTime>.*?<\/CreateTime>/,'<CreateTime>1</CreateTime>'),
    xml().replace(/<ToUserName>.*?<\/ToUserName>/,'<AuthCorpId>corp-a</AuthCorpId>')];
  for (const value of cases) assert.equal(await mod.captureDataZoneNotification(value), false);
  assert.equal(queries.length, before);
});

const client = loadTypescriptModule(file('lib/wecom/datazone-client.ts'), {
  '@/lib/wecom/provider-client': { getCorpAccessToken: async ()=>'synthetic', WecomProviderError: class extends Error {} }
});
test('caller cancellation during transport or response body remains a closed conversation', async () => {
  const previous=process.env.WECOM_DATAZONE_CORPS_JSON;
  process.env.WECOM_DATAZONE_CORPS_JSON=JSON.stringify({synthetic:{programId:'synthetic',modelAbilityId:'synthetic',privateKeys:{1:'synthetic'}}});
  try {
    for(const phase of ['fetch','body']) {
      const controller=new AbortController();
      const fetcher=async(_url,options)=>{
        if(phase==='fetch'){controller.abort();return fetch('data:application/json,{}',{signal:options.signal});}
        return {ok:true,json:async()=>{controller.abort();throw controller.signal.reason;}};
      };
      await assert.rejects(()=>client.callDataZoneProgram('synthetic','start',{},'',fetcher,controller.signal),error=>error.code==='DATAZONE_CONVERSATION_CLOSED');
    }
    const controller=new AbortController();
    const timeout=new DOMException('synthetic deadline','TimeoutError');
    await assert.rejects(()=>client.callDataZoneProgram('synthetic','start',{},'',async()=>{throw timeout;},controller.signal),error=>error===timeout);
    await assert.rejects(()=>client.callDataZoneProgram('synthetic','start',{},'',async()=>({ok:false,status:503}),controller.signal),error=>error.code==='DATAZONE_HTTP_503');
    const late=new AbortController();
    const accepted=await client.callDataZoneProgram('synthetic','start',{},'',async()=>({ok:true,json:async()=>{
      late.abort();return {errcode:0,response_data:JSON.stringify({output:{status:'ANALYSIS_STARTED',jobid:'synthetic-job'}})};
    }}),late.signal);
    assert.equal(accepted.jobid,'synthetic-job'); // Preserve a received acknowledgement; callers own later cancellation checks.
  } finally {
    if(previous===undefined)delete process.env.WECOM_DATAZONE_CORPS_JSON;
    else process.env.WECOM_DATAZONE_CORPS_JSON=previous;
  }
});

test('client rejects incomplete batches before claiming no message and rejects employee/robot directions', () => {
  assert.throws(()=>client.parsePreparedMessages({status:'NO_CURRENT_CONVERSATION_MESSAGES',has_more:true}), /DATAZONE_MESSAGE_BATCH_INCOMPLETE/);
  for (const sender_type of [1,3]) assert.throws(()=>client.parsePreparedMessages({status:'KEYS_REQUIRED',messages:[{msgid:'m',send_time:1,msgtype:1,sender_type,encrypted_secret_key:'synthetic',public_key_ver:1}]}));
});
test('client reply length agrees with Python Unicode code points per tier', () => {
  for (const length of [19,20,300,301]) {
    const value={status:'ANALYSIS_READY',analysis:{intent_label:'a',judgment:'b',reply_options:['稳妥回应','价值沟通','推进下一步'].map((level,i)=>({level,text:String(i)+'😀'.repeat(length-1),source_refs:[{source_id:'source',content_hash:'a'.repeat(64)}]})),next_action:'c',risk:'d'}};
    const result=client.parseAnalysis(value).analysis;
    assert.equal(result.reply_options[0].status,length>=20 && length<=300?'ready':'failed');
  }
});

test('real service code releases enterprise notifications for another customer after empty selection or model failure', async () => {
  let prepared = [];
  let cached = null, knowledgeChanged = false;
  let notificationStatus = 'pending';
  let resultStatus;
  const resultScopes = [];
  const notification = {id:'n',notifyIdCiphertext:'synthetic-ciphertext'};
  const prisma = {
    customer: {findFirst:async ({where}) => {
      assert.equal(where.enterpriseId,'tenant-test');
      return {id:where.id,businessPackId:'bp'};
    }},
    wecomEmployeeBinding:{findMany:async ({where})=>[{suiteId:'suite-test',corpId:'test-corp',wecomUserId:`wecom-${where.userId}`}]},
    wecomSmartReplyResult:{findFirst:async ({where})=>{if(!where.status)resultScopes.push(where.conversationScope);return cached;},upsert:async({create})=>({id:'result',...create}),updateMany:async({where,data})=>{resultStatus=data.status;return {count:where.status==='queued'?1:0};}},
    wecomDataZoneNotification:{findFirst:async({where})=>{
      assert.equal(where.corpId,'test-corp'); assert.equal(where.enterpriseId,'tenant-test'); return notification;
    },updateMany:async({where,data})=>{
      if(notificationStatus!==where.status) return {count:0};
      if(data.status) notificationStatus=data.status;
      return {count:1};
    }},
    knowledgeSource:{findMany:async()=>[]},arsenalItem:{findMany:async()=>[]},salesFollowupDraft:{findFirst:async()=>null}
  };
  class FixtureError extends Error {constructor(code){super(code);this.code=code;}}
  require('./prepare-receipt-fixture').withPrepareReceipts(prisma);
  const service=loadTypescriptModule(file('lib/sales/current-conversation-reply.ts'), {
    '@/lib/prisma':{prisma},
    '@/lib/wecom/datazone-knowledge':{ensureDataZoneKnowledge:async()=>({kbId:'kb',revision:'a'.repeat(64)}),assertKnowledgeCurrent:async()=>{if(knowledgeChanged)throw new FixtureError('DATAZONE_KNOWLEDGE_REVISION_CHANGED');}},
    '@/lib/wecom/configuration':{configuredSuiteId:()=> 'suite-test'},
    '@/lib/wecom/provider-client':{getVerifiedExternalContact:async()=>({name:'synthetic'})},
    '@/lib/wecom/secret-store':{decryptWecomCredential:()=> 'test-notify'},
    '@/lib/sales/api-error':{SalesFlowError:FixtureError},
    '@/lib/wecom/datazone-client':{
      parseAnalysis:value=>({status:'ready',analysis:value.analysis}),
      DATAZONE_ABILITIES:{prepare:'prepare',start:'start',result:'result'},DataZoneError:FixtureError,
      assertDataZoneAvailable:async()=>{},dataZoneConfiguration:()=>({modelAbilityId:'model',knowledgeBaseId:'kb',privateKeys:{}}),
      opaqueHash:value=>crypto.createHash('sha256').update(value).digest('hex'),decryptDataZoneSecretKey:()=> 'synthetic-key',parsePreparedMessages:x=>x,
      safeDataZoneError:()=> 'DATAZONE_KNOWLEDGE_CONTEXT_REQUIRED',
      callDataZoneProgram:async(corp,ability)=>{if(ability==='prepare')return prepared;throw new Error('synthetic model rejection');}
    }
  });
  const pilot={enterpriseId:'tenant-test',userId:'member',suiteId:'suite-test',corpId:'test-corp',agentId:'agent',wecomUserId:'wecom-member'};
  process.env.WECOM_DATAZONE_PILOT_JSON=JSON.stringify(pilot);
  const actor={enterpriseId:'tenant-test',userId:'member',role:'sales'};
  const empty=await service.currentConversationReply(actor,{customerId:'a',externalUserId:'a'});
  assert.equal(empty.status,'WAITING_FOR_CUSTOMER_MESSAGE');
  assert.equal(notificationStatus,'pending');
  await assert.rejects(() => service.currentConversationReply({ ...actor, userId:'other-member' }, {customerId:'a',externalUserId:'a'}), /DATAZONE_PILOT_MEMBER_FORBIDDEN/);
  assert.equal(resultScopes.length, 1);
  process.env.WECOM_DATAZONE_PILOT_JSON = JSON.stringify({ ...pilot, userId:'other-member', wecomUserId:'wecom-other-member' });
  const reconfigured = await service.currentConversationReply({ ...actor, userId:'other-member' }, {customerId:'a',externalUserId:'a'});
  assert.equal(reconfigured.status,'WAITING_FOR_CUSTOMER_MESSAGE');
  assert.notEqual(resultScopes[0],resultScopes[1]);
  process.env.WECOM_DATAZONE_PILOT_JSON = JSON.stringify(pilot);
  prepared=[{msgid:'m',send_time:1}];
  await assert.rejects(()=>service.currentConversationReply(actor,{customerId:'b',externalUserId:'b'}));
  assert.equal(notificationStatus,'pending');
  assert.equal(resultStatus,'failed');
  cached={id:'cached',messageId:'m',status:'ready',analysisJson:JSON.stringify({reply_options:['稳妥回应','价值沟通','推进下一步'].map(level=>({level,text:'',source_refs:[],status:'failed'})),knowledge_revision:'a'.repeat(64)})};
  prepared=[];
  assert.equal((await service.currentConversationReply(actor,{customerId:'a',externalUserId:'a'})).status,'READY');
  knowledgeChanged=true;
  await assert.rejects(()=>service.currentConversationReply(actor,{customerId:'a',externalUserId:'a'}));
});
