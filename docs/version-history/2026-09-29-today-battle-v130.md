# MarketClaw 今日作战 v1.3.0

## Metadata

- Version ID: `TODAY_BATTLE_V130`
- Date: `2026-09-29`
- Status: `PRODUCTION_RELEASED_ACCEPTED`
- Baseline: `v1.2.9` / `df3b209b64fb6f69bdab6d9108995f0a3a0f3ca9`
- Target: `v1.3.0`
- Author: `Codex`
- Result commit / PR / tag: `4a8fe3804cbb2b3c98bc0d52ece01b192c4c3d2c` / `#67` / `v1.3.0`
- Candidate image: `sha256:2e79b51fef520029b65feccef1a4597187d97a63de5c176afdbb629ea181f35c`

## Objective

只解决“今天先干哪个客户”：销售打开现有工作台后，直接看到 5—10 位最值得行动的可访问客户、明确优先档、可验证原因、当前问题、风险/机会、今天动作和既有客户闭环入口。空闲日显示“今天暂无必须处理的客户”并最多给出 3 位“建议关注”。

非目标保持冻结：不新增任务表、评分体系、KPI、CRM、工作流、企微改造、权限模型、客户字段、AI 批量扫描或自动执行。

## CHANGE_SCOPE

- `lib/today-battle.ts`：新增租户过滤、最多 100 位候选、每客户只随查询读取最新一条 BattleRecord 与建议状态的确定性排序；返回 5—10 位今日客户或最多 3 位建议关注，AI 调用固定为 0。
- `app/api/sales/today-battle/route.ts`：新增从服务端会话派生企业身份的 no-store 只读接口；不接受客户端企业 ID。
- `components/today-battle-board.tsx`、现有工作台及样式：在第一屏呈现三档优先级、短理由、动作和客户入口；支持显式刷新及窗口重新聚焦后刷新。
- `lib/battle-store.ts`：只在无客户上下文的根工作台把既有 BattleRecord 正文读取限制为最近 20 条；进入具体客户时保持原行为。
- `scripts/today-battle-acceptance.js`、`package.json`、CI/Release Gate：覆盖 A—H、空态、最新建议、刷新重排、租户过滤、无 N+1 和零 AI 批扫。
- 附带重构：无。
- 数据库、权限、企微、客户写入、建议生成、采用/执行事务、武器库及其他站点：未修改。

## DATABASE_CHANGE

- ADD / MODIFY / DELETE: none。
- Migration: not required；生产保持既有 23/23，不重复执行。
- 用户数据：今日作战查询只读；所有写入继续走 v1.2.9 的人工采用与执行事务。
- 回滚：应用切回 v1.2.9，无 schema 或数据恢复动作。

## Verification

- `npm run test:today-battle`: PASS；场景 A—H、5—10/空态最多 3、排序、解释、建议复用、完成后重排、租户边界、限量查询、AI 调用 0。
- `npm run test:customer-advice-cycle`: PASS。
- `npm run test:customer-ai-advice`: PASS；故障规则回退与每轮最多一次调用保持不变。
- `npm run test:weapon-scenario:recommendation`: PASS；20 武器、8 场景、3—5 推荐、AI 调用 0。
- `npm run test:customer-operations`: PASS；BattleRecord 与 SalesFollowupDraft 边界不变。
- `npx tsc --noEmit`、scope guard、diff whitespace: PASS。
- `npx next build --webpack`: PASS；包含 `/api/sales/today-battle` 动态路由。
- 旧 `test:workbench-context` 需要未启动的本地 PostgreSQL，因本轮禁止恢复本机环境未重复运行；其上下文实现未改变，生产候选将通过真实登录、客户入口和跨租户回归验证。
- GitHub CI run `36484345142` 与 Release Gate `36484348877`：`BLOCKED_EXTERNAL`；所有 Job 均在任何步骤前结束且 `steps=[]`，不是代码测试失败。
- 3248 候选验收：健康/构建身份、登录、工作台直连、客户、武器库、今日筛选与顺序、原因、动作、刷新重排、建议采用/执行、Followup、BattleRecord、角色、租户隔离全部 PASS；AI 调用增量 0，测试数据残留 0。

## Production Attempt and Root Cause

- v1.3.0 候选健康后，活动 upstream 从 3247 原子切到 3248；Nginx 配置测试和 reload 均成功，公网 `/api/health` 返回 200 与 `X-MarketClaw-Release: v1.3.0`，其他站点保持 200。
- 切流后公网工作台验收失败：`market.zhengmu.cn` HTTPS vhost 仍存在精确 `location = / { return 302 /wecom-sidebar/customer-sandbox; }`，因此根工作台被旧入口规则遮蔽，用户无法从公网第一屏进入“今日作战”。候选应用、登录、API 与今日作战查询本身正常。
- 同一公网 HTML 断言两次失败后停止重复 Runner；只读 vhost 检查确认该 302 是具体根因。删除旧根路径重定向属于持久化生产 Nginx 配置变更，不在已批准的精确应用提交权限内，安全门禁拒绝执行；未绕过、未修改 vhost。
- 根据“Workspace 主页面不可用”回滚条件，活动 upstream 已原子恢复至 v1.2.9/3247。回滚后公网健康 200、v1.2.9 应用 healthy、重启数 0；v1.3.0 候选仍在 3248 隔离运行且 healthy。
- Migration 未执行，仍为 23/23；发布前备份 `pre-v130-20260929T0520+0800.dump` 非零。测试数据残留 0，bopoform.com 与 admin.bopoform.com 均为 200。

## Authorized Root Route Fix and Final Release

- 获得只针对 `market.zhengmu.cn` HTTPS 根路径 `/` 的明确生产配置授权后，先保存 vhost 原配置并再次运行 `nginx -t`；修改前检查通过。
- 唯一配置差异为删除精确 `location = / { return 302 /wecom-sidebar/customer-sandbox; }` 块，使 `/` 进入同一 vhost 已存在的 `location /` Workspace upstream；未修改其他域名、location、企微、业务代码或数据库。
- 修改后 `nginx -t` 通过并平滑 reload；未登录访问 `/` 正确进入 `/login?redirect=%2F`，不再跳转 customer-sandbox。
- 已验收的 v1.3.0/3248 候选再次确认 healthy 后，active upstream 从 v1.2.9/3247 原子切换到 v1.3.0/3248；公网健康返回 200 和 `X-MarketClaw-Release: v1.3.0`。
- 公网最小生产回归全部 PASS：登录、Workspace/今日作战、客户、武器库、筛选、排序、原因、动作、刷新重排、建议采用/执行、Followup、BattleRecord、角色权限和租户隔离；AI 调用增量 0、无批量扫描、无调用循环，cleanup PASS，测试数据残留 0。
- 最终 `nginx -t` PASS；v1.3.0 应用与代理 healthy、重启数 0。v1.2.9/3247 保持 healthy、重启数 0，作为正式 N-1。bopoform.com 与 admin.bopoform.com 均保持 HTTP 200。

## Current Conclusion

v1.3.0 已按精确提交 `4a8fe3804cbb2b3c98bc0d52ece01b192c4c3d2c` 正式上线并通过既定最小生产回归。根路径已进入正式 Workspace / 今日作战；无数据库变更、无 migration、无付费 AI 批量调用，v1.2.9 N-1 回滚链保持健康。

`BLOCKER=NONE`

## Known Risks and Rollback Conditions

- 若应用、登录、工作台、客户闭环或租户隔离失败，恢复 v1.2.9 活动 upstream；单次 Runner transport、夹具或 cleanup 故障不构成产品回滚条件。
- GitHub Actions 可能继续受账户额度外部阻断；若 steps 仍未启动，记录为 `BLOCKED_EXTERNAL` 并沿用已授权本地等价门禁。
- 当前 N：v1.3.0 / 3248 / `sha256:2e79b51...`，healthy，公网活动。
- 当前 N-1：v1.2.9 / 3247 / `sha256:b9c6cfc...`，healthy，正式回滚基线。
- v1.2.8 / 3246 为 N-2，后续可纳入只读资产清单评估；本轮无删除授权，未删除任何正式版本、镜像、备份或发布记录。

## Related Versions

- `CUSTOMER_ADVICE_ACTION_CYCLE_V129`
  - 关系：直接生产基线与执行入口。
  - 原因：今日作战只读取其最新建议状态和客户更新结果，采用/执行/记录事务完全复用。
- `CUSTOMER_AI_ACTIVE_ADVICE_V128`
  - 关系：单客户 AI 调用边界。
  - 原因：工作台禁止调用 Provider；只有销售进入具体客户后沿用原有一次性建议机制。
- `WEAPON_LIBRARY_SCENARIO_V127`
  - 关系：规则可解释与武器入口基线。
  - 原因：延续短理由和既有武器，不新建推荐系统。
- `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`
  - 关系：客户与 BattleRecord 写入权威。
  - 原因：完成动作后的排序变化仅来自原事务更新的 nextAction、nextFollowUpAt、lastFollowUpAt 与 BattleRecord。
- `UI_PRODUCTIZATION_ROUND1_V126`
  - 关系：现有工作台视觉和信息架构。
  - 原因：只替换第一屏经营重点为任务式今日作战，不重做页面。
- `ENTERPRISE_AI_OPERATIONS_V1`
  - 关系：真实 AI 用量权威。
  - 原因：生产验收必须确认打开/刷新工作台不增加 AiUsageEvent。

## Historical Records Actually Read

- Recent: `CUSTOMER_ADVICE_ACTION_CYCLE_V129`、`CUSTOMER_AI_ACTIVE_ADVICE_V128`、`WEAPON_LIBRARY_SCENARIO_V127`。
- Relevant: `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`、`UI_PRODUCTIZATION_ROUND1_V126`、`ENTERPRISE_AI_OPERATIONS_V1`。

## Historical Context Impact

- v1.2.9 决定建议状态继续复用 `pending / confirmed`，今日作战只映射为已采用/已完成，不新增状态或表。
- v1.2.8 决定 AI 只在具体客户新上下文触发；今日排序完全规则化。
- v1.2.7 与 v1.2.6 决定继续使用短解释、当前 UI token 与既有客户入口。
- v1.2.5 决定 BattleRecord 是正式记录，完成后刷新只读取事务结果，不创建平行任务。
- AI 运营记录决定以生产用量账本前后差异证明 `AI_BATCH_SCAN=NO`。

## Index Update

- `docs/version-history/INDEX.md` updated: `true`
