-- Platform administrators remain separate from enterprise users. These tables
-- record a bounded tenant-management context and its non-sensitive audit trail.
CREATE TABLE "PlatformImpersonationSession" (
    "id" TEXT NOT NULL,
    "platformAdminId" TEXT NOT NULL,
    "enterpriseId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "PlatformImpersonationSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PlatformImpersonationAudit" (
    "id" TEXT NOT NULL,
    "impersonationId" TEXT NOT NULL,
    "platformAdminId" TEXT NOT NULL,
    "enterpriseId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformImpersonationAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlatformImpersonationSession_platformAdminId_startedAt_idx" ON "PlatformImpersonationSession"("platformAdminId", "startedAt");
CREATE INDEX "PlatformImpersonationSession_enterpriseId_startedAt_idx" ON "PlatformImpersonationSession"("enterpriseId", "startedAt");
CREATE INDEX "PlatformImpersonationSession_endedAt_idx" ON "PlatformImpersonationSession"("endedAt");
CREATE INDEX "PlatformImpersonationAudit_impersonationId_occurredAt_idx" ON "PlatformImpersonationAudit"("impersonationId", "occurredAt");
CREATE INDEX "PlatformImpersonationAudit_platformAdminId_occurredAt_idx" ON "PlatformImpersonationAudit"("platformAdminId", "occurredAt");
CREATE INDEX "PlatformImpersonationAudit_enterpriseId_occurredAt_idx" ON "PlatformImpersonationAudit"("enterpriseId", "occurredAt");

ALTER TABLE "PlatformImpersonationSession" ADD CONSTRAINT "PlatformImpersonationSession_platformAdminId_fkey" FOREIGN KEY ("platformAdminId") REFERENCES "PlatformAdmin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PlatformImpersonationSession" ADD CONSTRAINT "PlatformImpersonationSession_enterpriseId_fkey" FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PlatformImpersonationAudit" ADD CONSTRAINT "PlatformImpersonationAudit_impersonationId_fkey" FOREIGN KEY ("impersonationId") REFERENCES "PlatformImpersonationSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PlatformImpersonationAudit" ADD CONSTRAINT "PlatformImpersonationAudit_platformAdminId_fkey" FOREIGN KEY ("platformAdminId") REFERENCES "PlatformAdmin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PlatformImpersonationAudit" ADD CONSTRAINT "PlatformImpersonationAudit_enterpriseId_fkey" FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
