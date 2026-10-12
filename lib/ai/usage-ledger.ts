import { AsyncLocalStorage } from "node:async_hooks";
import { prisma } from "@/lib/prisma";
import type { ProductionLLMUsage } from "@/lib/ai/production-llm-provider";
import { calculateAiCost } from "@/lib/ai/pricing";

export type AiUsageContext = {
  enterpriseId: string;
  memberId: string | null;
  memberName: string;
  memberRole: string;
  feature: string;
  operationSource: "enterprise" | "platform_impersonation";
  actualOperator: string;
  knowledgeUsed: boolean;
  knowledgeCount: number;
};

const storage = new AsyncLocalStorage<AiUsageContext>();

export function runWithAiUsageContext<T>(context: Omit<AiUsageContext, "knowledgeUsed" | "knowledgeCount">, operation: () => Promise<T>) {
  return storage.run({ ...context, knowledgeUsed: false, knowledgeCount: 0 }, operation);
}

export function markAiUsageKnowledge(count: number) {
  const context = storage.getStore();
  if (!context) return;
  context.knowledgeCount = Math.max(0, Math.trunc(count));
  context.knowledgeUsed = context.knowledgeCount > 0;
}

export async function recordAiProviderCall(input: {
  provider: string;
  model: string;
  status: string;
  usage: ProductionLLMUsage;
}) {
  const context = storage.getStore();
  if (!context) return;
  const tokensAvailable = Number.isInteger(input.usage.inputTokens)
    && Number.isInteger(input.usage.outputTokens)
    && Number.isInteger(input.usage.totalTokens);
  const cost = tokensAvailable
    ? calculateAiCost(input.provider, input.model, input.usage.inputTokens, input.usage.outputTokens)
    : null;
  await prisma.aiUsageEvent.create({ data: {
    enterpriseId: context.enterpriseId,
    memberId: context.memberId,
    memberName: context.memberName,
    memberRole: context.memberRole,
    feature: context.feature,
    provider: input.provider,
    model: input.model,
    inputTokens: tokensAvailable ? input.usage.inputTokens : null,
    outputTokens: tokensAvailable ? input.usage.outputTokens : null,
    totalTokens: tokensAvailable ? input.usage.totalTokens : null,
    tokenStatus: tokensAvailable ? "AVAILABLE" : "UNAVAILABLE",
    estimatedCost: cost?.estimatedCost,
    currency: cost?.currency,
    inputUnitPricePer1M: cost?.inputUnitPricePer1M,
    outputUnitPricePer1M: cost?.outputUnitPricePer1M,
    pricingEffectiveFrom: cost?.pricingEffectiveFrom,
    latencyMs: Math.max(0, Math.trunc(input.usage.latencyMs)),
    status: input.status,
    knowledgeUsed: context.knowledgeUsed,
    knowledgeCount: context.knowledgeCount,
    operationSource: context.operationSource,
    actualOperator: context.actualOperator
  } });
}
