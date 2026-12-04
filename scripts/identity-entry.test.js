const assert=require('node:assert/strict');
const {test}=require('node:test');
const path=require('node:path');
const fs=require('node:fs');
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const ts=require('typescript');
const {loadTypescriptModule}=require('./typescript-module-loader');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const production='4ba254ecbe096a169babfa2a049938f616c0b14d';
const accepted='fbe7e719d35d71ce889c66af5a6883185f53b3c1';
const lifecycleBaseline='7dd942af7a26a8b92b8139750a0e0767169daa46';
test('unmodified production and accepted candidate reproduce wrong platform return target in executable source',()=>{
  for(const revision of [production,accepted]){
    const source=execFileSync('git',['show',revision+':app/login/page.tsx'],{cwd:root,encoding:'utf8'});
    const fn=source.slice(source.indexOf('function redirectTarget('),source.indexOf('export default function LoginPage'));
    const js=ts.transpileModule(fn,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    const actual=vm.runInNewContext(js+'\nredirectTarget("platform_admin")',{URLSearchParams,window:{location:{search:'?redirect=%2Fwecom-sidebar%2Fcustomer-sandbox'}}});
    assert.equal(actual,'/wecom-sidebar/customer-sandbox');
    const platform=execFileSync('git',['show',revision+':app/platform/page.tsx'],{cwd:root,encoding:'utf8'});
    assert.match(platform,/href="\/">返回登录身份首页/);
  }
});
const {loginTarget}=loadTypescriptModule(path.join(root,'lib/auth/login-target.ts'));
test('login navigation respects all three server roles and preserves legal deep links',()=>{
  for(const target of ['/','/platform','/admin','/wecom-sidebar/customer-sandbox',null])assert.equal(loginTarget('platform_admin',target),'/platform');
  assert.equal(loginTarget('admin','/platform'),'/admin');assert.equal(loginTarget('sales','/platform'),'/');
  assert.equal(loginTarget('sales','/admin'),'/');assert.equal(loginTarget('admin','/admin/members'),'/admin/members');
  for(const role of ['admin','sales'])assert.equal(loginTarget(role,'/wecom-sidebar/reply?customerId=synthetic'),'/wecom-sidebar/reply?customerId=synthetic');
  assert.equal(loginTarget('unknown','/'),'/login');
});
test('login target cannot be an external origin, API, login loop or normalized privilege path',()=>{
  for(const target of ['//evil.invalid','https://evil.invalid','/\\evil.invalid','/login?redirect=/','/api/auth/login','/wecom-sidebar/../platform','/wecom-sidebar/../admin','/\nevil.invalid','/%2f%2fevil.invalid'])assert.equal(loginTarget('sales',target),'/');
});
test('real identity functions and page boundary retain subject, enabled, role, authVersion and DB-error checks',async()=>{
  const saved=process.env.AUTH_MODE;process.env.AUTH_MODE='required';
  let session=null,user=null,platform=null,error=null,userReads=0,platformReads=0;
  class Redirect extends Error{constructor(location){super('redirect');this.location=location;}}
  const overrides={
    '@/lib/prisma':{prisma:{user:{findUnique:async()=>{userReads++;if(error)throw error;return user;}},platformAdmin:{findUnique:async()=>{platformReads++;if(error)throw error;return platform;}}}},
    'next/headers':{cookies:async()=>({get:()=>({value:'SYNTHETIC-NOT-A-CREDENTIAL'})})},
    '@/lib/auth/session':{MARKETCLAW_SESSION_COOKIE:'marketclaw_v1_session',verifyMarketClawSession:async()=>session},
    'next/navigation':{redirect:location=>{throw new Redirect(location);}},
    '../admin/admin.css':{}
  };
  const auth=loadTypescriptModule(path.join(root,'lib/auth-mode.ts'),overrides);
  const {requireWorkspacePageIdentity:workspace}=loadTypescriptModule(path.join(root,'lib/auth/workspace-page-identity.ts'),overrides);
  const {default:platformLayout}=loadTypescriptModule(path.join(root,'app/platform/layout.tsx'),overrides);
  const redirects=(promise,location)=>assert.rejects(promise,e=>e instanceof Redirect&&e.location===location);
  try{
    await redirects(workspace('/'),'/login?redirect=%2F');assert.equal(userReads+platformReads,0);
    session={subject:'platform',email:'synthetic-platform@example.invalid'};platform={id:'p',name:'test',email:session.email,enabled:true,identity:{id:'pi',enabled:true,authVersion:0,mustChangePassword:false}};
    await assert.rejects(auth.requireApplicationIdentity(),auth.AuthenticationRequiredError);assert.equal(userReads,0);
    await redirects(workspace('/'),'/platform');await redirects(workspace('/wecom-sidebar/customer-sandbox'),'/platform');assert.equal(userReads,0);
    assert.equal(await platformLayout({children:'platform-only'}),'platform-only');
    platform.enabled=false;await redirects(workspace('/'),'/login?redirect=%2F');await redirects(platformLayout({children:'hidden'}),'/login?redirect=%2Fplatform');
    session={subject:'enterprise',email:'synthetic-sales@example.invalid',authVersion:2};
    user={id:'u',name:'test',email:session.email,role:'sales',enabled:true,authVersion:2,enterpriseId:'tenant-a',enterprise:{name:'A',enterpriseStatus:'active'},identity:{id:'ui',enabled:true,get authVersion(){return user.authVersion;},mustChangePassword:false}};
    for(const role of ['admin','sales']){user.role=role;const result=await workspace('/');assert.equal(result.role,role);assert.equal(result.enterpriseId,'tenant-a');}
    await assert.rejects(auth.requirePlatformAdminIdentity(),auth.AuthenticationRequiredError);
    await assert.rejects(auth.requireAdminIdentity(),auth.AuthorizationRequiredError);
    for(const invalid of [{enabled:false},{authVersion:3},{role:'platform_admin'}]){
      const original={...user};Object.assign(user,invalid);await redirects(workspace('/wecom-sidebar/reply'),'/wecom?target=reply');await redirects(workspace('/wecom-sidebar/reply',true),'/wecom/status?code=SESSION_IDENTITY_REJECTED');Object.assign(user,original);
    }
    for(const invalid of [{enabled:false},{mustChangePassword:true}]){
      const original={enabled:user.identity.enabled,mustChangePassword:user.identity.mustChangePassword};Object.assign(user.identity,invalid);
      await redirects(workspace('/'),'/login?redirect=%2F');Object.assign(user.identity,original);
    }
    user=null;await redirects(workspace('/'),'/login?redirect=%2F');
    error=new Error('database unavailable');await assert.rejects(workspace('/'),e=>e===error);
    session={subject:'platform',email:'synthetic-platform@example.invalid'};await assert.rejects(workspace('/'),e=>e===error);await assert.rejects(platformLayout({children:null}),e=>e===error);
  }finally{if(saved===undefined)delete process.env.AUTH_MODE;else process.env.AUTH_MODE=saved;}
});
test('website/platform sessions and enterprise lifecycle remain protected with scoped WeCom revocation',async()=>{
  const originalSession=execFileSync('git',['show',lifecycleBaseline+':lib/auth/session.ts'],{cwd:root,encoding:'utf8'}).replace(/\r\n/g,'\n');
  const session=read('lib/auth/session.ts').replace(/\r\n/g,'\n');
  const unchangedBoundary='export async function createPlatformImpersonationSession';
  assert.equal(session.slice(session.indexOf(unchangedBoundary)),originalSession.slice(originalSession.indexOf(unchangedBoundary)));
  assert.match(session,/const SESSION_MAX_AGE_SECONDS = 8 \* 60 \* 60/);
  const proxy=read('proxy.ts');
  assert.match(proxy,/const wecomTarget = wecomOAuthTargetForDestination\(pathname\)/);
  // What the real middleware does, with sessions signed by the real session module, in place of two patterns
  // over the middleware source: a sidebar entry re-enters WeCom OAuth under its own fixed target when there is
  // no validly signed session or the client is WeCom, while a signed website or platform session in an ordinary
  // browser is kept and an OAuth return is not sent round again. The per-entry and manual-selection cases
  // live in wecom-real-entry-routing.test.js.
  const savedMode=process.env.AUTH_MODE,savedSecret=process.env.MARKETCLAW_SESSION_SECRET;
  process.env.AUTH_MODE='required';process.env.MARKETCLAW_SESSION_SECRET='synthetic-identity-entry-secret-at-least-32-bytes';
  try{
    const middleware=loadTypescriptModule(path.join(root,'proxy.ts'),{'@/lib/wecom/oauth-observability':{logWecomOAuth:()=>{}}});
    const {createMarketClawSession}=loadTypescriptModule(path.join(root,'lib/auth/session.ts'));
    const visit=async(pathname,userAgent,cookie)=>{
      const nextUrl=new URL('https://market.zhengmu.cn'+pathname);nextUrl.clone=()=>new URL(nextUrl.href);
      const response=await middleware.proxy({nextUrl,headers:{get:name=>name.toLowerCase()==='user-agent'?userAgent:null},cookies:{get:name=>name==='marketclaw_v1_session'&&cookie?{value:cookie}:undefined}});
      return [response.status,response.headers.get('location')];
    };
    const browser='Mozilla/5.0 Chrome/140',wecom='Mozilla/5.0 MicroMessenger/8.0 wxwork/4.1';
    const enterprise=await createMarketClawSession('synthetic-sales@example.invalid','enterprise');
    const platform=await createMarketClawSession('synthetic-platform@example.invalid','platform');
    const forged=platform.split('.')[0]+'.'+enterprise.split('.')[1];
    for(const target of ['reply','customer-sandbox']){
      const page='/wecom-sidebar/'+target,oauth=[307,'https://market.zhengmu.cn/wecom?target='+target];
      for(const agent of [browser,wecom])for(const cookie of [undefined,forged])assert.deepEqual(await visit(page,agent,cookie),oauth);
      for(const cookie of [enterprise,platform]){
        assert.deepEqual(await visit(page,wecom,cookie),oauth);
        assert.deepEqual(await visit(page,browser,cookie),[200,null]);
        assert.deepEqual(await visit(page+'?wecomOauth=1',wecom,cookie),[200,null]);
      }
    }
  }finally{
    if(savedMode===undefined)delete process.env.AUTH_MODE;else process.env.AUTH_MODE=savedMode;
    if(savedSecret===undefined)delete process.env.MARKETCLAW_SESSION_SECRET;else process.env.MARKETCLAW_SESSION_SECRET=savedSecret;
  }
  assert.match(proxy,/wecomTarget && request\.nextUrl\.searchParams\.get\("wecomOauth"\) === "1"/);
  assert.match(proxy,/const session = await verifyMarketClawSession/);
  assert.match(proxy,/if \(session\)/);
  assert.match(read('app/api/auth/login/route.ts'),/identity\.platformAdministrators\.find/);
  assert.match(read('app/api/auth/login/route.ts'),/identity\.enterpriseMemberships\.find/);
  assert.match(read('app/api/auth/login/route.ts'),/if \(!validEnterpriseUser && !validPlatformAdministrator\)/);
  assert.match(read('app/api/auth/login/route.ts'),/user\.enterprise\.enterpriseStatus === "active"/);
  assert.match(read('lib/auth-mode.ts'),/enterpriseIsUsable\(user\.enterprise\.enterpriseStatus\)/);
  assert.match(read('app/api/auth/login/route.ts'),/path: "\/"/);
  assert.match(read('lib/auth/session.ts'),/const SESSION_COOKIE = "marketclaw_v1_session"/);
  assert.doesNotMatch(read('lib/auth/workspace-page-identity.ts'),/\.delete\(|\.set\(|\.update\(/);
  assert.match(read('components/wecom-sales-page.tsx'),/enterpriseId: identity.enterpriseId/);
});
