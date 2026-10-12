# WECOM_ENTRY_RECOVERY_V149

- Date: 2026-10-10
- Author: Codex, requested by the MarketClaw owner
- Status: PRODUCTION_V149_DEPLOYED_PENDING_REAL_MOBILE_ACCEPTANCE
- Production baseline: v1.4.8 / d53fe841d88c4ebb44a4ac1ddeb8e8c2f8728d31
- Repository baseline: 3c3d3cdd2604ce6c1bd0ba2d79c0f2aed8f2307e (v1.4.8 plus already completed maintenance/evidence; application sources unchanged)
- Candidate: v1.4.9
- Modules: four toolbar entry routes, workspace page authentication fallback, application-only redacted diagnostics

## Single objective and acceptance

From the real mobile customer-chat toolbar, smart reply must complete legitimate WeCom OAuth and open the correct feature without email/password input. Preserve all four independent targets, identity validation, tenant isolation, customer context and existing roles. No authorization/member/license repairs, database migration, shared configuration or unrelated feature work. Final owner phone click occurs only after the repair is deployed; technical tests are not phone acceptance.

## Evidence and root-cause boundary

- Owner reports repeat real-mobile failure on v1.4.8, including approximately 18:39 Asia/Shanghai. Scoped application logs show a direct-entry OAuth fallback/start at 18:37:52, but no callback through the subsequent 18:47 inspection. Other visible 18:29:32 events are labelled operator probes, not real employee success. Existing access logs cannot reconstruct the missed request. Do not claim an observed callback failure or cookie failure from this absence alone.
- Executable local reproduction: a valid signed authVersion=0 cookie passes the proxy, which does not query identity revocation. The page guard then correctly rejects an identity at authVersion=1 but incorrectly sends this WeCom entry to the password login page. All four paths reproduce this missing OAuth recovery. A second deterministic entry defect is reliance on the wxwork UA marker for unauthenticated direct URLs: clients without that marker go straight to password login.
- These are confirmed application defects repaired here. Which branch handled the owner's exact historical request remains unobserved; the new application events close that diagnostic gap without asking the owner to extract URLs or credentials.

## CHANGE_SCOPE

- `proxy.ts`: unauthenticated four-entry URLs start OAuth independently of UA; detected WeCom clients refresh an existing signed session before entering the page; the OAuth-return marker prevents repetition but never authenticates. Log only fixed event/target names and booleans for toolbar requests and login-page arrival.
- `lib/auth/workspace-page-identity.ts`: after the unchanged identity/role checks fail, only the four toolbar paths recover via existing OAuth; failed OAuth returns stop at explicit status. Other pages, platform routing and unexpected database errors retain their behavior. Log accepted role or denied branch, never identity values.
- `components/wecom-sales-page.tsx`, `app/wecom/status/page.tsx`: pass the loop-prevention flag and display an explicit denied-identity message. Customer queries and tenant filters are unchanged.
- Tests: `scripts/wecom-real-entry-routing.test.js`, `scripts/identity-entry.test.js`, `scripts/wecom-entry-recovery.test.js`, `scripts/wecom-entry-recovery.browser.js`.
- Existing release profile/workflow gain only this exact version and test invocation; previous profiles and rejection tests remain enforced. No new release infrastructure.
- Records: this version, existing index/master SOP and v1.4.8 actual-failure evidence.
- No incidental refactoring, dependencies, provider API/session format changes, credential changes, or additional roles.

## DATABASE_CHANGE

NONE. No schema, migration, production data write, binding mutation or extra administrator authority. The only database fixtures are synthetic members in a new loopback-only local acceptance database; they are removed by the test.

## Verification

- Targeted executable tests: 14/14 PASS, including stale authVersion, disabled/missing identities, disabled tenants, invalid role, forced password change, OAuth-return failure, unrelated-page routing and unexpected database error propagation.
- Existing third-party OAuth/state/member/cancellation/tenant-isolation acceptance: PASS. No production authorization/member recheck performed.
- TypeScript: PASS before browser startup and after task-generated reference cleanup.
- Local Edge browser on the actual Next application with required authentication and synthetic PostgreSQL: PASS for all four targets, each with missing/stale Cookie and present/missing wxwork UA; fresh synthetic session enters its own tenant; stale/invalid return stops at explicit status; sales admin API remains 403. Stops after observing the real official OAuth redirect response; it does not fabricate a provider callback or prove real phone OAuth.
- Browser harness correction: initial sandbox network restriction and an incorrect assumption that Playwright intercepts all HTTP redirect URLs prevented its boundary assertion. The final runner observes the application's real OAuth-start 302 then closes the context; no application workaround or assertion removal was used. Temporary Next/loopback database were stopped after passing, with only task-generated resources eligible for cleanup.
- Browser-accepted application commit: a1d4a16c716b66103abf653f1379e34722af1b5d. Subsequent exact release-profile metadata does not alter runtime code.
- Production mobile result: NOT_YET_RETESTED_AFTER_PATCH. No new release is claimed by this preparation record.

## GitHub result and current release boundary

- Fixed release candidate: `e4c576ff2441af3ec661ef214d2cb3c7d88eaeca`; branch `codex/wecom-entry-recovery-v149`; Draft PR https://github.com/yinuocheng123-cloud/qiweimarket/pull/74.
- Complete existing Release Gate https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/38046665569: SUCCESS on that exact commit, including exact scope, tenant/authentication/WeCom checks, dependency security audit, application build and container integration. No failed assertion, gate or test was disabled.
- Only the task-generated `.tmp-v149-entry-pg` and `.tmp-v149-next` directories were removed after their processes stopped and exact paths were validated. Synthetic fixture rows had already been removed by the runner. Existing dirty knowledge scripts, maintenance files and generated Next file remain excluded from commits.
- Exact v1.4.9 approval was requested once with candidate commit and zero database/shared-configuration scope. No approval response has yet been received. The old v1.4.8 approval is not reused for v1.4.9. No official tag/image publication, production configuration, application restart or database operation has occurred for this patch.
- `DEPLOY_STATUS=NOT_DEPLOYED_APPROVAL_PENDING`; `VERSION=v1.4.8_CURRENT_PRODUCTION`; `COMMIT=d53fe841d88c4ebb44a4ac1ddeb8e8c2f8728d31`; `HEALTH_STATUS=HEALTHY_AT_SCOPED_READ_ONLY_OBSERVATION`; `ROLLBACK_READY=V148_RETAINED_FOR_CANDIDATE`; `SCOPE_AUDIT=PASS_16_EXACT_PATHS_FOUR_RUNTIME_FILES_NO_DATA_OR_SHARED_CHANGES`; `REGRESSION_STATUS=PASS_LOCAL_REAL_BROWSER_AND_FULL_GITHUB_GATE`; `BLOCKER=EXACT_V149_RELEASE_APPROVAL_MISSING`. Real mobile success remains unverified until deployment and the single owner click.

## Deployment and rollback conditions

### Exact owner approval and predeployment backup

- Owner explicitly approved `APPROVED_VERSION=v1.4.9` and `APPROVED_COMMIT=e4c576ff2441af3ec661ef214d2cb3c7d88eaeca`, including the existing backup/deployment/health procedure. The approval is accepted; it will not be requested again for this target.
- The immutable v1.4.9 tag points to that exact gated commit, not the later documentation-only branch head. Official image workflow run `38047318191` is in progress. Operational probes and records added after approval are not substituted into the approved application artifact.
- Fresh full backup `/opt/marketclaw/backups/v149-entry-recovery-e4c576f/`: database SHA-256 `5377aa71de1da4b2becc582dfedb1a232d422685ab041d0adb7ec6dea71c0afa`; storage SHA-256 `7d8712c6a14700ef31328f8452c0e399144f809e3314dab07dc5d1bdc6cc7d6f`; deployment SHA-256 `a94425b09c01eea22a17f0a719424a3a769b5042c3df3f4109f21b36920baf5d`.
- Complete database restoration passed in a networkless, 0.5 CPU/512 MiB temporary PostgreSQL with exit-on-error; restored formal knowledge count is 29. Only that temporary container was removed. Existing databases, volumes and backups were untouched.
- Fresh running rollback observation: v1.4.8 image `sha256:854df49650453c88273e4cd40ee9816ec9cf8b84599796d13a6cb09d78fb4d06`, healthy, restart count 0; retained `.active.env` exists. Public upstream remains the existing loopback 3254; no edge switch or shared configuration change is planned.

Use the established local → GitHub PR/Release Gate → immutable image → existing MarketClaw app/internal proxy deployment. No shared edge edits, service restarts, binding repairs or data restores. v1.4.8 image and active environment remain the direct application rollback; existing verified backups remain untouched. Exact release approval is required before official tagging or production deployment.

## Production result — 2026-10-10 19:22 Asia/Shanghai

- `DEPLOY_STATUS=DEPLOYED_PENDING_REAL_MOBILE_ACCEPTANCE`; `VERSION=v1.4.9`; `COMMIT=e4c576ff2441af3ec661ef214d2cb3c7d88eaeca`; `HEALTH_STATUS=PASS_PUBLIC_200_APP_AND_INTERNAL_PROXY_HEALTHY_ZERO_RESTARTS`; `ROLLBACK_READY=YES_V148_AND_VERIFIED_FULL_BACKUP`; `SCOPE_AUDIT=PASS_APPROVED_COMMIT_NO_DATA_OR_SHARED_CONFIG_CHANGE`; `REGRESSION_STATUS=PASS_LOCAL_BROWSER_GITHUB_GATE_CANDIDATE_AND_PUBLIC_ROUTE_PROBES`; `BLOCKER=OWNER_SINGLE_REAL_MOBILE_CLICK_RESULT_PENDING`.
- Official image run `38047318191` succeeded. Tag object `bba61e678e567a11937f7122497a95a94d6d1aa4`; manifest digest `sha256:6f8854493630f998dc17da18e541f900f14443da110b1a35cd9e045f4a9cfb0a`; running image `sha256:07d8c309f882efa4b6702572ce43b923a25b7e79852e3ad2cdf6f7059ef396ce`. OCI labels, embedded build ID `e4c576ff2441`, public release header and exact approved commit agree.
- GitHub official raw archive is 796845056 bytes, SHA-256 `d065436749b24a6ac12ae409d5eb859e5cf467f1aff97d637afa3e82e4cd0d0f`, independently checked locally and on server after transfer. Both raw archives and metadata are retained. Only the task's two 278385293-byte transfer gzip files were removed after success; each is reconstructible from the retained raw archive.
- Reused existing candidate on loopback 3255, verified its exact build and four routes, then updated only the existing formal app/internal proxy on 3254. App container `c9d7f7b59fa2`, proxy `f85d43ac9406`; both healthy with zero restarts. Public HTTP/2 200 and `status=ok`. The candidate was stopped after completion. No shared edge configuration or port mapping changed; all six recorded configuration hashes match the predeploy backup.
- All other pre-existing running containers retain their exact IDs and healthy status, including digital-store app/database and MarketClaw PostgreSQL. No migration, binding/license maintenance, account operation, customer/knowledge/business mutation or restore into the live database occurred.
- Candidate and public probes passed all four independent entries with and without wxwork UA, correct OAuth target/start/callback URL, explicit missing-cookie rejection and unchanged unauthenticated admin denial. Probes never submitted an employee OAuth code or fabricated a production session. These results are NOT real phone login acceptance.
- Application rollback uses preserved `/opt/marketclaw/release-artifacts/v148-d53fe84/deployment/.active.env` with unchanged v145 Compose/network files and image `sha256:854df49650453c88273e4cd40ee9816ec9cf8b84599796d13a6cb09d78fb4d06`. The version-pinned operation record `docs/acceptance/v149-deploy.sh` implements rollback on failed activation/health/probes. No business database restore is part of application rollback.
- Machine-readable result: `docs/acceptance/20261010-v149-production-results.json`. Canonical SOP remains the existing `marketclaw_master.md`. Notify the owner only now to close the old login page, return to the real customer chat, and click 智能回复 once; no password, URL extraction or screenshot is required. Keep phone result pending until the owner outcome and corresponding legitimate OAuth/page events are observed.

## Owner mobile feedback — 2026-10-10 (after deployment)

- Owner explicitly confirms real mobile WeCom password-free login and correct enterprise/current customer recognition. These two outcomes now supersede the earlier pending acceptance above.
- The real question “精配料是什么？” was not read. This is a separate conversation-data failure, not permission to redo OAuth/CorpID/member repairs. Other entry-specific and native sending/draft behaviors are not inferred as passed.
- Follow-up read-only evidence and proposed scope: [WECOM_MOBILE_CONVERSATION_AUDIT_V1](2026-10-10-mobile-conversation-audit-v1.md). No new production release was made by that audit.

## Read-only release asset inventory

- N is v1.4.9; immediate application rollback N-1 is v1.4.8. Their raw archives are approximately 760/761 MiB and both images are retained. Current verified full backup is 284 KiB; the previous binding-repair backup/snapshot is retained at 324 KiB.
- v1.4.6 archive is approximately 761 MiB and its image remains a prior stable recovery asset until real v1.4.9 phone acceptance. v1.4.5 and earlier images remain subject to earlier retention/dependency decisions; historical v145 deployment files are actively used and cannot be retired with its old image. Displayed image sizes share layers and are not additive reclaimable bytes.
- No historical version, database, volume or backup was deleted. Retirement of older assets remains pending real acceptance and separate cleanup authorization; only the new temporary transfer files and isolated restore container were removed under task cleanup scope.

## Related Versions and history actually read (unchanged)

- `WECOM_TOOLBAR_OAUTH_V148`: current four signed OAuth destinations, exact binding repair already complete, failed phone acceptance. Preserve all four targets and do not repeat data maintenance.
- `WECOM_TOOLBAR_LINKS_V147`: existing four configuration cards and copy controls. No UI redesign or new business pages.
- `ACCOUNT_PASSWORD_MANAGEMENT_V1`: current authVersion invalidation and enabled/forced-change checks. Recover through OAuth without accepting revoked sessions or weakening those checks.
- `WECOM_SMART_REPLY_OAUTH_V1`: original UA-only fallback and explicit missing-cookie handling. Remove the dependency on UA when no session exists and keep status failure instead of loops.

These are the three most recent original records and the directly related original OAuth record read for this patch. Previously read identity-entry/session implementation supplies the exact unchanged permission boundary.
