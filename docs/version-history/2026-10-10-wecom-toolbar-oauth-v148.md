# WECOM_TOOLBAR_OAUTH_V148

- Date: 2026-10-10
- Status: `LOCAL_BROWSER_BUILD_AND_OAUTH_CONTRACT_PASS_PENDING_IDENTITY_CORRECTION_GITHUB_AND_EXACT_RELEASE_APPROVAL`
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

## Related Versions

- `WECOM_TOOLBAR_LINKS_V147`: provides the four-card copy UI; direct business URLs are replaced by OAuth entry URLs because real use exposed the login detour.
- `WECOM_SMART_REPLY_OAUTH_V1`: provides the existing OAuth/session mechanism and fail-closed member checks reused for all four targets.
- `WECOM_EXISTING_TENANT_BINDING_V1`: defines platform-admin tenant selection, CorpID conflict rejection and the formal Yuanpei tenant boundary that the production correction must preserve.
- `ACCOUNT_PASSWORD_MANAGEMENT_V1`: identifies v1.4.6 as production and preserves v1.4.5 rollback plus the formal tenant data facts.

## History actually read

The v1.4.7 toolbar-link record, current v1.4.6 production record, existing-tenant binding record and smart-reply OAuth record were read. Their direct impact is stated above.
