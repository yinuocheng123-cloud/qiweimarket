# COMMAND_POST_SUITE_ONLY_DRAFT

2026-11-14 / Codex / LOCAL_TARGETED_PASS; Draft delivery only.

Objective: deliver the existing command POST missing-SuiteID fail-closed patch from PR108 #6874828374. Exact main baseline: 717ca010aa02269d3c1d48fcc4e9c3d060800a22. No GET receiver diagnosis, DataZone/events repair or reply feature is included.

Original source: docs/acceptance/2026-11-14-callback-recovery/command-post-suite-only.patch in the original Windows project evidence directory. Original patch SHA256 d06ef910930aa9eee3e82f0fc8df47689023f62e08abf9aa4a6b1b3b9e2ed7fe, source e0c4994b20e79557f2dd2bdef7ef7cd8cb02e156, source adapter SHA256 132f66137c0e68f4daf8db011d8d8b37cfcf702b546ee7a08eabee6e1fedd230. Original 8/8 log reviewed and retained; original branch and patch unchanged.

Minimal compatibility adaptation: main does not contain the instruction/data or requireSuiteId helper parameters used by the original patch. Basing this PR on e0 would import forbidden diagnostics/events changes. Reuse the existing requireSuiteId choice as an optional helper flag and explicitly opt in only from command POST. Existing default callers (GET/events) preserve baseline behavior. This is the same refusal rule, not a callback rewrite. No cipher, signature, XML, receipt persistence or handler redesign.

CHANGE_SCOPE: lib/wecom/callback-service-adapter.ts, app/api/wecom/command/route.ts, reused focused tests, existing protocol test entry, this record and INDEX. Six paths total. DATABASE_CHANGE=NONE; no workflow, scope gate, dependency, production configuration, GET handler, events route, DataZone or reply change.

Validation: adapted 8/8 targeted tests pass against real main-based source. They retain six original rejection/success cases and adapt two baseline-dependent checks to unchanged events behavior plus actual command route opt-in/handler prevention. Original e0 tests remain valid for their original source but are not misrepresented as main candidate execution. Existing protocol entry passes after updating only its command call-shape assertion; it includes the focused tests in the existing cloud command without workflow changes. GET verifier, AES/signature helpers and entire events route byte comparisons pass. Full CI/Release Gate results are recorded in the sole Master/PR on the final head; if exact scope is absent, stop without modifying gates.

Limit: this fixes POST missing configuration only. It does not identify the real GET receiver or solve the observed GET403, does not add outer identity checks, and is not Tencent/phone acceptance. BLOCKED_OWNER_ACCEPTANCE_MISSING for real callback acceptance. No production action.

Rollback: revert this isolated commit; no data/schema changes. Reverting restores the missing-SuiteID weakness, so retain the fail-closed rule in future integration. The requested independent worktree and branch are retained for Draft review until integrated/superseded; no cleanup or dependency installation.

## Related Versions / originals consulted

- 2026-11-11-yuanpei-customer-foundation-v1 (recent 1): keep the current main customer identity baseline untouched.
- 2026-11-11-customer-batch-handover-v1 (recent 2): preserve unrelated customer operations and database contracts.
- 2026-11-10-conversation-write-authorization (recent 3): retain existing authorization protections; no unrelated edits.
- 2026-11-14-command-diagnostic-v1435-integration (original in e0 worktree): identifies original patch input and why its inherited events/GET diagnostics cannot enter this PR.
- 2026-11-13-command-receiver-diagnostic and command-diagnostic-final-readiness (original diagnostic worktrees): preserve missing-Suite GET rejection and hash-only diagnostics separately; POST gap is not GET403 root cause.
- 2026-11-05-wecom-callback-observation and 2026-10-28-wecom-callback-ack-recovery: keep logs sanitized and durable acknowledgement/recovery unchanged.

Sole Master: C:/Users/Administrator/Documents/New project 14/marketclaw-pr91-maintenance/marketclaw_master.md.
Evidence: C:/Users/Administrator/Documents/New project 14/docs/acceptance/2026-11-14-command-post-delivery/.

UNIQUE_GOAL=independent POST fail-closed Draft and full cloud checks; DEVIATION_VALUE=0; DEVIATION_STATUS=IN_SCOPE; GOAL_PROGRESS=local targeted pass/cloud pending; PROGRESS_DELTA=original patch narrowly adapted to main; 已完成=source/evidence verification and focused candidate; BLOCKER=cloud pending; NEXT_SINGLE_ACTION=push Draft and observe full gates; PRODUCTION_DEPLOY_PERMISSION=NONE.
