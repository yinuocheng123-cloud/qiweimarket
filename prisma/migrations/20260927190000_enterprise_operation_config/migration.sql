ALTER TABLE "StageOption"
  ADD COLUMN "description" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "goal" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "recommendedActions" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "aiRules" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "ArsenalItem"
  ADD COLUMN "relatedStageId" TEXT;

CREATE TABLE "CustomerCategory" (
    "id" TEXT NOT NULL,
    "enterpriseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "focusPoints" TEXT NOT NULL DEFAULT '',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomerCategory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CustomerTag" (
    "id" TEXT NOT NULL,
    "enterpriseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomerTag_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SalesRule" (
    "id" TEXT NOT NULL,
    "enterpriseId" TEXT NOT NULL,
    "ruleType" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SalesRule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerCategory_enterpriseId_name_key" ON "CustomerCategory"("enterpriseId", "name");
CREATE INDEX "CustomerCategory_enterpriseId_enabled_idx" ON "CustomerCategory"("enterpriseId", "enabled");
CREATE UNIQUE INDEX "CustomerTag_enterpriseId_name_key" ON "CustomerTag"("enterpriseId", "name");
CREATE INDEX "CustomerTag_enterpriseId_enabled_idx" ON "CustomerTag"("enterpriseId", "enabled");
CREATE INDEX "SalesRule_enterpriseId_ruleType_priority_idx" ON "SalesRule"("enterpriseId", "ruleType", "priority");
CREATE INDEX "SalesRule_enterpriseId_enabled_idx" ON "SalesRule"("enterpriseId", "enabled");
CREATE UNIQUE INDEX "StageOption_id_enterpriseId_key" ON "StageOption"("id", "enterpriseId");
CREATE INDEX "StageOption_enterpriseId_sortOrder_idx" ON "StageOption"("enterpriseId", "sortOrder");
CREATE INDEX "ArsenalItem_enterpriseId_relatedStageId_idx" ON "ArsenalItem"("enterpriseId", "relatedStageId");

ALTER TABLE "CustomerCategory" ADD CONSTRAINT "CustomerCategory_enterpriseId_fkey"
  FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CustomerTag" ADD CONSTRAINT "CustomerTag_enterpriseId_fkey"
  FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SalesRule" ADD CONSTRAINT "SalesRule_enterpriseId_fkey"
  FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ArsenalItem" ADD CONSTRAINT "ArsenalItem_relatedStageId_enterpriseId_fkey"
  FOREIGN KEY ("relatedStageId", "enterpriseId") REFERENCES "StageOption"("id", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT;
