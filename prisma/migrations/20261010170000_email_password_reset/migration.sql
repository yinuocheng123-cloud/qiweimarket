-- Additive, hashed, expiring password-reset requests for existing UnifiedUser identities.
-- Raw reset tokens are never stored and no existing account or business row is rewritten.
CREATE TABLE "PasswordResetRequest" (
    "id" TEXT NOT NULL,
    "identityId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PasswordResetRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PasswordResetRequest_tokenHash_key" ON "PasswordResetRequest"("tokenHash");
CREATE INDEX "PasswordResetRequest_identityId_createdAt_idx" ON "PasswordResetRequest"("identityId", "createdAt");
CREATE INDEX "PasswordResetRequest_expiresAt_usedAt_idx" ON "PasswordResetRequest"("expiresAt", "usedAt");

ALTER TABLE "PasswordResetRequest" ADD CONSTRAINT "PasswordResetRequest_identityId_fkey" FOREIGN KEY ("identityId") REFERENCES "UnifiedUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
