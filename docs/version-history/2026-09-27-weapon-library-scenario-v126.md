# MarketClaw Weapon Library Scenario V1.2.6

## Metadata

- Version ID: `WEAPON_LIBRARY_SCENARIO_V126`
- Application candidate version: `v1.2.6-candidate`
- Date: `2026-09-27`
- Status: `LOCAL_BUILD_DATABASE_BROWSER_PASS_PENDING_OWNER_ACCEPTANCE`
- Production baseline: `v1.2.4` / `1a8c649eff00d75db7ba472cb9e02673b1a72dfe`
- Development baseline: `8d8f0792974488095939066ae79093d7c4a1da37`
- Result commit/PR/release: `PENDING`; the working tree includes the uncommitted v1.2.5 candidate and this v1.2.6 increment. No commit, push, tag, image, deployment or production migration was authorized.
- Author: `Codex`

## Objective and Scope

Turn the existing tenant-owned sales materials into a first customer-scenario weapon flow without creating another knowledge system. A sales user can inspect weapons from the current customer page, manually select tenant-owned weapons while saving an official follow-up, and see the used weapons in existing follow-up history.

The objective is limited to existing `ArsenalItem`, BusinessPack customer stages, customer operations pages and `BattleRecord.arsenalIdsJson`. Non-goals remain explicit: no AI recommendation, no automatic send, no CRM/opportunity/task/dashboard expansion, no WeCom authorization work, no permission redesign and no production release.

## Baseline and Reuse Decision

- `ArsenalItem` already contains name, category, content/description, enterprise, BusinessPack, status, talk track, optional resource URL and optional stage relation.
- Whole-wood BusinessPack already initializes twenty structured weapon units with audience, use scenario, next action and knowledge reference.
- `BattleRecord.arsenalIdsJson` already stores weapon references; a new join table or follow-up model is unnecessary.
- `KnowledgeSource` remains the knowledge upload/retrieval system and is not merged into Arsenal.
- Imported Content Supply assets retain their explicit review/copy lifecycle. Generic manual follow-up can select only local assets (`sourceAssetId = NULL`).

## Changes

- Extended the existing customer profile response with available weapons from the same server-derived enterprise and the customer's enabled BusinessPack.
- Added a customer-page “武器库 / 推荐资料” section. The current customer stage only changes display priority; it is not an automatic recommendation algorithm.
- Presented weapon type, status, stage, audience, use scenario, customer material, talk track, next action, enterprise knowledge reference and optional content URL through the existing customer entry.
- Added an accessible manual weapon selector to the existing manual follow-up form.
- Validated every selected weapon inside the existing server transaction by ID, enterprise, BusinessPack, availability and local-source boundary, then stored it in `BattleRecord.arsenalIdsJson`.
- Added an explicit manual-use marker so existing AI/recommendation records are not misreported as used. Existing desktop and WeCom follow-up histories now show the weapon names only for confirmed manual use (or the pre-existing explicit-copy path).
- Kept the existing source-asset copy authorization workflow unchanged; imported assets are not silently recorded as used or sent.

## CHANGE_SCOPE

- Customer operation service/API response: `lib/customer-operations.ts` through existing `/api/customers/[id]` and `/api/customers/[id]/followups` routes.
- Customer UI: `components/customer-operations/customer-weapon-library.tsx`, type/CSS extensions, existing customer profile and manual follow-up components.
- Existing history surfaces: narrow presentation/response extensions in `components/battle-console.tsx`, `lib/sales/followup-store.ts` and `components/wecom-sales-workspace.tsx`.
- Acceptance: three `weapon-scenario` scripts, package script entries and desktop/mobile screenshots.
- Database impact: none for v1.2.6. No schema or migration was added by this stage.
- Permission impact: none. Existing `requireApplicationIdentity` continues to derive enterprise identity server-side; sales users still cannot edit stage or weapon definitions.
- User-data impact: only an explicit follow-up submit records selected local weapon IDs in the existing official BattleRecord.
- API impact: additive weapon options in the customer profile response and additive optional `arsenalIds` input on manual follow-up.
- Configuration/security impact: none. Imported-source approval/copy controls are preserved.
- Incidental refactoring or unrelated development: none.

## DATABASE_CHANGE

- `ADD`: none.
- `MODIFY`: none.
- `DELETE`: none.
- Migration status: `NOT_REQUIRED` for v1.2.6. The existing v1.2.5 additive migration was applied only to a disposable local acceptance database as part of the fresh chain; production was not accessed.
- Rollback: remove only this application increment. Existing `ArsenalItem`, `BattleRecord` rows and v1.2.5 additive schema remain valid; no data restoration is required for this version.

## Acceptance Evidence

- TypeScript `--noEmit`: PASS.
- Prisma schema validation: PASS.
- Production Webpack build: PASS; 29 page groups, including existing customer and follow-up routes.
- Scope guard: PASS with a process-local Git safe-directory setting; no global Git configuration changed.
- Diff whitespace check: PASS.
- Weapon scenario contract: PASS for model reuse, zero migration, manual-only selection, transaction write and tenant scope.
- Weapon scenario database: PASS for customer-stage weapon read, `BattleRecord` association, cross-tenant weapon rejection, zero AI calls and history-name resolution.
- Real production-auth browser acceptance: PASS for customer weapon entry, detail view, manual selection, saved history visibility, tenant isolation and desktop/390px layout.
- Existing customer operations browser regression: PASS for profile edit, tag association, stage change, stage-definition denial, BattleRecord, zero AI draft, administrator access and tenant isolation.
- Existing customer operations contract/database regression: PASS, including customer creation, profile edit, tags, stages, BattleRecord transaction rollback and permission boundaries.
- Enterprise operation configuration regression: PASS; BusinessPack stages/weapons and AI call chain remain unchanged.
- Content Supply regression: 20/20 PASS, including imported-asset lifecycle, tenant isolation, immutable evidence and generic-send rejection.
- Synthetic rows and both temporary acceptance databases were removed. The PostgreSQL instance started for this task was stopped. The temporary dependency junction was removed.
- A pre-existing Node development process on port 3214 recreated `.next/dev`; it was not stopped or deleted because it was not created by this task.

## Functional Acceptance

1. Sales can see the weapon entry: `PASS_LOCAL_REAL_BROWSER`.
2. Sales can inspect and manually select materials: `PASS_LOCAL_REAL_BROWSER`.
3. Customer scenario association: `PASS` through tenant BusinessPack stage configuration plus explicit follow-up use; no customer-specific parallel relation was introduced.
4. Tenant isolation: `PASS` in service validation, database rejection and authenticated browser checks.
5. Customer operation loop unchanged: `PASS`; the same transaction still creates one BattleRecord and updates customer stage/next action/follow-up time.

## AI Preparation Data and Gaps

Available now:

- Customer: current stage, last formal follow-up time, next action and next follow-up time.
- Follow-up: created time, operator, action, customer communication and confirmed used-weapon IDs.
- Knowledge/tooling: tenant BusinessPack weapon assets with type, stage, scenario, material, talk track, next action, knowledge reference and status.

Deliberate gaps for a later approved AI stage:

- `knowledgeReference` is descriptive text, not a foreign key to `KnowledgeSource`; reliable AI retrieval needs an explicit, separately designed binding before it can claim source-grounded recommendations.
- Weapon use remains JSON on BattleRecord. This is sufficient for the first product loop, but future aggregate analytics may need a normalized relation after real usage validates that need.
- No scoring, ranking, recommendation event, open/click/send tracking or outcome attribution exists.
- No automatic recommendation or AI call was added; observed AI calls in acceptance: `0`.

## Success and Failure Analysis

The implementation stayed small because both required domain models already existed. The important safety distinction is between “configured/available,” “manually recorded as used,” and “explicitly copied from an imported source”; the new marker preserves that distinction rather than treating every stored weapon ID as sent.

The first database fixture attempted to create an already-published imported asset and was correctly rejected by the existing `CONTENT_SUPPLY_DRAFT_ONLY` trigger. The fixture was reduced to the authorized local-weapon and cross-tenant checks; the full imported-source lifecycle then passed its existing 20-test suite. Browser harness corrections aligned assertions with the actual WeCom workspace route and explicit action-log URL; no product workaround was added.

## Current Conclusion

The `v1.2.6-candidate` weapon-library scenario increment is locally implemented and technically accepted. It is not an official release. A responsible owner must still complete the real business flow through the intended customer entry before commit/release approval.

`BLOCKER=BLOCKED_OWNER_ACCEPTANCE_MISSING`

Independent issue retained without action: `WECOM_LICENSE_PENDING`.

## Related Versions

- `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`
  - Relationship: direct base and regression boundary.
  - Reason: this stage extends only the customer profile/manual BattleRecord path and must not change its tag, stage, next-action or transaction semantics.
- `BUSINESSPACK_PRODUCT_MODEL_V123`
  - Relationship: stage and enterprise-instance foundation.
  - Reason: customer-stage weapon prioritization must use tenant BusinessPack instances without modifying the industry template.
- `ENTERPRISE_OPERATION_CONFIG_V11_WHOLE_WOOD_BUSINESSPACK_V1`
  - Relationship: structured weapon content source.
  - Reason: the existing 20 weapon units and their scenario fields are reused rather than rebuilt.
- `ENTERPRISE_KNOWLEDGE_ASSETS_V1`
  - Relationship: knowledge boundary.
  - Reason: KnowledgeSource remains the existing knowledge system while Arsenal remains the sales-use unit.
- `CONTENT_SUPPLY_TO_MARKETCLAW_NONPROD_INTEGRATION_V1`
  - Relationship: imported-asset safety boundary.
  - Reason: source assets require explicit review/copy and cannot be silently recorded as sent by this generic flow.

## Evidence

- `docs/acceptance/v126-weapon-scenario-desktop.png`
- `docs/acceptance/v126-weapon-scenario-mobile.png`
- `scripts/weapon-scenario-acceptance.js`
- `scripts/weapon-scenario-database.js`
- `scripts/weapon-scenario-browser.js`

## Index Update

- `docs/version-history/INDEX.md` updated: `true`.
