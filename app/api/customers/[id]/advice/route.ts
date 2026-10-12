import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { generateCustomerAiAdvice, type CustomerAiAdvice } from "@/lib/customer-ai-advice";
import { readCustomerProfile } from "@/lib/customer-operations";
import { markAiUsageKnowledge, runWithAiUsageContext } from "@/lib/ai/usage-ledger";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";

export const dynamic = "force-dynamic";

const CACHE_LIMIT = 500;
const adviceCache = new Map<string, CustomerAiAdvice>();
const inflight = new Map<string, Promise<CustomerAiAdvice>>();

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}

function cacheResult(key: string, value: CustomerAiAdvice) {
  adviceCache.delete(key);
  adviceCache.set(key, value);
  while (adviceCache.size > CACHE_LIMIT) adviceCache.delete(adviceCache.keys().next().value as string);
  return value;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const identity = await requireApplicationIdentity();
    const { id } = await context.params;
    if (!id || id.length > 128) throw new SalesFlowError("INVALID_INPUT", 400, "客户标识无效");
    const body = await request.json().catch(() => ({}));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new SalesFlowError("INVALID_INPUT", 400, "请求内容无效");
    const refresh = body.refresh === true;
    const profile = await readCustomerProfile(identity.enterpriseId, id);
    const key = `${identity.enterpriseId}:${id}:${profile.adviceFingerprint}`;
    if (!refresh) {
      const cached = adviceCache.get(key);
      if (cached) return noStore(NextResponse.json(cached));
      const pending = inflight.get(key);
      if (pending) return noStore(NextResponse.json(await pending));
    }

    const operation = runWithAiUsageContext({
      enterpriseId: identity.enterpriseId,
      memberId: identity.userId,
      memberName: identity.userName,
      memberRole: identity.role,
      feature: "customer_active_advice",
      operationSource: "enterprise",
      actualOperator: identity.userEmail
    }, async () => {
      markAiUsageKnowledge(profile.ruleAdvice.weapons.length);
      return generateCustomerAiAdvice({
        context: {
          customerId: profile.customer.id,
          businessPackId: profile.customer.businessPackId,
          customerName: profile.customer.name,
          stageCode: profile.customer.currentStage?.value ?? profile.customer.legacyStage,
          stageLabel: profile.customer.currentStage?.label ?? profile.customer.legacyStage,
          coreNeed: profile.customer.coreNeed,
          obstacle: profile.customer.obstacle,
          stakeholderRead: profile.customer.stakeholderRead,
          lastCommunication: profile.customer.lastCommunication,
          risk: profile.customer.risk,
          opportunity: profile.customer.opportunity,
          nextAction: profile.customer.nextAction,
          latestExecution: profile.latestExecution
            ? [profile.latestExecution.actionTaken, profile.latestExecution.summary, profile.latestExecution.nextAction].filter(Boolean).join("；")
            : ""
        },
        recommendation: profile.recommendation
      });
    });
    if (!refresh) inflight.set(key, operation);
    try {
      const result = cacheResult(key, await operation);
      return noStore(NextResponse.json(result));
    } finally {
      if (!refresh) inflight.delete(key);
    }
  } catch (error) {
    return noStore(salesError(error));
  }
}
