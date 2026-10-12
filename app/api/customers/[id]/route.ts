import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { parseCustomerProfileInput, readCustomerProfile, updateCustomerProfile, updateLegacyCustomerSummary } from "@/lib/customer-operations";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";

export const dynamic = "force-dynamic";

const FIELD_LIMIT = 2_000;

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}

function field(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, FIELD_LIMIT) : null;
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const identity = await requireApplicationIdentity();
    const { id } = await context.params;
    if (!id || id.length > 128) throw new SalesFlowError("INVALID_INPUT", 400, "客户标识无效");
    return noStore(NextResponse.json(await readCustomerProfile(identity.enterpriseId, id)));
  } catch (error) {
    return noStore(salesError(error));
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const identity = await requireApplicationIdentity();
    const { id } = await context.params;
    if (!id || id.length > 128) throw new SalesFlowError("INVALID_INPUT", 400, "客户标识无效");
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") throw new SalesFlowError("INVALID_INPUT", 400, "请求内容无效");
    if (body.action === "update_profile") {
      return noStore(NextResponse.json(await updateCustomerProfile(identity.enterpriseId, id, parseCustomerProfileInput(body.profile))));
    }
    const facts = field(body.facts);
    const needs = field(body.needs);
    const risk = field(body.risk);
    const commitments = field(body.commitments);
    if ([facts, needs, risk, commitments].some(value => value === null)) {
      throw new SalesFlowError("INVALID_INPUT", 400, "客户情况内容格式无效");
    }
    const result = await updateLegacyCustomerSummary(identity.enterpriseId, id, {
      facts: facts ?? "",
      needs: needs ?? "",
      risk: risk ?? "",
      commitments: commitments ?? ""
    });
    return noStore(NextResponse.json({ customer: {
      id: result.customer.id,
      businessPackId: result.customer.businessPackId,
      lastCommunication: result.customer.lastCommunication,
      coreNeed: result.customer.coreNeed,
      risk: result.customer.risk,
      nextAction: result.customer.nextAction
    } }));
  } catch (error) {
    return noStore(salesError(error));
  }
}
