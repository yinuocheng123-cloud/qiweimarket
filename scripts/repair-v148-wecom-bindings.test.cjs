const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {repair,rollback,TARGET,SOURCE,SUITE,CORP,MEMBERS,identityId,digest}=require('./repair-v148-wecom-bindings.cjs');
const {loadTypescriptModule}=require('./typescript-module-loader');
const path=require('node:path');
assert.match(process.env.DATABASE_URL||'',/@127\.0\.0\.1:55447\/v148_binding_repair/,'ISOLATED_SYNTHETIC_DATABASE_ONLY');
const p=new PrismaClient();
async function all(){const s={};for(const n of Object.keys(p._runtimeDataModel.models))s[n]=(await p[n[0].toLowerCase()+n.slice(1)].findMany()).map(x=>JSON.stringify(x)).sort();return digest(s);}
async function proof(){const a=await p.wecomAuthorization.findUniqueOrThrow({where:{suiteId_corpId:{suiteId:SUITE,corpId:CORP}}});return {at:Date.now(),corpId:CORP,authorizationDigest:digest(a),members:MEMBERS.map(m=>m.wecom)};}
(async()=>{
  await p.enterprise.createMany({data:[{id:SOURCE,name:'原配精材'},{id:TARGET,name:'原配精材'},{id:'v148-other',name:'SYNTHETIC OTHER'}]});
  await p.businessPack.create({data:{id:'v148-empty-pack',enterpriseId:SOURCE,name:'默认业务包'}});
  await p.wecomSuiteCredential.create({data:{suiteId:SUITE,suiteTicketCiphertext:'SYNTHETIC_NOT_A_CREDENTIAL',ticketUpdatedAt:new Date()}});
  await p.wecomAuthorization.create({data:{suiteId:SUITE,corpId:CORP,enterpriseId:SOURCE,permanentCodeCiphertext:'SYNTHETIC_NOT_A_CREDENTIAL',authorizationStatus:'active',agentId:'1000002',authorizedAt:new Date()}});
  for(const m of MEMBERS){await p.user.create({data:{id:m.id,enterpriseId:SOURCE,name:m.role==='admin'?'企业管理员':'企业成员',email:m.email,role:m.role}});await p.wecomEmployeeBinding.create({data:{suiteId:SUITE,corpId:CORP,enterpriseId:SOURCE,wecomUserId:m.wecom,userId:m.id}});}
  await p.unifiedUser.create({data:{id:'v148-existing-identity',email:'existing@synthetic.invalid',name:'EXISTING',passwordHash:'SYNTHETIC',authVersion:3}});
  await p.user.create({data:{id:'v148-existing',enterpriseId:TARGET,identityId:'v148-existing-identity',email:'existing@synthetic.invalid',name:'EXISTING',role:'admin',authVersion:3}});
  await p.project.create({data:{id:'v148-project',enterpriseId:TARGET,name:'SYNTHETIC',key:'synthetic'}});
  for(let i=0;i<29;i++)await p.knowledgeSource.create({data:{id:'v148-k-'+i,enterpriseId:TARGET,projectId:'v148-project',name:'SYNTHETIC '+i,type:'text',storageRef:'synthetic',fileSizeBytes:10,contentHash:'synthetic-'+i,normalizedText:'SYNTHETIC BODY '+i}});
  const baseline=await all();
  assert.equal((await repair(p,{proof:await proof()})).status,'DRY_RUN_PASS');assert.equal(await all(),baseline);
  assert.equal((await repair(p,{proof:await proof(),mode:'rehearse'})).status,'REHEARSAL_ROLLED_BACK');assert.equal(await all(),baseline);
  await assert.rejects(repair(p,{proof:await proof(),mode:'rehearse',injectFailure:true}),/INJECTED_FAILURE/);assert.equal(await all(),baseline);
  await assert.rejects(repair(p,{proof:{...await proof(),members:[]}}));
  await p.project.create({data:{id:'v148-forbidden',enterpriseId:SOURCE,name:'SYNTHETIC ASSET',key:'synthetic-asset'}});
  await assert.rejects(repair(p,{proof:await proof()}),/SOURCE_ASSET_Project/);await p.project.delete({where:{id:'v148-forbidden'}});
  const snapshot={target:TARGET,source:SOURCE,authorization:await p.wecomAuthorization.findUnique({where:{suiteId_corpId:{suiteId:SUITE,corpId:CORP}}}),users:await p.user.findMany({where:{enterpriseId:SOURCE}}),bindings:await p.wecomEmployeeBinding.findMany({where:{enterpriseId:SOURCE}})};
  // Commit with a test-local writer interception; only the isolated DB can reach this test.
  const fs=require('node:fs'),write=fs.writeFileSync;fs.writeFileSync=(file,...args)=>{assert.equal(file,'/opt/marketclaw/backups/v148-synthetic/snapshot.json');};
  try{assert.equal((await repair(p,{proof:await proof(),mode:'apply',snapshotFile:'/opt/marketclaw/backups/v148-synthetic/snapshot.json'})).status,'REPAIRED');}finally{fs.writeFileSync=write;}
  let member=MEMBERS[0];process.env.AUTH_MODE='required';
  const auth=loadTypescriptModule(path.join(__dirname,'../lib/auth-mode.ts'),{'@/lib/prisma':{prisma:p},'next/headers':{cookies:async()=>({get:()=>({value:'SYNTHETIC_TEST_ONLY'})})},'@/lib/auth/session':{MARKETCLAW_SESSION_COOKIE:'synthetic',verifyMarketClawSession:async()=>({subject:'enterprise',email:member.email,authVersion:1})}});
  for(const m of MEMBERS){member=m;const u=await auth.requireApplicationIdentity();assert.equal(u.enterpriseId,TARGET);assert.equal(u.userId,m.id);assert.equal(u.role,'sales');await assert.rejects(auth.requireAdminIdentity());}
  assert.equal((await p.user.findUnique({where:{id:'v148-existing'}})).authVersion,3);
  assert.equal((await rollback(p,snapshot)).status,'ROLLED_BACK');
  assert.equal((await p.wecomAuthorization.findUnique({where:{suiteId_corpId:{suiteId:SUITE,corpId:CORP}}})).enterpriseId,SOURCE);
  for(const m of MEMBERS){const u=await p.user.findUnique({where:{id:m.id}});assert.equal(u.enterpriseId,SOURCE);assert.equal(u.identityId,null);assert.equal(u.authVersion,2);assert.equal(u.role,m.role);assert.equal(await p.unifiedUser.count({where:{id:identityId(m)}}),0);}
  console.log('V148_BINDING_REPAIR_PASS dryRun=true realTransactionRollback=true injectedFailureRollback=true nonTargetDigest=true officialProofRequired=true bothSalesIdentityAccepted=true adminDenied=true executableRollback=true');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>p.$disconnect());
