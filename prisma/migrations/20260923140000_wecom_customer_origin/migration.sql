-- Additive provenance only. Existing rows remain unknown, never assigned invented owners/dates.
ALTER TABLE "Customer" ADD COLUMN "source" TEXT,
  ADD COLUMN "createdAt" TIMESTAMP(3),
  ADD COLUMN "createdByUserId" TEXT;
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_createdByUserId_enterpriseId_fkey"
  FOREIGN KEY ("createdByUserId", "enterpriseId") REFERENCES "User"("id", "enterpriseId")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
