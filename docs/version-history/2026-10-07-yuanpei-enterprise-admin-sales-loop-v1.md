# YUANPEI_ENTERPRISE_ADMIN_SALES_LOOP_V1

- Date: 2026-10-07
- Status: `LOCAL_REAL_BROWSER_AND_REAL_ARK_PASS_PENDING_OWNER_RETEST`
- Enterprise: 原配精材
- Execution scope: `YUANPEI_TENANT_ONLY`
- Baseline commit: `b39e1a0157b6938d62d0bfa95abcdec4d1c370a2`
- Production deploy permission: `NONE`

## Objective and stopping condition

在既有本地隔离验收环境中收口企业管理员与销售闭环：成员管理、面向企业用户的 AI 服务与用量、诚实的企业微信连接状态，以及“AI 草稿不落库、人工确认后正式保存”的跟进闭环。完成真实浏览器、真实 Ark 与租户隔离验证后停止，等待负责人亲自验收。

非目标：不修改生产、企微或其他企业；不创建自定义 RBAC；不新增收费能力；不自动发送消息；不推送、部署或改动范围守卫规则。

## Product result

- 成员管理支持新增、编辑姓名与账号、管理员/销售两种现有系统角色切换、停用/恢复、密码重置和安全删除。
- 有业务历史的成员只能停用；从未使用且无业务历史的成员才可删除；最后一个有效管理员受到保护。
- `CUSTOM_ROLE_CAPABILITY=NOT_SUPPORTED_CURRENT_MODEL`，未伪造自定义角色能力。
- “AI 服务与用量”只展示企业用户可理解的服务状态、模型、用途与真实调用数据；不展示密钥、端点或伪造费用。
- 本地“企业微信连接”诚实显示未连接，只提供状态、影响和后续流程，不暴露技术配置字段，也未调用企微或 DataZone。
- 跟进整理先生成浏览器内可编辑草稿；生成草稿不写入 Followup/BattleRecord，点击“保存跟进记录”后才原子写入正式记录并更新客户阶段、下一步动作和计划时间。
- Ark 不可用时保留人工整理与保存路径；本轮真实 Ark 已可用，未启用规则降级。

## Change scope

本轮直接修改或新增：

- 企业管理页面和 API：`app/admin/members/page.tsx`、`app/admin/wecom-toolbar/page.tsx`、`app/api/admin/ai/status/route.ts`、`app/api/admin/route.ts`。
- 销售跟进：`app/api/customers/[id]/followups/draft/route.ts`、`app/api/sales/analyze/route.ts`、`components/customer-operations/customer-manual-followup-form.tsx`、`lib/customer-operations.ts`、`lib/sales/followup-draft.ts`。
- 管理组件：`components/admin/admin-shell.tsx`、`components/admin/ai-operations-panel.tsx`、`components/admin/wecom-toolbar-configuration.tsx`。
- 隔离验收与契约：`scripts/ai-operations-acceptance.js`、`scripts/customer-operations-acceptance.js`、`scripts/wecom-toolbar-configuration.test.js`、`scripts/yuanpei-enterprise-admin-sales-loop-acceptance.js`、`scripts/yuanpei-round2-product-acceptance.js`、`package.json`。
- 销售工作区仅修正本地验收调用真实配置提供方的开关；既有原配精材销售端信息架构改动保持不丢失。

工作区中既有的知识资产、销售端信息架构及企微 DataZone 调试文件没有被当成本轮新增范围处理。本轮未创建 Git 提交，避免把既有未提交资产混入候选提交。

## Database change

- Schema/migration: `NONE`
- Production database: `UNCHANGED`
- Local database scope: `LOCAL_ONLY_ISOLATED` at the existing acceptance service.
- Test member/customer/followup records: cleaned after acceptance.
- Retained acceptance evidence: 13 real local `AiUsageEvent` records.
- Post-cleanup audit: one enterprise, zero other tenants, zero temporary members, zero temporary followup customers, zero acceptance formal followups, zero acceptance battle records, 29 active knowledge records.

## Verification evidence

- Real browser enterprise-admin/sales-loop acceptance: `PASS`.
- Member create/edit/role/disable/restore/reset/safe-delete/history-delete-block/last-admin protection: `PASS`.
- AI admin human-readable/no-secret contract: `PASS`.
- Real Ark model: `doubao-seed-2-0-lite-260215`; six representative sales questions returned `STANDARD`, each with 2–3 citations; rules fallback inactive.
- Follow-up draft counts before/after draft: Followup `0 -> 0`, BattleRecord `0 -> 0`; after explicit save: Followup `1`, BattleRecord `1`.
- 原配精材销售端真实浏览器复验：智能回复三档、首屏顺序、参谋部四块、武器诚实空态、知识查看/编辑大区域与中文标签、租户隔离均 `PASS`；内部泄露计数 `0`，伪造案例计数 `0`。
- TypeScript: `npx tsc --noEmit` passed.
- Contract/regression suites passed: unified account, customer operations, AI operations, enterprise WeCom view, sales IA, current conversation P0, WeCom sales P0, knowledge assets, today battle, scope-guard regression.
- Known stale assertion: `test:smart-reply-v131` still expects the historical DataZone blocked state while the current code reports `READY_WITH_DATAZONE`; it predates this round and was not changed to manufacture a pass.

## Scope guard and security

- Actual `npm run lint` remains blocked by four pre-existing tracked version records containing `nginx`.
- `PREEXISTING_SCOPE_GUARD_BLOCKER=YES`.
- `NEW_SCOPE_VIOLATION_THIS_ROUND=NO`.
- Classification: `NON_PRODUCT_RELEASE_GUARD_BLOCKER_PREEXISTING`; not a current product P0.
- No credential value is stored in the changed source, browser response, acceptance output, runtime logs, or this record.
- Production, WeCom, DataZone and other-tenant writes: `NO`.

## Rollback and owner acceptance

No production rollback is required because production was not changed. Local code rollback is the scoped diff against the baseline commit; local acceptance data created by the browser test was already removed. The isolated acceptance service remains available for owner retest at `http://127.0.0.1:3224/`.

`OWNER_ACCEPTANCE_REQUIRED=YES`  
`FINAL_STATUS=PASS_YUANPEI_ENTERPRISE_ADMIN_AND_SALES_LOOP_READY_FOR_OWNER_RETEST`

## Related Versions

- `YUANPEI_SALES_INFORMATION_ARCHITECTURE_V1`: supplies the sales-side information architecture and browser acceptance baseline reused here.
- `YUANPEI_MANUAL_ACCEPTANCE_ROUND2_V1`: supplies the existing isolated tenant, database, accounts and manual acceptance environment.
- `YUANPEI_OWNER_CONFIRMED_KNOWLEDGE_CLOSEOUT_V1`: supplies the 29 active, owner-confirmed knowledge baseline used by real Ark answers.
- `ADMIN_UI_PRODUCTIZATION_ROUND2_V126`: supplies the established enterprise-admin productization conventions.
- `ENTERPRISE_AI_OPERATIONS_V1`: supplies the existing AI operations and usage model refined into the human-readable enterprise page.
- `WECOM_TOOLBAR_CONFIGURATION_HELPER_V1`: distinguishes the retained platform helper from the new enterprise-facing honest connection overview.
- `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125` and `CUSTOMER_ADVICE_ACTION_CYCLE_V129`: supply the formal follow-up/BattleRecord semantics preserved by the explicit-save boundary.
- `UNIFIED_ACCOUNT_V132`: supplies the current system role and unified-account constraints; this round intentionally does not invent custom RBAC.
- `SMART_REPLY_V131`: supplies the configured production LLM provider contract reused by the isolated local runtime.
