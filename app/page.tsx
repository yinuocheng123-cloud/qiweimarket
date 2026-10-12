import { BattleConsole } from "@/components/battle-console";
import { resolveBattleContext } from "@/lib/battle-store";
import { requireWorkspacePageIdentity } from "@/lib/auth/workspace-page-identity";
import { notFound, redirect } from "next/navigation";
import { readTodayBattle } from "@/lib/today-battle";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams?: Promise<{ businessPackId?: string; customerId?: string; module?: string; context?: string }> }) {
  const query = await searchParams;
  const identity = await requireWorkspacePageIdentity("/");
  const safeContextUnavailable = query?.context === "unavailable";
  const [context, todayBattle] = await Promise.all([
    resolveBattleContext({ enterpriseId: identity.enterpriseId, businessPackId: safeContextUnavailable ? undefined : query?.businessPackId, customerId: safeContextUnavailable ? undefined : query?.customerId, autoSelectSingleCustomer: false, recordLimit: query?.customerId ? undefined : 20 }),
    query?.customerId ? Promise.resolve(null) : readTodayBattle(identity.enterpriseId)
  ]);
  if (!safeContextUnavailable && context.failure) notFound();
  const renderedFailure = safeContextUnavailable ? "invalid_business_pack" : context.failure;
  const requestedBusinessPackId = query?.businessPackId?.trim() || "";
  const requestedCustomerId = query?.customerId?.trim() || "";
  if (!safeContextUnavailable && !context.failure && context.resolvedCustomerId && (requestedBusinessPackId !== context.resolvedBusinessPackId || requestedCustomerId !== context.resolvedCustomerId)) {
    const params = new URLSearchParams();
    params.set("businessPackId", context.resolvedBusinessPackId);
    if (context.resolvedCustomerId) params.set("customerId", context.resolvedCustomerId);
    if (query?.module) params.set("module", query.module);
    redirect(`/?${params.toString()}`);
  }
  return <BattleConsole initialModule={query?.module} initialState={context.state} initialCustomerId={renderedFailure ? "" : context.resolvedCustomerId} contextFailure={renderedFailure} autoSelectSingleCustomer={false} initialTodayBattle={todayBattle} />;
}
