# YUANPEI_SALES_INFORMATION_ARCHITECTURE_V1

- Date: 2026-10-06
- Status: `LOCAL_STATIC_AND_CONTRACT_PASS_PENDING_REAL_BROWSER_OWNER_RETEST`
- Scope: `YUANPEI_TENANT_ONLY`
- Baseline commit: `b39e1a0157b6938d62d0bfa95abcdec4d1c370a2`
- Production baseline: frozen `v1.3.2`; unchanged
- Author: Codex

## Objective

Close only the Yuanpei sales-side information architecture and presentation layer around five questions: what the customer said, how to reply, which real material to send, how to judge the customer, and what to do next. Stop after targeted regression; do not release or deploy.

## Baseline and historical context read

Recent records read:

- `YUANPEI_MANUAL_ACCEPTANCE_ROUND2_V1`: preserves the 29 ACTIVE / 13 pending-detail baseline, the manual smart-reply mode, no-suggestion-write behavior, and local acceptance URL.
- `YUANPEI_OWNER_CONFIRMED_KNOWLEDGE_CLOSEOUT_V1`: freezes the approved 29 knowledge units and prohibits changing the 13 pending details.
- `YUANPEI_DETAIL_ENRICHMENT_CLOSEOUT_V1`: preserves the fact-evidence boundary and production/other-tenant no-change boundary.

Directly relevant historical records read:

- `SMART_REPLY_V131`: reuse the existing customer/knowledge/weapon pipeline, manual-send boundary, and server-derived tenant.
- `UI_PRODUCTIZATION_ROUND1_V126`: retain the current design system and responsive shell; do not redesign unrelated UI.
- `WEAPON_LIBRARY_SCENARIO_V127`: reuse the existing Arsenal model and rule recommendation; do not create a parallel weapon store or AI call.
- `SALES_ASSISTANT_POLISH_V1`: retain the existing short/standard/detailed replies and customer-copy workflow.
- `ENTERPRISE_KNOWLEDGE_ASSETS_V1`: retain KnowledgeSource lifecycle/retrieval and tenant boundaries while improving only the reading surface.

These records led to presentational reuse only: no schema, migration, new dependency, tenant predicate, WeCom, DataZone, production, or knowledge-fact change.

## CHANGE_SCOPE

- Smart reply UI: customer message first; recommended reply first result; existing three modes; 1—3 best materials; five-line customer judgment; separate next action; citations last and collapsed.
- Advisor UI: four primary blocks only—current judgment, one priority action, up to three reasons, and how to do it. Customer profile and history move under “查看完整客户情况”.
- Weapon UI: recommendation display is capped at three in the reply flow; zero-result copy is honest and simple; no case or weapon content is invented.
- Knowledge UI: compact five-column list; view and edit share the same 76vw large panel; save returns to view; all visible metadata/status labels are Chinese.
- Next-action wording: replace one known abstract fallback with a sales-owned, same-day confirmation action.
- Tests: add a Yuanpei IA contract and update directly affected knowledge/weapon/round-two assertions to the new user-visible contract.
- Incidental refactoring or unrelated work: none.

## DATABASE_CHANGE

- ADD: none.
- MODIFY: none.
- DELETE: none.
- Schema/migration: none.
- Knowledge facts: unchanged.
- Other tenants: unchanged.

## Verification

- `npx tsc --noEmit`: PASS.
- Scope guard: BLOCKED by four pre-existing tracked version records containing its forbidden `nginx` token. The same baseline defect is already documented in `CONVERSATION_OPERATIONS_CENTER_V01` and `WECOM_CURRENT_CONVERSATION_P0`; this round does not change those records or weaken the guard.
- `test:yuanpei-sales-ia`: PASS.
- `test:current-conversation-p0`: 15/15 PASS.
- `test:wecom-sales-p0`: 29/29 PASS.
- `test:today-battle`: PASS; AI batch calls 0.
- `test:customer-operations`: PASS.
- `test:knowledge-assets`: PASS.
- `test:weapon-scenario:recommendation`: PASS; tenant scope server-derived, AI calls 0.
- Manual acceptance URL `/login`: HTTP 200.
- Fake customer-case scan across current Yuanpei JSON assets: 0 matching case files.
- Real weapon count: not reverified in this shell because the isolated acceptance database URL was not inherited; the UI contract remains honest for either populated or zero-result states.

The real-browser script did not run because the current shell did not inherit the existing isolated `marketclaw_yuanpei_manual` database URL. It stopped before authentication or mutation. The already-running `3224` service was not restarted, and database credentials were not guessed or exposed. Owner acceptance is therefore still required.

Two historical tests retain pre-existing assertion drift and were not treated as product regressions: `test:smart-reply-v131` expects the superseded `BLOCKED_PERMISSION` constant, and `test:p0-internal-metadata` expects an older natural-language opening expression.

## Current conclusion

The scoped source, type, tenant-boundary, send-boundary, knowledge, weapon, Today Battle and customer-operation contracts pass. Final browser and owner acceptance remain outstanding, so this record must not claim the requested final PASS status.

- `PRODUCTION_CHANGED=NO`
- `WECOM_CHANGED=NO`
- `OTHER_TENANT_CHANGED=NO`
- `REAL_AI_LANGUAGE_RETEST_REQUIRED=YES`
- `BLOCKER=BLOCKED_PREEXISTING_SCOPE_GUARD_BASELINE_AND_OWNER_ACCEPTANCE_MISSING_AND_REAL_BROWSER_ENV_NOT_INHERITED`

## Rollback

Revert the listed presentation, wording, and test changes. No migration or data restoration is required.

## Related Versions

- `YUANPEI_MANUAL_ACCEPTANCE_ROUND2_V1`
  - Relationship: direct candidate and local acceptance baseline.
  - Reason: preserves manual smart reply, 29 ACTIVE knowledge, no suggestion writes, and the existing owner environment.
- `SMART_REPLY_V131`
  - Relationship: reply pipeline and send-boundary authority.
  - Reason: this round reorders and separates output without changing provider or send behavior.
- `WEAPON_LIBRARY_SCENARIO_V127`
  - Relationship: weapon data/recommendation authority.
  - Reason: existing Arsenal data remains the only weapon source; zero real items uses an honest empty state.
- `SALES_ASSISTANT_POLISH_V1`
  - Relationship: three-level customer reply authority.
  - Reason: short/standard/detailed outputs are reused rather than regenerated in the UI.
- `ENTERPRISE_KNOWLEDGE_ASSETS_V1`
  - Relationship: knowledge lifecycle and tenant authority.
  - Reason: only view/edit layout and visible labels change.
- `UI_PRODUCTIZATION_ROUND1_V126`
  - Relationship: current visual system.
  - Reason: reuse existing spacing, colors, responsive shell and components.
