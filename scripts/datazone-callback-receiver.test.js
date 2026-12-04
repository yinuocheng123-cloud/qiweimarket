const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { loadTypescriptModule } = require('./typescript-module-loader');
const root = path.resolve(__dirname, '..');
const key = Buffer.alloc(32, 7), token = 'synthetic-callback-token';
const suite = 'suite-fixture', corp = 'corp-fixture';
process.env.WECOM_CALLBACK_TOKEN = token;
process.env.WECOM_ENCODING_AES_KEY = key.toString('base64').slice(0, 43);
process.env.WECOM_SUITE_ID = suite;
process.env.WECOM_CORP_ID = 'provider-fixture';
const adapter = loadTypescriptModule(path.join(root, 'lib/wecom/callback-service-adapter.ts'));
const xml = (recipient = corp, extra = '') => `<xml><ToUserName><![CDATA[${recipient}]]></ToUserName><FromUserName>sys</FromUserName><CreateTime>${Math.floor(Date.now()/1000)}</CreateTime><MsgType>event</MsgType><Event>program_notify</Event><NotifyId>notification-fixture</NotifyId>${extra}</xml>`;
function request(message = xml(), receiver = corp, badSignature = false) {
  const bytes = Buffer.from(message), size = Buffer.alloc(4); size.writeUInt32BE(bytes.length);
  let payload = Buffer.concat([Buffer.alloc(16, 2), size, bytes, Buffer.from(receiver)]);
  const padding = 32 - payload.length % 32; payload = Buffer.concat([payload, Buffer.alloc(padding, padding)]);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, key.subarray(0,16)); cipher.setAutoPadding(false);
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]).toString('base64');
  const timestamp = '1700000000', nonce = 'synthetic';
  const signature = badSignature ? '0'.repeat(40) : crypto.createHash('sha1').update([token, timestamp, nonce, encrypted].sort().join('')).digest('hex');
  return new Request('https://fixture.invalid/api/wecom/events?' + new URLSearchParams({msg_signature:signature,timestamp,nonce}), {
    method:'POST', headers:{'content-type':'application/xml'}, body:`<xml><Encrypt><![CDATA[${encrypted}]]></Encrypt></xml>`
  });
}
test('data program notification verifies the authenticated enterprise recipient; command does not admit it', async () => {
  const result = await adapter.verifyWecomCallbackPost(request(), 'data');
  assert.equal(result.ok, true); assert.equal(result.receiverId, corp); assert.equal(result.businessWriteAuthorized, false);
  assert.equal((await adapter.verifyWecomCallbackPost(request())).status, 'INVALID_RECEIVER');
});
test('recipient substitution, duplicate XML, absent identity and mixed instruction fail closed', async () => {
  for (const [body, receiver] of [[xml(), 'other-corp'], [xml(), suite], [xml(corp, '<ToUserName>other-corp</ToUserName>'), corp],
    [xml().replace(/<ToUserName>.*?<\/ToUserName>/, ''), corp], [xml(corp, '<InfoType>create_auth</InfoType>'), corp],
    [xml(corp, '<ToUserName attr="unexpected">other</ToUserName>'), corp]]) {
    assert.equal((await adapter.verifyWecomCallbackPost(request(body, receiver), 'data')).status, 'INVALID_RECEIVER');
  }
});
test('bad signatures and unrelated enterprise events do not gain the DataZone exception', async () => {
  assert.equal((await adapter.verifyWecomCallbackPost(request(xml(), corp, true), 'data')).status, 'INVALID_SIGNATURE');
  assert.equal((await adapter.verifyWecomCallbackPost(request(xml().replace('program_notify', 'change_contact')), 'data')).status, 'INVALID_RECEIVER');
});
test('existing signed suite instructions retain their receiver contract on both configured routes', async () => {
  for (const kind of ['instruction', 'data']) {
    const result = await adapter.verifyWecomCallbackPost(request('<xml><InfoType>suite_ticket</InfoType><SuiteId>suite-fixture</SuiteId></xml>', suite), kind);
    assert.equal(result.ok, true);
    assert.equal(result.eventType, 'suite_ticket');
  }
});
test('events route captures only an active suite+corp grant; duplicates are idempotent and no instruction handler runs', async () => {
  let active = true, writes = new Map(), instructionCalls = 0;
  const notification = loadTypescriptModule(path.join(root, 'lib/wecom/datazone-notification.ts'), {
    '@/lib/prisma': {prisma:{wecomAuthorization:{findFirst:async ({where}) => {
      assert.equal(where.suiteId, suite);assert.equal(where.authorizationStatus, 'active');assert.equal(where.cancelledAt, null);
      assert.equal(where.enterprise.enterpriseStatus, 'active');return active && where.corpId === corp ? {enterpriseId:'tenant-fixture'} : null;
    }},wecomDataZoneNotification:{createMany:async ({data,skipDuplicates})=>{
      assert.equal(skipDuplicates,true);for(const row of data){assert.equal(row.enterpriseId,'tenant-fixture');writes.set(row.notifyIdHash,row);}
    }}}},
    '@/lib/wecom/configuration':{configuredSuiteId:()=>suite},
    '@/lib/wecom/datazone-client':{opaqueHash:s=>crypto.createHash('sha256').update(s).digest('hex')},
    '@/lib/wecom/secret-store':{encryptWecomCredential:()=> 'fixture-ciphertext'}
  });
  const route = loadTypescriptModule(path.join(root, 'app/api/wecom/events/route.ts'), {
    'next/server':{NextResponse:Response},
    '@/lib/wecom/callback-service-adapter':adapter,
    '@/lib/wecom/datazone-notification':notification,
    '@/lib/wecom/authorization-service':{wecomInstructionType:()=>{instructionCalls++;return 'ignored';},handleWecomInstruction:async()=>{instructionCalls++;},logWecomAuthorizationFailure:()=>{}},
    '@/lib/wecom/authorization-notifications':{}
  });
  for(let i=0;i<2;i++){const response=await route.POST(request());assert.equal(response.status,200);assert.equal(await response.text(),'success');}
  assert.equal(writes.size,1);assert.equal(instructionCalls,0);
  active=false;assert.equal((await route.POST(request())).status,403);assert.equal(writes.size,1);
  active=true;assert.equal((await route.POST(request(xml('foreign-corp'),'foreign-corp'))).status,403);assert.equal(writes.size,1);
  assert.equal((await route.POST(request(xml().replace('>sys<','>untrusted<')))).status,403);assert.equal(writes.size,1);
  assert.equal((await route.POST(request(xml().replace(/<CreateTime>.*?<\/CreateTime>/,'<CreateTime>1</CreateTime>')))).status,403);assert.equal(writes.size,1);
});
