# MARKETCLAW_V1414_RELEASE_CANDIDATE

- Date/author: 2026-10-12 / Codex.
- Status: PREPARED_PENDING_EXPLICIT_V1414_RELEASE_APPROVAL. No push, tag, build or deployment.
- Objective: deliver accepted actual-page Ark/knowledge fix, with no further development.
- Production observed: v1.4.13 / c23548013c7e976440a9d3fe9e4c5870ca025399 / healthy / image sha256:829581614ebedd02c42d8dc180d5301daae61dc822867bc365d382adc1904d93.
- Frozen application: 243ae9a75ed7ac14f30b5f16b164722010d46f52.

## CHANGE_SCOPE

Four accepted runtime files, four related tests, acceptance record, version index, this record and three existing gate/profile files. Exact 14 paths:

- .github/workflows/v1-release-gate.yml
- app/api/sales/analyze/route.ts
- docs/version-history/2026-10-12-marketclaw-v1414-release.md
- docs/version-history/2026-10-12-reply-page-fallback-fix.md
- docs/version-history/INDEX.md
- lib/ai/fast-sales-runtime.ts
- lib/battle-store.ts
- lib/knowledge/knowledge-mvp.ts
- scripts/fast-sales-compound-question.test.js
- scripts/knowledge-faq-retrieval.test.js
- scripts/smart-reply-v131-acceptance.js
- scripts/wecom-p0-release-scope.js
- scripts/wecom-p0-release-scope.test.js
- scripts/wecom-sales-p0-faults.test.js

- Runtime: compound-question validation, complete FAQ retrieval and grounded three-level Ark output; existing HTTP503 AI_UNAVAILABLE replaces generic rule recommendations on failure.
- DATABASE_CHANGE=NONE. No schema, migration, permissions, customer data, model configuration, UI, OAuth, DataZone, dependencies or deployment-script changes. Successful API contract unchanged.
- Incidental refactoring/unrelated development=NONE. Dirty import scripts and prior release closeout excluded.

## Validation and release boundary

- Reuse accepted original-page real Ark runs: both questions, all three replies/switches, FAQ024 and FAQ001/002 citations PASS. Existing 18 focused tests and TypeScript PASS. Evidence: docs/acceptance/reply-page-final-results.json and accompanying original call record. No repeat model calls or local environment startup.
- Explicit v1.4.14 approval still required. Then reuse GitHub PR/Release Gate, single official build, existing server backup/restore verification and deployment. Preserve v1.4.13 image/environment and verified backup.
- Production acceptance pending: authenticated original page, freshly click Generate for both questions and inspect new three-level replies/citations. Historical replies do not count. No customer message sending.
- DEPLOY_STATUS=NOT_DEPLOYED; VERSION=v1.4.13; COMMIT=c23548013c7e976440a9d3fe9e4c5870ca025399; HEALTH_STATUS=healthy; ROLLBACK_READY=VERIFY_V1413_BEFORE_DEPLOY; SCOPE_AUDIT=EXACT_14_FILES; REGRESSION_STATUS=LOCAL_REAL_PAGE_ARK_PASS; BLOCKER=EXPLICIT_V1414_RELEASE_APPROVAL_PENDING.

## Related Versions / original records consulted

- 2026-10-12-reply-page-fallback-fix.md: accepted four-file repair, actual-page evidence and cleanup; runtime frozen.
- 2026-10-12-marketclaw-v1413-release.json: production baseline, original release procedure and next rollback target.
- 2026-10-11-marketclaw-v1412-release.md and 2026-10-11-mobile-reply-levels-restored.md: retain accepted UI and three-level behavior.

## Supplemental requirement check — release held before deployment

- Owner subsequently required no hardcoded 精配料 condition in platform-common processing.
- SCOPE_CONFLICT: approved fast-sales-runtime still contains the inherited `/精配料/` first-sentence matcher; this delta also added a 全精配/半精配 example to the common prompt. No enterprise-name/ID or FAQ024 runtime selector was introduced. Cannot claim the approved artifact fully satisfies the new genericity requirement.
- Existing Release Gate 38222798316 PASS, including tenant-attack, multi-tenant isolation and API tenant boundaries. Retrieval continues to filter by authenticated enterpriseId.
- Official build 38223488675 PASS at approved commit; immutable v1.4.14 tag and image exist. PR76: https://github.com/yinuocheng123-cloud/qiweimarket/pull/76.
- Artifact transfer interrupted with unexpected transport EOF at approximately 2.9%; no deployment or backup command executed. No retry after supplemental scope conflict. Partial local transport copy retained pending release disposition; no production source/config changes.
- DEPLOY_STATUS=HELD_NOT_DEPLOYED; VERSION=v1.4.13; COMMIT=c23548013c7e976440a9d3fe9e4c5870ca025399; HEALTH_STATUS=healthy; ROLLBACK_READY=v1.4.13 image and environment retained; SCOPE_AUDIT=SUPPLEMENTAL_REQUIREMENT_CONFLICT; REGRESSION_STATUS=LOCAL_PAGE_PASS_GITHUB_GATE_PASS_PRODUCTION_TWO_QUESTION_PENDING; BLOCKER=APPROVED_ARTIFACT_CONTAINS_PROHIBITED_DOMAIN_CONDITION.
- Browser control recovered via documented tab API; original enterprise login reaches 原配精材 reply page, with no selected customer. No login bypass, new permissions, customer reads or generation claimed.
- No runtime modifications made after approval. Do not overwrite immutable tag or deploy a different commit under previous authorization.
