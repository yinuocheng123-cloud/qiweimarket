import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";
import { MEMORY_TYPES, stableKey } from "@/lib/conversation-analysis";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";
import { salesRequest } from "@/lib/sales/request";

async function ownedCustomer(identity: Awaited<ReturnType<typeof requireApplicationIdentity>>, customerId: string) {
  const customer = await prisma.customer.findFirst({
    where: {
      id: customerId,
      enterpriseId: identity.enterpriseId,
      ...(identity.role === "sales" ? { OR: [{ createdByUserId: identity.userId }, { conversations: { some: { ownerUserId: identity.userId } } }] } : {})
    },
    select: { id: true }
  });
  if (!customer) throw new SalesFlowError("NOT_FOUND", 404, "客户不存在或不可访问");
  return customer;
}

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const identity = await requireApplicationIdentity(); const { id } = await context.params; await ownedCustomer(identity, id);
    const memories = await prisma.customerMemory.findMany({ where: { enterpriseId: identity.enterpriseId, customerId: id }, orderBy: { lastSeenAt: "desc" }, take: 100 });
    return NextResponse.json({ memories }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return salesError(error); }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const identity = await requireApplicationIdentity(); const { id } = await context.params; await ownedCustomer(identity, id); const body = await salesRequest(request);
    const memoryType = String(body.memoryType || "OTHER"); const content = String(body.content || "").trim().slice(0, 500); const status = body.status === "INACTIVE" ? "INACTIVE" : "ACTIVE";
    if (!MEMORY_TYPES.includes(memoryType as typeof MEMORY_TYPES[number]) || !content) throw new SalesFlowError("INVALID_INPUT", 400, "客户记忆内容无效");
    const duplicateKey = stableKey(`${memoryType}:${content}`);
    const memory = await prisma.customerMemory.upsert({ where: { enterpriseId_customerId_duplicateKey: { enterpriseId: identity.enterpriseId, customerId: id, duplicateKey } }, create: { enterpriseId: identity.enterpriseId, customerId: id, memoryType, content, source: "MANUAL", confidence: 1, duplicateKey, status }, update: { content, status, confidence: 1, lastSeenAt: new Date() } });
    return NextResponse.json({ memory }, { status: 201 });
  } catch (error) { return salesError(error); }
}
