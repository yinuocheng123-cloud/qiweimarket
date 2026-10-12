const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const adviceRuntime = loadTypescriptModule(path.join(root, "lib/customer-ai-advice.ts"));

const weapons = [
  { id: "weapon-1", title: "价值对比表", recommendationReason: "统一比较口径" },
  { id: "weapon-2", title: "场景案例", recommendationReason: "提供可核验证据" },
  { id: "weapon-3", title: "推进清单", recommendationReason: "明确下一步动作" },
  { id: "weapon-4", title: "额外资料", recommendationReason: "不应进入 AI 联动前三项" }
];

const baseContext = {
  customerId: "customer-ai-acceptance",
  businessPackId: "businesspack-ai-acceptance",
  customerName: "主动建议验收客户",
  stageCode: "whole_wood_connect",
  stageLabel: "认识客户",
  coreNeed: "希望提升项目交付稳定性",
  obstacle: "主要障碍待确认",
  stakeholderRead: "采购负责人参与初步判断",
  lastCommunication: "客户希望先了解可验证的合作方式",
  risk: "风险待确认",
  opportunity: "客户愿意安排下一次沟通",
  nextAction: "确认需求和评估标准"
};

const scenes = [
  ["first_contact", "初次沟通"],
  ["interested", "客户有兴趣"],
  ["comparison", "客户比价"],
  ["hesitation", "客户犹豫"],
  ["objection", "客户异议"],
  ["closing", "推进成交"],
  ["revival", "沉睡唤醒"],
  ["repurchase", "老客复购"]
];

function recommendation(id, label, availableWeapons = weapons) {
  return {
    scene: { id, label },
    judgment: `${label}阶段的当前问题`,
    informationSufficient: true,
    weapons: availableWeapons
  };
}

function capabilities() {
  return {
    provider: "synthetic", modelId: "offline-test", structuredOutput: true, textOutput: true,
    toolCalling: false, transport: "http", timeoutMs: 20_000, retryOwnedByCaller: false,
    credentialPresent: true, configurationComplete: true
  };
}

class FakeProvider {
  providerName = "synthetic";
  modelId = "offline-test";
  calls = [];
  constructor(mode = "success") { this.mode = mode; }
  capabilities() { return capabilities(); }
  async healthCheck() { throw new Error("health check must not run per customer request"); }
  async invokeText() { throw new Error("text output is forbidden"); }
  async invokeStructured(request) {
    this.calls.push(request);
    if (this.mode === "timeout") return { status: "timeout", safeErrorCode: "PROVIDER_TIMEOUT", usage: { latencyMs: 20_000 } };
    const options = request.input.approved_options;
    const output = {
      current_judgment: options.current_judgment[0],
      priority_action: options.priority_action[0],
      reason: options.reason[0],
      suggested_wording: options.suggested_wording[1],
      next_action: options.next_action[0]
    };
    if (this.mode === "invalid") output.suggested_wording = "AI 编造的未批准内容";
    return { status: "success", output, usage: { latencyMs: 8, inputTokens: 120, outputTokens: 60, totalTokens: 180 } };
  }
}

async function main() {
  for (const [id, label] of scenes) {
    const rule = adviceRuntime.buildCustomerRuleAdvice(baseContext, recommendation(id, label));
    assert.equal(rule.mode, "rule");
    assert.equal(rule.providerCallCount, 0);
    assert.ok(rule.suggestedWording.length >= 50 && rule.suggestedWording.length <= 120, `${id} wording must be 50-120 characters`);
    assert.ok(rule.currentJudgment && rule.priorityAction && rule.reason && rule.nextAction, `${id} advice fields required`);
    assert.equal(rule.weapons.length, 3, `${id} AI linkage must use 2-3 weapons`);
    assert.deepEqual(rule.weapons.map(item => item.id), weapons.slice(0, 3).map(item => item.id), `${id} weapon order must stay rule-derived`);

    const provider = new FakeProvider();
    const generated = await adviceRuntime.generateCustomerAiAdvice({ context: baseContext, recommendation: recommendation(id, label), provider });
    assert.equal(generated.mode, "ai", `${id} valid provider output should enhance advice`);
    assert.equal(generated.providerCallCount, 1);
    assert.equal(provider.calls.length, 1, `${id} must call provider exactly once`);
    assert.equal(provider.calls[0].operation, "CUSTOMER_ACTIVE_ADVICE");
    assert.equal(generated.suggestedWording, provider.calls[0].input.approved_options.suggested_wording[1]);
    assert.deepEqual(generated.weapons, rule.weapons, `${id} provider cannot change weapon linkage`);
  }

  const sparseContext = {
    ...baseContext,
    coreNeed: "核心需求待确认",
    obstacle: "主要障碍待确认",
    stakeholderRead: "关键人物待确认",
    lastCommunication: "",
    risk: "风险待确认",
    opportunity: "机会待确认",
    nextAction: ""
  };
  const sparseRecommendation = { ...recommendation("first_contact", "初次沟通"), informationSufficient: false };
  const sparse = adviceRuntime.buildCustomerRuleAdvice(sparseContext, sparseRecommendation);
  assert.equal(sparse.missingFields.length, 3, "insufficient context must name 2-3 missing key fields");
  assert.match(sparse.reason, /信息不足.*当前阶段|信息不足.*认识客户/);
  assert.ok(sparse.suggestedWording.length >= 50 && sparse.suggestedWording.length <= 120);

  const empty = adviceRuntime.buildCustomerRuleAdvice(baseContext, recommendation("interested", "客户有兴趣", []));
  assert.deepEqual(empty.weapons, [], "no weapon match must remain a safe empty linkage");

  const timeoutProvider = new FakeProvider("timeout");
  const timedOut = await adviceRuntime.generateCustomerAiAdvice({ context: baseContext, recommendation: recommendation("comparison", "客户比价"), provider: timeoutProvider });
  assert.equal(timedOut.mode, "rule");
  assert.equal(timedOut.fallbackReason, "PROVIDER_TIMEOUT");
  assert.equal(timedOut.providerCallCount, 1);
  assert.equal(timeoutProvider.calls.length, 1, "timeout must not retry or loop");

  const invalidProvider = new FakeProvider("invalid");
  const invalid = await adviceRuntime.generateCustomerAiAdvice({ context: baseContext, recommendation: recommendation("objection", "客户异议"), provider: invalidProvider });
  assert.equal(invalid.mode, "rule");
  assert.equal(invalid.fallbackReason, "INVALID_PROVIDER_RESPONSE");
  assert.equal(invalidProvider.calls.length, 1, "invalid output must not retry or loop");

  const baseline = adviceRuntime.buildCustomerRuleAdvice(baseContext, recommendation("first_contact", "初次沟通")).contextFingerprint;
  for (const field of ["stageLabel", "coreNeed", "obstacle", "stakeholderRead", "lastCommunication", "risk", "opportunity", "nextAction"]) {
    const changed = adviceRuntime.buildCustomerRuleAdvice({ ...baseContext, [field]: `${baseContext[field]}-changed` }, recommendation("first_contact", "初次沟通")).contextFingerprint;
    assert.notEqual(changed, baseline, `${field} must participate in the cache fingerprint`);
  }

  const route = read("app/api/customers/[id]/advice/route.ts");
  const client = read("components/customer-operations/customer-ai-advice.tsx");
  const profile = read("components/customer-operations/customer-profile-card.tsx");
  const customerService = read("lib/customer-operations.ts");
  const schema = read("prisma/schema.prisma");
  assert.match(route, /requireApplicationIdentity/);
  assert.match(route, /readCustomerProfile\(identity\.enterpriseId, id\)/, "tenant scope must be server-derived");
  assert.doesNotMatch(route, /body\.enterpriseId|body\.businessPackId/, "client-selected tenant IDs are forbidden");
  assert.match(route, /adviceCache/);
  assert.match(route, /inflight/);
  assert.match(route, /if \(!refresh\)/);
  assert.match(route, /customer_active_advice/);
  assert.doesNotMatch(route, /prisma\.customer\.(?:update|create)|prisma\.battleRecord\.(?:update|create)|updateCustomerProfile|createBattleRecord/, "advice route must be read-only apart from AI usage ledger");
  assert.match(client, /sessionStorage\.getItem/);
  assert.match(client, /requestedKey\.current === key/);
  assert.match(client, /JSON\.stringify\(\{ refresh \}\)/);
  assert.match(client, /当前为规则建议/);
  assert.match(client, /复制建议说法/);
  assert.match(client, /重新判断/);
  assert.match(profile, /CustomerAiAdvice/);
  assert.match(customerService, /buildCustomerRuleAdvice/);
  assert.doesNotMatch(schema, /model (?:CustomerAdvice|AiAdvice|AdviceCache)/, "v1.2.8 must not add a schema");

  console.log(JSON.stringify({
    status: "CUSTOMER_AI_ACTIVE_ADVICE_PASS",
    scenes: scenes.length,
    contextFieldsRead: 8,
    suggestionFields: ["currentJudgment", "priorityAction", "reason", "suggestedWording", "weapons", "nextAction"],
    weaponLinkageCount: "0_OR_2_TO_3_EXISTING_TENANT_WEAPONS",
    insufficientContext: "PASS_RULE_ADVICE_WITH_3_MISSING_FIELDS",
    providerFailureFallback: "PASS_RULE_ADVICE_VISIBLE",
    providerCallsPerGeneration: "MAX_1",
    retryCount: 0,
    aiCallLoop: false,
    paidProviderCalled: false,
    customerWrites: false,
    battleRecordWrites: false,
    migrationRequired: false
  }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
