// Exact production-baseline port verification; does not rerun the inherited 27/16/69 suites.
const {test, after}=require('node:test');
const assert=require('node:assert/strict'), crypto=require('node:crypto'), path=require('node:path'), fs=require('node:fs'), http=require('node:http');
const {loadTypescriptModule:load}=require('./typescript-module-loader');

const root=path.resolve(__dirname,'..');
const stdout=[],stderr=[],files=new Map();
let fileMode='',stdoutMode='',stderrBroken=false,activeFile=0,opens=0,closes=0;
const original={info:console.info,error:console.error,warn:console.warn};
console.info=line=>{if(stdoutMode==='throw')throw Error('SECRET_SINK');if(stdoutMode!=='buffered')stdout.push(line);};
console.error=line=>{if(stderrBroken)throw Error('SECRET_SINK');stderr.push(line);};console.warn=()=>{};
const envNames=['WECOM_DATAZONE_CORPS_JSON','WECOM_CALLBACK_TOKEN','WECOM_ENCODING_AES_KEY','WECOM_SUITE_ID','WECOM_DATAZONE_PILOT_JSON','WECOM_POST_DIAGNOSTIC_START','WECOM_POST_DIAGNOSTIC_END','WECOM_POST_DIAGNOSTIC_CORP_ID'];
const envBefore=Object.fromEntries(envNames.map(k=>[k,process.env[k]]));
after(()=>{Object.assign(console,original);for(const k of envNames){if(envBefore[k]===undefined)delete process.env[k];else process.env[k]=envBefore[k];}});
function ioError(code){return Object.assign(Error('SECRET_FILESYSTEM_PATH'),{code});}
const fileApi={...fs,
 openSync(file,flags,mode){opens++;assert.equal(mode,0o600);assert.ok(flags&fs.constants.O_APPEND);if(fileMode==='ENOSPC'||fileMode==='EACCES')throw ioError(fileMode);return activeFile;},
 fstatSync(){return{isFile:()=>fileMode!=='notFile',mode:fileMode==='unsafe'?0o666:0o600,size:fileMode==='cap'?8*1024*1024:0};},
 writeSync(fd,data){if(fileMode==='writeFail')throw ioError('ENOSPC');const b=Buffer.from(data);if(fileMode==='short')return 0;const n=fileMode==='partial'?Math.min(17,b.length):b.length;files.set(fd,(files.get(fd)||'')+b.subarray(0,n).toString());return n;},
 closeSync(){closes++;if(fileMode==='close')throw ioError('EIO');}
};
const logger=load(path.join(root,'lib/wecom/callback-observability.ts'),{'node:fs':fileApi});
const key=Buffer.alloc(32,9),token='TEST_TOKEN_SECRET',corp='corp',suite='suite',notify='TEST_NOTIFY_SECRET';
Object.assign(process.env,{WECOM_CALLBACK_TOKEN:token,WECOM_ENCODING_AES_KEY:key.toString('base64').slice(0,43),WECOM_SUITE_ID:suite});
const pair=crypto.generateKeyPairSync('rsa',{modulusLength:2048}),secret='TEST_CUSTOMER_SECRET';
const runtime={programId:'test-program',modelAbilityId:'test-model',privateKeys:{2:pair.privateKey.export({type:'pkcs8',format:'pem'})},registeredPublicKeyFingerprints:{2:crypto.createHash('sha256').update(pair.publicKey.export({type:'spki',format:'der'})).digest('hex')}};
const fingerprint=runtime.registeredPublicKeyFingerprints[2];
const provider={getCorpAccessToken:async()=> 'TEST_TOKEN_SECRET',WecomProviderError:class extends Error{},getVerifiedExternalContact:async()=>{}};
const client=load(path.join(root,'lib/wecom/datazone-client.ts'),{'@/lib/wecom/provider-client':provider});
const pilot={enterpriseId:'tenant',userId:'sales',suiteId:suite,corpId:corp,agentId:'agent',wecomUserId:'member'};
let rows=[],calls=[],dbFails=false,persistFails=false,recordFails=false,badVersion=false,badCipher=false,active=true,count=1,startOutput;
const matches=(row,where)=>Object.entries(where).every(([k,v])=>row[k]===v);
const prisma={wecomEmployeeBinding:{findMany:async()=>[pilot]},customer:{findFirst:async()=>({id:'customer'})},
 wecomAuthorization:{findFirst:async()=>active?{enterpriseId:'tenant'}:null},
 wecomDataZoneNotification:{findFirst:async()=>({id:'notify',notifyIdHash:'b'.repeat(64),notifyIdCiphertext:notify}),createMany:async()=>{if(dbFails)throw Error('SECRET_DATABASE');return{count};}},
 wecomSmartReplyResult:{findFirst:async({where})=>rows.find(r=>matches(r,where))||null,
 upsert:async({create})=>{if(recordFails)throw Error('SECRET_DATABASE');const row={...create,id:'result',createdAt:new Date()};rows.push(row);return row;},
 updateMany:async({where,data})=>{await new Promise(setImmediate);if(persistFails&&data.jobId)throw Error('SECRET_DATABASE');const found=rows.filter(r=>matches(r,where));found.forEach(r=>Object.assign(r,data));return{count:found.length};}}};
const receipts=require('./prepare-receipt-fixture').withPrepareReceipts(prisma);
const overrides={'@/lib/prisma':{prisma},'@/lib/wecom/callback-observability':logger,
 '@/lib/platform/enterprise-connection-runtime':{resolveEnterpriseRuntime:async()=>null,recordVerifiedNotification:async()=>{}},
 '@/lib/wecom/configuration':{configuredSuiteId:()=>suite},'@/lib/wecom/provider-client':provider,
 '@/lib/wecom/secret-store':{decryptWecomCredential:value=>value,encryptWecomCredential:()=> 'TEST_ENCRYPTED_NOTIFY'},
 '@/lib/wecom/datazone-knowledge':{ensureDataZoneKnowledge:async()=>({revision:'revision',kbId:'kb',sources:[]}),assertKnowledgeCurrent:async()=>{},resolveDataZoneCitations:()=>[]},
 '@/lib/wecom/datazone-client':{...client,dataZoneConfiguration:()=>runtime,assertDataZoneAvailable:async()=>{},callDataZoneProgram:async(corp,ability,input,notify,fetcher,signal,onResponse)=>{
 calls.push({ability,input});await new Promise(setImmediate);
 if(ability===client.DATAZONE_ABILITIES.prepare)return{status:'KEYS_REQUIRED',has_more:false,message_count:1,messages:[{msgid:'TEST_CUSTOMER_MESSAGE_ID',send_time:123,msgtype:1,sender_type:2,public_key_ver:badVersion?3:2,encrypted_secret_key:badCipher?Buffer.alloc(512,255).toString('base64'):crypto.publicEncrypt({key:pair.publicKey,padding:crypto.constants.RSA_PKCS1_PADDING},Buffer.from(secret)).toString('base64')}]};
 if(ability===client.DATAZONE_ABILITIES.result)return{status:'ANALYSIS_PENDING'};onResponse?.(200,0);return startOutput;
 }}};
const adapter=load(path.join(root,'lib/wecom/callback-service-adapter.ts'));
const notification=load(path.join(root,'lib/wecom/datazone-notification.ts'),overrides);
const route=load(path.join(root,'app/api/wecom/events/route.ts'),{...overrides,'next/server':{NextResponse:Response},
 '@/lib/wecom/callback-service-adapter':adapter,'@/lib/wecom/datazone-notification':notification,
 '@/lib/wecom/authorization-service':{wecomInstructionType:()=> 'other',handleWecomInstruction:async()=>{},logWecomAuthorizationFailure:()=>{}},'@/lib/wecom/authorization-notifications':{}});
const service=load(path.join(root,'lib/sales/current-conversation-reply.ts'),overrides);
const call=()=>service.currentConversationReply({enterpriseId:'tenant',userId:'sales',role:'sales'},{customerId:'customer',externalUserId:'external'});
const records=()=>stdout.map(x=>JSON.parse(x)).filter(x=>x.event==='marketclaw_gate2');
const diskRecords=()=>[...files.values()].flatMap(x=>x.trim().split('\n').filter(Boolean).map(x=>JSON.parse(x)));
function reset(){stdout.length=stderr.length=0;files.clear();fileMode=stdoutMode='';stderrBroken=false;opens=closes=activeFile=0;rows=[];calls=[];receipts.length=0;dbFails=persistFails=recordFails=badVersion=badCipher=false;active=true;count=1;runtime.registeredPublicKeyFingerprints[2]=fingerprint;startOutput={status:'ANALYSIS_STARTED',jobid:'TEST_JOB_SECRET'};process.env.WECOM_DATAZONE_CORPS_JSON=JSON.stringify({[corp]:runtime});process.env.WECOM_DATAZONE_PILOT_JSON=JSON.stringify(pilot);process.env.WECOM_POST_DIAGNOSTIC_START=new Date(Date.now()-1000).toISOString();process.env.WECOM_POST_DIAGNOSTIC_END=new Date(Date.now()+60000).toISOString();process.env.WECOM_POST_DIAGNOSTIC_CORP_ID=corp;}
function request(bad=false,eventCorp=corp){
 const xml=`<xml><ToUserName>${eventCorp}</ToUserName><FromUserName>sys</FromUserName><CreateTime>${Math.floor(Date.now()/1000)}</CreateTime><MsgType>event</MsgType><Event>program_notify</Event><NotifyId>${notify}</NotifyId></xml>`;
 const size=Buffer.alloc(4);size.writeUInt32BE(Buffer.byteLength(xml));let bytes=Buffer.concat([Buffer.alloc(16),size,Buffer.from(xml),Buffer.from(eventCorp)]);const padding=32-bytes.length%32;bytes=Buffer.concat([bytes,Buffer.alloc(padding,padding)]);
 const cipher=crypto.createCipheriv('aes-256-cbc',key,key.subarray(0,16));cipher.setAutoPadding(false);const encrypted=Buffer.concat([cipher.update(bytes),cipher.final()]).toString('base64');
 const sig=bad?'0'.repeat(40):crypto.createHash('sha1').update([token,'1700000000','TEST_NONCE',encrypted].sort().join('')).digest('hex');
 return new Request('http://localhost/api/wecom/events?'+new URLSearchParams({msg_signature:sig,timestamp:'1700000000',nonce:'TEST_NONCE'}),{method:'POST',headers:{'content-type':'application/xml','x-correlation-id':'FORGED_EXTERNAL_ID'},body:`<xml><Encrypt>${encrypted}</Encrypt></xml>`});
}

// Compare the separately prepared production candidate to the exact deployed
// service, not to the unrelated DEV business changes. Source exists in Git only.
const {execFileSync}=require('node:child_process'),ts=require('typescript');
const baseline='c82003a79d247e2bdf5bdafa3591206ed958cca1';
const oldSource=execFileSync('git',['show',baseline+':lib/sales/current-conversation-reply.ts'],{cwd:root,encoding:'utf8'});
const oldModule={exports:{}};
new Function('require','module','exports',ts.transpileModule(oldSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(name=>overrides[name]||load(path.join(root,name.replace(/^@\//,'')+'.ts'),overrides),oldModule,oldModule.exports);
const oldCall=()=>oldModule.exports.currentConversationReply({enterpriseId:'tenant',userId:'sales',role:'sales'},{customerId:'customer',externalUserId:'external'});
async function outcome(fn,output){reset();startOutput=output;let response;try{response=await fn();}catch(e){response={error:e.code};}return{response,calls:calls.map(c=>({ability:c.ability,input:c.input})),rows:rows.map(({createdAt,...r})=>r)};}

test('production port preserves deployed response, model input, writes and legacy jobid contract',async()=>{
 for(const output of [{status:'ANALYSIS_STARTED',jobid:'TEST_JOB_SECRET'},{status:'ANALYSIS_STARTED',jobid:''},{status:'ANALYSIS_STARTED',job_id:'new-contract-not-in-this-scope'}]){
  const before=await outcome(oldCall,output),after=await outcome(call,output);assert.deepEqual(after,before);
 }
});
test('candidate callback retains success/rejection/DB failure HTTP behavior and C/D/G records',async()=>{
 reset();assert.equal((await route.POST(request())).status,200);assert.ok(records().some(r=>r.stage==='DATABASE_INSERT_RESULT'&&r.status==='INSERTED'));
 reset();assert.equal((await route.POST(request(true))).status,403);assert.equal(records().length,0);
 reset();dbFails=true;assert.equal((await route.POST(request())).status,503);assert.ok(records().some(r=>r.stage==='DATABASE_INSERT_RESULT'&&r.status==='ERROR'));
});
test('ported RSA and job observation preserve safe metadata and async association',async()=>{
 reset();await call();const created=records().find(r=>r.stage==='ANALYSIS_JOB_CREATED');assert.equal(created.status,'CREATED');assert.ok(records().some(r=>r.stage==='RSA_VERSION_DETECTED'&&r.version_match==='MATCH'));assert.ok(records().some(r=>r.stage==='RSA_DECRYPT_RESULT'&&r.status==='PASS'));await call();const polled=records().find(r=>r.stage==='ANALYSIS_JOB_OBSERVED');assert.equal(polled.task_id_hash,created.task_id_hash);assert.notEqual(polled.correlation_id,created.correlation_id);
 const raw=JSON.stringify([stdout,stderr,[...files.values()]]);for(const value of [secret,notify,token,'TEST_JOB_SECRET','PRIVATE KEY'])assert.equal(raw.includes(value),false);
});
test('review fix filters other-enterprise pending jobs even without a new notification',async()=>{
 reset();await call();stdout.length=0;files.clear();process.env.WECOM_POST_DIAGNOSTIC_CORP_ID='other-enterprise';await call();assert.equal(records().length,0);assert.equal(files.size,0);
});
test('ported diagnostic failures preserve existing business result and RSA failure class',async()=>{
 reset();stdoutMode='throw';fileMode='ENOSPC';stderrBroken=true;assert.equal((await call()).status,'ANALYZING');
 reset();badVersion=true;await assert.rejects(call,e=>e.code==='DATAZONE_PRIVATE_KEY_MISSING');assert.ok(records().some(r=>r.stage==='RSA_VERSION_DETECTED'&&r.status==='FAIL'));
});
test('candidate allowlist excludes DataZone, dependencies, config, Prisma, UI and existing CI changes',()=>{
 const changed=execFileSync('git',['diff','--name-only',baseline],{cwd:root,encoding:'utf8'}).trim().split(/\r?\n/).filter(Boolean);
 const allowed=new Set(['app/api/wecom/events/route.ts','lib/sales/current-conversation-reply.ts','lib/wecom/callback-observability.ts','lib/wecom/datazone-client.ts','lib/wecom/datazone-notification.ts','scripts/ch-production-port.test.cjs','.github/workflows/ch-diagnostics-ci.yml']);
 assert.ok(changed.length>=5);for(const p of changed)assert.ok(allowed.has(p),p);
 const clientSource=fs.readFileSync(path.join(root,'lib/wecom/datazone-client.ts'),'utf8').replace(/\r\n/g,'\n');
 const oldClient=execFileSync('git',['show',baseline+':lib/wecom/datazone-client.ts'],{cwd:root,encoding:'utf8'}).replace(/\r\n/g,'\n');
 assert.equal(clientSource.slice(clientSource.indexOf('export function dataZoneConfiguration'),clientSource.indexOf('export async function callDataZoneProgram')),oldClient.slice(oldClient.indexOf('export function dataZoneConfiguration'),oldClient.indexOf('export async function callDataZoneProgram')));
 assert.equal(clientSource.slice(clientSource.indexOf('export function parsePreparedMessages')),oldClient.slice(oldClient.indexOf('export function parsePreparedMessages')));
});

function assertNoTargetDiagnostics(){assert.equal(records().length,0);assert.equal(files.size,0);assert.equal(opens,0);assert.equal(stderr.length,0);}
test('tenant A: missing, empty or whitespace target disables all C-H sinks',async()=>{
 for(const target of [undefined,'',' \t ']){
  reset();if(target===undefined)delete process.env.WECOM_POST_DIAGNOSTIC_CORP_ID;else process.env.WECOM_POST_DIAGNOSTIC_CORP_ID=target;
  assert.equal(logger.gate2Enabled(),false);assert.equal((await route.POST(request())).status,200);await call();assertNoTargetDiagnostics();
 }
});
test('tenant B: signed other-enterprise webhook produces no early metadata or sink attempts',async()=>{
 reset();fileMode='ENOSPC';assert.equal((await route.POST(request(false,'other-enterprise'))).status,200);assertNoTargetDiagnostics();
 const trace=logger.beginGate2Trace();trace.emit('WEBHOOK_RECEIVED','UNVERIFIED');trace.bind('other-enterprise',notify);trace.emit('WEBHOOK_HTTP_RESPONSE','RETURNED',{httpStatus:200});assertNoTargetDiagnostics();
});
test('tenant C: configured target with valid signature produces C-H after verification',async()=>{
 reset();const originalVerify=adapter.verifyWecomCallbackPost;
 adapter.verifyWecomCallbackPost=async(...args)=>{assertNoTargetDiagnostics();const result=await originalVerify(...args);assertNoTargetDiagnostics();return result;};
 try{assert.equal((await route.POST(request())).status,200);}finally{adapter.verifyWecomCallbackPost=originalVerify;}
 await call();for(const stage of ['WEBHOOK_RECEIVED','WEBHOOK_HTTP_RESPONSE','RSA_VERSION_DETECTED','RSA_DECRYPT_RESULT','DATABASE_INSERT_RESULT','ANALYSIS_JOB_CREATED'])assert.ok(records().some(r=>r.stage===stage),stage);
 assert.equal(records()[0].stage,'WEBHOOK_RECEIVED');assert.equal(records()[0].status,'PASS');assert.ok(records()[0].notification_ref);assert.ok(diskRecords().length>0);
});
test('tenant D: invalid target signature and verifier exception cannot emit target diagnostics',async()=>{
 reset();assert.equal((await route.POST(request(true))).status,403);assertNoTargetDiagnostics();
 const originalVerify=adapter.verifyWecomCallbackPost;adapter.verifyWecomCallbackPost=async()=>{throw Error('SYNTHETIC_VERIFY_FAILURE');};
 try{await assert.rejects(()=>route.POST(request()),/SYNTHETIC_VERIFY_FAILURE/);}finally{adapter.verifyWecomCallbackPost=originalVerify;}assertNoTargetDiagnostics();
});
test('tenant E: filtering preserves callback results, analysis result and general security log',async()=>{
 const outcomes=[];
 for(const target of [undefined,'other-enterprise',corp]){
  reset();if(target===undefined)delete process.env.WECOM_POST_DIAGNOSTIC_CORP_ID;else process.env.WECOM_POST_DIAGNOSTIC_CORP_ID=target;
  const ok=await route.POST(request()),bad=await route.POST(request(true));dbFails=true;const failed=await route.POST(request());dbFails=false;
  outcomes.push({ok:[ok.status,await ok.text()],bad:[bad.status,await bad.text()],failed:[failed.status,await failed.text()],analysis:await call(),calls});
 }
 assert.deepEqual(outcomes[0],outcomes[1]);assert.deepEqual(outcomes[1],outcomes[2]);
 reset();delete process.env.WECOM_POST_DIAGNOSTIC_CORP_ID;const warnings=[],oldWarn=console.warn;console.warn=(...args)=>warnings.push(args);
 try{logger.logWecomCallbackVerificationFailure({route:'events',status:'INVALID_SIGNATURE',httpStatus:403,elapsedMs:1});}finally{console.warn=oldWarn;}
 assert.equal(warnings[0][0],'wecom_callback_verification_failure');assert.equal(warnings[0][1].status,'INVALID_SIGNATURE');assertNoTargetDiagnostics();
});
test('tenant identity must remain equal to the current configured target across awaits',async()=>{
 reset();const trace=logger.beginGate2Trace();trace.scope(corp);await Promise.resolve();process.env.WECOM_POST_DIAGNOSTIC_CORP_ID='other-enterprise';trace.emit('ANALYSIS_JOB_CREATED','CREATED',{jobId:'synthetic'});assertNoTargetDiagnostics();
});
