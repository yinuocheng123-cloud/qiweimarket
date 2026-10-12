# WECOM_TOOLBAR_LINKS_V147

- Date: 2026-10-10
- Status: `LOCAL_REAL_BROWSER_AND_BUILD_PASS_PENDING_GITHUB_AND_EXACT_RELEASE_APPROVAL`
- Baseline: MarketClaw v1.4.6 / `58db28a6e1b8c4d8345df1473106d8a3c312f536`
- Candidate version: `v1.4.7`
- Modules: enterprise WeCom connection page, shared toolbar configuration, browser acceptance, enterprise onboarding SOP

## Objective and scope

Expose the four fixed production toolbar URLs directly on the existing `/admin/wecom-toolbar` page as four cards with one real clipboard button per URL and the exact success message `复制成功`. Preserve the existing authorization status, CorpID, connection action, OAuth, tenant isolation and page authorization. Do not add business pages, change WeCom authorization, alter APIs, change the database, or revisit the four-entry product design.

## Baseline and root cause

The v1.4.6 enterprise connection page displayed only four feature names and authorization badges. The existing platform helper already had reusable URL generation and clipboard fallback behavior, but the enterprise administrator page did not receive those items or expose copy controls. The minimum repair passes the fixed production configuration into the existing enterprise connection component and reuses the existing clipboard helper and admin design classes.

## CHANGE_SCOPE

- Runtime/UI: `app/admin/wecom-toolbar/page.tsx`, `components/admin/wecom-toolbar-configuration.tsx`, `lib/wecom-toolbar-configuration.ts`.
- Verification: `scripts/wecom-toolbar-configuration.test.js`, `scripts/wecom-toolbar-configuration.browser.js`.
- Release gate: `.github/workflows/v1-release-gate.yml`, `scripts/wecom-p0-release-scope.js`, `scripts/wecom-p0-release-scope.test.js`; adds one exact v1.4.7 profile against the v1.4.6 repository baseline and keeps every historical profile unchanged.
- SOP: `marketclaw_master.md`. No prior file with that exact name exists in repository history, the local user directory, or `/opt/marketclaw`; the requested canonical file is therefore added at repository root rather than silently substituting another document.
- Version record: this file and `docs/version-history/INDEX.md`.
- Incidental refactoring or unrelated development: none.
- APIs, permissions, OAuth, tenant isolation, account/member/customer/knowledge behavior, server configuration and shared resources: unchanged.

## DATABASE_CHANGE

- Schema/migration: `NONE`.
- Production data additions, modifications or deletions: `NONE`.
- Rollback: deploy the retained v1.4.6 image; no database restore is required.

## Local verification

- `node --test scripts/wecom-toolbar-configuration.test.js`: PASS, 4/4.
- `npx tsc --noEmit`: PASS.
- `APP_ORIGIN=https://market.zhengmu.cn npx next build --webpack`: PASS; the existing admin page and all four existing business routes are present.
- Real local Edge/Playwright acceptance with an isolated loopback PostgreSQL and normal test-admin session: PASS at 1440px and 320px. Exactly four cards and four copy buttons were visible; each button wrote its exact production URL to the browser clipboard and displayed `复制成功`; no horizontal overflow was present.
- The task-only PostgreSQL cluster and local application server were stopped and the task-only database directory was removed after acceptance.
- Read-only production preflight: public health HTTP 200 with v1.4.6; current MarketClaw app/internal proxy healthy; retained v1.4.5 image verified. No server write occurred.
- Frozen browser-accepted application commit: `0a01922548323064f42223d622df15d08f81bf5f`; subsequent release-profile changes do not alter runtime/application inputs.

## Risks, rollback and release condition

- The smart-reply displayed URL is the user-approved `/wecom-sidebar/reply`. The existing unauthenticated WeCom-client routing and OAuth callback remain unchanged and continue to protect the route.
- Platform helper names/URLs use the same shared configuration and therefore align with the fixed formal list; its access boundary remains platform-only.
- Production release requires a final immutable candidate commit, successful GitHub Release Gate/image build, and explicit approval naming `v1.4.7` or that exact commit. Production must reuse the existing shared-host-compatible deployment, preserve v1.4.6 as rollback, and not change shared edge configuration or other projects.

## Related Versions

- `ACCOUNT_PASSWORD_MANAGEMENT_V1`
  - Relationship: current v1.4.6 production and rollback authority.
  - Impact: base the patch on the running application commit and preserve the current shared-host runtime, backup and rollback assets.
- `WECOM_EXISTING_TENANT_BINDING_V1`
  - Relationship: current CorpID, authorization and tenant-binding behavior.
  - Impact: keep all identity data server-derived and make no authorization, employee-binding or tenant changes.
- `MARKETCLAW_V140_CANDIDATE_FREEZE_V1`
  - Relationship: recent application/release context.
  - Impact: reuse the accepted repository and deployment boundaries rather than introducing another runtime path.
- `WECOM_TOOLBAR_CONFIGURATION_HELPER_V1`
  - Relationship: original URL and clipboard helper.
  - Impact: reuse its generator and clipboard fallback; do not provision WeCom automatically.
- `PLATFORM_WECOM_TOOLBAR_ACCESS_V1`
  - Relationship: platform-only copy helper.
  - Impact: keep platform access separate from tenant-private connection data.
- `WECOM_SMART_REPLY_OAUTH_V1`
  - Relationship: smart-reply entry and existing OAuth fallback.
  - Impact: display the approved direct reply URL without modifying OAuth or its server-derived enterprise/member checks.
- `ADMIN_UI_PRODUCTIZATION_ROUND2_V126`
  - Relationship: existing admin card and responsive design language.
  - Impact: reuse current toolbar card classes and mobile behavior.

## History actually read

The latest three records read were `ACCOUNT_PASSWORD_MANAGEMENT_V1`, `WECOM_EXISTING_TENANT_BINDING_V1`, and `MARKETCLAW_V140_CANDIDATE_FREEZE_V1`. The directly related original records read were `WECOM_TOOLBAR_CONFIGURATION_HELPER_V1`, `PLATFORM_WECOM_TOOLBAR_ACCESS_V1`, `WECOM_SMART_REPLY_OAUTH_V1`, and `ADMIN_UI_PRODUCTIZATION_ROUND2_V126`. Their implementation impact is stated above.
