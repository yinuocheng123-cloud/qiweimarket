# THREE_TIER_REPLY_SCOPE_BINDING

2026-11-14 / Codex / LOCAL_SCOPE_PASS; exact-head cloud results pending in sole Master.

Objective: deliver PR111 through the unchanged full CI/Release Gate. Owner explicitly approved an independent exact scope binding; no merge or deployment. Baseline remains main 717ca010aa02269d3c1d48fcc4e9c3d060800a22; application and model program remain frozen at 0a0a9c266cec2d965b4846bd0bd7c7b1befd56ba.

Cause: both previous cloud workflows fell through to v1.4.32-unified-entry-test and correctly rejected PR111 against that unrelated historical file set.

CHANGE_SCOPE: two existing workflow selectors; existing scope profile, security dependency binding and negative tests; this record and INDEX. New v1.4.35-three-tier-reply-test profile enumerates exactly 21 paths (15 previously reviewed candidate paths plus five gate files and this record). The existing committed-archive verifier requires the exact baseline/application ancestors, clean tracked tree, complete file set and unchanged application inputs. This profile additionally freezes integrations and deployment inputs. All historical profiles, jobs, steps, checkout SHA identity and safety checks are retained. Selectors require the exact same-repository PR branch or explicit manual run on that branch; no main, fork or similar-name fallback. DATABASE_CHANGE=NONE; no runtime, callback, dependency, configuration, permission or production change.

Verification: all 43 scope tests pass, including missing/extra/duplicate paths, wrong baseline, unknown version, dirty tree, absent ancestors, runtime/model/dependency/deployment drift, fork/wrong branch/event rejection. Workflow regression compares the complete old text after removing only the new selector prefix, ensuring no job/step or old mapping is removed. Existing 47 Node and 10 Python business checks plus types/lint/build remain valid for unchanged runtime; no redundant local rebuild. The actual committed verifier/shared-host path and both complete cloud workflows must run on the new head; their final results are stored outside this frozen candidate in the sole Master and docs/acceptance evidence.

Rollback: revert this scope-binding commit; application/data unchanged. No production action authorized. Stop on failures requiring runtime/dependency/callback expansion. Full technical gates do not prove Tencent/model/phone acceptance; BLOCKED_OWNER_ACCEPTANCE_MISSING remains for the real business loop.

## Related Versions / original records read

- 2026-11-14-three-tier-current-reply (recent 1): pins the actual independently generated reply contract, protected diagnostics and known real-model/knowledge-program integration prerequisites; do not redevelop runtime.
- 2026-11-11-yuanpei-customer-foundation-v1 (recent 2): preserve accepted customer identity and existing permissions in the main baseline.
- 2026-11-11-customer-batch-handover-v1 (recent 3): preserve unrelated batch handover and database boundaries.
- 2026-11-01-pr92-ci-scope (direct historical analogue): separate exact candidate profile and immutable runtime rather than widening the frozen old scope; reuse existing mechanism.
- 2026-11-09-unified-customer-release (relevant baseline gate history): retain full workflow checks and isolated synthetic database/container verification; test artifacts are not production acceptance or deployment permission.

Sole Master: C:/Users/Administrator/Documents/New project 14/marketclaw-pr91-maintenance/marketclaw_master.md.
Evidence: C:/Users/Administrator/Documents/New project 14/docs/acceptance/2026-11-14-three-tier-scope-binding/.

UNIQUE_GOAL=PR111 exact scope and full cloud gates; DEVIATION_VALUE=0; DEVIATION_STATUS=IN_SCOPE; GOAL_PROGRESS=local scope verified/cloud pending; PROGRESS_DELTA=explicit candidate binding replaces stale fallback for this branch; 已完成=exact profile, selectors, negative tests; BLOCKER=cloud results pending; NEXT_SINGLE_ACTION=verify committed archive and run complete CI/Release Gate; PRODUCTION_DEPLOY_PERMISSION=NONE.

Cloud follow-up: first scope-bound run passed the committed-file verifier but exposed the security contract caller falling through to a legacy dependency-update policy. Added only the explicit new profile binding there: exact baseline package and lock equality, Next 16.4.3 installed identity, unchanged sharp/source-map checks and all mutation/native-codec probes. No dependency edits or weakened checks. Final cloud results supersede the intermediate runs in Master.
