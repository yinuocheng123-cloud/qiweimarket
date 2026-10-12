# MarketClaw 客户建议执行闭环 v1.2.9

## Metadata

- Version ID: `CUSTOMER_ADVICE_ACTION_CYCLE_V129`
- Date: `2026-09-28`
- Status: `PRODUCTION_RELEASED_ACCEPTED`
- Baseline: `v1.2.8` / `8ef7800bfc472e6ff4d186f739ef3734d076e176`
- Result commit / PR / immutable release tag: `df3b209b64fb6f69bdab6d9108995f0a3a0f3ca9` / `#66` / `v1.2.9-fix.1`
- Product release identity: `v1.2.9`
- Production image: `sha256:b9c6cfc81bdcbee7f71a67fc4bd1726251cf3de3335f129ff85324b6ddea8bf9`

## Objective

在 v1.2.8 主动建议基础上只完成一个闭环：销售采用当前建议，系统写入下一步、计划时间和现有武器关联；销售人工记录执行结果后生成唯一 BattleRecord、更新客户最近沟通与下一步；系统读取最新八字段和最近执行结果进入下一轮建议。禁止自动外发、自动改阶段、自动成交、企微改造、权限模型变化和新工作流系统。

## CHANGE_SCOPE

- `lib/customer-operations.ts`：复用 `SalesFollowupDraft` 的既有 `pending / confirmed` 状态表达“已采用 / 已执行”；采用与执行分别使用单事务写入，执行以条件更新防止并发重复记录；客户、武器、草稿和 BusinessPack 均由服务端租户边界校验。
- `lib/customer-ai-advice.ts`、客户建议 API：指纹增加最近执行结果；相同上下文沿用缓存，只有执行后的上下文变化或显式重新判断允许一次新生成。
- `components/customer-operations/*`：增加计划时间、采用建议、已采用状态、执行结果最小表单、已执行提示和重新判断；沿用现有样式和无障碍控件。
- `scripts/customer-advice-cycle-acceptance.js` 与现有 CI/release gate：覆盖状态约束、采用、执行、最新上下文、回退和无调用循环。
- `scripts/scope-guard.js`：仅补入既有 v1.2.8 生产记录的精确共享主机例外，未放宽扫描规则。
- 附带重构：无。
- 未修改：客户基础字段 schema、企微、平台后台、权限模型、企业生命周期、其他站点、AI Provider/定价、自动外发或客户阶段逻辑。

## DATABASE_CHANGE

- 新增、修改、删除：均无。
- migration：未新增、未执行；生产只读确认 `23/23`、schema up to date。
- 状态复用：数据库继续使用现有约束允许的 `pending / ignored / confirmed`；API 映射 `pending=adopted`、`confirmed=completed`。
- 恢复路径：发布前数据库备份 `pre-v129-20260928T2230+0800.dump` 非零且保存在正式发布目录；本轮无 schema 回滚。

## Verification

- `npx tsc --noEmit`、`npm run test:customer-advice-cycle`、`test:customer-ai-advice`、`test:customer-operations`：PASS。
- 武器场景、认证边界、AI 运营、Provider 合约、18 项 Provider 故障注入、runtime 引用扫描、Prisma validate：PASS。
- 精确提交与标签环境的 `npx next build --webpack`：PASS；BUILD_ID=`df3b209b64fb`。
- GitHub CI run `36435609608` 与 Release Gate `36435616047`：`BLOCKED_EXTERNAL`；所有 Job 在执行步骤前结束且 `steps=[]`，属于账户额度/付款阻断，不是代码测试失败；未要求充值，沿用已批准的本地等价验证路径。
- 候选真实回归：登录、工作台、客户、武器库、建议可见、采用、下一步写入、武器关联、执行结果、最近沟通、Followup、BattleRecord、客户上下文、下一轮、最近执行、过期建议、角色权限和租户隔离全部 PASS。
- 公网真实 TLS/SNI 回归：首次健康请求成功；登录、工作台、客户、武器库、Followup、BattleRecord、角色和租户隔离全部 PASS。
- AI：真实调用 2；相同上下文重复请求和公网回归均未新增调用；`AI_CALL_LOOP=NO`。AI 失败规则回退由离线故障注入覆盖。
- Cleanup：PASS；`TEST_DATA_REMAINING=0`，随机测试凭据状态文件已删除。

## Failure and Root Cause Record

首个候选的采用事务返回 503。数据库只读日志确认根因是代码写入展示状态 `adopted`，违反已有 `SalesFollowupDraft_status_check` 与 resolution 约束。事务完整回滚，公网始终为 v1.2.8。最小修复复用既有 `pending / confirmed` 数据库状态并仅在 API 映射展示语义，没有 migration。

第一次候选网络启动因复制的 v1.2.8 固定子网与活动网络重叠而失败，应用未启动且公网未变化；只在 v1.2.9 新发布目录使用未占用的 `10.233.129.0/24`。公网 Runner 首次因挂载路径缺少 Node 模块搜索目录而在发 HTTP 前退出；补充镜像内模块路径后同一回归 PASS，未按工具失败回滚健康应用。

原 `v1.2.9` 标签已在发现数据库约束问题前创建。根据“不删除、不移动现有 Tag”的发布授权保留该失败候选标签；修复提交使用追加不可变标签 `v1.2.9-fix.1`，生产产品标识仍为 `v1.2.9`，版本、提交、镜像三者已在本记录明确绑定。

## Production Acceptance

- `DEPLOY_STATUS=PASS`；活动上游唯一指向 `127.0.0.1:3247`。
- `PUBLIC_HEALTH=PASS`；HTTP 200，`X-MarketClaw-Release: v1.2.9`。
- 应用与边缘容器 healthy、重启数 0；启动日志无错误。
- `LOGIN / WORKSPACE / CUSTOMER / ARSENAL / FOLLOWUP / BATTLERECORD=PASS`。
- `ADOPT_ADVICE / NEXT_ACTION_WRITE / WEAPON_ASSOCIATION / EXECUTION_RECORD / LAST_COMMUNICATION_UPDATE=PASS`。
- `CUSTOMER_CONTEXT_UPDATE / NEXT_CYCLE / LATEST_CONTEXT_READ / STALE_ADVICE=PASS`。
- `ROLE_PERMISSION / TENANT_ISOLATION=PASS`。
- `bopoform.com=200`、`admin.bopoform.com=200`。
- `ROLLBACK_READY=YES`：v1.2.8 保持在 3246，应用 healthy、重启数 0，镜像 `sha256:2876d215cd6c692150dce5f4a1a258dd111882e755976d69a598b374eeba7653`，切换前活动映射已备份。

## Lifecycle Inventory

- N：v1.2.9 / `df3b209...` / `sha256:b9c6cfc...`，正式目录 `/opt/marketclaw/release-artifacts/v129-df3b209/`。
- N-1：v1.2.8 / `8ef7800...` / `sha256:2876d215...`，继续运行并保留完整回滚目录与备份。
- 失败候选：`e255702...` 镜像和发布目录不在运行；属于后续授权清理候选，本轮未删除历史标签、镜像、发布目录、备份或数据卷。
- v1.2.7 及更早运行实例/镜像为 N-2 及更早资产；需先核对共享依赖与恢复要求再申请清理，本轮只记录、不删除。失败候选的可直接回收量约为两个约 1.1 MB 构建包、一个小增量镜像层和发布目录元数据；共享基础层不计入独占可回收量。

## Related Versions

- `CUSTOMER_AI_ACTIVE_ADVICE_V128`：直接生产基线、AI 单次生成和规则回退来源，并作为 N-1。
- `WEAPON_LIBRARY_SCENARIO_V127`：复用现有 8 场景和租户内武器，不新建武器系统。
- `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`：复用 Customer、SalesFollowupDraft 与 BattleRecord 事务边界。
- `ENTERPRISE_AI_OPERATIONS_V1`：复用真实 Provider 用量账本与失败分类。

## Historical Records Actually Read

- Recent：`CUSTOMER_AI_ACTIVE_ADVICE_V128`、`WEAPON_LIBRARY_SCENARIO_V127`、`V126_PRODUCTION_RELEASE_ATTEMPT`。
- Relevant：`CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`、`ENTERPRISE_AI_OPERATIONS_V1`、`BUSINESSPACK_PRODUCT_MODEL_V123`。

## Current Conclusion

v1.2.9 已正式上线并通过最小生产回归，生产提交为 `df3b209b64fb6f69bdab6d9108995f0a3a0f3ca9`，AI 调用无循环，测试数据为 0，v1.2.8 回滚健康。P0 完成，停止继续优化或开发。

## Index Update

- `docs/version-history/INDEX.md` updated: `true`
