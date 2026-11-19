import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { ApplicationRole } from "@/lib/auth-mode";
import { CONVERSATION_TYPES, ConversationAnalysisService, SENDER_TYPES, deriveReplyStatus, isPublicKnowledgeSafe, stableKey, type AnalysisMessage, type ConversationType } from "@/lib/conversation-analysis";
import { SalesFlowError } from "@/lib/sales/api-error";
import type { FollowupFields } from "@/lib/sales/conversation";

export type ConversationIdentity = { enterpriseId: string; userId: string; userName: string; role: ApplicationRole; identitySource: "enterprise" };

export function conversationAccessWhere(identity: ConversationIdentity, id?: string) {
  return { enterpriseId: identity.enterpriseId, ...(id ? { id } : {}), ...(identity.role === "sales" ? { ownerUserId: identity.userId } : {}) };
}

export async function requireConversation(identity: ConversationIdentity, id: string, db: Prisma.TransactionClient = prisma) {
  const conversation = await db.conversation.findFirst({
    where: conversationAccessWhere(identity, id),
    include: { customer: true, owner: { select: { id: true, name: true } }, messageSignals: { orderBy: { sentAt: "desc" }, take: 20 } }
  });
  if (!conversation) throw new SalesFlowError("CONVERSATION_NOT_FOUND", 404, "会话不存在或当前成员无权访问");
  return conversation;
}

export async function readConversations(identity: ConversationIdentity) {
  const rows = await prisma.conversation.findMany({
    where: conversationAccessWhere(identity),
    include: { customer: { select: { id: true, name: true, stage: true, risk: true, opportunity: true, nextAction: true } }, owner: { select: { id: true, name: true } } },
    orderBy: [{ replyDueAt: "asc" }, { latestMessageAt: "desc" }],
    take: 200
  });
  return rows.map(row => {
    const reply = deriveReplyStatus({ latestCustomerMessageAt: row.latestCustomerMessageAt, latestStaffReplyAt: row.latestStaffReplyAt, replyRequired: row.replyStatus !== "NO_REPLY_REQUIRED" });
    const highPriority = Boolean(row.customer && (/高|紧急|严重|流失/.test(`${row.customer.risk} ${row.customer.opportunity}`) || row.customer.nextAction));
    return { ...row, replyStatus: reply.status, waitingMinutes: reply.waitingMinutes, overdue: reply.overdue, urgency: reply.urgency, highPriority };
  }).sort((a, b) => Number(b.overdue) - Number(a.overdue) || Number(b.highPriority) - Number(a.highPriority) || b.waitingMinutes - a.waitingMinutes);
}

export function validateMessages(value: unknown): AnalysisMessage[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 50) throw new SalesFlowError("INVALID_INPUT", 400, "请提供 1—50 条增量消息");
  return value.map((item, index) => {
    if (!item || typeof item !== "object") throw new SalesFlowError("INVALID_INPUT", 400, `第 ${index + 1} 条消息无效`);
    const row = item as Record<string, unknown>;
    const direction = String(row.direction || "");
    const senderType = String(row.senderType || "");
    const senderId = String(row.senderId || "").trim();
    const messageRef = String(row.messageRef || "").trim();
    const content = String(row.content || "").trim();
    const sentAt = String(row.sentAt || "");
    const senderDirectionValid = direction === "INBOUND" ? senderType === "CUSTOMER"
      : direction === "OUTBOUND" ? senderType === "STAFF" || senderType === "SYSTEM"
        : direction === "INTERNAL" && (senderType === "STAFF" || senderType === "INTERNAL_MEMBER" || senderType === "SYSTEM");
    if (!/^(INBOUND|OUTBOUND|INTERNAL)$/.test(direction) || !SENDER_TYPES.includes(senderType as typeof SENDER_TYPES[number]) || !senderDirectionValid || !messageRef || messageRef.length > 160 || !senderId || senderId.length > 160 || !content || content.length > 2_000 || !Number.isFinite(Date.parse(sentAt))) throw new SalesFlowError("INVALID_INPUT", 400, `第 ${index + 1} 条消息字段无效`);
    return { messageRef, senderType, senderId, sentAt, messageType: String(row.messageType || "text").slice(0, 32), direction: direction as AnalysisMessage["direction"], content };
  });
}

function latestDate(...values: Array<Date | null | undefined>) {
  const dates = values.filter((value): value is Date => Boolean(value));
  return dates.length ? new Date(Math.max(...dates.map(value => value.getTime()))) : null;
}

type IngestionInput = {
  conversationType: ConversationType;
  conversationExternalId: string;
  customerId?: string;
  groupId?: string;
  groupName?: string;
  messages: unknown;
};

function validateConversationIdentity(input: IngestionInput) {
  const conversationExternalId = String(input.conversationExternalId || "").trim();
  const customerId = String(input.customerId || "").trim() || null;
  const groupId = String(input.groupId || "").trim() || null;
  if (!CONVERSATION_TYPES.includes(input.conversationType) || !conversationExternalId || conversationExternalId.length > 200) throw new SalesFlowError("INVALID_INPUT", 400, "会话身份无效");
  if (input.conversationType === "CUSTOMER_SINGLE" && (!customerId || groupId)) throw new SalesFlowError("INVALID_INPUT", 400, "客户单聊必须绑定唯一客户且不能带群标识");
  if (input.conversationType === "CUSTOMER_GROUP" && (!customerId || !groupId || conversationExternalId !== groupId)) throw new SalesFlowError("INVALID_INPUT", 400, "客户群必须绑定客户且会话标识必须等于群标识");
  if (input.conversationType === "INTERNAL_GROUP" && (customerId || !groupId || conversationExternalId !== groupId)) throw new SalesFlowError("INVALID_INPUT", 400, "内部群不能绑定客户且会话标识必须等于群标识");
  return { conversationExternalId, customerId, groupId, groupName: String(input.groupName || "").trim().slice(0, 160) || null };
}

export function conversationWriteInput(value: unknown, fields: readonly string[]): Record<string, unknown> {
  // Ownership comes only from the authenticated server identity, never import metadata.
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !fields.includes(key))) {
    throw new SalesFlowError("INVALID_INPUT", 400, "会话输入无效");
  }
  return value as Record<string, unknown>;
}

export async function ingestConversation(identity: ConversationIdentity, rawInput: unknown) {
  const row = conversationWriteInput(rawInput, ["conversationType", "conversationExternalId", "customerId", "groupId", "groupName", "messages"]);
  const input = { conversationType: String(row.conversationType || "") as ConversationType, conversationExternalId: String(row.conversationExternalId || ""), customerId: typeof row.customerId === "string" ? row.customerId : undefined, groupId: typeof row.groupId === "string" ? row.groupId : undefined, groupName: typeof row.groupName === "string" ? row.groupName : undefined, messages: row.messages };
  const normalized = validateConversationIdentity(input);
  const messages = validateMessages(input.messages);
  if (normalized.customerId) {
    const customer = await prisma.customer.findFirst({ where: { id: normalized.customerId, enterpriseId: identity.enterpriseId, businessPack: { enabled: true } }, select: { id: true } });
    if (!customer) throw new SalesFlowError("CUSTOMER_CONTEXT_FAILED", 404, "客户不存在或不属于当前企业");
  }
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`conversation:${identity.enterpriseId}:${normalized.conversationExternalId}`}, 0))`;
    const existing = await tx.conversation.findUnique({ where: { enterpriseId_conversationExternalId: { enterpriseId: identity.enterpriseId, conversationExternalId: normalized.conversationExternalId } } });
    let conversation;
    if (existing) {
      // Authorize before identity conflicts so rejection reveals no conversation details.
      await requireConversation(identity, existing.id, tx);
      if (existing.conversationType !== input.conversationType || existing.customerId !== normalized.customerId || existing.groupId !== normalized.groupId) throw new SalesFlowError("CONVERSATION_IDENTITY_CONFLICT", 409, "会话标识已绑定其他客户或群，已拒绝覆盖");
      conversation = await tx.conversation.update({ where: { id: existing.id, ...conversationAccessWhere(identity) }, data: { groupName: normalized.groupName } });
    } else {
      conversation = await tx.conversation.create({ data: { enterpriseId: identity.enterpriseId, conversationType: input.conversationType, conversationExternalId: normalized.conversationExternalId, customerId: normalized.customerId, groupId: normalized.groupId, groupName: normalized.groupName, ownerUserId: identity.userId } });
    }
    const result = await analyzeConversationInTransaction(identity, conversation.id, messages, tx);
    return { conversationId: conversation.id, createdOrUpdated: true, ...result };
  });
}

export async function analyzeConversation(identity: ConversationIdentity, id: string, rawMessages: unknown) {
  return prisma.$transaction(tx => analyzeConversationInTransaction(identity, id, rawMessages, tx));
}

async function analyzeConversationInTransaction(identity: ConversationIdentity, id: string, rawMessages: unknown, tx: Prisma.TransactionClient) {
  // Serialize analysis writes and check access in the same transaction.
  await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${id} AND "enterpriseId" = ${identity.enterpriseId} AND (${identity.role === "admin"} OR "ownerUserId" = ${identity.userId}) FOR UPDATE`;
  const conversation = await requireConversation(identity, id, tx);
  const messages = validateMessages(rawMessages);
  const analysis = new ConversationAnalysisService().analyze({ conversationType: conversation.conversationType as ConversationType, messages, customerName: conversation.customer?.name, customerEnterprise: conversation.customer?.contact });
  if (conversation.analysisFingerprint === analysis.fingerprint) return { analysis: conversation.summaryJson, reused: true, aiCallCount: 0 };
  const ordered = [...messages].sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
  const batchLatestMessageAt = new Date(ordered.at(-1)!.sentAt);
  const latestInbound = [...ordered].reverse().find(item => item.direction === "INBOUND");
  const latestOutbound = [...ordered].reverse().find(item => item.direction === "OUTBOUND");
  const latestCustomerMessageAt = latestDate(conversation.latestCustomerMessageAt, latestInbound ? new Date(latestInbound.sentAt) : null);
  const latestStaffReplyAt = latestDate(conversation.latestStaffReplyAt, latestOutbound ? new Date(latestOutbound.sentAt) : null);
  const latestMessageAt = latestDate(conversation.latestMessageAt, batchLatestMessageAt)!;
  const replyRequired = Boolean(latestCustomerMessageAt && (!latestStaffReplyAt || latestCustomerMessageAt > latestStaffReplyAt));
  const reply = deriveReplyStatus({ latestCustomerMessageAt, latestStaffReplyAt, replyRequired });
    await tx.conversation.update({ where: { id: conversation.id }, data: { latestMessageAt, latestCustomerMessageAt, latestStaffReplyAt, replyStatus: reply.status, replyDueAt: reply.status === "WAITING_REPLY" || reply.status === "OVERDUE" ? new Date(latestCustomerMessageAt!.getTime() + 120 * 60_000) : null, summaryJson: analysis, analysisFingerprint: analysis.fingerprint, summaryUpdatedAt: new Date() } });
    for (const message of messages) await tx.conversationMessageSignal.upsert({
      where: { enterpriseId_conversationId_messageRef: { enterpriseId: identity.enterpriseId, conversationId: conversation.id, messageRef: message.messageRef } },
      create: { enterpriseId: identity.enterpriseId, conversationId: conversation.id, messageRef: message.messageRef, senderType: message.senderType, senderId: message.senderId!, sentAt: new Date(message.sentAt), messageType: message.messageType || "text", direction: message.direction, contentDigest: stableKey(message.content), processedAt: new Date() },
      update: { processedAt: new Date() }
    });
    if (conversation.customerId) for (const memory of analysis.memoryCandidates) await tx.customerMemory.upsert({
      where: { enterpriseId_customerId_duplicateKey: { enterpriseId: identity.enterpriseId, customerId: conversation.customerId, duplicateKey: memory.duplicateKey } },
      create: { enterpriseId: identity.enterpriseId, customerId: conversation.customerId, conversationId: conversation.id, memoryType: memory.memoryType, content: memory.content, source: memory.source, confidence: memory.confidence, duplicateKey: memory.duplicateKey },
      update: { content: memory.content, confidence: memory.confidence, source: memory.source, status: "ACTIVE", lastSeenAt: new Date() }
    });
    for (const candidate of analysis.knowledgeCandidates) await tx.knowledgeCandidate.upsert({
      where: { enterpriseId_duplicateKey: { enterpriseId: identity.enterpriseId, duplicateKey: candidate.duplicateKey } },
      create: { enterpriseId: identity.enterpriseId, candidateType: candidate.candidateType, title: candidate.title, content: candidate.content, sourceType: conversation.conversationType, sourceRef: conversation.id, suggestedTags: candidate.suggestedTags, duplicateKey: candidate.duplicateKey, confidence: candidate.confidence, privacyChecked: candidate.privacyChecked },
      update: { confidence: candidate.confidence, privacyChecked: candidate.privacyChecked }
    });
  return { analysis, reused: false, aiCallCount: 0 };
}

export async function extractConversationActions(identity: ConversationIdentity, id: string) {
  return prisma.$transaction(async tx => {
  const conversation = await requireConversation(identity, id, tx);
  const analysis = conversation.summaryJson as { commitments?: Array<{ taskTitle: string; dueAt: string; sourceMessageRef: string; confidence: number }>; nextActions?: string[] } | null;
  if (!analysis) throw new SalesFlowError("ANALYSIS_REQUIRED", 409, "请先完成增量会话整理");
  if (!conversation.customerId || !conversation.customer) return { drafts: [], suggestedNextAction: analysis.nextActions?.[0] || "", battleRecordRequiredOnConfirmation: true };
  const drafts = [];
  for (const commitment of (analysis.commitments || []).filter(item => item.confidence >= 0.7)) {
    const sourceHash = `conversation:${stableKey(`${conversation.id}:${commitment.sourceMessageRef}:${commitment.taskTitle}`)}`;
    const fields: FollowupFields = { summary: `会话承诺：${commitment.taskTitle}`.slice(0, 1500), project: "", requirements: "", quantities: "", budget: "", timing: commitment.dueAt || "", commitments: commitment.taskTitle.slice(0, 1500), objections: "", stakeholders: "", decisions: "", nextAction: commitment.taskTitle.slice(0, 1500) };
    const draft = await tx.salesFollowupDraft.upsert({
      where: { userId_customerId_sourceHash: { userId: identity.userId, customerId: conversation.customerId, sourceHash } },
      create: { enterpriseId: identity.enterpriseId, businessPackId: conversation.customer.businessPackId, customerId: conversation.customerId, userId: identity.userId, sourceHash, sourceText: `会话承诺：${commitment.taskTitle}`.slice(0, 500), fieldsJson: JSON.stringify(fields), status: "pending" },
      update: {}
    });
    drafts.push({ id: draft.id, status: draft.status, fields: JSON.parse(draft.fieldsJson), createdAt: draft.createdAt });
  }
  return { drafts, suggestedNextAction: analysis.nextActions?.[0] || "", battleRecordRequiredOnConfirmation: true };
  });
}

export async function approveKnowledgeCandidate(identity: ConversationIdentity, id: string, editedContent?: string) {
  if (identity.role !== "admin") throw new SalesFlowError("MEMBER_FORBIDDEN", 403, "仅企业管理员可审核知识候选");
  const candidate = await prisma.knowledgeCandidate.findFirst({ where: { id, enterpriseId: identity.enterpriseId, status: "PENDING", candidateType: { not: "CHAMPION_PLAYBOOK" } } });
  if (!candidate) throw new SalesFlowError("NOT_FOUND", 404, "知识候选不存在或已处理");
  if (!candidate.privacyChecked) throw new SalesFlowError("PRIVACY_CHECK_REQUIRED", 409, "隐私处理未通过，不能批准入库");
  const content = (editedContent || candidate.content).trim().slice(0, 20_000);
  if (!content) throw new SalesFlowError("INVALID_INPUT", 400, "知识内容不能为空");
  if (!isPublicKnowledgeSafe(content)) throw new SalesFlowError("PRIVACY_CHECK_REQUIRED", 409, "审核后的内容仍包含隐私或客户私有事实，不能批准入库");
  return prisma.$transaction(async tx => {
    const project = await tx.project.upsert({ where: { enterpriseId_key: { enterpriseId: identity.enterpriseId, key: "conversation-center-v01" } }, create: { enterpriseId: identity.enterpriseId, name: "会话经营知识", key: "conversation-center-v01" }, update: {} });
    const hash = createHash("sha256").update(content).digest("hex");
    const source = await tx.knowledgeSource.create({ data: { enterpriseId: identity.enterpriseId, projectId: project.id, name: candidate.title, category: "other", type: "conversation_candidate", storageRef: `conversation-candidate:${candidate.id}`, fileSizeBytes: Buffer.byteLength(content), contentHash: hash, normalizedText: content, lifecycle: "imported", createdByName: identity.userName } });
    await tx.knowledgeCandidate.update({ where: { id: candidate.id }, data: { content, status: "APPROVED", reviewedAt: new Date(), reviewedBy: identity.userId } });
    return source;
  });
}
