# DATAZONE_SOURCE_MARKERS_V2_20261118

Date: 2026-11-18 Asia/Shanghai. Author: Codex. Status: LOCAL_IMAGE_VALIDATED_NOT_RELEASED.
UNIQUE_GOAL: adapt the validated PR111 local pilot to source_id/content_hash only, without original-text output/display.
Base runtime: 2c65de8f322f8d0a5132da5cdd1212691145294a; subsequent evidence-only 4ccf6bf retained on same existing worktree/branch.
Reason/evidence: owner reports Tencent model review rejection for prompt requiring verbatim knowledge quotations. This rejection and revised two-field instruction are owner-provided, NOT independently verified through Tencent UI. Prior “review pending” is superseded by this report; no claim of approval/resubmission.

## Changes / boundary
- Keep original sync_knowledge I/O, tenant/corp/agent scoping, knowledge revision and legacy-v1 recommended_reply behavior. No knowledge program rewrite.
- New pilot explicitly three-strategy-v2; v1 pilot rejected, so old quote-bearing jobs/results cannot be reused with v2. Existing cache scope includes protocol version. No automatic fallback or single-to-three conversion.
- Prompt, Python validator, registration draft, TypeScript parser and per-tier UI use exactly source_id/content_hash. Extra excerpt is rejected for the affected tier, not silently presented. No name/location/raw source body is returned in new source markers.
- Actual task-provided knowledge snapshot is supplied server-side as private source_documents to start, validated by ID/hash and bounded size, bound into existing job/operation context under verified SDK corp/agent/member/contact identity. It is not a new model API argument; existing model request still uses the already synchronized kb_id. No private document input/log/response exposed to UI.
- Private documents share existing protected job persistence and 600-second access TTL (no claim of guaranteed immediate physical erasure at expiry). Existing grants, knowledge revision, hash and operation conflict checks stay in force. No new database.
- Zone validates each tier's ID/hash against that exact context; application separately validates against current tenant/snapshot before publication. A source exists/was provided does NOT prove it was retrieved or actually supported any claim.
- Previous application-side high-risk literal check moves inside Zone. Unsupported numeric/delivery/commitment assertions fail the tier. Source-copy guard rejects full-document copies and contiguous 12-character copies in output; common analysis fields fail closed, affected option text/refs are cleared. This finite guard is conservative, may reject useful paraphrases, and does not prove semantic fidelity or comprehensive non-disclosure. Actual reviewed model behavior still needs Tencent validation.
- New pilot component lists each tier's IDs/Hash and “来源及版本匹配不代表回复内容已被资料证实”. No raw-text button/fetch/dialog for this protocol, including stale-reader suppression. Existing manual/legacy citation UI is preserved.
- No callback, permissions, secrets, production configuration, dependency, workflow or database change. No external writes. PRODUCTION_DEPLOY_PERMISSION=NONE.

CHANGE_SCOPE: existing Zone core/program/prompt/schema/build version; existing app datazone client/knowledge resolver/current reply and reply component; affected fixtures/probes/tests and version/evidence records only.
DATABASE_CHANGE=NONE. No unrelated refactor or new service.

## Local acceptance
Affected suites: Python 25/25, Node protocol/runtime/three-tier/manual 29/29, seven reused TS bridge checks 7/7; full-project tsc --noEmit --incremental false exit 0.
Covers valid two-field sources, forged/unprovided/stale/cross-enterprise references, per-tier separation, unknown/old protocol rejection, private risky-claim/raw-copy guard, extra excerpt rejection and no original field/text in synthetic pilot output/actual component.
First test attempt found two length-test fixtures still supplying excerpt; updated only normal fixtures to new contract and retained negative excerpt injection. Subsequent checks passed.
Actual source sync/start/get/Python -> TS parser/publicAnalysis/component harness executed using synthetic provider/model/envelope. Does not constitute live retrieval, browser/phone or Tencent acceptance.
Actual image identity, start/replay and final result will be appended after the single fixed-source build. Existing valid manual/legacy/rollback evidence reused except affected checks.

## Registration / rollout preparation only
Use existing ProgramID/capability IDs, v2 optional contract selector on start/get (omitted legacy) and v2 private source_documents on start. Result schema has per-tier source_refs only two fields; no original-text output/example. Program image and app parser must use same v2 contract.
Before any external write: confirm revised model approved AND published with actual v2 output, original RSA registered version match, exact formal program/application/enterprise/agent and model ability binding, and Tencent version rollback mechanism. Do not overwrite legacy model bindings.
Future local -> authorized GitHub exact-scope CI/Release Gate -> current capacity gate -> explicit release approval -> approved image/schema/model/app -> one consented phone conversation. Old PR111 gates do not approve this expanded candidate; none weakened.
Real acceptance must now verify marker-to-version identity and private grounding behavior, without an app knowledge-original viewer. Source match alone is never accepted as proof of supported reply.

## Rollback
This round does not replace any production/Tencent version. Preserve 2c65de8 and its image/rootfs as code-history recovery assets, but its quotation-producing v1 pilot is NOT an eligible new Tencent publication or live fallback after the reported rejection.
On a future v2 incident: stop new pilot tasks; do not replay v2 jobs under v1/legacy; restore approved manual/legacy application and original compatible model/program binding if that restoration is explicitly authorized. Keep customer/knowledge data, private keys and prior assets; no database deletion/migration or shared-service operation.
Historical legacy Zone rootfs 6a3b310 SHA256 8fff7fa42111912344385e6e1c3b7d445f3a7d5dfb674fece878a4de2f6d3127; existing local rollback image sha256:d5dfb4cb0948d3b5023e6b9c02f226054690d1476f445c9c395fac0f30eeb0e8. 11/17 actual legacy-image/old-parser result remains applicable (legacy validator and sync unchanged); v2 rejection and legacy route rerun on this candidate. No live rollback claim.

## Related Versions / original records read
- 2026-11-17-datazone-pilot-integration: reuse verified knowledge sync, task binding, image and rollback; change only new pilot contract.
- 2026-11-14-three-tier-scope-binding: original cloud gate exact scope cannot be reused as new candidate approval.
- 2026-11-14-three-tier-current-reply: preserve independent replies, per-option failure, trusted context and human confirmation; replace excerpt requirement and raw viewer only for new pilot.
- 2026-10-16-reply-fact-fidelity: schema/source matching cannot prove semantic fidelity; preserve explicit real acceptance limit.

DEVIATION_VALUE=0; DEVIATION_STATUS=IN_SCOPE; GOAL_PROGRESS=local source/contract tests and actual image PASS; PROGRESS_DELTA=two-field pilot contract and private guards; 已完成=local adaptation; BLOCKER=external model/RSA/binding/real acceptance; NEXT_SINGLE_ACTION=verify revised model publication and original RSA/binding evidence before pilot approval; BLOCKED_OWNER_ACCEPTANCE_MISSING for real pilot.

## Actual packaged candidate and image replay
Source/application candidate: 70dd8a36feac91ab00ed3c9d29f3410c123be104.
Zone version: pr111-source-markers-local-20261118.
Image: marketclaw-datazone-program:review-5dedb3fd7734.
Local OCI image/index: sha256:455cba6fb950781dcd132206bbc8dbb7b914937f5a0c785f7c3d6930aa7c490e.
Linux/amd64 manifest: sha256:e9e506ce457620ea4f562f5e34cd46d96d6d02054d4087ff5fde748e67b3e0d1.
Tencent rootfs export: integrations/wecom-datazone/artifacts/marketclaw-datazone-source-markers-70dd8a3-local.tar.
Rootfs SHA256: 66c42f9978b140c51bc827376c29a27f8cab774181314b98d34d8256b444291b.
No registry upload or official release. App source/typechecks/components validated; no new application container image claimed.
Pinned SDK actual import and all 25 image unit tests PASS; actual default process /health PASS. Container network=none/read-only; synthetic dispatcher replay -> actual TS parser/publicAnalysis/component 7 checks and 3 independent source displays PASS. Additional replay rejected forged ID/hash/extra excerpt/cross-corp/raw copied output.
Five actual image files (core/program/knowledge_copy/schema/prompt) and corresponding exported tar bytes match manifest hashes. Source revision matches runtime candidate, registration v2 fields match actual output. Legacy validator route still works.
Local Docker startup initially failed when its wsl --version subprocess exited 1; direct version check returned 3.0.5.0/exit0 and a single Docker restart recovered. No WSL upgrade, reset, config change or disk cleanup. Build and replay then succeeded; no unresolved packaging failure.
Temporary named validation container removed; current and previous requested images/artifacts preserved. Docker/WSL started for this task are shut down after zero other running containers was confirmed. No other project asset operated on.
Retained previous 2c65de8 source/image and 6a3b310 legacy rollback artifact; v1 quote-bearing pilot is explicitly not a permissible live rollback after rejection. Historical legacy-image startup/old-parser evidence reused; candidate legacy route rerun and passed.
Final report-only commit follows this source commit; runtime bytes remain pinned above. Original PR111 branch and three stashes remain intact. No new PR, push, cloud gate bypass or deployment.

Remaining: revised Tencent review approval + publication + real returned shape/private-context behavior, original RSA registered version match, exact formal app/program/model binding, actual authorized phone conversation and human acceptance. Source/hash matching and these synthetic checks do not establish model support, real retrieval or comprehensive non-disclosure.
Evidence: docs/acceptance/2026-11-18-datazone-source-markers/{verification-summary.json,image-results.json,image-program-output.json,installed-identity.json}; artifact manifest beside the rootfs. All source texts in local fixtures are explicitly synthetic.
