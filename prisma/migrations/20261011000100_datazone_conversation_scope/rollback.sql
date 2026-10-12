DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "WecomSmartReplyResult" WHERE "conversationScope" IS NOT NULL) THEN
    RAISE EXCEPTION 'Refusing rollback with scoped DataZone results; restore the pre-migration backup or deploy a compatibility release.';
  END IF;
END $$;
DROP INDEX "WecomSmartReplyResult_scope_message_key";
ALTER TABLE "WecomSmartReplyResult" DROP COLUMN "conversationScope";
