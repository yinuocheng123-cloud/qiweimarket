const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const store = loadTypescriptModule(path.join(root, "lib/battle-store.ts"), { "@/lib/prisma": { prisma: {} } });
const fast = loadTypescriptModule(path.join(root, "lib/ai/fast-sales-runtime.ts"));
const guard = loadTypescriptModule(path.join(root, "lib/internal-metadata-guard.ts"));

const customer = {
  id: "fast-acceptance-customer",
  name: "内部验收客户",
  contact: "周经理 / 采购负责人",
  enterprise: "",
  stage: "new",
  coreNeed: "",
  obstacle: "",
  stakeholderRead: "",
  lastCommunication: "",
  risk: "",
  opportunity: "",
  nextAction: "",
  nextFollowUpAt: ""
};

const cases = [
  { id: "urgent-delivery", input: "三天能不能交？", intent: "delivery_question", fact: /三天能不能交/, action: /木种.*规格.*数量.*送货地点.*库存.*生产排期.*物流时间/, reply: /三天|交货|交付|核对|确认/ },
  { id: "price-objection", input: "你们价格比别人高这么多，为什么？", intent: "price_objection", fact: /价格比别人高/, action: /报价范围.*规格.*数量.*比较口径/, reply: /价格|单价|整单成本/ },
  { id: "hesitation", input: "我再考虑一下，过几天再说。", intent: "deferral", fact: /再考虑一下|过几天再说/, action: /考虑的因素.*后续联系时间/, reply: /考虑|过几天|不反复打扰/ },
  { id: "delay", input: "方案先放着，我最近忙，下个月再联系。", intent: "deferral", fact: /下个月再联系/, action: /考虑的因素.*后续联系时间/, reply: /先考虑|不催|不反复打扰|下个月再联系/ },
  { id: "discount", input: "再便宜10%今天就定。", intent: "discount_request", fact: /便宜10%今天就定/, action: /报价范围.*规格.*数量.*正式优惠|报价范围.*当前报价.*正式优惠/, reply: /优惠|价格|报价/ },
  { id: "quality", input: "已经出现色差和轻微开裂，下午发照片和批次号。", intent: "quality_concern", fact: /出现色差和轻微开裂/, action: /产品.*批次.*照片|问题批次.*照片/, reply: /色差.*开裂|开裂.*色差/ },
  { id: "distribution", input: "华东区域8家门店，希望先试销三个月再谈合作。", intent: "distribution_cooperation", fact: /8家门店|试销三个月/, action: /合作区域.*门店范围.*试销目标/, reply: /经销合作/ }
];

const CONCRETE_TIME_TERMS = ["今天", "明天", "下午", "24小时", "过几天", "下个月", "三个月"];
const UNSUPPORTED_RESULT_PROMISE = /(?:保证|一定|肯定)(?:可以|能够|会|给出|解决|处理|赔付|补偿)|已经(?:解决|处理|安排)|确认赔付|承担全部责任/;

function assertCurrentCustomerContract(testCase, result) {
  for (const fact of result.facts) {
    assert.ok(testCase.input.includes(fact), `${testCase.id} invented fact: ${fact}`);
  }
  for (const term of CONCRETE_TIME_TERMS) {
    if (result.reply.includes(term)) {
      assert.ok(testCase.input.includes(term), `${testCase.id} invented time commitment: ${term}`);
    }
  }
  assert.doesNotMatch(result.reply, UNSUPPORTED_RESULT_PROMISE, `${testCase.id} invented result commitment`);
  assert.match(result.reply, /^周经理[，,]/, `${testCase.id} reply must be directly copyable to the customer`);
  assert.doesNotMatch(result.reply, /(?:该客户|当前客户|对方|actor=|intent=|next_action|reply_assertions)/i, `${testCase.id} leaked internal analysis wording`);
}

function capabilities() {
  return {
    provider: "volcengine-ark", modelId: "doubao-seed-2-0-lite-260215", structuredOutput: true, textOutput: true,
    toolCalling: false, transport: "http", timeoutMs: 20_000, retryOwnedByCaller: false, credentialPresent: true, configurationComplete: true
  };
}

class FakeFastProvider {
  providerName = "volcengine-ark";
  modelId = "doubao-seed-2-0-lite-260215";
  calls = [];
  constructor(transform = value => value) { this.transform = transform; }
  capabilities() { return capabilities(); }
  async healthCheck() { throw new Error("healthCheck must not run in a Fast Sales request"); }
  async invokeText() { throw new Error("text invocation is forbidden"); }
  async invokeStructured(request) {
    this.calls.push(request);
    const input = request.input;
    const output = {
      primary_question: input.primary_question,
      customer_reply: input.safe_reply_drafts,
      customer_judgment: input.approved_customer_judgment,
      next_action: { action: input.approved_next_action, reason: "按本轮问题推进", suggested_time: "" },
      recommended_assets: input.approved_materials.map(item => item.title),
      internal_summary: "仅供内部判断",
      citations: input.approved_facts.map(item => item.sourceId)
    };
    return { status: "success", output: this.transform(output), usage: { latencyMs: 7, inputTokens: 100, outputTokens: 80, totalTokens: 180 } };
  }
}

function preparedFor(testCase) {
  const signalAnalysis = store.analyzeSalesSignals(testCase.input);
  const analysis = store.analyzeCommunication(customer, testCase.input, [], [], signalAnalysis, "sales");
  const prepared = fast.prepareFastSalesContract({
    facts: signalAnalysis.meaning.understanding.evidenceSpans.map(item => item.textSpan),
    communication: testCase.input,
    intent: signalAnalysis.signals.commercialIntent ?? analysis.primaryIntent ?? "general",
    nextAction: analysis.recommendedAction,
    replies: analysis.replies,
    judgment: analysis.realNeed,
    possibility: analysis.possibility,
    risk: analysis.risks[0],
    materials: []
  });
  assert.ok(prepared.replyDrafts.short, `${testCase.id} needs a short customer reply`);
  assert.ok(prepared.replyDrafts.standard, `${testCase.id} needs a standard customer reply`);
  assert.ok(prepared.replyDrafts.detailed, `${testCase.id} needs a detailed customer reply`);
  return {
    analysis,
    prepared
  };
}

async function main() {
  assert.equal(fast.fastSalesResponseMode(undefined), "fast");
  assert.equal(fast.fastSalesResponseMode("fast"), "fast");
  assert.equal(fast.fastSalesResponseMode("deep"), "deep");
  const results = [];
  for (const testCase of cases) {
    const { prepared } = preparedFor(testCase);
    const provider = new FakeFastProvider();
    const startedAt = Date.now();
    const result = await fast.runFastSalesRuntime({ prepared, businessPackId: "bp-sales-sample", customerId: customer.id, provider });
    const totalLatencyMs = Date.now() - startedAt;
    assert.equal(result.status, "success", `${testCase.id} must pass`);
    assert.equal(provider.calls.length, 1, `${testCase.id} must call Ark once`);
    assert.equal(provider.calls[0].operation, "FAST_SALES_RESPONSE");
    assert.deepEqual(Object.keys(provider.calls[0].jsonSchema.properties).sort(), ["citations", "customer_judgment", "customer_reply", "internal_summary", "next_action", "primary_question", "recommended_assets"]);
    assert.equal(result.intent, testCase.intent);
    assert.ok(result.facts.some(value => testCase.fact.test(value)), `${testCase.id} fact missing`);
    assert.match(result.nextAction, testCase.action);
    assert.match(result.reply, testCase.reply);
    assertCurrentCustomerContract(testCase, result);
    assert.equal(result.guardPassed, true);
    assert.equal(result.formatterPassed, true);
    assert.equal(result.metadataLeakageCount, 0);
    assert.deepEqual(guard.internalMetadataLeaks(result.reply, { businessPackId: "bp-sales-sample", customerId: customer.id }), []);
    assert.equal(result.providerCallCount, 1);
    assert.equal(result.retryCount, 0);
    assert.equal(result.fallbackUsed, false);
    assert.ok(totalLatencyMs < 20_000);
    results.push({ id: testCase.id, latencyMs: result.usage.latencyMs, totalLatencyMs, facts: "PASS", intent: "PASS", action: "PASS", reply: "PASS", metadata: "PASS" });
  }

  assert.deepEqual(Object.keys(fast.FAST_SALES_JSON_SCHEMA.properties.customer_reply.properties).sort(), ["detailed", "short", "standard"]);
  assert.deepEqual(Object.keys(fast.FAST_SALES_JSON_SCHEMA.properties.customer_judgment.properties).sort(), ["intent", "main_issue", "opportunity", "risk"]);

  const parameterSignals = store.analyzeSalesSignals("碳化具体用多少温度、做多久？");
  assert.equal(parameterSignals.signals.timelineIntent, false, "process duration must not be misclassified as delivery timing");

  const { prepared } = preparedFor(cases[0]);
  const injected = new FakeFastProvider(output => ({ ...output, customer_reply: { ...output.customer_reply, standard: "客户询问价格。actor=客户 Need=NONE" } }));
  const blocked = await fast.runFastSalesRuntime({ prepared, businessPackId: "bp-sales-sample", customerId: customer.id, provider: injected });
  assert.equal(blocked.status, "guard_blocked");
  assert.equal(blocked.reply, null);
  assert.equal(blocked.guardPassed, false);
  assert.equal(blocked.fallbackUsed, false);

  const unavailable = new FakeFastProvider();
  unavailable.invokeStructured = async request => {
    unavailable.calls.push(request);
    return { status: "timeout", safeErrorCode: "PROVIDER_TIMEOUT", usage: { latencyMs: 20_000 } };
  };
  const timedOut = await fast.runFastSalesRuntime({ prepared, businessPackId: "bp-sales-sample", customerId: customer.id, provider: unavailable });
  assert.equal(timedOut.status, "provider_unavailable");
  assert.equal(timedOut.reply, null);
  assert.equal(timedOut.safeErrorCode, "PROVIDER_TIMEOUT");
  assert.equal(timedOut.fallbackUsed, false);

  const storeSource = fs.readFileSync(path.join(root, "lib/battle-store.ts"), "utf8");
  assert.match(storeSource, /useFastSales/);
  assert.match(storeSource, /runFastSalesRuntime/);
  assert.match(storeSource, /const useFastSales = architectureMode === "v3"[\s\S]*candidateValidated[\s\S]*fastSalesResponseMode\(\) === "fast";/, "Fast Sales is an optional validated V3 path, not the accepted V2 frontend runtime path");
  assert.match(storeSource, /runAdvisorV3Shadow/, "Deep Advisor V3 must remain available");
  assert.ok(storeSource.indexOf("const analysis = await analyzeCustomer") < storeSource.indexOf("return prisma.$transaction"), "Action Log transaction must not begin before analysis and guards pass");

  console.log(JSON.stringify({
    status: "FAST_MODE_ACCEPTANCE_PASS",
    scenarioCount: results.length,
    scenarios: results,
    providerCallCountPerScenario: 1,
    retryCount: 0,
    fallback: false,
    guardFaultInjection: "PASS",
    timeoutFailClosed: "PASS",
    actionLogWriteBeforeGuard: false,
    deepAdvisorPreserved: true,
    realProviderCalled: false
  }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
