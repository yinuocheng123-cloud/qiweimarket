-- Application rollback is additive-safe: retain this table and its encrypted keys.
-- Destructive schema rollback is allowed ONLY in an empty isolated test database.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "WecomDataZoneRuntime") THEN
    RAISE EXCEPTION 'Runtime credentials exist: retain table and restore previous application artifact';
  END IF;
END $$;
DROP TABLE "WecomDataZoneRuntime";
