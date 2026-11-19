import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const identity = await requireApplicationIdentity();
    if (identity.role !== "admin") throw new SalesFlowError("MEMBER_FORBIDDEN", 403, "仅企业管理员可查看知识候选");
    const candidates = await prisma.knowledgeCandidate.findMany({ where: { enterpriseId: identity.enterpriseId, candidateType: { not: "CHAMPION_PLAYBOOK" } }, orderBy: { createdAt: "desc" }, take: 200 });
    return NextResponse.json({ candidates }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return salesError(error); }
}
