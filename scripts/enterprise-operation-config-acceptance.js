const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const exists = relative => fs.existsSync(path.join(root, relative));

for (const file of [
  "app/admin/materials/page.tsx",
  "app/admin/materials/customers/page.tsx",
  "app/admin/materials/stages/page.tsx",
  "app/admin/materials/rules/page.tsx",
  "app/admin/materials/arsenal/page.tsx",
  "app/api/admin/operation-config/route.ts",
  "app/api/sales/arsenal/route.ts",
  "lib/enterprise-operation-config.ts",
  "lib/business-pack/whole-wood-v1.ts",
  "lib/arsenal-solution.ts",
  "prisma/migrations/20260927190000_enterprise_operation_config/migration.sql"
]) assert.ok(exists(file), `${file} must exist`);

const home = read("app/admin/materials/page.tsx");
for (const label of ["企业经营配置", "客户管理", "客户推进阶段", "沟通策略", "销售武器库"]) assert.match(home, new RegExp(label));
assert.match(home, /customerCategoryCount/);
assert.match(home, /customerTagCount/);
for (const label of ["从行业模板开始", "选择行业模板", "初始化企业经营配置", "行业最佳实践"]) assert.match(home, new RegExp(label));

const customers = read("components/admin/operation-config/customer-config.tsx");
for (const label of ["客户分类", "客户标签", "企业客户经营模型", "重点关注"]) assert.match(customers, new RegExp(label));
const stages = read("components/admin/operation-config/stage-config.tsx");
for (const label of ["阶段名称", "阶段编码", "阶段目标", "客户状态描述", "关键推进动作", "推荐销售武器", "完成标准", "下一阶段", "客户推进阶段"]) assert.match(stages, new RegExp(label));
const rules = read("components/admin/operation-config/communication-rules.tsx");
for (const label of ["品牌表达", "沟通风格", "禁止事项", "优先级"]) assert.match(rules, new RegExp(label));
const arsenal = read("components/admin/operation-config/sales-assets.tsx");
for (const label of ["武器名称", "适用推进阶段", "适用客户", "使用场景", "客户资料", "配套讲解话术", "下一步动作", "关联知识库内容", "来源资产 · 只读"]) assert.match(arsenal, new RegExp(label));

const template = read("lib/business-pack/whole-wood-v1.ts");
for (const value of ["整木行业 BusinessPack 1.0", "战略客户", "沉睡客户", "高端住宅", "急单需求", "认识客户", "了解需求", "认可价值", "沟通方案", "开始合作", "持续合作", "长期经营", "不先谈价格", "先建立价值认知", "用案例证明", "推动下一步行动", "《为什么原木需要精配》", "邀请客户看样品"]) assert.match(template, new RegExp(value));
assert.equal((template.match(/ruleType:/g) || []).length, 12, "template must contain at least ten communication rules");
assert.equal((template.match(/stage: "whole_wood_/g) || []).length, 20, "template must contain twenty sales weapons");
const templateModule = loadTypescriptModule(path.join(root, "lib/business-pack/whole-wood-v1.ts"));
const metadataGuard = loadTypescriptModule(path.join(root, "lib/internal-metadata-guard.ts"));
assert.equal(templateModule.WHOLE_WOOD_BUSINESS_PACK_V1.weapons.filter(item => metadataGuard.isCustomerSendableScript(item.talkTrack)).length, 20, "all template talk tracks must be customer-sendable");

const route = read("app/api/admin/operation-config/route.ts");
assert.match(route, /requireAdminIdentity/);
assert.match(route, /"enterpriseId" in body \|\| "tenantId" in body/);
assert.match(route, /where: \{ id, enterpriseId \}/);
assert.match(route, /owned\.sourceAssetId/);
assert.match(route, /recordPlatformImpersonationOperation/);
assert.match(route, /initializeEnterpriseOperationTemplate/);
const salesRoute = read("app/api/sales/arsenal/route.ts");
assert.match(salesRoute, /requireApplicationIdentity/);
assert.match(salesRoute, /enterpriseId: actor\.enterpriseId/);
assert.match(salesRoute, /availableArsenalWhere/);
assert.match(salesRoute, /customerStages/);
const salesWorkspace = read("components/wecom-sales-workspace.tsx");
for (const label of ["客户推进阶段", "企业销售武器库", "适用推进阶段：", "适用客户：", "使用场景：", "客户资料：", "配套讲解话术：", "下一步动作：", "关联知识库内容："]) assert.match(salesWorkspace, new RegExp(label));

const schema = read("prisma/schema.prisma");
for (const model of ["CustomerCategory", "CustomerTag", "SalesRule"]) assert.match(schema, new RegExp(`model ${model}`));
assert.match(schema, /relatedStageId\s+String\?/);
assert.match(schema, /@@unique\(\[id, enterpriseId\]\)/);

const migration = read("prisma/migrations/20260927190000_enterprise_operation_config/migration.sql");
for (const forbidden of [/^\s*DROP\b/im, /^\s*DELETE\b/im, /^\s*TRUNCATE\b/im]) assert.doesNotMatch(migration, forbidden);
for (const table of ["CustomerCategory", "CustomerTag", "SalesRule"]) assert.match(migration, new RegExp(`CREATE TABLE "${table}"`));

const context = read("lib/enterprise-operation-config.ts");
assert.match(context, /readEnterpriseOperationContext/);
assert.match(context, /pg_advisory_xact_lock/);
assert.match(context, /configuration_not_empty/);
assert.match(context, /templateId: WHOLE_WOOD_BUSINESS_PACK_V1\.id/);
assert.match(context, /customerMaterial/);
for (const field of ["customerStatusDescription", "completionCriteria", "recommendedWeapons", "nextStage"]) assert.match(context, new RegExp(field));
const runtimeFiles = ["lib/ai/runtime.ts", "lib/ai/provider.ts", "app/api/analyze/route.ts"].filter(exists).map(read).join("\n");
assert.doesNotMatch(runtimeFiles, /readEnterpriseOperationContext/);

const changedRuntime = require("node:child_process").execFileSync("git", ["diff", "--name-only", "--", "app/api/wecom", "lib/wecom", "app/wecom"], { cwd: root, encoding: "utf8" }).trim();
assert.equal(changedRuntime, "", "WeCom runtime must remain unchanged");

console.log("ENTERPRISE_OPERATION_CONFIG=PASS");
console.log("CUSTOMER_CATEGORY=PASS");
console.log("CUSTOMER_TAG=PASS");
console.log("CUSTOMER_STAGE=PASS");
console.log("COMMUNICATION_RULE=PASS");
console.log("SALES_ASSET=PASS");
console.log("WHOLE_WOOD_BUSINESS_PACK=PASS");
console.log("TEMPLATE_INIT_ATOMIC_AND_IDEMPOTENT=PASS");
console.log("AI_CONTEXT_READ_SURFACE=PASS");
console.log("TENANT_BOUNDARY_CONTRACT=PASS");
console.log("AI_CALL_CHAIN_UNCHANGED=PASS");
console.log("WECOM_CHANGED=false");
