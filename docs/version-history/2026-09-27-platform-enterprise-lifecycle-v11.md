# MarketClaw Platform Enterprise Lifecycle V1.1

## Metadata

- Version ID: `PLATFORM_ENTERPRISE_LIFECYCLE_V11`
- Application candidate version: `v1.2.4`
- Date: `2026-09-27`
- Status: `PASS_PRODUCTION_ACCEPTANCE`
- Baseline commit/tag: `v1.2.3` / `339c36c9a913d59cc5a422061dad9b9600f8e3cd`
- Result commit/PR/release: `1a8c649eff00d75db7ba472cb9e02673b1a72dfe` / Draft PR `#62` / tag `v1.2.4`.
- Author: `Codex`

## Objective

Add the minimum enterprise lifecycle foundation needed for platform operations: lifecycle profile fields, list/filter visibility, disable/restore/archive transitions, protected deletion-request state, and inactive-enterprise access enforcement. This release is not billing, subscription automation, or physical enterprise deletion.

## Product Scope and P0 Acceptance

- Platform administrators can create an enterprise with activation date, normal status, formal type, platform-created source and a 365-day service duration.
- Platform administrators can edit type, source and service duration; expiry is recalculated from the original activation date.
- Disable immediately blocks new enterprise-member login and existing enterprise sessions while retaining data and configuration.
- Restore re-enables access. Archive removes the enterprise from the default list and blocks daily use while retaining history.
- The protected deletion entry requires a second explicit confirmation and only records a pending deletion timestamp.
- Enterprise administrators and sales users cannot access platform enterprise management.
- Existing BusinessPack instances are read for display only; tenant isolation and the existing role architecture remain unchanged.

## Changes

- Added seven additive `Enterprise` lifecycle columns, value constraints and a status/type index.
- Added a lifecycle contract and transactional state-transition service with row locking.
- Extended existing enterprise provisioning to set deterministic activation/expiry defaults and to return lifecycle, current BusinessPack and derived last-activity summaries.
- Extended the existing login and server-derived identity checks with one enterprise-status predicate. Session format, cookies, password verification, roles and tenant derivation were not changed.
- Closed active platform impersonation sessions when an enterprise is disabled or archived, and rejected new entry into inactive enterprises.
- Reworked the platform enterprise page into focused create/list components with normal, trial, disabled and archived filters, responsive layout and accessible status text.
- Added static, fresh-database and real production-mode browser acceptance.

## CHANGE_SCOPE

- Database model and migration: `prisma/schema.prisma`, `prisma/migrations/20260927230000_enterprise_lifecycle_management/migration.sql`.
- Lifecycle domain and provisioning: `lib/platform/enterprise-lifecycle-contract.ts`, `lib/platform/enterprise-lifecycle.ts`, `lib/platform/enterprise-provisioning.ts`.
- Existing access boundary extension: `lib/auth-mode.ts`, `lib/platform/impersonation.ts`, `app/api/auth/login/route.ts`, `app/api/platform/impersonation/route.ts`.
- Platform API/UI: `app/api/platform/enterprises/route.ts`, `app/platform/page.tsx`, `components/platform/enterprise-*`, `app/admin/admin.css`.
- Acceptance maintenance: lifecycle scripts, identity/platform tests, and test fixtures updated only to include the new active-enterprise default.
- Release-gate maintenance: `scripts/scope-guard.js` adds the already-committed v1.2.3 production record to the existing exact-path historical-record exception set; forbidden keywords and application-code policy are unchanged.
- Incidental refactoring or unrelated development: none.
- Login architecture, permission architecture, tenant isolation, BusinessPack core logic and customer-operation modules: unchanged.

## DATABASE_CHANGE

- `ADD ONLY`: `enterprise_type`, `enterprise_status`, `activated_at`, `service_duration_days`, `expire_at`, `source_type`, `deletion_requested_at` on `Enterprise`; value constraints; one composite index.
- Existing enterprises are backfilled once with active/formal/platform-created defaults and `expire_at = activated_at + service_duration_days`.
- `MODIFY`: no existing column, relation, table or business row is removed or renamed.
- `DELETE`: none. The product has no enterprise-delete API; the protected entry updates only `deletion_requested_at`.
- Migration count becomes 22. The fresh local database applied the complete chain exactly once.
- Rollback path: the application can return to v1.2.3 while additive columns remain; strict schema reversal requires the verified pre-deployment backup and separate destructive authorization.

## Verification

- TypeScript: PASS.
- Prisma schema validation: PASS.
- Production-mode Webpack build: PASS, 29 static/dynamic page groups generated.
- Static lifecycle contract: PASS; seven additive fields, no physical delete, platform-only mutation and unchanged session architecture asserted.
- Fresh PostgreSQL migration chain: PASS, 22 migrations and no failed migration.
- Database lifecycle acceptance: PASS for defaults, 90-day expiry recalculation, disable/restore/archive, impersonation closure, deletion protection and independent-tenant sentinel.
- Real browser acceptance: PASS for create, edit, enter, administrator/sales denial, disable existing and new access, restore, archive, protected deletion, desktop and 390px layout.
- BusinessPack operation-config regression: PASS, including 6/8/7/12/20 template initialization contract and unchanged tenant boundary.
- Platform impersonation, identity-entry and authentication-boundary regressions: PASS.
- Multi-user roles and multi-tenant isolation regressions: PASS; synthetic fixtures cleaned to zero residual rows.
- Knowledge-assets regression: PASS.
- Repository-wide scope scan and scope-guard regression: PASS after adding the unchanged v1.2.3 production record to the exact-path historical-record set; the guard still rejects the same forbidden content everywhere else.
- GitHub source identity: PASS. Branch `codex/platform-enterprise-lifecycle-v11`, exact application commit `1a8c649eff00d75db7ba472cb9e02673b1a72dfe` and immutable tag `v1.2.4` were pushed. Draft PR `#62` is attached and remains unmerged because merge authorization was not included.
- GitHub hosted execution: `BLOCKED_EXTERNAL`. PR runs `36312762821` and `36312762825`, and tag release-image run `36312822840`, all failed before any workflow step (`steps=[]`) in 1–3 seconds. This is the same external runner-start failure observed on recent releases, not an application test failure. The established ordinary-risk local equivalents and production acceptance were completed without weakening any gate.
- Immutable production image: PASS. `marketclaw-v1@sha256:1bf93ff5b272ca7ece59d74599ae3084931ef817f30f0f697aee9519c45e7eca` carries OCI version `v1.2.4` and exact source revision `1a8c649eff00d75db7ba472cb9e02673b1a72dfe`. Export archive SHA-256 was `7426775107ba0205282bb344e5cb7704d182a7493782ec7b0d756cfccfdc08f4` and matched after transfer.
- Production preflight and backup: PASS. Before migration, v1.2.3 and rollback v1.2.2 were healthy, the database had 21 completed and 0 failed migrations, and the target migration count was zero. Backup `/opt/marketclaw/backups/enterprise-lifecycle-v124-predeploy/20260927T104001Z` passed manifest hashes and an isolated 34-table restore verification.
- Production migration: PASS. The exact v1.2.4 image applied only `20260927230000_enterprise_lifecycle_management`; final state is 22 completed, 0 failed and exactly one completed target migration. The migration was not replayed.
- Candidate and cutover: PASS. Candidate port 3243 uses the audited release-specific `10.233.124.0/24` subnet. Atomic cutover snapshot `20260927T105627Z-switch-candidate-sDVAD5` and its evidence hashes passed after cutover. The first switch attempt stopped before mutation because an old execution package did not recognize the current application-auth vhost identity; the already-audited application-auth package accepted the real state and completed the atomic switch.
- Production acceptance: PASS through `https://market.zhengmu.cn`. A platform administrator created an enterprise with defaults, changed duration to 90 days and verified expiry, disabled existing and new administrator/sales access, restored access, archived the enterprise and retained its data. Enterprise administrators and sales were denied platform enterprise management. A forged tenant query remained server-derived, existing platform administrator state was unchanged, and synthetic acceptance fixtures were cleaned to zero residual rows.
- Final health and rollback: PASS. Public and active 3243 health passed three consecutive checks; release header is `v1.2.4`; app and proxy are healthy with zero restarts and zero matching fatal/unhandled errors. v1.2.3 remains healthy on 3242 as N-1 rollback. Final database connections were 18/30.

## Current Conclusion

V1.2.4 is deployed and has passed production acceptance. Public traffic points to the exact audited v1.2.4 image on port 3243. The additive lifecycle migration is complete exactly once, and v1.2.3 remains healthy on port 3242 as the verified rollback target.

## Known Risks and Open Items

- Draft PR `#62` remains unmerged because this authorization covered push, tag and production deployment, not merge.
- GitHub hosted checks remain externally blocked before workflow steps. Local equivalents, immutable identity checks, real production acceptance and post-cutover checks passed; restoring hosted runner execution remains a separate infrastructure task.
- Release lifecycle inventory: N is v1.2.4 (1.6 GB image; 361 MB release directory) and N-1 is v1.2.3 (1.42 GB image; 336 MB release directory). v1.2.2 and older images/releases are retirement candidates, but no container, image, backup or official artifact was deleted without separate cleanup authorization. Production disk is 83% used with 20 GB available; this is a capacity risk to monitor, not authorization to clean shared assets.

## Rollback Conditions and Procedure

- Roll back if public health or release identity fails, lifecycle status enforcement differs, role/tenant boundaries regress, or the additive migration causes a data anomaly.
- Atomically switch traffic from port 3243 to the verified v1.2.3 instance on port 3242 through the audited application-auth topology gate.
- Leave additive columns in place for an application-only rollback. Restore the verified pre-deployment backup only for confirmed data corruption and only under separate destructive authorization.
- Verified cutover snapshot: `20260927T105627Z-switch-candidate-sDVAD5`, SHA-256 `bc614ad65ff0bd42ad2d68aa93f87f0401f7a2a2c6b5b8508beb734dfabfe6d5`.

## Related Versions

- `BUSINESSPACK_PRODUCT_MODEL_V123`
  - Relationship: production and rollback baseline.
  - Reason: preserves the template/enterprise-instance separation and current v1.2.3 production identity.
- `PLATFORM_ENTERPRISE_IMPERSONATION_V1`
  - Relationship: enterprise entry and session revocation boundary.
  - Reason: lifecycle transitions reuse the existing audited impersonation mechanism rather than granting enterprise roles.
- `IDENTITY_ENTRY_ROUTING_V1`
  - Relationship: login and role-entry compatibility.
  - Reason: status enforcement is added after existing identity derivation without changing session or routing architecture.
- `ADMIN_CONSOLE_V112`
  - Relationship: platform/admin UI foundation.
  - Reason: the new page reuses the established shell, navigation and accessibility conventions.
- `ENTERPRISE_OPERATION_CONFIG_V1`
  - Relationship: tenant-scoped configuration retention.
  - Reason: disabled and archived enterprises must preserve their operation configuration and BusinessPack data.

## Historical Records Actually Read

- `BUSINESSPACK_PRODUCT_MODEL_V123`: established the production v1.2.3 baseline, immutable industry-template versus tenant-instance boundary and release facts.
- `ENTERPRISE_OPERATION_CONFIG_V11_WHOLE_WOOD_BUSINESSPACK_V1`: established BusinessPack initialization counts and sales read-only boundaries.
- `ENTERPRISE_OPERATION_CONFIG_V1`: established existing schema, role and tenant-isolation controls.
- `PLATFORM_ENTERPRISE_IMPERSONATION_V1`: established the platform-to-enterprise entry, exit and audit contract.
- `IDENTITY_ENTRY_ROUTING_V1`: established the three-role login routing and server-derived identity boundary.
- `ADMIN_CONSOLE_V112`: established the reusable administration shell and UI conventions.

## Evidence

- `docs/acceptance/v124-platform-enterprise-lifecycle.png`
- `docs/acceptance/v124-platform-enterprise-lifecycle-mobile.png`
- Local command output in this task for build, schema, migration, database, browser, role, tenant and regression acceptance.
- Production backup: `/opt/marketclaw/backups/enterprise-lifecycle-v124-predeploy/20260927T104001Z`.
- Production cutover evidence: snapshot `20260927T105627Z-switch-candidate-sDVAD5`, SHA-256 `bc614ad65ff0bd42ad2d68aa93f87f0401f7a2a2c6b5b8508beb734dfabfe6d5`.
- Final release fields: `DEPLOY_STATUS=PASS`, `MIGRATION_STATUS=PASS_APPLIED_ONCE`, `HEALTH_STATUS=PASS`, `ENTERPRISE_LIFECYCLE_STATUS=PASS`, `ROLE_PERMISSION_STATUS=PASS`, `TENANT_ISOLATION_STATUS=PASS`, `ROLLBACK_READY=YES`, `SCOPE_AUDIT=PASS`, `REGRESSION_STATUS=PASS`, `BLOCKER=NONE`.

## Index Update

- `docs/version-history/INDEX.md` updated: `true`.
