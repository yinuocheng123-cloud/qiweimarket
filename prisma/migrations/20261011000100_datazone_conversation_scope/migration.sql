-- Local candidate only. No row updates/backfill. Legacy unscoped results remain
-- retained but are invisible to the new conversation path. Production requires
-- separately approved migration and backup. Old runtime must not be used after
-- scoped records exist (it does not enforce employee isolation).
ALTER TABLE "WecomSmartReplyResult" ADD COLUMN "conversationScope" TEXT;
CREATE UNIQUE INDEX "WecomSmartReplyResult_scope_message_key"
ON "WecomSmartReplyResult"("enterpriseId", "customerId", "conversationScope", "messageId");
-- Keep the previous unique index so the v1.4.9 Prisma client remains safe during
-- an application-only rollback. Official DataZone message IDs are unique for the
-- accepted one-to-one inbound message, so both constraints are compatible.
