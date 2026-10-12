-- AI usage accounting begins with this release. Existing calls are not backfilled.
CREATE TABLE "AiUsageEvent" (
    "id" TEXT NOT NULL,
    "enterpriseId" TEXT NOT NULL,
    "memberId" TEXT,
    "memberName" TEXT,
    "memberRole" TEXT,
    "feature" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "totalTokens" INTEGER,
    "tokenStatus" TEXT NOT NULL,
    "estimatedCost" DECIMAL(18,8),
    "currency" TEXT,
    "inputUnitPricePer1M" DECIMAL(18,6),
    "outputUnitPricePer1M" DECIMAL(18,6),
    "pricingEffectiveFrom" TIMESTAMP(3),
    "latencyMs" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "knowledgeUsed" BOOLEAN NOT NULL DEFAULT false,
    "knowledgeCount" INTEGER NOT NULL DEFAULT 0,
    "operationSource" TEXT NOT NULL,
    "actualOperator" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiUsageEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AiUsageEvent_enterpriseId_createdAt_idx" ON "AiUsageEvent"("enterpriseId", "createdAt");
CREATE INDEX "AiUsageEvent_enterpriseId_memberId_createdAt_idx" ON "AiUsageEvent"("enterpriseId", "memberId", "createdAt");
CREATE INDEX "AiUsageEvent_enterpriseId_feature_createdAt_idx" ON "AiUsageEvent"("enterpriseId", "feature", "createdAt");

ALTER TABLE "AiUsageEvent" ADD CONSTRAINT "AiUsageEvent_enterpriseId_fkey"
FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
