"use strict";
// Synthetic local HTTP + PostgreSQL acceptance. Never an official WeCom receipt.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const path = require('node:path');
const root = process.env.CALLBACK_AUDIT_ROOT || path.resolve(__dirname, '..');
const { PrismaClient } = require(path.join(root, 'node_modules/@prisma/client'));
const dbUrl = new URL(process.env.DATABASE_URL || '');
assert.equal(dbUrl.hostname, '127.0.0.1');
assert.equal(dbUrl.port, '55452');
assert.equal(dbUrl.pathname, '/marketclaw_callback_audit_20261111');
const db = new PrismaClient();
const suite='audit-suite', corp='audit-corp', provider='audit-provider', key=Buffer.alloc(32,7);
const token='synthetic-audit-token', credential=Buffer.alloc(32,9);
const base='http://127.0.0.1:3218', results=[];
let server, logs='';
function encrypted(message, receiver) {
  const bytes=Buffer.from(message), size=Buffer.alloc(4);size.writeUInt32BE(bytes.length);
  let b=Buffer.concat([Buffer.alloc(16,2),size,bytes,Buffer.from(receiver)]);
  const pad=32-b.length%32;b=Buffer.concat([b,Buffer.alloc(pad,pad)]);
  const cipher=crypto.createCipheriv('aes-256-cbc',key,key.subarray(0,16));cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(b),cipher.final()]).toString('base64');
}
function query(cipher, bad=false, get=false) {
  const timestamp=String(Math.floor(Date.now()/1000)),nonce='synthetic-nonce';
  const msg_signature=bad?'0'.repeat(40):crypto.createHash('sha1').update([token,timestamp,nonce,cipher].sort().join('')).digest('hex');
  return new URLSearchParams({msg_signature,timestamp,nonce,...(get?{echostr:cipher}:{})});
}
function xml(recipient=corp, extra='') {return `<xml><ToUserName><![CDATA[${recipient}]]></ToUserName><FromUserName>sys</FromUserName><CreateTime>${Math.floor(Date.now()/1000)}</CreateTime><MsgType>event</MsgType><Event>program_notify</Event><NotifyId>audit-notify</NotifyId>${extra}</xml>`;}
async function check(name, url, init, status, body) {
  const start=performance.now(),r=await fetch(url,{...init,signal:AbortSignal.timeout(5000)}),text=await r.text();
  assert.equal(r.status,status,name);assert.equal(text,body,name);
  results.push({name,status,elapsedMs:Math.round(performance.now()-start)});
}
async function post(name,message=xml(),receiver=corp,status=200,error,route='events',bad=false) {
  const cipher=encrypted(message,receiver);
  await check(name,`${base}/api/wecom/${route}?${query(cipher,bad)}`,{method:'POST',headers:{'content-type':'application/xml'},body:`<xml><Encrypt><![CDATA[${cipher}]]></Encrypt></xml>`},status,error?JSON.stringify({status:error}):'success');
}
async function main(){
  // No worker, provider credential or live model endpoint is supplied.
  server=spawn(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'start','-H','127.0.0.1','-p','3218'],{cwd:root,windowsHide:true,env:{...process.env,WECOM_CALLBACK_TOKEN:token,WECOM_ENCODING_AES_KEY:key.toString('base64').slice(0,43),WECOM_SUITE_ID:suite,WECOM_CORP_ID:provider,WECOM_CREDENTIAL_ENCRYPTION_KEY:credential.toString('base64'),WECOM_AUTHORIZATION_WORKER_ENABLED:'false',NEXT_TELEMETRY_DISABLED:'1'}});
  server.stdout.on('data',b=>logs+=b);server.stderr.on('data',b=>logs+=b);
  await new Promise((resolve,reject)=>{const t=setInterval(()=>{if(logs.includes('Ready in')){clearInterval(t);resolve();}else if(server.exitCode!==null){clearInterval(t);reject(new Error('Local server did not start'));}},100);setTimeout(()=>{clearInterval(t);reject(new Error('Local startup timeout'));},30000).unref();});
  await db.enterprise.create({data:{id:'audit-enterprise',name:'Synthetic callback audit'}});
  await db.wecomSuiteCredential.create({data:{suiteId:suite,suiteTicketCiphertext:'synthetic-unused',ticketUpdatedAt:new Date()}});
  await db.wecomAuthorization.create({data:{suiteId:suite,corpId:corp,enterpriseId:'audit-enterprise',permanentCodeCiphertext:'synthetic-unused',agentId:'fixture',authorizationStatus:'active',authorizedAt:new Date()}});
  for(const route of ['events','command']){
    const receiver=route==='events'?provider:suite, echo='echo-audit-中文';
    let cipher=encrypted(echo,receiver);
    await check(`${route}:valid`,`${base}/api/wecom/${route}?${query(cipher,false,true)}`,{},200,echo);
    await check(`${route}:signature`,`${base}/api/wecom/${route}?${query(cipher,true,true)}`,{},403,JSON.stringify({status:'INVALID_SIGNATURE'}));
    cipher=encrypted(echo,'wrong-receiver');
    await check(`${route}:receiver`,`${base}/api/wecom/${route}?${query(cipher,false,true)}`,{},403,JSON.stringify({status:'INVALID_RECEIVER'}));
    await check(`${route}:ciphertext`,`${base}/api/wecom/${route}?${query('AAAA',false,true)}`,{},400,JSON.stringify({status:'INVALID_CIPHERTEXT'}));
    await check(`${route}:missing`,`${base}/api/wecom/${route}`,{},400,JSON.stringify({status:'MISSING_PARAMETERS'}));
  }
  await post('active notification');await post('duplicate notification');
  let rows=await db.wecomDataZoneNotification.findMany();assert.equal(rows.length,1);assert.equal(rows[0].enterpriseId,'audit-enterprise');
  assert.notEqual(rows[0].notifyIdCiphertext,'audit-notify');
  const [version,iv,body,tag]=rows[0].notifyIdCiphertext.split('.');assert.equal(version,'v1');
  const decipher=crypto.createDecipheriv('aes-256-gcm',credential,Buffer.from(iv,'base64url'));decipher.setAuthTag(Buffer.from(tag,'base64url'));
  assert.equal(Buffer.concat([decipher.update(Buffer.from(body,'base64url')),decipher.final()]).toString(),'audit-notify');
  await post('unknown enterprise',xml('unknown'),'unknown',403,'INVALID_RECEIVER');
  await post('wrong envelope receiver',xml(),'unknown',403,'INVALID_RECEIVER');
  await post('command rejects corporate notification',xml(),corp,403,'INVALID_RECEIVER','command');
  await post('invalid signature',xml(),corp,403,'INVALID_SIGNATURE','events',true);
  await post('duplicate recipient',xml(corp,'<ToUserName>unknown</ToUserName>'),corp,403,'INVALID_RECEIVER');
  await post('stale notification',xml().replace(/<CreateTime>.*?<\/CreateTime>/,'<CreateTime>1</CreateTime>'),corp,403,'INVALID_RECEIVER');
  await db.wecomAuthorization.update({where:{suiteId_corpId:{suiteId:suite,corpId:corp}},data:{cancelledAt:new Date(),authorizationStatus:'cancelled'}});
  await post('cancelled enterprise',xml(),corp,403,'INVALID_RECEIVER');
  assert.equal(await db.wecomDataZoneNotification.count(),1);
  assert.equal(await db.wecomAuthorizationNotification.count(),0);
  assert.ok(!logs.includes('audit-notify')&&!logs.includes('echo-audit-中文')&&!logs.includes(token));
  console.log(JSON.stringify({status:'PASS_TEST',officialWecom:false,database:'isolated-local-postgresql',checks:results.length,results,notificationRows:1,encryptedAtRest:true,unauthorizedWrites:0,secretLogLeak:false},null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(async()=>{
  if(server){server.kill();await new Promise(r=>server.exitCode!==null?r():server.once('exit',r));}
  await db.wecomDataZoneNotification.deleteMany({where:{suiteId:suite}});
  await db.wecomAuthorization.deleteMany({where:{suiteId:suite}});
  await db.wecomSuiteCredential.deleteMany({where:{suiteId:suite}});
  await db.enterprise.deleteMany({where:{id:'audit-enterprise'}});
  await db.$disconnect();
});
