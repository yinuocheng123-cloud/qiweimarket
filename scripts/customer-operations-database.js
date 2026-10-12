const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

assert.notEqual(process.env.NODE_ENV, "production", "Customer operations database acceptance is forbidden in production");
if (!process.env.DATABASE_URL?.includes("127.0.0.1")) throw new Error("Customer operations database acceptance requires an explicit loopback database");

const root = path.resolve(__dirname, "..");
const prisma = new PrismaClient();
const suffix = crypto.randomBytes(6).toString("hex");
const ids = {
  enterpriseA: `customer-loop-a-${suffix}`,
  enterpriseB: `customer-loop-b-${suffix}`,
  packA: `customer-loop-pack-a-${suffix}`,
  packB: `customer-loop-pack-b-${suffix}`,
  userA: `customer-loop-user-a-${suffix}`,
  userB: `customer-loop-user-b-${suffix}`,
  stageA1: `customer-loop-stage-a1-${suffix}`,
  stageA2: `customer-loop-stage-a2-${suffix}`,
  stageB: `customer-loop-stage-b-${suffix}`,
  tagA: `customer-loop-tag-a-${suffix}`,
  tagB: `customer-loop-tag-b-${suffix}`,
  legacyCustomer: `customer-loop-legacy-${suffix}`
};
let createdCustomerId = "";

async function cleanup() {
  const customerIds = [ids.legacyCustomer, createdCustomerId].filter(Boolean);
  await prisma.salesFollowupDraft.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.battleRecord.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.customerTagAssignment.deleteMany({ where: { enterpriseId: { in: [ids.enterpriseA, ids.enterpriseB] } } });
  await prisma.customer.deleteMany({ where: { enterpriseId: { in: [ids.enterpriseA, ids.enterpriseB] } } });
  await prisma.user.deleteMany({ where: { id: { in: [ids.userA, ids.userB] } } });
  await prisma.customerTag.deleteMany({ where: { id: { in: [ids.tagA, ids.tagB] } } });
  await prisma.stageOption.deleteMany({ where: { id: { in: [ids.stageA1, ids.stageA2, ids.stageB] } } });
  await prisma.businessPack.deleteMany({ where: { id: { in: [ids.packA, ids.packB] } } });
  await prisma.enterprise.deleteMany({ where: { id: { in: [ids.enterpriseA, ids.enterpriseB] } } });
}

function profile(overrides = {}) {
  return {
    name: "客户经营闭环验收客户",
    contact: "采购负责人",
    coreNeed: "确认首批样品标准",
    obstacle: "对供应稳定性仍有疑问",
    stakeholderRead: "负责人需要技术意见",
    lastCommunication: "已确认样品范围",
    risk: "交付标准尚未书面确认",
    opportunity: "小单验证后可能扩大合作",
    nextAction: "发送样品标准确认单",
    nextFollowUpAt: "2026-10-03T09:30:00.000Z",
    currentStageId: ids.stageA2,
    tagIds: [ids.tagA],
    ...overrides
  };
}

async function main() {
  await cleanup();
  const operations = loadTypescriptModule(path.join(root, "lib/customer-operations.ts"), {
    "@/lib/prisma": { prisma }
  });
  const actor = { enterpriseId: ids.enterpriseA, userId: ids.userA, userName: "闭环验收销售" };
  try {
    await prisma.enterprise.createMany({ data: [
      { id: ids.enterpriseA, name: "客户闭环企业 A" },
      { id: ids.enterpriseB, name: "客户闭环企业 B" }
    ] });
    await prisma.businessPack.createMany({ data: [
      { id: ids.packA, enterpriseId: ids.enterpriseA, name: "闭环 BusinessPack A", enabled: true },
      { id: ids.packB, enterpriseId: ids.enterpriseB, name: "闭环 BusinessPack B", enabled: true }
    ] });
    await prisma.user.createMany({ data: [
      { id: ids.userA, enterpriseId: ids.enterpriseA, name: actor.userName, email: `${ids.userA}@example.invalid`, role: "sales" },
      { id: ids.userB, enterpriseId: ids.enterpriseB, name: "隔离销售", email: `${ids.userB}@example.invalid`, role: "sales" }
    ] });
    await prisma.stageOption.createMany({ data: [
      { id: ids.stageA1, enterpriseId: ids.enterpriseA, value: `recognize_${suffix}`, label: "认识客户", sortOrder: 10 },
      { id: ids.stageA2, enterpriseId: ids.enterpriseA, value: `understand_${suffix}`, label: "了解需求", sortOrder: 20 },
      { id: ids.stageB, enterpriseId: ids.enterpriseB, value: `foreign_${suffix}`, label: "其他企业阶段", sortOrder: 10 }
    ] });
    await prisma.customerTag.createMany({ data: [
      { id: ids.tagA, enterpriseId: ids.enterpriseA, name: "品质导向" },
      { id: ids.tagB, enterpriseId: ids.enterpriseB, name: "其他企业标签" }
    ] });
    await prisma.customer.create({ data: {
      id: ids.legacyCustomer,
      enterpriseId: ids.enterpriseA,
      businessPackId: ids.packA,
      name: "存量旧阶段客户",
      contact: "待补充",
      stage: "deep_following",
      coreNeed: "",
      obstacle: "",
      stakeholderRead: "",
      lastCommunication: "",
      risk: "",
      opportunity: "",
      nextAction: ""
    } });
    assert.equal((await prisma.customer.findUniqueOrThrow({ where: { id: ids.legacyCustomer } })).currentStageId, null, "legacy stages must not be auto-mapped");

    const created = await operations.createCustomer(actor, { name: "客户经营闭环验收客户", contact: "采购负责人", currentConcern: "关注样品标准" });
    createdCustomerId = created.id;
    const initiallyCreated = await prisma.customer.findUniqueOrThrow({ where: { id: createdCustomerId } });
    assert.equal(initiallyCreated.currentStageId, ids.stageA1, "new customer must use the first tenant-owned enabled stage");
    assert.equal(initiallyCreated.createdByUserId, ids.userA);

    const stageDefinitionsBefore = await prisma.stageOption.findMany({ where: { enterpriseId: ids.enterpriseA }, orderBy: { sortOrder: "asc" } });
    const updated = await operations.updateCustomerProfile(ids.enterpriseA, createdCustomerId, profile());
    assert.equal(updated.customer.currentStage.id, ids.stageA2);
    assert.deepEqual(updated.customer.tags.map(tag => tag.id), [ids.tagA]);
    const afterUpdate = await prisma.customer.findUniqueOrThrow({ where: { id: createdCustomerId } });
    assert.equal(afterUpdate.stage, `understand_${suffix}`);
    assert.equal(afterUpdate.lastFollowUpAt, null, "editing a profile must not invent an official follow-up time");

    await assert.rejects(
      operations.updateCustomerProfile(ids.enterpriseA, createdCustomerId, profile({ name: "不得写入", tagIds: [ids.tagB] })),
      /客户标签不存在、已停用或不属于当前企业/
    );
    await assert.rejects(
      operations.updateCustomerProfile(ids.enterpriseA, createdCustomerId, profile({ name: "不得写入", currentStageId: ids.stageB })),
      /客户推进阶段不存在、已停用或不属于当前企业/
    );
    assert.equal((await prisma.customer.findUniqueOrThrow({ where: { id: createdCustomerId } })).name, "客户经营闭环验收客户");
    assert.equal(await prisma.customerTagAssignment.count({ where: { enterpriseId: ids.enterpriseA, customerId: createdCustomerId } }), 1);

    await assert.rejects(prisma.customerTagAssignment.create({ data: {
      enterpriseId: ids.enterpriseA,
      customerId: createdCustomerId,
      tagId: ids.tagB
    } }), /Foreign key constraint|violated/i);
    await assert.rejects(prisma.customer.update({ where: { id: createdCustomerId }, data: { currentStageId: ids.stageB } }), /Foreign key constraint|violated/i);

    const followup = await operations.createManualFollowup(actor, createdCustomerId, {
      content: "客户确认先按两套样品验证色差与含水率。",
      actionTaken: "发送样品标准确认单",
      nextAction: "周五确认样品验收结论",
      followUpAt: "2026-10-04T02:00:00.000Z",
      currentStageId: ids.stageA2
    });
    assert.equal(followup.record.customerId, createdCustomerId);
    assert.equal(await prisma.battleRecord.count({ where: { customerId: createdCustomerId } }), 1);
    assert.equal(await prisma.salesFollowupDraft.count({ where: { customerId: createdCustomerId } }), 0, "manual follow-up must not create an AI draft");
    const afterFollowup = await prisma.customer.findUniqueOrThrow({ where: { id: createdCustomerId } });
    assert.equal(afterFollowup.currentStageId, ids.stageA2);
    assert.equal(afterFollowup.nextAction, "周五确认样品验收结论");
    assert.ok(afterFollowup.lastFollowUpAt);

    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION customer_loop_fail_${suffix}() RETURNS trigger AS $$ BEGIN IF NEW.id = '${createdCustomerId}' AND NEW.\"lastFollowUpAt\" IS NOT NULL THEN RAISE EXCEPTION 'customer loop forced rollback'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER customer_loop_fail_${suffix} BEFORE UPDATE ON \"Customer\" FOR EACH ROW EXECUTE FUNCTION customer_loop_fail_${suffix}()`);
    const recordsBeforeFailure = await prisma.battleRecord.count({ where: { customerId: createdCustomerId } });
    await assert.rejects(operations.createManualFollowup(actor, createdCustomerId, {
      content: "这条记录必须随客户更新失败一起回滚。",
      actionTaken: "事务失败模拟",
      nextAction: "不得留下孤立记录",
      followUpAt: "",
      currentStageId: ids.stageA2
    }), /customer loop forced rollback/);
    assert.equal(await prisma.battleRecord.count({ where: { customerId: createdCustomerId } }), recordsBeforeFailure, "failed customer update must roll back the BattleRecord insert");
    await prisma.$executeRawUnsafe(`DROP TRIGGER customer_loop_fail_${suffix} ON \"Customer\"`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION customer_loop_fail_${suffix}()`);

    const stageDefinitionsAfter = await prisma.stageOption.findMany({ where: { enterpriseId: ids.enterpriseA }, orderBy: { sortOrder: "asc" } });
    assert.deepEqual(stageDefinitionsAfter, stageDefinitionsBefore, "sales customer operations must not modify stage definitions");
    assert.equal(await prisma.customer.count({ where: { id: createdCustomerId, enterpriseId: ids.enterpriseB } }), 0);

    console.log(JSON.stringify({
      status: "CUSTOMER_OPERATIONS_DATABASE_PASS",
      additiveMigration: "PASS",
      legacyStageUnmapped: "PASS",
      createWithTenantStage: "PASS",
      profileAndTags: "PASS",
      manualBattleRecord: "PASS",
      aiDraftSeparation: "PASS",
      transactionRollback: "PASS",
      tenantIsolation: "PASS",
      stageDefinitionsUnchanged: "PASS"
    }));
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
