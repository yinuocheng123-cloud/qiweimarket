BEGIN;

ALTER TABLE "Enterprise"
  ADD COLUMN "enterprise_type" TEXT NOT NULL DEFAULT 'formal',
  ADD COLUMN "enterprise_status" TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN "activated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "service_duration_days" INTEGER NOT NULL DEFAULT 365,
  ADD COLUMN "expire_at" TIMESTAMP(3),
  ADD COLUMN "source_type" TEXT NOT NULL DEFAULT 'platform_created',
  ADD COLUMN "deletion_requested_at" TIMESTAMP(3);

UPDATE "Enterprise"
SET "expire_at" = "activated_at" + ("service_duration_days" * INTERVAL '1 day')
WHERE "expire_at" IS NULL;

ALTER TABLE "Enterprise"
  ALTER COLUMN "expire_at" SET NOT NULL,
  ALTER COLUMN "expire_at" SET DEFAULT (CURRENT_TIMESTAMP + INTERVAL '365 days'),
  ADD CONSTRAINT "Enterprise_enterprise_type_check"
    CHECK ("enterprise_type" IN ('formal', 'trial', 'test', 'internal')),
  ADD CONSTRAINT "Enterprise_enterprise_status_check"
    CHECK ("enterprise_status" IN ('active', 'disabled', 'archived')),
  ADD CONSTRAINT "Enterprise_service_duration_days_check"
    CHECK ("service_duration_days" BETWEEN 1 AND 3650),
  ADD CONSTRAINT "Enterprise_source_type_check"
    CHECK ("source_type" IN ('platform_created', 'sales_entered', 'channel_partner', 'event_registration', 'internal_test'));

CREATE INDEX "Enterprise_enterprise_status_enterprise_type_idx"
  ON "Enterprise"("enterprise_status", "enterprise_type");

COMMIT;
