# MarketClaw Customer Operations Minimal Loop V1.2.5

## Metadata

- Version ID: `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`
- Application candidate version: `v1.2.5`
- Date: `2026-09-27`
- Status: `LOCAL_BUILD_DATABASE_BROWSER_PASS_BLOCKED_OWNER_ACCEPTANCE`
- Production baseline: `v1.2.4` / `1a8c649eff00d75db7ba472cb9e02673b1a72dfe`
- Development baseline: `8d8f0792974488095939066ae79093d7c4a1da37`
- Result commit/PR/release: `PENDING`; no commit, push, tag, image, migration deployment or production change was authorized in this stage.
- Author: `Codex`

## Objective

Complete the minimum customer-operation loop by reusing the existing `Customer`, `CustomerTag`, `StageOption`, `BattleRecord` and `SalesFollowupDraft` models. A sales user must be able to maintain a customer profile, associate customer tags, select the tenant-owned customer stage, set the next action, and record a manual follow-up through one server-side transaction.

Non-goals remain explicit: no CRM, no new follow-up table, no `CustomerCategory` association, no legacy-stage backfill, no task center, no dashboard, no AI automatic decision, and no change to login, RBAC architecture, tenant derivation or BusinessPack core behavior.

## Baseline Before Change

- Production was `v1.2.4`, with enterprise lifecycle, BusinessPack tenant instances, customer categories/tags and seven customer-stage definitions already available.
- `Customer` retained only a legacy stage string and had no relation to `StageOption` or `CustomerTag`.
- `BattleRecord` was the existing official record; `SalesFollowupDraft` was already a separate AI-proposal mechanism.
- Existing customer profile summary updates and manual/WeCom customer creation were not uniformly enclosed in server-side transactions.

## Changes

- Added an optional tenant-bound `Customer.currentStageId`, optional `lastFollowUpAt`, and the `CustomerTagAssignment` join model.
- Added same-tenant composite foreign keys for customer-stage and customer-tag relations. `CustomerCategory` remains unassociated.
- Added one customer-operation service for transactional customer creation, profile/tag/stage updates, legacy summary compatibility and manual follow-up creation.
- Manual follow-up creates exactly one `BattleRecord` and updates stage, next action, next follow-up time and last-follow-up time in the same transaction. It does not create a `SalesFollowupDraft` or call AI.
- Existing AI follow-up confirmation remains a `SalesFollowupDraft` → `BattleRecord` transaction and now records `lastFollowUpAt`.
- Existing advisor record creation and explicit WeCom customer creation remain within server-side transactions; new customers select the first enabled tenant-owned stage when one exists.
- Added customer profile/tag/stage editing and manual follow-up forms to the existing desktop and WeCom sales workspaces. The UI reuses existing visual patterns, provides explicit labels/status text and collapses to one column on narrow screens.
- Updated adjacent test contracts to follow the new transaction service boundary; production authentication and permission logic were not changed.

## CHANGE_SCOPE

- Database: `prisma/schema.prisma`, `prisma/migrations/20260928010000_customer_operations_minimal_loop/migration.sql`.
- Transaction/domain layer: `lib/customer-operations.ts`, narrow transaction/read-shape extensions in `lib/battle-store.ts`, `lib/sales/customer-context.ts`, `lib/sales/followup-store.ts`, `lib/types.ts`.
- Tenant-derived APIs: `app/api/customers/route.ts`, `app/api/customers/[id]/route.ts`, `app/api/customers/[id]/followups/route.ts`, response extension in `app/api/sales/followups/route.ts`.
- Existing UI entry points: `components/battle-console.tsx`, `components/wecom-sales-workspace.tsx`, `components/customer-operations/*`.
- Acceptance: three new customer-operation scripts, package script entries, two screenshots, and two adjacent test-contract updates.
- Database impact: additive schema only; no row backfill, rename, destructive statement or customer-category relation.
- Permission impact: none. Existing `requireApplicationIdentity` permits enterprise administrators and sales users to operate tenant customers; existing `requireAdminIdentity` continues to protect stage definitions.
- User-data impact: customer profile/tag/stage edits and manual follow-ups are explicit user actions; no existing row is transformed by migration.
- API impact: additive `GET /api/customers`, additive `GET`/profile action on `/api/customers/[id]`, and additive `POST /api/customers/[id]/followups`; the legacy customer-summary PATCH contract remains compatible.
- Configuration/security impact: none beyond stronger same-tenant database constraints.
- Incidental refactoring or unrelated development: none.

## DATABASE_CHANGE

- `ADD ONLY`: nullable `Customer.currentStageId`, nullable `Customer.lastFollowUpAt`, composite uniqueness needed by tenant-bound foreign keys, indexes, and `CustomerTagAssignment`.
- `MODIFY`: none. Existing legacy `Customer.stage`, `BattleRecord`, `SalesFollowupDraft`, `CustomerCategory`, stage definitions and BusinessPack data remain in place.
- `DELETE`: none.
- Legacy-stage handling: no migration `UPDATE`; old rows remain with `currentStageId = NULL` until a user explicitly selects a stage.
- Migration identity: `20260928010000_customer_operations_minimal_loop`; fresh local chain reached 23 migrations, and a second deploy reported no pending migration.
- Rollback path: application rollback to v1.2.4 can leave additive nullable columns/table in place. Strict schema reversal would be destructive and requires a verified backup plus separate authorization; it is not part of this development stage.

## Experiments, Tests, and Performance Results

- Prisma schema validation: PASS.
- TypeScript `--noEmit`: PASS.
- Scope guard and diff whitespace check: PASS.
- Production Webpack build: PASS; all 29 static/dynamic page groups completed, including the new customer follow-up API route.
- Fresh PostgreSQL migration chain: PASS, 23 migrations; second deployment: `No pending migrations to apply`.
- Customer-operation contract acceptance: PASS for additive migration, no CRM/follow-up duplicate, no category relation, BattleRecord authority, AI-draft separation and transaction usage.
- Database acceptance: PASS for no legacy-stage mapping, default tenant stage, profile/tag association, cross-tenant stage/tag rejection, manual BattleRecord creation, zero AI drafts, stage-definition immutability and tenant isolation.
- Transaction fault injection: PASS. A database trigger forced the customer update to fail after the BattleRecord insert point; the transaction left no orphan record.
- Real production-auth browser acceptance: PASS for sales profile edit, tag association, customer-stage change, manual follow-up, sales denial on stage-definition API, administrator access, cross-tenant denial, desktop and 390px layout.
- Adjacent regressions: enterprise operation config PASS; enterprise lifecycle PASS; customer-context PASS; all 29 WeCom Sales P0 tests PASS.
- Synthetic fixtures: cleaned after every database/browser run.

## Success or Failure Analysis

The implementation passed because it keeps configuration definitions and customer instances separate, derives tenant identity exclusively on the server, enforces the tenant pair again in database foreign keys, and commits each multi-entity customer mutation as one transaction. `BattleRecord` remains the only official follow-up record, while AI candidates retain their existing explicit-confirmation path through `SalesFollowupDraft`.

The first browser start failed because Next.js Turbopack rejects the intentionally reused external `node_modules` junction; the same source then passed through the supported Webpack path without copying dependencies. The first browser login attempt clicked before client hydration and was replaced by the existing server login API for fixture setup. The first mobile assertion reloaded the advisor URL rather than the follow-up URL; navigation was corrected to the real action-log entry. These were test-harness issues, not product changes.

## Current Conclusion

The v1.2.5 implementation is locally complete and passes schema, build, real database, transaction-failure, browser, role and tenant-isolation acceptance. It is not an official release: owner acceptance, commit/push authorization, change-scope approval and production release approval are still missing.

`BLOCKER=BLOCKED_OWNER_ACCEPTANCE_MISSING`

## Known Risks and Open Items

- Owner acceptance is required through the real customer profile and follow-up entry before the candidate may enter the official GitHub/release workflow.
- No production backup, production migration, image, deployment or rollback validation has been performed; none was authorized.
- Strict schema rollback is destructive. Normal application rollback should retain the additive nullable schema.
- Historical legacy stages remain intentionally unmapped and require explicit user selection.

## Rollback Conditions and Procedure

- Before commit: discard only the listed v1.2.5 working-tree changes and generated acceptance evidence.
- After a future application release: return to the verified v1.2.4 artifact while leaving additive nullable schema in place.
- Restore a pre-deployment backup only for verified data corruption and only after separate destructive authorization.
- Trigger rollback if customer operations cross tenant boundaries, a sales user can mutate stage definitions, a follow-up leaves an orphan record, or the legacy stage data is transformed without user action.

## Related Versions

- `PLATFORM_ENTERPRISE_LIFECYCLE_V11`
  - Relationship: production and rollback baseline.
  - Reason: v1.2.4 is the current production identity and defines the active-enterprise access boundary that remains unchanged.
- `BUSINESSPACK_PRODUCT_MODEL_V123`
  - Relationship: customer-stage and template-instance foundation.
  - Reason: customer instances must point only to tenant-owned stage definitions and never modify the industry template.
- `ENTERPRISE_OPERATION_CONFIG_V11_WHOLE_WOOD_BUSINESSPACK_V1`
  - Relationship: customer tags, seven stages and sales-read-only configuration definitions.
  - Reason: v1.2.5 associates existing tenant configuration to customers without changing BusinessPack initialization.
- `WECOM_SALES_P0`
  - Relationship: AI draft versus official record boundary and WeCom sales workspace.
  - Reason: manual follow-up must reuse `BattleRecord` while preserving explicit confirmation for AI drafts.
- `MAIN_ALIGNED_SALES_WORKSPACE_CANDIDATE_V1`
  - Relationship: desktop customer/advisor/action-log entries.
  - Reason: the new controls are added to the existing entry points rather than creating a CRM navigation system.

## Historical Records Actually Read

- `PLATFORM_ENTERPRISE_LIFECYCLE_V11`: restored the v1.2.4 production baseline, rollback identity, access status and release boundaries.
- `BUSINESSPACK_PRODUCT_MODEL_V123`: restored the industry-template versus enterprise-instance split and eight-field customer-stage model.
- `ENTERPRISE_OPERATION_CONFIG_V11_WHOLE_WOOD_BUSINESSPACK_V1`: restored the initialized 6/8/7/12/20 configuration counts and sales read-only definition boundary.
- `ENTERPRISE_OPERATION_CONFIG_V1`: restored the original customer tags/stages and tenant-scoped administrator configuration model.
- `WECOM_SALES_P0`: restored `SalesFollowupDraft` as a proposal and `BattleRecord` as the official record.
- `MAIN_ALIGNED_SALES_WORKSPACE_CANDIDATE_V1`: restored the existing customer sandbox and action-log information architecture.

## Historical Context Impact on Decisions

- V1.2.4 remained the immutable production/rollback baseline; no lifecycle or login code was modified.
- V1.2.3 required customer state to reference tenant instances, so both application validation and composite database foreign keys use `enterpriseId`.
- BusinessPack V1.1 established stage/tag definitions as administrator configuration, so sales operations edit only customer associations and current stage.
- WeCom Sales P0 established the explicit AI-draft confirmation boundary, so manual follow-up bypasses AI drafts and creates a BattleRecord directly only after a human submits the form.
- The aligned sales workspace established the existing entry points, so no CRM shell or new top-level product area was created.

## Evidence

- `docs/acceptance/v125-customer-operations-desktop.png` — authenticated sales follow-up flow at desktop size.
- `docs/acceptance/v125-customer-operations-mobile.png` — same flow at 390px with no horizontal overflow.
- `scripts/customer-operations-acceptance.js` — additive/model/transaction contract.
- `scripts/customer-operations-database.js` — fresh database, tenant constraints and forced rollback acceptance.
- `scripts/customer-operations-browser.js` — production-auth role and real-entry browser acceptance.
- Local command output in this task for migration, schema, build and regression verification.

## Index Update

- `docs/version-history/INDEX.md` updated: `true`.
