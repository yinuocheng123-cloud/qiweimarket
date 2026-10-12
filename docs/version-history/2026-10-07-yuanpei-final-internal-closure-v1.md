# YUANPEI_FINAL_INTERNAL_CLOSURE_V1

- Date: 2026-10-07
- Status: `PASS_YUANPEI_FINAL_INTERNAL_CLOSURE_READY_FOR_OWNER_SIGNOFF`
- Enterprise: 原配精材
- Execution scope: `YUANPEI_TENANT_ONLY`
- Baseline commit: `b39e1a0157b6938d62d0bfa95abcdec4d1c370a2`
- Production deploy permission: `NONE`

## Objective and stopping condition

在现有本地隔离验收环境中完成最后四项收口：智能回复整条会话只绑定一个当前问题与分析会话；有有效会话上下文时跟进页自动形成一次待确认草稿并只在显式保存后写正式记录；参谋部始终回答当前问题并给出具体业务动作；AI 用量三个周期的时间保持单行显示。完成真实浏览器、真实 Ark、隔离数据库和静态回归后停止，等待负责人签字验收。

非目标：不新增功能或角色，不重做界面，不改知识事实、数据库结构、范围守卫、生产、企微、DataZone 或其他租户；不提交、不推送、不部署。

## Product result

- 每次智能回复请求都生成或接受唯一 `analysisSessionId`；主问题、三档回复、客户判断、意图、核心问题、下一步、引用、推荐资料和参谋部均绑定同一会话标识。
- 新问题提交时立即清除旧结果；旧请求延迟返回也不能覆盖较新的问题。四个连续问题产生四个独立会话，页面内所有绑定均一致。
- 四题逐一验证简短、标准、详细，共 12 份客户话术；内部字段泄露、跨题污染、编造和越权承诺均为 0，回复均先直接回答当前问题。
- 有有效当前会话时，进入跟进页自动整理一次；刷新恢复既有草稿不重复调用，显式“重新整理”可再次生成。自动草稿和重新整理均不写 Followup/BattleRecord，只有“保存跟进记录”才各新增 1 条。
- 参谋部与当前智能回复使用同一会话标识；交期、既有供应商、二次烘干、价格四类问题均保持当前问题语义，空泛模板动作计数为 0。
- AI 用量页面的今日、最近 7 天和本月三个周期均通过真实浏览器切换，时间字段计算样式为 `white-space: nowrap`，现有布局与交互未重做。

## Change scope

本专项的直接变更文件：

- 会话一致性：`app/api/sales/analyze/route.ts`、`components/smart-reply-panel.tsx`、`components/wecom-sales-workspace.tsx`。
- 跟进草稿一致性：`components/customer-operations/customer-manual-followup-form.tsx`。
- 当前问题具体动作：`lib/battle-store.ts`。
- AI 用量时间单行：`components/admin/ai-operations-panel.tsx`、`app/admin/admin.css`。
- 验收契约：`scripts/yuanpei-final-closure-acceptance.js`、`scripts/yuanpei-final-browser-acceptance.js`、`scripts/fast-sales-mode-acceptance.js`、`scripts/customer-operations-acceptance.js`、`package.json`。
- 版本记录：本文件与 `docs/version-history/INDEX.md`。

工作区中其余更早存在的未提交修改和验收资产未作为本专项新增范围处理，也未删除、覆盖或改写历史证据。

## Database change

- Schema/migration: `NONE`
- Database scope: `LOCAL_ONLY_ISOLATED`
- Database endpoint observed by the application: loopback `127.0.0.1:55451`, database `marketclaw_yuanpei_manual`
- Production database write connection: `NO`
- Formal write boundary: Followup `0 -> 0 -> 1`; BattleRecord `0 -> 0 -> 1`（验收前、自动草稿后、显式保存后）。
- Final isolated inventory: enterprise `1`, other tenant `0`, users `2`, active knowledge sources `29`, temporary tenant residual `0`。
- 为负责人保留本轮显式保存的一条本地验收跟进及其 BattleRecord；未清理现有验收企业、账号或知识数据。

## Verification evidence

- Real-browser smart reply: 4 sequential current questions, 4 unique session IDs, all bound elements aligned; stale overwrite `0`, cross-question contamination `0`.
- Three-level browser regression: `12/12 PASS`; internal leak `0`, fabrication `0`, unauthorized promise `0`.
- Deterministic delayed-response browser test: newer B remained visible after delayed A returned; `PASS`.
- Follow-up browser flow: automatic once per session, refresh reuse, explicit regenerate and explicit save all `PASS`; no formal write before save.
- Advisor alignment: all tested questions aligned to current session; template-language count `0`.
- AI usage browser flow: `TODAY / 7D / MONTH PASS`; all visible timestamp elements single-line.
- Validated real Ark cases: `8/8 PASS`（4 visible questions, 2 delayed-race calls, automatic draft, explicit regenerate）；rule fallback inactive for accepted results.
- `npx tsc --noEmit`: `PASS`.
- Contract suites: final closure, Fast Sales, sales information architecture, customer operations, AI operations and unified account: `PASS`.
- Tenant isolation database regression: two temporary tenant fixtures, cross-tenant leakage `0`, cleanup residual `0`.
- Secret checks: current diff and runtime log matches `0`; no credential value was written to source, documentation or Git.

## Why this passes

四个指定问题都通过了真实 UI 操作与真实服务调用，并有确定性的旧响应竞态验证。正式跟进写入边界由隔离数据库前后计数证明，AI 用量三个周期由浏览器实际切换和计算样式证明。产品 P0/P1 均为 0，且没有任何生产、企微或其他租户变更，因此达到内部收口标准；负责人验收仍是最终签字条件。

## Risks and open items

- `OWNER_ACCEPTANCE_REQUIRED=YES`；当前通过不能替代负责人亲自验收。
- 工作区存在本专项开始前的其他未提交修改与历史验收资产，后续若进入发布流程，必须重新做精确变更范围审计。
- 既有历史版本记录导致的范围守卫阻塞属于先存的非产品发布阻塞；本专项没有新增该类范围违规，也未修改守卫或历史记录以规避它。

## Rollback and recovery

生产未改变，无生产回滚动作。若需撤销本专项，只回退上述直接变更文件相对于基线提交的专项差异；不得覆盖工作区其他既有修改。本地隔离验收服务继续保留在 `http://127.0.0.1:3224/`，供负责人复验。

## Version Context Retrieval

本专项实际读取并采用了以下原始版本记录，而非只依赖索引摘要：

- `YUANPEI_REAL_AI_FOLLOWUP_AUTOMATION_V1`：沿用真实 Ark、自动草稿、显式保存和三周期 AI 用量基线，并进一步补齐会话唯一标识与竞态隔离。
- `YUANPEI_ENTERPRISE_ADMIN_SALES_LOOP_V1`：沿用隔离数据库、固定验收身份、企业管理员与销售闭环边界。
- `YUANPEI_SALES_INFORMATION_ARCHITECTURE_V1`：保持智能回复六层顺序、三档话术和参谋部四块结构，不重做 UI。
- `WECOM_SALES_P0`：继续使用“旧异步结果不得覆盖当前输入”的并发验收原则。
- `SMART_REPLY_V131`：保持一次结果下客户回复、判断、引用和推荐资料的既有产品边界。
- `ENTERPRISE_AI_OPERATIONS_V1`：复用租户范围内真实用量账本与现有三个周期，不修改统计模型。
- `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`：保持 Followup/BattleRecord 仅在人工确认保存后正式写入的事务语义。

## Related Versions

- `YUANPEI_REAL_AI_FOLLOWUP_AUTOMATION_V1`: 本专项的直接功能基线。
- `YUANPEI_ENTERPRISE_ADMIN_SALES_LOOP_V1`: 隔离环境、身份和正式写入边界基线。
- `YUANPEI_SALES_INFORMATION_ARCHITECTURE_V1`: 销售端信息架构与展示顺序基线。
- `SMART_REPLY_V131`: 智能回复产品语义基线。
- `ENTERPRISE_AI_OPERATIONS_V1`: AI 用量与服务状态基线。
- `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`: 正式跟进事务基线。

`OWNER_ACCEPTANCE_REQUIRED=YES`  
`FINAL_STATUS=PASS_YUANPEI_FINAL_INTERNAL_CLOSURE_READY_FOR_OWNER_SIGNOFF`
