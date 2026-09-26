# WECOM_TOOLBAR_CONFIGURATION_HELPER_V1

- Date: 2026-09-25
- Status: LOCAL_BROWSER_AND_BUILD_PASS_NOT_DEPLOYED
- Modules: enterprise admin navigation, WeCom toolbar configuration helper, origin-derived URL presentation, clipboard interaction
- Baseline: `2db2e1c09615178814a239915f66ee621646cd40`
- Production changed: false

## Objective and scope

Add one lightweight enterprise-admin page that gives an administrator the exact four MarketClaw customer-chat toolbar page names and URLs. The page is a copy helper only. It must not write WeCom configuration, call a nonexistent provisioning API, hide the intrinsic MarketClaw third-party application entry, modify authorization, change the four feature routes, or introduce deployment infrastructure.

## Baseline and historical constraints

The four production routes already exist: `/wecom-sidebar/reply`, `/wecom-sidebar/advisor`, `/wecom-sidebar/arsenal`, and `/wecom-sidebar/action-log`. The current project exposes the public application origin as `WECOM_APP_ORIGIN`; the helper also accepts the requested generic `APP_ORIGIN` as the preferred value without changing existing OAuth, Suite, callback, or signature configuration.

Official capability research already established that toolbar pages remain enterprise-admin configuration. This implementation therefore presents deterministic copyable values and instructions only; it does not claim automatic provisioning.

## Changes

- Added `/admin/wecom-toolbar` to the existing admin shell and navigation.
- Added a server-only environment read path that normalizes `APP_ORIGIN`, falls back to the existing `WECOM_APP_ORIGIN`, rejects non-HTTP(S) values and credentials, and joins the four fixed existing route paths without a hardcoded domain.
- Added four purpose-built configuration rows, each with “复制名称” and “复制 URL”, plus “复制全部配置”. Clipboard failure leaves the visible values available for manual selection.
- Added the requested three-step enterprise-admin instructions and the explicit notice that the intrinsic MarketClaw entry remains.
- Added responsive layout using the existing admin design tokens and components; no new UI system or dependency was introduced.

## Verification

- `node --test scripts/wecom-toolbar-configuration.test.js`: 2/2 PASS_LOCAL. Verified origin precedence/fallback, exact four generated URLs, invalid/missing origin rejection, all copy controls, the fixed-entry notice, and absence of WeCom provisioning/API calls.
- `npx tsc --noEmit`: PASS_LOCAL.
- `APP_ORIGIN=https://market.zhengmu.cn MARKETCLAW_NEXT_DIST_DIR=.next-toolbar-helper npm run build`: PASS_LOCAL; the dynamic admin route was included in the optimized Next.js build.
- Real local Chrome with `/api/admin` intercepted by a synthetic, clearly labelled administrator fixture: PASS_LOCAL at 1280px and 320px. All four per-field copy controls rendered, “复制全部配置” wrote the exact four lines to the clipboard, the status announcement updated, and neither viewport overflowed horizontally.
- Evidence: `docs/acceptance/20260925-wecom-toolbar-helper-desktop.png` and `docs/acceptance/20260925-wecom-toolbar-helper-mobile.png`.

The first browser run counted instruction-list items together with configuration rows; the second compared Windows clipboard CRLF with LF. Both were acceptance-harness assertions and were corrected without changing application behavior or reducing coverage.

## Risks, rollback and stopping condition

If neither origin variable is configured, the page fails visibly with a configuration message rather than showing guessed URLs. The helper exposes only public route URLs and remains behind the existing admin shell; it adds no secret, database write, tenant selection, or external request.

Rollback is removal of the new route/component/helper/test assets, the single admin navigation entry, and the scoped CSS. There is no database, production, WeCom, authorization, Suite, callback, or deployment state to reverse. Stop after local build/browser verification; no push or deployment is part of this task.

## Related Versions and history actually read

- `FOUR_FUNCTION_RELEASE_CLOSEOUT_V1`
  - Relationship: current production and four-function release baseline.
  - Impact: reuse the four deployed feature routes; do not reopen release, CI, image, migration, or production work.
- `IDENTITY_ENTRY_ROUTING_V1`
  - Relationship: current admin/enterprise identity and entry routing.
  - Impact: keep the existing admin shell and authentication behavior unchanged.
- `WECOM_SALES_P0`
  - Relationship: exact four toolbar route names and the confirmed manual enterprise configuration boundary.
  - Impact: generate only those routes and do not claim automatic toolbar provisioning.
- `ADMIN_CONSOLE_V112`
  - Relationship: existing admin navigation, component structure and visual system.
  - Impact: extend the current shell and tokens instead of creating a parallel settings UI.
- `WECOM_THIRD_PARTY_FIRST_AUTH_V1`
  - Relationship: existing `WECOM_APP_ORIGIN`, Suite and OAuth configuration boundary.
  - Impact: read the origin without altering authentication, callbacks, authorization, or tenant binding.
