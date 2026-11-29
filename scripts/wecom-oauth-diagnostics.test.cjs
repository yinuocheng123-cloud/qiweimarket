'use strict';
// Synthetic provider/DB only. No production configuration or network.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const loaderPath = path.join(__dirname, 'typescript-module-loader.js');
function setup(scenario = {}) {
  delete require.cache[require.resolve(loaderPath)];
  const {loadTypescriptModule: load} = require(loaderPath);
  const config = {suiteId:'synthetic-suite',suiteSecret:'SECRET_SENTINEL',appOrigin:'https://test.invalid'};
  let tokenCalls=0, identityCalls=0, businessAccess=0;
  const provider = load(path.join(root,'lib/wecom/provider-client.ts'),{
    '@/lib/prisma':{prisma:{wecomSuiteCredential:{findUnique:async()=>scenario.missing?null:{suiteTicketCiphertext:'CIPHER_SENTINEL',ticketUpdatedAt:new Date()}}}},
    '@/lib/wecom/configuration':{thirdPartyConfiguration:()=>config},
    '@/lib/wecom/secret-store':{decryptWecomCredential:()=> 'TICKET_SENTINEL'}
  });
  const diagnostic = load(path.join(root,'lib/wecom/oauth-observability.ts'));
  const fetcher = async url => {
    const endpoint = new URL(url).pathname;
    if(endpoint === '/cgi-bin/service/get_suite_token') {
      tokenCalls++;
      if(scenario.delay) await scenario.delay;
      if(scenario.http) return new Response('{}',{status:scenario.http});
      if(scenario.invalidJson) return new Response('BODY_SENTINEL');
      return Response.json(scenario.suite ?? {errcode:0,suite_access_token:'TOKEN_SENTINEL',expires_in:7200});
    }
    assert.equal(endpoint,'/cgi-bin/service/auth/getuserinfo3rd');
    identityCalls++;
    if(scenario.identityHttp) return new Response('{}',{status:scenario.identityHttp});
    if(scenario.transport) throw scenario.transport;
    return Response.json(scenario.identity ?? {errcode:0,CorpId:'synthetic-corp',UserId:'synthetic-member'});
  };
  const forbidden=()=>{businessAccess++;throw Error('UNEXPECTED_BUSINESS_ACCESS');};
  const route=load(path.join(root,'app/api/wecom/oauth/callback/route.ts'),{
    '@/lib/prisma':{prisma:new Proxy({},{get:forbidden})},
    '@/lib/auth/session':{createMarketClawSession:forbidden,MARKETCLAW_SESSION_COOKIE:'synthetic-session',MARKETCLAW_SESSION_MAX_AGE_SECONDS:28800},
    '@/lib/wecom/configuration':{thirdPartyConfiguration:()=>config},
    '@/lib/wecom/provider-client':{getTrustedEmployeeIdentity:code=>scenario.thrown?Promise.reject(scenario.thrown):provider.getTrustedEmployeeIdentity(code,fetcher)},
    '@/lib/wecom/employee-onboarding':{onboardAuthorizedSalesMember:forbidden},
    '@/lib/wecom/member-identity':{ensureWecomMemberIdentity:forbidden},
    '@/lib/wecom/browser-state':{verifiedWecomOAuthTarget:()=> 'reply',WECOM_OAUTH_STATE_COOKIE:'synthetic-state-cookie'},
    '@/lib/wecom/oauth-entry':{wecomOAuthDestination:()=>'/wecom-sidebar/reply'},
    '@/lib/wecom/oauth-observability':{
      ...diagnostic,
      wecomOAuthCorrelation:async value=>crypto.createHash('sha256').update(value).digest('hex').slice(0,16)
    }
  });
  const request=(state='STATE_SENTINEL',valid=true)=>({nextUrl:new URL('https://test.invalid/api/wecom/oauth/callback?code=CODE_SENTINEL&state='+state),cookies:{get:()=>({value:valid?state:'MISMATCH_SENTINEL'})}});
  return {provider,diagnostic,fetcher,route,request,counts:()=>({tokenCalls,identityCalls,businessAccess})};
}
async function capture(fn) {
  const logs=[];const previous=console.info;
  console.info=line=>logs.push(JSON.parse(line));
  try {return {result:await fn(),logs};}finally{console.info=previous;}
}
const cases=[
  {label:'missing ticket',missing:true,code:'SUITE_TICKET_MISSING',operation:'suite_access_token'},
  {label:'suite provider rejection',suite:{errcode:40001,errmsg:'SECRET_SENTINEL'},code:'WECOM_40001',operation:'suite_access_token'},
  {label:'suite HTTP failure',http:403,code:'HTTP_403',operation:'suite_access_token'},
  {label:'suite invalid JSON',invalidJson:true,code:'INVALID_RESPONSE',operation:'suite_access_token'},
  {label:'suite missing token',suite:{errcode:0},code:'SUITE_TOKEN_MISSING',operation:'suite_access_token'},
  {label:'identity code rejection',identity:{errcode:40029,errmsg:'CODE_SENTINEL'},code:'WECOM_40029',operation:'oauth_employee_identity'},
  {label:'identity incomplete',identity:{errcode:0,CorpId:'synthetic-corp'},code:'EMPLOYEE_IDENTITY_INCOMPLETE',operation:'oauth_employee_identity'},
  {label:'same code at identity endpoint',identity:{errcode:40001},code:'WECOM_40001',operation:'oauth_employee_identity'},
  {label:'identity HTTP failure',identityHttp:503,code:'HTTP_503',operation:'oauth_employee_identity'}
];
for(const scenario of cases)test('callback distinguishes '+scenario.label+' without secrets or sessions',async()=>{
  const s=setup(scenario);
  const {result,logs}=await capture(()=>s.route.GET(s.request()));
  assert.equal(result.status,302);
  assert.equal(result.headers.get('location'),'https://test.invalid/wecom/status?code=OAUTH_FAILED');
  assert.equal(result.headers.get('set-cookie'),null);
  assert.equal(s.counts().businessAccess,0);
  assert.deepEqual(logs.map(x=>x.event),['WECOM_OAUTH_CALLBACK_RECEIVED','WECOM_OAUTH_CODE_RECEIVED','WECOM_OAUTH_CALLBACK_FAILED']);
  const failure=logs.at(-1);
  assert.equal(failure.errorCode,scenario.code);assert.equal(failure.operation,scenario.operation);
  assert.equal(failure.errorType,'WecomProviderError');
  assert.equal(failure.correlation,logs[0].correlation);
  assert.deepEqual(Object.keys(failure).sort(),['at','correlation','errorCode','errorType','event','httpStatus','operation','providerErrorCode','requestStartedAt','responseReceivedAt','scope']);
  assert.equal(failure.httpStatus,scenario.missing?null:(scenario.http||scenario.identityHttp||200));
  assert.equal(failure.providerErrorCode,scenario.missing||scenario.http||scenario.identityHttp||scenario.invalidJson?null:(scenario.identity?.errcode??scenario.suite?.errcode??null));
  if(scenario.missing) {assert.equal(failure.requestStartedAt,null);assert.equal(failure.responseReceivedAt,null);}
  else {assert(Number.isFinite(Date.parse(failure.requestStartedAt)));assert(Number.isFinite(Date.parse(failure.responseReceivedAt)));assert(Date.parse(failure.responseReceivedAt)>=Date.parse(failure.requestStartedAt));}
  assert(!JSON.stringify(logs).includes('SENTINEL'));
});
test('unclassified error names, codes, operations and bodies never escape through callback',async()=>{
  const error=Object.assign(new Error('PASSWORD_SENTINEL'),{name:'COOKIE_SENTINEL',code:'WECOM_SECRET_SENTINEL',operation:'https://test.invalid/?code=CODE_SENTINEL',response:{token:'TOKEN_SENTINEL'}});
  const s=setup({thrown:error});
  const {logs,result}=await capture(()=>s.route.GET(s.request()));
  assert.equal(result.status,302);
  assert.deepEqual(Object.fromEntries(['errorType','errorCode','operation'].map(k=>[k,logs.at(-1)[k]])),{errorType:'UnknownError',errorCode:'UNCLASSIFIED',operation:'unknown'});
  assert(!JSON.stringify(logs).includes('SENTINEL'));
});
test('strict numeric code format rejects payloads while retaining useful provider codes',()=>{
  const s=setup();
  for(const code of ['WECOM_40001\nSECRET_SENTINEL','HTTP_999','WECOM_12345678','WECOM_SECRET','P2002_TOKEN',{},null,42])
    assert.equal(s.diagnostic.wecomOAuthFailureDetails(Object.assign(new Error(),{code})).errorCode,'UNCLASSIFIED');
  for(const code of ['WECOM_-1','WECOM_48002','HTTP_403','P2002'])
    assert.equal(s.diagnostic.wecomOAuthFailureDetails(Object.assign(new Error(),{code})).errorCode,code);
  assert.equal(s.diagnostic.wecomOAuthFailureDetails('TOKEN_SENTINEL').errorCode,'UNCLASSIFIED');
});
test('state rejection makes no provider or business calls and signs no session',async()=>{
  const s=setup();
  const {result,logs}=await capture(()=>s.route.GET(s.request('STATE_SENTINEL',false)));
  assert.equal(result.headers.get('location'),'https://test.invalid/wecom/status?code=INVALID_OAUTH');
  assert.equal(result.headers.get('set-cookie'),null);
  assert.deepEqual(s.counts(),{tokenCalls:0,identityCalls:0,businessAccess:0});
  assert.equal(logs.at(-1).event,'WECOM_OAUTH_CALLBACK_REJECTED');
});
test('successful identity resolution retains caching and exact provider identity',async()=>{
  const s=setup();
  for(let i=0;i<2;i++)assert.deepEqual(await s.provider.getTrustedEmployeeIdentity('CODE_SENTINEL',s.fetcher),{corpId:'synthetic-corp',userId:'synthetic-member'});
  assert.deepEqual(s.counts(),{tokenCalls:1,identityCalls:2,businessAccess:0});
});
test('concurrent shared token failure retains request correlations without mutating shared error',async()=>{
  let release;
  const delay=new Promise(resolve=>release=resolve);
  const s=setup({suite:{errcode:40001},delay});
  const {logs}=await capture(async()=>{
    const original=s.provider.getSuiteAccessToken(s.fetcher).catch(e=>e);
    const responses=['STATE_A_SENTINEL','STATE_B_SENTINEL'].map(state=>s.route.GET(s.request(state)));
    release();
    await Promise.all(responses);
    const shared=await original;
    assert.equal(shared.code,'WECOM_40001');assert.equal(shared.operation,undefined);
  });
  const failures=logs.filter(x=>x.event==='WECOM_OAUTH_CALLBACK_FAILED');
  assert.equal(failures.length,2);
  assert.equal(new Set(failures.map(x=>x.correlation)).size,2);
  assert(failures.every(x=>x.errorCode==='WECOM_40001'&&x.operation==='suite_access_token'));
  assert.equal(s.counts().tokenCalls,1);
  assert.equal(s.counts().businessAccess,0);
  assert(!JSON.stringify(logs).includes('SENTINEL'));
});

test('response metadata and original cause survive shared-token wrapping without mutation',async()=>{
  let release;const delay=new Promise(resolve=>release=resolve);
  const s=setup({suite:{errcode:40001},delay});
  const original=s.provider.getSuiteAccessToken(s.fetcher).catch(e=>e);
  const wrapped=s.provider.getTrustedEmployeeIdentity('CODE_SENTINEL',s.fetcher).catch(e=>e);
  release();
  const [a,b]=await Promise.all([original,wrapped]);
  assert.notEqual(a,b);assert.equal(b.cause,a);
  assert.equal(a.operation,undefined);assert.equal(b.operation,'suite_access_token');
  assert.equal(b.code,a.code);assert.equal(b.name,a.name);
  assert.equal(b.request,a.request);
  assert.equal(b.request.httpStatus,200);assert.equal(b.request.providerErrorCode,40001);
  assert.equal(s.counts().tokenCalls,1);
});
test('non-provider transport error is rethrown unchanged and does not expose its message',async()=>{
  const transport=new TypeError('TOKEN_SENTINEL');const s=setup({transport});
  await assert.rejects(s.provider.getTrustedEmployeeIdentity('CODE_SENTINEL',s.fetcher),e=>e===transport);
  const fields=s.diagnostic.wecomOAuthFailureDetails(transport);
  assert.equal(fields.errorType,'TypeError');assert.equal(fields.httpStatus,null);
  assert.equal(fields.providerErrorCode,null);
  assert(!JSON.stringify(fields).includes('SENTINEL'));
});
test('only bounded numeric and timestamp metadata can enter structured logs',()=>{
  const s=setup();
  for(const request of [
    {httpStatus:'TOKEN_SENTINEL',providerErrorCode:'40001',requestStartedAt:'COOKIE_SENTINEL',responseReceivedAt:'CODE_SENTINEL'},
    {httpStatus:700,providerErrorCode:Infinity,requestStartedAt:'2026-13-32T00:00:00.000Z',responseReceivedAt:'https://test.invalid/?token=TOKEN_SENTINEL'},
    {httpStatus:200.5,providerErrorCode:12345678,requestStartedAt:123,responseReceivedAt:null}
  ]){
    const fields=s.diagnostic.wecomOAuthFailureDetails(Object.assign(new Error('SECRET_SENTINEL'),{request}));
    for(const key of ['httpStatus','providerErrorCode','requestStartedAt','responseReceivedAt'])assert.equal(fields[key],null);
    assert(!JSON.stringify(fields).includes('SENTINEL'));
  }
});
