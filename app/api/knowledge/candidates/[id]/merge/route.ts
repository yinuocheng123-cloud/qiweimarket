import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";
import { salesRequest } from "@/lib/sales/request";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try { const identity = await requireApplicationIdentity(); if (identity.role !== "admin") throw new SalesFlowError("MEMBER_FORBIDDEN", 403, "仅企业管理员可审核知识候选"); const body = await salesRequest(request); const targetId = String(body.targetId || ""); const { id } = await context.params; if (!targetId || targetId === id) throw new SalesFlowError("INVALID_INPUT", 400, "请选择同企业的合并目标"); const [source, target] = await Promise.all([prisma.knowledgeCandidate.findFirst({ where: { id, enterpriseId: identity.enterpriseId, candidateType: { not: "CHAMPION_PLAYBOOK" }, status: "PENDING" } }), prisma.knowledgeCandidate.findFirst({ where: { id: targetId, enterpriseId: identity.enterpriseId, candidateType: { not: "CHAMPION_PLAYBOOK" } } })]); if (!source || !target) throw new SalesFlowError("NOT_FOUND", 404, "合并候选不存在或不可访问"); await prisma.knowledgeCandidate.update({ where: { id: source.id }, data: { status: "MERGED", mergedIntoId: target.id, reviewedAt: new Date(), reviewedBy: identity.userId } }); return NextResponse.json({ merged: true, targetId: target.id }); }
  catch (error) { return salesError(error); }
}
