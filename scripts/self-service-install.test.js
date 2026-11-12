const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),path=require('node:path');
const {loadTypescriptModule}=require('./typescript-module-loader');
let suite='synthetic-suite-a';
const receipts=new Map();
let member={id:'admin-a',identityId:'identity-a',enterpriseId:'tenant-a',role:'admin',enabled:true,identity:{enabled:true,authVersion:1},enterprise:{enterpriseStatus:'active'}};
let queue=Promise.resolve();
const prisma={
 accountAuditEvent:{createMany:async({data})=>{for(const r of data)if(!receipts.has(r.id))receipts.set(r.id,structuredClone(r));},create:async({data})=>{if(receipts.has(data.id))throw Error('duplicate');receipts.set(data.id,structuredClone(data));return data;},findUnique:async({where})=>receipts.get(where.id)||null},
 user:{findFirst:async({where})=>Object.entries(where).every(([key,value])=>member[key]===value)?structuredClone(member):null},
 $transaction:async fn=>{const previous=queue;let release;queue=new Promise(r=>release=r);await previous;const snapshot=structuredClone(receipts);try{return await fn(prisma);}catch(e){receipts.clear();for(const [k,v]of snapshot)receipts.set(k,v);throw e;}finally{release();}}
};
process.env.MARKETCLAW_SESSION_SECRET=crypto.randomBytes(32).toString('hex');
const api=loadTypescriptModule(path.resolve(__dirname,'../lib/wecom/self-service-install.ts'),{
 '@/lib/wecom/configuration':{configuredSuiteId:()=>suite},
 '@/lib/prisma':{prisma}
});
test('enterprise target is server-derived, role-revalidated, nontransferable and never selected from CorpID',async()=>{
 const identity={userId:'admin-a',identityId:'identity-a',enterpriseId:'tenant-a'};
 const state=await api.createSelfServiceTenantInstallState(identity);assert.ok(state.startsWith('T'));
 await api.claimSelfServiceInstall(state,'code-for-a');
 const hash=crypto.createHash('sha256').update('code-for-a').digest('hex');
 assert.equal(await api.selfServiceInstallTarget(prisma,hash),'tenant-a');
 await assert.rejects(()=>api.createSelfServiceTenantInstallState({...identity,enterpriseId:'tenant-b'}),/ADMIN_REQUIRED/);
 await assert.rejects(()=>api.createSelfServiceTenantInstallState({...identity,identityId:null}),/ADMIN_REQUIRED/);
 member.role='sales';await assert.rejects(()=>api.selfServiceInstallTarget(prisma,hash),/ADMIN_REQUIRED/);member.role='admin';
 member.identity.authVersion++;await assert.rejects(()=>api.selfServiceInstallTarget(prisma,hash),/ADMIN_REQUIRED/);member.identity.authVersion--;
 member.enterprise.enterpriseStatus='suspended';await assert.rejects(()=>api.selfServiceInstallTarget(prisma,hash),/ADMIN_REQUIRED/);member.enterprise.enterpriseStatus='active';
 const another=await api.createSelfServiceTenantInstallState(identity);
 await assert.rejects(()=>api.claimSelfServiceInstall(another,'code-for-a'),/ALREADY_USED/);
 assert.equal(await api.selfServiceInstallTarget(prisma,'unknown-hash'),null);
 await assert.rejects(()=>api.claimSelfServiceInstall(api.createSelfServiceInstallState(Date.now(),true),'unregistered'),/INVALID/);
});
test('public installation state is signed, bounded, expires and is suite-bound',()=>{
 const now=1794440000000,state=api.createSelfServiceInstallState(now);
 assert.match(state,/^[A-Za-z0-9]{1,128}$/);assert.equal(api.verifySelfServiceInstallState(state,now),true);
 assert.equal(api.verifySelfServiceInstallState(state,now+600000),false);
 assert.equal(api.verifySelfServiceInstallState(state,now-61000),false);
 const replacement=state.endsWith('a')?'b':'a';assert.equal(api.verifySelfServiceInstallState(state.slice(0,-1)+replacement,now),false);
 suite='synthetic-suite-b';assert.equal(api.verifySelfServiceInstallState(state,now),false);suite='synthetic-suite-a';
 assert.equal(api.verifySelfServiceInstallState('install.invalid',now),false);
});
test('nonce claims allow only same-code retry, reject concurrent different-code use, and persist no raw secrets',async()=>{
 receipts.clear();
 const now=Date.now(),state=api.createSelfServiceInstallState(now),code=crypto.randomBytes(18).toString('hex');
 await Promise.all([api.claimSelfServiceInstall(state,code,now),api.claimSelfServiceInstall(state,code,now)]);
 await assert.rejects(()=>api.claimSelfServiceInstall(state,'another-code',now),/ALREADY_USED/);
 await assert.rejects(()=>api.claimSelfServiceInstall(state,code,now+600000),/INVALID/);
 const stored=JSON.stringify([...receipts.values()]);assert.ok(!stored.includes(code));assert.ok(!stored.includes(state));assert.equal(receipts.size,1);
 const second=api.createSelfServiceInstallState(now);
 const results=await Promise.allSettled([api.claimSelfServiceInstall(second,'a',now),api.claimSelfServiceInstall(second,'b',now)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected').length,1);
});
