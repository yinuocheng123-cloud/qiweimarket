import { requireWorkspacePageIdentity } from "@/lib/auth/workspace-page-identity";
import { WecomSalesWorkspace } from "./wecom-sales-workspace";
import type { SalesTab } from "@/lib/sales/conversation";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
export type SalesPageQuery = Promise<{ customerId?: string; businessPackId?: string; context?: string; wecomOauth?: string }>;
export async function WecomSalesPage({ tab, searchParams }: { tab: SalesTab; searchParams?: SalesPageQuery }) {
  const query = await searchParams;
  const identity = await requireWorkspacePageIdentity(`/wecom-sidebar/${tab === "followup" ? "action-log" : tab}`, query?.wecomOauth === "1");
  let initialCustomer: { id: string; name: string } | undefined;
  if (query?.context !== "unavailable" && (query?.customerId || query?.businessPackId)) {
    if (query.businessPackId && !await prisma.businessPack.findFirst({ where: { id: query.businessPackId, enterpriseId: identity.enterpriseId, enabled: true }, select: { id: true } })) notFound();
    if (query.customerId) {
      const customer = await prisma.customer.findFirst({ where: { id: query.customerId, enterpriseId: identity.enterpriseId, ...(query.businessPackId ? { businessPackId: query.businessPackId } : {}), businessPack: { enabled: true } }, select: { id: true, name: true } });
      if (!customer) notFound();
      initialCustomer = customer;
    }
  }
  return <WecomSalesWorkspace initialTab={tab} enterpriseName={identity.enterpriseName} initialCustomer={initialCustomer} />;
}
