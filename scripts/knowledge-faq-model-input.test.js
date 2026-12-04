// Exercise the real advisor entry point with synthetic stores and provider responses.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
function loadBattle(store, provider, runV3Shadow) {
  // Each test must bind its own dependencies when the TypeScript modules are first loaded.
  delete require.cache[require.resolve('./typescript-module-loader')];
  const { loadTypescriptModule } = require('./typescript-module-loader');
  const overrides = {
    '@/lib/prisma': { prisma: store },
    '@/lib/ai/configured-production-llm-provider': { configuredProductionLLMProvider: () => provider }
  };
  if (runV3Shadow) {
    const runtime = loadTypescriptModule(path.resolve(__dirname, '../lib/ai/reasoning-v3-runtime.ts'), overrides);
    overrides['@/lib/ai/reasoning-v3-runtime'] = { ...runtime, runV3Shadow };
  }
  return loadTypescriptModule(path.resolve(__dirname, '../lib/battle-store.ts'), overrides);
}

test('complete FAQ supplies its exact answer instead of missing-definition drafts; no FAQ keeps original guard', async () => {
  const keys = { MARKETCLAW_KNOWLEDGE_V1_ENABLED: 'true', MARKETCLAW_REASONING_ARCHITECTURE: 'v3', MARKETCLAW_V3_CANDIDATE_VALIDATED: 'true', MARKETCLAW_SALES_RESPONSE_MODE: 'fast' };
  const previous = Object.fromEntries(Object.keys(keys).map(k => [k, process.env[k]]));
  Object.assign(process.env, keys);
  let request;
  let rows = [{ id: 'synthetic-faq', name: '合成契约测试', type: 'text', contentHash: 'test', normalizedText: '024. 精配料是什么？\n这是合成测试答案，仅验证原文传递，不作为企业知识。' }];
  const pack = 'yuanpei-manual-acceptance-pack';
  const customer = { id: 'synthetic-customer', enterpriseId: 'synthetic-tenant', businessPackId: pack, name: '测试', contact: '测试', stage: 'new', coreNeed: '', obstacle: '', stakeholderRead: '', lastCommunication: '', risk: '', opportunity: '', nextAction: '' };
  const store = {
    businessPack: { findMany: async () => [{ id: pack, enabled: true }] },
    customer: { findFirst: async () => customer },
    stageOption: { findMany: async ({ where }) => { assert.equal(where.enterpriseId, customer.enterpriseId); return []; } },
    battleRecord: { findMany: async ({ where }) => {
      assert.equal(where.customerId, customer.id);
      assert.equal(where.customer.enterpriseId, customer.enterpriseId);
      return [];
    } },
    arsenalItem: { findMany: async () => [] },
    replyPhrase: { findMany: async () => [] },
    knowledgeSource: { findMany: async () => rows }
  };
  const provider = { providerName: 'request-interceptor', modelId: 'no-model-call', capabilities: () => ({ structuredOutput: true }), invokeStructured: async input => { request = input; return { status: 'unavailable', usage: { latencyMs: 0 }, safeErrorCode: 'TEST_NO_MODEL_CALL' }; } };
  try {
    const battle = loadBattle(store, provider);
    const input = { enterpriseId: customer.enterpriseId, customerId: customer.id, businessPackId: pack, communication: '精配料是什么？' };
    await assert.rejects(battle.analyzeCustomer(input));
    assert.equal(request.input.safe_reply_drafts, undefined);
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

test('advisor drafts and citations follow the knowledge that answers the customer', async t => {
  const keys = { MARKETCLAW_KNOWLEDGE_V1_ENABLED: 'true', MARKETCLAW_REASONING_ARCHITECTURE: 'v2',
    MARKETCLAW_V3_CANDIDATE_VALIDATED: 'true', MARKETCLAW_SALES_RESPONSE_MODE: 'deep' };
  const previous = Object.fromEntries(Object.keys(keys).map(k => [k, process.env[k]]));
  Object.assign(process.env, keys);
  let rows = [];
  let customer;
  const source = (id, name, text) => ({ id, name, type: 'text', contentHash: id, normalizedText: `${name}\n${text}` });
  const store = {
    businessPack: { findMany: async ({ where }) => { assert.equal(where.enterpriseId, customer.enterpriseId); return [{ id: customer.businessPackId, enabled: true }]; } },
    customer: { findFirst: async ({ where }) => { assert.equal(where.enterpriseId, customer.enterpriseId); return customer; } },
    stageOption: { findMany: async () => [] },
    battleRecord: { findMany: async () => [] },
    arsenalItem: { findMany: async () => [] },
    replyPhrase: { findMany: async () => [] },
    knowledgeSource: { findMany: async ({ where }) => { assert.equal(where.enterpriseId, customer.enterpriseId); return rows; } }
  };
  const provider = { providerName: 'must-not-call', modelId: 'none', capabilities: () => ({ structuredOutput: true }), invokeStructured: async () => { throw new Error('V2 rule path must not call a model'); } };
  try {
    const shadowSummary = '已在本地验证的合成判断';
    const battle = loadBattle(store, provider, async () => ({
      status: 'success',
      interpretation: { understandingSummary: shadowSummary, businessMeaning: '合成业务判断' },
      validation: { validatedReasoning: { noActionReason: '需核对情况', businessImplication: '合成业务判断' } },
      responseGuard: { passed: true, visibleText: '合成的模型回答，不能替换销售草稿。' },
      arsenal: { materialIds: [], reasons: {} }
    }));
    const { loadTypescriptModule } = require('./typescript-module-loader');
    const knowledge = loadTypescriptModule(path.resolve(__dirname, '../lib/knowledge/knowledge-mvp.ts'));
    const run = async (pack, communication, nextRows, providerMode) => {
      customer = { id: `customer-${pack}`, enterpriseId: 'synthetic-tenant', businessPackId: pack, name: '测试', contact: '测试', stage: 'new', coreNeed: '', obstacle: '', stakeholderRead: '', lastCommunication: '', risk: '', opportunity: '', nextAction: '' };
      rows = nextRows;
      const analysis = await battle.analyzeCustomer({ enterpriseId: customer.enterpriseId, customerId: customer.id, businessPackId: pack, communication, providerMode });
      return { analysis, raw: knowledge.rankKnowledgeSources(rows, communication), visible: (analysis.knowledgeCitations ?? []).map(item => item.sourceId) };
    };

    const question = '你们原木板材为什么稳定？';
    const generic = 'synthetic-generic-pack';
    const pilot = 'yuanpei-manual-acceptance-pack';
    const incidental = source('incidental', '发货安排', '本批原木板材的发货时间稳定，预计每周三统一发出。');
    const denial = source('denial', '材料登记', '原木板材是本批次的材料名称。资料没有记载尺寸稳定的原因。');
    const causal = source('causal', '干燥调湿工序', '本组原木板材先分段干燥，再静置调湿。板材内部的含水率差减小，所以在同一环境下尺寸较稳定。');
    const undocumentedDrying = source('missing-process', '二次烘干工艺说明', '二次烘干的具体原理尚未记载。');
    const dryingQuestion = '二次烘干有什么用？';
    await t.test('search matches alone do not ground an answer', async () => {
      const none = await run(generic, question, []);
      const disputedCause = source('disputed', '干燥试验记录', '未发现原木板材的含水率差减小会让尺寸在同一环境下较稳定的证据。');
      const shippingCause = source('shipping-cause', '备货记录', '本组原木板材统一提前备货，因此发货时间较稳定。');
      const unrelatedSubject = source('other-subject', '包装材料对照', '本组原木板材用于外包装。泡沫板经恒温处理，所以泡沫板尺寸较稳定。');
      const internalOnly = source('internal-only', '调湿试验', '本组原木板材经过调湿，因此在低湿条件下尺寸较稳定。仅限内部资料。');
      const comparedSubject = source('compared-subject', '材料对照', '本组原木板材和泡沫板做了对比，后者进恒温室调湿，所以雨季尺寸稳定。');
      const staffOnly = source('staff-only', '板材检验纪要', '本组原木板材经过调湿，因此在低湿条件下尺寸较稳定。板材检验纪要只在员工培训使用。');
      for (const candidate of [incidental, denial, disputedCause, shippingCause, unrelatedSubject, internalOnly, comparedSubject, staffOnly]) {
        const item = await run(generic, question, [candidate]);
        assert.deepEqual(item.raw.map(match => match.sourceId), [candidate.id]);
        assert.deepEqual(item.visible, []);
        assert.equal(item.analysis.approvedSourceGap, true);
        assert.deepEqual(item.analysis.replies, none.analysis.replies);
        assert.doesNotMatch(JSON.stringify(item.analysis.replies), /每周三|分段干燥|静置调湿|含水率差|仅限内部资料|员工培训|恒温室/);
      }
    });

    await t.test('pilot templates reject scope tags, spot measurements, labels and internal notes', async () => {
      const cases = [
        ['scope-tag', '含水率是什么？', '含水率资料覆盖范围为 ALL_PRODUCTS。', /ALL_PRODUCTS|12\s*[%％]/],
        ['spot-reading', '含水率是什么？', '所有产品上次抽测含水率为12%。', /12\s*[%％]|统一执行/],
        ['pressing-label', '无水压贴是什么？', '无水压贴用于登记流程标签。', /减少额外水分|结合稳定|平整度/],
        ['private-drying', dryingQuestion, '内部资料：二次烘干用于调整含水率。', /内部资料|调整含水率|提高材料稳定性/],
        ['training-index', dryingQuestion, '二次烘干和含水率是工艺培训目录中的两项。', /工艺培训|提高材料稳定性|再次调整木料/]
      ];
      for (const [id, query, excerpt, unsupportedClaim] of cases) {
        for (const providerMode of [undefined, 'rules_only']) {
          const item = await run(pilot, query, [source(id, '合成工艺资料', excerpt)], providerMode);
          assert.deepEqual(item.raw.map(match => match.sourceId), [id]);
          assert.deepEqual(item.visible, []);
          assert.equal(item.analysis.approvedSourceGap, true);
          for (const draft of Object.values(item.analysis.replies)) {
            assert.doesNotMatch(draft, unsupportedClaim);
          }
        }
      }
    });

    await t.test('all reply lengths use an approved explanation and carry its condition', async () => {
      for (const providerMode of [undefined, 'rules_only']) {
        const result = await run(generic, question, [incidental, causal], providerMode);
        assert.deepEqual(result.raw.map(match => match.sourceId).sort(), ['causal', 'incidental']);
        assert.deepEqual(result.visible, ['causal']);
        assert.equal(result.analysis.approvedSourceGap, false);
        const replies = Object.values(result.analysis.replies);
        assert.equal(new Set(replies).size, 3);
        for (const draft of replies) {
          assert.match(draft, /含水率差/);
          assert.match(draft, /同一环境/);
          assert.match(draft, /本组|该组|这组/);
          assert.match(draft, /较稳定|相对稳定/);
          assert.doesNotMatch(draft, /每周三|保证不变形|永不变形/);
        }
      }
    });

    await t.test('a draft that uses a relevant explanation preserves the original humidity condition', async () => {
      const scoped = source('low-humidity', '调湿试验', '本组原木板材经过调湿，因此在低湿条件下尺寸较稳定。');
      for (const providerMode of [undefined, 'rules_only']) {
        const baseline = await run(generic, question, [], providerMode);
        const result = await run(generic, question, [scoped], providerMode);
        assert.deepEqual(result.raw.map(match => match.sourceId), ['low-humidity']);
        if (result.visible.length === 0) {
          assert.deepEqual(result.analysis.replies, baseline.analysis.replies);
          continue;
        }
        assert.deepEqual(result.visible, ['low-humidity']);
        for (const draft of Object.values(result.analysis.replies)) {
          assert.match(draft, /低湿/);
          assert.doesNotMatch(draft, /同一环境/);
        }
      }
    });

    await t.test('an undocumented process cannot trigger a confident template or citation', async () => {
      const topicOnly = source('topic-only', '二次烘干工艺登记', '二次烘干仅登记了工艺名称。');
      const explicitDenial = source('denied-process', '二次烘干工艺核验', '二次烘干不调整木料含水，对材料稳定性没有改善。');
      for (const providerMode of [undefined, 'rules_only']) {
        for (const candidates of [[undocumentedDrying], [topicOnly], [explicitDenial], []]) {
          const item = await run(pilot, dryingQuestion, candidates, providerMode);
          assert.deepEqual(item.raw.map(match => match.sourceId), candidates.map(candidate => candidate.id));
          assert.deepEqual(item.visible, []);
          assert.equal(item.analysis.approvedSourceGap, true);
          for (const draft of Object.values(item.analysis.replies)) {
            assert.match(draft, /核实|核对|确认|未记载|没有|未说明/);
            assert.doesNotMatch(draft, /提高材料稳定性|让材料更稳定|降低.*(?:变形|开裂)|再次调整木料的含水状态/);
          }
        }
      }
    });

    await t.test('general knowledge does not replace an answer about this order', async () => {
      const mixedQuestion = '你们原木板材为什么稳定？这批订单的报价和交期是多少？';
      for (const providerMode of [undefined, 'rules_only']) {
        const baseline = await run(generic, mixedQuestion, [], providerMode);
        const result = await run(generic, mixedQuestion, [causal], providerMode);
        assert.ok(result.raw.some(match => match.sourceId === 'causal'));
        assert.deepEqual(result.visible, []);
        assert.deepEqual(result.analysis.replies, baseline.analysis.replies);
        assert.doesNotMatch(JSON.stringify(result.analysis.replies), /含水率差/);
      }
    });

    // Positive: pilot-pack process replies keep exactly the source that gated them, not other candidates.
    const drying = source('drying', '二次烘干工艺说明', '二次烘干是在原有干燥基础上再次调整木料含水状态，用于提高材料稳定性。');
    const general = source('general-drying', '烘干说明', '烘干有什么用：普通烘干用于降低木料初始含水。');
    await t.test('a supported process uses only the document that supplies its explanation', async () => {
      for (const providerMode of [undefined, 'rules_only']) {
        const purpose = await run(pilot, dryingQuestion, [general, drying, undocumentedDrying], providerMode);
        assert.deepEqual(purpose.raw.map(item => item.sourceId).sort(), ['drying', 'general-drying', 'missing-process']);
        assert.deepEqual(purpose.visible, ['drying']);
        assert.equal(purpose.analysis.approvedSourceGap, false);
        assert.match(purpose.analysis.replies.standard, /二次烘干是在原有干燥基础上/);
        for (const draft of Object.values(purpose.analysis.replies)) {
          assert.doesNotMatch(draft, /开裂|变形/);
        }
      }
    });
    const parameter = await run(pilot, '二次烘干温度多少度？', [general, drying]);
    assert.deepEqual(parameter.visible, ['drying']);
    assert.equal(parameter.analysis.approvedSourceGap, false);
    assert.match(parameter.analysis.replies.standard, /没有可以直接套用到所有产品的温度和时长/);
    for (const [id, term, evidence, expectedReply] of [
      ['moisture', '含水率', '所有产品统一执行含水率≤12%。', /所有产品统一执行含水率≤12%/],
      ['pressing', '无水压贴', '无水压贴通过受控压贴减少额外水分影响。', /减少额外水分/]
    ]) {
      const matched = await run(pilot, `${term}是什么？`, [source(id, term, evidence)]);
      assert.deepEqual(matched.visible, [id]);
      assert.equal(matched.analysis.approvedSourceGap, false);
      assert.match(matched.analysis.replies.standard, expectedReply);
      if (id === 'pressing') {
        for (const draft of Object.values(matched.analysis.replies)) {
          assert.match(draft, expectedReply);
          assert.doesNotMatch(draft, /结合稳定|平整度/);
        }
      }
    }

    await t.test('deep V3 retains grounded drafts and their sources alongside its interpretation', async () => {
      for (const [pack, query, sources] of [[generic, question, [denial]], [generic, question, [causal]],
        [pilot, dryingQuestion, [general, drying]], [pilot, dryingQuestion, [undocumentedDrying]]]) {
        process.env.MARKETCLAW_REASONING_ARCHITECTURE = 'v2';
        const v2 = await run(pack, query, sources);
        process.env.MARKETCLAW_REASONING_ARCHITECTURE = 'v3';
        const v3 = await run(pack, query, sources);
        assert.notEqual(v2.analysis.summary, shadowSummary);
        assert.equal(v3.analysis.summary, shadowSummary);
        assert.deepEqual(v3.analysis.replies, v2.analysis.replies);
        assert.deepEqual(v3.visible, v2.visible);
        assert.equal(v3.analysis.approvedSourceGap, v2.analysis.approvedSourceGap);
      }
    });
  } finally {
    for (const key of Object.keys(keys)) if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
  }
});
