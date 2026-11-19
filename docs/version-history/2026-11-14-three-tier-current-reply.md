# THREE_TIER_CURRENT_CONVERSATION_REPLY

2026-11-14 / Codex / LOCAL_CONTRACT_VALIDATION; Draft delivery only.

Objective: replace the real-conversation single-string projection with three independently generated strategies and separately verified citations. Exact base is current remote main 717ca010aa02269d3c1d48fcc4e9c3d060800a22. e0c4994 and a6e5f51 are diagnostic candidates and are neither ancestors nor copied changes in this candidate.

Reuse: extracted only the reply contract, per-option citations and strategy presentation from PR109 implementation fdcb246/6d9cfb0. Did not import its runtime configuration, database model, permissions, customer-profile variables, incremental knowledge infrastructure, callbacks or background polling. Added per-tier ready/failed/insufficient_evidence handling; failed text/references are cleared, never copied from another tier.

Model contract: one existing asynchronous model task, same authorized conversation and knowledge, three distinct goals (稳妥回应/价值沟通/推进下一步), 20–300 Unicode characters each, separate source_refs. Python and TypeScript validate the contract; server verifies tenant, source ID, content hash and exact quoted excerpt against the current knowledge snapshot. Duplicate/title-only copies are rejected. High-risk numeric/price/delivery/commitment assertions require verbatim supporting excerpts. General semantic fidelity is NOT proven by these guards or synthetic tests and still requires real model evidence and human review.

UI: independently select each strategy and its citations; failed/insufficient tiers show explicit status with no copyable text. Existing context revision/request checks immediately clear prior customer state and reject late results. Citation dialogs abort/reset on result/strategy changes. Copy remains a user action; no native send capability or automatic customer message is introduced.

CHANGE_SCOPE: three reply/knowledge TypeScript services, two reply components, model prompt, Python output validator, directly affected tests, this record and index. DATABASE_CHANGE=NONE. No dependency, deployment workflow, scope gate, callback, runtime configuration, credentials or permissions changed. No incidental refactor.

Verification: 47 Node checks and 10 Python core checks PASS using synthetic model/provider/persistence doubles. These include partial failure, missing refs, stale/foreign/fabricated sources, high-risk unsupported claims, copied variants, tenant/employee/customer scope, A-to-B delayed response, and explicit copy only. Prior callback crypto/notification evidence reused without rerun. Full project TypeScript exit0; existing lint/scope-guard exit0. Added actual component citation selection and failed-tier copy rejection; final P0 entry 26/26 PASS. Full build/lint and cloud exact-head results are recorded in the sole Master and acceptance evidence after execution. New risks are wired into the existing current-conversation-p0 test entry so mandatory CI executes them without workflow changes.

Limits/rollout: local prompt file is not a published Tencent model. A future approved rollout must coordinate the reviewed model and Python program with application contract. Legacy five-field stored/model results fail closed; no fake three-tier conversion. The unchanged base application calls sync_knowledge, while its checked-in program lacks that action; the broader existing knowledge-program integration from PR109 remains a separate rollout prerequisite (not silently imported here). No claim of real model quality, Tencent callback, knowledge retrieval or phone acceptance. BLOCKED_OWNER_ACCEPTANCE_MISSING for final business acceptance.

Rollback: leave production untouched; retain this independent branch for review. Later approved runtime rollback requires compatible model/program/application versions; do not mix old five-field producer with this consumer. No data rollback/migration. Retain this requested worktree and its build for candidate review until superseded/integrated; no cleanup this round.

## Related Versions / original context used

- Main recent records: 2026-11-11-yuanpei-customer-foundation-v1, 2026-11-11-customer-batch-handover-v1, 2026-11-10-conversation-write-authorization: preserve trusted customer context, accepted business operations and write isolation; do not import unrelated features.
- 2026-11-12-enterprise-self-service-v1 (PR109 original): actual existing three-option implementation and prior test evidence; extract narrow reply pieces only, preserve self-service/database changes separately.
- 2026-11-11-datazone-mobile-reply-loop: distinguish effective permission/knowledge/program prerequisites from synthetic success; do not redevelop retrieval here.
- 2026-10-11-mobile-reply-levels-restored: preserve usable selection/edit/copy and explicit unavailable state.
- 2026-10-16-reply-fact-fidelity: source formatting and schema cannot prove model semantic correctness; retain fact boundaries and explicit human confirmation.

Evidence: C:/Users/Administrator/Documents/New project 14/docs/acceptance/2026-11-14-three-tier-reply/. Only operational Master: C:/Users/Administrator/Documents/New project 14/marketclaw-pr91-maintenance/marketclaw_master.md.

Cloud-delivery follow-up: updated the directly affected knowledge-revision fixture from the old single reply to three distinct options with same-tenant references; all original task/tenant/revision/permission assertions retained and explicit per-tier readiness added. No runtime or gate change.
