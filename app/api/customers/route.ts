import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { createCustomer } from "@/lib/customer-operations";
import { prisma } from "@/lib/prisma";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";

export const dynamic = "force-dynamic";

function text(value: unknown, maximum: number) {
  return typeof value === "string" ? value.trim().slice(0, maximum) : "";
}

export async function GET() {
  try {
    const identity = await requireApplicationIdentity();
    const customers = await prisma.customer.findMany({
      where: { enterpriseId: identity.enterpriseId, businessPack: { enabled: true } },
      include: {
        currentStage: { select: { id: true, value: true, label: true, enabled: true } },
        tagAssignments: { include: { tag: { select: { id: true, name: true, enabled: true } } } }
      },
      orderBy: [{ lastFollowUpAt: "desc" }, { name: "asc" }],
      take: 300
    });
    return NextResponse.json({ customers: customers.map(customer => ({
      id: customer.id,
      name: customer.name,
      contact: customer.contact,
      currentStage: customer.currentStage,
      tags: customer.tagAssignments.map(item => item.tag).sort((a, b) => a.name.localeCompare(b.name, "zh-CN")),
      nextAction: customer.nextAction,
      nextFollowUpAt: customer.nextFollowUpAt?.toISOString() ?? "",
      lastFollowUpAt: customer.lastFollowUpAt?.toISOString() ?? ""
    })) }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    return salesError(error);
  }
}

export async function POST(request: Request) {
  try {
    const identity = await requireApplicationIdentity();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") throw new SalesFlowError("INVALID_INPUT", 400, "请求内容无效");
    const name = text(body.name, 120);
    const contact = text(body.contact, 120);
    const customerSource = text(body.customerSource, 32);
    const currentConcern = text(body.currentConcern, 1_000);
    const wecomExternalUserId = text(body.wecomExternalUserId, 128);
    if (!name) throw new SalesFlowError("INVALID_INPUT", 400, "请填写客户名称");
    if (wecomExternalUserId && !/^[A-Za-z0-9_@.-]+$/.test(wecomExternalUserId)) {
      throw new SalesFlowError("INVALID_INPUT", 400, "当前企微客户上下文无效");
    }
    if (customerSource && !["exhibition", "phone", "referral", "existing", "other"].includes(customerSource)) throw new SalesFlowError("INVALID_INPUT", 400, "客户来源无效");
    const customer = await createCustomer(identity, { name, contact, customerSource, currentConcern, wecomExternalUserId });
    return NextResponse.json({ customer }, { status: 201 });
  } catch (error) {
    return salesError(error);
  }
}
