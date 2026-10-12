CREATE TABLE "UnifiedUser" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "authVersion" INTEGER NOT NULL DEFAULT 0,
  "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
  "temporaryCredentialExpiresAt" TIMESTAMP(3),
  "lastLoginAt" TIMESTAMP(3),
  "accountPurpose" TEXT NOT NULL DEFAULT 'formal',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UnifiedUser_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UnifiedUser_email_key" ON "UnifiedUser"("email");
CREATE INDEX "UnifiedUser_enabled_createdAt_idx" ON "UnifiedUser"("enabled", "createdAt");

ALTER TABLE "User" ADD COLUMN "identityId" TEXT;
ALTER TABLE "PlatformAdmin" ADD COLUMN "identityId" TEXT;

INSERT INTO "UnifiedUser" ("id", "email", "name", "passwordHash", "enabled", "authVersion", "mustChangePassword", "accountPurpose", "createdAt", "updatedAt")
SELECT 'uid_' || md5(lower(trim(u."email"))), lower(trim(u."email")), u."name", COALESCE(u."passwordHash", 'legacy-environment-credential-pending'), u."enabled", u."authVersion", false,
       CASE WHEN lower(u."email") LIKE '%@marketclaw.local' THEN 'test' ELSE 'formal' END,
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "User" u
ON CONFLICT ("email") DO NOTHING;

INSERT INTO "UnifiedUser" ("id", "email", "name", "passwordHash", "enabled", "authVersion", "mustChangePassword", "accountPurpose", "createdAt", "updatedAt")
SELECT 'uid_' || md5(lower(trim(p."email"))), lower(trim(p."email")), p."name", p."passwordHash", p."enabled", 0, false,
       CASE WHEN lower(p."email") LIKE '%@marketclaw.local' THEN 'test' ELSE 'formal' END,
       p."createdAt", p."updatedAt"
FROM "PlatformAdmin" p
ON CONFLICT ("email") DO NOTHING;

UPDATE "User" u SET "identityId" = i."id" FROM "UnifiedUser" i WHERE lower(trim(u."email")) = i."email";
UPDATE "PlatformAdmin" p SET "identityId" = i."id" FROM "UnifiedUser" i WHERE lower(trim(p."email")) = i."email";

CREATE INDEX "User_identityId_idx" ON "User"("identityId");
CREATE UNIQUE INDEX "PlatformAdmin_identityId_key" ON "PlatformAdmin"("identityId");
ALTER TABLE "User" ADD CONSTRAINT "User_identityId_fkey" FOREIGN KEY ("identityId") REFERENCES "UnifiedUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PlatformAdmin" ADD CONSTRAINT "PlatformAdmin_identityId_fkey" FOREIGN KEY ("identityId") REFERENCES "UnifiedUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "AccountAuditEvent" (
  "id" TEXT NOT NULL,
  "actorIdentityId" TEXT,
  "targetIdentityId" TEXT,
  "enterpriseId" TEXT,
  "action" TEXT NOT NULL,
  "outcome" TEXT NOT NULL,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AccountAuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AccountAuditEvent_targetIdentityId_createdAt_idx" ON "AccountAuditEvent"("targetIdentityId", "createdAt");
CREATE INDEX "AccountAuditEvent_actorIdentityId_createdAt_idx" ON "AccountAuditEvent"("actorIdentityId", "createdAt");
CREATE INDEX "AccountAuditEvent_enterpriseId_createdAt_idx" ON "AccountAuditEvent"("enterpriseId", "createdAt");
CREATE INDEX "AccountAuditEvent_action_createdAt_idx" ON "AccountAuditEvent"("action", "createdAt");
ALTER TABLE "AccountAuditEvent" ADD CONSTRAINT "AccountAuditEvent_actorIdentityId_fkey" FOREIGN KEY ("actorIdentityId") REFERENCES "UnifiedUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AccountAuditEvent" ADD CONSTRAINT "AccountAuditEvent_targetIdentityId_fkey" FOREIGN KEY ("targetIdentityId") REFERENCES "UnifiedUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
