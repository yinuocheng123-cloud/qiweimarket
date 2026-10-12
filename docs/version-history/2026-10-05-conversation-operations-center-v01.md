# CONVERSATION_OPERATIONS_CENTER_V01

## Metadata

- Date: 2026-10-05
- Candidate version: `v1.4.0-candidate.1`
- Baseline: frozen production `v1.3.2`; development HEAD `c2a40a2cc4d597ad6416c1087ee5b30daa0b750f`
- Status: `READY_BLOCKED_EXTERNAL`
- Objective: convert important customer single-chat, customer-group and internal-group communication into a bounded reply queue, structured operating summary, follow-up draft, customer-private memory, human-reviewed enterprise knowledge candidate and group operating card.
- Excluded: production deployment, DataZone development/debugging, automatic sending, full transcript storage, historical sync, CRM/task-system redesign, account/auth changes and a seventh P0.

## Historical Context Actually Read

- Recent: `WECOM_CURRENT_CONVERSATION_P0`, `WECOM_DATAZONE_DEBUG_PREREQUISITES_V1`, `WECOM_DATAZONE_APPLICATION_ADAPTATION_V1`.
- Related: `UNIFIED_ACCOUNT_V132`, `CUSTOMER_ADVICE_ACTION_CYCLE_V129`, `ENTERPRISE_KNOWLEDGE_MVP_V1`.
- Effect: production remains v1.3.2; current-conversation exact-context and fail-closed boundaries remain; DataZone 48002 is not worked around; pending work reuses `SalesFollowupDraft`, `Customer.nextAction` suggestion and confirmation-gated `BattleRecord`; public knowledge is written only after an enterprise administrator explicitly approves a privacy-checked candidate.

## CHANGE_SCOPE

- Additive Prisma model and migration for `Conversation`, transcript-free `ConversationMessageSignal`, customer-scoped `CustomerMemory` and enterprise-scoped `KnowledgeCandidate`.
- One deterministic `ConversationAnalysisService` produces summary, topics, needs, objections, decisions, commitments, risks, opportunities, next actions, memories, knowledge candidates and reply requirement from one bounded message batch.
- Conversation APIs provide list/detail/reply queue, incremental analyze and action extraction. Customer-memory APIs support scoped read/upsert/invalidation. Knowledge-candidate APIs support administrator-only approve/reject/merge.
- `/conversations` adds four operating areas only: reply queue, structured conversation detail, group operating cards and knowledge-candidate review. Existing workspace navigation receives one top-level entry.
- Sales conversation access is constrained to the server-derived enterprise and owner. Customer-memory access is constrained to a sales-owned customer/conversation. Enterprise administrators can review candidates; platform identities cannot use these application APIs to read enterprise conversation data.
- No production, DataZone, WeCom authorization, smart-reply send, customer-stage, Arsenal, account or deployment code was changed. No incidental refactor.

## DATABASE_CHANGE

- `ADD ONLY`: four tables, bounded indexes, tenant/customer composite foreign keys, uniqueness for message references and deduplication keys, and database checks for type/direction/status vocabularies.
- No existing table or column is modified or removed. No data backfill and no production migration execution.
- Candidate migration: `20261005140000_conversation_operations_center_v01`.
- Rollback before release: discard/revert the candidate commit. After an authorized future migration, application rollback may leave additive tables unused; dropping tables requires a separate backup and destructive-change authorization.

## Verification

- Prisma format/validate/generate: PASS with a non-secret placeholder URL and no database connection.
- TypeScript: PASS.
- Unit scenarios: 22/22 PASS, covering the required 18 single-chat/group/internal-group/privacy/dedup scenarios plus bounded output, no-reply and fingerprint reuse.
- Contract tests: 20/20 PASS, including transcript-free storage, route presence, owner/tenant scopes, privacy gate, administrator approval, no automatic public-knowledge write, one analysis service and no batch/loop behavior.
- Production Webpack build: PASS; `/conversations` and all required APIs are present. Default Turbopack could not traverse this workspace's pre-existing out-of-root `node_modules` symlink, so the established Webpack build path was used without reinstalling dependencies.
- Baseline static/contract regressions: Today Battle PASS; current-conversation smart reply 15/15 PASS; customer advice/action cycle PASS; customer operations PASS; weapon scenario PASS; v1 authentication boundary PASS; unified account v1.3.2 PASS.
- Two older checks are not claimed as current passes: the v1.3.1 smart-reply script still expects `BLOCKED_PERMISSION` while the inherited c2a candidate intentionally reports `READY_WITH_DATAZONE`; the customer-context script expects a pre-v1.2.6 admin heading. Database tenant E2E was not run because no local `DATABASE_URL` exists and Docker is forbidden for this task. These files were not modified.
- `git diff --check`: PASS. The scope guard remains blocked by pre-existing tracked version records `UNIFIED_ACCOUNT_V132` and `WECOM_CURRENT_CONVERSATION_P0` containing its forbidden `nginx` token; neither file is changed by this candidate and the guard is not weakened. AI/provider calls: 0. No local database, Docker, external service or production operation was used.

## External Blockers and Acceptance Boundary

- `DATAZONE_48002`: real conversation data is not available; `DATAZONE_LIVE_STATUS`, `SINGLE_CHAT_LIVE_STATUS` and `REAL_CHAT_READ_STATUS` remain blocked external.
- Real customer-group and internal-group data permission is unavailable; `GROUP_CHAT_LIVE_STATUS=BLOCKED_EXTERNAL`.
- Candidate/contract results are not real WeCom E2E acceptance. No owner production approval exists or is implied.
- Once official live permissions and entry authorization are restored, the next single action is real local/staging E2E through the actual single-chat and group-chat entries; do not redevelop the candidate body.

## Related Versions

- `WECOM_CURRENT_CONVERSATION_P0`: inherited exact-current-customer candidate and fail-closed send boundary; no smart-reply code change.
- `WECOM_DATAZONE_DEBUG_PREREQUISITES_V1`: external 48002 blocker and no-production-change boundary; no debug asset change.
- `WECOM_DATAZONE_APPLICATION_ADAPTATION_V1`: bounded live-data contract; mock/contract is not PASS_REAL.
- `UNIFIED_ACCOUNT_V132`: frozen production and authentication baseline; application identity remains server-derived.
- `CUSTOMER_ADVICE_ACTION_CYCLE_V129`: reuses pending `SalesFollowupDraft`, next-action suggestion and human-confirmed `BattleRecord` instead of a new task center.
- `ENTERPRISE_KNOWLEDGE_MVP_V1`: approved knowledge source shape and tenant isolation; only an enterprise administrator's explicit approval writes formal knowledge.

## Current Conclusion

`v1.4.0-candidate.1` is a local candidate commit only. The six P0 contract loop is implemented, production remains `v1.3.2`, migration is not applied, automatic sending and automatic public knowledge writes remain disabled, and real acceptance is blocked by external WeCom/DataZone access.

## Index Update

- `docs/version-history/INDEX.md` updated: `true`.
