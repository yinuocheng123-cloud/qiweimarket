const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const ts = require("typescript");
const { PrismaClient } = require("@prisma/client");
const salesPayload = require("../lib/sales/sales-business-assets");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const storePath = path.join(root, "lib", "battle-store.ts");
const storeSource = fs.readFileSync(storePath, "utf8");
const consoleSource = fs.readFileSync(path.join(root, "components", "battle-console.tsx"), "utf8");
const focusedRoutes = ["advisor", "customer-sandbox", "arsenal", "action-log"];
const prisma = new PrismaClient();
const salesAInput = "你们这个价格还是有点高，我们自己备料好像更划算。另外这个项目比较急，交期能不能快一点？";
const salesBInput = "我现在主要担心品质稳定性。前面用别家的材料出现过色差和交付不稳定的问题。";
const forbiddenSalesTerms = ["CNAS", "CMA", "检测", "认证", "实验室", "资质", "能力范围", "评审", "校准", "拿证"];
const internalMarkers = ["客户意图判断", "当前客户状态 / 关键顾虑", "回复策略说明", "推荐资料", "成交判断", "策略上应该"];

function loadStore() {
  return loadTypescriptModule(storePath, {
    "@/lib/prisma": { prisma },
    "@/lib/ai/dify-adapter": { runDifyAdvisorEntrypoint: async input => ({ analysis: input.localAnalysis }) }
  });
}

function assertNoUnexpectedTerms(value, terms, label) {
  const rendered = JSON.stringify(value);
  for (const term of terms) assert.equal(rendered.includes(term), false, `${label} leaked domain term: ${term}`);
}

function assertCustomerFacingReplies(analysis, label) {
  for (const [mode, reply] of Object.entries(analysis.replies)) {
    assert.ok(reply.trim(), `${label} ${mode} reply must not be empty`);
    for (const marker of internalMarkers) assert.equal(reply.includes(marker), false, `${label} ${mode} mixed internal content: ${marker}`);
  }
}

async function main() {
  const store = loadStore();
  const intentCoverage = new Map([
    ["price_objection", "这个价格太高了"],
    ["comparison", "我还要和别家对比一下"],
    ["self_supply_comparison", "材料我们想自己备料"],
    ["quality_concern", "我担心品质稳定性"],
    ["color_consistency", "不同批次会不会有色差"],
    ["stability_concern", "之前交付不稳定"],
    ["delivery_question", "交期大概多久"],
    ["urgency", "这是急单，能不能快一点"],
    ["replenishment", "后面需要补单怎么办"],
    ["case_request", "有同类客户案例吗"],
    ["trust_concern", "之前出过问题，现在不太放心"],
    ["existing_supplier", "我们已有供应商"],
    ["deferral", "这个项目暂时不考虑"],
    ["browsing", "我想先了解一下"],
    ["quote_request", "请先报个价"],
    ["sample_request", "可以先寄样品吗"],
    ["material_request", "先发产品资料给我"],
    ["meeting_invitation", "我们约个时间见面"],
    ["decision_maker", "最后谁是决策人"],
    ["budget_concern", "我们的预算有限"],
    ["milestone", "月底是关键时间节点"]
  ]);
  for (const [intent, text] of intentCoverage) assert.ok(store.analyzeSalesSignals(text).intents.includes(intent), `intent coverage missed ${intent}: ${text}`);
  const [salesPack, salesCustomers, salesAssets, cnasCustomer] = await Promise.all([
    prisma.businessPack.findUnique({ where: { id: salesPayload.businessPackId } }),
    prisma.customer.findMany({ where: { businessPackId: salesPayload.businessPackId }, orderBy: { id: "asc" } }),
    prisma.arsenalItem.findMany({ where: { businessPackId: salesPayload.businessPackId }, orderBy: { id: "asc" } }),
    prisma.customer.findUnique({ where: { id: "lead-001" } })
  ]);
  assert.ok(salesPack?.enabled, "Sales BusinessPack must be enabled in local test data");
  assert.deepEqual(salesCustomers.map(item => item.id).filter(id => id.startsWith("sales-lead-")), ["sales-lead-001", "sales-lead-002"]);
  assert.equal(cnasCustomer?.businessPackId, "bp-cnas-sample", "lead-001 must remain in CNAS BusinessPack");
  assertNoUnexpectedTerms({ salesPayload, salesPack, salesCustomers, salesAssets }, forbiddenSalesTerms, "Sales fixture");

  const scenarioA = await store.analyzeCustomer({ businessPackId: salesPayload.businessPackId, customerId: "sales-lead-001", communication: salesAInput });
  for (const intent of ["price_objection", "self_supply_comparison", "urgency", "delivery_question"]) assert.ok(scenarioA.detectedIntents.includes(intent), `scenario A missed ${intent}`);
  assert.equal(scenarioA.primaryIntent, "urgency");
  assert.equal(scenarioA.grounding.businessPackId, salesPayload.businessPackId);
  assert.equal(scenarioA.grounding.customerId, "sales-lead-001");
  assert.equal(scenarioA.grounding.domain, "sales");
  assertNoUnexpectedTerms(scenarioA, forbiddenSalesTerms, "scenario A");
  assertCustomerFacingReplies(scenarioA, "scenario A");

  const scenarioB = await store.analyzeCustomer({ businessPackId: salesPayload.businessPackId, customerId: "sales-lead-002", communication: salesBInput });
  for (const intent of ["quality_concern", "color_consistency", "stability_concern", "trust_concern"]) assert.ok(scenarioB.detectedIntents.includes(intent), `scenario B missed ${intent}`);
  assert.equal(scenarioB.primaryIntent, "quality_concern");
  assert.equal(scenarioB.grounding.businessPackId, salesPayload.businessPackId);
  assert.equal(scenarioB.grounding.customerId, "sales-lead-002");
  assertNoUnexpectedTerms(scenarioB, forbiddenSalesTerms, "scenario B");
  assertCustomerFacingReplies(scenarioB, "scenario B");

  const allowedSalesAssetIds = new Set(salesAssets.map(item => item.id));
  for (const id of [...scenarioA.recommendedArsenalIds, ...scenarioB.recommendedArsenalIds]) assert.ok(allowedSalesAssetIds.has(id), `cross-pack Arsenal recommendation: ${id}`);
  await assert.rejects(() => store.analyzeCustomer({ businessPackId: "bp-cnas-sample", customerId: "sales-lead-001", communication: salesAInput }), /不属于当前 BusinessPack/);
  await assert.rejects(() => store.analyzeCustomer({ businessPackId: salesPayload.businessPackId, customerId: "lead-001", communication: salesAInput }), /不属于当前 BusinessPack/);

  const cnas = await store.analyzeCustomer({ businessPackId: "bp-cnas-sample", customerId: "lead-001", communication: "我们想了解 CNAS 与 CMA 的区别，以及启动前需要准备什么。" });
  assert.equal(cnas.grounding.domain, "cnas");
  assert.ok(JSON.stringify(cnas).includes("CNAS"), "CNAS BusinessPack lost its domain capability");
  assert.ok(cnas.recommendedArsenalIds.every(id => !allowedSalesAssetIds.has(id)), "CNAS analysis recommended a Sales asset");

  for (const route of focusedRoutes) {
    const source = fs.readFileSync(path.join(root, "app", "wecom-sidebar", route, "page.tsx"), "utf8");
    assert.match(source, /resolveBattleContext\(\{\s*enterpriseId:\s*identity\.enterpriseId,[\s\S]*businessPackId:[\s\S]*customerId:/, `${route} must resolve the enterprise- and customer-bound BusinessPack from one canonical context`);
    assert.ok(source.includes("initialState={context.state}") && /initialCustomerId=\{[^}]*context\.resolvedCustomerId\}/.test(source), `${route} must render the resolved BusinessPack and customer together`);
    assert.ok(source.includes("redirect("), `${route} must canonicalize a mismatched BusinessPack/customer URL`);
  }
  assert.ok(consoleSource.includes("复制后由销售在客户会话中确认发送") && consoleSource.includes("系统不会自动发送消息"), "Advisor must expose the copy/manual-send boundary");
  assert.ok(consoleSource.includes("完整说明，不含内部分析"), "detailed mode boundary must be explicit");

  const crossBusinessPackLeakage = await prisma.customer.count({ where: { id: { in: salesPayload.customers.map(item => item.id) }, businessPackId: { not: salesPayload.businessPackId } } })
    + await prisma.arsenalItem.count({ where: { id: { in: salesPayload.documents.map(item => item.id) }, businessPackId: { not: salesPayload.businessPackId } } });
  assert.equal(crossBusinessPackLeakage, 0);

  console.log(JSON.stringify({
    status: "PASS",
    lead001ActualBusinessPack: cnasCustomer.businessPackId,
    salesBusinessPack: salesPack.id,
    salesCustomers: salesCustomers.map(item => ({ id: item.id, name: item.name })),
    scenarioA: { primaryIntent: scenarioA.primaryIntent, secondaryIntents: scenarioA.secondaryIntents, grounding: scenarioA.grounding, recommendedArsenalIds: scenarioA.recommendedArsenalIds },
    scenarioB: { primaryIntent: scenarioB.primaryIntent, secondaryIntents: scenarioB.secondaryIntents, grounding: scenarioB.grounding, recommendedArsenalIds: scenarioB.recommendedArsenalIds },
    CNASLeakageInSalesA: 0,
    CNASLeakageInSalesB: 0,
    CNASRegression: "PASS",
    internalVsCustomerBoundary: "PASS",
    arsenalBusinessPackGrounding: "PASS",
    crossBusinessPackLeakage,
    intentCoverage: [...intentCoverage.keys()],
    externalMessageSent: false,
    manualConfirmationPreserved: true
  }, null, 2));
}

main().finally(() => prisma.$disconnect()).catch(error => { console.error(error); process.exit(1); });
