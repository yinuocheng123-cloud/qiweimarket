# WECOM_SMART_REPLY_OAUTH_V1

- Date: 2026-09-26
- Status: PRODUCTION_V1_1_9_DEPLOYED_PENDING_REAL_WECOM_RECLICK
- Modules: WeCom toolbar URL helper, third-party employee OAuth callback, smart-reply entry fallback, redacted OAuth observability, targeted acceptance tests
- Baseline: `a3362750020dd14c709350d272fd3c1032e6bc73`
- Production changed: true

## Objective and fixed scope

Remove only the legacy custom WeCom customer-chat toolbar page named `market`, and route the single `智能回复` toolbar page through the existing MarketClaw third-party employee OAuth flow. A WeCom member must obtain a server-validated enterprise/member identity, a MarketClaw enterprise session, and then reach `/wecom-sidebar/reply` without seeing the email/password login page.

This version does not uninstall the MarketClaw third-party application, change enterprise authorization, expand Suite scopes, add automatic toolbar APIs, modify the other three feature entries, change business logic, or add a database migration.

## Root cause and minimal change

The toolbar helper generated `/wecom-sidebar/reply`, which is intentionally protected by the normal MarketClaw session boundary. An unauthenticated WeCom member therefore reached `/login` before the existing third-party OAuth route could run. The existing public `/wecom` page already redirects to `/api/wecom/oauth/start`, and the callback already resolves the official `corpId`/`userId`, active authorization and exact employee binding before issuing a session.

The minimal application change is:

- generate the `智能回复` toolbar URL as `/wecom`;
- keep the existing official `snsapi_base` third-party OAuth and server-derived tenant/member checks;
- after successful session issuance, redirect to `/wecom-sidebar/reply` instead of the historical customer-sandbox page.

## Local verification

- `node --test scripts/wecom-toolbar-configuration.test.js`: 4/4 PASS, including OAuth entry and no login redirect contract.
- `npm run test:wecom-third-party`: PASS; employee identity, active authorization, tenant binding, session issuance, cancellation race and cross-tenant denial covered.
- `npx tsc --noEmit`: PASS.
- `npm run build`: PASS; `/wecom`, OAuth start/callback and smart-reply route included.
- `npm run test:v1-auth-boundary`: PASS.
- `npm run test:auth-mode` against the existing isolated `127.0.0.1:55441/sales_p0`: PASS; enterprise-admin authorization and production bypass guards unchanged.
- `npm run test:rc-multi-tenant-isolation` against the isolated database: PASS with zero cross-tenant leakage and zero residual fixture rows.
- `node scripts/wecom-onboarding-database.js` against the isolated database: PASS; official-identity simulation, member onboarding, corp isolation, cancellation/version handling and callback session path covered.
- `npm run test:platform-impersonation`: 3/3 PASS; platform identity remains distinct.
- Production database used: false. The existing isolated PostgreSQL was stopped immediately after verification.

## Production configuration and acceptance

- The owner confirmed that the legacy custom toolbar page named `market` has already been deleted. No additional deletion was attempted. The MarketClaw third-party application and enterprise authorization remain outside this deletion scope.
- Application commit `8f4953edd7136fb058c8a618fd8dca4faa09270d` was pushed to the existing `codex/isolated-entry-onboarding` branch and deployed as `v1.1.8`.
- The existing v1.1.7 production image was reused as the runtime/dependency base layer; only the locked commit's release-built `.next` output replaced the application layer. This avoided adding an image registry or release system. OCI image id: `sha256:dc3a5fc79e7b7f08561f241f11b7813abcbcf11c642a29ebf3875974ede9219a`; embedded commit and release identity match.
- The candidate started healthy on loopback port 3237 with the existing database network and storage volume, zero restarts and no migration. Before cutover, `/wecom` redirected only to `/api/wecom/oauth/start`, the OAuth start redirected to the official WeCom endpoint with `snsapi_base` and the production callback, and no `/login` detour was present.
- The existing atomic Nginx tool switched only `market.zhengmu.cn` from 3236 to 3237. Snapshot `20260926T142446Z-switch-candidate-7Bj1QQ` was verified before the switch. A single immediate HTTP/2 probe during reload returned a framing error; two subsequent HTTP/1.1 public probes, candidate health and rollback health all returned 200, so no rollback was required.
- Production now reports `v1.1.8`; application and Caddy are healthy with zero restarts and no fatal application logs. Port 3236 remains healthy as the application rollback target.
- Read-only production checks found at least one active third-party authorization and at least one enabled admin/sales employee binding under an active authorization, with zero cross-tenant binding mismatches. Unauthenticated `/admin` and `/platform` boundaries remain protected. Local real-database enterprise-admin and platform identity regressions passed; no password was read or reset.
- Final native-client acceptance remains pending because the official toolbar configuration has no readable server API and the available WeCom administration browser is at QR login. The existing `智能回复` page must be confirmed as `https://market.zhengmu.cn/wecom`, then one authorized enterprise member must click it in a real customer chat. Only that click can prove the official code exchange, exact corp/member resolution, session cookie and final reply page in the native client.

## Rollback

Application rollback is the healthy v1.1.8 application on loopback port 3237; v1.1.7 remains a secondary healthy historical instance on 3236. There is no schema change. WeCom configuration rollback is unnecessary for v1.1.9 because no WeCom setting changed; the legacy `market` custom page is not part of the application or authorization rollback.

## Real-click failure and v1.1.9 repair

The first real employee click after v1.1.8 opened the MarketClaw email/password page. The production chain reproduced the same result: `/wecom` correctly returned `/api/wecom/oauth/start`, while a WeCom user agent opening `/wecom-sidebar/reply` without a MarketClaw session returned `/login?redirect=...`. The production vhost had no current request access log and v1.1.8 had no OAuth stage events, so the historical click could not prove whether the external toolbar still used the protected URL or a callback-issued cookie was not returned. Both cases previously collapsed to the same email login page.

The v1.1.9 repair is intentionally limited to this ambiguity:

- an unauthenticated `wxwork` client opening the protected smart-reply page is sent to the public `/wecom` OAuth entry; ordinary browsers and personal WeChat retain the normal email-login boundary;
- the OAuth callback redirects with a one-time route marker after issuing the unchanged host-only, root-path, `Secure`, `HttpOnly`, `SameSite=Lax` session cookie;
- if that cookie is not returned, the request stops at an explicit WeCom status page instead of falling back to email/password login;
- redacted stage events record only event names, booleans, reason classifications and a one-way truncated correlation. OAuth codes, access tokens, secrets, API keys, session tokens and cookie values are not logged.

Local targeted verification passed: real-entry routing 1/1, third-party acceptance, toolbar configuration 4/4, sales/WeCom regression 29/29, authentication boundary, typecheck and production build. Database-backed isolation and auth scripts were not rerun without `DATABASE_URL`; the prior isolated database evidence remains valid because this patch does not change tenant/member queries, session claims, roles or database schema.

Application commit `6ff6de803f0c8fd2a2d354829ea3d02dcc72fbc8` was pushed to the existing record branch and deployed as v1.1.9 using the existing Compose overlay path. Image digest `sha256:33094f6a7024fd5943ccc24380637c7425fe8fd62d682577c809aeaad96e9c9c` has matching OCI revision/version labels. Candidate 3238 passed health, build identity, OAuth start, WeCom fallback, ordinary-browser boundary and explicit cookie-failure checks with zero restarts. The existing atomic Nginx workflow verified snapshot `20260926T145444Z-switch-candidate-yCekG6` and switched only `market.zhengmu.cn` from 3237 to 3238. Public checks passed; v1.1.8 on 3237 remains healthy as the immediate rollback target. No migration or WeCom configuration change occurred.

All real callback, tenant/member resolution, session creation, cookie return and target-page statuses remain pending until one authorized employee performs the post-deployment native WeCom click. They must not be inferred from the server-side tests above.

## Related Versions and history actually read

- `PLATFORM_ENTERPRISE_IMPERSONATION_V1`
  - Relationship: current production release and authentication boundary baseline.
  - Impact: preserve enterprise/platform identity separation and current production topology.
- `PLATFORM_WECOM_TOOLBAR_ACCESS_V1`
  - Relationship: platform-side toolbar helper access.
  - Impact: reuse the same origin-derived configuration data; do not grant tenant-private access.
- `WECOM_TOOLBAR_CONFIGURATION_HELPER_V1`
  - Relationship: source of the existing toolbar URL helper.
  - Impact: change only the smart-reply URL; keep the remaining three entries and manual-copy behavior unchanged.
- `FOUR_FUNCTION_RELEASE_CLOSEOUT_V1`
  - Relationship: lightweight local-equivalent release discipline.
  - Impact: do not reopen GitHub Actions, runner or release-infrastructure work.
- `WECOM_THIRD_PARTY_FIRST_AUTH_V1`
  - Relationship: existing third-party employee OAuth implementation.
  - Impact: reuse official `getuserinfo3rd`, active authorization and employee binding; do not invent an alternate login credential.
- `WECOM_INSTALL_RECOVERY_V1`
  - Relationship: Suite authorization persistence and cancellation behavior.
  - Impact: preserve authorization records and do not uninstall or reauthorize the application.
- `WECOM_SALES_P0`
  - Relationship: member/customer tenant-isolation baseline.
  - Impact: keep tenant identity server-derived and deny cross-enterprise bindings.
