import { salesRequest } from "@/lib/sales/request";
import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { followupHistory, resolveFollowup, stageFollowup, salesCustomer } from "@/lib/sales/followup-store";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const actor = await requireApplicationIdentity();
    const customerId = new URL(request.url).searchParams.get("customerId") || "";
    const [customer, history] = await Promise.all([salesCustomer(actor, customerId), followupHistory(actor, customerId)]);
    return NextResponse.json({ customer: {
      id: customer.id,
      name: customer.name,
      stage: customer.stage,
      stageLabel: customer.currentStage?.label ?? "阶段待确认",
      currentStageId: customer.currentStage?.id ?? "",
      coreNeed: customer.coreNeed,
      nextAction: customer.nextAction,
      nextFollowUpAt: customer.nextFollowUpAt?.toISOString() ?? "",
      lastFollowUpAt: customer.lastFollowUpAt?.toISOString() ?? ""
    }, ...history }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return salesError(error); }
}
export async function POST(request: Request) {
  try {
    const actor = await requireApplicationIdentity();
    const body = await salesRequest(request);
    if (typeof body?.customerId !== "string") throw new SalesFlowError("INVALID_INPUT", 400, "请选择有效客户");
    if (body.action === "stage" && typeof body.sourceText === "string") return NextResponse.json(await stageFollowup(actor, body.customerId, body.sourceText));
    if ((body.action === "confirm" || body.action === "ignore") && typeof body.id === "string") return NextResponse.json(await resolveFollowup(actor, { id: body.id, customerId: body.customerId, action: body.action, fields: body.fields }));
    throw new SalesFlowError("INVALID_INPUT", 400, "跟进操作无效");
  } catch (error) { return salesError(error); }
}
