# MarketClaw 客户 AI 主动建议 v1.2.8

## Metadata

- Version ID: `CUSTOMER_AI_ACTIVE_ADVICE_V128`
- Date: `2026-09-28`
- Status: `PRODUCTION_RELEASED_ACCEPTED`
- Modules: `lib/customer-ai-advice.ts`, customer profile API/UI, AI usage ledger integration, focused acceptance and release gates
- Baseline commit/tag/release: `v1.2.7` / `5336a87556c45164c19423079b82779fb0cf5415`
- Result commit/PR/release: `8ef7800bfc472e6ff4d186f739ef3734d076e176` / PR `#65` / tag `v1.2.8`
- Production image: `sha256:2876d215cd6c692150dce5f4a1a258dd111882e755976d69a598b374eeba7653`

## Objective

在已验收 v1.2.7 场景化武器库上形成单一闭环：销售进入客户后，系统读取既有八字段，先给出可用规则建议，再至多调用一次既有 Ark Provider 进行受控表达选择，并关联 2—3 个当前企业可访问武器。禁止自动发送、客户写入、阶段修改、战报创建、企微改造、权限模型变化、数据库重构和新 CRM 功能。

## Baseline Before Change

生产为 v1.2.7，活动 upstream `127.0.0.1:3245`，应用与 Caddy healthy、重启数 0；镜像 `sha256:d041cef611fb82b776a50ae9b90cdde846d70e5f1e3976264879e5dcd5591bcf`。数据库已完成 23/23 migration。v1.2.7 已提供 8 场景规则匹配和每客户 3—5 个可解释武器，但没有客户页主动建议卡片或单次生成去重。

## CHANGE_SCOPE

- `lib/customer-ai-advice.ts`：新增八字段指纹、8 场景规则建议、50—120 字建议说法、最多 3 个既有武器联动、严格 approved-options AI 输出守卫、零重试和规则回退。
- `lib/customer-operations.ts`、`app/api/customers/[id]/advice/route.ts`：复用服务端会话企业边界；附加规则建议和指纹；同一进程对同一企业/客户/指纹缓存并合并并发请求；显式刷新才绕过缓存。
- `components/customer-operations/*`：沿用现有 UI 增加“AI 建议”卡片、规则状态、缺失字段、复制、查看武器和显式刷新；`sessionStorage` 与 StrictMode 请求键阻止页面重载重复调用。
- `scripts/customer-ai-advice-acceptance.js`、`package.json`、`.github/workflows/v1-*.yml`：覆盖 8 场景、八字段、信息不足、无武器、超时、非法输出、单次调用、无写入和门禁接入。
- 附带重构：无。
- 未修改：客户字段模型、客户/跟进/战报写入主逻辑、角色权限、企业生命周期、平台后台、企微授权与入口、其他站点、现有 AI Provider/定价配置。

## DATABASE_CHANGE

- 新增、修改、删除：均无。
- migration：无；生产未执行 migration，发布后只读确认 23/23 up to date。
- 用户数据：建议生成前后客户行完全一致；建议不会创建 BattleRecord 或 SalesFollowupDraft。

## Experiments, Tests, and Performance Results

- `npm run test:customer-ai-advice`：PASS；8 场景、8 字段、2—3 武器、信息不足、空武器、超时/非法输出回退、每次最多 1 调用、retry 0、无客户/战报写入。
- v1.2.7 既有 weapon recommendation、weapon contract、customer operations、AI operations、Provider contract、18 个 Provider 故障注入、runtime leak、scope guard 与 lint：PASS。
- `npx tsc --noEmit`、带临时无连接数据库 URL 的 `npx prisma validate`：PASS。
- 精确提交环境 `MARKETCLAW_BUILD_COMMIT=8ef7800...`、`MARKETCLAW_RELEASE_TAG=v1.2.8` 的 `npx next build --webpack`：PASS；只构建一次。
- GitHub PR #65 CI run `36425895875` 与 Release Gate `36425895821`：`BLOCKED_EXTERNAL`；所有 Job 在执行步骤前因账户付款/额度限制未启动，没有代码测试失败。按普通风险本地等价路径继续；本轮无 schema、认证、权限、企微或不可逆变化。
- 候选真实回归：登录、三角色工作台、客户、武器库、8 场景、八字段建议、50—120 字表达、3 个租户内武器、信息不足、跟进、BattleRecord、角色和跨租户边界全部 PASS；真实 AI 调用 1，第二次相同上下文调用数不增加，`AI_CALL_LOOP=NO`；测试数据 0。
- 切换后公网回归：真实 HTTPS 同组项目全部 PASS；命中候选阶段同一上下文缓存，新增 AI 调用 0；测试数据 0。
- AI 超时/非法输出的规则回退由离线故障注入覆盖；生产 Provider 正常返回 `mode=ai`。

## Success or Failure Analysis

功能成功原因是业务事实、动作与武器选择全部由服务端规则固定，AI 只能从各字段的批准表达中精确选择，任何异常立即回退同一规则结果；企业、客户和武器身份不接受客户端输入。客户指纹、浏览器 session 缓存、进程缓存及并发合并共同保证不循环调用。

首次候选容器不健康的直接原因不是应用故障，而是封装预编译产物时临时 `sleep` 容器的 `ENTRYPOINT/CMD` 被提交进镜像。公网始终保持 v1.2.7。最小修正仅恢复 v1.2.7 基础镜像的 `docker-entrypoint.sh` 与 `npm run start` 元数据，重新封装同一构建产物；未修改代码、数据库或 Nginx。修正后候选和公网均 healthy、重启数 0。

切换后第一种容器内公网 Runner 路径在取得 HTTP 响应前发生 hairpin transport failure；它未触发回滚。使用一次性 host-network Runner 保留真实 TLS/SNI 和 Nginx 路由后，同一回归 PASS，证明该事件属于 Runner 网络路径而非产品失败。

## Current Conclusion

v1.2.8 已原子切换至 `127.0.0.1:3246`，公网 `/api/health` HTTP 200 且 `X-MarketClaw-Release: v1.2.8`。应用与 Caddy healthy、重启数 0；登录、工作台、客户、武器库、主动建议、跟进、战报、权限和租户隔离均通过生产验收。v1.2.7 继续在 3245 healthy，作为 N-1。

## Known Risks and Open Items

- Known risks: GitHub 托管 Actions 因外部账户付款/额度限制未执行，状态不得写为 PASS；生产发布使用仓库批准的普通风险本地等价路径。AI Provider 的未来外部不可用由规则回退覆盖。
- Open items: NONE for v1.2.8 P0。非 P0 优化留后续版本。
- Assumptions requiring confirmation: NONE。

## Rollback Conditions and Procedure

应用持续不健康、公网持续不可达、明确登录/客户/武器库业务失败、权限失效、跨租户泄漏或 AI 调用循环时，恢复已保存的 `marketclaw-active-upstream.pre-v128.inc` 至活动 include，执行 Nginx 配置检查与 reload，并验证 3245/v1.2.7 公网健康。AI Provider 单次失败且规则建议正常不触发回滚。数据库无变更，不需要数据库回滚；发布前备份保留于 v1.2.8 release artifact 目录。

## Production Acceptance and Lifecycle Inventory

- `DEPLOY_STATUS=PASS`；活动 upstream 仅有一个 `127.0.0.1:3246`，Nginx 配置检查成功。
- `MIGRATION_STATUS=NOT_REQUIRED_23_OF_23_UP_TO_DATE`。
- N：v1.2.8 镜像约 1.31 GB，正式发布目录约 19 MB，运行 healthy。
- N-1：v1.2.7 镜像约 1.1 GB，应用与 Caddy healthy、重启数 0。
- v1.2.6 及更早运行实例/镜像属于后续只读盘点与授权退役候选；本轮没有删除授权，未删除任何历史正式版本、备份或数据卷。
- `bopoform.com=200`、`admin.bopoform.com=200`。

## Related Versions

- `WEAPON_LIBRARY_SCENARIO_V127`
  - 关系：直接生产基线与 N-1 回滚依赖。
  - 原因：复用其 8 场景、3—5 个武器排序、短理由和租户内 ArsenalItem 查询，不建立平行武器系统。
- `ENTERPRISE_AI_OPERATIONS_V1`
  - 关系：既有生产 AI Provider 与真实用量账本。
  - 原因：复用 Ark structured output 和服务端 usage context，未新增 Provider、计费或后台模型。
- `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`
  - 关系：客户字段、正式跟进和 BattleRecord 事务边界。
  - 原因：主动建议必须保持只读，只有人工确认跟进才能写 BattleRecord。
- `BUSINESSPACK_PRODUCT_MODEL_V123`
  - 关系：八字段和企业 BusinessPack/武器边界。
  - 原因：客户上下文和武器均沿用服务端企业实例，不接受客户端租户标识。

## Historical Records Actually Read

### Recent Versions

- `WEAPON_LIBRARY_SCENARIO_V127` — `docs/version-history/2026-09-28-weapon-library-scenario-v127.md`：恢复生产 v1.2.7、20 武器、发布拓扑和 v1.2.6 回滚事实。
- `V126_PRODUCTION_RELEASE_ATTEMPT` — `docs/version-history/2026-09-28-v126-production-release-attempt.md`：恢复 transport failure 与业务 HTTP 失败的区分及新连接探测规则。
- `ADMIN_UI_PRODUCTIZATION_ROUND2_DENSITY_V126` — `docs/version-history/2026-09-28-admin-ui-productization-round2-density-v126.md`：限制 UI 为现有密度与样式的小增量。

### Relevant Historical Versions Followed

- `ENTERPRISE_AI_OPERATIONS_V1`、`WEAPON_LIBRARY_SCENARIO_V126`、`CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`、`BUSINESSPACK_PRODUCT_MODEL_V123`、`ENTERPRISE_OPERATION_CONFIG_V11_WHOLE_WOOD_BUSINESSPACK_V1`：分别确认 Provider/账本复用、武器结构、客户写入边界、八字段来源和销售只读企业配置。

## Historical Context Impact on Decisions

- v1.2.7 使推荐排序保持 3—5 条，AI 联动只截取前 2—3 条，不让模型选择武器 ID。
- v1.2.6 发布事件要求将无 HTTP 响应的 Runner transport failure 与产品回归失败分开，避免健康版本重复回滚。
- 客户最小闭环记录使建议 API保持只读；跟进和战报仍只通过原人工确认接口产生。
- 企业 AI 记录要求每次真实 Provider 调用进入既有用量账本；缓存命中不伪造用量。
- UI 记录限制本轮只增加卡片和现有按钮样式，不重做页面。

## Evidence

- Git commit/tag `8ef7800bfc472e6ff4d186f739ef3734d076e176` / `v1.2.8` — 精确源码与构建身份。
- GitHub PR `#65` — 变更审查记录；Actions 外部阻断事实。
- Image `sha256:2876d215cd6c692150dce5f4a1a258dd111882e755976d69a598b374eeba7653` — 生产运行镜像。
- `/opt/marketclaw/release-artifacts/v128-8ef7800/` — 正式构建包、部署配置、切换前 upstream 和数据库备份；不含临时 runner/rootfs。

## Index Update

- `docs/version-history/INDEX.md` updated: `true`
