import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { adoptCustomerAdvice, parseAdviceAdoptionInput, readCustomerProfile } from "@/lib/customer-operations";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const identity = await requireApplicationIdentity();
    const { id } = await context.params;
    if (!id || id.length > 128) throw new SalesFlowError("INVALID_INPUT", 400, "客户标识无效");
    const input = parseAdviceAdoptionInput(await request.json().catch(() => null));
    const profile = await readCustomerProfile(identity.enterpriseId, id);
    const result = await adoptCustomerAdvice(identity, id, input, profile.ruleAdvice, profile.customer);
    return NextResponse.json(result, { status: 201, headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    return salesError(error);
  }
}
