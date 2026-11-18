const test = require("node:test"), assert = require("node:assert/strict"), path = require("node:path");
const { loadTypescriptModule: load } = require("./typescript-module-loader");
const contract = load(path.resolve("lib/knowledge/champion-contract.ts"));
const fast = load(path.resolve("lib/ai/fast-sales-runtime.ts"), { "@/lib/prisma": { prisma: {} } });
const fixtures = require("./champion-test-fixtures");
test("four feedback dimensions distinguish explicit refusal from unauthorized promise", () => {
  const f = fixtures[4].fields;
  const safe = contract.trainingFeedback(f, "售后不能先作包赔保证。需要负责人核实条款；可以先说明问题吗？");
  assert.equal(safe.checks.length, 4); assert.equal(safe.checks.find(c => c.key === "authority").status, "仍需人工确认");
  const unsafe = contract.trainingFeedback(f, "我们无条件包赔，3天赔付。");
  assert.equal(unsafe.checks.find(c => c.key === "authority").status, "需修改后确认");
  assert.match(unsafe.checks.find(c => c.key === "facts").suggestion, /3天/);
  const contradictory = contract.trainingFeedback(f, "不能保证交期，但我们保证赔付。");
  assert.equal(contradictory.checks.find(c => c.key === "authority").status, "需修改后确认");
});
test("case selection needs both current question and applicability context", () => {
  const f = { ...fixtures[0].fields, contextTerms: ["了解", "打样"] };
  assert.equal(contract.matchesChampionCase(f, "色差", "了解，打样"), true);
  assert.equal(contract.matchesChampionCase(f, "报价", "了解，打样，色差"), false);
  assert.equal(contract.matchesChampionCase(f, "色差", "了解"), false);
});
test("actual fast provider receives customer background and shared champion rules without generating from another customer", async () => {
  for (const background of ["档案背景：了解阶段，先确认颜色", "档案背景：已采购，售后核查", ""]) {
    const prepared = fast.prepareFastSalesContract({ facts: [], communication: "需要先确认什么？", customerBackground: background, intent: "general", nextAction: "核实需求", replies: { short: "请先说明需求。", standard: "可以先说明当前用途，再核实适用资料。", detailed: "现有资料不足，具体信息需要负责人核实。可以先说明当前用途吗？" } });
    let seen;
    const result = await fast.runFastSalesRuntime({ prepared, businessPackId: "sales-test", customerId: "", provider: { providerName: "local-double", modelId: "no-network", capabilities: () => ({ structuredOutput: true }), invokeStructured: async request => { seen = request; return { status: "success", usage: {}, output: { customer_reply: prepared.replyDrafts, customer_judgment: request.input.approved_customer_judgment, next_action: { action: "核实需求" }, citations: [], recommended_assets: [] } }; } } });
    assert.equal(result.status, "success"); assert.equal(seen.input.customer_background, background);
    for (const rule of contract.CHAMPION_REPLY_RULES) assert.ok(seen.systemContract.includes(rule));
  }
});
