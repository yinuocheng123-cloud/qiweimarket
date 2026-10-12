import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";
import { runWithAiUsageContext } from "@/lib/ai/usage-ledger";
import { organizeFollowupDraft } from "@/lib/sales/followup-draft";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireApplicationIdentity();
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const sourceText = typeof body?.sourceText === "string" ? body.sourceText.trim() : "";
    if (!sourceText || sourceText.length > 4000) throw new SalesFlowError("INVALID_INPUT", 400, "请输入最多4000字的本次沟通内容");
    const customer = await prisma.customer.findFirst({ where: { id, enterpriseId: actor.enterpriseId, businessPack: { enabled: true } }, select: { id: true, name: true, currentStageId: true, nextAction: true } });
    if (!customer) throw new SalesFlowError("CUSTOMER_NOT_FOUND", 404, "客户不存在或不属于当前企业");
    const stages = await prisma.stageOption.findMany({ where: { enterpriseId: actor.enterpriseId, enabled: true }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }], select: { id: true, label: true } });
    const draft = await runWithAiUsageContext({ enterpriseId: actor.enterpriseId, memberId: actor.userId, memberName: actor.userName, memberRole: actor.role, feature: "followup_draft", operationSource: "enterprise", actualOperator: actor.userId }, () => organizeFollowupDraft({ sourceText, customer: { name: customer.name, currentStageId: customer.currentStageId ?? "", nextAction: customer.nextAction }, stages }));
    return NextResponse.json({ draft }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) { return salesError(error); }
}
