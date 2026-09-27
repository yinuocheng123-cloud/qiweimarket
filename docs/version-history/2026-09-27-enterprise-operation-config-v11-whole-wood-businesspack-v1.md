# Enterprise Operation Config V1.1 — Whole-Wood BusinessPack V1

## Version Identity

- Version ID: `ENTERPRISE_OPERATION_CONFIG_V11_WHOLE_WOOD_BUSINESSPACK_V1`
- Application version: `v1.2.2`
- Date: `2026-09-27`
- Status: `PASS_PRODUCTION_ACCEPTANCE`
- Author: `Codex`
- Objective: turn the empty enterprise operation configuration into an industry-template initialization system, beginning with `整木行业 BusinessPack 1.0`.
- Production baseline: `v1.2.1` / `67e1b236eb76dc40b459fbc5248ef50740c5a834`
- Release commit: `ffc2e9707c858316b7394deab6097fa6ea0df2bc`.
- Production image: `marketclaw-v1@sha256:fa7aa4198f560e5552acedd28924402f44cbf8a53165ae282563000940806f2d`.

## Product Outcome

- `/admin/materials` remains the enterprise operation configuration entry.
- An empty enterprise can select `整木定制` and initialize one tenant-owned copy containing 6 customer categories, 8 customer tags, the 7-stage whole-wood sales model, 12 communication rules and 20 sales-solution weapons.
- Initialization is atomic, concurrency-serialized, non-overwriting and idempotent. Enterprises with any existing operation configuration receive a conflict rather than an automatic merge.
- Template content is copied into the existing tenant-scoped models and remains editable by enterprise administrators.
- Sales weapons now carry structured audience, scenario, customer material, talk track, next action and knowledge-reference data in the existing `ArsenalItem.contentJson` extension surface.
- Authorized sales members can browse the enterprise weapon library and copy approved customer-facing talk tracks through a read-only, server-tenant-derived endpoint. They still cannot modify enterprise configuration.
- The server-only AI operation-context reader exposes stages, tags, rules and structured weapons. This release does not connect or change the current AI runtime chain.

## CHANGE_SCOPE

- Industry content and structure: `lib/business-pack/whole-wood-v1.ts`, `lib/arsenal-solution.ts`, `lib/enterprise-operation-config.ts`.
- Administrator initialization and editing: `app/api/admin/operation-config/route.ts`, `/admin/materials` pages/components and `app/admin/admin.css`.
- Sales read-only consumption: `app/api/sales/arsenal/route.ts`, `components/wecom-sales-workspace.tsx`, plus the existing desktop Arsenal presentation mapping.
- Contracts and acceptance: enterprise operation config static, fixture, browser and database verification scripts.
- Release/status records: this record, the V1.0 production closeout and the version index.
- Authentication, session creation, roles, permission evaluation, tenant identity derivation, WeCom authorization, AI provider/runtime, customer data model, proxy configuration and deployment topology were not changed.
- No incidental refactor, dependency upgrade, database redesign or unrelated feature was included.

## DATABASE_CHANGE

- `ADD`: none.
- `MODIFY`: none.
- `DELETE`: none.
- Migration count remains 21. No new migration was created and no existing migration was edited or replayed in production.
- Template installation creates tenant-owned business records only after an administrator explicitly initializes the template. It reuses existing tables and the allowed `ArsenalItem.contentJson` extension field.
- Production backup and rollback remain required before deployment even though this release has no schema migration.

## Local Acceptance

- TypeScript: PASS.
- Production build: PASS with Next.js 16.3.3 Webpack path; the temporary shared dependency junction is incompatible with Turbopack but does not affect the immutable release build environment.
- Static contract: PASS, including 6/8/7/12/20 template counts, 20 customer-sendable talk tracks, unchanged AI call chain, unchanged WeCom runtime and server-derived tenant boundary.
- Real local PostgreSQL: PASS on a dedicated `mc_operation_config_v11_*` database with all 21 migrations.
- Real browser: PASS for administrator initialization, repeat idempotency, category/stage/rule/weapon editing, sales read-only weapon access and talk-track use, sales admin denial, forged tenant rejection, desktop and 320px layouts.
- Database verification: PASS for persisted 6 categories, 8 tags, 7 stages, 12 rules and 20 weapons; structured fields persisted; an independent tenant sentinel remained present and invisible to the tested enterprise.
- Existing multi-tenant isolation regression: PASS, cross-tenant leakage 0 and residual fixture rows 0.
- Visual inspection: PASS for the administrator template summary at 1440px and the sales weapon library at 390px.
- The task-started local PostgreSQL instance was stopped. The dedicated `mc_operation_config_v11_20260927` acceptance database remains in that stopped local instance because database deletion was not authorized; it contains synthetic test data only and is a pending cleanup item.
- The legacy `test:auth-mode` child server could not run under the temporary out-of-root dependency junction because it hardcodes Turbopack; its source and production-mode guards passed, and real role HTTP behavior was covered by the browser flow.
- Two older baseline tests remain incompatible with the v1.2.1 architecture or their own database-name whitelist; neither failure intersects a changed file or invalidates the dedicated V1.1 acceptance.

## Release and Rollback Plan

- Release target: `v1.2.2`, built once from the audited Git commit and transferred as an immutable OCI image.
- Production preflight must re-confirm v1.2.1 identity, 21/21 successful migrations, database capacity, active/rollback topology and sufficient disk.
- Deployment must not run any migration command because this release has no migration.
- Immediate rollback target: verified v1.2.1 production image and port, with a fresh pre-deployment backup/snapshot.
- Production acceptance must exercise real administrator template initialization, real sales read-only access, role denial, tenant-spoof rejection, health/build identity and final topology.

## Production Deployment and Acceptance

- Git branch and annotated `v1.2.2` tag were pushed. The release image was built once from the committed Git archive; its OCI version/revision labels match `v1.2.2` and `ffc2e9707c858316b7394deab6097fa6ea0df2bc`.
- The offline archive SHA-256 was verified before server load. The loaded server image ID and repository digest both equal `sha256:fa7aa4198f560e5552acedd28924402f44cbf8a53165ae282563000940806f2d`.
- Preflight confirmed production `v1.2.1`, 21 completed migrations, zero failed migrations, a free candidate port and the verified v1.2.1 rollback instance.
- Fresh backup: `/opt/marketclaw/backups/businesspack-v122-predeploy/20260927T061329Z`. Database restore was executed against a temporary restore-check database and passed; the temporary database was removed. Backup checksums passed.
- No migration command was executed. Post-deployment database status remains 21 completed migrations and zero failed migrations.
- Candidate health, protected build information, exact image identity and image/database migration-set equality passed before cutover.
- Nginx switched only `market.zhengmu.cn` from port 3240 to 3241 through the existing atomic workflow. Snapshot `20260927T062612Z-switch-candidate-7sypxX` was verified. Nginx was reloaded, not restarted; other virtual hosts were unchanged.
- The real enterprise administrator initialized the template once. Final tenant-owned counts are 6 customer categories, 8 customer tags, 7 stages, 12 communication rules and 20 structured sales weapons. A repeat request returned `already_initialized` and did not create duplicates.
- Real administrator edit paths passed through no-op updates for a category, tag, stage and rule. All five administrator pages returned successfully.
- Real sales login returned 20 authorized read-only weapons with stage, audience, scenario, material, talk track, next action and knowledge-reference data. Sales configuration access returned 403; mutation on the read-only sales endpoint returned 405.
- A tenant identifier injected into an administrator write was rejected with 400. The existing cross-tenant regression and production server-derived tenant behavior remain PASS.
- Real Chrome acceptance passed at 1440px and 390px for the administrator, and at 390px for sales. The four module names, initialized counts and example weapon rendered; the mobile administrator page had no horizontal overflow.
- Evidence: `docs/acceptance/v122-production-operation-config.png`, `docs/acceptance/v122-production-operation-config-mobile.png`, `docs/acceptance/v122-production-arsenal.png`, `docs/acceptance/v122-production-sales-arsenal.png`.
- Final topology: v1.2.2 on loopback port 3241 is active and healthy. v1.2.1 on loopback port 3240 remains healthy as the immediate rollback target. Public, candidate and rollback health endpoints all return `status=ok`.
- Lifecycle inventory: retain v1.2.2 as N and v1.2.1 as N-1. v1.2.0 and older images/releases are retirement candidates only; none were deleted because historical cleanup was not authorized.

## Required Final Fields

- `VERSION=v1.2.2`
- `COMMIT=ffc2e9707c858316b7394deab6097fa6ea0df2bc`
- `DEPLOY_STATUS=PASS`
- `BUSINESSPACK_STATUS=PASS_6_8_7_12_20`
- `TEMPLATE_INIT_STATUS=PASS_INITIALIZED_ONCE_IDEMPOTENT`
- `ROLE_PERMISSION_STATUS=PASS_ADMIN_EDIT_SALES_READ_ONLY`
- `TENANT_ISOLATION_STATUS=PASS_SERVER_DERIVED_AND_FORGED_TENANT_REJECTED`
- `PRODUCTION_STATUS=PASS_PRODUCTION_ACCEPTANCE`
- `FINAL_ACCEPTANCE_STATUS=PASS`
- `HEALTH_STATUS=PASS_PUBLIC_CANDIDATE_ROLLBACK`
- `ROLLBACK_READY=YES_V1.2.1_PORT_3240_AND_VERIFIED_BACKUP`
- `SCOPE_AUDIT=PASS_MINIMAL_INCREMENT_NO_AUTH_PERMISSION_TENANCY_OR_SCHEMA_CHANGE`
- `REGRESSION_STATUS=PASS_REQUIRED_FLOWS`
- `BLOCKER=NONE`
