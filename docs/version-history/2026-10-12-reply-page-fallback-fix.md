# REPLY_PAGE_FALLBACK_FIX

- Date: 2026-10-12 (Asia/Shanghai); author: Codex.
- Status: LOCAL_REAL_PAGE_ARK_ACCEPTANCE_PASS; RELEASE_NOT_AUTHORIZED; production unchanged.
- Objective: restore existing page knowledge replies, and explicitly fail instead of recommending generic rule templates when AI generation fails. No release authorized for this delta.
- Baseline: production v1.4.13 / c23548013c7e976440a9d3fe9e4c5870ca025399.

## Evidence and root-cause limits

- Owner identified the incident as around 12:22. Closest persisted smart_reply event is 12:20:23.857: Ark success, 9681 ms, 1744 input tokens, 563 output tokens, knowledgeUsed=true, knowledgeCount=3. It records provider success, not downstream reply validation success. It is not enough to claim exact correspondence to the owner's request.
- Scoped 12:15–12:30 production logs expose no provider/guard failure code. No unrelated customer messages were read. Exact historical failing reply is not retained in accessible evidence.
- A deterministic synthetic regression reproduces a specific false rejection: an answer beginning with a company introduction passes for the first question alone but fails for “原配精材是做什么的？精配料和别的材料有什么区别？” because the first-sentence checker matches a keyword from the second question against the first sentence.
- The actual page API catches provider/guard failure and invokes rules_only, returning HTTP 200 and rule recommendations with AI_FALLBACK. Prior real-Ark acceptance called analyzeCustomer directly with a synthetic customer, bypassing page API/history/usage/error handling. Prior success must not stand in for page acceptance.

## CHANGE_SCOPE

- lib/ai/fast-sales-runtime.ts: compare the first answer sentence to the first question; existing length, numeric-fact, promise and metadata protections remain.
- app/api/sales/analyze/route.ts: remove rules_only retry/fallback; reuse existing HTTP 503 AI_UNAVAILABLE and page error state. Successful three-level output contract unchanged.
- scripts/fast-sales-compound-question.test.js: positive compound-question regression plus irrelevant first answer and unsupported promise/number rejection.
- scripts/wecom-sales-p0-faults.test.js and scripts/smart-reply-v131-acceptance.js: update existing failure contract to explicit error without fabricated recommendations.
- DATABASE_CHANGE=NONE; production/API permissions, model config, UI layout/interactions, OAuth and DataZone unchanged. No new dependencies, architecture or modules.

## Validation and remaining blocker

- 10 focused guard/API fault tests PASS; TypeScript noEmit PASS; existing 7 Fast Sales scenarios PASS; Smart Reply acceptance PASS. These are local checks, not real page/Ark acceptance.
- Prepared one-time local original-page harness (docs/acceptance/reply-page-local.cjs) and real-provider observation (reply-page-capture.cjs). Uses an isolated local database and synthetic customer, copies only enabled enterprise knowledge, keeps Ark credentials only in process memory, and never writes production.
- Automatic approval review rejected execution: moving enterprise knowledge and ARK_API_KEY into local acceptance needs explicit authorization. Requested a single bounded approval; no alternative transfer or credential workaround attempted. No knowledge or credential transfer occurred.
- Browser production entry redirected to WeCom OAuth; no desktop enterprise session available. No identity forged or authorization bypassed.
- Real page tests required: “精配料是什么？” and “原配精材是做什么的？精配料和别的材料有什么区别？”, all three actual Ark replies and citations, explicit error without template on failure. Do not propose release until this passes.
- Rollback: local revert of this scoped delta; current production v1.4.13 and existing v1.4.12 rollback remain untouched.

## Related Versions / original records consulted

- 2026-10-12-marketclaw-v1413-release.json: deployed FAQ fix and direct-call acceptance boundary; preserve original knowledge and avoid claiming page acceptance from an isolated call.
- 2026-10-11-marketclaw-v1412-release.md: preserve accepted mobile UI and current production/release boundaries.
- 2026-10-11-mobile-reply-levels-restored.md: retain original three-level switching and honest distinction between generated and unavailable content.
- 2026-09-15-enterprise-knowledge-mvp-v1.md: reuse enabled tenant-scoped knowledge and citation mechanism; no knowledge rebuild.

## Approved real-page acceptance and final scope

- Owner explicitly approved 30 knowledge copies in an isolated local database and in-memory-only Ark credential use. Approval review permitted the subsequent execution. No production writes or customer/chat copying.
- Actual browser entry `/wecom-sidebar/reply?customerId=local-reply-customer` used the real page POST `/api/sales/analyze`, database retrieval, actual Ark model `doubao-seed-2-0-lite-260215`, output validation, usage ledger and rendered reply switches. Existing test identity and synthetic customer isolate data; this is local original-page acceptance, not production phone acceptance.
- Real-page testing found initial prompt-only guard repair insufficient: an initial detailed answer invented an unsupported industry, and the compound question retrieved FAQ001 but omitted its comparison evidence. These failed intermediate attempts are not counted as acceptance.
- Additional minimal runtime scope: `lib/knowledge/knowledge-mvp.ts` reuses existing ranking per question, merges complete matching excerpts into a unique citation per source, and adds an existing-style query synonym for ordinary/other-material versus buying-material comparisons. `lib/battle-store.ts` accepts the corresponding multi-FAQ location so original evidence drafts remain grounded. `lib/ai/fast-sales-runtime.ts` tightens the existing facts-only instruction and covers all compound subquestions, without changing schema or model.
- Final question 1: 精配料是什么？ Page HTTP200, actual Ark three distinct replies and switches PASS; citation FAQ024 complete; explains half width/thickness versus full length/width/thickness without missing-definition fallback.
- Final question 2: 原配精材是做什么的？精配料和别的材料有什么区别？ Page HTTP200, actual Ark three distinct replies and switches PASS; citation FAQ001 and FAQ002; explains served businesses and contracted selection/color/grain/material-processing/preparation compared with purchasing material directly. No unsupported other-material performance comparison.
- Replaying final real Ark output through exact production v1.4.13 guard rejected the compound short answer; fixed guard accepted all three. One rejected level formerly triggered all-level rules fallback. This is confirmed reproduction, while the exact historical 12:22 response remains unavailable.
- Final validation: 18 focused tests and TypeScript noEmit PASS; prior 7 Fast Sales and Smart Reply checks retained. Explicit provider failure test returns HTTP503 AI_UNAVAILABLE and no analysis/replies or second rules call. No production changes, GitHub push, tag, build or deployment.
- Evidence: docs/acceptance/reply-page-final-results.json (real outputs, source excerpts, old/fixed guard comparison); docs/acceptance/reply-page-real-ark.jsonl (provider evidence); docs/acceptance/reply-page-definition.png (original page screenshot).
- Cleanup PASS: dedicated marketclaw_reply_page_20261012 database dropped with its 30 copied knowledge records; task Next child processes stopped; task-started PostgreSQL stopped; task .tmp-reply-page-next cache removed; automatic tsconfig/next-env changes restored; credential never persisted. Original sources, production, prior databases and rollback assets retained.
- Minimal release proposal: only four runtime files above plus focused tests and this record; reuse original local → GitHub → server procedure after owner acceptance/version approval. Preserve current v1.4.13 rollback. No UI, DataZone, OAuth, permissions, production config, schema or knowledge re-upload.
