# MARKETCLAW_V1411_MOBILE_RELEASE

- Date: 2026-10-11; author: Codex under owner instruction.
- Status: BLOCKED_FINAL_UI_RELEASE_IDENTITY_CONFLICT.
- Latest owner acceptance (2026-10-11): all four displayed layouts including restored three-level selector and truthful single-result state explicitly confirmed. No further UI changes. Live GitHub v1.4.11 remains immutable at 6250168, which excludes those final edits. Existing local release and image workflows reject replacement of that tag/image; publishing the final UI requires a new explicitly approved immutable version. No tag rewrite, workflow weakening, image build, CI rerun or production operation was attempted. Earlier restore-network gate remains an outstanding predeployment safety prerequisite after version resolution.
- APPROVED_VERSION=v1.4.11. Owner explicitly selected a new version, authorized the complete local → GitHub → server procedure, and required phone acceptance after deployment. No repeated phase approval required.
- Objective: deliver the already completed compact four-entry mobile UI, not additional functionality or a new release system.
- Production baseline: v1.4.9 / e4c576ff2441af3ec661ef214d2cb3c7d88eaeca. Preserve its application image/configuration as direct rollback.
- Fixed application: fae0af26af260a99b111fd620ed4e471dec11159. Existing v1.4.10 tag/image at df04deb remain unchanged and are not substituted for this UI.

## CHANGE_SCOPE

- Existing UI: components/smart-reply-panel.tsx, components/wecom-sales-workspace.tsx, components/wecom-sales-workspace.module.css, components/customer-operations/customer-manual-followup-form.tsx. Compact header, one safe-copy action, advisor judgment plus one action, folded catalog/history; populated followup fields remain visible for human confirmation.
- This release continuation: exact v1.4.11 profile and negative tests in scripts/wecom-p0-release-scope.js and its test, existing GitHub gate version, existing master/history and this record. No application changes after the fixed UI commit.
- Previously prepared DataZone-safe main-application changes and short-index compatibility fix are inherited. No upload, review submission, permission enabling, production callback/key change or real chat processing. Disconnected status stays truthful.
- No OAuth, tenant/member relationship, customer/knowledge data, shared Nginx or unrelated project changes. No incidental refactoring or new release tooling.

## DATABASE_CHANGE

ADD ONLY: nullable WecomSmartReplyResult.conversationScope and unique WecomSmartReplyResult_scope_message_key (38 bytes). Preserve old unique index and existing data. This migration has not previously run on production at the last read-only observation; recheck current state before deployment. Restore the new full backup in isolation and rehearse migration before production. Application rollback to v1.4.9 uses the compatible forward schema; no automatic destructive database restore.

## Verification and stop conditions

- Reuse unchanged local TypeScript/current-conversation checks, actual-component layout evidence at 320/390/768/1024/1440px, and PostgreSQL index/rollback tests. Layout fixtures are synthetic and not phone/OAuth/DataZone acceptance.
- Execute the new version profile tests and exact committed-scope check, security scan, then required GitHub gate on the final commit. Build one new immutable official image after that gate; no repeated local full matrix or dependency installation.
- Before cutover: current read-only topology/image check, full database/storage/deployment backup with verified restoration, retained v1.4.9 image and environment, migration rehearsal and candidate routes/health/build identity. Post-cutover failure restores the previous healthy app.
- Necessary gate failure stops this attempt without automatic repeated fixes/retries. Physical phone acceptance remains pending until the owner operates the updated production entry.

## Related Versions and history read

- MARKETCLAW_V1410_PRODUCTION_RELEASE (original read): short-index/recovery evidence, immutable old image conflict, actual UI sources and layout evidence; do not overwrite v1.4.10 or repeat passed checks.
- WECOM_DATAZONE_V1410_CLOSURE (original read): independent review package, honest disconnected state, no real E2E claim and forward-compatible schema.
- WECOM_CONVERSATION_V1410_PHASE1 (original read): official approval/configuration remains external; no production permission changes as part of this app release.
- WECOM_ENTRY_RECOVERY_V149 (original read): preserve successful mobile OAuth and exact existing shared-host rollback route.

## Production acceptance

DEPLOY_STATUS=STOPPED_BEFORE_MIGRATION_AND_CUTOVER; VERSION=v1.4.9; COMMIT=e4c576ff2441af3ec661ef214d2cb3c7d88eaeca; HEALTH_STATUS=HTTP_200_APP_AND_PROXY_HEALTHY_ZERO_RESTARTS; ROLLBACK_READY=V149_UNCHANGED_EXISTING_VERIFIED_BACKUP_RETAINED_NEW_BACKUP_RESTORE_PENDING; SCOPE_AUDIT=PASS_60_EXACT_PATHS; REGRESSION_STATUS=LOCAL_DELTA_AND_FULL_GITHUB_PASS_NEW_PRODUCTION_NOT_RUN; BLOCKER=BACKUP_RESTORE_NETWORK_POOL_EXHAUSTED. Physical phone and DataZone real E2E: NOT_RUN for this candidate.

## Actual execution result

- 2026-10-11 local operation acceptance: PASS on frozen `6250168a23b79269bd2470e222b06f7614c8b1d6`, using the existing application and installed Node/PostgreSQL, not the static preview. Dedicated loopback database `marketclaw_v1411_ops`, synthetic enterprise/sales account/customers only; all 29 migrations applied. Actual UI login, API handlers and database were used without mocked responses or fabricated WeCom identity. Copy wrote all 89 expected characters to the clipboard. Explicit save returned HTTP 201; confirmed draft and linked record persisted, including edited summary and next action, and remained visible after reload. Customer A → B cleared A's question/reply/form; B showed only its original history; returning A showed its saved record, not B's history. Database readback: one record per customer, B unchanged. This is local manual-context operation acceptance only, not real phone, JS-SDK customer switching, AI quality or DataZone E2E acceptance. Screenshot: `docs/acceptance/v1411-local-operations-saved.jpg`; one-time fixture launcher: `docs/acceptance/v1411-local-operations.cjs`. No application changes, image rebuild, GitHub push, production writes or messages sent. Temporary actual-app and database processes stopped after acceptance; layout preview remains for owner confirmation. Production root redirects to login, final HTTP 200. Owner appearance confirmation remains pending; do not resume production/network remediation before it.

- Subsequent owner instruction: pause production until the owner sees/confirms the UI; use lightweight local preview, then reuse the already validated immutable artifact. Local preview at `http://127.0.0.1:33448/` serves only explicitly allowlisted existing actual-component HTML/images plus a small preview index, on loopback only; no database/backend requests, Docker, new build, GitHub run or production operation. In-app browser inspection confirmed four layouts and material disclosure expansion. Synthetic/layout-only scope is displayed; copy/save/auth and real-phone acceptance remain unverified. Temporary preview process PID20100 (execution session40114) stays available for owner review and should stop when that review ends. Application source, release tag/image and prior tests remain unchanged. The restore-network gate remains unresolved; do not cut over before owner confirmation and valid restore verification.

- Frozen release commit: `6250168a23b79269bd2470e222b06f7614c8b1d6`; immutable v1.4.11 tag object: `e0f7b2b9d7a1d123bfb36a06a29753140a03f7d4`. Local and GitHub release identities agree. PR 74 is attached and its candidate head was independently confirmed before tagging.
- Local delta: 9 release-profile tests PASS; exact committed scope 60 paths PASS in the reused clean worktree; security residue scan PASS with all secret counts zero. Unrelated dirty knowledge and maintenance files excluded.
- Required GitHub Release Gate `38127220943`: SUCCESS, all 53 steps. Official image workflow `38127593342`: SUCCESS. No failed assertion disabled; no automatic test rerun or additional feature work.
- Image manifest: `sha256:fef4f4031216271444d3aa10224251aee5393b0c127ed79856ebb4aa8a1ef4fa`. Official archive: `marketclaw-v1.4.11-6250168a23b79269bd2470e222b06f7614c8b1d6.tar`; SHA-256 `0dc8ab927cadaea2037f2d3c2f18c6ffeed798cb286465c30966b59d8220281b`. Server independently verified the archive against trusted GitHub metadata and its checksum file. No on-server source edits/builds.
- Local metadata: `release-artifacts/v1411-6250168/release-build.json` under the shared project workspace. Server artifact directory: `/opt/marketclaw/release-artifacts/1.4.11-6250168a/`. Preserve these exact artifacts for resumption; do not rebuild or overwrite tags.
- A first shell-transport wrapper failed parsing before invoking deployment. Read-only checks confirmed the repository deployment script passed `sh -n`, with no deployment log or new backup yet. Direct invocation then ran the existing approved script once; this was not a retry of a failed safety gate.
- New database/storage/deployment backup files exist in `/opt/marketclaw/backups/1.4.11-6250168-predeploy/` (280 KiB). The database dump list was readable. At isolated restore network creation Docker returned **`all predefined address pools have been fully subnetted`**. The script stopped; `databaseRestoreVerified=pending`. This backup is NOT declared restore-verified or sufficient to authorize cutover. Final checksum manifest was not yet produced.
- No production migration, image activation or cutover occurred. The attempted restore container/network is absent. No shared Docker pool, network, Nginx, other project, callback, permission, business record or historical backup was changed/deleted. No deploy retry after the necessary gate failure.
- Post-stop checks: exact original v1.4.9 app/container/image unchanged; app and proxy healthy with zero restarts; public HTTP 200; four entry-to-OAuth-start route probes and unauthenticated admin guards PASS. No employee OAuth code was submitted, so these probes are not phone acceptance. Migration row count remains zero. Six existing shared/deployment configuration hashes match the previous verified baseline.
- Existing v1.4.9 verified backup `/opt/marketclaw/backups/v149-entry-recovery-e4c576f/` remains (284 KiB); v1.4.9 application and older recovery assets remain untouched. New image/archive and transfer ZIP are retained because this release remains incomplete; no asset cleanup is performed while recovery/release evidence may be needed.
- Single next action: resolve only the isolated restore network allocation prerequisite without modifying/deleting shared networks (first verify whether an existing dedicated isolated network can safely be reused, or obtain an approved non-conflicting dedicated subnet). Do not skip restore verification or reuse the partially completed backup as trusted. No such network change or script change has been made in this attempt.
