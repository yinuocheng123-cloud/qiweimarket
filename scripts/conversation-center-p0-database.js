const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

assert.notEqual(process.env.NODE_ENV, "production", "Conversation P0 database acceptance is forbidden in production");
if (!process.env.DATABASE_URL?.includes("127.0.0.1")) throw new Error("Conversation P0 database acceptance requires an explicit loopback database");

const root = path.resolve(__dirname, "..");
const prisma = new PrismaClient();
const suffix = crypto.randomBytes(6).toString("hex");
const ids = {
  enterpriseA: `conversation-p0-a-${suffix}`, enterpriseB: `conversation-p0-b-${suffix}`,
  userA: `conversation-p0-user-a-${suffix}`, adminA: `conversation-p0-admin-a-${suffix}`, userB: `conversation-p0-user-b-${suffix}`,
  packA: `conversation-p0-pack-a-${suffix}`, packB: `conversation-p0-pack-b-${suffix}`,
  customerA: `conversation-p0-customer-a-${suffix}`, customerB: `conversation-p0-customer-b-${suffix}`
};
const actor = { enterpriseId: ids.enterpriseA, userId: ids.userA, userName: "会话验收销售", role: "sales", identitySource: "enterprise" };
const admin = { enterpriseId: ids.enterpriseA, userId: ids.adminA, userName: "会话验收管理员", role: "admin", identitySource: "enterprise" };

const overrides = { "@/lib/prisma": { prisma } };
const center = loadTypescriptModule(path.join(root, "lib/conversation-center.ts"), overrides);
const followups = loadTypescriptModule(path.join(root, "lib/sales/followup-store.ts"), overrides);
const today = loadTypescriptModule(path.join(root, "lib/today-battle.ts"), overrides);
const smartReply = loadTypescriptModule(path.join(root, "lib/smart-reply.ts"), overrides);

function at(offsetMinutes) { return new Date(Date.now() + offsetMinutes * 60_000).toISOString(); }
function message(messageRef, direction, senderType, senderId, content, offsetMinutes) {
  return { messageRef, direction, senderType, senderId, content, sentAt: at(offsetMinutes), messageType: "text" };
}

async function cleanup() {
  const enterprises = [ids.enterpriseA, ids.enterpriseB];
  const customers = [ids.customerA, ids.customerB];
  await prisma.knowledgeSource.deleteMany({ where: { enterpriseId: { in: enterprises } } });
  await prisma.knowledgeCandidate.deleteMany({ where: { enterpriseId: { in: enterprises } } });
  await prisma.project.deleteMany({ where: { enterpriseId: { in: enterprises } } });
  await prisma.customerMemory.deleteMany({ where: { enterpriseId: { in: enterprises } } });
  await prisma.conversationMessageSignal.deleteMany({ where: { enterpriseId: { in: enterprises } } });
  await prisma.conversation.deleteMany({ where: { enterpriseId: { in: enterprises } } });
  await prisma.salesFollowupDraft.deleteMany({ where: { enterpriseId: { in: enterprises } } });
  await prisma.battleRecord.deleteMany({ where: { customerId: { in: customers } } });
  await prisma.customer.deleteMany({ where: { enterpriseId: { in: enterprises } } });
  await prisma.user.deleteMany({ where: { enterpriseId: { in: enterprises } } });
  await prisma.businessPack.deleteMany({ where: { enterpriseId: { in: enterprises } } });
  await prisma.enterprise.deleteMany({ where: { id: { in: enterprises } } });
}

async function main() {
  await cleanup();
  try {
    await prisma.enterprise.createMany({ data: [{ id: ids.enterpriseA, name: "隔离企业 A" }, { id: ids.enterpriseB, name: "隔离企业 B" }] });
    await prisma.businessPack.createMany({ data: [{ id: ids.packA, enterpriseId: ids.enterpriseA, name: "隔离包 A" }, { id: ids.packB, enterpriseId: ids.enterpriseB, name: "隔离包 B" }] });
    await prisma.user.createMany({ data: [
      { id: ids.userA, enterpriseId: ids.enterpriseA, name: actor.userName, email: `${ids.userA}@example.invalid`, role: "sales" },
      { id: ids.adminA, enterpriseId: ids.enterpriseA, name: admin.userName, email: `${ids.adminA}@example.invalid`, role: "admin" },
      { id: ids.userB, enterpriseId: ids.enterpriseB, name: "隔离销售 B", email: `${ids.userB}@example.invalid`, role: "sales" }
    ] });
    const customerBase = { contact: "采购负责人", stage: "discovery", coreNeed: "", obstacle: "", stakeholderRead: "", lastCommunication: "", risk: "", opportunity: "", nextAction: "" };
    await prisma.customer.createMany({ data: [
      { id: ids.customerA, enterpriseId: ids.enterpriseA, businessPackId: ids.packA, createdByUserId: ids.userA, name: "隔离客户 A", ...customerBase },
      { id: ids.customerB, enterpriseId: ids.enterpriseB, businessPackId: ids.packB, createdByUserId: ids.userB, name: "隔离客户 B", ...customerBase }
    ] });

    const single = await center.ingestConversation(actor, { conversationType: "CUSTOMER_SINGLE", conversationExternalId: `single-${suffix}`, customerId: ids.customerA, messages: [
      message("m1", "INBOUND", "CUSTOMER", `external-${suffix}`, "我们需要确认交期，个人邮箱 private@example.com", -20),
      message("m2", "INBOUND", "CUSTOMER", `external-${suffix}`, "标准流程应该先复核图纸再安排生产", -15)
    ] });
    assert.equal((await prisma.conversation.findUniqueOrThrow({ where: { id: single.conversationId } })).replyStatus, "WAITING_REPLY");
    assert.equal(await prisma.conversationMessageSignal.count({ where: { conversationId: single.conversationId } }), 2);
    assert.equal(await prisma.customerMemory.count({ where: { customerId: ids.customerA } }), 1);
    assert.equal(await prisma.customerMemory.count({ where: { customerId: ids.customerA, content: { contains: "private@example.com" } } }), 0);
    assert.equal(await prisma.knowledgeCandidate.count({ where: { enterpriseId: ids.enterpriseA, content: { contains: "private@example.com" } } }), 0);

    await center.ingestConversation(actor, { conversationType: "CUSTOMER_SINGLE", conversationExternalId: `single-${suffix}`, customerId: ids.customerA, messages: [message("m1", "INBOUND", "CUSTOMER", `external-${suffix}`, "我们需要确认交期，个人邮箱 private@example.com", -20)] });
    assert.equal(await prisma.conversationMessageSignal.count({ where: { conversationId: single.conversationId } }), 2, "duplicate message reference must not duplicate signals");
    assert.equal(await prisma.customerMemory.count({ where: { customerId: ids.customerA } }), 1, "duplicate memory must be upserted");

    await center.ingestConversation(actor, { conversationType: "CUSTOMER_SINGLE", conversationExternalId: `single-${suffix}`, customerId: ids.customerA, messages: [message("m3", "OUTBOUND", "STAFF", ids.userA, "我明天发送报价确认单", -10)] });
    assert.equal((await prisma.conversation.findUniqueOrThrow({ where: { id: single.conversationId } })).replyStatus, "REPLIED");
    await center.ingestConversation(actor, { conversationType: "CUSTOMER_SINGLE", conversationExternalId: `single-${suffix}`, customerId: ids.customerA, messages: [message("m4", "INBOUND", "CUSTOMER", `external-${suffix}`, "收到，请再确认安装流程", -5)] });
    assert.equal((await prisma.conversation.findUniqueOrThrow({ where: { id: single.conversationId } })).replyStatus, "WAITING_REPLY");
    await center.ingestConversation(actor, { conversationType: "CUSTOMER_SINGLE", conversationExternalId: `overdue-${suffix}`, customerId: ids.customerA, messages: [message("old-1", "INBOUND", "CUSTOMER", `external-${suffix}`, "请确认产品规格", -180)] });
    assert.equal((await prisma.conversation.findUniqueOrThrow({ where: { enterpriseId_conversationExternalId: { enterpriseId: ids.enterpriseA, conversationExternalId: `overdue-${suffix}` } } })).replyStatus, "OVERDUE");

    await assert.rejects(center.ingestConversation(actor, { conversationType: "CUSTOMER_SINGLE", conversationExternalId: `single-${suffix}`, customerId: ids.customerB, messages: [message("x1", "INBOUND", "CUSTOMER", "x", "越权", 0)] }), /客户不存在|会话标识已绑定/);
    const customerGroup = await center.ingestConversation(actor, { conversationType: "CUSTOMER_GROUP", conversationExternalId: `group-${suffix}`, groupId: `group-${suffix}`, groupName: "客户项目群", customerId: ids.customerA, messages: [message("g1", "INBOUND", "CUSTOMER", `external-${suffix}`, "群里请确认安装流程", -3)] });
    const internalGroup = await center.ingestConversation(actor, { conversationType: "INTERNAL_GROUP", conversationExternalId: `internal-${suffix}`, groupId: `internal-${suffix}`, groupName: "内部协作群", messages: [message("i1", "INTERNAL", "INTERNAL_MEMBER", ids.userA, "标准流程是先复核图纸再安排生产", -2)] });
    assert.notEqual(customerGroup.conversationId, internalGroup.conversationId);
    await assert.rejects(prisma.conversation.create({ data: { enterpriseId: ids.enterpriseA, conversationType: "INTERNAL_GROUP", conversationExternalId: `broken-${suffix}`, groupId: `other-${suffix}`, ownerUserId: ids.userA } }), /check constraint|violated/i);
    const actorB = { enterpriseId: ids.enterpriseB, userId: ids.userB, userName: "隔离销售 B", role: "sales", identitySource: "enterprise" };
    await center.ingestConversation(actorB, { conversationType: "INTERNAL_GROUP", conversationExternalId: `internal-${suffix}`, groupId: `internal-${suffix}`, messages: [message("b-i1", "INTERNAL", "INTERNAL_MEMBER", ids.userB, "内部流程复核", -1)] });
    assert.equal(await prisma.conversation.count({ where: { groupId: `internal-${suffix}` } }), 2, "same official group id is isolated by enterprise");

    const memory = await prisma.customerMemory.findFirstOrThrow({ where: { customerId: ids.customerA } });
    await prisma.customerMemory.update({ where: { id: memory.id }, data: { status: "INACTIVE" } });
    assert.equal((await prisma.customerMemory.findUniqueOrThrow({ where: { id: memory.id } })).status, "INACTIVE");

    await center.ingestConversation(actor, { conversationType: "CUSTOMER_SINGLE", conversationExternalId: `single-${suffix}`, customerId: ids.customerA, messages: [message("m5", "OUTBOUND", "STAFF", ids.userA, "我明天发送最终报价", 0)] });
    const extracted = await center.extractConversationActions(actor, single.conversationId);
    assert.ok(extracted.drafts.length >= 1);
    const draft = extracted.drafts[0];
    const confirmed = await followups.resolveFollowup(actor, { id: draft.id, customerId: ids.customerA, action: "confirm", fields: draft.fields });
    assert.equal(confirmed.status, "confirmed");
    assert.equal(await prisma.battleRecord.count({ where: { customerId: ids.customerA, followupDraft: { isNot: null } } }), 1);
    const confirmedCustomer = await prisma.customer.findUniqueOrThrow({ where: { id: ids.customerA }, include: { currentStage: true } });
    assert.match(confirmedCustomer.nextAction, /明天/);
    assert.equal(smartReply.smartReplyCustomerContext(confirmedCustomer).nextAction, confirmedCustomer.nextAction);
    const battle = await today.readTodayBattle(ids.enterpriseA);
    assert.equal([...battle.customers, ...battle.suggestions].some(item => item.customerId === ids.customerA && item.todayAction === confirmedCustomer.nextAction), true);

    const candidate = await prisma.knowledgeCandidate.findFirstOrThrow({ where: { enterpriseId: ids.enterpriseA, sourceRef: internalGroup.conversationId, status: "PENDING" } });
    assert.equal(candidate.privacyChecked, true);
    const source = await center.approveKnowledgeCandidate(admin, candidate.id);
    assert.equal(source.enterpriseId, ids.enterpriseA);
    const rejectCandidate = await prisma.knowledgeCandidate.create({ data: { enterpriseId: ids.enterpriseA, candidateType: "FAQ", title: "拒绝候选", content: "通用问题", sourceType: "INTERNAL_GROUP", sourceRef: internalGroup.conversationId, suggestedTags: [], duplicateKey: `reject-${suffix}`, confidence: 0.8, privacyChecked: true } });
    await prisma.knowledgeCandidate.update({ where: { id: rejectCandidate.id }, data: { status: "REJECTED", reviewedAt: new Date(), reviewedBy: ids.adminA } });
    const mergeTarget = await prisma.knowledgeCandidate.create({ data: { enterpriseId: ids.enterpriseA, candidateType: "FAQ", title: "合并目标", content: "通用目标", sourceType: "INTERNAL_GROUP", sourceRef: internalGroup.conversationId, suggestedTags: [], duplicateKey: `target-${suffix}`, confidence: 0.8, privacyChecked: true } });
    const mergeSource = await prisma.knowledgeCandidate.create({ data: { enterpriseId: ids.enterpriseA, candidateType: "FAQ", title: "合并来源", content: "通用来源", sourceType: "INTERNAL_GROUP", sourceRef: internalGroup.conversationId, suggestedTags: [], duplicateKey: `merge-${suffix}`, confidence: 0.8, privacyChecked: true } });
    await prisma.knowledgeCandidate.update({ where: { id: mergeSource.id }, data: { status: "MERGED", mergedIntoId: mergeTarget.id, reviewedAt: new Date(), reviewedBy: ids.adminA } });
    assert.equal((await prisma.knowledgeCandidate.findUniqueOrThrow({ where: { id: mergeSource.id } })).mergedIntoId, mergeTarget.id);

    assert.equal(await prisma.conversation.count({ where: { enterpriseId: ids.enterpriseB, customerId: ids.customerA } }), 0);
    console.log(JSON.stringify({ status: "CONVERSATION_P0_DATABASE_PASS", ingestion: "PASS", replyStateMachine: "PASS", memoryLifecycle: "PASS", knowledgeReview: "PASS", actionLoop: "PASS", todayBattle: "PASS", nextAiContext: "PASS", tenantIsolation: "PASS", customerIsolation: "PASS", groupIsolation: "PASS" }));
  } finally {
    await cleanup();
    const residue = await prisma.enterprise.count({ where: { id: { in: [ids.enterpriseA, ids.enterpriseB] } } });
    console.log(JSON.stringify({ testDataRemaining: residue }));
    await prisma.$disconnect();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
