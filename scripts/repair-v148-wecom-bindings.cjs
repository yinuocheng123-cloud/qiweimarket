// One-time owner-authorized repair. Never an application route or general tenant mover.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createDecipheriv, createHash, randomBytes, pbkdf2Sync } = require('node:crypto');
const TARGET='cmuhz51bl0000ox0rj6jluaqv', SOURCE='cmv21unsg001xpa0rp7jjfjrr';
const SUITE='wwae11000262742fc3', CORP='wpBti9DwAAgfIfuGKWQFjrS5xVr0N42w';
const MEMBERS=[
  {id:'cmv21unsj001zpa0rv8y6c401',wecom:'woBti9DwAAKmXl2P1bxhX_c2u7XCO2Fw',role:'admin',email:'wecom-921c0e2cbbd666676ca9ddb712989b4c@marketclaw.local'},
  {id:'cmv27bp1v002fpa0r4rbak6vf',wecom:'woBti9DwAAi1YiRGb8Mof94cAbS5DKEg',role:'sales',email:'wecom-5b96520c6c5e0b60e0a87eaf887b826d@marketclaw.local'}
];
const AUDIT='maintenance-wecom-v148-approved-d53fe84';
const identityId=m=>'wecom-v148-'+m.id;
const delegate=(p,n)=>p[n[0].toLowerCase()+n.slice(1)];
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function decrypt(value){
  const [v,iv,body,tag,extra]=value.split('.');assert.equal(v,'v1');assert.equal(extra,undefined);
  const d=createDecipheriv('aes-256-gcm',Buffer.from(process.env.WECOM_CREDENTIAL_ENCRYPTION_KEY,'base64'),Buffer.from(iv,'base64url'));
  d.setAuthTag(Buffer.from(tag,'base64url'));return Buffer.concat([d.update(Buffer.from(body,'base64url')),d.final()]).toString();
}
async function officialProof(p){
  assert.equal(process.env.WECOM_SUITE_ID,SUITE);
  const a=await p.wecomAuthorization.findUniqueOrThrow({where:{suiteId_corpId:{suiteId:SUITE,corpId:CORP}}});
  const c=await p.wecomSuiteCredential.findUniqueOrThrow({where:{suiteId:SUITE}});
  async function api(path,body){
    const r=await fetch('https://qyapi.weixin.qq.com'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
    const x=await r.json();assert.ok(r.ok&&!x.errcode,'OFFICIAL_PROVIDER_REJECTED');return x;
  }
  const s=await api('/cgi-bin/service/get_suite_token',{suite_id:SUITE,suite_secret:process.env.WECOM_SUITE_SECRET,suite_ticket:decrypt(c.suiteTicketCiphertext)});
  const q='?suite_access_token='+encodeURIComponent(s.suite_access_token);
  const info=await api('/cgi-bin/service/v2/get_auth_info'+q,{auth_corpid:CORP,permanent_code:decrypt(a.permanentCodeCiphertext)});
  assert.equal(info.auth_corp_info?.corpid,CORP);assert.equal(info.auth_corp_info?.corp_name,'原配精材');assert.equal(info.auth_corp_info?.corp_type,'verified');
  const agent=info.auth_info?.agent?.find(x=>String(x.agentid)===a.agentId);assert.ok(agent,'OFFICIAL_AGENT_MISSING');
  const t=await api('/cgi-bin/service/get_corp_token'+q,{auth_corpid:CORP,permanent_code:decrypt(a.permanentCodeCiphertext)});
  const access='?access_token='+encodeURIComponent(t.access_token);
  const follow=await api('/cgi-bin/externalcontact/get_follow_user_list'+access);
  for(const m of MEMBERS){
    assert.ok(agent.privilege?.allow_user?.includes(m.wecom),'MEMBER_NOT_IN_APPLICATION_SCOPE');
    assert.ok(follow.follow_user?.includes(m.wecom),'MEMBER_NOT_IN_CUSTOMER_CONTACT_SCOPE');
    const u=await api('/cgi-bin/user/get'+access+'&userid='+encodeURIComponent(m.wecom));
    assert.equal(u.userid,m.wecom);assert.equal(u.status,1);
  }
  return {at:Date.now(),corpId:CORP,authorizationDigest:digest(a),members:MEMBERS.map(m=>m.wecom)};
}
async function protectedDigest(tx,models){
  const result={};
  for(const n of Object.keys(models)){
    let rows=await delegate(tx,n).findMany();
    if(n==='WecomAuthorization') rows=rows.filter(x=>x.suiteId!==SUITE||x.corpId!==CORP);
    if(n==='WecomEmployeeBinding') rows=rows.filter(x=>x.suiteId!==SUITE||x.corpId!==CORP);
    if(n==='User') rows=rows.filter(x=>!MEMBERS.some(m=>m.id===x.id));
    if(n==='UnifiedUser') rows=rows.filter(x=>!MEMBERS.some(m=>identityId(m)===x.id));
    if(n==='AccountAuditEvent') rows=rows.filter(x=>x.id!==AUDIT&&x.id!==AUDIT+'-rollback');
    result[n]=digest(rows.map(x=>JSON.stringify(x)).sort());
  }
  return result;
}
async function assertEmptySource(tx,models){
  const expected={BusinessPack:1,User:2,WecomAuthorization:1,WecomEmployeeBinding:2};
  for(const [name,model] of Object.entries(models)){
    if(model.fields.some(f=>f.name==='enterpriseId'&&f.kind==='scalar'))
      assert.equal(await delegate(tx,name).count({where:{enterpriseId:SOURCE}}),expected[name]||0,'SOURCE_ASSET_'+name);
  }
  assert.equal(await tx.battleRecord.count({where:{businessPack:{enterpriseId:SOURCE}}}),0,'SOURCE_BATTLE_RECORDS');
  const packs=await tx.businessPack.findMany({where:{enterpriseId:SOURCE}});
  assert.equal(packs[0].name,'默认业务包');
  assert.equal(await tx.wecomAuthorization.count({where:{enterpriseId:TARGET}}),0,'TARGET_ALREADY_AUTHORIZED');
  const target=await tx.enterprise.findUniqueOrThrow({where:{id:TARGET}});
  const source=await tx.enterprise.findUniqueOrThrow({where:{id:SOURCE}});
  assert.equal(target.name,'原配精材');assert.equal(target.enterpriseStatus,'active');assert.equal(source.name,'原配精材');
  assert.equal(await tx.knowledgeSource.count({where:{enterpriseId:TARGET}}),29,'FORMAL_KNOWLEDGE_CHANGED');
}
async function repair(p,{proof,mode='dry-run',snapshotFile,injectFailure=false}){
  assert.ok(['dry-run','apply','rehearse'].includes(mode));
  assert.ok(proof&&Date.now()-proof.at<60000&&proof.corpId===CORP,'FRESH_OFFICIAL_PROOF_REQUIRED');
  assert.deepEqual(proof.members,MEMBERS.map(m=>m.wecom));
  const models=p._runtimeDataModel.models;
  let result;
  try{
    return await p.$transaction(async tx=>{
      await tx.$queryRaw`SELECT "corpId" FROM "WecomAuthorization" WHERE "suiteId"=${SUITE} AND "corpId"=${CORP} FOR UPDATE`;
      const before=await protectedDigest(tx,models);
      const a=await tx.wecomAuthorization.findUniqueOrThrow({where:{suiteId_corpId:{suiteId:SUITE,corpId:CORP}}});
      assert.equal(digest(a),proof.authorizationDigest,'AUTHORIZATION_CHANGED_AFTER_PROVIDER_CHECK');
      assert.equal(a.enterpriseId,SOURCE);assert.equal(a.authorizationStatus,'active');assert.equal(a.cancelledAt,null);
      await assertEmptySource(tx,models);
      const bindings=await tx.wecomEmployeeBinding.findMany({where:{suiteId:SUITE,corpId:CORP},orderBy:{wecomUserId:'asc'}});
      assert.equal(bindings.length,2);
      const users=[];
      for(const m of MEMBERS){
        const b=bindings.find(x=>x.wecomUserId===m.wecom);assert.ok(b);assert.equal(b.userId,m.id);assert.equal(b.enterpriseId,SOURCE);
        const u=await tx.user.findUniqueOrThrow({where:{id:m.id}});
        assert.equal(u.enterpriseId,SOURCE);assert.equal(u.identityId,null);assert.equal(u.email,m.email);assert.equal(u.role,m.role);assert.equal(u.enabled,true);assert.equal(u.authVersion,0);assert.equal(u.passwordHash,null);
        assert.equal(await tx.unifiedUser.count({where:{OR:[{email:m.email},{id:identityId(m)}]}}),0,'EXISTING_UNIFIED_IDENTITY_CONFLICT');
        users.push(u);
      }
      const snapshot={version:1,target:TARGET,source:SOURCE,authorization:a,bindings,users,protectedDigest:before};
      if(mode==='dry-run')return {status:'DRY_RUN_PASS',members:2,formalExistingRows:'UNCHANGED'};
      if(mode==='apply'){
        assert.ok(snapshotFile&&snapshotFile.startsWith('/opt/marketclaw/backups/v148-'),'APPROVED_BACKUP_PATH_REQUIRED');
        fs.writeFileSync(snapshotFile,JSON.stringify(snapshot),{flag:'wx',mode:0o600});
      }
      assert.equal((await tx.wecomEmployeeBinding.deleteMany({where:{suiteId:SUITE,corpId:CORP,enterpriseId:SOURCE,userId:{in:MEMBERS.map(m=>m.id)}}})).count,2);
      await tx.wecomAuthorization.update({where:{suiteId_corpId:{suiteId:SUITE,corpId:CORP}},data:{enterpriseId:TARGET}});
      for(const m of MEMBERS){
        // Unrecoverable random password: OAuth is the entry; no known password is installed or disclosed.
        const salt=randomBytes(16),password=randomBytes(48);
        const hash='pbkdf2-sha256$210000$'+salt.toString('base64url')+'$'+pbkdf2Sync(password,salt,210000,32,'sha256').toString('base64url');
        await tx.unifiedUser.create({data:{id:identityId(m),email:m.email,name:'企业成员',passwordHash:hash,enabled:true,authVersion:1,mustChangePassword:false,accountPurpose:'formal'}});
        await tx.user.update({where:{id:m.id},data:{enterpriseId:TARGET,identityId:identityId(m),role:'sales',name:'企业成员',authVersion:1,passwordHash:hash}});
        const b=bindings.find(x=>x.wecomUserId===m.wecom);
        await tx.wecomEmployeeBinding.create({data:{...b,enterpriseId:TARGET,updatedAt:new Date()}});
      }
      if(injectFailure)throw Error('INJECTED_FAILURE');
      await tx.accountAuditEvent.create({data:{id:AUDIT,enterpriseId:TARGET,action:'WECOM_TENANT_MEMBER_REPAIR',outcome:'SUCCESS',metadata:{approvedVersion:'v1.4.8',approvedCommit:'d53fe841d88c4ebb44a4ac1ddeb8e8c2f8728d31',source:SOURCE,target:TARGET,memberCount:2,roles:'sales',existingFormalRows:'unchanged'}}});
      assert.deepEqual(await protectedDigest(tx,models),before,'UNRELATED_DATA_CHANGED');
      result={status:mode==='rehearse'?'REHEARSAL_ROLLED_BACK':'REPAIRED',corpId:CORP,tenant:TARGET,members:2,roles:'sales',unifiedIdentity:'VALID',protectedRows:'UNCHANGED'};
      if(mode==='rehearse')throw Error('REHEARSAL_ROLLBACK');
      return result;
    },{isolationLevel:'Serializable',timeout:60000,maxWait:10000});
  }catch(e){if(e.message==='REHEARSAL_ROLLBACK')return result;throw e;}
}
async function rollback(p,snapshot){
  assert.equal(snapshot.target,TARGET);assert.equal(snapshot.source,SOURCE);
  return p.$transaction(async tx=>{
    await tx.$queryRaw`SELECT "corpId" FROM "WecomAuthorization" WHERE "suiteId"=${SUITE} AND "corpId"=${CORP} FOR UPDATE`;
    const before=await protectedDigest(tx,p._runtimeDataModel.models);
    const a=await tx.wecomAuthorization.findUniqueOrThrow({where:{suiteId_corpId:{suiteId:SUITE,corpId:CORP}}});
    assert.equal(a.enterpriseId,TARGET);assert.equal(a.permanentCodeCiphertext,snapshot.authorization.permanentCodeCiphertext);
    const b=await tx.wecomEmployeeBinding.findMany({where:{suiteId:SUITE,corpId:CORP}});assert.equal(b.length,2);
    for(const m of MEMBERS){assert.ok(b.some(x=>x.userId===m.id&&x.wecomUserId===m.wecom&&x.enterpriseId===TARGET));}
    await tx.wecomEmployeeBinding.deleteMany({where:{suiteId:SUITE,corpId:CORP,enterpriseId:TARGET,userId:{in:MEMBERS.map(m=>m.id)}}});
    await tx.wecomAuthorization.update({where:{suiteId_corpId:{suiteId:SUITE,corpId:CORP}},data:{enterpriseId:SOURCE}});
    for(const m of MEMBERS){
      const old=snapshot.users.find(x=>x.id===m.id);assert.ok(old);
      // Keep the incremented version to invalidate sessions issued during the repair.
      await tx.user.update({where:{id:m.id},data:{enterpriseId:SOURCE,identityId:null,role:old.role,name:old.name,passwordHash:old.passwordHash,authVersion:2}});
      await tx.unifiedUser.delete({where:{id:identityId(m)}});
      const oldBinding=snapshot.bindings.find(x=>x.userId===m.id);
      await tx.wecomEmployeeBinding.create({data:{...oldBinding,createdAt:new Date(oldBinding.createdAt),updatedAt:new Date(oldBinding.updatedAt)}});
    }
    await tx.accountAuditEvent.create({data:{id:AUDIT+'-rollback',action:'WECOM_TENANT_MEMBER_REPAIR_ROLLBACK',outcome:'SUCCESS',metadata:{source:SOURCE,target:TARGET}}});
    assert.deepEqual(await protectedDigest(tx,p._runtimeDataModel.models),before);
    return {status:'ROLLED_BACK',sessions:'INVALIDATED',protectedRows:'UNCHANGED'};
  },{isolationLevel:'Serializable',timeout:60000});
}
module.exports={repair,rollback,officialProof,TARGET,SOURCE,SUITE,CORP,MEMBERS,AUDIT,identityId,digest,protectedDigest};
if(require.main===module){
  const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();
  (async()=>{
    const mode=process.argv[2]||'dry-run';
    if(mode==='rollback')console.log(JSON.stringify(await rollback(p,JSON.parse(fs.readFileSync(process.argv[3],'utf8')))));
    else console.log(JSON.stringify(await repair(p,{mode,proof:await officialProof(p),snapshotFile:process.argv[3]})));
  })().catch(e=>{console.error(JSON.stringify({status:'STOPPED',errorName:e.name,code:e.code||null,reason:e.name==='AssertionError'?e.message.split('\n')[0]:'REPAIR_FAILED'}));process.exitCode=1;}).finally(()=>p.$disconnect());
}
