-- Additive, one-time server-side authorization intents for binding WeCom to an existing tenant.
-- Existing authorizations, enterprises, users, and business data are not rewritten.
CREATE TABLE "WecomTenantBindingIntent" (
    "stateHash" TEXT NOT NULL,
    "suiteId" TEXT NOT NULL,
    "enterpriseId" TEXT NOT NULL,
    "platformAdminId" TEXT NOT NULL,
    "impersonationId" TEXT NOT NULL,
    "claimedAuthCodeHash" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "claimedAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "outcome" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WecomTenantBindingIntent_pkey" PRIMARY KEY ("stateHash")
);

CREATE UNIQUE INDEX "WecomTenantBindingIntent_claimedAuthCodeHash_key" ON "WecomTenantBindingIntent"("claimedAuthCodeHash");
CREATE INDEX "WecomTenantBindingIntent_enterpriseId_createdAt_idx" ON "WecomTenantBindingIntent"("enterpriseId", "createdAt");
CREATE INDEX "WecomTenantBindingIntent_expiresAt_consumedAt_idx" ON "WecomTenantBindingIntent"("expiresAt", "consumedAt");
CREATE INDEX "WecomTenantBindingIntent_impersonationId_createdAt_idx" ON "WecomTenantBindingIntent"("impersonationId", "createdAt");

ALTER TABLE "WecomTenantBindingIntent" ADD CONSTRAINT "WecomTenantBindingIntent_suiteId_fkey" FOREIGN KEY ("suiteId") REFERENCES "WecomSuiteCredential"("suiteId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WecomTenantBindingIntent" ADD CONSTRAINT "WecomTenantBindingIntent_enterpriseId_fkey" FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WecomTenantBindingIntent" ADD CONSTRAINT "WecomTenantBindingIntent_platformAdminId_fkey" FOREIGN KEY ("platformAdminId") REFERENCES "PlatformAdmin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WecomTenantBindingIntent" ADD CONSTRAINT "WecomTenantBindingIntent_impersonationId_fkey" FOREIGN KEY ("impersonationId") REFERENCES "PlatformImpersonationSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
