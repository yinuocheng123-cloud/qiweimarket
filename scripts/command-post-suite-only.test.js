'use strict';
// Reused original 8-case patch evidence; adapted only to the independent main-based command opt-in.
// No production secrets, network or database.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),vm=require('node:vm');
const repo=path.resolve(__dirname,'..');
const ts=require('typescript');
const source=cp.execFileSync('git',['-c','safe.directory='+repo,'-C',repo,'show','717ca010aa02269d3c1d48fcc4e9c3d060800a22:lib/wecom/callback-service-adapter.ts'],{encoding:'utf8'});
const patched=fs.readFileSync(path.join(repo,'lib/wecom/callback-service-adapter.ts'),'utf8').replace(/\r\n/g,'\n');
function command(e){const adapter=load(patched,e);return {verifyWecomCallbackPost:req=>adapter.verifyWecomCallbackPost(req,{command:true})};}
const key=crypto.randomBytes(32),token=crypto.randomBytes(24).toString('hex');
const suite='synthetic-suite-post',corp='synthetic-provider-post',legacy='synthetic-legacy-post';
function load(text,env){const exports={};vm.runInNewContext(ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require,process:{env},Buffer,Request,URL,URLSearchParams});return exports;}
const env=(extra={})=>({WECOM_CALLBACK_TOKEN:token,WECOM_ENCODING_AES_KEY:key.toString('base64').slice(0,-1),WECOM_SUITE_ID:suite,WECOM_CORP_ID:corp,...extra});
function request(receiver,{badSignature=false,message='<xml><InfoType>suite_ticket</InfoType><SuiteId>'+suite+'</SuiteId></xml>'}={}){
 const msg=Buffer.from(message),len=Buffer.alloc(4);len.writeUInt32BE(msg.length);
 const raw=Buffer.concat([crypto.randomBytes(16),len,msg,Buffer.from(receiver)]),n=32-raw.length%32;
 const cipher=crypto.createCipheriv('aes-256-cbc',key,key.subarray(0,16));cipher.setAutoPadding(false);
 const encrypted=Buffer.concat([cipher.update(Buffer.concat([raw,Buffer.alloc(n,n)])),cipher.final()]).toString('base64');
 const timestamp='1700000000',nonce='synthetic-nonce',signature=badSignature?'0'.repeat(40):crypto.createHash('sha1').update([token,timestamp,nonce,encrypted].sort().join('')).digest('hex');
 return new Request('https://unit.invalid/api/wecom/command?'+new URLSearchParams({msg_signature:signature,timestamp,nonce}),{method:'POST',headers:{'content-type':'application/xml'},body:'<xml><Encrypt>'+encrypted+'</Encrypt></xml>'});
}
test('baseline fallback reproduced; patch rejects missing SuiteID despite configured CorpID',async()=>{
 const e=env({WECOM_SUITE_ID:''});assert.equal((await load(source,e).verifyWecomCallbackPost(request(corp))).ok,true);
 const r=await command(e).verifyWecomCallbackPost(request(corp));assert.equal(r.ok,false);assert.equal(r.httpStatus,503);
});
test('missing SuiteID never falls back to legacy receive ID',async()=>{
 const r=await command(env({WECOM_SUITE_ID:'',WECOM_CORP_ID:'',WECOM_RECEIVE_ID:legacy})).verifyWecomCallbackPost(request(legacy));assert.equal(r.httpStatus,503);
});
test('configured suite retains success contract',async()=>{
 const r=await command(env()).verifyWecomCallbackPost(request(suite));assert.equal(r.ok,true);assert.equal(r.httpStatus,200);assert.equal(r.response,'success');
});
for(const [name,receiver] of [['CorpID',corp],['unknown','synthetic-unknown']])test(name+' remains rejected with SuiteID configured',async()=>{
 const r=await command(env()).verifyWecomCallbackPost(request(receiver));assert.equal(r.ok,false);assert.equal(r.httpStatus,403);assert.equal(r.status,'INVALID_RECEIVER');
});
test('signature validation remains strict',async()=>{const r=await command(env()).verifyWecomCallbackPost(request(suite,{badSignature:true}));assert.equal(r.status,'INVALID_SIGNATURE');assert.equal(r.httpStatus,403);});
test('existing events caller keeps baseline behavior and events route stays untouched',async()=>{
 const e=env({WECOM_SUITE_ID:''});
 for(const text of [source,patched]) assert.equal((await load(text,e).verifyWecomCallbackPost(request(corp))).ok,true);
 const file='app/api/wecom/events/route.ts';const original=cp.execFileSync('git',['-c','safe.directory='+repo,'show','717ca010aa02269d3c1d48fcc4e9c3d060800a22:'+file],{cwd:repo,encoding:'utf8'});
 assert.equal(fs.readFileSync(path.join(repo,file),'utf8').replace(/\r\n/g,'\n'),original);
});
test('GET/AES/signatures remain unchanged; actual command route opts in before handling',async()=>{
 const section=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
 for(const [a,b] of [['function decryptPayload','function callbackConfiguration'],['function expectedSignature','function extractEncryptedEnvelope'],['export function verifyWecomCallbackUrl','export async function verifyWecomCallbackPost']]) assert.equal(section(patched,a,b),section(source,a,b));
 const route=fs.readFileSync(path.join(repo,'app/api/wecom/command/route.ts'),'utf8');
 for(const configured of [false,true]){
  const adapter=load(patched,env({WECOM_SUITE_ID:configured?suite:''}));let handled=0;
  const imports={'node:crypto':crypto,'next/server':{NextResponse:Response,after:()=>{}},'@/lib/wecom/callback-service-adapter':adapter,'@/lib/wecom/authorization-service':{wecomInstructionType:()=> 'ignored',handleWecomInstruction:async()=>{handled++;},logWecomAuthorizationFailure:()=>assert.fail('Unexpected handler failure')},'@/lib/wecom/authorization-notifications':{},'@/lib/wecom/callback-observability':{}};
  const exports={};vm.runInNewContext(ts.transpileModule(route,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:n=>{assert.ok(n in imports);return imports[n];},Response,URL,performance});
  const r=await exports.POST(request(configured?suite:corp));assert.equal(r.status,configured?200:503);assert.equal(handled,configured?1:0);
  if(configured){assert.equal(await r.text(),'success');assert.match(r.headers.get('content-type'),/^text\/plain/);}else assert.equal((await r.json()).status,'VERIFICATION_NOT_CONFIGURED');
 }
});
