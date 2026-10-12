# YUANPEI_MANUAL_ACCEPTANCE_ROUND2_V1

- Date: 2026-10-06
- Status: LOCAL_REAL_BROWSER_ACCEPTANCE_PASS_CANDIDATE
- Scope: `YUANPEI_TENANT_ONLY`
- Production baseline: `v1.3.2`
- Production changed: `NO`

## Objective

Close only the six issues found in the second owner acceptance round: one knowledge maintenance page, a large knowledge editor, a clear manual-customer entry flow, a no-WeCom manual smart-reply mode, removal of historical false follow-up records, and exclusion of the internal acceptance customer from formal Today Battle ranking.

## Change Scope

- Knowledge UI: `/admin/knowledge` is the single maintenance page; the former documents URL redirects to it. Rows expose view, edit, lifecycle, and delete actions. The editor is a large modal and the existing create/upload flow is retained as “新增资料”.
- Customer entry: the entry is renamed “手工录入客户”; optional source is captured; a new customer starts at “建立连接” without invented need, risk, opportunity, obstacle, stakeholder, or next-action facts.
- Smart reply: no-WeCom customers receive a manual message input and copy-only result. Local acceptance requests use the existing deterministic rules-only path and do not call an external model.
- Follow-up semantics: suggestion-only legacy BattleRecords are hidden from formal activity/follow-up reads; generating recommendations still does not create a SalesFollowupDraft or BattleRecord.
- Acceptance data: the existing `internal_acceptance*` source marker excludes the synthetic customer from Today Battle and overview priority shortcuts.
- Tests: a dedicated browser acceptance covers the full scoped flow and the Today Battle contract now asserts the acceptance-customer exclusion.

## Database Change

- Schema/migration: `NONE`.
- Local isolated acceptance data only: deleted exactly 11 BattleRecords whose action matched `已生成建议|analysis-session:*` for `yuanpei-manual-acceptance-customer` in `marketclaw_yuanpei_manual`.
- Before delete: 11; after delete: 0.
- Production database: untouched.
- Other tenants: untouched.

## Acceptance Evidence

- HTTP: `http://127.0.0.1:3224/login` returned 200.
- Real browser: single knowledge page, 29 rows, four inline actions, editor width >=60vw, content editor >=45vh, edit/save/scroll retention, disable/retrieval exclusion/restore all passed.
- Manual customer: name-only creation passed; destination was the normal customer page; stage was “建立连接”; optional business facts remained empty; the task-created customer was removed after verification.
- Manual smart reply: entered “我现在有个急单，能不能三天交？” and generated three results through the existing customer + knowledge + risk chain. Result, judgment, citations, and copy-only semantics were visible.
- Formal record counts: SalesFollowupDraft 0 -> 0; BattleRecord 0 -> 0 after three generations.
- Test customer: absent from both Today Battle required customers and suggestions.
- Knowledge baseline after cleanup: 29 ACTIVE; the tested YF-06 record was restored byte-for-byte and ACTIVE.
- `npx tsc --noEmit`: pass.
- `test:today-battle`: pass, tenant-derived and bounded with zero AI batch calls.
- `test:current-conversation-p0`: 15/15 pass; real WeCom confirmation/send path remains present.
- `test:customer-operations`: pass.
- `test:smart-reply-v131`: not used as a release gate here; it reports the pre-existing live DataZone capability state (`READY_WITH_DATAZONE`) while its historical assertion expects `BLOCKED_PERMISSION`. DataZone is explicitly outside this task.

## Safety and Limits

- No Ark or other external AI invocation was used for this acceptance.
- Real external-model behavior remains pending separate scoped authorization.
- No production deployment, WeCom setting, DataZone change, knowledge-content edit, pending-detail completion, stage-model change, or Today Battle scoring change was made.
- The WeCom mode was contract-regressed but not claimed as a live enterprise-WeCom E2E pass.

## Rollback

Revert the single candidate commit. No migration rollback is required. The 11 removed local-only false records are intentionally invalid test pollution and are not part of production or an official rollback chain.

## Related Versions

- `YUANPEI_OWNER_CONFIRMED_KNOWLEDGE_CLOSEOUT_V1`: supplies the frozen 29 ACTIVE / 13 pending-detail knowledge baseline that this work must preserve.
- `TODAY_BATTLE_V130`: supplies the released Today Battle behavior; this work only excludes explicitly marked acceptance data and does not change scoring.
- `SMART_REPLY_V131`: supplies the existing customer/knowledge/reply and WeCom send boundaries reused by manual acceptance mode.
- `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`: supplies the existing Customer model and normal detail destination reused by manual entry.
- `ENTERPRISE_KNOWLEDGE_MVP_V1` and `ENTERPRISE_KNOWLEDGE_ASSETS_V1`: supply tenant-derived knowledge access, lifecycle, retrieval, and source models reused without migration.
