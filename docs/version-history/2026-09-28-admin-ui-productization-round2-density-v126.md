# MarketClaw Admin UI Productization Round 2 Density Tuning V1.2.6

## Metadata

- Version ID: `ADMIN_UI_PRODUCTIZATION_ROUND2_DENSITY_V126`
- Application candidate version: `v1.2.6-candidate`
- Date: `2026-09-28`
- Status: `LOCAL_BUILD_BROWSER_REGRESSION_PASS_PENDING_OWNER_ACCEPTANCE`
- Production baseline: `v1.2.4` / `1a8c649eff00d75db7ba472cb9e02673b1a72dfe`
- Development baseline: `8d8f0792974488095939066ae79093d7c4a1da37` plus the existing uncommitted v1.2.5/v1.2.6 candidate worktree.
- Result commit/PR/release: `UNCOMMITTED`; no push, tag, image, deployment, production database or WeCom action was authorized.
- Author: `Codex`

## Objective and Scope

Keep the accepted Round 2 platform layout and lifecycle behavior, while making the enterprise list fit common 1366px and 1440px desktop widths without horizontal scrolling. Enterprise names and key list text must remain on one line with ellipsis when space is constrained, and the operations summary must use less first-screen height.

This is presentation-only. APIs, stored data, permissions, tenant isolation, lifecycle transitions, platform impersonation, enterprise creation and WeCom behavior remain unchanged.

## Baseline Before Change

- The desktop enterprise table exposed nine columns and forced a `1080px` minimum table width inside the administration shell.
- Enterprise names and BusinessPack text could wrap, increasing row height and making scanning inconsistent.
- The four-item operations summary used larger number sizing and `18px 20px` cell padding.
- The existing mobile layout already used responsive operational cards and did not require redesign.

## Changes

- Reduced the desktop list from nine visible columns to five core columns: enterprise, type/status, BusinessPack, service term and operations.
- Moved opening date, expiry date, remaining days and last-active date into the existing “更多操作” detail panel.
- Applied fixed table layout plus single-line ellipsis to enterprise name, member/admin summary, enterprise type, BusinessPack and service-term text.
- Removed desktop table horizontal scrolling while preserving the existing mobile card transformation.
- Reduced operations-summary padding, spacing and number size without changing any metric or copy.
- Kept all four enterprise-status filters on one desktop row by using a flexible title column, an intrinsic-width filter column and tighter button padding; the existing mobile two-column filter layout remains unchanged.
- Extended the existing Round 2 browser harness with explicit 1366px table-fit, single-line enterprise-name, expanded-detail and 1366/1440px single-row filter checks.

## CHANGE_SCOPE

- Product UI: `components/platform/enterprise-lifecycle-table.tsx`, `app/admin/admin.css`.
- Local acceptance support: `scripts/ui-productization-round2-browser.js` and `docs/acceptance/v126-ui-round2-platform-desktop-1366.png`; existing Round 2 screenshots were refreshed by the same harness.
- Database impact: none.
- API impact: none.
- Permission and tenant-isolation impact: none.
- Business-flow and lifecycle impact: none.
- Customer, BattleRecord, AI and WeCom behavior impact: none.
- Incidental refactoring or unrelated development: none.

## DATABASE_CHANGE

- `ADD`: none.
- `MODIFY`: none.
- `DELETE`: none.
- Migration status: `NOT_REQUIRED`.
- Rollback: revert the two presentation files and acceptance-harness increment; no data restoration is required.

## Acceptance Evidence

- TypeScript `--noEmit`: PASS.
- Scope guard: PASS.
- `git diff --check`: PASS; existing LF/CRLF notices only.
- Isolated Webpack production build: PASS, all 29 page groups. The first Turbopack attempt reproduced the already-recorded external `node_modules` junction rejection; no dependency or configuration change was made.
- Round 2 required-auth browser regression: PASS for platform operations, enterprise-admin workbench, WeCom configuration, dialog focus, role boundaries and tenant binding.
- Responsive acceptance: PASS at 1440px, 1366px and 390px; page horizontal overflow: NONE.
- 1366px enterprise table: table scroll width did not exceed its container; enterprise-name computed `white-space` was `nowrap`.
- Desktop status filters: PASS at 1366px and 1440px; all four buttons were present and shared the same vertical position.
- Expanded secondary details: opening date and last-active date remained visible through the existing “更多操作” control with no horizontal overflow.
- Task-only build directory `.next-ui-round2-density` was removed after verification; the running local owner-acceptance environment on port 3214 was not interrupted.

## Current Conclusion

The Round 2 density tuning is locally implemented and technically accepted. It remains uncommitted and undeployed, and owner acceptance is still required before any GitHub or release action.

`BLOCKER=BLOCKED_OWNER_ACCEPTANCE_MISSING`

Independent WeCom license issue remains untouched: `WECOM_LICENSE_PENDING`.

## Risks and Rollback

- Long enterprise and BusinessPack names intentionally truncate in the table; the full value remains available through the native `title` text and the underlying record is unchanged.
- Secondary lifecycle dates require opening the existing “更多操作” panel on desktop; no field was removed from the UI.
- Rollback is limited to the presentation and acceptance files listed above.

## Related Versions

- `ADMIN_UI_PRODUCTIZATION_ROUND2_V126`
  - Relationship: direct UI and acceptance baseline.
  - Reason: this tuning preserves its enterprise-operations hierarchy, buttons, dialogs, responsive card layout and permission boundaries while reducing desktop density.
- `UI_PRODUCTIZATION_ROUND1_V126`
  - Relationship: shared responsive and restrained visual language.
  - Reason: spacing, typography and information priority continue the same productization direction without adding a parallel design system.
- `WEAPON_LIBRARY_SCENARIO_V126`
  - Relationship: current v1.2.6 functional boundary.
  - Reason: customer, weapon and BattleRecord behavior must remain outside this administration-only presentation change.
- `PLATFORM_ENTERPRISE_LIFECYCLE_V11`
  - Relationship: authoritative enterprise fields and transitions.
  - Reason: all lifecycle data, filters, actions and access effects remain unchanged while fields are rearranged between the core row and existing details.
- `PLATFORM_ENTERPRISE_IMPERSONATION_V1`
  - Relationship: authoritative “进入企业” behavior.
  - Reason: the primary operation remains the same server-validated impersonation flow.

## Historical Records Actually Read and Decision Impact

- Recent context: `2026-09-28-admin-ui-productization-round2-v126.md`, `2026-09-27-ui-productization-round1-v126.md`, `2026-09-27-weapon-library-scenario-v126.md`.
  - Impact: retained the accepted layout hierarchy, responsive conventions, v1.2.6 functional boundaries and pending-owner-acceptance status.
- Relevant lifecycle context: `2026-09-27-platform-enterprise-lifecycle-v11.md`.
  - Impact: preserved every existing lifecycle field, filter and transition while moving only secondary presentation into details.
- Relevant enterprise-entry context: `2026-09-26-platform-enterprise-impersonation-v1.md`.
  - Impact: preserved the existing platform-to-enterprise identity and tenant boundary without changing the primary action.

## Index Update

- `docs/version-history/INDEX.md` updated: `true`.
