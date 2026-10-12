# CONVERSATION_OPERATIONS_CENTER_INTERNAL_P0_V140

## Metadata

- Date: 2026-10-05
- Candidate version: `v1.4.0-candidate.1`
- Baseline candidate: `eb4bf5dac27a15bcb292692029fa27c5db5b4cc3`
- Production baseline: frozen `v1.3.2`; unchanged
- Status: `READY_BLOCKED_EXTERNAL`
- Objective: close only the code/data P0 gaps identified in the frozen conversation-operations candidate while WeCom review and external permissions remain blocked.
- Excluded: production deployment or migration, DataZone work, WeCom console/entry work, Nginx, live single/group acceptance, P1/P2 work and product-scope expansion.

## Historical Context Actually Read

- Recent: `CONVERSATION_OPERATIONS_CENTER_V01`, `WECOM_CURRENT_CONVERSATION_P0`, `WECOM_DATAZONE_DEBUG_PREREQUISITES_V1`.
- Related: `UNIFIED_ACCOUNT_V132`, `CUSTOMER_ADVICE_ACTION_CYCLE_V129`, `ENTERPRISE_KNOWLEDGE_MVP_V1`.
- Effect: exact-current-customer and fail-closed boundaries remain unchanged; the action path reuses the established `SalesFollowupDraft` confirmation and `BattleRecord`; public knowledge still requires explicit enterprise-admin approval; production remains v1.3.2.

## CHANGE_SCOPE

- Add the authenticated `POST /api/conversations` ingestion path: tenant-scoped identity validation, conflict-closed create/lookup, deduplicated transcript-free message signals, then bounded deterministic analysis.
- Complete reply transitions for inbound waiting, staff reply, multiple inbound messages, cross-day overdue and a new inbound after a reply.
- Make extracted commitments use the existing `FollowupFields` contract and `conversation:` source identity. Existing confirmation writes `Customer.nextAction`, creates one `BattleRecord`, feeds Today Battle and is readable by the next smart-reply context.
- Expand privacy handling for names, phone, WeChat, email, address, identity documents, bank accounts, contract-sensitive content, non-public quotes, personal context, credentials and customer-private business facts. Customer memories are PII-redacted and cannot directly become public knowledge candidates; edited approval content is checked again.
- Enforce unique tenant/group identity, explicit single/customer-group/internal-group identities, controlled sender type/direction and mandatory sender ID in both runtime and database constraints.
- Add focused unit, contract and loopback-PostgreSQL acceptance. No unrelated refactor and no production/WeCom/DataZone code change.

## DATABASE_CHANGE

- Still exactly two post-v1.3.2 additive migrations. No new migration directory was added.
- The unapplied candidate migration `20261005140000_conversation_operations_center_v01` now includes the group identity and sender constraints required before any authorized future apply.
- Isolated PostgreSQL 17.4 verification used a v1.3.2 schema baseline, recorded 24 baseline migrations, applied the two candidate migrations once to reach 26, and a second deploy remained at 26.
- First candidate migration deploy: approximately 4105 ms. Ungranted locks after completion: 0. Second no-op deploy: approximately 3751 ms.
- No production connection or production migration was used. Test data residue in all new candidate tables: 0.

## Verification

- Prisma validate/generate and TypeScript: PASS.
- Production Webpack build: PASS.
- Unit: 30/30 PASS, including the complete reply state machine and adversarial privacy corpus.
- Contract: 27/27 PASS, including ingestion order, tenant/conflict closure, sender and group database constraints, existing follow-up contract, approval recheck and memory/public separation.
- Isolated real database: PASS for conversation create/update, reply/overdue, memory create/update/invalidate/dedup, candidate create/approve/reject/merge, privacy state, human-confirmed nextAction/Followup/BattleRecord, Today Battle, next AI context and tenant/customer/group isolation; residue 0.
- v1.3.2 forward compatibility: unchanged v1.3.2 customer database loop and unified-account acceptance both PASS on the migrated schema using the v1.3.2 generated client.
- Application rollback compatibility: PASS; v1.3.2 ignores the additive candidate tables and its unchanged database paths pass after both candidate migrations.
- Existing current-conversation P0 (15/15), customer advice/action cycle and Today Battle regressions: PASS. AI/provider calls: 0.

## Security and Privacy Evidence

- Candidate stores message reference, sender metadata, timestamps, type/direction and SHA-256 content digest only; full message plaintext is not persisted.
- All synthetic database rows were removed. Scans cover tracked Git/worktree content, exact candidate archive, runtime PostgreSQL log, fixtures, relevant database tables and both pre-existing DataZone artifacts without printing matched secret values.
- Secret categories checked: private keys, common provider-token formats, `EncodingAESKey`, `DEBUG_TOKEN`, Application Access Token, Password and Reset Token assigned values.
- DataZone artifacts are inspected only; they are not rebuilt or modified.

## External Blockers and Acceptance Boundary

- External blockers remain `WECOM_APP_SERVICE`, `SINGLE_CHAT_CONTEXT`, `DATAZONE_48002`, `REAL_SINGLE_CHAT_E2E` and real group permission/E2E.
- Contract and isolated-real-DB passes are not WeCom `PASS_REAL`.
- Release recommendation is only `READY_FOR_CONTROLLED_REAL_E2E`; production deployment remains forbidden without separate owner acceptance and explicit release authorization.

## Related Versions

- `CONVERSATION_OPERATIONS_CENTER_V01`: direct frozen candidate whose internal audited gaps this record closes.
- `WECOM_CURRENT_CONVERSATION_P0`: preserves exact-current-customer, confirmation send and fail-closed boundaries.
- `WECOM_DATAZONE_DEBUG_PREREQUISITES_V1`: preserves the external 48002 blocker and avoids all DataZone changes.
- `UNIFIED_ACCOUNT_V132`: provides the frozen production and application-rollback baseline.
- `CUSTOMER_ADVICE_ACTION_CYCLE_V129`: provides the reused human-confirmed follow-up, next-action and BattleRecord path.
- `ENTERPRISE_KNOWLEDGE_MVP_V1`: provides the enterprise-private, human-reviewed knowledge publication boundary.

## Current Conclusion

Internal P0 gaps are zero in code, contract and isolated real PostgreSQL acceptance. Production remains v1.3.2 and unchanged. The candidate is ready only for controlled real E2E after the external WeCom and DataZone blockers are removed.
