CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "enterpriseId" TEXT NOT NULL,
    "conversationType" TEXT NOT NULL,
    "conversationExternalId" TEXT NOT NULL,
    "customerId" TEXT,
    "groupId" TEXT,
    "groupName" TEXT,
    "ownerUserId" TEXT,
    "latestMessageAt" TIMESTAMP(3),
    "latestCustomerMessageAt" TIMESTAMP(3),
    "latestStaffReplyAt" TIMESTAMP(3),
    "replyStatus" TEXT NOT NULL DEFAULT 'NO_REPLY_REQUIRED',
    "replyDueAt" TIMESTAMP(3),
    "summaryJson" JSONB,
    "analysisFingerprint" TEXT,
    "summaryUpdatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Conversation_type_check" CHECK ("conversationType" IN ('CUSTOMER_SINGLE', 'CUSTOMER_GROUP', 'INTERNAL_GROUP')),
    CONSTRAINT "Conversation_identity_check" CHECK (
      ("conversationType" = 'CUSTOMER_SINGLE' AND "customerId" IS NOT NULL AND "groupId" IS NULL) OR
      ("conversationType" = 'CUSTOMER_GROUP' AND "customerId" IS NOT NULL AND "groupId" IS NOT NULL AND "conversationExternalId" = "groupId") OR
      ("conversationType" = 'INTERNAL_GROUP' AND "customerId" IS NULL AND "groupId" IS NOT NULL AND "conversationExternalId" = "groupId")
    ),
    CONSTRAINT "Conversation_reply_status_check" CHECK ("replyStatus" IN ('WAITING_REPLY', 'REPLIED', 'OVERDUE', 'NO_REPLY_REQUIRED'))
);

CREATE TABLE "ConversationMessageSignal" (
    "id" TEXT NOT NULL,
    "enterpriseId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "messageRef" TEXT NOT NULL,
    "senderType" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "messageType" TEXT NOT NULL DEFAULT 'text',
    "direction" TEXT NOT NULL,
    "contentDigest" TEXT NOT NULL,
    "contentRef" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConversationMessageSignal_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ConversationMessageSignal_direction_check" CHECK ("direction" IN ('INBOUND', 'OUTBOUND', 'INTERNAL')),
    CONSTRAINT "ConversationMessageSignal_sender_type_check" CHECK ("senderType" IN ('CUSTOMER', 'STAFF', 'INTERNAL_MEMBER', 'SYSTEM')),
    CONSTRAINT "ConversationMessageSignal_sender_direction_check" CHECK (
      ("direction" = 'INBOUND' AND "senderType" = 'CUSTOMER') OR
      ("direction" = 'OUTBOUND' AND "senderType" IN ('STAFF', 'SYSTEM')) OR
      ("direction" = 'INTERNAL' AND "senderType" IN ('STAFF', 'INTERNAL_MEMBER', 'SYSTEM'))
    )
);

CREATE TABLE "CustomerMemory" (
    "id" TEXT NOT NULL,
    "enterpriseId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "conversationId" TEXT,
    "memoryType" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "duplicateKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomerMemory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CustomerMemory_type_check" CHECK ("memoryType" IN ('NEED', 'PREFERENCE', 'OBJECTION', 'DECISION_MAKER', 'RELATIONSHIP', 'PRICE_CONCERN', 'DELIVERY_CONCERN', 'SERVICE_CONCERN', 'COMPETITOR', 'PROMISE', 'PERSONAL_CONTEXT', 'OTHER')),
    CONSTRAINT "CustomerMemory_status_check" CHECK ("status" IN ('ACTIVE', 'INACTIVE'))
);

CREATE TABLE "KnowledgeCandidate" (
    "id" TEXT NOT NULL,
    "enterpriseId" TEXT NOT NULL,
    "candidateType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceRef" TEXT NOT NULL,
    "suggestedTags" JSONB NOT NULL,
    "duplicateKey" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "privacyChecked" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "mergedIntoId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "KnowledgeCandidate_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "KnowledgeCandidate_type_check" CHECK ("candidateType" IN ('FAQ', 'PRICE_OBJECTION', 'PRODUCT_KNOWLEDGE', 'SERVICE_KNOWLEDGE', 'CASE', 'SALES_SCRIPT', 'PROCESS_SOP', 'CUSTOMER_INSIGHT', 'COMPETITOR', 'OTHER')),
    CONSTRAINT "KnowledgeCandidate_status_check" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED', 'MERGED'))
);

CREATE UNIQUE INDEX "Conversation_enterpriseId_conversationExternalId_key" ON "Conversation"("enterpriseId", "conversationExternalId");
CREATE UNIQUE INDEX "Conversation_enterpriseId_groupId_key" ON "Conversation"("enterpriseId", "groupId");
CREATE UNIQUE INDEX "Conversation_id_enterpriseId_key" ON "Conversation"("id", "enterpriseId");
CREATE INDEX "Conversation_enterpriseId_ownerUserId_replyStatus_replyDueAt_idx" ON "Conversation"("enterpriseId", "ownerUserId", "replyStatus", "replyDueAt");
CREATE INDEX "Conversation_enterpriseId_conversationType_latestMessageAt_idx" ON "Conversation"("enterpriseId", "conversationType", "latestMessageAt");
CREATE INDEX "Conversation_enterpriseId_customerId_idx" ON "Conversation"("enterpriseId", "customerId");
CREATE UNIQUE INDEX "ConversationMessageSignal_enterpriseId_conversationId_messageRef_key" ON "ConversationMessageSignal"("enterpriseId", "conversationId", "messageRef");
CREATE INDEX "ConversationMessageSignal_enterpriseId_conversationId_sentAt_idx" ON "ConversationMessageSignal"("enterpriseId", "conversationId", "sentAt");
CREATE UNIQUE INDEX "CustomerMemory_enterpriseId_customerId_duplicateKey_key" ON "CustomerMemory"("enterpriseId", "customerId", "duplicateKey");
CREATE INDEX "CustomerMemory_enterpriseId_customerId_status_lastSeenAt_idx" ON "CustomerMemory"("enterpriseId", "customerId", "status", "lastSeenAt");
CREATE UNIQUE INDEX "KnowledgeCandidate_enterpriseId_duplicateKey_key" ON "KnowledgeCandidate"("enterpriseId", "duplicateKey");
CREATE INDEX "KnowledgeCandidate_enterpriseId_status_createdAt_idx" ON "KnowledgeCandidate"("enterpriseId", "status", "createdAt");

ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_enterpriseId_fkey" FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_customerId_enterpriseId_fkey" FOREIGN KEY ("customerId", "enterpriseId") REFERENCES "Customer"("id", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_ownerUserId_enterpriseId_fkey" FOREIGN KEY ("ownerUserId", "enterpriseId") REFERENCES "User"("id", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "ConversationMessageSignal" ADD CONSTRAINT "ConversationMessageSignal_conversationId_enterpriseId_fkey" FOREIGN KEY ("conversationId", "enterpriseId") REFERENCES "Conversation"("id", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "CustomerMemory" ADD CONSTRAINT "CustomerMemory_enterpriseId_fkey" FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CustomerMemory" ADD CONSTRAINT "CustomerMemory_customerId_enterpriseId_fkey" FOREIGN KEY ("customerId", "enterpriseId") REFERENCES "Customer"("id", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "CustomerMemory" ADD CONSTRAINT "CustomerMemory_conversationId_enterpriseId_fkey" FOREIGN KEY ("conversationId", "enterpriseId") REFERENCES "Conversation"("id", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "KnowledgeCandidate" ADD CONSTRAINT "KnowledgeCandidate_enterpriseId_fkey" FOREIGN KEY ("enterpriseId") REFERENCES "Enterprise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "KnowledgeCandidate" ADD CONSTRAINT "KnowledgeCandidate_reviewedBy_enterpriseId_fkey" FOREIGN KEY ("reviewedBy", "enterpriseId") REFERENCES "User"("id", "enterpriseId") ON DELETE RESTRICT ON UPDATE RESTRICT;
