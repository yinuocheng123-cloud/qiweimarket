import { salesRequest } from "@/lib/sales/request";
import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";
import { externalCustomerContext } from "@/lib/sales/customer-context";
import { recordVerifiedCustomerContext } from "@/lib/sales/context-diagnostics";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const identity = await requireApplicationIdentity();
    const customers = await prisma.customer.findMany({ where: { enterpriseId: identity.enterpriseId, businessPack: { enabled: true } }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 300 });
    return NextResponse.json({ customers }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return salesError(error); }
}
export async function POST(request: Request) {
  try {
    const identity = await requireApplicationIdentity();
    const body = await salesRequest(request);
    if (typeof body?.externalUserId !== "string" || (body.action !== "resolve" && body.action !== "create")) throw new SalesFlowError("INVALID_INPUT", 400, "请求无效");
    const context = await externalCustomerContext(identity, body.externalUserId, body.action === "create");
    recordVerifiedCustomerContext(identity, body.action, context);
    return NextResponse.json(context, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return salesError(error); }
}
