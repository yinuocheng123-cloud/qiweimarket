CREATE TABLE "WecomDataZoneNotification" (
  "id" TEXT NOT NULL,
  "enterpriseId" TEXT NOT NULL,
  "suiteId" TEXT NOT NULL,
  "corpId" TEXT NOT NULL,
  "notifyIdHash" TEXT NOT NULL,
  "notifyIdCiphertext" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "claimedAt" TIMESTAMP(3),
  "consumedAt" TIMESTAMP(3),
  "errorCode" TEXT,
  CONSTRAINT "WecomDataZoneNotification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WecomSmartReplyResult" (
  "id" TEXT NOT NULL,
  "enterpriseId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "messageSentAt" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'pending',
  "jobId" TEXT,
  "analysisJson" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WecomSmartReplyResult_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WecomSmartReplySendAttempt" (
  "id" TEXT NOT NULL,
  "enterpriseId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "smartReplyId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "replyHash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "errorCode" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "WecomSmartReplySendAttempt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WecomDataZoneNotification_notifyIdHash_key" ON "WecomDataZoneNotification"("notifyIdHash");
CREATE INDEX "WecomDataZoneNotification_enterpriseId_corpId_status_receivedAt_idx" ON "WecomDataZoneNotification"("enterpriseId", "corpId", "status", "receivedAt");
CREATE UNIQUE INDEX "WecomSmartReplyResult_enterpriseId_customerId_messageId_key" ON "WecomSmartReplyResult"("enterpriseId", "customerId", "messageId");
CREATE UNIQUE INDEX "WecomSmartReplyResult_id_enterpriseId_customerId_key" ON "WecomSmartReplyResult"("id", "enterpriseId", "customerId");
CREATE INDEX "WecomSmartReplyResult_enterpriseId_customerId_createdAt_idx" ON "WecomSmartReplyResult"("enterpriseId", "customerId", "createdAt");
CREATE UNIQUE INDEX "WecomSmartReplySendAttempt_idempotencyKey_key" ON "WecomSmartReplySendAttempt"("idempotencyKey");
CREATE INDEX "WecomSmartReplySendAttempt_enterpriseId_customerId_createdAt_idx" ON "WecomSmartReplySendAttempt"("enterpriseId", "customerId", "createdAt");
CREATE INDEX "WecomSmartReplySendAttempt_status_createdAt_idx" ON "WecomSmartReplySendAttempt"("status", "createdAt");

ALTER TABLE "WecomDataZoneNotification" ADD CONSTRAINT "WecomDataZoneNotification_enterpriseId_fkey" FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WecomSmartReplyResult" ADD CONSTRAINT "WecomSmartReplyResult_enterpriseId_fkey" FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WecomSmartReplyResult" ADD CONSTRAINT "WecomSmartReplyResult_customerId_enterpriseId_fkey" FOREIGN KEY ("customerId", "enterpriseId") REFERENCES "Customer"("id", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "WecomSmartReplySendAttempt" ADD CONSTRAINT "WecomSmartReplySendAttempt_enterpriseId_fkey" FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WecomSmartReplySendAttempt" ADD CONSTRAINT "WecomSmartReplySendAttempt_customerId_enterpriseId_fkey" FOREIGN KEY ("customerId", "enterpriseId") REFERENCES "Customer"("id", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "WecomSmartReplySendAttempt" ADD CONSTRAINT "WecomSmartReplySendAttempt_smartReplyId_enterpriseId_customerId_fkey" FOREIGN KEY ("smartReplyId", "enterpriseId", "customerId") REFERENCES "WecomSmartReplyResult"("id", "enterpriseId", "customerId") ON DELETE RESTRICT ON UPDATE RESTRICT;
