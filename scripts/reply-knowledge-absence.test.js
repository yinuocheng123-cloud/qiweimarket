// Saved output replay and offline doubles only. No model transport.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {loadTypescriptModule}=require('./typescript-module-loader');
const fast=loadTypescriptModule(path.resolve('lib/ai/fast-sales-runtime.ts'),{'@/lib/prisma':{prisma:{}}});
const run=require('../docs/acceptance/2026-10-16-reply-action-final-one-real-ark.json').runs.find(r=>r.modelCalls?.length===1);
function prepare(){return fast.prepareFastSalesContract({facts:[],communication:run.results[0].question,intent:'general',nextAction:'核实',replies:run.modelCalls[0].replies,approvedFacts:run.modelCalls[0].evidence});}
test('saved three levels cannot turn a conditional risk boundary into absence of company materials',()=>{
 const p=prepare();for(const mode of ['short','standard','detailed']) assert.equal(fast.replyQualityFailure(p.replyDrafts[mode],mode,p),'UNSUPPORTED_ABSENCE');
});
test('negative company conclusions require the actual explicit fact, not an empty search or unrelated fact',()=>{
 for(const claim of ['目前暂无正式的检测报告','我们没有相关资质','公司无法提供相关文档','本公司未取得相关认证']) {
 const p=prepare();p.approvedFacts=[];
 assert.equal(fast.replyQualityFailure(claim,'standard',p),'UNSUPPORTED_ABSENCE');
 for(const excerpt of ['风险边界：'+claim,'如果'+claim+'，应先核实。','其他企业没有相关资料','本公司提供普通检测服务']) {
 p.approvedFacts=[{sourceId:'isolated-evidence',excerpt}];assert.equal(fast.replyQualityFailure(claim,'standard',p),'UNSUPPORTED_ABSENCE');
 }
 p.approvedFacts=[{sourceId:'isolated-explicit-current-fact',excerpt:claim+'。'}];assert.equal(fast.replyQualityFailure(claim,'standard',p),null);
 }
});
test('uncertainty and ordinary willingness to verify remain usable',()=>{
 const p=prepare();for(const reply of ['食品级认证情况还需核实，我帮您联系负责人确认。','目前尚未确认认证情况，确认后尽快回复您。','无法确认是否没有相关材料。','没有查到相关认证资料，还需核实。','缺少依据不代表企业没有相关认证。']) assert.equal(fast.replyQualityFailure(reply,'standard',p),null,reply);
 assert.ok(fast.safeReply('食品级认证情况还需核实，我帮您联系负责人确认。','standard',p,{businessPackId:'offline',customerId:''}));
});

test('company offering without evidence omits speculative drafts; known company facts remain available',async()=>{
 for(const known of [false,true]) {
  const p=fast.prepareFastSalesContract({facts:[],communication:'请问你们主要做什么产品？',intent:'general',nextAction:'核实',replies:{short:'正在核对产品资料',standard:'正在核对产品资料',detailed:'正在核对产品资料'},approvedFacts:known?[{sourceId:'isolated-own-fact',excerpt:'本企业仅提供合成测试产品甲。'}]:[],materials:[]});
  let captured;
  const result=await fast.runFastSalesRuntime({prepared:p,businessPackId:'isolated',customerId:'',provider:{providerName:'offline',modelId:'no-network',capabilities:()=>({structuredOutput:true}),invokeStructured:async request=>{captured=request;return {status:'unavailable',usage:{},safeErrorCode:'OFFLINE_NO_MODEL'};}}});
  assert.equal(captured.input.safe_reply_drafts,undefined);
  assert.deepEqual(captured.input.approved_facts,p.approvedFacts);
  assert.equal(captured.systemContract.some(s=>s.includes('现有企业资料为空')), !known);
  assert.equal(result.reply,null);assert.equal(result.fallbackUsed,false);
 }
});

test('product complaints are not reclassified as requests for a company introduction',async()=>{
 const p=fast.prepareFastSalesContract({facts:['你们产品出现开裂'],communication:'你们产品出现开裂，怎么处理？',intent:'quality_concern',nextAction:'核实问题',replies:{short:'请提供问题照片。',standard:'请提供问题照片。',detailed:'请提供问题照片。'},approvedFacts:[],materials:[]});
 let captured;await fast.runFastSalesRuntime({prepared:p,businessPackId:'isolated',customerId:'',provider:{providerName:'offline',modelId:'no-network',capabilities:()=>({structuredOutput:true}),invokeStructured:async request=>{captured=request;return {status:'unavailable',usage:{},safeErrorCode:'OFFLINE_NO_MODEL'};}}});
 assert.equal(captured.systemContract.some(s=>s.includes('现有企业资料为空')),false);
 assert.deepEqual(captured.input.safe_reply_drafts,p.replyDrafts);
});
test('saved response is a clear failure without synthesized answer; generation receives the corrected boundary',async()=>{
 let calls=0;const p=prepare();const result=await fast.runFastSalesRuntime({prepared:p,businessPackId:'offline',customerId:'',provider:{providerName:'offline',modelId:'saved',capabilities:()=>({structuredOutput:true}),invokeStructured:async request=>{calls++;assert.match(JSON.stringify(request),/未检索到知识只说明当前依据不足/);return {status:'success',usage:{},output:{customer_reply:p.replyDrafts,customer_judgment:{},next_action:{},recommended_assets:[],citations:p.approvedFacts.map(f=>f.sourceId)}};}}});
 assert.equal(calls,1);assert.equal(result.status,'guard_blocked');assert.equal(result.customerReply,null);assert.equal(result.safeErrorCode,'FAST_RESPONSE_GUARD_UNSUPPORTED_ABSENCE');assert.equal(result.retryCount,0);
});
test('employee sees unsupported negative fact warning, not a customer draft',async()=>{
 const auth=loadTypescriptModule(path.resolve('lib/auth-mode.ts'),{'@/lib/prisma':{prisma:{}}});
 const route=loadTypescriptModule(path.resolve('app/api/sales/analyze/route.ts'),{'@/lib/auth-mode':{...auth,requireApplicationIdentity:async()=>({enterpriseId:'offline',userId:'offline',role:'sales'})},'@/lib/battle-store':{analyzeCustomer:async()=>{throw new Error('blocked',{cause:'FAST_RESPONSE_GUARD_UNSUPPORTED_ABSENCE'});}},'@/lib/ai/usage-ledger':{runWithAiUsageContext:async(_,fn)=>fn()},'@/lib/prisma':{prisma:{}}});
 const response=await route.POST(new Request('http://localhost/api/sales/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({communication:'有检测报告吗？',customerId:null})}));const body=await response.json();assert.equal(response.status,503);assert.match(body.error,/尚未确认.*未生成可发送回复/);assert.equal(body.smartReply,undefined);
});
