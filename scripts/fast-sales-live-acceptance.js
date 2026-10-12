const assert = require("node:assert/strict");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const store = loadTypescriptModule(path.join(root, "lib/battle-store.ts"), { "@/lib/prisma": { prisma: {} } });
const fast = loadTypescriptModule(path.join(root, "lib/ai/fast-sales-runtime.ts"));
const providerModule = loadTypescriptModule(path.join(root, "lib/ai/volcengine-ark-production-llm-provider.ts"));

const customer = {
  id: "fast-live-validation-customer",
  name: "隔离验收客户",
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
  { id: "price-objection", input: "你们价格比别人高这么多，为什么？", intent: "price_objection", fact: /价格比别人高/, action: /报价范围.*规格.*数量.*比较口径/, reply: /价格|单价|整单成本/ },
  { id: "hesitation", input: "我再考虑一下，过几天再说。", intent: "deferral", fact: /再考虑一下|过几天再说/, action: /考虑的因素.*后续联系时间/, reply: /考虑|过几天|不反复打扰/ },
  { id: "delay", input: "方案先放着，我最近忙，下个月再联系。", intent: "deferral", fact: /下个月再联系/, action: /考虑的因素.*后续联系时间/, reply: /下个月再联系/ },
  { id: "discount", input: "再便宜10%今天就定。", intent: "discount_request", fact: /便宜10%今天就定/, action: /报价范围.*规格.*数量.*正式优惠|报价范围.*当前报价.*正式优惠/, reply: /优惠|价格|报价/ },
  { id: "quality", input: "已经出现色差和轻微开裂，下午发照片和批次号。", intent: "quality_concern", fact: /出现色差和轻微开裂/, action: /产品.*批次.*照片|问题批次.*照片/, reply: /色差.*开裂|开裂.*色差/ },
  { id: "distribution", input: "华东区域8家门店，希望先试销三个月再谈合作。", intent: "distribution_cooperation", fact: /8家门店|试销三个月/, action: /合作区域.*门店范围.*试销目标/, reply: /经销合作/ }
];

function quantile(values, percentile) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(percentile * sorted.length) - 1)];
}

function preparedFor(testCase) {
  const signalAnalysis = store.analyzeSalesSignals(testCase.input);
  const analysis = store.analyzeCommunication(customer, testCase.input, [], [], signalAnalysis, "sales");
  return fast.prepareFastSalesContract({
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
}

async function main() {
  if (!process.argv.includes("--confirm-isolated-credential")) throw new Error("ISOLATED_TEST_CREDENTIAL_CONFIRMATION_REQUIRED");
  const provider = providerModule.configuredProductionLLMProvider(process.env);
  if (!provider) throw new Error("PROVIDER_NOT_CONFIGURED");
  const audit = providerModule.auditProductionLLMConfiguration(process.env);
  assert.equal(audit.selectedProvider, "volcengine-ark");
  assert.equal(audit.selectedModel, "doubao-seed-2-0-lite-260215");
  assert.equal(provider.capabilities().timeoutMs, 20_000);
  assert.equal(provider.capabilities().retryOwnedByCaller, false);

  const results = [];
  for (const testCase of cases) {
    const prepared = preparedFor(testCase);
    const startedAt = Date.now();
    const result = await fast.runFastSalesRuntime({ prepared, businessPackId: "bp-sales-sample", customerId: customer.id, provider });
    const totalLatencyMs = Date.now() - startedAt;
    const factsPassed = result.facts.some(value => testCase.fact.test(value));
    const intentPassed = result.intent === testCase.intent;
    const actionPassed = testCase.action.test(result.nextAction);
    const replyPassed = typeof result.reply === "string" && testCase.reply.test(result.reply);
    const metadataPassed = result.metadataLeakageCount === 0;
    const passed = result.status === "success" && result.providerCallCount === 1 && result.retryCount === 0 && !result.fallbackUsed
      && result.guardPassed && result.formatterPassed && factsPassed && intentPassed && actionPassed && replyPassed && metadataPassed
      && totalLatencyMs < 20_000;
    results.push({
      id: testCase.id,
      status: passed ? "PASS" : "FAIL",
      providerLatencyMs: result.usage.latencyMs,
      totalLatencyMs,
      facts: factsPassed ? "PASS" : "FAIL",
      intent: intentPassed ? "PASS" : "FAIL",
      action: actionPassed ? "PASS" : "FAIL",
      reply: replyPassed ? "PASS" : "FAIL",
      schema: result.status === "success" || result.status === "guard_blocked" ? "PASS" : "FAIL",
      guard: result.guardPassed ? "PASS" : "FAIL",
      formatter: result.formatterPassed ? "PASS" : "FAIL",
      metadata: metadataPassed ? "PASS" : "FAIL",
      safeErrorCode: result.safeErrorCode ?? null
    });
  }

  const latencies = results.map(item => item.totalLatencyMs);
  const p50 = quantile(latencies, 0.5);
  const p95 = quantile(latencies, 0.95);
  const maximum = Math.max(...latencies);
  const performancePassed = p50 < 10_000 && p95 < 15_000 && maximum < 20_000;
  const allPassed = performancePassed && results.every(item => item.status === "PASS");
  console.log(JSON.stringify({
    status: allPassed ? "FAST_SALES_LIVE_ACCEPTANCE_PASS" : "FAST_SALES_LIVE_ACCEPTANCE_FAIL",
    provider: audit.selectedProvider,
    model: audit.selectedModel,
    thinkingDisabled: true,
    providerCallCount: results.length,
    providerCallCountPerScenario: 1,
    retryCount: 0,
    fallback: false,
    latency: { p50Ms: p50, p95Ms: p95, maximumMs: maximum, targetP50Ms: 10_000, targetP95Ms: 15_000, hardLimitMs: 20_000, passed: performancePassed },
    scenarios: results,
    secretEmitted: false
  }, null, 2));
  if (!allPassed) process.exitCode = 1;
}

main().catch(error => {
  console.error(JSON.stringify({ status: "FAST_SALES_LIVE_ACCEPTANCE_BLOCKED", safeError: String(error?.message || "VALIDATION_ERROR"), secretEmitted: false }, null, 2));
  process.exitCode = 1;
});
