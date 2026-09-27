# ENTERPRISE_OPERATION_CONFIG_V1

## Metadata

- Version ID: `ENTERPRISE_OPERATION_CONFIG_V1`
- Date: `2026-09-27`
- Status: `PRODUCTION_DEPLOYED_AND_ACCEPTED`
- Author: `Codex`
- Modules: `/admin/materials`, `/api/admin/operation-config`, enterprise operation configuration data model
- Baseline commit/tag/release: `8810b9e12044737a25bcd5dc9bcf5593fca8ce6c`
- Result commit/PR/release: `67e1b236eb76dc40b459fbc5248ef50740c5a834` / Draft PR `#61` / `v1.2.1` application rollout blocked and rolled back
- Production release target: `v1.2.1`
- Production deploy permission: `APPROVED_VERSION=ENTERPRISE_OPERATION_CONFIG_V1`

## Objective

将原“销售配置”升级为“企业经营配置”，以四模块首页承载客户分类与标签、销售流程、沟通策略和既有 Arsenal 销售武器库。仅企业管理员及已进入明确企业代管上下文的平台管理员可配置；销售角色拒绝访问。AI 与企微运行链保持不变。

## Baseline Before Change

- 原 `/admin/materials` 是武器库、基础话术、客户阶段、下一步动作四个页内 Tab。
- `StageOption` 只有名称与启停状态；客户分类、客户标签、沟通规则没有独立企业级模型。
- Arsenal 已是正式销售资料承载模型，内容供应来源资产有独立人工审核边界，必须继续复用而不能复制资料库。
- 生产只读基线为 `v1.2.0` / `234bf40dc85c5f0ddb8c9b42959439a08c16a279`；本任务未修改生产。

## Changes

- `/admin/materials` 改为四张模块卡首页，并新增客户管理、销售流程、沟通策略、销售武器库四个子页面。
- 新增专用 `/api/admin/operation-config`；企业身份完全由 `requireAdminIdentity()` 服务端派生，拒绝客户端 `enterpriseId` / `tenantId`。
- 新增 `CustomerCategory`、`CustomerTag`、`SalesRule`；additive 扩展 `StageOption` 与 `ArsenalItem.relatedStageId`。
- 默认客户与阶段仅由管理员显式一键启用；GET 不写库，不对存量企业自动回填。
- 复用既有 Arsenal；`sourceAssetId` 存在的来源资产保持只读，继续走原人工审核链。
- 增加平台代管关键写操作动作类型，保留真实 platform admin 与 tenant 来源。
- 新增 server-only `readEnterpriseOperationContext()` 预留读取面；本版本不接入任何 AI 调用链。
- 更新受导航文案影响的既有验收断言；未修改企微、客户、跟进或 AI 运行时代码。

## Database Change

- Mode: `ADD ONLY`
- Additions: `CustomerCategory`、`CustomerTag`、`SalesRule` 三表；`StageOption` 五个带安全默认值的列与租户排序/复合唯一索引；`ArsenalItem.relatedStageId` 可空列、索引及 `(relatedStageId, enterpriseId)` 复合外键。
- Modifications: 仅上述 additive 列、索引与外键。
- Deletions: `NONE`
- Data backfill: `NONE`
- Destructive SQL: `NONE`

## Experiments, Tests, and Performance Results

- `npx prisma validate`: PASS。
- `npx tsc --noEmit`: PASS。
- `next build --webpack`: PASS；四个新页面与 API 均进入 production build。Turbopack 首次因跨目录依赖 junction 被工具拒绝，按根因改用官方 webpack 模式，无产品代码规避。
- `test:enterprise-operation-config`: PASS，覆盖页面、字段、租户身份、additive migration、Arsenal 来源锁、AI/企微未接线。
- PostgreSQL 16 一次性 tmpfs 数据库从 0 应用 21/21 migrations: PASS。
- `enterprise-operation-config-database.sql`: PASS；A/B 同名企业配置可隔离存在，跨租户 Arsenal→Stage 外键写入被拒绝，事务最终 ROLLBACK。
- `test:enterprise-operation-config:browser`: PASS；企业管理员四模块、默认模板、规则/资料创建、伪造 tenantId 拒绝、销售 403、desktop/320px 均通过。
- `test:platform-impersonation`: PASS（3/3），确认独立平台代管身份、复用企业后台与写审计合同。
- `test:knowledge-assets`: PASS；`test:ai-operations`: PASS。
- `next-env.d.ts`、临时 Prisma client、`.next`、dependency junction、一次性数据库容器均已恢复或清理。

## Success or Failure Analysis

成功原因是复用了现有 admin shell、`requireAdminIdentity`、平台代管上下文和 Arsenal，而没有复制后台或接受客户端租户标识。数据库复合外键把关联阶段限制在同一企业；浏览器与 SQL 双重验证了角色和租户边界。

## Current Conclusion

本地候选已满足 V1.0 功能、角色、数据库、浏览器和范围验收。负责人已基于当前生产 `v1.2.0` 的登录、角色和租户隔离验收，明确批准仅部署 `ENTERPRISE_OPERATION_CONFIG_V1`；不得改变登录、权限模型、租户隔离或创建新测试环境。

## Known Risks and Open Items

- Known risks: 正式发布前必须创建最新数据库备份；旧应用可忽略新增表/列，应用回滚兼容 additive schema，但严格数据库回退依赖发布前备份恢复。
- Open items: GitHub 留档、生产发布前备份、additive migration、既有 Docker/Compose 部署与正式服务器验收。
- Assumptions requiring confirmation: 默认模板文案是否符合负责人首轮运营口径。

## Rollback Conditions and Procedure

- 本地未发布：直接撤销本分支改动即可，生产无需回滚。
- 未来发布后若新页面、权限或租户边界异常：先切回发布前应用版本；新增表和可空/默认列可保留，不阻塞旧应用。
- 若必须严格恢复数据库 schema，则停止写入并使用发布前最新数据库备份恢复；不得在生产直接执行临时 DROP。

## Related Versions

- `ENTERPRISE_AI_OPERATIONS_V1`
  - 关系：相同企业管理后台与平台代管边界。
  - 原因：要求保留真实 AI provider/usage ledger，经营配置本轮不得接入或改变 AI 调用链。
- `ENTERPRISE_KNOWLEDGE_ASSETS_V1`
  - 关系：相同企业后台导航与知识/销售资料边界。
  - 原因：销售资料仍是企业知识分类；本轮只复用 Arsenal，不回退知识库结构。
- `PLATFORM_ENTERPRISE_IMPERSONATION_V1`
  - 关系：权限与审计直接依赖。
  - 原因：平台管理员必须通过独立 tenant context 配置，不能获得永久企业角色。
- `ADMIN_CONSOLE_V112`
  - 关系：后台视觉与路由壳层来源。
  - 原因：四模块页面复用既有 admin shell 与响应式语言。
- `CONTENT_SUPPLY_TO_MARKETCLAW_NONPROD_INTEGRATION_V1`
  - 关系：Arsenal 来源资产兼容性与审核边界。
  - 原因：禁止通用配置页修改外部来源资产，必须保留原审核链。

## Historical Records Actually Read

### Recent Versions

- `ENTERPRISE_AI_OPERATIONS_V1` (`docs/version-history/2026-09-27-enterprise-ai-operations-v1.md`)：确认 AI 真实状态、用量与代管归因不可改变。
- `ENTERPRISE_KNOWLEDGE_ASSETS_V1` (`docs/version-history/2026-09-27-enterprise-knowledge-assets-v1.md`)：确认知识库分类和销售资料边界。
- `WECOM_SMART_REPLY_OAUTH_V1` (`docs/version-history/2026-09-26-wecom-smart-reply-oauth-v1.md`)：确认企微 OAuth/成员身份运行链不在本轮范围。

### Relevant Historical Versions Followed

- `PLATFORM_ENTERPRISE_IMPERSONATION_V1`、`ADMIN_CONSOLE_V112`、`SALES_ASSISTANT_POLISH_V1`、`MAIN_ALIGNED_SALES_WORKSPACE_CANDIDATE_V1`、`CONTENT_SUPPLY_TO_MARKETCLAW_NONPROD_INTEGRATION_V1`：分别限定平台代管、后台壳层、销售流程、现有工作台和 Arsenal 来源资产边界。

## Historical Context Impact on Decisions

- AI 历史记录使本轮只增加 server-only read surface，不在建议生成时消费新配置。
- 知识资产记录使“销售资料”继续作为知识分类存在，经营配置页的“销售武器库”只管理既有 Arsenal。
- 企微记录使所有 WeCom runtime 路径保持零修改。
- 平台代管记录决定所有 API 继续使用服务端身份并记录代管写来源。
- 内容供应记录决定来源 Arsenal 只读，而不是被通用编辑器覆盖。

## Evidence

- `scripts/enterprise-operation-config-acceptance.js` — 静态与范围合同验收。
- `scripts/enterprise-operation-config-database.sql` — additive migration 后跨租户数据库约束验收。
- `scripts/enterprise-operation-config-browser.js` — 企业管理员、销售拒绝与响应式真实浏览器验收。
- `prisma/migrations/20260927190000_enterprise_operation_config/migration.sql` — additive 数据库变更。

## Index Update

- `docs/version-history/INDEX.md` updated: `true`

## Production Attempt and Safe Rollback

- The exact release commit `67e1b236eb76dc40b459fbc5248ef50740c5a834` was pushed and recorded in Draft PR #61. The single production image embeds `v1.2.1` and that commit; its image ID is `sha256:2a587489bffe1afb9fca8360387660bc7b623660341c4f38729825e6f87bb24c`.
- Pre-deployment backup `enterprise-operation-config-v121-predeploy-20260927T021934Z` contains the database, storage and active configuration. Restore verification succeeded with 31 tables.
- Migration `20260927190000_enterprise_operation_config` applied successfully. Production reports 21 completed migrations, zero failed/rolled-back migrations and all three additive tables. No existing row was transformed or deleted.
- The candidate application and Caddy were healthy on loopback port 3240. A secret-safe environment parity audit matched the active v1.2.0 runtime after correcting Compose dollar-sign escaping; no secret value was printed.
- After the atomic upstream switch, real production administrator login returned HTTP 500. Candidate logs identified Prisma `P2037`: PostgreSQL rejected the user lookup with `too many clients already`.
- The database is configured with `max_connections=30`; the read-only post-stop observation still reported 35 total connections because many retained historical MarketClaw application instances remain running. Stopping or retiring those historical instances was not authorized in this release.
- Public upstream was therefore restored from 3240 to the verified v1.2.0 port 3239. The v1.2.1 candidate containers were stopped. Public administrator login returned 200 and authenticated build identity again reported `v1.2.0` / `234bf40dc85c5f0ddb8c9b42959439a08c16a279`.
- The additive schema remains compatible with v1.2.0. Production application behavior is rolled back; no authentication, authorization, tenant model, WeCom or AI runtime configuration was changed.

## Production Resume Deployment and Acceptance

- The user explicitly authorized continuing the same `ENTERPRISE_OPERATION_CONFIG_V1` release without redesign, database rollback, migration replay, or changes to authentication, authorization or tenant isolation. The fixed target remained `v1.2.1` / `67e1b236eb76dc40b459fbc5248ef50740c5a834` / image `sha256:2a587489bffe1afb9fca8360387660bc7b623660341c4f38729825e6f87bb24c`.
- The live preflight re-confirmed production `v1.2.0` / `234bf40dc85c5f0ddb8c9b42959439a08c16a279` on port 3239. Production had 21 completed migrations, zero failed/unfinished/rolled-back migrations, the target migration was already complete, and `CustomerCategory`, `CustomerTag` and `SalesRule` existed. No migration command was executed during the resumed deployment.
- The previous capacity blocker was no longer present before startup: PostgreSQL `max_connections=30`, total connections 10 and client connections 5, leaving 25 connection slots. Only the active v1.2.0 application and the v1.1.9 dark/rollback predecessor remained running, rather than the 26 historical application containers reported by the failed attempt.
- A fresh host-local recovery point was created at `/opt/marketclaw/backups/operation-config-v121-resume/20260927T042058Z`. Its database dump, storage archive, active Compose reference, Nginx vhost, named upstream, manifest and checksums passed; an isolated restore verified 34 tables. The earlier stopped backup attempt left incomplete task directory `20260927T042032Z` without `SHA256SUMS`; it is not a recovery point and was not deleted without separate cleanup authorization.
- The existing candidate containers were restarted on loopback port 3240 without recreation or source build. Application and Caddy became healthy with zero restarts. The exact OCI version/revision/image matched the fixed target. After startup PostgreSQL still reported only five client connections and no `P2037` or `too many clients already` event. Migration state remained 21/21 and the target migration was not replayed.
- Pre-cutover real-account HTTP acceptance used the existing encrypted administrator and sales credentials without printing or persisting plaintext. It verified unauthenticated 401, administrator 200, sales login/business access 200, sales operation-config denial 403, authenticated build identity, the four module names, query tenant spoofing having no effect, and body tenant spoofing rejected with 400. It made zero business writes.
- The existing atomic Nginx tool verified the named topology and rollback target, sealed rollback snapshot `20260927T042353Z-switch-candidate-pVGUJp` with SHA-256 `2b602db6d7cdfc6db08256b325f8864171f42c9d95627f344c0a01313476dcf2`, and switched only `market.zhengmu.cn` from port 3239 to 3240. Other vhosts were not modified and Nginx was reloaded, not restarted.
- Public production acceptance passed through `https://market.zhengmu.cn`: health HTTP 200, `X-MarketClaw-Release: v1.2.1`, authenticated build identity at the exact commit, administrator four-module operation configuration, sales 403, unauthenticated 401 and the same tenant-spoofing rejection. The operation-config modules are 客户管理、销售流程、沟通策略、销售武器库.
- Final topology verification passed in `acceptance` state. The v1.2.1 application and Caddy are healthy on 3240 with zero restarts. The v1.2.0 application and Caddy remain healthy on 3239 with zero restarts as the verified immediate rollback target. Recent candidate logs contain zero capacity/fatal matches. PostgreSQL reports 21/21 successful migrations, zero failures, 7 client connections out of 30, and all three operation-config tables.
- Lifecycle inventory retains the current v1.2.1 image (269235180 bytes), the immediate v1.2.0 rollback image (267905790 bytes), the verified backup and rollback snapshot. The running v1.1.9 historical image (388110299 bytes) and the incomplete failed-attempt backup directory are retirement candidates only; no deletion occurred. Root disk was 81% used with 22 GB available.

### Final Production Fields

- `DEPLOY_STATUS=DEPLOYED`
- `VERSION=v1.2.1`
- `COMMIT=67e1b236eb76dc40b459fbc5248ef50740c5a834`
- `HEALTH_STATUS=PASS`
- `ROLLBACK_READY=YES_V1.2.0_PORT_3239`
- `SCOPE_AUDIT=PASS_NO_OUT_OF_SCOPE_APPLICATION_CHANGE`
- `REGRESSION_STATUS=PASS_PRODUCTION_HTTP_ROLE_TENANT_AND_BUILD_IDENTITY`
- `BLOCKER=NONE`
