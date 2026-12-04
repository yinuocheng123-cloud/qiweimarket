import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";
import { currentConversationReply } from "@/lib/sales/current-conversation-reply";
import { salesRequest } from "@/lib/sales/request";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const actor = await requireApplicationIdentity();
    const body = await salesRequest(request);
    if (typeof body?.customerId !== "string" || typeof body?.externalUserId !== "string" || (body.regenerate !== undefined && typeof body.regenerate !== "boolean") || (body.observeOnly !== undefined && typeof body.observeOnly !== "boolean")) {
      throw new SalesFlowError("INVALID_INPUT", 400, "请求无效");
    }
    const result = await currentConversationReply(actor, body, request.signal);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return salesError(error); }
}
