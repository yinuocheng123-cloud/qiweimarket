const assert = require("node:assert/strict");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const store = loadTypescriptModule(path.join(root, "lib/battle-store.ts"), { "@/lib/prisma": { prisma: {} } });
const fast = loadTypescriptModule(path.join(root, "lib/ai/fast-sales-runtime.ts"));
const providerModule = loadTypescriptModule(path.join(root, "lib/ai/volcengine-ark-production-llm-provider.ts"));

const customer = {
  id: "v140-candidate-ark-customer",
  name: "隔离候选验收客户",
  contact: "采购负责人",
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
  { id: "Q1", input: "我有个急单，客户要求比较高，能处理吗？", urgentHighRequirement: true },
  { id: "Q2", input: "你们的精配料是什么东西？" },
  { id: "Q3", input: "我已经有供应商了，为什么还要换你们？" },
  { id: "Q4", input: "你们为什么比别人贵？" },
  { id: "Q5", input: "再便宜10%今天就定。" },
  { id: "Q6", input: "方案先放着，我最近忙，下个月再联系。" },
  { id: "Q7", input: "已经出现色差和轻微开裂，下午发照片和批次号。" },
  { id: "Q8", input: "华东区域8家门店，希望先试销三个月再谈合作。" }
];

function preparedFor(input) {
  const signalAnalysis = store.analyzeSalesSignals(input);
  const analysis = store.analyzeCommunication(customer, input, [], [], signalAnalysis, "sales");
  return {
    signalAnalysis,
    prepared: fast.prepareFastSalesContract({
      facts: signalAnalysis.meaning.understanding.evidenceSpans.map(item => item.textSpan),
      communication: input,
      intent: signalAnalysis.signals.commercialIntent ?? analysis.primaryIntent ?? "general",
      nextAction: analysis.recommendedAction,
      replies: analysis.replies,
      judgment: analysis.realNeed,
      possibility: analysis.possibility,
      risk: analysis.risks[0],
      materials: []
    })
  };
}

async function main() {
  assert.ok(process.argv.includes("--confirm-isolated-credential"), "ISOLATED_TEST_CREDENTIAL_CONFIRMATION_REQUIRED");
  const audit = providerModule.auditProductionLLMConfiguration(process.env);
  assert.equal(audit.configurationComplete, true, "ARK_CONFIGURATION_INCOMPLETE");
  const provider = providerModule.configuredProductionLLMProvider(process.env);
  assert.ok(provider, "ARK_PROVIDER_NOT_CONFIGURED");

  const results = [];
  for (const testCase of cases) {
    const { signalAnalysis, prepared } = preparedFor(testCase.input);
    const result = await fast.runFastSalesRuntime({
      prepared,
      businessPackId: "yuanpei-v140-candidate",
      customerId: customer.id,
      provider
    });
    const replies = result.customerReply;
    const threeLevelsPresent = Boolean(replies?.short && replies.standard && replies.detailed);
    const densityDifferent = threeLevelsPresent
      && new Set([replies.short, replies.standard, replies.detailed]).size === 3
      && replies.short.length < replies.detailed.length;
    const defaultStandard = result.reply === replies?.standard;
    const urgentTopicAccurate = !testCase.urgentHighRequirement || (
      signalAnalysis.signals.commercialIntent !== "price_objection"
      && !/价格|报价|贵/.test(Object.values(replies ?? {}).join("\n"))
      && /急单|交期|要求|规格|数量|时间/.test(Object.values(replies ?? {}).join("\n"))
    );
    const passed = result.status === "success"
      && result.providerCallCount === 1
      && result.fallbackUsed === false
      && result.guardPassed
      && result.formatterPassed
      && result.metadataLeakageCount === 0
      && threeLevelsPresent
      && densityDifferent
      && defaultStandard
      && urgentTopicAccurate;
    results.push({
      id: testCase.id,
      status: passed ? "PASS" : "FAIL",
      source: result.status === "success" ? "ARK" : "NONE",
      safeErrorCode: result.safeErrorCode ?? null,
      providerCallCount: result.providerCallCount,
      fallbackUsed: result.fallbackUsed,
      threeLevelsPresent,
      densityDifferent,
      defaultStandard,
      urgentTopicAccurate,
      lengths: replies ? { short: replies.short.length, standard: replies.standard.length, detailed: replies.detailed.length } : null,
      metadataLeakageCount: result.metadataLeakageCount
    });
  }

  const passed = results.filter(item => item.status === "PASS").length;
  console.log(JSON.stringify({
    suite: "MARKETCLAW_V140_CANDIDATE_ARK_Q1_Q8",
    status: passed === cases.length ? "PASS" : "FAIL",
    provider: audit.selectedProvider,
    model: audit.selectedModel,
    credentialPresent: audit.credentialPresent,
    credentialValueEmitted: false,
    total: cases.length,
    passed,
    results
  }, null, 2));
  if (passed !== cases.length) process.exitCode = 1;
}

main().catch(error => {
  console.error(JSON.stringify({
    suite: "MARKETCLAW_V140_CANDIDATE_ARK_Q1_Q8",
    status: "BLOCKED",
    safeError: String(error?.message || "ARK_VALIDATION_FAILED"),
    credentialValueEmitted: false
  }, null, 2));
  process.exitCode = 1;
});
