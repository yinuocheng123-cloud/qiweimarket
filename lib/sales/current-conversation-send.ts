import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { SalesFlowError } from "@/lib/sales/api-error";

type Actor = { enterpriseId: string; userId: string };

function normalizedReply(value: unknown) {
  if (typeof value !== "string") throw new SalesFlowError("INVALID_INPUT", 400, "回复内容无效");
  const text = value.trim();
  if (!text || text.length > 1000) throw new SalesFlowError("INVALID_INPUT", 400, "回复内容无效");
  return text;
}

function replyHash(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export async function beginCurrentConversationSend(actor: Actor, input: { customerId: unknown; smartReplyId: unknown; reply: unknown }) {
  if (typeof input.customerId !== "string" || typeof input.smartReplyId !== "string") throw new SalesFlowError("INVALID_INPUT", 400, "请求无效");
  const reply = normalizedReply(input.reply);
  const smartReply = await prisma.wecomSmartReplyResult.findFirst({
    where: { id: input.smartReplyId, enterpriseId: actor.enterpriseId, customerId: input.customerId, status: "ready" },
    select: { id: true, messageId: true }
  });
  if (!smartReply) throw new SalesFlowError("CONTEXT_CHANGED", 409, "当前回复与客户会话不一致");
  const hash = replyHash(reply);
  const idempotencyKey = replyHash(`${actor.enterpriseId}:${input.customerId}:${smartReply.id}:${smartReply.messageId}:${hash}`);
  const existing = await prisma.wecomSmartReplySendAttempt.findUnique({ where: { idempotencyKey } });
  if (existing) {
    const retryable = existing.status === "failed";
    if (!retryable) return { status: "DUPLICATE_SEND_BLOCKED" as const, sendAuthorized: false, attemptId: existing.id };
    const reclaimed = await prisma.wecomSmartReplySendAttempt.updateMany({
      where: { id: existing.id, status: existing.status },
      data: { status: "pending", errorCode: null, completedAt: null, createdAt: new Date() }
    });
    if (reclaimed.count !== 1) return { status: "DUPLICATE_SEND_BLOCKED" as const, sendAuthorized: false, attemptId: existing.id };
    return { status: "SEND_AUTHORIZED" as const, sendAuthorized: true, attemptId: existing.id, messageId: smartReply.messageId };
  }
  try {
    const created = await prisma.wecomSmartReplySendAttempt.create({ data: {
      enterpriseId: actor.enterpriseId,
      customerId: input.customerId,
      smartReplyId: smartReply.id,
      idempotencyKey,
      replyHash: hash
    } });
    return { status: "SEND_AUTHORIZED" as const, sendAuthorized: true, attemptId: created.id, messageId: smartReply.messageId };
  } catch {
    const duplicate = await prisma.wecomSmartReplySendAttempt.findUnique({ where: { idempotencyKey }, select: { id: true } });
    if (duplicate) return { status: "DUPLICATE_SEND_BLOCKED" as const, sendAuthorized: false, attemptId: duplicate.id };
    throw new SalesFlowError("SEND_PREPARE_FAILED", 503, "发送准备失败，请稍后重试");
  }
}

export async function completeCurrentConversationSend(actor: Actor, input: { attemptId: unknown; status: unknown; errorCode?: unknown }) {
  if (typeof input.attemptId !== "string" || !["sent", "failed"].includes(String(input.status))) throw new SalesFlowError("INVALID_INPUT", 400, "请求无效");
  const status = input.status as "sent" | "failed";
  const errorCode = status === "failed" && typeof input.errorCode === "string" ? input.errorCode.slice(0, 80) : null;
  const updated = await prisma.wecomSmartReplySendAttempt.updateMany({
    where: { id: input.attemptId, enterpriseId: actor.enterpriseId, status: "pending" },
    data: { status, errorCode, completedAt: new Date() }
  });
  if (updated.count !== 1) {
    const existing = await prisma.wecomSmartReplySendAttempt.findFirst({ where: { id: input.attemptId, enterpriseId: actor.enterpriseId }, select: { status: true } });
    if (!existing || existing.status !== status) throw new SalesFlowError("SEND_ATTEMPT_INVALID", 409, "发送状态已变化");
  }
  return { status: status === "sent" ? "SENT" as const : "FAILED_RETRYABLE" as const };
}
