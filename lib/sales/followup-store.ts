import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { confirmedText, emptyFollowupAnalysis, proposeFollowup, validateFollowupFields } from "@/lib/sales/conversation";
import { SalesFlowError } from "@/lib/sales/api-error";
import type { FollowupFields } from "@/lib/sales/conversation";

type Actor = { enterpriseId: string; userId: string; userName: string };
export async function salesCustomer(actor: Actor, customerId: string) {
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, enterpriseId: actor.enterpriseId, businessPack: { enabled: true } },
    include: { currentStage: { select: { id: true, value: true, label: true, enabled: true } } }
  });
  if (!customer) throw new SalesFlowError("CUSTOMER_CONTEXT_FAILED", 404, "客户不存在或不可访问");
  return customer;
}

export async function stageFollowup(actor: Actor, customerId: string, sourceText: string) {
  const source = sourceText.trim();
  if (!source || source.length > 4000) throw new SalesFlowError("INVALID_INPUT", 400, "请输入最多4000字的本次沟通");
  const customer = await salesCustomer(actor, customerId);
  const fields = proposeFollowup(source);
  if (!Object.entries(fields).some(([key, value]) => key !== "summary" && value)) {
    return { id: "", status: "no_new_followup", fields, createdAt: null };
  }
  const sourceHash = createHash("sha256").update(source.replace(/\s+/g, " ")).digest("hex");
  // Do not revive ignored/confirmed suggestions when the same source is analyzed again.
  const key = { userId: actor.userId, customerId, sourceHash };
  let draft;
  try {
    draft = await prisma.salesFollowupDraft.upsert({
      where: { userId_customerId_sourceHash: key },
      update: {}, create: { enterpriseId: actor.enterpriseId, businessPackId: customer.businessPackId, customerId,
        userId: actor.userId, sourceHash, sourceText: source, fieldsJson: JSON.stringify(fields) }
    });
  } catch (error) {
    // An empty-update upsert may race across processes. Only recover this exact
    // deduplication conflict, without rewriting an ignored or confirmed winner.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
    const target = error.meta?.target;
    if (!Array.isArray(target) || target.length !== 3 || !["userId", "customerId", "sourceHash"].every(field => target.includes(field))) throw error;
    draft = await prisma.salesFollowupDraft.findFirst({ where: { ...key, enterpriseId: actor.enterpriseId, businessPackId: customer.businessPackId } });
    if (!draft) throw error;
  }
  return { id: draft.id, status: draft.status, fields: JSON.parse(draft.fieldsJson), createdAt: draft.createdAt };
}

export async function followupHistory(actor: Actor, customerId: string) {
  await salesCustomer(actor, customerId);
  const [pending, confirmed, previousRecords] = await Promise.all([
    prisma.salesFollowupDraft.findMany({ where: { enterpriseId: actor.enterpriseId, customerId, userId: actor.userId, status: "pending" }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.salesFollowupDraft.findMany({ where: { enterpriseId: actor.enterpriseId, customerId, status: "confirmed" }, orderBy: { resolvedAt: "desc" }, take: 30,
      include: { user: { select: { name: true } } } }),
    prisma.battleRecord.findMany({ where: { customerId, businessPack: { enterpriseId: actor.enterpriseId }, followupDraft: null,
      NOT: { actionTaken: { startsWith: "已生成建议" } } },
      orderBy: { createdAt: "desc" }, take: 30, select: { id: true, operator: true, originalCommunication: true, arsenalIdsJson: true, actionTaken: true, nextAction: true, createdAt: true } })
  ]);
  const arsenalIds = Array.from(new Set(previousRecords.flatMap(record => {
    try { return JSON.parse(record.arsenalIdsJson) as string[]; } catch { return []; }
  })));
  const weapons = arsenalIds.length ? await prisma.arsenalItem.findMany({
    where: { id: { in: arsenalIds }, enterpriseId: actor.enterpriseId },
    select: { id: true, title: true }
  }) : [];
  return {
    previousRecords: previousRecords.map(({ arsenalIdsJson, ...record }) => {
      let ids: string[] = [];
      try { ids = JSON.parse(arsenalIdsJson) as string[]; } catch { ids = []; }
      return { ...record, usedWeapons: ids.map(id => weapons.find(weapon => weapon.id === id)).filter((weapon): weapon is { id: string; title: string } => Boolean(weapon)) };
    }),
    pending: pending.map(d => ({ id: d.id, status: d.status, fields: JSON.parse(d.fieldsJson), createdAt: d.createdAt })),
    confirmed: confirmed.map(d => ({ id: d.id, fields: JSON.parse(d.fieldsJson), confirmedBy: d.user.name,
      confirmedAt: d.resolvedAt, source: "销售提供的沟通内容", sourceReference: d.id, recordId: d.recordId }))
  };
}

export async function resolveFollowup(actor: Actor, input: { id: string; customerId: string; action: "confirm" | "ignore"; fields?: unknown }) {
  const customer = await salesCustomer(actor, input.customerId);
  let fields: FollowupFields | undefined;
  if (input.action === "confirm") {
    try { fields = validateFollowupFields(input.fields); } catch { throw new SalesFlowError("INVALID_INPUT", 400, "请检查待确认信息，摘要不能为空，每项最多1500字"); }
  }
  return prisma.$transaction(async tx => {
    // Serialize confirm/ignore/retries across processes; transaction rollback releases this lock.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`followup:${input.id}`}, 0))`;
    const draft = await tx.salesFollowupDraft.findFirst({ where: { id: input.id, customerId: customer.id,
      businessPackId: customer.businessPackId, enterpriseId: actor.enterpriseId, userId: actor.userId } });
    if (!draft) throw new SalesFlowError("MEMBER_FORBIDDEN", 404, "待确认信息不存在或不可访问");
    if (draft.status !== "pending") return { status: draft.status, recordId: draft.recordId };
    const now = new Date();
    if (input.action === "ignore") {
      await tx.salesFollowupDraft.update({ where: { id: draft.id }, data: { status: "ignored", resolvedAt: now } });
      return { status: "ignored", recordId: null };
    }
    if (!fields) throw new Error("INVALID_FIELDS");
    const analysis = emptyFollowupAnalysis(fields);
    const record = await tx.battleRecord.create({ data: { customerId: customer.id, businessPackId: customer.businessPackId,
      operator: actor.userName, originalCommunication: draft.sourceText,
      analysisJson: JSON.stringify({ ...analysis, confirmedFollowup: { fields, confirmerId: actor.userId, confirmedAt: now.toISOString(), sourceReference: draft.id } }),
      finalReply: "", arsenalIdsJson: "[]", actionTaken: "销售确认跟进信息", nextAction: fields.nextAction, createdAt: now } });
    await tx.salesFollowupDraft.update({ where: { id: draft.id }, data: { status: "confirmed", fieldsJson: JSON.stringify(fields), resolvedAt: now, recordId: record.id } });
    await tx.customer.update({ where: { id: customer.id }, data: {
      lastCommunication: confirmedText(fields),
      lastFollowUpAt: now,
      ...(fields.nextAction ? { nextAction: fields.nextAction } : {})
    } });
    return { status: "confirmed", recordId: record.id };
  });
}
