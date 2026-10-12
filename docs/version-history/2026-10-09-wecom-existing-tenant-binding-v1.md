# WECOM_EXISTING_TENANT_BINDING_V1

- Date: 2026-10-09
- Status: `PRODUCTION_V143_PROGRAM_READY_PENDING_EXTERNAL_REVIEW_AND_REAL_SCAN`
- Baseline: MarketClaw v1.4.0 / `f24ff5f87ce22eb64919ce864b0356b836bf8db2`
- Modules: WeCom website authorization, existing-tenant binding intent, CorpID conflict protection, enterprise-admin connection display, isolated acceptance
- Production deploy permission: `APPROVED_THIS_PATCH_ONLY`

## Objective and stopping condition

补齐平台管理员进入一个已存在 MarketClaw 企业后发起企业微信授权，并把企微正式返回的 CorpID 精确绑定到该服务端锁定 tenant 的最小闭环。保留原有无绑定意图的新企业安装、CorpID 获取、WecomAuthorization、OAuth 员工接入、取消和重授权能力。

完成隔离数据库、真实本地浏览器、兼容回归、构建与 Secret 扫描后停止，等待负责人确认发布。真实 PC 与移动端企微扫码必须另行验收，本记录不标记 `PASS_REAL`。

非目标：不做全量通讯录、自定义角色同步、姓名/邮箱猜测、认证体系重构、生产部署、生产 migration、生产企微授权记录修改或其他企业数据修改。

## Baseline and root cause

v1.4.0 已能从企微官方换码响应取得真实 CorpID，并以 `(suiteId, corpId)` 唯一保存 WecomAuthorization；同一 CorpID 重授权会复用已有授权。缺口是首次网站授权没有服务端 tenant 绑定上下文，未命中已有 CorpID 时会直接创建新 Enterprise，管理页面也没有已有 tenant 的正式连接入口及完整绑定结果展示。

根因不是 CorpID 识别或唯一约束，而是授权前缺少一次性、可过期、服务端持久化的目标 tenant 意图。

## Changes

- 新增 `/api/admin/wecom/connect`。只接受有效的平台代管身份，tenant、平台管理员和代管会话全部来自服务端认证上下文；浏览器不能提交企业名称、tenant ID 或 CorpID。
- 新增十分钟有效的 `tenant_install` 浏览器状态和 `WecomTenantBindingIntent`。数据库只保存状态 SHA-256，不保存原始状态；同一意图只能认领一个 AuthCode hash。
- 授权回调继续校验签名状态与 HttpOnly Cookie。目标 tenant 从服务端意图恢复，CorpID 只采用企微官方换码结果。
- 首次未绑定 CorpID 直接创建 WecomAuthorization 指向锁定的已有 Enterprise，不创建 Enterprise、User、员工绑定或默认业务包。
- CorpID 已绑定当前 tenant 时幂等更新；已绑定其他 tenant 时不改绑，清除本次临时 permanent-code 密文并记录冲突结果；无效、过期、已使用状态均在换码前或提交前拒绝。
- 同一 SuiteID + CorpID 的首次提交使用 PostgreSQL 事务 advisory lock 串行化，覆盖“尚无授权行”时的并发竞争；数据库唯一约束继续作为最终保护。
- 原有 `/api/wecom/install` 及 `create_auth` 无绑定意图路径保持原来的合法新企业安装行为。
- 企业微信连接页显示当前企业、授权状态、CorpID、绑定成员数、应用权限状态、最近授权/同步时间；只有平台代管会话显示“连接企业微信”入口。页面不展示 Secret、Token 或永久授权码。
- 员工继续沿用已有 OAuth 接入；已有管理员、销售、角色和 authVersion 不因企业授权而修改。

## DATABASE_CHANGE

- `ADD ONLY`: 新增 `WecomTenantBindingIntent` 表、一个主键、一个可空唯一 AuthCode hash、三个索引和四个限制性外键。
- Existing tables modified/deleted: `NONE`。
- Existing rows rewritten/deleted: `NONE`。
- 隔离库 migration：27/27 首次应用成功；第二次 `prisma migrate deploy` 为 `No pending migrations`。
- 回滚兼容：应用回滚可保留该独立表，v1.4.0 不引用它。隔离库事务内 DROP 后 ROLLBACK 验证表恢复存在；正式删除仍需要单独明确授权，不属于本轮。

## Verification

- `test:wecom-existing-tenant-binding`: 2/2 PASS，覆盖服务端身份来源、状态哈希、有效期、一次性认领、固定 tenant、无破坏 migration 与管理页面字段。
- 隔离 PostgreSQL 17 专项：PASS。覆盖已有企业绑定、零重复 Enterprise、重复授权幂等、其他 tenant 冲突拒绝、无效/过期状态、取消与重授权、成员/知识/客户/权限不变、租户隔离；夹具最终清零。
- 真实本地 Edge/Chromium 生产构建页面：PASS。平台代管身份下显示当前企业、真实测试 CorpID、1 名绑定成员、应用权限、授权时间和正式连接入口；其他 tenant CorpID 不可见；凭证值未显示。
- `test:wecom-third-party`：数据库完整项全部 PASS，包括跨进程 claim、崩溃恢复、migration rollback、取消、OAuth 和租户隔离。
- `test:wecom-callback-protocol`：PASS。
- `test:platform-impersonation`：3/3 PASS。
- Prisma validate、TypeScript `--noEmit`、Webpack production build、`git diff --check`：PASS。
- Turbopack 首次构建因当前候选复用的跨目录 `node_modules` junction 被工具拒绝；按 v1.4.0 既有 Webpack 构建方式通过，不复制依赖、不改变产品代码。
- `test:auth-mode` 的基线旧文案断言已只在验收脚本中校准为当前 403 提示；并因共享 `node_modules` junction 显式沿用 Webpack 验收路径。运行代码未改，完整 HTTP 流程的销售拒绝、管理员放行、身份切换、会话保持和生产旁路拒绝全部 PASS。
- 高置信 Secret 扫描：AWS/GitHub/OpenAI token、私钥 PEM 零命中；测试凭证均运行时随机生成；无 Secret、Cookie、Token 或永久授权码值写入仓库与验收输出。

结构化结果：`docs/acceptance/20261009-wecom-existing-tenant-binding-results.json`。

## Failure analysis and corrections

- 隔离事务首次发现 advisory lock 键直接包含 NUL，PostgreSQL UTF-8 文本拒绝；改为 Node 端 SHA-256 十六进制摘要。
- 第二次发现 PostgreSQL advisory lock 返回 `void` 无法由 Prisma 反序列化；先用 psql 复核，再显式转为 text。完整数据库验收随后通过。
- 浏览器验收的 `networkidle` 与重复文本 strict locator 属于验收脚本问题；改用 load 事件和连接状态 region 精确定位，未改变页面行为或降低断言。

## Current conclusion and open items

本地开发与隔离验收完成。已有 tenant 授权绑定、安全状态、CorpID 冲突保护、零重复企业、员工身份保持、管理员展示及租户隔离均通过。生产、正式企微配置和真实授权记录未改。

负责人已明确批准本专项代码和新增绑定意向表迁移进入 GitHub、服务器候选与正式补丁发布。发布后必须分别完成真实 PC 和移动端扫码授权；实际发生前：`REAL_WECOM_E2E=NOT_RUN`。

## Rollback conditions

- 发布前：回退本记录列出的代码、测试、Schema 和 additive migration 文件。
- migration 后应用回滚：恢复 v1.4.0 应用制品并保留新增独立表，不删除任何授权、企业、成员或业务数据。
- 若真实扫码出现错误 tenant、跨 tenant 可见、重复 Enterprise、凭证泄漏或无法恢复的授权冲突，立即停止发布并回滚应用流量；不得自动改绑或删除数据。

## Related Versions

- `MARKETCLAW_V140_CANDIDATE_FREEZE_V1`
  - 关系：当前代码与验收基线。
  - 原因：保持 v1.4.0 既有业务闭环、Webpack 构建和生产未改边界。
- `WECOM_THIRD_PARTY_FIRST_AUTH_V1`
  - 关系：CorpID、WecomAuthorization、OAuth、取消和租户隔离直接前置。
  - 原因：复用现有模型，只补已有 tenant 意图，不重构服务商体系。
- `WECOM_INSTALL_RECOVERY_V1`
  - 关系：AuthCode 一次性换码、尝试日志与失败恢复前置。
  - 原因：绑定意图认领必须与现有换码恢复链兼容，不能重复使用旧 AuthCode。
- `PLATFORM_ENTERPRISE_IMPERSONATION_V1`
  - 关系：平台管理员进入指定 tenant 的服务端身份来源。
  - 原因：连接入口只能复用有效代管上下文，不能接受浏览器 tenant 参数。
- `WECOM_TOOLBAR_CONFIGURATION_HELPER_V1`
  - 关系：现有企业微信连接页面前置。
  - 原因：在同一管理员页面补充真实绑定结果，不建立第二套后台。
- `UNIFIED_ACCOUNT_V132`
  - 关系：平台/企业身份、角色及会话安全边界。
  - 原因：企微授权不得修改已有管理员角色或统一账号关系。

## History actually read

最近版本：`MARKETCLAW_V140_CANDIDATE_FREEZE_V1`、`YUANPEI_ARK_RUNTIME_THREE_LEVEL_DENSITY_V1`、`YUANPEI_ARK_SECURITY_RECOVERY_V1`。它们确定 v1.4.0 基线、原配精材现有业务数据不可改变、生产与真实企微保持不变。

继续追溯：`WECOM_THIRD_PARTY_FIRST_AUTH_V1`、`WECOM_INSTALL_RECOVERY_V1`、`PLATFORM_ENTERPRISE_IMPERSONATION_V1`、`WECOM_TOOLBAR_CONFIGURATION_HELPER_V1`、`UNIFIED_ACCOUNT_V132`。这些原始记录分别约束 CorpID 来源、一次性换码恢复、服务端 tenant 身份、管理页面复用和账号/角色保持。

## Final state

### Production deployment and closeout update (2026-10-10)

- Production version: `v1.4.3`; commit: `aa03ed4d750ab190fb6c0d591056df0acd98c5aa`.
- Identity chain: local release snapshot `aa03ed4…` -> GitHub release tag `v1.4.3` / workflow run `37944549115` -> release manifest immutable image `ghcr.io/yinuocheng123-cloud/marketclaw@sha256:5e62242e697c62db10bc22a26d9d0ea2428748c2c6a3c7231d2bba43314d9fbe` -> server running image ID `sha256:fa74146aba2f3013aaf808f72858b77f94a20d32bba4179fb664d023e9afc7fc`. OCI labels report the same version and commit.
- Production artifact: `/opt/marketclaw/release-artifacts/v143-aa03ed4/artifact/marketclaw-v1.4.3-aa03ed4d750ab190fb6c0d591056df0acd98c5aa.tar`; uncompressed OCI archive `793,273,856` bytes, SHA-256 `06383c83f0e5c260f265f5e2362eca6bd94094315993002391b24f4849c6cee3`. Deterministic gzip measurement is `273,180,803` bytes (`260.53 MiB`), which is the agreed compressed-image acceptance basis.
- Rollback: `v1.4.0 / f24ff5f87ce22eb64919ce864b0356b836bf8db2`, retained under `/opt/marketclaw/release-artifacts/v140-f24ff5f/`; its runtime archive and deployment files remain present and its rollback instance is healthy.
- Backup: `/opt/marketclaw/backups/v143-wecom-binding-predeploy/20261009T144753Z/database.dump`, `217,042` bytes, retained independently from release artifacts.
- Entry points: platform operations `https://market.zhengmu.cn/platform`; target enterprise connection page `https://market.zhengmu.cn/admin/wecom-toolbar`. Target tenant remains `cmuhz51bl0000ox0rj6jluaqv` (原配精材).
- Production observations: public health returns `200/ok`; v1.4.3 app and proxy are healthy; database has `29` imported knowledge sources, `0` duplicate active content hashes and `5` open connections at closeout observation. The unrelated `digital-store-trial` app and database containers remain healthy; no shared or other-project resource was changed.
- WeCom configuration identity: runtime `WECOM_SUITE_ID=wwae11000262742fc3`, `WECOM_APP_ORIGIN=https://market.zhengmu.cn`, callback `/api/wecom/install/callback`. The callback rejects a missing/invalid state with `INVALID_INSTALL`, and the tenant-connect route rejects unauthenticated access with `401`. The production database contains one target-tenant binding intent created from the approved entry, but no consumed intent and no `WecomAuthorization` for the target tenant; this is not claimed as real authorization success.
- Program-side binding behavior continues to use the already verified server-side intent, official CorpID result, idempotent same-tenant binding, cross-tenant conflict denial and legacy new-enterprise path. The release commit is unchanged since the isolated database/browser evidence in `docs/acceptance/20261009-wecom-existing-tenant-binding-results.json`.
- WeCom external status: provider review remains rejected for screenshot material. Remaining external steps are exactly: provide 2–5 real mobile feature screenshots; provide 2–5 desktop screenshots containing the full WeCom window; resubmit review; after approval and official launch, perform a real scan and verify the callback plus target-tenant binding. `REAL_WECOM_E2E=NOT_RUN` until then.
- Storage closeout: local project directory `17,118,253` bytes (`16.33 MiB`); server `/opt/marketclaw` `1,871,472,497` bytes (`1.74 GiB`, approximately `1.75 GiB`). Directory and image cleanup are closed; `.next/cache` is reconstructible but is not a release reason.
- Retention rule: after releases, remove only this project's reconstructible temporary outputs; retain the current production artifact, one usable rollback artifact, and the independent backup. Continue existing project-level log/cache retention. Do not create a cleanup service or change shared-service configuration.
- This closeout made documentation-only changes. Application code, package contents, schema, production configuration, data, traffic and release version were not changed.

The remaining production business closeout requires one normal enterprise-user browser session to create or use a clearly marked acceptance customer, save one follow-up/next-step action, refresh and verify the linked Today Battle/execution record. Platform impersonation is intentionally not permitted to read tenant-private customer data. Until that real operation is completed, it must not be reported as passed.

`PRODUCTION_CHANGED=YES_V143_ALREADY_DEPLOYED`

`WECOM_REAL_CONFIGURATION_CHANGED=NO`

`REAL_WECOM_E2E=NOT_RUN`

`OWNER_RELEASE_APPROVAL=APPROVED_THIS_PATCH_ONLY`

`FINAL_STATUS=PRODUCTION_V143_PROGRAM_READY_PENDING_BUSINESS_BROWSER_CLOSEOUT_AND_EXTERNAL_WECOM_REVIEW`
