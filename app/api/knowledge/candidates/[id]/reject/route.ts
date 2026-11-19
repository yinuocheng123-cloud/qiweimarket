import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";

export async function POST(_: Request, context: { params: Promise<{ id: string }> }) {
  try { const identity = await requireApplicationIdentity(); if (identity.role !== "admin") throw new SalesFlowError("MEMBER_FORBIDDEN", 403, "仅企业管理员可审核知识候选"); const { id } = await context.params; const result = await prisma.knowledgeCandidate.updateMany({ where: { id, enterpriseId: identity.enterpriseId, candidateType: { not: "CHAMPION_PLAYBOOK" }, status: "PENDING" }, data: { status: "REJECTED", reviewedAt: new Date(), reviewedBy: identity.userId } }); if (!result.count) throw new SalesFlowError("NOT_FOUND", 404, "知识候选不存在或已处理"); return NextResponse.json({ rejected: true }); }
  catch (error) { return salesError(error); }
}
