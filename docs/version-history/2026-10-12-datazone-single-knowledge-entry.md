# DATAZONE_SINGLE_KNOWLEDGE_ENTRY

- Objective: MarketClaw is the sole enterprise knowledge maintenance/content authority; any Tencent knowledge set is an application-managed runtime copy. Supersedes the prior suggestion of manually importing documents through a second enterprise UI.
- Scope of this turn: read official current API documentation and the existing knowledge-to-DataZone call path. No production, permissions, knowledge content, reviewed image, prompt or application source changed. No build, deployment, real-chat access or acceptance simulation.

## Verified official capabilities

Official pages were read in the browser after the web fetch service could not retrieve them:

- https://developer.work.weixin.qq.com/document/path/99975 (management, updated 2026-09-10): explicitly permits third-party applications with DataZone knowledge-set permission. SDK methods knowledge_base_list/create/detail/add_doc/remove_doc/modify_name/delete. Manage only sets created through this application's API and not revoked by the enterprise. Detail document status 0=success, 1=failed, 2=pending; rejected_item_list must be checked even with errcode=0. This supports a managed runtime copy, not automatic synchronization by itself.
- Official upload page linked by the above as #55293: POST /cgi-bin/chatdata/upload_media, multipart file, DataZone permission required, 6 B–60 MB. media_id valid three days and cannot cross enterprise/application. Existing approved knowledge can be transferred by the system without a second human upload.
- https://developer.work.weixin.qq.com/document/path/100289 (model, updated 2026-09-10): msg_list identifies authorized messages; kb_id invokes official retrieval. Caller-provided retrieved_knowledge_list is under doc_retrieval_params, requiring valid oper_userid/user_doc_ticket and unexpired DataZone enterprise-document-analysis permission (gray release). This is not an unrestricted external-text input API. var_args values are limited to 128 UTF-8 characters, up to 50 variables; do not abuse variables to bypass knowledge/document permissions.
- Documentation inconsistencies (such as add_doc sample kb_name versus required kb_id table) must be resolved against actual SDK/API responses during authorized isolated integration; do not infer a successful API call from documentation alone.

## Exact existing gap

- MarketClaw KnowledgeSource already retains tenant/project/business-pack scope, normalizedText, contentHash and lifecycle. Reuse this authority and existing effective-source selection; do not create a second upload UI.
- lib/sales/current-conversation-reply.ts only supplies configuration.knowledgeBaseId to start_analysis. lib/wecom/datazone-client.ts requires a manually configured knowledgeSourceRevision but does not compare it to current effective knowledge content. The program has prepare_current_conversation/start_analysis/get_analysis only, with no knowledge-base management dispatch.
- Therefore current first upload, edit and disable events do not update a DataZone runtime copy. The program cannot perform these new operations through configuration alone. Existing cached pending/ready replies also do not carry/check the effective knowledge revision. No claim of completed synchronization or stale-content rejection.
- Direct fragment conversion exists in core.py, but is not enabled by the app and has additional official permission/ticket requirements. Current prior UI observations show DataZone app permission not enabled; target knowledge-set list empty; target conversation storage not enabled. Document gray capability not verified available. These are not evidence that all official APIs are unsupported.

## Smallest concrete supported path (not implemented or released)

1. Export current tenant's existing effective knowledge into a supported private file from existing normalized content; no human rewriting, no public document URL, no chat text leaves DataZone.
2. Upload using that tenant/application's token. Add a narrowly scoped knowledge-copy operation to the existing reviewed program using the SDK knowledge-set methods; do not construct a generic SDK proxy or separate sync service.
3. Reconcile content revisions and lifecycle against confirmed ingested documents, handle partial rejection and status=pending/failed. Remove superseded/disabled runtime content and verify completion before using the copy. If revision or authorization cannot be confirmed, block DataZone recommendations instead of using stale content.
4. Bind each pending/result/cache to effective knowledge revision and recheck before publishing/reusing it. Concurrent edits must invalidate the old result. Existing Ark retrieval remains the original current-source path.
5. Isolated validation must cover tenant isolation, upload, one edit reaching both paths, disable, partial failure, delayed ingestion and stale results; official approval/access and named consented testers are required before real new-message acceptance. No offline checks were run or presented as these outcomes in this turn.

This requires application glue and a reviewed-program change; the earlier deployment authorization covered the already reviewed image only. Local minimum development is allowed by the new instruction, but production publication/review of a changed program must have its concrete change scope approved before external execution. No unsupported transport, manual double-maintenance fallback or automatic-sync promise is introduced.

## Status

- Single-entry upload: existing MarketClaw path retained; official managed-copy route verified in documentation only, not implemented/executed.
- Single-entry update/disable: not connected to DataZone; no successful test claimed.
- Real acceptance: pending Hunyuan capability approval, required narrowly scoped app/enterprise permissions, copy binding and explicit consented test identities. Earlier Hunyuan empty-input debug hallucination remains unresolved and cannot count as a pass.
- Owner actions: authorize only necessary tenant-specific DataZone knowledge-set/conversation access when exact scope can be limited; identify consented employee/contact; approve any changed application/program release after local acceptance. No request for enterprise to upload/maintain documents at Tencent.
- DEVIATION_STATUS=NONE_IN_APPROACH; IMPLEMENTATION_STATUS=INCOMPLETE. DATABASE_CHANGE=NONE; PRODUCTION_CHANGED=false.

## Related records

- 2026-10-12-datazone-authorized-activation.md: authoritative existing program deployment, pending model, wrong-tenant access corrected, and current target KB/permission gaps.
- 2026-10-12-marketclaw-v1415-release.md: production Ark/FAQ baseline retained.
- 2026-10-11-wecom-datazone-v1410-closure.md: existing program/API boundaries; fixed KB-only baseline must not be confused with synchronization.

## Implementation follow-up — latest status (2026-10-12)

The earlier not-implemented status above describes the preceding feasibility check and is superseded by this section. Local single-entry runtime-copy implementation is now complete on `codex/knowledge-single-entry`, based on v1.4.15. No production, approved image or formal tag changed.

Initial import, answer update, disable, failed upload, concurrent edit, cache invalidation and cross-tenant refusal passed isolated tests through existing API handlers plus the actual Python reconcile implementation with SDK doubles. Python: 19 passed; Node protocol/current-conversation: 22 passed; lifecycle integration and TypeScript: passed. No official ingestion/model/browser/real-chat pass is claimed.

Full CHANGE_SCOPE, evidence, limits, approval conditions and rollback notes: [local acceptance](../acceptance/2026-10-12-datazone-knowledge-local.md). DATABASE_CHANGE=NONE. A restricted SDK management ability is necessary because the reviewed adapter exposes no knowledge management route; changed program requires Tencent review before replacement. Enterprise upload/edit/disable remains the single maintenance entry. Synchronization is performed before the next DataZone reply request, not in the background upon saving.

Remaining: approve the concrete changed application/adapter scope, verify scoped knowledge permission and SDK in Tencent, complete changed-program review and the existing model review, then existing-browser lifecycle acceptance and explicitly consented fresh-message acceptance. No duplicate enterprise content upload. DEVIATION_STATUS=NONE; IMPLEMENTATION_STATUS=LOCAL_VERIFIED; REAL_DATAZONE_ACCEPTANCE=PENDING.

### Related Versions
- v1.4.15: current production and Ark retrieval baseline retained; no release this turn.
- v1.4.14/v1.4.13: prior FAQ/source accuracy fixes retained, no prompt or knowledge parsing rewrite.
- DataZone v1.4.10 closure and authorized activation: existing SDK program/review boundary and pending permissions/model are reused rather than recreated.
