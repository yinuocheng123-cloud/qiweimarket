import { BattleConsole } from "@/components/battle-console";
import { resolveBattleContext } from "@/lib/battle-store";
import { requireCustomerSandboxIdentity } from "@/lib/auth/customer-sandbox-identity";
import { notFound, redirect } from "next/navigation";
export const dynamic = "force-dynamic";
export default async function CustomerSandboxPage({ searchParams }: { searchParams?: Promise<{ businessPackId?: string; customerId?: string; context?: string }> }) {
  const query = await searchParams;
  const identity = await requireCustomerSandboxIdentity();
  const safeContextUnavailable = query?.context === "unavailable";
  const context = await resolveBattleContext({ enterpriseId: identity.enterpriseId, businessPackId: safeContextUnavailable ? undefined : query?.businessPackId, customerId: safeContextUnavailable ? undefined : query?.customerId, autoSelectSingleCustomer: false });
  if (!safeContextUnavailable && context.failure) notFound();
  const renderedFailure = safeContextUnavailable ? "invalid_business_pack" : context.failure;
  if (!safeContextUnavailable && !context.failure && context.resolvedCustomerId && (query?.businessPackId !== context.resolvedBusinessPackId || query?.customerId !== context.resolvedCustomerId)) redirect(`/wecom-sidebar/customer-sandbox?businessPackId=${encodeURIComponent(context.resolvedBusinessPackId)}&customerId=${encodeURIComponent(context.resolvedCustomerId)}`);
  return <BattleConsole initialModule="customer" initialState={context.state} channel="wecom" customerSandboxFocus initialCustomerId={renderedFailure ? "" : context.resolvedCustomerId} contextFailure={renderedFailure} autoSelectSingleCustomer={false} />;
}
