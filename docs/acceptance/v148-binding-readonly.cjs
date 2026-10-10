const { PrismaClient, Prisma } = require('@prisma/client');
const { createDecipheriv, createHash } = require('node:crypto');
const p = new PrismaClient();
const target = 'cmuhz51bl0000ox0rj6jluaqv';
const source = 'cmv21unsg001xpa0rp7jjfjrr';
const corp = 'wpBti9DwAAgfIfuGKWQFjrS5xVr0N42w';
function decrypt(value) {
  const [v,iv,body,tag] = value.split('.');
  if(v !== 'v1') throw Error('CIPHERTEXT_VERSION');
  const d = createDecipheriv('aes-256-gcm',Buffer.from(process.env.WECOM_CREDENTIAL_ENCRYPTION_KEY,'base64'),Buffer.from(iv,'base64url'));
  d.setAuthTag(Buffer.from(tag,'base64url'));
  return Buffer.concat([d.update(Buffer.from(body,'base64url')),d.final()]).toString();
}
async function request(path,body) {
  const r = await fetch('https://qyapi.weixin.qq.com'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
  const x=await r.json();
  if(!r.ok || x.errcode) throw Error('PROVIDER_'+(x.errcode||r.status));
  return x;
}
(async()=>{
  const suiteId=process.env.WECOM_SUITE_ID;
  const a=await p.wecomAuthorization.findUnique({where:{suiteId_corpId:{suiteId,corpId:corp}}});
  if(!a) throw Error('AUTHORIZATION_MISSING');
  console.log(JSON.stringify({authorization:{suiteId,corpId:a.corpId,enterpriseId:a.enterpriseId,status:a.authorizationStatus,agentId:a.agentId,cancelledAt:a.cancelledAt}}));
  for(const id of [source,target]){
    const e=await p.enterprise.findUnique({where:{id},select:{id:true,name:true,enterpriseStatus:true,createdAt:true}});
    const counts={};
    for(const m of Object.entries(p._runtimeDataModel.models).map(([name,model])=>({...model,name})).filter(m=>m.fields.some(f=>f.name==='enterpriseId'&&f.kind==='scalar'))){
      counts[m.name]=await p[m.name[0].toLowerCase()+m.name.slice(1)].count({where:{enterpriseId:id}});
    }
    const users=await p.user.findMany({where:{enterpriseId:id},select:{id:true,identityId:true,name:true,email:true,role:true,enabled:true,authVersion:true}});
    console.log(JSON.stringify({enterprise:e,counts,users}));
  }
  const bindings=await p.wecomEmployeeBinding.findMany({where:{suiteId,corpId:corp},include:{user:{select:{id:true,name:true,role:true,enabled:true,identityId:true}}}});
  console.log(JSON.stringify({bindings}));
  const credential=await p.wecomSuiteCredential.findUnique({where:{suiteId}});
  const st=await request('/cgi-bin/service/get_suite_token',{suite_id:suiteId,suite_secret:process.env.WECOM_SUITE_SECRET,suite_ticket:decrypt(credential.suiteTicketCiphertext)});
  const info=await request('/cgi-bin/service/v2/get_auth_info?suite_access_token='+encodeURIComponent(st.suite_access_token),{auth_corpid:corp,permanent_code:decrypt(a.permanentCodeCiphertext)});
  console.log(JSON.stringify({officialCorp:info.auth_corp_info,officialAgents:info.auth_info?.agent?.map(x=>({agentid:x.agentid,name:x.name,privilege:x.privilege}))}));
  const ct=await request('/cgi-bin/service/get_corp_token?suite_access_token='+encodeURIComponent(st.suite_access_token),{auth_corpid:corp,permanent_code:decrypt(a.permanentCodeCiphertext)});
  const follow=await request('/cgi-bin/externalcontact/get_follow_user_list?access_token='+encodeURIComponent(ct.access_token));
  try { const x=await request('/cgi-bin/user/get?access_token='+encodeURIComponent(ct.access_token)+'&userid='+encodeURIComponent('ChengDaoAo@ZhengMuZhiKu')); console.log(JSON.stringify({requestedEmployee:{userid:x.userid,open_userid:x.open_userid,name:x.name,status:x.status}})); } catch(e) { console.log(JSON.stringify({requestedEmployee:{lookupStatus:e.message}})); }
  for(const b of bindings){
    let member;
    try{const x=await request('/cgi-bin/user/get?access_token='+encodeURIComponent(ct.access_token)+'&userid='+encodeURIComponent(b.wecomUserId));member={userid:x.userid,name:x.name,status:x.status,open_userid:x.open_userid};}catch(e){member={error:e.message};}
    console.log(JSON.stringify({verifiedBinding:{wecomUserId:b.wecomUserId,userId:b.userId,inOfficialCustomerContactScope:follow.follow_user?.includes(b.wecomUserId)===true,member}}));
  }
})().catch(e=>{console.error(JSON.stringify({error:/^(AUTHORIZATION_|CIPHERTEXT_|PROVIDER_)/.test(e.message)?e.message:'READONLY_FAILED',name:e.name,detail:e instanceof TypeError?e.message:e.name==='PrismaClientValidationError'?e.message.split('\n').filter(x=>/Unknown (argument|field)|Available options/.test(x)).join(' '):undefined,code:e.code||null}));process.exitCode=1;}).finally(()=>p.$disconnect());
