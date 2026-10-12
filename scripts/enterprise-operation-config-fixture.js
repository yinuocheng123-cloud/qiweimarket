const assert = require("node:assert/strict");
const { Prisma, PrismaClient } = require("@prisma/client");

function assertTarget() {
  assert.notEqual(process.env.NODE_ENV, "production", "fixture is forbidden in production");
  assert.equal(process.env.AUTH_MODE, "test", "fixture requires test authentication");
  const parsed = new URL(process.env.DATABASE_URL || "");
  assert.ok(["127.0.0.1", "localhost"].includes(parsed.hostname), "fixture requires local PostgreSQL");
  assert.match(parsed.pathname, /^\/mc_operation_config_v11_/, "fixture requires its dedicated acceptance database");
}

const prisma = new PrismaClient();

async function prepare() {
  const enterpriseId = "enterprise-local";
  const sourceAssets = await prisma.arsenalItem.count({ where: { enterpriseId, sourceAssetId: { not: null } } });
  assert.equal(sourceAssets, 0, "refusing to remove source-supplied assets");
  await prisma.$transaction(async tx => {
    await tx.customerCategory.deleteMany({ where: { enterpriseId } });
    await tx.customerTag.deleteMany({ where: { enterpriseId } });
    await tx.salesRule.deleteMany({ where: { enterpriseId } });
    await tx.arsenalItem.deleteMany({ where: { enterpriseId } });
    await tx.stageOption.deleteMany({ where: { enterpriseId } });
    await tx.businessPack.update({ where: { id: "bp-local-default" }, data: { configJson: Prisma.DbNull } });
    await tx.enterprise.upsert({ where: { id: "operation-config-tenant-b" }, update: { name: "隔离验收企业B" }, create: { id: "operation-config-tenant-b", name: "隔离验收企业B" } });
    await tx.businessPack.upsert({
      where: { id: "operation-config-pack-b" },
      update: { name: "隔离验收业务包B", enabled: true },
      create: { id: "operation-config-pack-b", enterpriseId: "operation-config-tenant-b", name: "隔离验收业务包B" }
    });
    await tx.arsenalItem.upsert({
      where: { id: "operation-config-weapon-b" },
      update: { title: "B企业专属武器", status: "published" },
      create: { id: "operation-config-weapon-b", enterpriseId: "operation-config-tenant-b", businessPackId: "operation-config-pack-b", title: "B企业专属武器", category: "case_weapon", description: "不得被A企业读取", script: "您好，这是B企业专属内容。" }
    });
  });
  const [categories, tags, stages, rules, weapons] = await Promise.all([
    prisma.customerCategory.count({ where: { enterpriseId } }),
    prisma.customerTag.count({ where: { enterpriseId } }),
    prisma.stageOption.count({ where: { enterpriseId } }),
    prisma.salesRule.count({ where: { enterpriseId } }),
    prisma.arsenalItem.count({ where: { enterpriseId } })
  ]);
  assert.deepEqual([categories, tags, stages, rules, weapons], [0, 0, 0, 0, 0]);
  console.log(JSON.stringify({ fixture: "PREPARED", enterpriseId, counts: { categories, tags, stages, rules, weapons } }));
}

async function verify() {
  const enterpriseId = "enterprise-local";
  const [categories, tags, stages, rules, weapons, precisionWeapon, otherTenantWeapons] = await Promise.all([
    prisma.customerCategory.findMany({ where: { enterpriseId }, orderBy: { name: "asc" } }),
    prisma.customerTag.findMany({ where: { enterpriseId }, orderBy: { name: "asc" } }),
    prisma.stageOption.findMany({ where: { enterpriseId }, orderBy: { sortOrder: "asc" } }),
    prisma.salesRule.findMany({ where: { enterpriseId }, orderBy: { priority: "asc" } }),
    prisma.arsenalItem.findMany({ where: { enterpriseId }, orderBy: { title: "asc" } }),
    prisma.arsenalItem.findFirst({ where: { enterpriseId, title: "《为什么原木需要精配》" } }),
    prisma.arsenalItem.count({ where: { enterpriseId: "operation-config-tenant-b", title: "B企业专属武器" } })
  ]);
  assert.equal(categories.length, 6);
  assert.equal(tags.length, 8);
  assert.deepEqual(stages.map(item => item.label), ["认识客户", "了解需求", "认可价值", "沟通方案", "开始合作", "持续合作", "长期经营"]);
  assert.deepEqual(stages.map(item => item.value), ["whole_wood_connect", "whole_wood_discovery", "whole_wood_value", "whole_wood_solution", "whole_wood_trial", "whole_wood_cooperation", "whole_wood_growth"]);
  assert.equal(stages.every(item => item.description && item.goal && item.recommendedActions && item.aiRules), true);
  assert.equal(rules.length, 12);
  assert.equal(weapons.length, 20);
  assert.ok(precisionWeapon);
  assert.equal(precisionWeapon.script.length > 0, true);
  const operationConfig = JSON.parse(precisionWeapon.contentJson).operationConfig;
  assert.equal(operationConfig.templateId, "whole_wood_v1");
  assert.equal(operationConfig.templateVersion, "1.0");
  assert.equal(operationConfig.audience, "原木需求与品质导向客户");
  assert.equal(operationConfig.useScenario.length > 0, true);
  assert.equal(operationConfig.nextAction, "邀请客户看样品");
  assert.equal(operationConfig.knowledgeReference.length > 0, true);
  assert.equal(otherTenantWeapons > 0, true, "independent tenant fixtures must remain present");
  console.log(JSON.stringify({
    fixture: "VERIFIED",
    template: operationConfig.templateId,
    counts: { categories: categories.length, tags: tags.length, stages: stages.length, rules: rules.length, weapons: weapons.length },
    editableChangesPersisted: true,
    structuredWeaponFields: "PASS",
    otherTenantDataPresent: true
  }));
}

async function main() {
  assertTarget();
  if (process.argv[2] === "prepare") return prepare();
  if (process.argv[2] === "verify") return verify();
  throw new Error("usage: node scripts/enterprise-operation-config-fixture.js prepare|verify");
}

main().finally(() => prisma.$disconnect()).catch(error => { console.error(error); process.exit(1); });
