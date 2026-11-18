# DATAZONE_PILOT_LOCAL_INTEGRATION_20261117

Date: 2026-11-17. Status: LOCAL_IMAGE_VALIDATED_NOT_RELEASED; PRODUCTION_DEPLOY_PERMISSION=NONE.
UNIQUE_GOAL: 原配精材单人试点的本地知识同步、三档逐项引用、旧协议兼容及实际镜像验证。
Base: PR111 / 744e5d98e15aa8b373a2a8a2de443c9146d45837. Original PR111 branch retained. New local branch codex/datazone-pilot-integration-20261117; no PR/push/release.

## Actual changes
- Reuse byte-identified historical 6a3b310 whole-snapshot knowledge_copy.py and knowledge dispatcher/storage/guards. Existing app DOCX/file_media_id/knowledge_revision flow unchanged. Corp/agent identity still comes from SDK envelope, not user input. No PR109 incremental schema import.
- Existing capability IDs retained. start/get input optional contract_version: omission/legacy-v1 uses exact old five-field recommended_reply validator; three-strategy-v1 selects PR111 three-option validator. Unknown version, changed job version or old result in trial fail PROTOCOL_MISMATCH; no result-shape fallback.
- Model operation fingerprint binds trial version; legacy fingerprint stays compatible. Job metadata carries version; old jobs missing it remain legacy. Trial application start/get explicitly supply version, and cache scope includes it. No migration.
- Old model capability must remain available for old clients. Version selection does not convert a new three-tier model into an old single response. Trial requires a separately verified compatible model ability/config; do not overwrite a shared legacy model binding.
- Registration draft keeps prepare/sync I/O, adds start/get contract_version and result contracts: legacy five fields; trial reply_options exactly three ordered levels with independent text/status/source_refs(source_id/content_hash/excerpt). No raw chats or automatic sending.
- Packaging includes knowledge module/tests and exact local candidate version. Existing official SDK and dependency pins unchanged.

CHANGE_SCOPE: Zone core/program/knowledge module, program schema/build manifest/Dockerfile, application datazone client/current-conversation service, one protocol error message in existing workspace, focused synthetic probes/tests and this record/index.
DATABASE_CHANGE=NONE; no production/config/keys/permissions/callback/DataZone grants changed; no unrelated refactor.
P0 local acceptance: synchronized synthetic document through real Zone dispatcher/storage into trial validator, actual app parser/citation resolution and component selection; legacy path and rollback equivalence; built image startup and same probe.
Owner/Tencent acceptance remains required: BLOCKED_OWNER_ACCEPTANCE_MISSING.

## Verification
Python suite 21/21 PASS (knowledge lifecycle, strict routing, event scope); original event fixture gained required knowledge_revision/readiness double, original assertions retained.
Affected Node checks 24/24 PASS (8 three-tier, 1 runtime revision, 15 manual reply). Runtime test additionally verifies explicit version on actual start/get requests.
Existing seven TypeScript contract checks 7/7 PASS; actual Python sync/start/get output consumed by actual app parser/publicAnalysis/SmartReplyPanel three-mode hook harness; each tier retains its own original source ID/hash/excerpt. This is not browser/phone acceptance.
Full project tsc --noEmit --incremental false exit 0. No dependencies or heavy local app/database added.
Image build/start/replay identities and final results are appended after execution to docs/acceptance and sole Master, not guessed here.
Test boundaries: synthetic provider upload/import/model/envelope and persistence doubles in app; real Zone filesystem/state/sync guards. Does not prove official ingestion, model retrieval/quality or mobile response.
Prior local failure: old event fixture omitted mandatory revision after integration; fixed fixture only. No weakening.

## Release order and rollback (preparation only)
1. Reconfirm original RSA registered version/match, approved AND published trial model capability and exact input/output, official ProgramID/application/enterprise/agent binding. No unknown value filled in.
2. Retain legacy program artifact+schema/model binding/app image/private configuration, and verify Tencent version restore mechanism before requesting rollout approval. Program/schema must support both versions before trial app sends version. New model must not replace legacy binding for old callers.
3. Following explicit approval: GitHub exact commit CI/Release Gate and current capacity check; publish reviewed Zone image/schema, verify actual loaded identity; activate approved trial model binding and scoped app config/image for one authorized member/contact. No activation in this task.
4. Stop new trial requests on mismatch, drain/expire trial jobs without replaying them as legacy. First restore old app/config/model ability so new calls are legacy, then restore old Zone artifact/schema if needed. Keep all knowledge/state/customer data; no DB rollback or global cleanup.
5. Old calls omit contract_version and return recommended_reply. Existing state knowledge format and legacy operation fingerprints are unchanged. Trial results/cache are separate. Local old program+old parser equivalence is tested; Tencent rollback UI, actual old deployed image identity, and real restored call remain pending.
6. Verify one consented chat: three independent replies on phone, each reference opens matching enterprise original, missing evidence explicitly blocked, sales manually confirms. No automatic sending.

## Related Versions / original records read
- 2026-11-14-three-tier-scope-binding: retain PR111 gates; new local scope is NOT covered by old exact-head green checks.
- 2026-11-14-three-tier-current-reply: retain independent replies/ref guards and known missing sync prerequisite; no fake single-to-three transformation.
- 2026-11-11-yuanpei-customer-foundation-v1: preserve trusted enterprise/employee/customer identity.
- Historical read-only 2026-10-12-datazone-authorized-activation: registration/review does not prove live model acceptance; legacy five-field contract retained.
- Historical read-only 2026-10-12-datazone-single-knowledge-entry and 2026-10-14-datazone-runtime-v1417: reuse full-document runtime copy/revision semantics; no incremental redesign or stale result fallback.
Relevant historical originals live in marketclaw-v140-candidate-freeze (not this checkout); provenance recorded in docs/acceptance/2026-11-17-datazone-pilot/reuse-provenance.json.

DEVIATION_VALUE=0; DEVIATION_STATUS=IN_SCOPE; GOAL_PROGRESS=local integration validated, image PASS; PROGRESS_DELTA=knowledge dispatcher and explicit legacy/trial routing integrated; 已完成=source/local checks; BLOCKER=Tencent model publication/RSA version match and live acceptance pending; NEXT_SINGLE_ACTION=verify pending external prerequisites before requesting pilot release approval.

## Final actual image verification
Runtime/source commit: 2c65de8f322f8d0a5132da5cdd1212691145294a. Subsequent evidence-only commit does not change runtime or imply a second image build.
Zone image: marketclaw-datazone-program:review-c560c3536de7
Local OCI image/index ID: sha256:aed5fc9d677b8048025e0bf94dc11e1a4ba7578a0948794917dd9180f532254e
Linux/amd64 manifest digest: sha256:36b4694c58397b870e9b4f455625402d31ee73290c6b34ac19b642139b4173ca
Export artifact: integrations/wecom-datazone/artifacts/marketclaw-datazone-pr111-pilot-2c65de8-local.tar
Export SHA256: 5dd24b95a4a412c3ffae8b6c63e804e9f5be36b96b7a310cb7489ddc7576ef39
No registry push/RepoDigest claim. The exported Tencent rootfs and OCI image IDs are distinct identifiers.
Image build PASS; pinned official SDK import PASS; Linux unit suite 21/21 PASS; actual default process /health PASS; network-none read-only image dispatcher sync/start/result replay PASS; actual TS parser/publicAnalysis/component 3 tiers and own references PASS; original 7 checks PASS. Installed four runtime/schema file hashes match build manifest and SOURCE_REVISION. No application Docker image was built or claimed: app candidate is the same source commit, full no-emit typecheck and focused service/component validation passed.
Rollback historical export SHA256: 8fff7fa42111912344385e6e1c3b7d445f3a7d5dfb674fece878a4de2f6d3127 (6a3b310-review).
Imported local rollback image: marketclaw-datazone-pilot-rollback:6a3b310-local / sha256:d5dfb4cb0948d3b5023e6b9c02f226054690d1476f445c9c395fac0f30eeb0e8.
Actual historical image default process health PASS; core/program/knowledge files match original artifact manifest; legacy model output -> old application parser PASS, text equals new program's legacy route. Old program rejects trial output (INVALID_MODEL_OUTPUT), so app/model/program rollback order is required. Imported rootfs image identity differs from original built image; export hash is authoritative restoration asset identity.
No live Tencent restore, old production container rollout, or production-state restoration is inferred from this local exercise.
Temporary named validation containers removed; retained one candidate and one necessary rollback image plus candidate rootfs and unique evidence. No other containers, images, volumes, databases or files removed. Engine initially stopped; shutting down task-started local Docker after confirming zero other containers.
PR111 original 744e5d9 and all three stashes retained. No cloud CI/Release Gate run on this new commit; old PR111 scope gate freezes integrations and MUST NOT be cited as approving this new scope. Future authorized GitHub phase needs exact reviewed scope binding with original gate strength, no bypass.

Evidence: docs/acceptance/2026-11-17-datazone-pilot/{image-results.json,installed-identity.json,rollback-results.json,rollback-image-output.json}; build manifest next to rootfs artifact. Runtime build log is locally retained but ignored by Git.
