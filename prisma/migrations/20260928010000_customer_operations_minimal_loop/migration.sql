-- Additive customer-operation links only. Existing stages, tags and records remain unchanged.
ALTER TABLE "Customer"
  ADD COLUMN "currentStageId" TEXT,
  ADD COLUMN "lastFollowUpAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Customer_id_enterpriseId_key" ON "Customer"("id", "enterpriseId");
CREATE INDEX "Customer_enterpriseId_currentStageId_idx" ON "Customer"("enterpriseId", "currentStageId");
CREATE INDEX "Customer_enterpriseId_lastFollowUpAt_idx" ON "Customer"("enterpriseId", "lastFollowUpAt");
CREATE UNIQUE INDEX "CustomerTag_id_enterpriseId_key" ON "CustomerTag"("id", "enterpriseId");

CREATE TABLE "CustomerTagAssignment" (
  "enterpriseId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "tagId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomerTagAssignment_pkey" PRIMARY KEY ("enterpriseId", "customerId", "tagId")
);

CREATE INDEX "CustomerTagAssignment_enterpriseId_tagId_idx" ON "CustomerTagAssignment"("enterpriseId", "tagId");
CREATE INDEX "CustomerTagAssignment_enterpriseId_customerId_idx" ON "CustomerTagAssignment"("enterpriseId", "customerId");

ALTER TABLE "Customer" ADD CONSTRAINT "Customer_currentStageId_enterpriseId_fkey"
  FOREIGN KEY ("currentStageId", "enterpriseId") REFERENCES "StageOption"("id", "enterpriseId")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "CustomerTagAssignment" ADD CONSTRAINT "CustomerTagAssignment_customerId_enterpriseId_fkey"
  FOREIGN KEY ("customerId", "enterpriseId") REFERENCES "Customer"("id", "enterpriseId")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "CustomerTagAssignment" ADD CONSTRAINT "CustomerTagAssignment_tagId_enterpriseId_fkey"
  FOREIGN KEY ("tagId", "enterpriseId") REFERENCES "CustomerTag"("id", "enterpriseId")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
