// Executes unchanged provider/service code with synthetic data, no network.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const ROOT=path.resolve(__dirname,'..');
const {loadTypescriptModule:load}=require(path.join(ROOT,'scripts/typescript-module-loader.js'));
const scope={suiteId:'fixture-suite',corpId:'fixture-corp',enterpriseId:'fixture-enterprise',userId:'fixture-user',wecomUserId:'fixture-member',agentId:'100001'};
let grant={agentId:null,authorizationStatus:'active',cancelledAt:null,permanentCodeCiphertext:'synthetic-only'};
let agents=[{agentid:100001}],fetchCalls=0,changeGrant=false;
const provider=load(path.join(ROOT,'lib/wecom/provider-client.ts'),{
 '@/lib/prisma':{prisma:{wecomAuthorization:{findUnique:async({where})=>{assert.deepEqual(where.suiteId_corpId,{suiteId:scope.suiteId,corpId:scope.corpId});return {...grant};}},wecomSuiteCredential:{findUnique:async()=>({suiteTicketCiphertext:'synthetic-only'})}}},
 '@/lib/wecom/configuration':{thirdPartyConfiguration:()=>({suiteId:scope.suiteId,suiteSecret:'synthetic-only'})},
 '@/lib/wecom/secret-store':{decryptWecomCredential:()=> 'synthetic-only'}
});
async function transport(url){fetchCalls++;const p=new URL(url).pathname;if(p==='/cgi-bin/service/get_suite_token')return Response.json({errcode:0,suite_access_token:'synthetic-only',expires_in:7200});assert.equal(p,'/cgi-bin/service/v2/get_auth_info');if(changeGrant)grant={...grant,permanentCodeCiphertext:'synthetic-replaced'};return Response.json({errcode:0,auth_info:{agent:agents}});}
test('official AgentID fallback returns only this corp unique agent without writing local mapping',async()=>{assert.equal(await provider.getAuthorizedAgentId(scope.corpId,transport),scope.agentId);assert.equal(grant.agentId,null);});
test('official fallback refuses ambiguous applications',async()=>{agents=[{agentid:100001},{agentid:100002}];await assert.rejects(()=>provider.getAuthorizedAgentId(scope.corpId,transport),e=>e.code==='AGENT_ID_MISSING');agents=[{agentid:100001}];});
test('revoked grant prevents fallback before any provider call',async()=>{grant.authorizationStatus='cancelled';const count=fetchCalls;await assert.rejects(()=>provider.getAuthorizedAgentId(scope.corpId,transport),e=>e.code==='AUTHORIZATION_INACTIVE');assert.equal(fetchCalls,count);grant.authorizationStatus='active';});
test('authorization change during fallback is rejected',async()=>{changeGrant=true;await assert.rejects(()=>provider.getAuthorizedAgentId(scope.corpId,transport),e=>e.code==='AUTHORIZATION_INACTIVE');changeGrant=false;});
let localAgent=null,localActive=true,bindingCorp=scope.corpId,customerMatches=true,providerReached=0,modelReached=0;
class FlowError extends Error{constructor(code){super(code);this.code=code;}}
class ZoneError extends Error{constructor(code){super(code);this.code=code;}}
process.env.WECOM_DATAZONE_PILOT_JSON=JSON.stringify(scope);
const service=load(path.join(ROOT,'lib/sales/current-conversation-reply.ts'),{
 '@/lib/prisma':{prisma:{wecomEmployeeBinding:{findMany:async({where})=>{assert.equal(where.suiteId,scope.suiteId);assert.equal(where.enterpriseId,scope.enterpriseId);assert.equal(where.userId,scope.userId);assert.equal(where.authorization.agentId,scope.agentId);return localActive&&localAgent===where.authorization.agentId?[{...scope,corpId:bindingCorp}]:[];}},customer:{findFirst:async({where})=>customerMatches&&where.enterpriseId===scope.enterpriseId&&where.wecomExternalUserId==='fixture-contact'?{id:'fixture-customer'}:null}}},
 '@/lib/wecom/configuration':{configuredSuiteId:()=>scope.suiteId},
 '@/lib/wecom/provider-client':{getVerifiedExternalContact:async(corp,member,customer)=>{assert.equal(corp,scope.corpId);assert.equal(member,scope.wecomUserId);assert.equal(customer,'fixture-contact');providerReached++;throw new FlowError('SYNTHETIC_VERIFIED_BOUNDARY');}},
 '@/lib/wecom/secret-store':{decryptWecomCredential:()=>{throw Error('NOT_REACHED');}},
 '@/lib/wecom/datazone-client':{DataZoneError:ZoneError,assertDataZoneAvailable:async()=>{modelReached++;throw Error('NOT_REACHED');},safeDataZoneError:e=>e.code},
 '@/lib/wecom/datazone-knowledge':{},'@/lib/sales/api-error':{SalesFlowError:FlowError}
});
const actor={enterpriseId:scope.enterpriseId,userId:scope.userId,role:'sales'},input={customerId:'fixture-customer',externalUserId:'fixture-contact'};
async function denied(a=actor,i=input,code='DATAZONE_PILOT_MEMBER_FORBIDDEN'){const p=providerReached;await assert.rejects(()=>service.currentConversationReply(a,i),e=>e.code===code);assert.equal(providerReached,p);assert.equal(modelReached,0);}
test('missing local AgentID is availability denial, not a fallback tenant bypass',async()=>{localAgent=null;await denied();});
test('wrong local AgentID remains denied',async()=>{localAgent='100002';await denied();localAgent=scope.agentId;});
test('other enterprise actor cannot reach customer or provider',async()=>{await denied({...actor,enterpriseId:'other-enterprise'});});
test('same AgentID on wrong corp cannot cross authorization mapping',async()=>{bindingCorp='other-corp';await denied();bindingCorp=scope.corpId;});
test('wrong customer identifier cannot cross conversation',async()=>{customerMatches=false;await denied(actor,input,'CONTEXT_CHANGED');customerMatches=true;});
test('matching binding reaches only the verified corp member customer boundary',async()=>{const n=providerReached;await assert.rejects(()=>service.currentConversationReply(actor,input),e=>e.code==='SYNTHETIC_VERIFIED_BOUNDARY');assert.equal(providerReached,n+1);assert.equal(modelReached,0);});
