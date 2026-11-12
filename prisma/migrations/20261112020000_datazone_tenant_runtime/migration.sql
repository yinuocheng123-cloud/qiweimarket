-- Add-only; no changes to existing tenants, users, grants or credentials.
CREATE TABLE "WecomDataZoneRuntime" (
  "suiteId" TEXT NOT NULL, "corpId" TEXT NOT NULL, "enterpriseId" TEXT NOT NULL, "agentId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'awaiting_provider', "initialKeyAllowed" BOOLEAN NOT NULL DEFAULT false,
  "providerConfigHash" TEXT, "configCiphertext" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WecomDataZoneRuntime_pkey" PRIMARY KEY ("suiteId", "corpId"),
  CONSTRAINT "WecomDataZoneRuntime_auth_fkey" FOREIGN KEY ("suiteId", "corpId", "enterpriseId") REFERENCES "WecomAuthorization"("suiteId", "corpId", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "WecomDataZoneRuntime_enterpriseId_idx" ON "WecomDataZoneRuntime"("enterpriseId");

CREATE UNIQUE INDEX "WecomDataZoneRuntime_suiteId_corpId_enterpriseId_key" ON "WecomDataZoneRuntime"("suiteId", "corpId", "enterpriseId");
