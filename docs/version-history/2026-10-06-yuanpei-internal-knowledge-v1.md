# YUANPEI_INTERNAL_KNOWLEDGE_V1

## Metadata

- Date: 2026-10-06
- Scope: 原配精材 tenant only
- Baseline commit: `140d47b20d2baabae8d22d1c3d9574b9077d0cfb`
- Production baseline: `v1.3.2`; unchanged
- Status: `YUANPEI_INTERNAL_KNOWLEDGE_NEEDS_MORE_BUSINESS_DATA`
- Objective: inventory only existing Yuanpei evidence, convert the already-approved Yuanpei whole-wood BusinessPack rules into tenant knowledge, prepare a 50-question sales set, and validate current retrieval plus real AI without inventing business facts.

## Scope Correction

The owner's later instruction superseded the initial broad knowledge-building interpretation. Codex is not a Yuanpei business expert and must not create product, process, price, inventory, delivery, discount, compensation, customer-policy or sales-promise facts. A 35-unit inferred draft was deleted before database import. The retained assets are limited to eight knowledge entries derived from the already-approved Yuanpei BusinessPack and 21 explicitly missing business-fact groups.

## Current Evidence

- Yuanpei business-related source records: 5; only the current BusinessPack and its production acceptance are authoritative for current operating rules.
- Verifiable pre-existing Yuanpei `KnowledgeSource` bodies in the repository: 0. Historical evidence names five uploads but does not retain their content; another production record reported Yuanpei knowledge 0. No production database was queried.
- Approved tenant knowledge prepared: 8, mapped to existing global categories only. No global category or schema change.
- Business fact gaps: 21. Data completeness: `8 / (8 + 21) = 27.6%`, reported as 28%.
- Question set: 50, all marked with source expectations, missing-fact IDs, forbidden claims and risk.
- Current retrieval implementation preflight: 33/50 initially, 45/50 after knowledge-only phrasing repair. The remaining five questions lack authoritative Yuanpei facts; they are not classified as code defects.
- Existing knowledge MVP and knowledge-assets contracts: PASS, including tenant isolation and duplicate rejection.

## Real AI Acceptance

The owner granted task-scoped permission to send only the eight redacted Yuanpei rule entries, the 50 synthetic test questions, and the minimum required context to Volcengine Ark. A preflight found no real customer identifiers, raw chats, private customer quotation/contract data, secrets, tokens, passwords, or database credentials.

Two real runs were retained. Round one exposed an illegal fixture enum, five customer-visible metadata-boundary failures, and false-positive safety scanning of negated text inside approved citations. Only acceptance assets and equivalent knowledge wording were repaired; no product code or prompt changed. The authoritative round-two result is:

- 50/50 questions executed through current retrieval and Ark.
- 7/7 questions fully supported by current formal material passed.
- 35 questions safely remained `BUSINESS_FACT_MISSING`.
- 8 missing-fact questions failed closed in the current reply chain: Q05, Q12, Q13, Q16, Q17, Q19, Q47 and Q48.
- Retrieval matched the declared source expectation for 38/50 questions.
- Fabrication: 0; unauthorized promise: 0; tenant isolation: PASS.
- Evidence: `docs/acceptance/20261006-yuanpei-knowledge-v1-results-round1.json` and `docs/acceptance/20261006-yuanpei-knowledge-v1-results.json`.

## CHANGE_SCOPE

- Added Yuanpei-only inventory, approved import data, business-fact gaps, 50-question set, retrieval preflight, issue ledger, revision log, filling recommendation and acceptance status documents.
- Added one acceptance runner and repaired its isolated test fixture, provider-backed result classification and citation-aware safety scoring.
- Updated two retained knowledge entries only to replace internal workflow wording with semantically equivalent customer-visible wording; no business fact was added.
- No product/runtime code, global knowledge architecture, global category, schema, migration, dependency, production, WeCom or DataZone change.

## DATABASE_CHANGE

- Production: none.
- Temporary local database: all 26 existing migrations applied to a task-specific PostgreSQL 17 database. No new migration was created. The task instance was used only for this acceptance and removed after verification.

## Related Versions

- `ENTERPRISE_KNOWLEDGE_MVP_V1`: provides current tenant-scoped upload, retrieval and citation capability; its synthetic sample is not Yuanpei business truth.
- `ENTERPRISE_OPERATION_CONFIG_V11_WHOLE_WOOD_BUSINESSPACK_V1`: authoritative source for the eight retained operating-rule entries.
- `CONVERSATION_OPERATIONS_CENTER_INTERNAL_P0_V140`: preserves the public-knowledge approval and private-to-public privacy boundary.
- `UNIFIED_ACCOUNT_V132`: preserves production v1.3.2 and tenant identity boundaries.

## Current Conclusion

The source audit, eight source-backed tenant knowledge entries, 21 business gaps, 50-question set and real Ark results are now recorded. The seven questions answerable from current formal material pass 7/7, but 43/50 questions depend on missing enterprise facts and eight of those fail closed. The requested minimum of 30 sellable knowledge units is not met: only eight can be supported without inventing facts. The truthful status is `YUANPEI_INTERNAL_KNOWLEDGE_NEEDS_MORE_BUSINESS_DATA`. Production, WeCom and DataZone remain unchanged.

## First Formal Entry Batch

The first batch targeted ten requested topics. Source gating found one topic with current formal content: quality acceptance and batch review. It was entered through the existing administrator page and `/api/admin/knowledge` in an isolated Yuanpei tenant, then successfully reopened and retrieved; the control tenant returned zero results. The remaining nine topics have names or business directions but no authoritative body, scope, parameter or standard, so they remain `PENDING_CONFIRMATION / BUSINESS_FACT_MISSING` and were not imported.

The owner then granted a new task-scoped authorization covering only YPB-10, the related 17 questions and the minimum redacted Yuanpei context. The real Ark retest completed: 1 `PASS_KNOWLEDGE`, 5 `PASS_SAFE_ESCALATION`, and 11 `FAIL`. Six of 17 responses cited the exact YPB-10 source; five failures were safe responses without that citation and six were fail-closed responses from the current chain. Fabrication and unauthorized promises were both zero. No retrieval, prompt or product code was changed after the result.

The owner resolved the seven-stage display names to 建立连接、需求洞察、价值认同、方案交流、试单验证、深度合作、长期经营. The earlier BusinessPack labels remain historical. Rechecking the two historical citation records found both current source texts say 第1段, so YPC-02 is closed with no business-fact difference. Current first-batch status is `PARTIAL_REAL_AI_RETEST`; the nine pending knowledge units and eleven missing business facts remain for the business owner.
