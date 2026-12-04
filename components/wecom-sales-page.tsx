import { requireWorkspacePageIdentity } from "@/lib/auth/workspace-page-identity";
import { WecomSalesWorkspace } from "./wecom-sales-workspace";
import type { SalesTab } from "@/lib/sales/conversation";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { wecomOAuthDestination, type WecomOAuthTarget } from "@/lib/wecom/oauth-entry";
export type SalesPageQuery = Promise<{ customerId?: string; businessPackId?: string; context?: string; wecomOauth?: string }>;
// Same rule as proxy.ts: exactly one explicitly manual, non-empty customer. A repeated
// parameter arrives as an array at runtime and does not count.
function manualSelection(query: Awaited<SalesPageQuery> | undefined) {
  const customerId: unknown = query?.customerId;
  return query?.context === "manual" && typeof customerId === "string" && customerId.trim() !== "";
}
// entryTarget is a fixed allowlisted constant set by the route file, never by the query.
// It keeps identity recovery on the route's own path when the tab is shared.
export async function WecomSalesPage({ tab, entryTarget, searchParams }: { tab: SalesTab; entryTarget?: WecomOAuthTarget; searchParams?: SalesPageQuery }) {
  const query = await searchParams;
  // A manually selected sandbox customer cannot survive OAuth. If the signed session's
  // identity is rejected, recover on the fixed reselect page rather than the bare sandbox,
  // whose native WeCom customer could be mistaken for the selected one. Only this fixed
  // constant leaves the page; the customer id is used solely for the lookup below.
  const recoveryTarget: WecomOAuthTarget | undefined = entryTarget === "customer-sandbox" && manualSelection(query) ? "customer-sandbox-reselect" : undefined;
  const identity = await requireWorkspacePageIdentity(entryTarget ? wecomOAuthDestination(entryTarget) : `/wecom-sidebar/${tab === "followup" ? "action-log" : tab}`, query?.wecomOauth === "1", recoveryTarget);
  let initialCustomer: { id: string; name: string } | undefined;
  if (query?.context !== "unavailable" && (query?.customerId || query?.businessPackId)) {
    if (query.businessPackId && !await prisma.businessPack.findFirst({ where: { id: query.businessPackId, enterpriseId: identity.enterpriseId, enabled: true }, select: { id: true } })) notFound();
    if (query.customerId) {
      const customer = await prisma.customer.findFirst({ where: { id: query.customerId, enterpriseId: identity.enterpriseId, ...(query.businessPackId ? { businessPackId: query.businessPackId } : {}), businessPack: { enabled: true } }, select: { id: true, name: true } });
      if (!customer) notFound();
      initialCustomer = customer;
    }
  }
  return <WecomSalesWorkspace initialTab={tab} enterpriseName={identity.enterpriseName} memberId={identity.userId} initialCustomer={initialCustomer} initialManual={query?.context === "manual"} />;
}
