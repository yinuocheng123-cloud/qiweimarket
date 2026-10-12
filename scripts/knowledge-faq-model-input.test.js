// Contract test only: intercept the provider request, deliberately return unavailable.
// Real Ark output acceptance is recorded separately under docs/acceptance.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadTypescriptModule } = require('./typescript-module-loader');

test('complete FAQ supplies its exact answer instead of missing-definition drafts; no FAQ keeps original guard', async () => {
  const keys = { MARKETCLAW_KNOWLEDGE_V1_ENABLED: 'true', MARKETCLAW_REASONING_ARCHITECTURE: 'v3', MARKETCLAW_V3_CANDIDATE_VALIDATED: 'true', MARKETCLAW_SALES_RESPONSE_MODE: 'fast' };
  const previous = Object.fromEntries(Object.keys(keys).map(k => [k, process.env[k]]));
  Object.assign(process.env, keys);
  let request;
  let rows = [{ id: 'synthetic-faq', name: '合成契约测试', type: 'text', contentHash: 'test', normalizedText: '024. 精配料是什么？\n这是合成测试答案，仅验证原文传递，不作为企业知识。' }];
  const pack = 'yuanpei-manual-acceptance-pack';
  const customer = { id: 'synthetic-customer', enterpriseId: 'synthetic-tenant', businessPackId: pack, name: '测试', contact: '测试', stage: 'new', coreNeed: '', obstacle: '', stakeholderRead: '', lastCommunication: '', risk: '', opportunity: '', nextAction: '' };
  const store = { businessPack: { findMany: async () => [{ id: pack, enabled: true }] }, customer: { findFirst: async () => customer }, arsenalItem: { findMany: async () => [] }, replyPhrase: { findMany: async () => [] }, knowledgeSource: { findMany: async () => rows } };
  const provider = { providerName: 'request-interceptor', modelId: 'no-model-call', capabilities: () => ({ structuredOutput: true }), invokeStructured: async input => { request = input; return { status: 'unavailable', usage: { latencyMs: 0 }, safeErrorCode: 'TEST_NO_MODEL_CALL' }; } };
  try {
    const battle = loadTypescriptModule(path.resolve(__dirname, '../lib/battle-store.ts'), { '@/lib/prisma': { prisma: store }, '@/lib/ai/configured-production-llm-provider': { configuredProductionLLMProvider: () => provider } });
    const input = { enterpriseId: customer.enterpriseId, customerId: customer.id, businessPackId: pack, communication: '精配料是什么？' };
    await assert.rejects(battle.analyzeCustomer(input));
    const answer = rows[0].normalizedText.split('\n')[1];
    assert.deepEqual(request.input.safe_reply_drafts, { short: answer, standard: answer, detailed: answer });
    assert.equal(request.input.approved_facts[0].excerpt, rows[0].normalizedText);
    assert.doesNotMatch(request.input.approved_next_action, /正式定义.*核实|没有.*定义/);
    rows = [];
    await assert.rejects(battle.analyzeCustomer(input));
    assert.match(request.input.safe_reply_drafts.standard, /核实|正式资料/);
    assert.deepEqual(request.input.approved_facts, []);
  } finally {
    for (const key of Object.keys(keys)) if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
  }
});
