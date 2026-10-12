const assert=require('node:assert/strict');
const base=process.argv[2]||'https://market.zhengmu.cn';
assert.ok(['https://market.zhengmu.cn','http://127.0.0.1:3255'].includes(base));
async function get(path,ua){return fetch(base+path,{redirect:'manual',headers:{Host:'market.zhengmu.cn',...(ua?{'User-Agent':ua}:{})},signal:AbortSignal.timeout(15000)});}
(async()=>{
  const health=await get('/api/health');assert.equal(health.status,200);assert.equal(health.headers.get('x-marketclaw-release'),'v1.4.8');
  for(const target of ['reply','advisor','arsenal','action-log']){
    const entry=await get('/wecom?target='+target);assert.ok([302,307].includes(entry.status));
    const next=new URL(entry.headers.get('location'),base);assert.equal(next.pathname,'/api/wecom/oauth/start');assert.equal(next.searchParams.get('target'),target);
    const start=await get(next.pathname+next.search);assert.equal(start.status,302);
    const official=new URL(start.headers.get('location'));assert.equal(official.origin,'https://open.weixin.qq.com');assert.equal(official.searchParams.get('redirect_uri'),'https://market.zhengmu.cn/api/wecom/oauth/callback');assert.equal(official.searchParams.get('scope'),'snsapi_base');
    const old=await get('/wecom-sidebar/'+target,'Mozilla/5.0 wxwork/4.1 SYNTHETIC_ROUTE_PROBE');const oldNext=new URL(old.headers.get('location'),base);assert.equal(oldNext.pathname,'/wecom');assert.equal(oldNext.searchParams.get('target'),target);
    const ordinary=await get('/wecom-sidebar/'+target,'Mozilla/5.0 SYNTHETIC_BROWSER_PROBE');assert.equal(new URL(ordinary.headers.get('location'),base).pathname,'/login');
    console.log(JSON.stringify({target,oauthEntry:'PASS',oldToolbarCompatibility:'PASS',ordinaryBrowserAuthBoundary:'PASS',realMobileLogin:'NOT_ASSERTED_BY_PROBE'}));
  }
  assert.equal((await get('/api/admin')).status,401);
  console.log('PRODUCTION_ENTRY_SMOKE=PASS NO_EMPLOYEE_CODE_OR_SESSION_FABRICATED');
})().catch(e=>{console.error({status:'FAIL',name:e.name,message:e.message});process.exitCode=1;});
