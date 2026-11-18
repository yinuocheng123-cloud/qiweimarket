// Offline only: actual retrieval/analyze/provider-boundary code, in-memory records.
// User-confirmed case facts are fixtures, never imported as enterprise knowledge.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadTypescriptModule } = require('./typescript-module-loader');
Object.assign(process.env, { MARKETCLAW_KNOWLEDGE_V1_ENABLED: 'true', MARKETCLAW_REASONING_ARCHITECTURE: 'v3', MARKETCLAW_V3_CANDIDATE_VALIDATED: 'true', MARKETCLAW_SALES_RESPONSE_MODE: 'fast' });
let captured, rows = [], calls = 0;
const customer = { id: 'local-customer', enterpriseId: 'local-tenant', businessPackId: 'yuanpei-manual-acceptance-pack', name: '离线测试', contact: '', stage: 'new', coreNeed: '', obstacle: '', stakeholderRead: '', lastCommunication: '', risk: '', opportunity: '', nextAction: '' };
const prisma = {
  businessPack: { findMany: async () => [{ id: customer.businessPackId, enabled: true }], findFirst: async () => ({ id: customer.businessPackId }) },
  customer: { findFirst: async ({where}) => { assert.equal(where.enterpriseId, customer.enterpriseId); return where.id === customer.id ? customer : null; } },
  arsenalItem: { findMany: async () => [] }, replyPhrase: { findMany: async () => [] },
  knowledgeSource: { findMany: async ({where}) => { assert.deepEqual(where, {
    enterpriseId: customer.enterpriseId, lifecycle: 'imported', category: { not: 'champion_playbook' }, type: { not: 'champion_playbook' }
  }); return rows; } },
  $queryRaw: async sql => {
    assert.match(sql.join(''), /to_regclass/);
    return [{ ready: false }];
  }
};
const provider = { providerName: 'offline-interceptor', modelId: 'no-model', capabilities: () => ({structuredOutput:true}), invokeStructured: async request => { calls++; captured=request; return {status:'unavailable',usage:{},safeErrorCode:'OFFLINE_ONLY'}; } };
const overrides = { '@/lib/prisma': {prisma}, '@/lib/ai/configured-production-llm-provider': {configuredProductionLLMProvider:()=>provider} };
const battle = loadTypescriptModule(path.resolve('lib/battle-store.ts'), overrides);
const fast = loadTypescriptModule(path.resolve('lib/ai/fast-sales-runtime.ts'), overrides);
async function capture(communication, confirmedHistory='', customerId=customer.id) {
  captured=undefined; const before=calls;
  await assert.rejects(battle.analyzeCustomer({enterpriseId:customer.enterpriseId,businessPackId:customer.businessPackId,customerId,communication,confirmedHistory}));
  assert.equal(calls,before+1); assert.ok(captured); return captured.input;
}
test('case 1: existing history reaches the model; missing payment is never inserted',async()=>{
  const history='客户前文：6块加急制作完成后要发到另外地址。';
  let input=await capture('你好，那6块好了吗？',history);
  assert.equal(input.customer_history,history); assert.doesNotMatch(JSON.stringify(input),/未付款|尚未付款|6元/);
  assert.equal(input.safe_reply_drafts,undefined); assert.deepEqual(input.approved_facts,[]);
  input=await capture('你好，那6块好了吗？',history+'\n员工核实当前情况：尚未付款，制作进度未知。');
  assert.match(input.customer_history,/尚未付款，制作进度未知/);
  assert.doesNotMatch(input.customer_history,/尚未生产|已经做好/);
});
test('case 2: sourcing state and latest small-knot requirement stay intact',async()=>{
  const history='客户需求：3块300×150×22红橡结疤料。客服：还在找，不太好找，大结疤能行吗？客户最新要求：要小结疤。';
  const input=await capture('这个今天能好吗？',history);
  assert.equal(input.customer_history,history); assert.equal(input.customer_message,'这个今天能好吗？');
  assert.equal(input.safe_reply_drafts,undefined);
  const p=fast.prepareFastSalesContract({facts:[],communication:input.customer_message,customerHistory:history,intent:'general',nextAction:'',replies:{short:'',standard:'',detailed:''}});
  // Human-authored reference check, NOT generated-model acceptance.
  assert.ok(fast.safeReply('这3块300×150×22的红橡料还在找，小结疤的不太好找，今天能否找到还不能确定。','standard',p,{businessPackId:'offline',customerId:''}));
  assert.equal(fast.safeReply('这8块料保证今天发货。','standard',p,{businessPackId:'offline',customerId:''}),null);
});
test('case 3: exact process-specific evidence is retrieved only when supplied',async()=>{
  const question='咱们这边实木三层的拼板胶用的什么品牌的？';
  rows=[]; assert.deepEqual((await capture(question)).approved_facts,[]);
  rows=[{id:'offline-glue',name:'离线事实夹具',type:'text',contentHash:'fixture-only',normalizedText:'实木三层板拼板胶品牌为有行鲨鱼；三层压贴使用中粘PUR胶。两种用胶用途不同，不代表全部产品通用标准。'}];
  const input=await capture(question);
  assert.equal(input.approved_facts.length,1); assert.match(input.approved_facts[0].excerpt,/拼板胶品牌为有行鲨鱼/);
  assert.match(input.approved_facts[0].excerpt,/三层压贴使用中粘PUR胶/);
  assert.equal(input.customer_history,''); rows=[];
});
test('unassigned identity cannot inherit a supplied customer history; existing manual input remains usable',async()=>{
  const message='客户原话：进度怎样？\n当前情况（员工核实）：还在寻货。';
  const input=await capture(message,'其他客户已付款',null);
  assert.equal(input.customer_history,''); assert.equal(input.customer_message,message);
  assert.doesNotMatch(JSON.stringify(input),/其他客户已付款/);
});
test('actual manual route labels recorded actions and unexecuted plans before generation',async()=>{
  const route=loadTypescriptModule(path.resolve('app/api/sales/analyze/route.ts'),{
    ...overrides,
    '@/lib/auth-mode':{...loadTypescriptModule(path.resolve('lib/auth-mode.ts'),overrides),requireApplicationIdentity:async()=>({enterpriseId:customer.enterpriseId,userId:'local-user',userName:'local',role:'sales'})},
    '@/lib/sales/followup-store':{salesCustomer:async()=>customer,followupHistory:async()=>({confirmed:[],previousRecords:[{createdAt:new Date('2026-10-16T01:00:00Z'),originalCommunication:'客户要小结疤',actionTaken:'已记录需求',nextAction:'联系仓库找货'}]})},
    '@/lib/ai/usage-ledger':{runWithAiUsageContext:async(_,fn)=>fn(),markAiUsageKnowledge:()=>{}}
  });
  const response=await route.POST(new Request('http://localhost/api/sales/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({customerId:customer.id,communication:'进度怎样？'})}));
  assert.equal(response.status,503); // Deliberately unavailable offline provider, no fabricated reply.
  assert.match(captured.input.customer_history,/当时沟通：客户要小结疤/);
  assert.match(captured.input.customer_history,/记录的实际动作：已记录需求/);
  assert.match(captured.input.customer_history,/当时下一步计划（不代表已执行）：联系仓库找货/);
  assert.deepEqual(captured.input.approved_facts,[]);
});
