CREATE TABLE "SalesFollowupDraft" (
  "id" TEXT NOT NULL,
  "enterpriseId" TEXT NOT NULL,
  "businessPackId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "sourceHash" TEXT NOT NULL,
  "sourceText" TEXT NOT NULL,
  "fieldsJson" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "recordId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMP(3),
  CONSTRAINT "SalesFollowupDraft_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SalesFollowupDraft_status_check" CHECK ("status" IN ('pending', 'ignored', 'confirmed')),
  CONSTRAINT "SalesFollowupDraft_resolution_check" CHECK (
    ("status" = 'pending' AND "resolvedAt" IS NULL AND "recordId" IS NULL) OR
    ("status" = 'ignored' AND "resolvedAt" IS NOT NULL AND "recordId" IS NULL) OR
    ("status" = 'confirmed' AND "resolvedAt" IS NOT NULL AND "recordId" IS NOT NULL)
  )
);
CREATE UNIQUE INDEX "SalesFollowupDraft_recordId_key" ON "SalesFollowupDraft"("recordId");
CREATE UNIQUE INDEX "SalesFollowupDraft_userId_customerId_sourceHash_key" ON "SalesFollowupDraft"("userId", "customerId", "sourceHash");
CREATE INDEX "SalesFollowupDraft_enterpriseId_customerId_status_idx" ON "SalesFollowupDraft"("enterpriseId", "customerId", "status");
ALTER TABLE "SalesFollowupDraft" ADD CONSTRAINT "SalesFollowupDraft_customerId_businessPackId_fkey" FOREIGN KEY ("customerId", "businessPackId") REFERENCES "Customer"("id", "businessPackId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "SalesFollowupDraft" ADD CONSTRAINT "SalesFollowupDraft_businessPackId_enterpriseId_fkey" FOREIGN KEY ("businessPackId", "enterpriseId") REFERENCES "BusinessPack"("id", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "SalesFollowupDraft" ADD CONSTRAINT "SalesFollowupDraft_userId_enterpriseId_fkey" FOREIGN KEY ("userId", "enterpriseId") REFERENCES "User"("id", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "SalesFollowupDraft" ADD CONSTRAINT "SalesFollowupDraft_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "BattleRecord"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
