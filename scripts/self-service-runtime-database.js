'use strict';
// Real local PostgreSQL transactions; official provider responses are synthetic.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),path=require('node:path'),fs=require('node:fs');
const root=process.env.SELF_SERVICE_ROOT||path.resolve(__dirname,'..');
const {PrismaClient}=require(path.join(root,'node_modules/@prisma/client'));
const {loadTypescriptModule}=require(path.join(root,'scripts/typescript-module-loader'));
const target=new URL(process.env.DATABASE_URL||'');
assert.ok(['127.0.0.1','localhost'].includes(target.hostname)&&/test|_ci/.test(target.pathname),'local test database required');
const db=new PrismaClient(),suite='self-db-'+crypto.randomBytes(8).toString('hex');
Object.assign(process.env,{WECOM_SUITE_ID:suite,WECOM_CREDENTIAL_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64'),MARKETCLAW_SESSION_SECRET:crypto.randomBytes(48).toString('base64url')});
const provider={programId:'synthetic-program',modelAbilityId:'synthetic-ability',modelId:'synthetic-model',programVersion:'test-v1',applicationVersion:'test-v1',contractVersion:'three-strategy-v1'};
process.env.WECOM_DATAZONE_PROVIDER_JSON=JSON.stringify(provider);delete process.env.WECOM_DATAZONE_CORPS_JSON;
let mode='ready',calls=[], tokenCalls=0;
const originalFetch=global.fetch;
global.fetch=async(url,options={})=>{
 const endpoint=new URL(url).pathname.split('/').pop();calls.push(endpoint);
 if(endpoint==='get_permissions')return Response.json({errcode:0,app_permissions:mode==='no-permission'?['datazone:data:chat']:['datazone:data:chat','datazone:data:knowledge_base']});
 if(endpoint==='get_corp_auth_info')return Response.json({errcode:0,auth_edition_list:[{edition:2,status:1,end_time:Math.floor(Date.now()/1000)+3600,auth_user_count:mode==='no-members'?0:1}]});
 if(endpoint==='set_public_key'){
  const body=JSON.parse(options.body);assert.equal(body.public_key_ver,1);assert.ok(!body.public_key.includes('PRIVATE'));
  assert.equal(crypto.createPublicKey(body.public_key).asymmetricKeyDetails.modulusLength,2048);
  if(mode==='key-timeout')throw Error('synthetic ambiguous timeout');
  return Response.json({errcode:0});
 }
 if(endpoint==='set_receive_callback'){assert.equal(JSON.parse(options.body).program_id,provider.programId);if(mode==='callback-timeout')throw Error('synthetic ambiguous timeout');return Response.json({errcode:0});}
 throw Error('unexpected external operation');
};
const overrides={'@/lib/prisma':{prisma:db},'@/lib/wecom/provider-client':{getCorpAccessToken:async()=>{tokenCalls++;return 'synthetic-only';}}};
const runtime=loadTypescriptModule(path.join(root,'lib/wecom/datazone-runtime.ts'),overrides);
const setup=loadTypescriptModule(path.join(root,'lib/wecom/setup-status.ts'),overrides);
const secrets=loadTypescriptModule(path.join(root,'lib/wecom/secret-store.ts'),overrides);
const checks=[];
const where=corp=>({suiteId_corpId:{suiteId:suite,corpId:corp}});
async function seed(corp,receipt=true){const enterprise=await db.enterprise.create({data:{name:'SYNTHETIC SELF SERVICE '+corp,sourceType:'internal_test'}});await db.wecomAuthorization.create({data:{suiteId:suite,corpId:corp,enterpriseId:enterprise.id,agentId:'1000014',permanentCodeCiphertext:secrets.encryptWecomCredential('synthetic'),authorizationStatus:'active',authorizedAt:new Date()}});if(receipt)await db.wecomDataZoneRuntime.create({data:{suiteId:suite,corpId:corp,enterpriseId:enterprise.id,agentId:'1000014',initialKeyAllowed:true}});return enterprise.id;}
async function main(){
 await db.wecomSuiteCredential.create({data:{suiteId:suite,suiteTicketCiphertext:'synthetic-unused',ticketUpdatedAt:new Date()}});
 const a=await seed('a'),b=await seed('b'),old=await seed('existing',false),noScope=await seed('no-scope'),keyFailure=await seed('key-fail'),callbackFailure=await seed('callback-fail');
 mode='no-permission';assert.equal((await runtime.configureNewDataZoneTenant(noScope)).status,'permission_required');assert.equal(calls.filter(x=>x.startsWith('set_')).length,0);
 mode='no-members';assert.equal((await runtime.configureNewDataZoneTenant(noScope)).status,'member_scope_required');assert.equal(calls.filter(x=>x.startsWith('set_')).length,0);
 const snapshot=await setup.readSetupSnapshot(noScope,true);assert.equal(snapshot.checks.find(x=>x.key==='member_scope').status,'required');assert.equal(snapshot.checks.find(x=>x.key==='chat_permission').status,'verified');assert.ok(!JSON.stringify(snapshot).includes('PRIVATE KEY'));checks.push('effective permission does not imply nonempty member scope');
 mode='ready';calls=[];const outcomes=await Promise.all([runtime.configureNewDataZoneTenant(a),runtime.configureNewDataZoneTenant(a)]);
 assert.ok(outcomes.some(x=>x.status==='ready'));assert.equal(calls.filter(x=>x==='set_public_key').length,1);assert.equal(calls.filter(x=>x==='set_receive_callback').length,1);checks.push('concurrent first install registers one key and one callback');
 const storedA=await db.wecomDataZoneRuntime.findUnique({where:where('a')}),plainA=secrets.decryptWecomCredential(storedA.configCiphertext);assert.ok(!storedA.configCiphertext.includes('PRIVATE'));assert.ok(plainA.includes('PRIVATE KEY'));
 const configA=await runtime.storedDataZoneConfiguration('a');assert.equal(configA.programId,provider.programId);
 await runtime.configureNewDataZoneTenant(b);const storedB=await db.wecomDataZoneRuntime.findUnique({where:where('b')});assert.notEqual(storedA.configCiphertext,storedB.configCiphertext);
 await db.wecomDataZoneRuntime.update({where:where('b'),data:{configCiphertext:storedA.configCiphertext}});await assert.rejects(()=>runtime.storedDataZoneConfiguration('b'),/SCOPE_INVALID/);await db.wecomDataZoneRuntime.update({where:where('b'),data:{configCiphertext:storedB.configCiphertext}});
 await assert.rejects(()=>db.wecomDataZoneRuntime.update({where:where('b'),data:{enterpriseId:a}}),error=>error.code==='P2003');checks.push('ciphertext is tenant scoped and database FK rejects cross-tenant bindings');
 const install=loadTypescriptModule(path.join(root,'lib/wecom/self-service-install.ts'),overrides);
 const owner=await db.unifiedUser.create({data:{email:crypto.randomUUID()+'@example.invalid',name:'Synthetic admin',passwordHash:'synthetic-not-a-login-hash'}});
 const member=await db.user.create({data:{enterpriseId:a,identityId:owner.id,email:owner.email,name:'Synthetic admin',role:'admin'}});
 const state=await install.createSelfServiceTenantInstallState({userId:member.id,identityId:owner.id,enterpriseId:a});
 await Promise.all([install.claimSelfServiceInstall(state,'synthetic-code-'+suite),install.claimSelfServiceInstall(state,'synthetic-code-'+suite)]);
 const codeHash=crypto.createHash('sha256').update('synthetic-code-'+suite).digest('hex');
 assert.equal(await install.selfServiceInstallTarget(db,codeHash),a);
 await assert.rejects(()=>install.createSelfServiceTenantInstallState({userId:member.id,identityId:owner.id,enterpriseId:b}),/ADMIN_REQUIRED/);
 await db.user.update({where:{id:member.id},data:{role:'sales'}});await assert.rejects(()=>install.selfServiceInstallTarget(db,codeHash),/ADMIN_REQUIRED/);checks.push('real database nonce deduplication and revoked-admin binding rejection');
 const before=calls.length;assert.equal((await runtime.configureNewDataZoneTenant(old)).status,'existing_configuration_required');assert.equal(calls.length,before);checks.push('existing installation is never silently rotated');
 process.env.WECOM_DATAZONE_PROVIDER_JSON=JSON.stringify({...provider,programVersion:'different'});assert.equal((await runtime.configureNewDataZoneTenant(a)).status,'provider_version_changed');await assert.rejects(()=>runtime.storedDataZoneConfiguration('a'),/NOT_CONFIGURED/);process.env.WECOM_DATAZONE_PROVIDER_JSON=JSON.stringify(provider);checks.push('provider version mismatch fails closed');
 await db.wecomAuthorization.update({where:where('a'),data:{authorizationStatus:'cancelled',cancelledAt:new Date()}});await assert.rejects(()=>runtime.storedDataZoneConfiguration('a'),/NOT_CONFIGURED/);checks.push('cancelled authorization cannot decrypt runtime configuration');
 mode='key-timeout';assert.equal((await runtime.configureNewDataZoneTenant(keyFailure)).status,'key_outcome_unknown');const keyCalls=calls.length;assert.equal((await runtime.configureNewDataZoneTenant(keyFailure)).status,'key_outcome_unknown');assert.equal(calls.length,keyCalls);
 mode='callback-timeout';assert.equal((await runtime.configureNewDataZoneTenant(callbackFailure)).status,'callback_outcome_unknown');const callbackCalls=calls.length;await runtime.configureNewDataZoneTenant(callbackFailure);assert.equal(calls.length,callbackCalls);checks.push('ambiguous writes persist and are not blindly retried');
 const rollback=fs.readFileSync(path.join(root,'prisma/migrations/20261112020000_datazone_tenant_runtime/rollback.sql'),'utf8');const guard=rollback.match(/DO \$\$[\s\S]*?END \$\$;/)[0];await assert.rejects(()=>db.$executeRawUnsafe(guard),/Runtime credentials exist/);assert.equal(await db.wecomDataZoneRuntime.count({where:{suiteId:suite}}),5);checks.push('rollback refuses to drop a populated credential table');
 const countBefore=await db.wecomDataZoneRuntime.count();
 await assert.rejects(()=>db.$transaction(async tx=>{await tx.wecomDataZoneRuntime.deleteMany();await tx.$executeRawUnsafe(guard);await tx.$executeRawUnsafe('DROP TABLE "WecomDataZoneRuntime"');const value=await tx.$queryRawUnsafe('SELECT to_regclass(\'"WecomDataZoneRuntime"\')::text AS table_name');assert.equal(value[0].table_name,null);throw Error('ROLLBACK_REHEARSAL_ONLY');}),/ROLLBACK_REHEARSAL_ONLY/);
 assert.equal(await db.wecomDataZoneRuntime.count(),countBefore);checks.push('empty-table rollback rehearsed inside a transaction and all test records restored');
 const result={status:'PASS_LOCAL',provider:'PASS_MOCK',database:target.pathname.slice(1),checks,tokenValuesLogged:false,productionWrites:0};
 if(process.env.SELF_SERVICE_EVIDENCE)fs.writeFileSync(process.env.SELF_SERVICE_EVIDENCE,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
main().catch(e=>{console.error({status:'FAIL',name:e.name,code:e.code,message:String(e.message).slice(0,220)});process.exitCode=1;}).finally(async()=>{global.fetch=originalFetch;await db.$disconnect();});
