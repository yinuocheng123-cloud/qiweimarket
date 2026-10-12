# MarketClaw single knowledge entry — local acceptance

Author: Codex. Date: 2026-10-12. Base: b166bf4428b93c7ecc978d1554c2f8c3910e4696 (v1.4.15).
Branch: codex/knowledge-single-entry. Production changed: no. Release/tag/image: none.

## Objective and scope

Use existing tenant KnowledgeSource records and upload/edit/disable handlers as the only content authority. Reconcile an application-owned DataZone knowledge runtime copy before permitting a current-conversation result. No new upload UI, database table, queue, synchronization service, OAuth or model prompt.

Runtime update is **lazy, before the next DataZone reply request**, not a background upload triggered by saving. MarketClaw upload success remains local storage success; it does not claim Tencent ingestion success. First use requests a file upload; Tencent document status 2 is pending, 1 is rejected, and only 0 permits use. Pending/error responses explicitly block replies and require a subsequent existing reply request. No promise of instant background synchronization.

The current reviewed program has only prepare/start/result and no knowledge management operation. The official management API is SDK-only inside DataZone. Therefore the smallest supported implementation adds one bounded sync ability to that program; a fixed kb_id alone cannot perform create/add/remove/status checks. The original model prompt, five-field response contract, three-level UI and Ark service are unchanged.

## CHANGE_SCOPE

- `lib/wecom/datazone-knowledge.ts`: current tenant imported records → validated hash/revision → in-memory DOCX → official corp-scoped temporary-media upload → restricted program operation. No customer messages enter this transport. Maximum 1,000 sources and 60 MiB compiled file; oversized/invalid input fails closed.
- `lib/wecom/datazone-client.ts`: bounded knowledge ability/errors; kb_id and knowledge revision now come from reconciled runtime state, never fixed global or browser configuration.
- `lib/sales/current-conversation-reply.ts`: verify existing tenant/member/customer context first; include effective revision in result/cache scope; check revision again before returning any new or cached recommendation.
- `integrations/wecom-datazone/src/knowledge_copy.py`, `src/program.py`: official corp/agent-scoped runtime metadata, confirmed removal before replacement, ingestion status and partial rejection checks, delayed-upload rejection, lost-create recovery; model start/result bound to managed kb_id and revision. Metadata is separate from 10-minute conversation-event cleanup.
- `integrations/wecom-datazone/config/program-config.json`, `Dockerfile`, `build-artifact.ps1`: declare/package only the necessary ability, revision inputs and source/test files using the existing artifact build. No artifact built this turn; no version changed.
- `components/wecom-sales-workspace.tsx`, `components/smart-reply-panel.tsx`: clear the prior DataZone recommendation on a new request and use the existing error slot for a truthful knowledge-block reason. No layout, new control, manual/Ark flow or three-level behavior change.
- Focused tests: `scripts/datazone-knowledge-acceptance.js`, `scripts/current-conversation-p0.test.js`, `scripts/datazone-protocol.test.js`, `integrations/wecom-datazone/tests/test_knowledge_copy.py`, `tests/test_event_retention.py`.
- DATABASE_CHANGE=NONE. Existing source content and customer data unchanged. No permission/configuration writes. No unrelated refactor. Existing unrelated dirty files excluded from the commit.

## Executed evidence

- `node scripts/datazone-knowledge-acceptance.js` with configured Python executable: PASS. Real existing POST/PATCH handlers and knowledge retrieval service, isolated in-memory database, generated DOCX ZIP CRC/XML checked in Python, real Python reconcile code with SDK double. Initial import pending→ready; edit removes old and ingests new; disable confirms empty and blocks; upload failure blocks; update during upload blocks; another tenant stays usable; foreign-tenant PATCH rejected 404. Ark retrieval reads the updated answer and excludes disabled sources. The initial fixture lacked the existing numbered FAQ format; it was corrected without changing Ark code.
- Python `-B -m unittest discover -s integrations/wecom-datazone/tests`: 19 passed. Includes initial/update/disable, pending, partial rejection, removal failure, lost create after changed revision, delayed upload, external document mismatch, official-decoder corp scope and wrong-ability refusal; existing event and model-contract tests retained.
- `node --test scripts/current-conversation-p0.test.js scripts/datazone-protocol.test.js`: 22 passed. Existing protocol/context/three-level checks plus real service code refusing a cached reply after knowledge revision changes. Obsolete assertions for fixed kb_id/direct cached return updated to the guarded behavior.
- `tsc --noEmit --incremental false`: PASS.

These are **isolated local API/contract tests**, not browser acceptance, real Tencent ingestion/retrieval, Hunyuan success, or real conversation reading. No real chat, business knowledge edits, Ark billable call, production database, Docker/WSL, local application server, new persistent test database, or external write was used. Test memory and temporary directories were released.

## Remaining acceptance and release conditions

1. Review/approve this concrete application + DataZone adapter change scope before GitHub publication, program submission or production release. Do not replace the currently approved artifact silently. Do not assign an official version yet.
2. Reuse existing tenant installation; enable only confirmed missing application knowledge-set/required DataZone permissions within the permitted test enterprise. Verify that the installed SDK supports the five documented methods and that upload/create/add/remove/status responses match the contract in the official environment. No gray fragment channel.
3. Submit the changed program/ability for required Tencent review, wait for the existing Hunyuan ability approval (do not resubmit the model), and validate controlled runtime-copy ingestion. Back up current program/configuration plus managed knowledge metadata and document IDs before future changes. Never remove enterprise-maintained knowledge or other app sets.
4. Execute the same lifecycle via the existing browser entry in an authorized isolated tenant with the real SDK, then perform one fresh-message test only after explicitly consented employee/contact identities and scope are confirmed. Real reply quality, citations and three distinct replies remain unverified for DataZone; the unchanged reviewed five-field contract currently supplies one `recommended_reply`, so Ark's three replies do not prove DataZone acceptance.
5. If any removal/update is unresolved, keep that tenant's DataZone replies blocked. Rollback to the old adapter must not re-enable a stale fixed knowledge copy; keep the affected tenant's DataZone configuration off until current-content correctness is reverified. Ark remains available. Production v1.4.15 and its v1.4.13 rollback assets were not touched.

BLOCKED_OWNER_ACCEPTANCE_MISSING: true for official release; not a claim of local code failure.
DEVIATION_STATUS=NONE. Single enterprise maintenance entry preserved; runtime copy is system managed. IMPLEMENTATION_STATUS=LOCAL_VERIFIED; REAL_DATAZONE_ACCEPTANCE=PENDING; PRODUCTION_DEPLOY_PERMISSION=NONE for this new commit.
