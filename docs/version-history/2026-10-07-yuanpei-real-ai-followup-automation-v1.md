# YUANPEI_REAL_AI_FOLLOWUP_AUTOMATION_V1

- Date: 2026-10-07
- Status: `LOCAL_REAL_BROWSER_AND_REAL_ARK_PASS_PENDING_OWNER_RETEST`
- Enterprise: 原配精材
- Execution scope: `YUANPEI_TENANT_ONLY`
- Baseline commit: `b39e1a0157b6938d62d0bfa95abcdec4d1c370a2`
- Production deploy permission: `NONE`

## Objective and stopping condition

在既有本地隔离验收环境中完成四项收口：智能回复直接回答且客户话术与内部判断结构隔离；有会话上下文时自动形成一次待确认跟进草稿；参谋部下一步结合客户最新问题给出具体动作；AI 用量在同一页面切换今日、最近 7 个自然日和本月。完成真实 Ark 与真实浏览器回归后停止，等待负责人验收。

非目标：不新增自定义角色，不改生产、企微、DataZone、其他租户、知识事实、数据库结构或范围守卫规则；不提交、不推送、不部署。

## Product result

- 智能回复 API 返回独立的 `customerReply`、`customerJudgment`、`nextAction`、`internalSummary` 与 `citations`；三档切换和复制只读取 `customerReply`。
- 真实 Ark 12 题全部得到与问题相关的直接回答；客户话术内部字段泄露、答非所问、编造事实和越权承诺均为 0。
- 抽取 6 题在浏览器中逐题点击简短、标准、详细，共验证 18 份客户可直接使用的话术；复制结果只含当前客户回复。
- 有会话上下文时进入跟进页自动整理一次，并按会话键在浏览器会话内复用；重新整理由用户显式触发。自动整理、重新整理和草稿编辑均不写正式记录。
- 无会话客户保留大输入框和“AI整理本次跟进”，真实浏览器完成输入、整理、确认保存闭环。
- 参谋部保留“当前判断 / 现在最应该干什么 / 为什么 / 怎么做”四块；“已有供应商”场景下一步明确围绕品质、交付、补单或服务的实际缺口。
- AI 服务与用量保持单页；今日、7 天、本月切换同步更新调用次数、输入 Token、输出 Token和最近成功调用，服务状态和模型信息不变。

## Change scope

本专项直接涉及：

- 智能回复结构与安全边界：`app/api/sales/analyze/route.ts`、`components/smart-reply-panel.tsx`、`components/wecom-sales-workspace.tsx`、`lib/ai/fast-sales-runtime.ts`、`lib/battle-store.ts`、`lib/internal-metadata-guard.ts`、`lib/knowledge/knowledge-mvp.ts`、`lib/smart-reply.ts`。
- 跟进自动草稿：`app/api/customers/[id]/followups/draft/route.ts`、`components/customer-operations/customer-manual-followup-form.tsx`、`lib/sales/followup-draft.ts`、`lib/customer-operations.ts`。
- AI 用量单页：`app/api/admin/ai/usage/route.ts`、`components/admin/ai-operations-panel.tsx`。
- 验收契约：`scripts/fast-sales-mode-acceptance.js`、`scripts/fast-sales-live-acceptance.js`、`scripts/customer-operations-acceptance.js`、`scripts/ai-operations-acceptance.js`、`scripts/yuanpei-sales-ia-acceptance.js`、`scripts/admin-console-acceptance.js`。

工作区中更早存在的企业后台、知识资产、历史验收记录和连接调试资产未作为本专项新增范围处理，也未修改历史证据以制造通过结果。

## Database change

- Schema/migration: `NONE`
- Database scope: `LOCAL_ONLY_ISOLATED`
- Production database: `UNCHANGED`
- 有上下文正式边界证据：Followup `0 -> 0`、BattleRecord `0 -> 0`（自动草稿及重新整理后）；显式保存后分别为 `1` 和 `1`，且相互关联。
- 无上下文临时客户完成同样的 `0/0 -> 1/1` 验证后，精确清理该任务创建的客户及其一条 Followup 和一条 BattleRecord；残留为 0。
- 保留一条有上下文的正式本地验收记录，供负责人查看；隔离库仍只有一个企业、其他租户为 0、正式导入知识为 29 条。

## Verification evidence

- Real Ark target set: `12/12 PASS`; rules fallback inactive.
- Three-level browser sample: `6/6 questions`, `18/18 customer-only replies`.
- Follow-up auto draft, session deduplication, regenerate, explicit save and no-context manual input: `PASS`.
- Advisor four-block structure and action specificity: `PASS`.
- AI usage periods: `TODAY / 7D / MONTH PASS_SINGLE_PAGE`; current observed counts were all 66 because all retained usage records are dated today.
- TypeScript: `npx tsc --noEmit` passed.
- Contract suites: Fast Sales, customer operations, AI operations, sales information architecture, knowledge assets, unified account and enterprise connection view passed.
- Tenant isolation database regression: two temporary tenant fixtures, cross-tenant leakage `0`, cleanup residual `0`.
- Secret scan of the current diff: `0` matches; no credential value was written to source, documentation or Git.

## Scope guard and security

- Existing release-guard conflict remains attributable to historical tracked version records already present before this专项.
- `PREEXISTING_SCOPE_GUARD_BLOCKER=YES`.
- `NEW_SCOPE_VIOLATION_THIS_ROUND=NO`.
- Classification: `NON_PRODUCT_RELEASE_GUARD_BLOCKER_PREEXISTING`; it is not a current product P0.
- Production, WeCom, DataZone and other-tenant writes: `NO`.

## Rollback and owner acceptance

No production rollback is required. Local code rollback is the scoped diff against the baseline commit. The existing isolated acceptance service remains available at `http://127.0.0.1:3224/`.

`OWNER_ACCEPTANCE_REQUIRED=YES`  
`FINAL_STATUS=PASS_YUANPEI_REAL_AI_AND_FOLLOWUP_AUTOMATION_READY_FOR_OWNER_RETEST`

## Related Versions

- `YUANPEI_ENTERPRISE_ADMIN_SALES_LOOP_V1`: supplies the existing isolated database, fixed acceptance identities and formal follow-up transaction boundary.
- `YUANPEI_SALES_INFORMATION_ARCHITECTURE_V1`: supplies the six-part smart reply order, advisor four-block layout and knowledge/weapon presentation baseline.
- `YUANPEI_OWNER_CONFIRMED_KNOWLEDGE_CLOSEOUT_V1` and `YUANPEI_YF01_YF11_BUSINESS_KNOWLEDGE_V1`: supply the 29 formal knowledge records used by the real Ark answers.
- `ENTERPRISE_AI_OPERATIONS_V1`: supplies the tenant-scoped real provider usage ledger reused by the three period tabs.
- `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`: supplies the explicit-save Followup/BattleRecord semantics preserved here.
- `UNIFIED_ACCOUNT_V132`: supplies the existing administrator and sales system roles; custom role RBAC remains deferred.
