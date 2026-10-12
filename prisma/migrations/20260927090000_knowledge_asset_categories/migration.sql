ALTER TABLE "KnowledgeSource"
  ADD COLUMN "category" TEXT NOT NULL DEFAULT 'other',
  ADD COLUMN "createdByName" TEXT,
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "KnowledgeSource_enterpriseId_category_lifecycle_idx"
  ON "KnowledgeSource"("enterpriseId", "category", "lifecycle");
