const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

assert.notEqual(process.env.NODE_ENV, "production", "Weapon scenario database acceptance is forbidden in production");
if (!process.env.DATABASE_URL?.includes("127.0.0.1")) throw new Error("Weapon scenario database acceptance requires an explicit loopback database");

const root = path.resolve(__dirname, "..");
const prisma = new PrismaClient();
const suffix = crypto.randomBytes(6).toString("hex");
const ids = Object.fromEntries(["enterpriseA", "enterpriseB", "packA", "packB", "userA", "stageA", "stageB", "customerA", "weaponA", "weaponB"].map(key => [key, `weapon-scenario-${key}-${suffix}`]));

async function cleanup() {
  await prisma.battleRecord.deleteMany({ where: { customerId: ids.customerA } });
  await prisma.arsenalItem.deleteMany({ where: { id: { in: [ids.weaponA, ids.weaponB] } } });
  await prisma.customer.deleteMany({ where: { id: ids.customerA } });
  await prisma.user.deleteMany({ where: { id: ids.userA } });
  await prisma.stageOption.deleteMany({ where: { id: { in: [ids.stageA, ids.stageB] } } });
  await prisma.businessPack.deleteMany({ where: { id: { in: [ids.packA, ids.packB] } } });
  await prisma.enterprise.deleteMany({ where: { id: { in: [ids.enterpriseA, ids.enterpriseB] } } });
}

async function main() {
  await cleanup();
  const operations = loadTypescriptModule(path.join(root, "lib/customer-operations.ts"), { "@/lib/prisma": { prisma } });
  const followups = loadTypescriptModule(path.join(root, "lib/sales/followup-store.ts"), { "@/lib/prisma": { prisma } });
  const actor = { enterpriseId: ids.enterpriseA, userId: ids.userA, userName: "武器场景验收销售" };
  try {
    await prisma.enterprise.createMany({ data: [{ id: ids.enterpriseA, name: "武器场景企业 A" }, { id: ids.enterpriseB, name: "武器场景企业 B" }] });
    await prisma.businessPack.createMany({ data: [
      { id: ids.packA, enterpriseId: ids.enterpriseA, name: "整木 BusinessPack A", enabled: true },
      { id: ids.packB, enterpriseId: ids.enterpriseB, name: "隔离 BusinessPack B", enabled: true }
    ] });
    await prisma.user.create({ data: { id: ids.userA, enterpriseId: ids.enterpriseA, name: actor.userName, email: `${ids.userA}@example.invalid`, role: "sales" } });
    await prisma.stageOption.createMany({ data: [
      { id: ids.stageA, enterpriseId: ids.enterpriseA, value: `value_${suffix}`, label: "认可价值", sortOrder: 30 },
      { id: ids.stageB, enterpriseId: ids.enterpriseB, value: `foreign_${suffix}`, label: "隔离阶段", sortOrder: 10 }
    ] });
    await prisma.customer.create({ data: {
      id: ids.customerA, enterpriseId: ids.enterpriseA, businessPackId: ids.packA, currentStageId: ids.stageA,
      name: "武器场景客户", contact: "采购负责人", stage: `value_${suffix}`, coreNeed: "验证原木精配价值", obstacle: "认为供应商差异不大", stakeholderRead: "", lastCommunication: "", risk: "", opportunity: "", nextAction: "发送价值说明"
    } });
    const contentJson = JSON.stringify({ url: "https://example.invalid/weapon", operationConfig: { audience: "品质导向客户", useScenario: "客户认为供应商差异不大", nextAction: "邀请客户看样品", knowledgeReference: "企业知识库：原木精配工艺" } });
    await prisma.arsenalItem.createMany({ data: [
      { id: ids.weaponA, enterpriseId: ids.enterpriseA, businessPackId: ids.packA, relatedStageId: ids.stageA, title: "为什么原木需要精配", category: "product_weapon", description: "原木精配价值说明", script: "先解释精配如何影响最终效果。", contentJson },
      { id: ids.weaponB, enterpriseId: ids.enterpriseB, businessPackId: ids.packB, relatedStageId: ids.stageB, title: "隔离企业资料", category: "case_weapon", description: "不可见", script: "不可见" }
    ] });

    const profile = await operations.readCustomerProfile(ids.enterpriseA, ids.customerA);
    assert.deepEqual(profile.options.weapons.map(item => item.id), [ids.weaponA]);
    assert.equal(profile.options.weapons.find(item => item.id === ids.weaponA).selectable, true);

    const result = await operations.createManualFollowup(actor, ids.customerA, {
      content: "客户认可精配价值并同意看样。", actionTaken: "引用精配价值说明", nextAction: "邀请客户看样品", followUpAt: "", currentStageId: ids.stageA, arsenalIds: [ids.weaponA]
    });
    assert.deepEqual(result.record.arsenalIds, [ids.weaponA]);
    const record = await prisma.battleRecord.findUniqueOrThrow({ where: { id: result.record.id } });
    assert.deepEqual(JSON.parse(record.arsenalIdsJson), [ids.weaponA]);
    assert.match(record.actionTaken, /已人工引用武器/);
    const history = await followups.followupHistory(actor, ids.customerA);
    assert.deepEqual(history.previousRecords[0].usedWeapons, [{ id: ids.weaponA, title: "为什么原木需要精配" }]);

    await assert.rejects(operations.createManualFollowup(actor, ids.customerA, {
      content: "跨租户资料不得保存。", actionTaken: "拒绝", nextAction: "保持隔离", followUpAt: "", currentStageId: ids.stageA, arsenalIds: [ids.weaponB]
    }), /销售武器不存在、不可用或不属于当前企业/);
    assert.equal(await prisma.battleRecord.count({ where: { customerId: ids.customerA } }), 1);

    console.log(JSON.stringify({ status: "WEAPON_SCENARIO_DATABASE_PASS", customerStageWeapons: "PASS", battleRecordAssociation: "PASS", tenantIsolation: "PASS", sourceAssetBoundary: "COVERED_BY_EXISTING_TRIGGER_AND_CONTRACT", aiCalls: 0 }));
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
