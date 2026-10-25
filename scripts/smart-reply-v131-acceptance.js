const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const store = loadTypescriptModule(path.join(root, "lib/battle-store.ts"), { "@/lib/prisma": { prisma: {} } });
const smart = loadTypescriptModule(path.join(root, "lib/smart-reply.ts"));

const baseCustomer = {
  id: "v131-customer-a",
  businessPackId: "v131-pack-a",
  name: "智能回复验收客户",
  contact: "周经理",
  enterprise: "验收企业A",
  stage: "deep_following",
  coreNeed: "确认适合项目的稳定供货方案",
  obstacle: "需要把价值、品质与交付条件核清",
  stakeholderRead: "业务负责人参与，决策人仍需确认",
  lastCommunication: "客户已了解基础方案，正在比较条件",
  risk: "只比较单价会忽略整单成本",
  opportunity: "客户愿意继续核对方案",
  nextAction: "确认比较口径并约下一次沟通",
  nextFollowUpAt: "",
  lastFollowUpAt: "",
  currentStageId: "",
  stageLabel: "深入跟进",
  tags: []
};

const scenarios = [
  ["A_PRICE", "这个项目怎么报价？"],
  ["B_TOO_EXPENSIVE", "你们这个太贵了，比别人高不少。"],
  ["C_DIFFERENCE", "你们和普通板材到底有什么区别？"],
  ["D_CONSIDER", "我再考虑一下吧。"],
  ["E_INTERESTED", "方案不错，我们有兴趣，下一步怎么推进？"],
  ["F_DELIVERY_SERVICE", "多久能交？后续服务怎么安排？"],
  ["G_SPARSE", "再看看。"],
  ["H_NO_KNOWLEDGE", "想先了解一下。"]
];

function analyze(message, customer = baseCustomer) {
  const signals = store.analyzeSalesSignals(message);
  return store.analyzeCommunication(customer, message, [], [], signals, "sales");
}

for (const [name, message] of scenarios) {
  const analysis = analyze(message);
  const primary = analysis.replies.standard;
  assert.ok(primary.length >= 25 && primary.length <= 260, `${name} must produce a concise sendable reply`);
  assert.ok(/[？?]|确认|核对|安排|下一步|沟通|回复|资料|方案|联系/.test(primary), `${name} must clarify or advance the next step`);
  assert.doesNotMatch(primary, /^(好的，我了解了|感谢您的反馈|我们会进一步沟通)[。！]?$/, `${name} must not be an empty acknowledgement`);
  assert.equal(smart.smartReplyIntentLabel(analysis).length > 0, true, `${name} intent label required`);
  assert.equal(smart.smartReplyJudgment(analysis).length > 0, true, `${name} judgment required`);
}

const sparse = analyze("再看看。");
assert.match(sparse.replies.standard, /价格|方案|时间|问题|确认|考虑/, "sparse message must ask a safe clarifying question");
assert.match(sparse.replies.standard, /[？?]/, "sparse message must include a clarification question");

const clarified = analyze("我再考虑一下吧。");
assert.match(clarified.replies.standard, /[？?]/);
for (const stage of ["认识客户", "风险停滞", ""]) {
  assert.equal(smart.applySmartReplyStageContext(clarified, stage).replies.standard, clarified.replies.standard, "an existing concrete question must not receive a second generic stage prompt");
}
const needsBridge = { ...clarified, recommendedReply: "理解，您可以再考虑一下。", replies: { ...clarified.replies, standard: "理解，您可以再考虑一下。" } };
const early = smart.applySmartReplyStageContext(needsBridge, "认识客户");
const stalled = smart.applySmartReplyStageContext(needsBridge, "风险停滞");
assert.equal(smart.applySmartReplyStageContext(needsBridge, "").replies.standard, needsBridge.replies.standard, "unknown customer stage must not be invented");
assert.notEqual(early.replies.standard, stalled.replies.standard, "a missing next step should use the confirmed customer stage");
assert.match(early.replies.standard, /使用场景|重点/);
assert.match(stalled.replies.standard, /顾虑|未决条件/);

const tenantA = smart.applySmartReplyStageContext(analyze("我再考虑一下吧。", { ...baseCustomer, id: "tenant-a-customer", businessPackId: "tenant-a-pack", enterprise: "企业A" }), "认识客户");
const tenantB = smart.applySmartReplyStageContext(analyze("我再考虑一下吧。", { ...baseCustomer, id: "tenant-b-customer", businessPackId: "tenant-b-pack", enterprise: "企业B" }), "认识客户");
assert.equal(tenantA.replies.standard, tenantB.replies.standard, "shared stage context must not branch on tenant identity");

const context = smart.smartReplyCustomerContext({ ...baseCustomer, currentStage: { label: "深入跟进" } });
assert.deepEqual(Object.keys(context), ["stage", "coreNeed", "obstacle", "stakeholderRead", "lastCommunication", "risk", "opportunity", "nextAction"]);
assert.equal(Object.values(context).filter(Boolean).length, 8, "all eight customer context fields must be available");

assert.equal(smart.SMART_REPLY_CAPABILITY.autoChatReadStatus, "MANUAL_INPUT");
assert.equal(smart.SMART_REPLY_CAPABILITY.manualPasteRequired, false);
assert.equal(smart.SMART_REPLY_CAPABILITY.sendMode, "SAFE_COPY");
assert.equal(smart.SMART_REPLY_CAPABILITY.confirmRequired, true);
assert.equal(smart.SMART_REPLY_CAPABILITY.autoSend, false);
assert.match(smart.SMART_REPLY_CAPABILITY.wecomChatReadBlocker, /48002|datazone/i);

const route = read("app/api/sales/analyze/route.ts");
const storeSource = read("lib/battle-store.ts");
const workspace = read("components/wecom-sales-workspace.tsx");
const panel = read("components/smart-reply-panel.tsx");
const schema = read("prisma/schema.prisma");

assert.match(route, /requireApplicationIdentity/);
assert.match(route, /salesCustomer\(actor, body\.customerId\)/);
assert.match(route, /enterpriseId: actor\.enterpriseId/);
assert.doesNotMatch(route, /body\.enterpriseId|body\.businessPackId/, "client-selected tenant identity is forbidden");
assert.match(route, /history\.confirmed\.slice\(0, 3\)/);
assert.match(route, /history\.previousRecords\.slice\(0, 3\)/);
assert.match(route, /availableArsenalWhere/);
assert.doesNotMatch(route, /providerMode: "rules_only"/, "AI failure must not return rule templates as recommendations");
assert.match(route, /SalesFlowError\("AI_UNAVAILABLE", 503/);
assert.match(storeSource, /input\.providerMode === "rules_only"/);
assert.doesNotMatch(route, /while\s*\(|setInterval|Promise\.all\([^)]*analyzeCustomer/, "generation route must not retry or loop provider calls");

for (const marker of ["客户消息", "推荐回复", "复制回复", "重新生成", "不自动记入跟进"]) {
  assert.match(panel, new RegExp(marker), `smart reply UI missing ${marker}`);
}
assert.match(panel, /onClick=\{\(\) => void handleCopy\(\)\}/);
assert.match(panel, /const succeeded = await \(mode === "wecom" \? onConfirmSend : onCopy\)\(\)/);
assert.match(panel, /onClick=\{onGenerateManual\}/);
assert.doesNotMatch(panel, /确认发送到当前会话/, "SDK send must not be presented as a draft insertion action");
assert.doesNotMatch(panel, /自动发送微信/, "smart reply must not expose an automatic send control");
assert.match(workspace, /setCurrentReply\(nextReply\)/);
assert.match(workspace, /setReply\(result\.smartReply\.customerReply\.standard\)/);
assert.doesNotMatch(schema, /model (?:ChatHistory|ChatMessage|SmartReply|ConversationArchive)/, "v1.3.1 must not add chat archive tables");

console.log(JSON.stringify({
  status: "SMART_REPLY_V131_PASS",
  scenarios: [...scenarios.map(item => item[0]), "I_AI_FAILURE_EXPLICIT_ERROR", "J_CROSS_TENANT_DENIED"],
  autoChatReadStatus: "MANUAL_INPUT",
  manualPasteRequired: false,
  customerContextFields: 8,
  knowledgeAndWeaponScope: "SERVER_DERIVED_TENANT",
  sendMode: "SAFE_COPY",
  confirmRequired: true,
  crossTenantStageCompatibility: "PASS_IN_MEMORY_NO_DATABASE_WRITE",
  autoSend: false,
  providerCallsPerExplicitGeneration: "MAX_1",
  aiCallLoop: false,
  aiBatchScan: false,
  migrationRequired: false
}, null, 2));
