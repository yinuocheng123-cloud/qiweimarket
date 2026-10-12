const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");

function loadTypeScript(relative) {
  const output = ts.transpileModule(read(relative), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", output)(require, module, module.exports);
  return module.exports;
}

const recommendation = loadTypeScript("lib/arsenal-recommendation.ts");
const template = loadTypeScript("lib/business-pack/whole-wood-v1.ts").WHOLE_WOOD_BUSINESS_PACK_V1;
const customerService = read("lib/customer-operations.ts");
const arsenalApi = read("app/api/sales/arsenal/route.ts");
const customerLibrary = read("components/customer-operations/customer-weapon-library.tsx");
const salesWorkspace = read("components/wecom-sales-workspace.tsx");
const schema = read("prisma/schema.prisma");

const stageLabels = new Map(template.stages.map(stage => [stage.value, stage.label]));
const weapons = template.weapons.map((weapon, index) => ({
  id: `weapon-${index}`,
  title: weapon.name,
  category: weapon.category,
  description: weapon.material,
  script: weapon.talkTrack,
  relatedStageId: weapon.stage,
  applicableStage: stageLabels.get(weapon.stage),
  applicableStageCode: weapon.stage,
  audience: weapon.audience,
  useScenario: weapon.useScenario,
  nextAction: weapon.nextAction,
  knowledgeReference: weapon.knowledgeReference
}));

assert.ok(weapons.length >= 20 && weapons.length <= 30, "initial weapon set must stay within 20-30");
for (const weapon of weapons) {
  for (const field of ["title", "applicableStage", "description", "script", "knowledgeReference", "nextAction"]) {
    assert.ok(weapon[field], `${weapon.title} missing ${field}`);
  }
}

const coverage = new Map(recommendation.SALES_SCENES.map(scene => [scene.id, 0]));
for (const weapon of weapons) {
  for (const scene of recommendation.inferArsenalSalesScenes(weapon)) {
    coverage.set(scene.id, coverage.get(scene.id) + 1);
  }
}
for (const scene of recommendation.SALES_SCENES) {
  assert.ok(coverage.get(scene.id) >= 2, `${scene.label} must have at least two weapons`);
}

const baseCustomer = {
  stageCode: "whole_wood_connect",
  stageLabel: "认识客户",
  currentStageId: "whole_wood_connect",
  coreNeed: "了解整木合作能力",
  obstacle: "主要障碍待确认",
  stakeholderRead: "关键人物待确认",
  lastCommunication: "首次建立联系",
  risk: "风险待确认",
  opportunity: "机会待确认",
  nextAction: "安排需求沟通"
};
const cases = [
  ["first_contact", {}],
  ["interested", { stageCode: "whole_wood_discovery", stageLabel: "了解需求", currentStageId: "whole_wood_discovery", coreNeed: "客户有兴趣了解设计落地案例", lastCommunication: "客户主动询问方案" }],
  ["comparison", { stageCode: "whole_wood_value", stageLabel: "认可价值", currentStageId: "whole_wood_value", obstacle: "客户正在比价，认为报价贵", risk: "只比较单价" }],
  ["hesitation", { stageCode: "whole_wood_solution", stageLabel: "沟通方案", currentStageId: "whole_wood_solution", stakeholderRead: "决策人尚未拍板，客户仍在考虑", obstacle: "方案选择犹豫" }],
  ["objection", { stageCode: "whole_wood_trial", stageLabel: "开始合作", currentStageId: "whole_wood_trial", obstacle: "客户质疑品质稳定性", risk: "担心色差和开裂" }],
  ["closing", { stageCode: "whole_wood_solution", stageLabel: "沟通方案", currentStageId: "whole_wood_solution", opportunity: "客户准备签约下单", nextAction: "确认方案并启动试单" }],
  ["revival", { stageCode: "whole_wood_growth", stageLabel: "长期经营", currentStageId: "whole_wood_growth", lastCommunication: "客户久未联系，需要重新唤醒", nextAction: "安排回访" }],
  ["repurchase", { stageCode: "whole_wood_cooperation", stageLabel: "持续合作", currentStageId: "whole_wood_cooperation", opportunity: "老客户出现复购和新项目机会", nextAction: "安排年度合作规划" }]
];

for (const [expectedScene, fields] of cases) {
  const result = recommendation.recommendArsenalForCustomer({ ...baseCustomer, ...fields }, weapons);
  assert.equal(result.scene.id, expectedScene, `${expectedScene} scene mismatch`);
  assert.ok(result.weapons.length >= 3 && result.weapons.length <= 5, `${expectedScene} recommendation count`);
  assert.equal(new Set(result.weapons.map(weapon => weapon.id)).size, result.weapons.length, `${expectedScene} duplicate recommendation`);
  assert.ok(result.weapons.every(weapon => weapon.recommendationReason && weapon.salesScenes.length), `${expectedScene} reason or scene missing`);
}

const sparse = recommendation.recommendArsenalForCustomer({
  ...baseCustomer,
  coreNeed: "待确认",
  obstacle: "主要障碍待确认",
  stakeholderRead: "关键人物待确认",
  lastCommunication: "",
  risk: "风险待确认",
  opportunity: "机会待确认",
  nextAction: ""
}, weapons);
assert.equal(sparse.informationSufficient, false);
assert.ok(sparse.weapons.length >= 3 && sparse.weapons.length <= 5);
assert.ok(sparse.weapons.every(weapon => weapon.recommendationReason === "客户信息不足，暂按当前阶段推荐。"));
assert.equal(recommendation.recommendArsenalForCustomer(baseCustomer, []).weapons.length, 0, "empty arsenal must remain an explicit empty state");

assert.match(customerService, /enterpriseId,[\s\S]*businessPackId: customer\.businessPackId[\s\S]*availableArsenalWhere/);
assert.match(customerService, /recommendArsenalForCustomer/);
assert.match(arsenalApi, /requireApplicationIdentity/);
assert.match(arsenalApi, /enterpriseId: actor\.enterpriseId/);
assert.equal((schema.match(/model ArsenalItem \{/g) || []).length, 1);
assert.doesNotMatch(schema, /model (?:SalesScene|WeaponRecommendation|RecommendationEvent)/);
assert.match(customerLibrary, /当前主要问题/);
assert.match(customerLibrary, /推荐仅用于辅助判断，不会自动发送/);
assert.match(salesWorkspace, /全部场景/);
assert.match(salesWorkspace, /当前筛选没有匹配资料/);
assert.match(salesWorkspace, /当前暂无可用销售资料/);
assert.doesNotMatch(read("lib/arsenal-recommendation.ts"), /openai|anthropic|dify|fetch\s*\(/i);

console.log(JSON.stringify({
  status: "WEAPON_SCENARIO_RECOMMENDATION_PASS",
  scenes: Object.fromEntries(coverage),
  weapons: weapons.length,
  recommendationCount: "3_TO_5",
  sparseCustomer: "PASS_STAGE_FALLBACK",
  emptyState: "PASS",
  tenantScope: "PASS_SERVER_DERIVED",
  aiCalls: 0,
  migrationRequired: false
}));
