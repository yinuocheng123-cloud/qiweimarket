# Yunmubao manual smart-reply incident — 2026-10-24

## Objective and scope

Restore ChengDaoAo's manual reply for “请问你们主要做什么产品？” through the original WeCom entry. Preserve customer/history access already accepted in the preceding AgentID maintenance. No forced customer creation, DataZone dependency, automatic message, followup write, tenant/role change or substituted company knowledge. Real phone generation, three lengths, editing and copying are required before closure.

Status: LOCAL_CANDIDATE_VERIFIED / NOT_DEPLOYED. Production remains v1.4.23, commit `686d8a460a718087cdd92ffa78bf152c1742cb81`, image `sha256:a641f9abdc2007434c8ccf4aa68c3c50009f6330882bb1d68b72c7a952297777`. PR #87 is not deployed. No production configuration, database, model subscription or application change has been made for this incident. The owner subsequently approved the exact same-family 260428 migration and necessary validation; approval does not waive capacity gates.

## Actual evidence

- At 2026-10-24 13:47:11 +08, the existing app was healthy and its version/image matched the above baseline. Recent app logs contained OAuth events but no useful analyze failure cause; the inspected Caddy window contained no structured request trace. The historical phone request HTTP status, error response, DOM `data-error-code` and client timing were **not captured**. Do not report inferred values as observed HTTP evidence.
- The exact enabled ChengDaoAo binding and enterprise were verified. Three `smart_reply` usage records for that member at 05:39:56.584Z, 05:40:21.262Z and 05:41:36.175Z reported `unavailable`, latencies 235/82/83 ms, original Ark model `doubao-seed-2-0-lite-260215`, zero knowledge used and no token counts. These establish backend provider attempts, not a browser response capture.
- One bounded upstream diagnostic at 05:49:34.467Z used the original production structured schema/system contract, original configured Ark model/credential and the owner's exact question, with no customer history or other-enterprise knowledge. Result: **HTTP 400, `InvalidEndpoint.ClosedEndpoint`, 171 ms, no generated output**. This is an upstream diagnostic, not the original phone packet replay. No raw provider message, credential or response content was retained.
- Authorized console lookup after owner login: account `zhengmu` / ID `2129711181`, Beijing; original preset endpoint `ep-m-20260818000239-64hk7`, model `doubao-seed-2-0-lite-260215`, status **已停止**, creation 2026-08-18 00:02. Model family remains subscribed, free balance 0 / 500,000 tokens. Purchase mode is existing token-based postpayment. Available account balance observed ¥102.73, pending payments 0; model usage-limit switch false. These observations do not support an assertion of unpaid billing or missing subscription.
- Official [model deprecation notice](https://docs.volcengine.com/docs/ark/model-deprecation-notice?lang=zh), read in the browser, explicitly sets this exact model's EOS to **2026-10-22 14:00 UTC+8**. This agrees with the stopped endpoint and upstream error. The current table recommends `doubao-seed-2-1-lite-260915`; its automatic replacement column identifies `doubao-seed-2-0-lite-260428`. Do not confuse those columns or treat the stale console label “即将下线” as proof that the old version is still available.
- Official [error-code reference](https://docs.volcengine.com/docs/ark/error-codes?lang=en) defines `InvalidEndpoint.ClosedEndpoint` as a closed or temporarily unavailable endpoint. The deprecation notice plus actual endpoint state establishes the present cause; free-quota exhaustion alone was not used to infer it.
- Exact enterprise's enabled default business pack exists. `KnowledgeSource` returned no rows. At 06:02:20.979Z, tenant-filtered groupings of `ArsenalItem` and `ReplyPhrase` also returned no rows. This business-pack content absence is separate from the upstream failure: after restoration the reply must acknowledge insufficient product information, not invent it or use another company's assets.

Evidence image: [Official EOS notice](../acceptance/2026-10-24-ark-model-eos.jpg). The image contains public documentation only.

## Existing chain review

`/api/sales/analyze` permits `customerId=null`; it invokes the existing Ark provider under the authenticated enterprise/member usage context. The provider maps upstream non-success 400 to unavailable; the route maps provider failure to `AI_UNAVAILABLE`. This explains the generic UI but is code-path evidence, not a captured phone HTTP 503 or red-box attribute. There is no evidence that the observed 82–235 ms provider failures arose from the 35-second browser timeout, result schema rejection or frontend session binding check.

The UI validates analysis-session/question bindings and uses the same result for short/standard/detailed replies. Those guards, manual editing, copying and customer-switch isolation must remain intact. Generation must not save a formal followup or send a customer message.

## Scoped candidate — owner approved

The old version cannot be restarted after provider EOS. The least version change for review is **same Ark, same Doubao-Seed-2.0-lite family, `260215` → `260428`**, as identified in the official automatic-replacement column. After reviewing the exact target, shared-application impact and unchanged price, the owner explicitly replied: “批准同系列 260428 最小迁移及必要验证”. Migration is authorized but has not been applied to production.

- Production setting: `MARKETCLAW_LLM_MODEL`; keep provider, Beijing base URL, key, schema, timeout and authorization unchanged. This environment setting is application-wide: all MarketClaw enterprises using this provider are affected, not only Yunmubao. No unrelated Ark subscription is touched.
- Console price for the proposed version equals the old listed price: ≤32k input, ¥0.6 per million uncached input tokens and ¥3.6 per million output tokens; upper listed tiers ¥1.8/¥10.8. No fixed purchase or recharge is proposed; actual use consumes the existing balance. Example only: 5,000 uncached input + 900 output tokens at the lowest tier costs ¥0.00624 per request. This is not measured usage or a promised monthly bill.
- First verify the actual existing schema and fact guards against this same enterprise's original question with null and linked isolated-test customer contexts. Verify three lengths, edit/copy and isolation, without a fake reply or cross-enterprise knowledge.
- Fix/pin a repository-traceable candidate and use the existing controlled configuration/release process after approval. Changing a live process environment generally requires an application restart/recreation; exact deployment path and gates must be checked before any production write. No hot source edit, unversioned replacement image or capacity waiver.
- Capacity remains a separate known release constraint. Do not promise that a model-version approval removes capacity/security gates. Huawei expansion and further deletion stay paused.
- Retain exact prior configuration for reversal, but restoring the retired model would restore the broken AI state; it is configuration reversibility, **not a working AI rollback**. Customer/history remains usable. Do not label rollback-ready without a validated recovery path.

## Verification status

| Item | Result |
| --- | --- |
| Original customer/history access, workbench and toolbar | PASS — owner's prior actual acceptance retained |
| Exact employee provider usage and bounded upstream failure | PASS — failure reproduced and classified |
| Original Ark account/endpoint/EOS identification | PASS — console + official notice |
| Original phone HTTP and `data-error-code` capture | NOT CAPTURED |
| Model restoration/migration | Owner approved; local candidate passes; production NOT EXECUTED |
| Real phone original-question generation | NOT PASSED |
| Null and linked local-fixture generation, 3 lengths | PASS — two real 260428 calls after prompt repair; no production writes |
| Edit/copy/customer-switch UI contracts | PASS — existing offline component tests; real phone NOT VERIFIED |
| Typecheck/build/CI | Full local typecheck and build PASS; GitHub candidate checks tracked below |
| Production DB/config write, app deployment, new fee/subscription | NONE |
| Tencent review / DataZone | NOT VERIFIED |

## Approved candidate implementation and actual checks

On 2026-10-24 the owner approved the exact 260428 migration and its usage-based fees. A production read-only check at **14:18:05 +08** confirmed `ecs-197424`, unchanged healthy image and `npm run start`. Its actual `scripts/start.js:22` rejects any model other than 260215. Therefore changing only the environment would fail startup; hot-changing the environment or overriding the startup command is not a valid repair.

CHANGE_SCOPE:
- `scripts/start.js`, `scripts/preflight.js`, `lib/ai/reasoning-v3-runtime.ts`: pin the approved 260428 version instead of retired 260215; retain exact-provider, authentication and validated-runtime guards.
- `.env.example`, `deployment/shared-host/.env.example`, `.github/workflows/v1-release-gate.yml`: align sample configuration and existing gate runtime with the same approved version; no real secret/env file changed. Add the production-startup rejection test to the existing gate.
- `lib/ai/fast-sales-runtime.ts`, `scripts/reply-knowledge-absence.test.js`: when asked about company offerings with no facts/materials, omit speculative rule drafts and explicitly require uncertainty rather than invented products or ongoing/completed actions. Known company evidence remains unchanged.
- `lib/ai/pricing.ts`, `scripts/ai-operations-acceptance.js`: add verified 260428 prices without deleting or editing the historical 260215 snapshot. Console tiers read individually: ≤32k 0.6/3.6, 32k–128k 0.9/5.4, 128k–256k 1.8/10.8 CNY per million input/output tokens. Existing estimate semantics remain; provider billing is authoritative.
- `scripts/fast-sales-live-acceptance.js`, `scripts/reasoning-v3-contract-acceptance.js`, `scripts/ark-model-version.test.js`: align live/version contracts and verify old/unapproved models and test/disabled authentication cannot start production.
- `scripts/yunmubao-model-migration-acceptance.cjs`: bounded, explicit-opt-in real-call validation with readonly target/empty-knowledge checks, in-memory original credential, local readonly customer fixture and no production database writes. This is not phone/login acceptance.
- This record, index, public EOS screenshot and sanitized model receipt. No incidental refactoring. No permissions/API schema/tenant/customer-data change. DATABASE_CHANGE=NONE.

Real model evidence is in [migration receipt](../acceptance/2026-10-24-yunmubao-model-migration.json). The first two calls returned structurally valid output in 8025/7127 ms but human review found unsupported “正在核对” wording; their original receipts remain in `previousRuns`. Structural PASS there is not content acceptance. After the minimal prompt correction, the exact question returned three levels in **5570/5015 ms**, explicitly stating insufficient product information for null and linked-local-fixture contexts. Actual tokens: 2238+196 and 2238+201. No fixed answer was substituted. All four new-version calls cost approximately **¥0.0089472** at the verified text tier; this is a calculated estimate, not an observed invoice. The earlier retired-model probe generated no tokens. The constraint only applies without confirmed customer history, so it does not override evidence that a recorded action actually happened. This additional condition does not alter either verified empty-history request.

Local checks executed with the installed Node/TypeScript, without downloading tools:
- `node node_modules/typescript/bin/tsc --noEmit`: PASS.
- `npm run build`: PASS (Next 16.4.2 inherited from PR #87; no new dependency upgrade in this candidate).
- `node --test scripts/reply-knowledge-absence.test.js scripts/reply-fact-fidelity.test.js scripts/manual-wecom-reply.test.js scripts/unassigned-sales-isolation.test.js scripts/reply-customer-context.test.js scripts/reply-action-facts.test.js`: **36/36 PASS**. Component edit/copy tests use transport doubles and are not real WeCom acceptance.
- `node --test scripts/ark-model-version.test.js`: **2/2 PASS**.
- `node scripts/ai-operations-acceptance.js`, `node scripts/reasoning-v3-contract-acceptance.js`, `node scripts/production-llm-provider-contract-acceptance.js`, `node scripts/fast-sales-mode-acceptance.js`: PASS. Offline contracts are not reported as model calls.
- `npm audit --omit=dev --audit-level=high`: **0 vulnerabilities**.

Capacity observation: `df -Pk /` total 123727160 KiB, used 105318916 KiB, available **13254136 KiB = 12.640 GiB**, usage **89%**. It fails both unchanged requirements (≥35 GiB available AND ≤70% usage). Available-space gap alone is **22.360 GiB**, not a disk purchase specification. No image transfer, app restart/recreation, backup-for-deploy, migration or deployment was attempted. Do not use this incident as an implicit capacity waiver; Huawei and additional cleanup remain paused. Production v1.4.23 continues to use the retired model, so the original phone smart-reply incident is **not resolved online**.

## GitHub candidate and exact scope registration

[Draft PR #89](https://github.com/yinuocheng123-cloud/qiweimarket/pull/89) is stacked on #88, with frozen application commit `d3cbf313fdd8d3dc99ec6e08e62851300c72e90c`. No official merge/tag/release exists for this candidate. Its inherited PR #87 changes remain distinct and undeployed.

Initial [CI 40070905630](https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/40070905630) passed build, typecheck, lint, security, Prisma, database isolation, Fast Sales and Deep contracts, but **failed shared-host exact scope**: workflows still selected the immutable v1.4.24 profile for the previous #87 candidate. This was a real failure, not ignored. The existing mechanism now adds a separate **v1.4.25 candidate profile**, based on #88's fixed `4b565e4`, with exactly 22 named files and frozen application `d3cbf31`. v1.4.24 and older profiles remain unchanged. New profile tests reject missing/extra paths, unrelated auth/database/WeCom changes and any subsequent runtime drift; **23/23 scope tests PASS**. Both existing workflows select that new candidate profile. This version identifier is for candidate checks; it is not an issued release or permission to bypass staging/capacity gates.

The scope registration adds only `scripts/wecom-p0-release-scope.js`, its test and the existing CI workflow selector to the CHANGE_SCOPE above. No check was removed or relaxed. Network EOF/TLS errors prevented the initial Release Gate dispatch; no Release Gate success was inferred. The existing workflows are rerun against the corrected committed scope.

## Related Versions and retrieved context

- `2026-10-24-yunmubao-agentid-maintenance.md`: actual one-field maintenance and owner-confirmed customer/history access; prevents relitigating the resolved access incident or changing identity/permissions.
- `2026-10-23-wecom-entry-recovery-v1424.md`: unreleased PR #87 scope and capacity/security constraints; do not represent it as deployed.
- `2026-10-22-customer-handover-v1423-release.md`: actual production baseline and retained customer/author/handover behavior.
- `2026-10-16-reply-fact-fidelity.md`: no fabricated facts or fixed success fallback; human review remains required.
- `2026-10-16-knowledge-relevance-ranking.md`: enterprise-scoped knowledge and source selection; no use of Yuanpei material for Yunmubao.
- Read project AGENTS, rebuild charter and LOG_OPERATIONS_SOP; retain redaction, provider-unavailable stopping rule, current gates and maintenance boundaries.

UNIQUE_GOAL=restore the actual manual smart-reply flow. DEVIATION_VALUE=0; DEVIATION_STATUS=NONE. GOAL_PROGRESS=local model/contract candidate verified, production not restored. PROGRESS_DELTA=approved same-family migration, real generation and bounded prompt repair verified. 已完成=diagnosis, scoped candidate and local validation. BLOCKER=production capacity gate fails; live phone generation/edit/copy acceptance pending. NEXT_SINGLE_ACTION=complete candidate GitHub checks, then retain it until the capacity constraint is resolved within separately authorized scope.

Final input scoping additionally excludes product complaints from the offering prompt. The original verified question and empty-history model requests are unchanged, so no additional paid replay was needed. The 7-test knowledge-absence suite passed including this complaint case. Final application freeze is d3cbf313fdd8d3dc99ec6e08e62851300c72e90c; subsequent scope/document commits do not change runtime.

The corrected-scope CI 40073247204 and Release Gate 40073256648 then reached the security contract and failed because its version selector did not yet recognize v1.4.25, incorrectly expecting Next 16.3.8. The caller audit found that exact remaining selector. scripts/security-patch-contract.test.js now recognizes the fixed candidate baseline and requires the entire manifest and lockfile to equal the already reviewed baseline, plus the original Next 16.4.2 lock hash. All 21 negative mutations and the native PNG/AVIF roundtrip pass locally; no dependency file changed. The exact scope is now 22 files including that necessary gate caller. Runtime remains d3cbf31. This is not a skipped audit or permitted dependency drift.

- Third gate run (`40074599665`, Release Gate `40074612309`, commit `7841e2f`) passed scope and security checks but stopped at the package provenance fail-closed test: the model change in the deployment environment example required its sealed hash to be regenerated. Used the existing `runtime-dependency-lock.js bootstrap` generator; verified the only lock change is the SHA-256 for `.env.example`. Dependency count remains 444, unknown dependencies 0. No gate was disabled. The exact candidate scope is 23 files. Production remains unchanged; this lock synchronization does not alter application runtime.

## Final candidate checkpoint

- Verified candidate: `49a3c73a4137edffb63dd6dd93e8c3e13b9ad75e`; frozen application code remains `d3cbf313fdd8d3dc99ec6e08e62851300c72e90c`. Final exact scope: **23 files**.
- [CI 40076896283](https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/40076896283): **SUCCESS**, all 9 jobs, including build, typecheck, security, database tenant isolation and shared-host release chain.
- [Release Gate 40077244409](https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/40077244409): **SUCCESS**, including isolated migrations, identity/tenant tests, production dependency audit, build, disposable CI image and Compose integration. These are isolated GitHub checks, not production migration, published image or real WeCom acceptance. Its dispatch response timed out locally; the result was confirmed afterward through the GitHub connector, not inferred.
- This final checkpoint is a documentation-only follow-up to the tested SHA. It changes no runtime, dependency, deployment template or gate. The two successful runs certify the exact SHA above; no checks are claimed for an untested later documentation commit.
- Production deployment: **NOT EXECUTED**. Production remains v1.4.23 / `686d8a460a718087cdd92ffa78bf152c1742cb81`, still configured for retired 260215. No new release tag, production image transfer, live source edit, production environment mutation or app restart. PR #89 remains Draft and stacked on the existing maintenance branch; no official branch merge.
- Active blocker: real server capacity fails both unchanged thresholds (last observed 12.640 GiB available / 89% used; required >=35 GiB / <=70%). Huawei expansion and further cleanup remain paused by the owner. Do not bypass this with a live startup override or environment-only change.
- Owner acceptance: **BLOCKED_OWNER_ACCEPTANCE_MISSING** for the new smart-reply flow. Same-phone generation, length switching, editing, copying and real customer switching remain **NOT VERIFIED**, and cannot be completed against an unchanged broken production model. Previously accepted customer/history access remains PASS.
- UNIQUE_GOAL: restore the original Yunmubao manual smart reply. DEVIATION_VALUE=0; DEVIATION_STATUS=NONE. GOAL_PROGRESS: approved replacement proven through real bounded model calls and all candidate technical gates, not restored online. PROGRESS_DELTA: CI and Release Gate blockers resolved. 已完成: diagnosis, same-family candidate, source-grounding correction and GitHub evidence. BLOCKER: production capacity; subsequent real phone acceptance pending. NEXT_SINGLE_ACTION: after the paused capacity work is authorized and both real thresholds pass, resume the existing versioned release and original-phone acceptance; no new feature work.

## 2026-10-24 release configuration preparation follow-up

UNIQUE_GOAL: complete the existing 260428 candidate's image/runtime configuration pairing; no product expansion or production mutation. Reused the three recent original records and the release standard. This supersedes the earlier wording that owner phone acceptance is the present deployment blocker: **PRIMARY_BLOCKER=PRODUCTION_CAPACITY_NOT_COMPLIANT**. Phone generation, length switching, editing, copying and customer switching are **POST_DEPLOYMENT_ACCEPTANCE_PENDING**; no repeated phone action or model migration approval is requested now.

Read-only current configuration evidence (hostname `ecs-197424`, no credentials/config contents emitted):

| Slot | Compose root | Controlled interpolation source | Actual resolved app runtime source | Resolved model |
| --- | --- | --- | --- | --- |
| Formal | `/opt/marketclaw/release-artifacts/v145-7dd942a/deployment` | `/opt/marketclaw/release-runner/current-active.env` | `/opt/marketclaw/release-artifacts/v146-58db28a/deployment/.runtime.env` | `doubao-seed-2-0-lite-260215` |
| Candidate | `/opt/marketclaw/release-artifacts/v146-58db28a/deployment` | `/opt/marketclaw/release-runner/current-candidate.env` | same original `.runtime.env` | `doubao-seed-2-0-lite-260215` |

Both resolved to the existing v1.4.23 image ID; neither Compose file had an explicit model environment override. The existing runner only changed image/release interpolation fields and therefore **did not cover the model migration**. Changing `.env.example` alone would leave both containers with the retired model. No server file was changed during this inspection.

CHANGE_SCOPE for this follow-up:
- `scripts/start.js` and startup tests: the verified image can report its fixed model contract or run its original production guards without spawning Next. Normal startup retains those same checks; no auth/provider bypass.
- `scripts/prepare-release-model.cjs`, `scripts/release-production.ps1`, `deployment/shared-host/scripts/release-formal-slot.sh`: extend the existing transport/runner, not a second deployment system. Resolve the actual runtime file, create exclusive private per-release copies, change only the model in each runtime copy and image/release/runtime-file binding in each interpolation copy. Require one unambiguous source/key, verify fully resolved image/model for both slots, and execute both actual image startup guards before production migration or app startup. Recheck running model after activation. Keep capacity gates unchanged.
- Preserve independent `backup/rollback.env` and `backup/rollback.runtime.env`, verify against the previous running image/model, include their hashes with existing backup checks, and use them for rollback instead of overwritten current pointers. Original runtime files stay intact. Old application health can recover, but **260215 is retired: AI_ROLLBACK=UNAVAILABLE**, not a usable AI recovery plan.
- `scripts/release-production.test.js` and the existing Release Gate Compose integration: exercise ambiguous keys, wrong image/model, untouched sources, rerun refusal and old-model rejection, plus both synthetic per-slot runtime configurations using the real image. No production credentials or model calls are used in CI.
- Existing release standard, exact candidate scope and generated dependency lock updated. Lock generator changed only the formal runner's hash; count remains 444 with zero unknown dependencies. New exact PR scope: 28 files. No dependency manifest/lockfile, business reply logic, permission, tenant or database change in this follow-up. DATABASE_CHANGE=NONE.

Local checks: 15/15 startup/release tests, 23/23 scope tests, shell syntax and secret scan PASS. Windows fixture path normalization and capacity-test migration command targeting were corrected after their first test failures; those failures were not ignored. New GitHub checks are required because startup/release assets changed; prior CI success is not claimed for this follow-up. Full production capacity snapshot remains the earlier 12.640 GiB / 89%; this round did not rescan capacity, purchase, expand, clean, send packages or modify production. The approved 260428 model and previously verified reply outputs remain unchanged.

### Verified configuration checkpoint (2026-10-24)

- Final checked candidate: `55b9f807917f84e3177ac8595b2bd32d605f3e62`; frozen startup/release implementation: `5882331` (full SHA in the v1.4.25 scope profile). The PR candidate **changed** from `49a3c73` to include this necessary preparation. Approved model, `lib/`, `app/`, `components/`, dependency manifests and Prisma remain unchanged from the previously accepted local smart-reply candidate. Exact scope stays 28 files.
- [CI 40087164772](https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/40087164772): **all 9 jobs PASS**, including complete typecheck, build, security, tenant isolation and shared-host release chain.
- [Release Gate 40087167905](https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/40087167905): **PASS**. Actual image/Compose integration emitted `runtimeConfiguration=PASS` with `doubao-seed-2-0-lite-260428` for both candidate and formal configuration copies. It verified the original synthetic interpolation/runtime files' SHA-256 values were unchanged, then confirmed the same new image rejects the retired 260215 environment. It subsequently started the prepared candidate and passed existing health, authentication and authenticated build-identity checks. These are CI synthetic identities and configuration, not phone acceptance or live deployment.
- Failed intermediate gates are retained: `40084253396`, `40084953660`, `40085862429`. They stopped before app startup because the CI Compose expanded/discarded `env_file` in its normal JSON representation despite `--no-env-resolution`; the final diagnostic recorded an absent field. The production/local Compose observations retained it, so relying on that representation was not portable. After two failures the approach was reassessed using an actual local no-daemon Compose parse and the upstream [config implementation](https://raw.githubusercontent.com/docker/compose/v2.35.0/cmd/compose/config.go), not weakened checks. The first attempt's synthetic directory cleanup permission was also fixed; subsequent CI cleanup succeeded.
- Final source check uses `config --no-interpolate --no-env-resolution --no-path-resolution` to inspect the single known template reference, then requires one literal absolute `MARKETCLAW_ENV_FILE` in the controlled source and rejects conflicting shell overrides. Both actual server slot templates were read-only verified as `${MARKETCLAW_ENV_FILE:-.env}`. It still resolves and verifies the complete effective image/model afterward and runs the actual image's production startup predicates. No missing-source fallback, arbitrary source acceptance, threshold change or startup bypass was added. See the updated release standard for the exact commands and snapshot paths.
- Local source-copy/rollback tests also verify string/object template forms, unchanged original runtime, independent old-model rollback copy, duplicate/missing keys, conflicting shell override and existing-output refusal. Local temporary Compose parsing used only synthetic files and **did not start Docker Desktop, WSL, a Docker daemon, database or application**; those temporary files were removed.
- DATABASE_CHANGE=NONE. SERVER_CHANGED=false; WECOM_BACKEND_CHANGED=false. Production remains v1.4.23 / `686d8a460a718087cdd92ffa78bf152c1742cb81`; the 260428 change is **NOT ONLINE**. No model call, fee purchase, capacity work, release tag, production image transmission, backup operation or deployment occurred in this follow-up. The preceding capacity observation remains the current blocker; no new capacity compliance is claimed.
- Rollback readiness here is **prepared and tested configuration logic**, not a new production backup/restore claim. The future release must still complete the existing real backup/recovery steps. Preserve the old image/configuration; application rollback does not restore AI because 260215 is retired.
- This checkpoint is a documentation-only follow-up to the checked SHA. Do not attribute these runs to a later documentation-only SHA. PR #89 remains Draft. Capacity work stays paused. Previously accepted real phone customer/history access is preserved; generation, three-length switching, edit/copy, customer switching and real enterprise knowledge isolation remain post-deployment acceptance items using the original phone entry and legal test identity.

UNIQUE_GOAL=complete image/model release configuration preparation. DEVIATION_VALUE=0; DEVIATION_STATUS=NONE. GOAL_PROGRESS=configuration preparation and affected checks complete, not deployed. PROGRESS_DELTA=actual two-slot runtime sources verified, missing model synchronization and independent rollback snapshots added, CI/Release Gate pass. 已完成=controlled-source mapping, image startup pairing, rollback limitations and GitHub evidence. BLOCKER=PRODUCTION_CAPACITY_NOT_COMPLIANT. NEXT_SINGLE_ACTION=when paused capacity work resumes and both real thresholds pass, continue the already authorized release path and then original-phone acceptance; no repeated model-migration permission is needed.

## 2026-10-24 20:32 +08 — minimum recovery assessment, no execution

Owner corrected the objective to actual original-entry smart-reply recovery. Stop additional development, rebuilding for assessment, cleanup and expansion. This section supersedes the previous next action of simply waiting for expansion. Application/config candidate remains unchanged. Read the three recent original incident/AgentID/entry records, the v1.4.23 release evidence, charter and existing formal release chain. No new tests, model calls, artifacts, backups or server writes were performed.

### Fresh bounded observations

Strict-host-verified SSH reached ecs-197424. Only df, named backup inputs, image/container metadata, database size and health were read; no customer contents or credentials were emitted, and no root scan was performed.

| Observation | Actual result |
| --- | --- |
| 20:29:17 df / | total 123727160 KiB; used 105540144; available 13032908; 90% |
| 20:31:52 df /, calculation baseline | used 105542784 KiB = 100.653442 GiB; available 13030268 KiB = **12.426632 GiB**; 90% |
| Active image | v1.4.23 / 686d8a460a718087cdd92ffa78bf152c1742cb81 / sha256:a641f9abdc2007434c8ccf4aa68c3c50009f6330882bb1d68b72c7a952297777; healthy |
| Current image / retained tar | image logical size 335720556 bytes; tar 335738368 bytes at /opt/marketclaw/release-artifacts/1.4.23-686d8a46/marketclaw-v1.4.23-686d8a460a718087cdd92ffa78bf152c1742cb81.tar; historical comparison only, NOT new-candidate size |
| Current backup inputs | pg_database_size 12743139 bytes; storage volume allocated 4 KiB; active/candidate deployment directories 36/32 KiB; release-runner 16 KiB |
| Previous v1.4.23 backup | database.dump 269432 bytes, deployment.tar.gz 4403, storage.tar.gz 87; historical only, not a new backup or restore PASS |
| Existing restore mechanism | PostgreSQL data in 768 MiB tmpfs, existing PostgreSQL image; may consume swap, therefore included in peak budget |
| Memory | MemAvailable 1439132 KiB (~1.372 GiB); swap used 157116 KiB; do not assume candidate/restore memory is free or unrelated services unaffected |
| Health | app container internal HTTP 200; current host TLS route HTTP 200 using local resolve; all 11 running containers report healthy, including digital-store; no restart |
| Probe limitations | server outbound public-DNS health probe timed out; an initial historical 3210 port probe was refused. Current docker port mapping is 127.0.0.1:3254. Host TLS and app checks above succeeded; no public-network/phone acceptance inferred |

GitHub Release Gate run 40087167905 reports **zero retained artifacts**. Its disposable CI image is not an available official release image. No v1.4.25 published image/digest or measured new archive/expanded size exists in the evidence. Old image size must not substitute for that missing measurement. A single official immutable image is necessary because old production startup rejects 260428; env-only replacement would fail. Existing CI/real model tests are reused, not rerun just for this assessment.

### Proposed one-time bounded operation — NOT APPROVED / NOT EXECUTED

Target is v1.4.25, PR #89 candidate checkpoint 90f05d763617a6e7f05beb1e4e9c393aea905716 (documentation-only successor of checked 55b9f807917f84e3177ac8595b2bd32d605f3e62; frozen runtime/release implementation 5882331c86dbefa0dbe8dc1b535d53b607d97fe4), including the already reviewed prerequisite PR #87 security/customer-entry fixes. No new product changes. Preserve normal PR/required-check sequence; freeze and record the actual final release SHA after any approved exception-only entry adjustment. Do not imply these PRs are already merged or a new tag exists.

Propose owner approval for **one official image build and a conditional capacity exception for this recovery only**. First measure the resulting archive and expanded layer allocation outside production, verify immutable identity, and refuse transfer if the following envelope cannot be substantiated. Sizes below are proposed caps/reserves, **not measurements or a proved Docker-load maximum**:

| Incremental root allocation component | Proposed budget GiB |
| --- | ---: |
| One retained transport tar (no server ZIP duplicate) | 0.500 |
| Imported content-store copy, with no shared-layer credit | 0.500 |
| Expanded new image/layers including allocation overhead | 1.000 |
| Load/unpack temporary reserve | 1.500 |
| Fresh DB/storage/config backup and records | 0.125 |
| Candidate/active writable data, logs and DB/WAL activity | 0.375 |
| Restore tmpfs worst-case additional swap allocation | 0.750 |
| Other concurrent host growth reserve | 1.000 |
| Additional margin | 0.250 |
| **Total proposed peak envelope** | **6.000** |

With the fresh baseline, this conditional envelope leaves **6.426632 GiB** at peak (df approximately **95%**); after existing import/restore temporary resources exit, a 3.5 GiB retained/growth budget leaves **8.926632 GiB** (approximately **93%**). No existing asset deletion is assumed. These are conditional arithmetic, not actual future disk results. Recheck baseline before execution; require at least 12 GiB before transfer, at least 6 GiB throughout the controlled stages and no more than 6 GiB total observed drawdown. Concurrent workload and Docker temporary allocation cannot be given an absolute bound from current evidence. If artifact/layer sizes or import working-space bounds cannot be established, memory headroom is inadequate, or any cap fails, STOP before the next mutation; do not enlarge the allowance automatically.

This still violates the standard >=35 GiB / <=70% rule and retains a high-use shared-host risk. It is **not** a statement that ordinary deployment is permitted. Current entry has no one-off exception option. The proposal requires explicit owner approval of this narrow exception and its bounded implementation in the SAME entry, retaining all other checks; no threshold edit, alternative historical script or bypass has been made. Any necessary exception-only change needs scope review and affected checks before use, not a new deployment system. No unrelated-service stop/restart/cleanup is authorized.

Execution order if approved and all measured conditions pass: normal GitHub scope/check completion -> build/export one immutable image (reuse it) -> verify actual sizes and current capacity -> transfer one tar using established verified transport -> fresh backup and isolated restore/migration rehearsal -> pair new image with release-specific 260428 runtime copies and startup guards -> candidate checks -> update only MarketClaw -> original-phone acceptance. Existing Actions attachment quota fallback may reuse the established OCI transfer with equal digest/archive evidence, not produce another image. This candidate adds no database migration; existing migration status still must be checked. No seeding, customer writes or other-business changes for deployment.

On pre-activation failure leave current CRM serving; on activation/smoke failure restore the retained v1.4.23 image and independent old runtime snapshot. Preserve customer data, all historical assets and backups; database restoration is not automatic and is unnecessary absent a verified data/schema problem. Old 260215 has retired, so application rollback protects customer/history management but **does not restore AI**. Other services remain untouched; resource headroom and their existing health must be checked, not promised from a container list alone.

Only original phone generation of the same question, short/standard/detailed switching, editing, copying, null/linked customer handling and enterprise isolation can close this incident. Those remain NOT VERIFIED online; prior owner-confirmed customer/history access stays PASS. Production remains v1.4.23, no 260428 change is online.

UNIQUE_GOAL=original WeCom smart-reply recovery; DEVIATION_VALUE=0 this assessment; DEVIATION_STATUS=NONE. GOAL_PROGRESS=minimum recovery envelope prepared, exact new image size still unknown. PROGRESS_DELTA=fresh capacity/backup inputs/health and conditional one-operation proposal. 已完成=read-only assessment and existing-evidence reuse. BLOCKER=standard capacity fails; official artifact size absent; one-time exception unapproved. NEXT_SINGLE_ACTION=owner decides the scoped single-build/conditional-capacity-exception proposal. SERVER_CHANGED=false; GITHUB_CHANGED=false; NEW_BUILD=false; GATE_CHANGED=false.


## v1.4.25 single deliverable completed — build/measurement 2026-10-24 21:52–22:27 +08

Owner explicitly approved one deliverable for exact candidate 90f05d763617a6e7f05beb1e4e9c393aea905716, outside production only. This supersedes the prior unknown-artifact-size blocker. **No capacity exception, production transfer/load/restart/deployment or exception-entry change is authorized/executed in this round.** No application, dependency, Dockerfile, workflow or release-gate code changed; no business tests were repeated.

Created the previously absent v1.4.25 tag at that exact SHA solely to invoke the existing tag-driven image workflow. No PR/main merge or production release was performed. The tag and image must not be moved/rebuilt. [Build run 40100018318](https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/40100018318), job 120890065084, built/pushed the image **once**, then generated the offline export and metadata. Overall workflow **FAILURE** is retained accurately: metadata upload failed with `Artifact storage quota has been hit`, and offline attachment upload was skipped. The build itself and registry push succeeded. Do not rerun this workflow to recover the attachment.

Used the previously established original-OCI transfer from GHCR. Node fetch connection timeouts and native transport TLS/connection failures were recorded, then the existing bounded byte-range route completed the same blobs with finite retries. No substitute image, server build, TLS-verification bypass or new release mechanism. The runner's unavailable ephemeral docker-save archive had SHA256 8055d56ff09caf0a0b7fe97ce58e30f99af14434157d0318628d651a439f4d46; it is NOT claimed to be the retained archive. The retained OCI transport has its own checksum below and preserves the original registry platform/config/layer digests.

### Immutable identity and actual measurement

- Source/tag: **v1.4.25 / 90f05d763617a6e7f05beb1e4e9c393aea905716**. Reuses previously checked code (55b9f80; 90f05d7 changes only the incident record). Inherited prerequisite fixes remain as reviewed; no new optimization.
- Registry image: `ghcr.io/yinuocheng123-cloud/marketclaw@sha256:f5209a1d06f54c7fa7addc767b7309031c72441565a6feef3083513ce915df51`.
- Linux/amd64 manifest: `sha256:329cf6b921ee4002c282fe784b271cd446f58fa827ee1b422afd6c2e7eb7b804`.
- Config: `sha256:8dfdb2ff12abf9a7a62f346563117529aff5cea25f521a1df8fa28fb118ea472`.
- Sole retained delivery tar: `release-artifacts/v1425-90f05d76/marketclaw-v1.4.25-90f05d763617a6e7f05beb1e4e9c393aea905716.tar` under workspace parent. **333850112 bytes = 318.384277 MiB = 0.310922146 GiB**.
- Tar SHA256: **64fb1ef6cf74bea940b1cc0721f1239aa75522389e70ba5b88b96ea0e79771dc**. Also in SHA256SUMS and release-build.json; verified again after temporary cleanup.
- All **14 layers** compressed digests and decompressed diffIDs PASS. Manifest/config digests, linux/amd64, revision/version labels, actual image `.next/BUILD_ID=90f05d763617` and actual startup script model 260428 PASS. No local Docker, app or database was started.
- Compressed layer payload **333818715 bytes**; decompressed layer-tar streams **955964928 bytes = 0.890311718 GiB**; regular file content **940148909 bytes**. These are measurements, not old-image extrapolation.
- Sum of every layer's regular files rounded individually to 4 KiB = **990281728 bytes**. Add conservative 4 KiB per entry (21219 entries = **86913024 bytes**) for directory/inode/metadata planning: unshared snapshot budget **1077194752 bytes = 1.003215790 GiB**. No shared layer, hardlink, whiteout or overwritten-file savings credited. Metadata allowance is a reserve, not a measured production ext4 allocation. It slightly exceeds the earlier 1 GiB estimate; no code was changed to fit it.

Full source measurements and budget: [receipt](../acceptance/2026-10-24-v1425-delivery-measurement.json). Small metadata/checksum/inspection receipts are retained beside the single tar. Removed only this task's verified/reconstructible `oci` directory (333833628 logical bytes) and `transfer-ranges` directory (268766891 logical bytes); some cached blobs were hardlinks, so these logical totals are NOT asserted as physical free-space gain. Historical archives/caches and all production assets were untouched.

### Complete budget bound to this archive (GiB)

| Component | GiB | Basis / after update |
| --- | ---: | --- |
| One transfer/retained tar | 0.310922 | Actual archive; retained, no server ZIP copy |
| New content store | 0.312000 | Actual compressed blobs plus config/manifest allowance; retained, zero shared-layer credit |
| New unpacked snapshots | 1.003216 | Measured per-file allocation calculation plus per-entry reserve; retained, zero sharing credit |
| Load/unpack transient reserve | 1.500000 | Reserve, NOT measured Docker peak; exceeds archive + all raw layer streams (1.201234 GiB) |
| Fresh database/storage/config backup | 0.125000 | Reserve based on previous read-only input sizes (DB 12743139 bytes, storage 4 KiB, configs 84 KiB); retain backup; no new backup made here |
| App writable layers/logs/DB-WAL | 0.375000 | Runtime reserve, retained if consumed |
| Restore verification tmpfs/swap allowance | 0.750000 | Existing 768 MiB tmpfs bound; temporary; conservatively reserve despite existing swap allocation |
| Other shared-host growth | 1.000000 | Budget only; no claim of measured/predicted growth |
| Further margin | 0.250000 | Budget only |
| **Peak increment budget** | **5.626138** | **0.373862 GiB below the proposed 6 GiB envelope** |

After the importer exits and the existing isolated restore container is removed, **2.25 GiB of temporary budget exits** (1.5 import + 0.75 restore). This is not a promise that df will increase by 2.25 GiB: actual temporary bytes may be lower, swap is already allocated, and container-engine cleanup must be observed. Post-temporary retained-plus-growth budget is **3.376138 GiB**, including the backups, new tar/image and unconsumed allowances. No old image/backup/data deletion is assumed. If temporary allocations persist, keep them charged against peak and stop further mutation instead of running prune.

Capacity arithmetic uses explicitly historical **2026-10-24 20:31:52 +08** baseline, available 12.426632 GiB / 90%, not a fresh snapshot for execution. Projected peak available **6.800494 GiB** (df approximately 94%); projected after temporary exit **9.050494 GiB** (approximately 92%). This fits the *planning* 6 GiB envelope but still fails the unchanged standard >=35 GiB AND <=70%. Actual Docker import peak and shared-host concurrent growth remain unmeasured; the image-size uncertainty is resolved, not every runtime uncertainty.

### Single next production decision (not granted here)

Approve only a one-time recovery exception bound to **this exact commit, registry digest and tar SHA256**, with the existing staged procedure and unchanged other gates. Before transfer require a fresh >=12 GiB free snapshot, verified <=6 GiB budget, and sufficient memory for the candidate/restore without stopping other businesses. Require >=6 GiB free and <=6 GiB drawdown through the controlled phases; retain the proposed approximately 95% absolute use ceiling. If those conditions, normal GitHub checks or backup/restore fail, stop; do not expand the exception. The 35 GiB/70% rule and existing entry remain unchanged in this round; there is no unapproved exception switch.

Once separately approved, reuse the retained tar (no build), validate its checksum/identity, run fresh backup and isolated restore with the existing image/config pairing, then candidate checks and MarketClaw-only activation. Preserve v1.4.23 image/config and all retained assets. Pre-activation failure leaves CRM serving; post-activation failure restores that image/config. Old 260215 remains retired, so rollback protects CRM but is not AI recovery. The candidate has no migration additions relative to v1.4.23; still verify migration status, never seed production. Do not modify/restart other services.

Final business success remains the original phone's real generation, three length choices, editing/copying and customer/enterprise isolation. These remain post-deployment pending; previously accepted customer/history access is retained. Production is still v1.4.23; no 260428 activation is claimed.

UNIQUE_GOAL=prepare the sole measured delivery artifact for original-entry smart reply. DEVIATION_VALUE=0; DEVIATION_STATUS=NONE. GOAL_PROGRESS=artifact complete and budget actionable, production not changed. PROGRESS_DELTA=one immutable build, actual archive/layer measurement and 5.626138 GiB peak budget replace the unknown size. 已完成=build, integrity/identity verification, budget and task-temporary cleanup. BLOCKER=production capacity exception not approved; post-deployment phone acceptance pending. NEXT_SINGLE_ACTION=owner decides the exact-artifact one-time capacity exception. GITHUB_CHANGED=true (artifact tag/registry/workflow only); SERVER_CHANGED=false; GATE_CHANGED=false; NEW_BUSINESS_CODE=false.

## One-time authorized production release — 2026-10-25

This execution supersedes the earlier NOT_RESTORED / capacity-awaiting-approval status. The owner explicitly approved only v1.4.25 commit `90f05d763617a6e7f05beb1e4e9c393aea905716`, registry digest `sha256:f5209a1d06f54c7fa7addc767b7309031c72441565a6feef3083513ce915df51` and sole tar SHA-256 `64fb1ef6cf74bea940b1cc0721f1239aa75522389e70ba5b88b96ea0e79771dc`. Approval requires initial free >=12 GiB, maximum observed root growth <=6 GiB, minimum free >=6 GiB, full restorable backup and safe rollback. It waives only the normal 35 GiB / 70% capacity pair for this exact recovery. The permanent gate remains unchanged; this is not a reusable future exception.

### Scope and unchanged evidence

CHANGE_SCOPE: deploy the already reviewed and built exact artifact, pairing the release-specific actual runtime configuration with `doubao-seed-2-0-lite-260428`. No business/dependency/repository release-script edit, rebuild, replacement archive, tag move, proxy change, WeCom backend change, paid resource or asset cleanup. Reused the candidate's existing CI/Release Gate and local real model/component evidence; the follow-up from checked 55b9f80 to frozen 90f05d7 is documentation only. PR #89 and its ancestors remain draft records, not claimed as merged. The image-workflow attachment quota failure remains recorded; the same verified original-registry OCI artifact is used.

DATABASE_CHANGE: no new schema migration and no seed or customer maintenance. Both restored-database rehearsal and production `migrate deploy` reported 30 migrations found, no pending migration. Acceptance used normal logins and AI usage events; it did not create a followup or send a customer message.

### Actual execution and bounded capacity

Host `ecs-197424` and the existing healthy v1.4.23 / 686d8a4 active image were reverified. At 00:55:00.810720Z, root available was **13,786,861,568 bytes = 12.840015 GiB**, used 107,631,943,680 bytes. Archive local and remote checksums match the exact authorization; transferred bytes **333,850,112**.

The frozen formal runner, common gate, model helper and smoke script were copied byte-for-byte from 90f05d7. Only this invocation's three capacity calls were bound in memory to the approved one-use limits; the original repository/server script files and standard thresholds were not edited. A one-second watchdog ran from before archive transfer through final acceptance, with a 256 MiB early-stop margin, heartbeat checks and the exact runner process-group stop target. Its one-use marker is consumed and monitoring is now stopped, so the temporary invocation is not a future release bypass.

The first attempt stopped before image load/activation because Docker reported all predefined network pools were allocated. Its small backup and failure log are retained; restore verification was pending and never recorded as passed. Read-only inspection found the existing dedicated `marketclaw-restore-20260912t110743z` network: correct ID, internal=true, zero containers. The original runner already supports `MC_RESTORE_NETWORK`; reusing that network through this process-only parameter resolved the environmental failure without deleting or changing networks or the permanent profile. The second attempt used the same artifact and fresh backup. No repeated build/transfer or other-service network change occurred.

**722 one-second samples** through 01:07:04.721410Z measured maximum root growth **1,489,821,696 bytes = 1.387505 GiB** and minimum free **12,297,039,872 bytes = 11.452511 GiB**. Final sampled free **12,332,011,520 bytes = 11.485081 GiB**, net growth **1.354935 GiB**. Final `df -Pk /`: total 123727160 KiB, used 106530136 KiB, available 12042916 KiB, **90%**. These are observed whole-root samples, including shared-host activity, not a claim to measure subsecond peaks or exclusively application bytes. No capacity abort or 6 GiB limit breach was observed. The standard 35 GiB / 70% gate still fails and is not lowered.

### Backup, model pairing, activation and rollback

Completed backup: `/opt/marketclaw/backups/1.4.25-90f05d7-predeploy-20261025T010045Z`, observed 360 KiB allocated. It includes full database dump, storage archive, deployment configuration archive and independent rollback interpolation/runtime snapshots. Real `pg_restore --exit-on-error` into the isolated tmpfs PostgreSQL container and migration rehearsal passed. All seven manifest SHA256 entries passed again after activation. No backup contents or runtime credentials enter this record or GitHub. The temporary restore container was removed; the reused network remains internal and empty.

Candidate and active fully resolved configuration and actual image startup guards passed for 260428. The original runtime source and rollback snapshots remain unchanged. Candidate health/build identity/routes passed before activation. Formal activation completed **01:01:44Z**, health and four original entry/OAuth routing checks passed. Running platform image is `sha256:329cf6b921ee4002c282fe784b271cd446f58fa827ee1b422afd6c2e7eb7b804`, cryptographically bound to the approved registry index and sole tar; OCI labels and `.next/BUILD_ID` match exact 90f05d7. Runtime model is 260428.

Independent before/after snapshots confirm all unrelated container IDs, images and health unchanged; digital-store and historical MarketClaw slots remain healthy. No other project, shared proxy or existing network was modified. The candidate slot stopped after success. No old assets were deleted. Read-only lifecycle check retains current v1.4.25, immediate previous v1.4.23 image `sha256:a641f9abdc2007434c8ccf4aa68c3c50009f6330882bb1d68b72c7a952297777`, requested v1.4.22 rollback image and all previously protected assets.

ROLLBACK_READY=YES for the v1.4.23 application/customer-management flow using this backup's independent `rollback.env` and `rollback.runtime.env`, the unchanged active Compose roots, `--no-build --pull never`, followed by old image/model/health verification. No database restore is needed or authorized automatically because no new migration applied and newer usage/account writes must be retained. Old 260215 is retired: **AI_ROLLBACK=UNAVAILABLE**. No application rollback was required or executed; initial failure's rollback check found the original image still active.

### Actual business acceptance

- Fresh normal browser form logins for the existing isolated enterprise administrator and sales user: PASS, including server-side role checks and customer/history reads. A browser-instrumentation failure reading a response after navigation was diagnosed (`Network.getResponseBody` resource no longer available); login HTTP was 200. Role assertions were moved to real authenticated API checks; no app/auth change or simulated success.
- Live 390px browser, existing isolated enterprise, exact original question: unfiled `customerId=null` and linked existing test customer both generated HTTP 200 in **5540 / 5571 ms**. Short/standard/detailed switching, editing and actual clipboard readback PASS for both. Existing formal-history response hash unchanged. This is real production browser/API/model acceptance, not actual WeCom phone acceptance.
- A supplemental cross-tenant negative check could not begin because a second historical isolated account returned login 401. It is NOT marked PASS; no account reset or permission alteration. Existing unchanged candidate isolation gates remain valid. The working primary administrator/sales logins passed; no actual cross-tenant access success was observed.
- **ChengDaoAo's actual original WeCom phone entry: PASS_OWNER_CONFIRMED.** After the explicit request to reopen, enter the original question, generate, switch all three lengths, edit and copy without sending, the owner replied **“全部可用”**. Server usage at **01:05:55.601Z** independently records `smart_reply`, 260428, success, **6417 ms**; member binding matches the previously officially verified open_userid, SuiteID and CorpID. Knowledge-used=true / count=1 is a live metadata observation; no customer or knowledge contents were collected. This supersedes the old assumption that knowledge remains empty.
- Prior actual owner-confirmed customer/history access remains PASS. Phone customer switching and new followup saving were not separately repeated; isolated browser linked/unlinked handling and unchanged historical author/owner/data protections retain their evidence. Tencent review and DataZone remain NOT VERIFIED. No message was sent.

Evidence: [production receipt](../acceptance/2026-10-25-v1425-production-release.json); raw sanitized execution/capacity/browser receipts remain under the existing local `release-artifacts/v1425-90f05d76` directory. No temporary local DB/Docker/WSL was started. The short-lived local browser closed and server capacity monitor stopped after acceptance.

UNIQUE_GOAL=restore original-entry smart reply with the fixed v1.4.25 artifact. DEVIATION_VALUE=one explicitly approved, exact-artifact capacity exception; DEVIATION_STATUS=AUTHORIZED_ONE_TIME_ONLY. GOAL_PROGRESS=DEPLOYED_AND_OWNER_VERIFIED. PROGRESS_DELTA=260428 now live, actual phone generation/three lengths/edit/copy confirmed. 已完成=artifact reuse, verified backup/restore, candidate/production activation, bounded capacity monitoring and actual business acceptance. BLOCKER=NONE_FOR_SCOPED_RECOVERY. NEXT_SINGLE_ACTION=normal use; any future release must satisfy the unchanged standard capacity gate or obtain its own explicit exception.

DEPLOY_STATUS=PASS; VERSION=v1.4.25; COMMIT=90f05d763617a6e7f05beb1e4e9c393aea905716; HEALTH_STATUS=PASS; ROLLBACK_READY=YES_APPLICATION_ONLY_OLD_AI_RETIRED; SCOPE_AUDIT=PASS_FIXED_ARTIFACT_NO_PRODUCT_EXPANSION; REGRESSION_STATUS=PASS_SCOPED_PHONE_AND_PRIMARY_ISOLATED_BROWSER; SERVER_CHANGED=true; WECOM_BACKEND_CHANGED=false.
