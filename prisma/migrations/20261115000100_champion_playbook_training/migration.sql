ALTER TABLE "KnowledgeCandidate" ADD COLUMN "playbookJson" JSONB;
CREATE UNIQUE INDEX "KnowledgeCandidate_id_enterpriseId_key" ON "KnowledgeCandidate"("id", "enterpriseId");
CREATE TABLE "ChampionTrainingAttempt" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "enterpriseId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "caseId" TEXT NOT NULL,
  "caseRevision" INTEGER NOT NULL,
  "snapshotJson" JSONB NOT NULL,
  "answer" TEXT,
  "feedbackJson" JSONB,
  "submittedAt" TIMESTAMP(3),
  "promotedCandidateId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChampionTrainingAttempt_enterpriseId_fkey" FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT,
  CONSTRAINT "ChampionTrainingAttempt_userId_enterpriseId_fkey" FOREIGN KEY ("userId", "enterpriseId") REFERENCES "User"("id", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "ChampionTrainingAttempt_caseId_enterpriseId_fkey" FOREIGN KEY ("caseId", "enterpriseId") REFERENCES "KnowledgeCandidate"("id", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "ChampionTrainingAttempt_promotedCandidateId_key" ON "ChampionTrainingAttempt"("promotedCandidateId");
CREATE INDEX "ChampionTrainingAttempt_enterpriseId_userId_createdAt_idx" ON "ChampionTrainingAttempt"("enterpriseId", "userId", "createdAt");
