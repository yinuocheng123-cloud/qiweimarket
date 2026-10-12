# MARKETCLAW_V1410_PRODUCTION_RELEASE

- Version ID: `MARKETCLAW_V1410_PRODUCTION_RELEASE`
- Date: 2026-10-11
- Status: `BLOCKED_RELEASE_IDENTITY_CONFLICT`
- Modules: v1.4.10 main application, additive DataZone result scope, immutable GitHub image, shared-host release automation
- Production baseline: v1.4.9 / `e4c576ff2441af3ec661ef214d2cb3c7d88eaeca`
- Reviewed application commit: `29938d16c164915629ec10c57f2bf8c39cab9da7`
- Release candidate: pending final scope/profile commit and GitHub Release Gate

## Objective and authorization

### Latest final instruction and read-only result (2026-10-11 16:59 CST)

- The owner explicitly removed the old seven-screenshot comparison prerequisite and moved physical-phone acceptance after deployment. The earlier owner-acceptance pause below is historical, not the current release blocker.
- Local UI candidate is `fae0af26af260a99b111fd620ed4e471dec11159`. Its four frontend changes and unchanged layout/TypeScript/current-conversation results are retained; the short-index and migration/rollback evidence remains valid. No unnecessary test rerun or further code changes were made.
- Read-only `git ls-remote` confirms GitHub `v1.4.10` still points to `df04deb9495db283ed67503c93a93898c9338916`, before those UI changes. Image workflow `38125437378` is successful for that exact older commit; its immutable image digest is `sha256:e2ed918ede42bfb985c263293ebbb0c6b7e437bc754d5e12c8c4ee5a0be582ba`. The existing release workflow explicitly refuses an existing image tag. Thus this image cannot deliver the requested UI, and rebuilding different code under the same identity would violate the immutable release gate.
- Single blocker: a new immutable release identity for the UI candidate is needed. Do not overwrite/delete the existing tag or image, bypass that gate, or deploy the pre-UI image. No release retry was started. Confirming a different release version is a target change, not a repeated request for the already approved normal deployment steps.
- DEPLOY_STATUS=NOT_STARTED; VERSION=v1.4.9; COMMIT=`e4c576ff2441af3ec661ef214d2cb3c7d88eaeca` (last verified running commit); HEALTH_STATUS=HTTP_200 with live `X-Marketclaw-Release: v1.4.9`; ROLLBACK_READY=existing assets unchanged, fresh predeployment verification not run; SCOPE_AUDIT=only status documentation in this continuation; REGRESSION_STATUS=prior local UI and index results retained, new-candidate GitHub/production checks not run; BLOCKER=RELEASE_IDENTITY_CONFLICT.
- Physical phone and DataZone real E2E remain NOT_RUN for the new UI. Production, databases, callbacks, external authorization, shared services and backups were not changed.

### Latest owner correction: product UI before deployment

- Owner stopped the release to prioritize the four mobile pages. Stopped only the confirmed GitHub archive download process; preserved commits, tag and published image. No production backup/migration/cutover had started.
- Index fix is complete: `fdc0d49` plus exact profile `df04deb9495db283ed67503c93a93898c9338916`; isolated migration/rollback PASS, clean Prisma generation PASS, 31 related tests PASS, full GitHub gate `38125134977` SUCCESS (53 steps), official image `38125437378` SUCCESS. Immutable v1.4.10 tag/image remain that exact pre-UI-correction candidate and must not be overwritten or represented as containing later UI changes.
- Actual UI changes now exist in four frontend files: compact header/context, one WeCom copy action without redundant identical length options, truthful question/source status, advisor judgment plus one action, concise material cards/folded catalog, folded history and compact manual-followup view. Populated AI/extra followup fields remain expanded for human verification; no new save/send behavior.
- CHANGE_SCOPE: `components/smart-reply-panel.tsx`, `components/wecom-sales-workspace.tsx`, its CSS, and optional compact rendering in `customer-manual-followup-form.tsx`; one-shot layout evidence and this existing master/history. No API, OAuth, DataZone program, tenant, shared-service or new release-system changes. DATABASE_CHANGE=NONE for this UI correction; preserve already verified short-index migration.
- Frontend skill applied content-first compact layout and truthful empty states, without introducing a design system or new module.
- Verification: TypeScript and 15 current-conversation safety contracts PASS. Actual React components rendered with explicit synthetic fixture state in Edge at 320/390/768/1024/1440px; no horizontal overflow; one copy action and two advisor sections asserted. Four v1.4.9-source versus local-source screenshot pairs and disconnected-state screenshot recorded under `docs/acceptance/v1410-mobile-layout/`; this is layout-only, not hydrated interaction, phone, OAuth or DataZone acceptance.
- The referenced seven owner phone originals are not available in current context or the project image inventory; requested existing path/original attachments without asking to log in or reshoot. No access to the owner's phone is available. Required real phone acceptance remains `BLOCKED_OWNER_ACCEPTANCE_MISSING`; local screenshots cannot replace it.
- DEPLOY_STATUS=NOT_STARTED; production remains healthy v1.4.9/e4c576f; original backup and rollback assets retained. No new external program submission/permission write. Next action is original-screenshot/real-mobile acceptance of the visible UI, then select an exact immutable candidate for the authorized release; never silently overwrite the existing tag or reuse its CI for changed UI.

The owner explicitly approved v1.4.10 for the complete local → GitHub → production workflow and authorized normal backup, migration, candidate verification, production activation and MarketClaw-only rollback without repeated approvals. DataZone program review remains a separate external lifecycle and is not represented as live capability.

P0 acceptance: exact local/GitHub/production commit and version identity; immutable GitHub-built image; trusted database/storage/deployment backup with isolated restore; additive migration and v1.4.9 application rollback compatibility; candidate and public health; four OAuth entry routes; correct formal enterprise authorization relation and 29 knowledge rows; no other project/container/config change.

## CHANGE_SCOPE

- Main application: previously reviewed v1.4.10 DataZone result isolation, honest disconnected states, compact mobile modules and safe copy.
- Database: add nullable `conversationScope` and its scoped unique index. Preserve the previous unique index so the v1.4.9 Prisma client remains application-rollback compatible.
- Release gate: add exact v1.4.10 scope, DataZone/current-conversation/database isolation, one-click contract and residue scan.
- Release automation: one local PowerShell entry delegates to existing PR gate and immutable-image workflow; the server runner accepts only fixed GitHub artifacts under `/opt/marketclaw`, creates and restore-verifies a new backup, rehearses migration, tests candidate, activates production, verifies database/routes, and rolls back only MarketClaw on failure.
- DataZone review tar: remains review-only and is not uploaded or activated by the main application release.
- Unrelated local files, other projects, shared Nginx global configuration, formal customer/business data and historical backups: excluded.

## DATABASE_CHANGE

- ADD ONLY: nullable `WecomSmartReplyResult.conversationScope`.
- ADD ONLY: scoped unique index on enterprise/customer/scope/message.
- PRESERVE: existing enterprise/customer/message unique index for v1.4.9 application rollback compatibility.
- No backfill, update, deletion or destructive transformation.
- Migration must first pass against the newly restored isolated backup. Production failure after migration uses application rollback on the forward-compatible schema; database restore is not automatic.

## Predeployment evidence and stop conditions

- Local protocol/current-conversation/WeCom regressions, Prisma, TypeScript, optimized build and DataZone image tests passed before release authorization.
- Current production observed read-only as v1.4.9, healthy, zero restart, with v1.4.8 rollback assets, v1.4.9 backup, dedicated MarketClaw PostgreSQL and unrelated project containers healthy.
- Any local/PR/image gate, artifact identity, backup/restore, migration rehearsal, candidate/public probe, database fact or unrelated-container identity mismatch stops the release. A failure after formal activation invokes application rollback.
- Real DataZone message E2E remains external pending and is not a main-application release blocker because the runtime fails closed while per-corp configuration and official permission are absent.

## One-click entry

`scripts/release-production.ps1` is the single operator entry after exact owner approval. It runs local gates, GitHub push/PR checks, immutable tag/image, artifact verification/transfer and the formal-slot server runner. The server's root-readable topology profile and SSH/GitHub credentials stay outside Git. `scripts/release-production.test.js` and shared-host release-gate tests verify ordered execution, path/version rejection, backup/restore, migration compatibility and rollback markers.

## Rollback and lifecycle

## CI loopback gate correction (2026-10-11)

- Failed run `38123553055` rejected the workflow's dedicated PostgreSQL service at loopback port 5432; its test-only guard previously accepted only five-digit ports.
- Minimal correction: parse the URL and require exact loopback/PostgreSQL; allow port 5432 only in GitHub Actions with the fixed `marketclaw_gate` account and database. Remote hosts, query overrides, ordinary-environment 5432 and other accounts/databases remain rejected. No production/runtime/configuration change.
- Local verification: 11 URL safety boundary cases and 23 related protocol/current-conversation/release tests passed; residue scan passed. Reuse previous full local results at `927e2ef7c97b9844d870f465a417bdba959a9409` because application, dependencies and test environment remain unchanged. The exact new commit must still pass the required GitHub gate, including the real isolated-database test.

## Retained release assets

### Authorized short-index correction (2026-10-11)

- Read-only production query confirmed zero migration-history rows and zero `conversationScope` columns before editing. Only the undeployed candidate migration is corrected; no executed production migration is rewritten.
- CHANGE_SCOPE: Prisma explicit index map, candidate CREATE/DROP INDEX, isolation/rollback assertions, schema contract assertion and formal-slot index lookup now use the unique 38-byte name `WecomSmartReplyResult_scope_message_key`. Refresh only the affected deployment file hash and exact candidate identity. No business logic, OAuth, authorization or DataZone program change.
- DATABASE_CHANGE: same ADD ONLY column/unique index; previous index and all existing rows preserved. No change to indexed columns or uniqueness semantics.
- Real local PostgreSQL verification: all 29 migrations applied to a fresh synthetic loopback database; tenant/employee/customer isolation, exact unique-index definition, rollback and reapply, and retention of the v1.4.9 index PASS. Database stopped after the test. Prisma validate PASS; initial local client generation encountered a Windows DLL lock, so the DB test reused the existing API-compatible client; clean release workspace/CI generation remains required.
- Related Node contracts and residue scan PASS after synchronizing the explicit index-map assertion. Runtime dependency lock contains the same 444 entries and only the deployment script hash changes. Previous unrelated runtime checks remain reusable; necessary GitHub gate still required on the new exact candidate.
- Context read: current production-release record, DataZone closure and phase-1 originals; v1.4.9 original confirms immutable artifact/rollback route. They preserve separate external DataZone acceptance and the already accepted OAuth flow; no new audit or feature scope.

### Latest attempt: stopped before release tag and production (2026-10-11)

- Local/GitHub candidate: `cdd73b439523ff34aaa04b5d7fda38594527137b`, v1.4.10.
- CI run `38124619556`: FAIL. The loopback guard now accepts the actual isolated service; synthetic isolation passes, then migration rollback verification fails with `scoped index missing`.
- Single blocker: the scoped index identifier in migration/test/server gate is 65 ASCII bytes, exceeding PostgreSQL's default 63-byte identifier limit; full-name equality cannot match the stored truncated identifier. Required next correction is consistent explicit index naming within the limit and targeted migration/rollback validation. No automatic retry or follow-on patch was performed after this required gate failed.
- DEPLOY_STATUS=NOT_STARTED; HEALTH_STATUS=v1.4.9 healthy, public HTTP 200; VERSION=v1.4.9; COMMIT=`e4c576ff2441af3ec661ef214d2cb3c7d88eaeca`.
- Existing rollback image and backup assets remain unchanged; no new production backup, migration, cutover, tag or image was created in this attempt. SCOPE_AUDIT=minimal test guard and release record only. REGRESSION_STATUS=local targeted PASS, required GitHub gate FAIL. BLOCKER=scoped index name exceeds PostgreSQL identifier limit.

- Current N: v1.4.9. Current N-1: v1.4.8.
- On successful v1.4.10 release, immediate application rollback becomes v1.4.9; the new predeployment backup is the data/schema recovery source.
- No historical backup, production image, volume or customer data is deleted by this release.
- A post-release read-only asset inventory is required; cleanup requires separate authorization.

## Related Versions and history read

- `WECOM_DATAZONE_V1410_CLOSURE`: same runtime candidate and external-review boundary; its program review status must not be promoted to real E2E.
- `WECOM_CONVERSATION_V1410_PHASE1`: same DataZone protocol; confirms program/permission actions are external and separate.
- `WECOM_MOBILE_CONVERSATION_AUDIT_V1`: preserves honest disconnected UI and no automatic sending.
- `WECOM_ENTRY_RECOVERY_V149`: direct production baseline and proven immutable-image/backup/candidate/formal-slot deployment; reused without repeating OAuth or employee-binding work.
- `WECOM_TOOLBAR_OAUTH_V148`: retained rollback identity and prior full backup/authorization repair.
- `V126_PRODUCTION_RELEASE_ATTEMPT`: historical cutover failure; requires automatic application rollback and public HTTP verification after activation.

The recent three original records and the directly related production release/rollback records above were read before implementation. They determined the additive schema change, formal-slot deployment, no shared Nginx edits, separate DataZone lifecycle and automatic rollback design.
