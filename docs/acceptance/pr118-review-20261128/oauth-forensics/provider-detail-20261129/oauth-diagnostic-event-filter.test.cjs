'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const {sanitize}=require('./oauth-diagnostic-event-filter.cjs');
const sample={scope:'wecom_oauth',event:'WECOM_OAUTH_CALLBACK_FAILED',at:'2026-11-29T03:00:00.000Z',correlation:'0123456789abcdef',operation:'suite_access_token',errorType:'WecomProviderError',errorCode:'WECOM_40001',httpStatus:200,providerErrorCode:40001,requestStartedAt:'2026-11-29T02:59:59.000Z',responseReceivedAt:'2026-11-29T03:00:00.000Z'};
test('allowlist retains diagnostic fields but drops sensitive and unknown fields',()=>{
const result=sanitize({...sample,message:'SECRET_SENTINEL',token:'TOKEN_SENTINEL',cookie:'COOKIE_SENTINEL',code:'CODE_SENTINEL',userId:'USER_SENTINEL',chat:'CHAT_SENTINEL',cause:{stack:'STACK_SENTINEL'}});
assert.deepEqual(result,sample);assert(!JSON.stringify(result).includes('SENTINEL'));
});
test('invalid event identity is discarded; malformed field values cannot pass',()=>{
assert.equal(sanitize({...sample,event:'other'}),null);assert.equal(sanitize({...sample,correlation:'TOKEN_SENTINEL'}),null);assert.equal(sanitize({...sample,at:'SECRET_SENTINEL'}),null);
const result=sanitize({...sample,errorCode:'WECOM_SECRET_SENTINEL',operation:'TOKEN_SENTINEL',httpStatus:'200',providerErrorCode:'40001',requestStartedAt:'COOKIE_SENTINEL',responseReceivedAt:'CODE_SENTINEL'});
assert.equal(result.errorCode,'UNCLASSIFIED');for(const k of ['httpStatus','providerErrorCode','requestStartedAt','responseReceivedAt'])assert.equal(result[k],null);assert(!JSON.stringify(result).includes('SENTINEL'));
});
test('CLI streams only safe matching events from prefixed logs and never emits arbitrary lines',()=>{
const p=spawnSync(process.execPath,[require.resolve('./oauth-diagnostic-event-filter.cjs'),'--filter'],{input:'SECRET_SENTINEL\nnot-json\n2026-11-29T03:00:01.000Z '+JSON.stringify({...sample,secret:'TOKEN_SENTINEL'})+'\n',encoding:'utf8'});
assert.equal(p.status,0);assert.deepEqual(JSON.parse(p.stdout),sample);assert.equal(p.stderr,'');assert(!p.stdout.includes('SENTINEL'));
});
