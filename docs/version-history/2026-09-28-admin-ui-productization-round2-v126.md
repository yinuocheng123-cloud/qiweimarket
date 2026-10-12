# MarketClaw Admin UI Productization Round 2 V1.2.6

## Metadata

- Version ID: `ADMIN_UI_PRODUCTIZATION_ROUND2_V126`
- Application candidate version: `v1.2.6-candidate`
- Date: `2026-09-28`
- Status: `LOCAL_BUILD_BROWSER_REGRESSION_PASS_PENDING_OWNER_ACCEPTANCE`
- Production baseline: `v1.2.4` / `1a8c649eff00d75db7ba472cb9e02673b1a72dfe`
- Result commit/PR/release: `UNCOMMITTED`; no push, tag, image, deployment, production database action or WeCom authorization action was authorized.
- Author: `Codex`

## Objective and Scope

Apply the accepted Round 1 productization language to the existing platform and enterprise administration surfaces. The platform page must read as an enterprise-operations center, the enterprise administration shell must express the hierarchy “工作台 → 企业经营 → 配置管理”, and the WeCom helper must explain configuration readiness, authorization boundaries and entry purpose before exposing copyable values.

This round is presentation-only. Database schema, APIs, permissions, enterprise lifecycle transitions, platform impersonation, tenant derivation, WeCom authorization, OAuth and customer/sales logic remain unchanged.

## Baseline Before Change

- `/platform` placed the full enterprise-creation form before the enterprise list, weakening the primary operational task.
- Enterprise administration exposed six peer navigation links without grouping work by management purpose.
- The enterprise overview used similarly weighted cards and did not clearly direct administrators from business configuration to supporting settings.
- WeCom toolbar configuration gave raw page names and URLs equal visual weight, without a concise readiness, manual-configuration and authorization-boundary summary.
- Existing lifecycle, impersonation, copy-helper, role and tenant contracts were already accepted and had to remain authoritative.

## Changes

- Reframed `/platform` as “企业运营管理中心” with existing-data operational summaries, enterprise-list priority, filled “进入企业” primary actions and a focused create-enterprise dialog.
- Replaced native lifecycle confirmation prompts with an accessible inline confirmation dialog while preserving the exact existing actions and API requests.
- Reworked the 390px enterprise list into single-column key/value operational cards instead of a horizontally compressed table.
- Grouped enterprise-admin navigation into “工作台 / 企业经营 / 配置管理” while retaining every existing route.
- Rebuilt `/admin` as a management workbench with one enterprise-management lead, concise status facts, purpose-based entry rows and a compact quick-action bar.
- Reworked the shared WeCom helper around three facts: generated configuration count, manual enterprise-admin configuration, and unchanged authorization. Each entry now leads with use purpose and treats the URL as secondary configuration detail.
- Unified page headings, primary/secondary buttons, badges, loading state, empty state, dialogs, focus restoration and responsive layout with the existing design tokens.
- Added local-only deterministic Round 2 fixtures and a real-auth browser harness. They are forbidden against production.

## CHANGE_SCOPE

- Product UI: `app/admin/admin.css`, `app/admin/page.tsx`, `app/admin/wecom-toolbar/page.tsx`, `app/platform/page.tsx`, `app/platform/wecom-toolbar/page.tsx`, `components/admin/admin-shell.tsx`, `components/admin/wecom-toolbar-configuration.tsx`, `components/platform/platform-shell.tsx`, `components/platform/enterprise-create-form.tsx`, `components/platform/enterprise-lifecycle-table.tsx`.
- Local acceptance support: `scripts/ui-productization-round2-fixture.js`, `scripts/ui-productization-round2-browser.js` and six screenshots under `docs/acceptance`.
- Database impact: none. The local fixture writes only deterministic rows to the dedicated loopback acceptance database and creates no migration.
- API impact: none.
- Permission impact: none.
- Tenant-isolation impact: none.
- WeCom behavior/authorization impact: none.
- Customer, BattleRecord and AI behavior impact: none.
- Incidental refactoring or unrelated development: none.

## DATABASE_CHANGE

- `ADD`: none.
- `MODIFY`: none.
- `DELETE`: none.
- Migration status: `NOT_REQUIRED`.
- Rollback: revert the listed presentation files; no database restoration is required.

## Acceptance Evidence

- TypeScript `--noEmit`: PASS.
- Scope guard: PASS with a process-local Git safe-directory setting; no global Git configuration changed.
- `git diff --check`: PASS; existing LF/CRLF notices only.
- Webpack production build: PASS, including all 29 existing page groups.
- Enterprise lifecycle static contract: PASS; lifecycle actions, access enforcement and BusinessPack read-only display remain unchanged.
- Platform impersonation unit regression: 3/3 PASS.
- WeCom toolbar contract: 4/4 PASS; exact four routes, manual-only configuration, copy actions, platform static-helper boundary and intrinsic MarketClaw entry preserved.
- Real required-auth browser acceptance: PASS for platform operations, enterprise-admin workbench and WeCom configuration at 1440px and 390px.
- Dialog focus: PASS for first-field focus, Escape close and trigger-focus restoration.
- Role boundary: PASS; normal platform mode received 401 from tenant admin API, enterprise administrator received 401 from platform enterprise API, and sales received 403/401 from admin/platform APIs.
- Tenant binding: PASS; enterprise administrator `/api/admin` remained bound to `木作经营示范企业` while other local enterprises existed.
- Horizontal overflow: NONE on all accepted desktop and 390px pages.
- No production endpoint, database, server, account, authorization or WeCom setting was accessed.

## Screenshots

- `docs/acceptance/v126-ui-round2-platform-desktop.png`
- `docs/acceptance/v126-ui-round2-platform-mobile-390.png`
- `docs/acceptance/v126-ui-round2-admin-desktop.png`
- `docs/acceptance/v126-ui-round2-admin-mobile-390.png`
- `docs/acceptance/v126-ui-round2-wecom-config-desktop.png`
- `docs/acceptance/v126-ui-round2-wecom-config-mobile-390.png`

## Current Conclusion

Round 2 is locally implemented and technically accepted. It remains uncommitted and undeployed. Owner acceptance is required before any GitHub or release stage.

`BLOCKER=BLOCKED_OWNER_ACCEPTANCE_MISSING`

Independent WeCom license issue remains recorded and untouched: `WECOM_LICENSE_PENDING`.

## Risks and Rollback

- Risk is limited to information hierarchy, responsive density and interaction presentation because all domain/API/authorization boundaries are unchanged.
- The development server uses Webpack because the existing external `node_modules` junction is rejected by Turbopack; the same source passed a complete Webpack production build.
- Rollback is a presentation-file revert. The local acceptance fixture is task-only and must never run against production.

## Related Versions

- `UI_PRODUCTIZATION_ROUND1_V126`
  - Relationship: direct visual and responsive design predecessor.
  - Reason: Round 2 continues the same restrained enterprise typography, spacing, primary-action and 390px behavior without introducing a parallel design system.
- `PLATFORM_ENTERPRISE_LIFECYCLE_V11`
  - Relationship: platform list and lifecycle functional authority.
  - Reason: all existing create, enter, update, disable, restore, archive and protected-delete semantics must remain unchanged.
- `PLATFORM_ENTERPRISE_IMPERSONATION_V1`
  - Relationship: “进入企业” identity and tenant boundary.
  - Reason: the primary action may become more prominent but must still create the same revocable platform impersonation context.
- `PLATFORM_WECOM_TOOLBAR_ACCESS_V1`
  - Relationship: platform-side WeCom helper and tenant-private-data exclusion.
  - Reason: the platform page may reuse only the static configuration helper and must not read tenant-private administration data.
- `WECOM_TOOLBAR_CONFIGURATION_HELPER_V1`
  - Relationship: exact four-entry copy-helper contract.
  - Reason: the new presentation must remain manual-only, origin-derived and explicit that it does not provision or modify WeCom.
- `ADMIN_CONSOLE_V112`
  - Relationship: enterprise administration shell and server-derived identity baseline.
  - Reason: Round 2 reorganizes the existing shell and routes rather than creating another administration product.
- `ENTERPRISE_KNOWLEDGE_ASSETS_V1`
  - Relationship: current enterprise knowledge navigation and management terminology.
  - Reason: the workbench must preserve the knowledge home, upload, documents and tenant-scoped retrieval boundaries.

## Historical Records Actually Read and Decision Impact

- Recent context: `2026-09-27-ui-productization-round1-v126.md`, `2026-09-27-weapon-library-scenario-v126.md`, `2026-09-27-customer-operations-minimal-loop-v125.md`.
  - Impact: preserved Round 1 design language and the v1.2.5/v1.2.6 customer/weapon/BattleRecord regression boundary.
- Relevant platform context: `2026-09-27-platform-enterprise-lifecycle-v11.md`, `2026-09-26-platform-enterprise-impersonation-v1.md`, `2026-09-26-platform-wecom-toolbar-access-v1.md`.
  - Impact: preserved lifecycle transitions, server-validated impersonation, platform/tenant identity separation and platform denial from tenant-private data.
- Relevant administration/WeCom context: `2026-09-25-wecom-toolbar-configuration-helper-v1.md`, `2026-09-15-admin-console-v112.md`, `2026-09-27-enterprise-knowledge-assets-v1.md`.
  - Impact: retained the existing admin shell, exact four manual-copy entries, intrinsic MarketClaw entry notice, knowledge routes and server-derived enterprise identity.

## Index Update

- `docs/version-history/INDEX.md` updated: `true`.
