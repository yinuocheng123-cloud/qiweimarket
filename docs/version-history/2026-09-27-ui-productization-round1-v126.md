# MarketClaw UI Productization Round 1 V1.2.6

## Metadata

- Version ID: `UI_PRODUCTIZATION_ROUND1_V126`
- Application candidate version: `v1.2.6-candidate`
- Date: `2026-09-27`
- Status: `LOCAL_BUILD_BROWSER_REGRESSION_PASS_PENDING_OWNER_ACCEPTANCE`
- Production baseline: `v1.2.4` / `1a8c649eff00d75db7ba472cb9e02673b1a72dfe`
- Result commit/PR/release: `UNCOMMITTED`; no commit, push, tag, image, deployment or production database action was authorized.
- Author: `Codex`

## Objective and Scope

Productize the existing workbench, customer operations and weapon-library presentation without changing the validated v1.2.5/v1.2.6 business loop. The workbench now prioritizes customer progress; the customer page puts stage, next action, follow-up and used weapons first; the weapon library is organized around sales scenarios and problems instead of files.

Non-goals were held: no database/API/permission/field change, no new workflow, no AI behavior, no CRM expansion, no WeCom authorization work and no production release.

## Changes

- Added a presentational enterprise-operations overview to `/`, driven only by existing customer and BattleRecord data.
- Reordered the existing customer page around customer name, current stage, next action, follow-up times, customer tags, stage weapons and formal follow-up history.
- Reframed the existing weapon route as a sales tool: current stage path, use scenario, problem solved and expandable talk-track/next-action details.
- Unified the three surfaces on the existing semantic color and spacing system and added responsive behavior for desktop and 390px mobile.
- Added Chinese labels for existing weapon category values. No stored category value changed.
- Added local-only deterministic acceptance fixtures and a read-only browser screenshot harness. These are forbidden against production.

## CHANGE_SCOPE

- UI source: `app/page.tsx`, `app/globals.css`, `components/battle-console.tsx`, `components/workbench-operations-overview.tsx`, `components/wecom-sales-workspace.tsx`, `components/wecom-sales-workspace.module.css`, and three existing customer-operation presentation files.
- Acceptance support: `scripts/ui-productization-round1-fixture.js`, `scripts/ui-productization-round1-browser.js`, and six screenshots under `docs/acceptance`.
- Database impact: none. Existing migrations were applied only to new disposable local acceptance databases; no migration was created or changed.
- API impact: none.
- Permission impact: none.
- User-data impact: none from the UI increment. The screenshot flow is read-only after deterministic local fixture setup.
- Configuration/security impact: none.
- Incidental refactoring or unrelated development: none.

## DATABASE_CHANGE

- `ADD`: none.
- `MODIFY`: none.
- `DELETE`: none.
- Migration status: `NOT_REQUIRED` for this UI round.
- Rollback: revert the listed presentation files; no data restoration is required.

## Acceptance Evidence

- TypeScript `--noEmit`: PASS after regenerating the local Prisma client from the existing schema.
- Scope guard: PASS.
- Webpack production build: PASS, including all 29 existing route groups.
- Real browser login through `/login`: PASS using a local sales fixture and required-auth mode.
- Workbench, customer operations and weapon library: PASS at 1440px and 390px; horizontal overflow: NONE.
- Customer operations contract/database: PASS for profile, tags, stage, BattleRecord transaction rollback, zero SalesFollowupDraft and tenant isolation.
- Weapon scenario contract/database: PASS for existing-model reuse, customer-stage weapons, BattleRecord association, tenant scope and `aiCalls=0`.
- Workbench context integrity: PASS, including invalid/mismatched context rejection and zero cross-customer overwrite.
- Multi-tenant isolation: PASS; both tenants retained one customer/record/weapon and cross-tenant leakage was zero.
- Content Supply regression: 20/20 PASS, preserving imported-asset lifecycle and cross-tenant boundaries.
- No production endpoint, database, server or authorization was accessed.

### Final readiness refresh — 2026-09-28

- The local required-auth acceptance environment remained healthy and accessible at `127.0.0.1:3214`.
- The owner had edited the fixture customer's next action during preliminary review. The browser harness was made data-tolerant by asserting that the real next action remains visible and non-empty instead of resetting data or requiring the original fixture sentence.
- The refreshed real-browser run passed login, workbench, customer operations, weapon library, 1440px, 390px and horizontal-overflow checks.
- Final screenshot inspection found an internal `analysis-session` reference in an existing BattleRecord action. The workbench and customer page now suppress only that internal reference at render time while preserving the stored action and record unchanged.
- This refresh changed only UI rendering and the local acceptance harness. No database model, API, permission, tenant boundary, BattleRecord behavior, AI behavior or WeCom behavior changed.
- Final TypeScript check, scope guard, `git diff --check` and Webpack production build: PASS.
- Final real-browser acceptance and screenshot refresh: PASS for all three pages at 1440px and 390px; internal `analysis-session` references: NOT VISIBLE; horizontal overflow: NONE.

## Screenshots

- `docs/acceptance/v126-ui-round1-workbench-desktop.png`
- `docs/acceptance/v126-ui-round1-workbench-mobile-390.png`
- `docs/acceptance/v126-ui-round1-customer-desktop.png`
- `docs/acceptance/v126-ui-round1-customer-mobile-390.png`
- `docs/acceptance/v126-ui-round1-weapon-desktop.png`
- `docs/acceptance/v126-ui-round1-weapon-mobile-390.png`

## Local Owner-Acceptance Environment

- URL: `http://127.0.0.1:3214/login`
- Role: `sales`
- Workbench: `/`
- Customer: `/wecom-sidebar/customer-sandbox?customerId=ui-v126-customer-yunqi&context=manual`
- Weapon library: `/wecom-sidebar/arsenal?customerId=ui-v126-customer-yunqi&context=manual`
- The task-owned local PostgreSQL instance, UI database, development server and dependency junction remain active only because the responsible owner requested an accessible acceptance environment. They must be stopped and removed after owner acceptance.

## Current Conclusion

Round 1 is technically accepted locally and is ready for owner real-business acceptance. It remains uncommitted and undeployed. Owner acceptance must not be inferred from automated or browser checks.

`BLOCKER=BLOCKED_OWNER_ACCEPTANCE_MISSING`

Independent issue retained without action: `WECOM_LICENSE_PENDING`.

## Related Versions

- `WEAPON_LIBRARY_SCENARIO_V126`
  - Relationship: direct functional baseline.
  - Reason: this round changes only the presentation of the already-accepted ArsenalItem/BattleRecord flow.
- `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`
  - Relationship: customer-page behavior and regression boundary.
  - Reason: customer stage, tags, next action and formal follow-up semantics must remain unchanged.
- `BUSINESSPACK_PRODUCT_MODEL_V123`
  - Relationship: customer-stage and enterprise-instance foundation.
  - Reason: the UI displays existing tenant BusinessPack stage data without changing the template model.
- `ENTERPRISE_OPERATION_CONFIG_V11_WHOLE_WOOD_BUSINESSPACK_V1`
  - Relationship: structured sales-weapon content source.
  - Reason: the scenario and talk-track presentation is derived from the existing operation-config fields.
- `MAIN_ALIGNED_SALES_WORKSPACE_CANDIDATE_V1`
  - Relationship: workbench/navigation baseline.
  - Reason: the existing sales workspace and manual-send boundaries remain intact.
- `SALES_ASSISTANT_POLISH_V1`
  - Relationship: prior UI and sales-assistant language baseline.
  - Reason: Round 1 preserves the restrained enterprise tone while reducing dashboard/file-list presentation.

## Historical Records Actually Read

- `2026-09-27-weapon-library-scenario-v126.md`
- `2026-09-27-customer-operations-minimal-loop-v125.md`
- `2026-09-27-platform-enterprise-lifecycle-v11.md`
- `2026-09-27-businesspack-product-model-v123.md`
- `2026-09-27-enterprise-operation-config-v11-whole-wood-businesspack-v1.md`
- `2026-09-23-wecom-sales-p0.md`
- `2026-09-07-main-aligned-sales-workspace-candidate-v1.md`
- `2026-09-12-sales-assistant-polish-v1.md`

## Index Update

- `docs/version-history/INDEX.md` updated: `true`.
