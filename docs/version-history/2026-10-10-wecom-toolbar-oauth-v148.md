# WECOM_TOOLBAR_OAUTH_V148

- Date: 2026-10-10
- Status: `PRODUCTION_V148_DEPLOYED_BINDINGS_REPAIRED_PENDING_MOBILE_ACCEPTANCE`
- Production baseline: MarketClaw v1.4.6 / `58db28a6e1b8c4d8345df1473106d8a3c312f536`
- Superseded candidate: v1.4.7 / `35282bf3f6c2c4a91e4f3e833a8a54680b387e87` was tagged and built but was not deployed.
- Candidate version: `v1.4.8`
- Frozen browser-accepted application commit: `835d1b37d3624542b418bf64556988e9ee1d719f`; release-profile-only changes after it may not alter runtime/build inputs.

## Objective and boundary

Make the four existing enterprise-WeCom toolbar entries complete the existing employee OAuth flow and return to their own business page, without showing the email/password login page in the normal WeCom-client path. Keep the four independent entries, provider-derived CorpID/UserID, customer identification, tenant isolation and all existing role/page checks. Do not add business pages, invent an employee identity or grant access from a browser-supplied tenant/member identifier.

## Root cause and production identity facts

- The v1.4.7 candidate displayed direct `/wecom-sidebar/*` URLs. Only `/wecom-sidebar/reply` had a WeCom-user-agent OAuth fallback in `proxy.ts`; advisor, arsenal and action-log fell through to `/login`. The OAuth callback also always returned to reply.
- A read-only production query found that the original formal 原配精材 tenant `cmuhz51bl0000ox0rj6jluaqv` remains the business tenant: 2 enabled members, 1 customer and 29 knowledge sources. It has no WeCom authorization or employee binding.
- The active CorpID is instead attached to a second same-name tenant `cmv21unsg001xpa0rp7jjfjrr`, created on 2026-10-10. That tenant has 2 provider-created local users, 0 customers and 0 knowledge sources. Its two employee bindings contain provider-returned opaque UserIDs; no binding row contains the literal `ChengDaoAo@ZhengMuZhiKu`.
- The later sales binding was created at the time of the reported real-client attempt. This temporal correlation does not prove the human identity and is not used to bypass the provider identity or enterprise permission checks.
- Moving the CorpID to the formal tenant requires deleting and recreating the two existing binding rows because the database enforces a restrictive composite foreign key. That production data correction is not performed without explicit authorization naming the exact operation and rollback.

## CHANGE_SCOPE

- OAuth entry and signed return target: `app/wecom/page.tsx`, `app/api/wecom/oauth/start/route.ts`, `app/api/wecom/oauth/callback/route.ts`, `lib/wecom/browser-state.ts`, `lib/wecom/oauth-entry.ts`.
- Existing direct-link compatibility and session boundary: `proxy.ts`.
- Toolbar configuration and member guidance: `lib/wecom-toolbar-configuration.ts`, `app/wecom/status/page.tsx`.
- Verification: `scripts/wecom-toolbar-configuration.test.js`, `scripts/wecom-toolbar-configuration.browser.js`, `scripts/wecom-real-entry-routing.test.js`, `scripts/wecom-third-party-acceptance.js`, `scripts/wecom-onboarding-database.js`, `scripts/identity-entry.test.js`. The identity regression keeps the session implementation frozen while allowing the reviewed four-entry OAuth routing in `proxy.ts`.
- SOP: `marketclaw_master.md`.
- Release metadata: this record, `docs/version-history/INDEX.md`, the exact release-scope profile and workflow release selector.
- Incidental refactoring, dependency changes, new business pages, role changes and shared-service changes: none.

## DATABASE_CHANGE

- Application schema/migration: `NONE`.
- Local tests use only a task-specific temporary database that was stopped and removed.
- Production read-only inspection: completed; no business row was modified.
- Required production identity correction: `PENDING_EXPLICIT_DATA_CHANGE_AUTHORIZATION`. A verified pre-change backup and executable transaction/rollback record are required before any binding deletion or authorization reassignment.

## Implementation

- The four official configuration URLs are `/wecom?target=reply`, `/wecom?target=advisor`, `/wecom?target=arsenal` and `/wecom?target=action-log`.
- The target is restricted to those four values and signed into the OAuth state. Tampering or expiry fails closed.
- The OAuth callback derives CorpID/UserID only from WeCom, reuses the existing active-authorization and member-binding checks, creates the existing server session only after those checks, and redirects to the signed business target.
- Old direct `/wecom-sidebar/*` links remain compatible inside a real WeCom client: all four are redirected to the corresponding OAuth entry. Ordinary browsers continue to use the existing email login boundary.
- Missing, disabled, cross-tenant or unauthorized employees receive the explicit “员工尚未开通” page; no browser parameter can auto-authorize them.

## Local verification

- `node --test scripts/wecom-toolbar-configuration.test.js scripts/wecom-real-entry-routing.test.js`: PASS, 8/8.
- `node scripts/wecom-third-party-acceptance.js`: PASS for employee OAuth, cancellation race, tenant isolation and external-contact scope; database-only cases remain separately gated by their existing database runner.
- `npx tsc --noEmit`: PASS.
- `APP_ORIGIN=https://market.zhengmu.cn npx next build --webpack`: PASS.
- Real local Edge/Playwright on an isolated loopback PostgreSQL: PASS at 1440px and 320px. Four OAuth URLs and four copy buttons were visible; each copied the exact URL and displayed `复制成功`; no horizontal overflow.
- The temporary app and PostgreSQL were stopped and the task directory was removed.
- Real WeCom client acceptance is `NOT_RUN` until the production tenant/member correction and v1.4.8 deployment are separately approved and completed. Smart reply must pass first, then the other three entries.

## Release and rollback conditions

- v1.4.7 must not be deployed; its direct URLs are superseded by this patch. Its existing tag is immutable and is not moved.
- Production release requires a final immutable v1.4.8 commit, successful GitHub Release Gate and image build, and explicit approval naming that exact version or commit.
- v1.4.6 remains the application rollback. No shared proxy, port, database service, other project or backup may be changed.
- The identity correction must be separately auditable and reversible from the fresh pre-change backup. Failure of any exact invariant must stop before mutation.

## Authorized deployment and binding repair preparation

- Owner explicitly approved v1.4.8 / `d53fe841d88c4ebb44a4ac1ddeb8e8c2f8728d31` and the exact CorpID/two-member repair. Release Gate `38043429612` and official immutable image run `38043970429` passed. No application source changed after the approved commit.
- Fresh official `get_auth_info` identifies CorpID `wpBti9DwAAgfIfuGKWQFjrS5xVr0N42w` as verified 原配精材. Both existing opaque employee IDs are explicitly in the MarketClaw application and customer-contact scopes; official member lookup returns active status for each. The literal `ChengDaoAo@ZhengMuZhiKu` lookup returns provider error 60111, so a human-to-opaque-ID mapping is not claimed before mobile OAuth acceptance.
- The wrong source tenant has only one empty default BusinessPack, two users, one authorization and two bindings; every other tenant-scoped model count is zero. Formal Yuanpei has 29 knowledge sources and its existing accounts/business configuration remain protected.
- Additional confirmed login cause: both provider-created User rows have null `identityId`. The existing required-mode identity loader rejects them even after OAuth creates a session. The authorized one-time repair preserves each provider UserID and local User ID/email, moves only those two memberships to the formal tenant, creates their missing UnifiedUser associations, invalidates prior sessions and gives both only `sales` role. No known password is installed or disclosed; a cryptographic random password hash is generated and the random input discarded. Existing formal accounts are unchanged.
- `CHANGE_SCOPE` for maintenance only: `scripts/repair-v148-wecom-bindings.cjs`, its isolated database test, `docs/acceptance/v148-binding-readonly.cjs`, and this existing version record/SOP. This script is separate from the immutable v1.4.8 application and does not change its image or approved commit.
- `DATABASE_CHANGE`: update one authorization tenant; delete/recreate exactly two employee-binding rows; update exactly their two User memberships; add exactly two UnifiedUser associations and one repair audit. No existing formal account, customer, knowledge, business record, other tenant or schema changes. Wrong empty tenant/default pack are retained.
- Local synthetic PostgreSQL transaction acceptance: PASS for dry-run, full rollback rehearsal, injected failure rollback, source-asset denial, official-proof requirement, both real authentication-loader checks, sales/admin denial, protected-data digest and executable post-commit rollback. Rollback restores the source relation and original roles while retaining an incremented authVersion to revoke repair-period sessions. Temporary local database is stopped/removed after use.

## Production result and recovery

- `DEPLOY_STATUS=DEPLOYED_PENDING_REAL_MOBILE_ACCEPTANCE`; `VERSION=v1.4.8`; `COMMIT=d53fe841d88c4ebb44a4ac1ddeb8e8c2f8728d31`; `HEALTH_STATUS=PASS`; `ROLLBACK_READY=YES_V146_AND_VERIFIED_DATA_RECOVERY`; `SCOPE_AUDIT=PASS_APPROVED_APPLICATION_AND_EXACT_TWO_MEMBER_REPAIR`; `REGRESSION_STATUS=PASS_EXISTING_LOCAL_AND_GITHUB_GATES_NEW_TRANSACTION_ROLLBACK_AND_PRODUCTION_ROUTE_PROBES`; `BLOCKER=OWNER_PHONE_OPERATION_RESULT_PENDING`.
- Official manifest digest `sha256:c2a9bb1b8bdd7d5b888b04ec42510cb7a237bf5e4dc3bef7b51c06c062d1cece`; loaded/running image `sha256:854df49650453c88273e4cd40ee9816ec9cf8b84599796d13a6cb09d78fb4d06`; embedded build ID `d53fe841d88c`. Both archive SHA-256 and OCI revision/version match the approved immutable tag.
- Existing stopped candidate project was reused on loopback 3255, then stopped after acceptance. Formal application remains the existing project on 3254, with `/opt/marketclaw/release-artifacts/v148-d53fe84/deployment/.active.env` and unchanged v145 Compose/Caddy files. Shared edge configuration and other projects were not changed. Formal app/proxy are healthy, app restarts zero; unrelated digital-store and shared PostgreSQL IDs/uptimes remained unchanged.
- Full backup directory: `/opt/marketclaw/backups/v148-wecom-repair-d53fe84/`. Database SHA-256 `85cf280a8ca9c830cf5977c137c5dcce611b604aca0982f39d73ec2cc5ebc78a`. Database, project storage and deployment configurations were backed up. An isolated, networkless temporary PostgreSQL restored the complete archive with exit-on-error and returned 29 formal knowledge rows; the temporary container was removed. This is a real restore exercise, not only an archive listing.
- Maintenance commit `1bfefa3180fc4272d0af41b97ddd319a039ea323`, PR #73; archive SHA-256 `4c0c381d961e82dc56f9f0ddf891091845a38d05e2a02e508b0b3e4964bc4599`. Production dry-run passed. Apply completed at approximately 18:20 Asia/Shanghai; independent readback confirms one active CorpID authorization and two valid sales memberships under the formal tenant, existing formal 2 accounts unchanged, 1 customer and 29 knowledge sources unchanged. Transaction-wide protected-row digests were identical.
- Application rollback: use the preserved `/opt/marketclaw/release-artifacts/v146-58db28a/deployment/.active.env` with v145 `compose.yml` and `compose.network.yml`, `up -d --no-build --pull never --wait app caddy`. Data rollback: run the same immutable maintenance script in `rollback` mode with root-only `binding-before.json`; it restores the original scoped relationships, removes only its two newly created unified identities when restrictive foreign keys permit, and invalidates repair-period sessions. It never restores the whole live database automatically.
- Transfer history: direct private-registry pull lacked credentials; direct signed artifact transfer was reset by the network. The completed local GitHub artifact was verified, compressed, transferred over SSH, decompressed and reverified against the official original archive checksum. No alternate or server-built application was used.
- Maintenance apply first stopped before any row change because the unprivileged container could not write the root-only rollback directory. Its transaction rolled back. The same verified script then ran with container root and only the dedicated backup bind mount writable; directory permissions remained 0700/0600. No permission weakening or partial data write was accepted.
- Production four-entry probes passed OAuth start, signed-target routing, old direct-link compatibility and ordinary-browser authentication boundaries. They used no employee code/session and do not prove mobile login. Mobile real OAuth and current-customer recognition remain explicitly `NOT_RUN` until actual user feedback and corresponding production observations.

## Real mobile acceptance failure — 2026-10-10

- Owner reports `/wecom-sidebar/reply` opens email/password login from a real Yuanpei customer-chat toolbar. Repeat click time supplied: approximately 18:39 Asia/Shanghai. This supersedes the earlier pending/NOT_RUN status for reply; the other three remain unaccepted on mobile.
- Scoped production read-only observations: OAuth fallback and start at 18:37:52, no corresponding callback event through 18:40, no new OAuth event at the supplied 18:39 time. Site API and page locations both point to the existing active MarketClaw upstream on loopback 3254. Available historical access logs do not cover this current request; no shared logging or proxy configuration was modified.
- Synthetic local reproduction confirms that a signed authVersion=0 session bypasses proxy OAuth and an identity with authVersion=1 then makes the workspace guard redirect to `/login`, on all four paths. This is a confirmed code gap, NOT yet confirmed as the cause of the owner's exact mobile request.
- No application fix or new release has been made at this point. No binding, license, business-data or backup operation was performed. Await the actual mobile login destination (without secret query values) to distinguish a guard redirect from reuse of a previous login page.
- `DEPLOY_STATUS=DEPLOYED_REAL_MOBILE_ACCEPTANCE_FAILED`; `VERSION=v1.4.8`; `COMMIT=d53fe841d88c4ebb44a4ac1ddeb8e8c2f8728d31`; `HEALTH_STATUS=PREVIOUSLY_PASS_NOT_REPEATED`; `ROLLBACK_READY=PREVIOUSLY_VERIFIED_UNCHANGED`; `SCOPE_AUDIT=READ_ONLY_INCIDENT_DIAGNOSIS_AND_LOCAL_RECORDS`; `REGRESSION_STATUS=SYNTHETIC_STALE_SESSION_FAILURE_REPRODUCED`; `BLOCKER=EXACT_MOBILE_REDIRECT_CHAIN_NOT_YET_OBSERVED`.

## Release asset inventory (unchanged)

- N: v1.4.8 official image, archive and metadata. N-1: v1.4.6 image, archive and active configuration. Fresh full backup plus root-only binding snapshot must remain.
- v1.4.5 historical image archive is about 758 MiB and v1.4.7 unused partial artifact about 435 MiB; these are retirement candidates only, with deletion authorization pending. The v145 deployment directory is still used by current production and must remain. Existing v1.4.4/v1.4.3/v1.4.0 recovery assets remain retained pending dependency/retention decisions. Image sizes share layers, so their displayed sizes must not be summed as reclaimable disk.
- This task's stopped synthetic local PostgreSQL, local transfer gzip, server transfer gzip and failed 8.9 MB partial ZIP were removed after official archive verification. Official archives, metadata and unique acceptance records remain. No historical image, database, volume or backup was deleted as part of release closeout.

## Related Versions

- `WECOM_TOOLBAR_LINKS_V147`: provides the four-card copy UI; direct business URLs are replaced by OAuth entry URLs because real use exposed the login detour.
- `WECOM_SMART_REPLY_OAUTH_V1`: provides the existing OAuth/session mechanism and fail-closed member checks reused for all four targets.
- `WECOM_EXISTING_TENANT_BINDING_V1`: defines platform-admin tenant selection, CorpID conflict rejection and the formal Yuanpei tenant boundary that the production correction must preserve.
- `ACCOUNT_PASSWORD_MANAGEMENT_V1`: identifies v1.4.6 as production and preserves v1.4.5 rollback plus the formal tenant data facts.

## History actually read

The v1.4.7 toolbar-link record, current v1.4.6 production record, existing-tenant binding record and smart-reply OAuth record were read. Their direct impact is stated above.
