# WECOM_MOBILE_CONVERSATION_AUDIT_V1

- Date: 2026-10-10, observations before 19:47 Asia/Shanghai
- Author: Codex, at owner's request
- Status: READ_ONLY_AUDIT_AND_PROPOSAL_PENDING_CONFIRMATION
- Runtime baseline: v1.4.9 / e4c576ff2441af3ec661ef214d2cb3c7d88eaeca; current app image prefix 07d8c309f882, healthy at read-only observation.
- Objective: make the real current-customer reply flow truthful, short and safe. Audit before implementation. No deployment approval is requested or inferred.
- Allowed: relevant code/history/official documentation, production configuration-presence checks, tenant-scoped aggregate SELECTs, redacted log counts and two official read-only permission queries.
- Excluded: production/configuration changes, data writes, authorization/CorpID/member repairs, purchases, model jobs, native message sending, fake chat results and unrelated features.
- Stop: deliver root cause, capability gaps, proposed scope and acceptance design. Real phone draft behavior remains BLOCKED_OWNER_ACCEPTANCE_MISSING; do not label it supported.

## Actual phone outcome reported by owner

- v1.4.9 password-free login: PASS, owner-reported real WeCom phone result.
- Correct enterprise and current customer: PASS, owner-reported.
- Reading the real question “精配料是什么？”: FAIL / not available in the page.
- Phone four-module repetition and excessive scrolling: owner-reported usability issue.
- This does not prove every separate entry, automatic message retrieval, native draft insertion or message sending has passed.

## Evidence and root cause

1. Current production environment reports **false** for presence of WECOM_DATAZONE_PROGRAM_ID, PRIVATE_KEYS_JSON, PRIVATE_KEY, PUBLIC_KEY_VERSION, MODEL_ABILITY_ID, MODEL_ID and KNOWLEDGE_BASE_ID (all with the WECOM_DATAZONE_ prefix). Values and secrets were not printed. Program ID and a usable versioned key are required by the current implementation; model/knowledge settings have differing optional/default semantics, so absence of every variable is not itself an independent blocker.
2. Official `POST /cgi-bin/agent/get_permissions` returned errcode 0 and **zero datazone:* permissions** for the existing formal Yuanpei authorization. Official `POST /cgi-bin/chatdata/get_corp_auth_info` returned **48002**. This is evidence of unavailable effective DataZone permission, not proof that earlier OAuth/base/contact license repairs failed. No binding, authorization or license mutation was performed.
3. Formal Yuanpei SELECT-only counts: WecomDataZoneNotification=0, WecomSmartReplyResult=0, WecomSmartReplySendAttempt=0; knowledge count remains 29. No message bodies or encrypted credentials were output. The server has no retained proof of a successful zone notification, analysis or send for this tenant.
4. Current-release application logs contain four OAuth callback/identity/page-accepted sequences and zero matching DataZone diagnostic lines. Counts alone do not identify the owner, prove all four entries, or prove no upstream call ever occurred: detailed DataZone request logging is absent.
5. `currentConversationReply` looks for a pending notification younger than 10 minutes. With none and no previous result it returns WAITING_FOR_CUSTOMER_MESSAGE / autoChatReadStatus=READY **before** checking program/key configuration or effective DataZone permission. The UI then claims that messages are automatically read and new messages automatically analyzed. This masks an unconnected channel as “no new messages.”
6. In the frontend, WAITING returns from the analysis loop. The 2.5-second timer probes customer identity, not new conversation content. For an unchanged customer, the reply-loading effect does not automatically restart. Thus the “new messages will be automatically analyzed” text is also unsupported by that waiting-state lifecycle.

Conclusion: login/customer context is now working; the independent conversation-data path is not connected in production and lacks effective DataZone permission. UI status handling conceals those prerequisites. Which provider-console step (program review/binding, enterprise secondary authorization, public-key setup, event subscription or conversation scope) is missing cannot be inferred solely from 48002. No authenticated provider-console session was available in this audit; uploaded artifact history is not deployment/review evidence.

## Present capabilities versus prerequisites

| Capability | Observed / implemented state | Boundary |
| --- | --- | --- |
| OAuth enterprise/member | Owner confirms real phone success | Preserve existing identity/tenant/role checks |
| Current external customer ID | Owner confirms; JS-SDK getCurExternalContact | Returns an ID, not chat history or message text |
| Raw message body | Not obtained; ordinary MarketClaw backend must not extract it through DataZone | Use official display component if original text display is separately required/authorized; current program deliberately does not enable it |
| Message IDs / protected key materials | Adapter implemented, no production notification evidence | Effective DataZone authorization, reviewed/bound program and keys/events needed |
| Desensitized analysis / reply suggestion | Program protocol exists, production result count 0 | Domain-contained model job, permitted reviewed output and real end-to-end acceptance required |
| Message summary | No dedicated summary-model call in this flow; judgment is not a transcript | Do not claim raw message/summary retrieval; only permitted sanitized results may leave domain |
| Native chat input draft | No documented supported method found in reviewed JS-SDK/API surface | sendChatMessage is a send method, not a draft API; phone behavior untested |
| Knowledge-grounded answer | Manual path has citations; current DataZone output has only five strings and no citations | Must close protocol/retrieval/source-validation gap before claiming sourced automatic reply |
| Arsenal sharing | Current cards open materials or copy scripts | Do not call these actions native share or customer receipt |

Official public docs read directly on 2026-10-10 (web reader could not open the site; HTTPS retrieval succeeded; no security bypass):

- [Current customer ID](https://developer.work.weixin.qq.com/document/path/100746).
- [Send to current conversation](https://developer.work.weixin.qq.com/document/path/100749): sends messages; enterChat means entering the conversation **after sending**. No draft-only parameter is documented. The installed official @wecom/jssdk type contract agrees.
- [Open personal chat schema](https://developer.work.weixin.qq.com/document/path/94345): desktop/internal-member scope; not a mobile external-customer text-draft alternative.
- [Zone overview and domain boundary](https://developer.work.weixin.qq.com/document/path/99864).
- [Zone onboarding](https://developer.work.weixin.qq.com/document/path/99866): program, application binding, enterprise secondary authorization, conversation activation, per-enterprise key and events are distinct steps.
- [Effective app permissions](https://developer.work.weixin.qq.com/document/path/99052) and [zone authorization details](https://developer.work.weixin.qq.com/document/path/100244).
- [General model](https://developer.work.weixin.qq.com/document/path/100289) and [FAQ](https://developer.work.weixin.qq.com/document/path/100142).

Use detailed per-application permission/model contracts rather than the onboarding overview's contradictory shorthand about model application types. Current actual effective permissions are absent, so no model availability is asserted here.

## Additional in-scope contract gaps to resolve before implementation acceptance

- `businessFragments` selects the latest six knowledge items, not topic-relevant retrieval across all 29. A read-only search of currently eligible knowledge (active/published/imported) found no name/body containing “精配料”. This proves no exact-term match, not that no synonym or offline source exists. Do not invent its definition or silently substitute another product term. Approved authoritative source/definition is needed to pass that business question.
- The current zone model request sends top-level `retrieved_knowledge_list`; the local prompt uses `{retrieved_knowledge_list}`. The current official general-model contract documents fragments under `doc_retrieval_params` and `{doc_fragments}` (or authorized knowledge-set `{knowledge}`). Current code does not match that documented contract. The appropriate permitted path must be verified with the actual reviewed model ability; do not add document permissions unnecessarily or assume knowledge reaches the model.
- DataZone analysis validation accepts only intent_label, judgment, recommended_reply, next_action, risk. It has no source references. Merely passing fragments does not establish citations. Validate returned source references server-side against this tenant's exact approved fragments and version before exposing a source link.
- The notification is claimed at enterprise level and marked ignored if this current customer is not in the bounded first batch; the zone event is removed when selected messages exist. Another customer's event/batch and `has_more` can be lost from this flow. No such production loss is proven (zero notifications), but the current-customer design needs cross-customer event and delayed-open regression before connection.
- Analysis cache/result selection is enterprise+customer, without current employee binding; future multi-employee use must not reuse one employee's conversation-derived result for another employee merely sharing the customer. Tests must cover this boundary alongside cross-tenant isolation.
- Existing UI resets visible customer context and uses revision checks on context changes. Preserve these; add async-generation and foreground-switch cases, not only initial identification.
- Existing native sending has context checks and server idempotency, but timeout can be classified as failed and reclaimed for retry even if the native client already sent. A timeout must be UNKNOWN, never automatic retry. Draft insertion (if an official method is later verified) must never be recorded as SENT.

## Proposed mobile information architecture (not implemented)

Shared header: compact current customer + stage; enterprise/employee details folded. Keep four independent OAuth destinations. Do not repeat next action/time in every header; loading or uncertain identity hides prior customer's details and disables actions immediately.

| Module | Primary content | Remove / fold |
| --- | --- | --- |
| 智能回复 | Truthful current-message/analysis status → editable answer → actual knowledge source → one safe primary action | Remove customer judgment, next-action block, duplicate reasons and full material list; source detail is expandable |
| 参谋部 | Brief customer judgment + exactly one priority action | Remove separate 为什么/怎么做 blocks and repeated reply/material cards; optional evidence under one disclosure |
| 武器库 | Applicable existing material, relevance and genuine available share/open action | Collapse full catalog and filters; no duplicated next action or generic customer judgment |
| 跟进记录 | Human-confirmed actual communication, outcome and next follow-up time; compact recent history | No automatic draft-to-fact conversion, no repeated AI analysis or multiple default-expanded histories |

Use the existing confirmed names without changing stable keys: 建立连接 → 需求洞察 → 价值认同 → 方案交流 → 试单验证 → 深度合作 → 长期经营. Stage displays and suggestions must use the same tenant configuration; never automatically change a formal customer's stage.

Readiness/error states must distinguish: (1) program not connected/configuration missing; (2) enterprise/effective data permission absent or expired; (3) current entry/message/model capability unsupported; (4) channel verified healthy but no eligible message in the bounded window; (5) processing/key/protocol failure; and (6) state unknown awaiting verification. Do not turn all failures into no messages, and do not expose secrets in diagnostics.

## “一键带入会话” feasibility and phone test gate

The requested contract is **one tap puts editable text in the correct native input, zero messages sent until the salesperson taps the native send control**. Official sendChatMessage does not promise this. Changing enterChat or relabelling the existing confirm-send button is rejected. A native confirmation sheet, even if observed, is not necessarily an editable input draft and does not satisfy this contract.

No real phone API behavior test was performed in this audit. The available tools do not control the owner's phone, and invoking an interface documented as sending in a real customer chat would violate the no-unconfirmed-send boundary. Do not use desktop browser mocks as evidence.

Before selecting an implementation:

1. Obtain documented support for an actual draft-only API/parameter from the official vendor, including entry and client-version support; no unofficial schemes or clipboard injection.
2. If investigating sendChatMessage actual UI, use a separately approved non-production test page and consenting test contact, with an explicit warning that it may really send. Do not invoke it against the formal customer. Test each supported phone platform/version; do not promise a non-sending probe.
3. Observe whether text is editable, whether a bubble/recipient receipt exists before native Send, whether cancel/back sends anything, and the relationship of callbacks to actual send. Record real observations, not simulated API success.
4. If draft-only behavior is not officially supported, mark feature NOT_FEASIBLE_WITH_VERIFIED_API and stop. Present “复制回复” or explicitly labelled “人工确认发送” only as alternative user choices, not as equivalent implementation or silent fallback. No production button is renamed in this audit.

## Proposed modification scope after confirmation

- Existing files only where needed: `components/smart-reply-panel.tsx`, `components/wecom-sales-workspace.tsx`, its CSS, `lib/sales/wecom-context-client.ts`, current-conversation reply/client/notification handlers and the existing isolated `integrations/wecom-datazone` adapter/model contract; corresponding focused tests and original master SOP.
- No new four-page implementation; no OAuth, CorpID/member migration, base-license redo, unrelated refactor, external model upload of original messages or shared Nginx/service changes.
- External program binding/authorization/key/event configuration is a separate explicit permission step after program/ability evidence is available. This audit authorizes none of those writes, purchases or uploads.
- Database change proposal is **not finalized**: preserving employee-level result scope may require an additive field/index; submit exact schema/rollback impact separately before implementation. No automatic backfill or deletion. UI refinement alone needs no migration.

## Verifiable acceptance design

| Test | Passing evidence | Current result |
| --- | --- | --- |
| Real entry login and customer | Owner real WeCom operation, correct enterprise/member/customer, no password | Owner confirms PASS; no need to redo binding |
| Data channel prerequisites | Bound/reviewed program+abilities; effective permissions; eligible members/consent; per-tenant public key and event configuration | FAIL / incomplete; console binding not verified |
| Real question acquisition | Legitimate notification → exact employee/customer message ID → zone job → permitted sanitized result, timestamps correlated | NOT PASSED; zero retained notifications/results |
| Honest no-data/errors | Five distinct reasons + unknown; no automatic-read success before healthy-channel proof | Existing masking defect confirmed |
| “精配料是什么？” answer | Authorized source definition, valid actual reference/version, useful reply without fabricated enterprise facts | NOT PASSED; exact-term source absent and zone citations missing |
| Domain boundary | Original text not in normal backend/logs/external model; only approved outputs; official display component if needed | Design constraint; live chain unverified |
| Four modules | One priority action only; consistent same-customer/session inputs; source and material do not contradict | Proposed UI simplification awaiting approval |
| Switch A→B during pending response, foreground restore, out-of-order result | A data instantly hidden, stale response discarded, action rechecks native B; employee/tenant isolation verified | Focused new regression required |
| Native draft-only operation | One click populates editable input; recipient gets nothing until human native Send | BLOCKED: no verified API or phone evidence |
| Double-click, timeout, cancel, edited draft | No automatic sending/retry; UNKNOWN handled safely; no duplicate native send or fake SENT receipt | Required; current timeout retry risk identified |
| Business-data protection | No customer/stage/follow-up save without explicit human confirmation | Mandatory; audit made no writes |
| Small phone layout | 320/390px and keyboard: main answer/action easy to reach, source expandable, no repeated top sections or horizontal overflow | Design only, not a fabricated screenshot/browser pass |

Technical/synthetic tests may validate failure states and isolation but cannot satisfy real-message or phone-native acceptance. Stop the test if identity changes, authorization is absent, raw data would leave domain, or a send may occur without explicit human consent.

## CHANGE_SCOPE / DATABASE_CHANGE / release status for this audit

- Actual changes: local documentation only (this record, version index, existing v1.4.9 result addendum and original master SOP). No runtime code change, commit/push, build, production edit/restart, data mutation, authorization change or send.
- DATABASE_CHANGE=NONE. Existing 29 knowledge items, customers, members and backups untouched.
- PRODUCTION_DEPLOY_PERMISSION=NONE for any future patch. The previous v1.4.9 approval does not authorize this new proposal.
- Skill influence: frontend-ui-engineering guided content-first mobile layout and explicit empty/error states. No UI was built or claimed phone-validated.

## Related Versions / history actually read

- WECOM_ENTRY_RECOVERY_V149: latest runtime, preserve successful authentication; owner's new feedback supersedes pending login acceptance only.
- WECOM_TOOLBAR_OAUTH_V148: preserve signed four-target OAuth, completed authorization/member corrections and production data boundary.
- WECOM_TOOLBAR_LINKS_V147: preserve four independent entry cards/routes; no duplicate business pages.
- WECOM_DATAZONE_APPLICATION_ADAPTATION_V1 (2026-09-29): artifact readiness stopped before provider-console review/binding/enterprise authorization; cannot promote it to a live connection claim.
- WECOM_CURRENT_CONVERSATION_P0 (2026-10-05): domain-contained model and human-send design were never real-phone accepted; old confirm-send semantics do not satisfy new draft-only requirement.
- YUANPEI_STAGE_CONTEXT_RELEASE_PREP_V1 (2026-10-08): preserve confirmed seven stages and non-fabricating knowledge behavior; manual Ark tests are not DataZone acceptance.
- Read canonical stage configuration, current-conversation adapter/program/prompt, UI, SDK type contract and original master SOP directly. No unrelated historical/global audit.
