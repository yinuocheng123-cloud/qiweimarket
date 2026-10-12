# V113_PRODUCTION_RELEASE

- 日期：2026-09-21；状态：`TECHNICAL_RELEASE_PASS_REAL_SCAN_PENDING`。
- 唯一目标：发布企业微信首次安装与重新授权恢复修复，并推进到“优势文化”管理员真实安装测试扫码验收。
- 正式源码：`e6d6224b8be3485da8eb47352e1f7bee44916411`。
- 正式版本：`v1.1.3`。
- 正式镜像：`ghcr.io/yinuocheng123-cloud/marketclaw@sha256:4e9c9aaa359adb6e8da0f23cc32ae963a6accc33fc4a5aa925b5932604abee55`。

## 发布结果

- GitHub PR #46 已合并；合并提交、OCI revision、OCI version 与固定 digest 一致。
- 官方 OCI 制品经本地逐 blob 校验后导出并通过加密 SSH 离线传输。离线包 SHA-256 为 `aae6a360ddcec547565b6c8970bdc5975f794ef48f9064e6676465329381bb22`；生产导入后的 RepoDigest、Image ID 与授权 digest 完全一致。
- 迁移前备份 `20260920T163127Z` 完成数据库 dump、存储归档、隔离数据库恢复、24 张表计数及逐文件校验。备份不包含明文凭据。
- 唯一增量 migration `20260920143000_wecom_authorization_attempt` 已成功应用。数据库 migration 集合为 13，失败、未完成及回滚记录均为 0；不得用数据库重置处理该迁移。
- v1.1.3 候选在 `127.0.0.1:3224` 通过容器健康、`/api/health`、受保护 build-info、固定镜像身份、完整 migration 集合、登录页及管理/API 未认证边界检查。
- 入口代理已原子切换到 `127.0.0.1:3224`，公网 `https://market.zhengmu.cn/api/health` 连续返回 HTTP 200，TLS 证书有效。数字云店现有站点检查无 5xx，未修改其站点配置或应用。
- `MARKETCLAW_KNOWLEDGE_V1_ENABLED=true` 保持启用。登录页可用；企业知识库、销售和管理 API 继续要求有效 session。固定制品 CI 与候选环境的核心流程、知识能力及租户隔离门禁通过。
- 发布后数据库中 `WecomAuthorization`、active 授权及 `WecomAuthorizationAttempt` 均为 0，符合尚未执行真实扫码的状态；未创建或改变杭育授权关系。

## 回滚

- v1.1.2 保持为 N-1，应用与 Caddy 在 `127.0.0.1:3222` healthy，固定镜像为 `sha256:8faa156a67d175f2be31c5d14ebcd826173f10fe375f9220226a3d5369c4b7e6`。
- 切流证据目录已生成 VERIFIED rollback snapshot；发生公网、登录、租户身份、知识库、Sales、租户隔离或数据硬故障时，原子切回 3222。
- 新表为向后兼容的独立授权尝试记录。应用回滚到 v1.1.2 时保留该表；只有确认需要数据库恢复时才使用已验证的迁移前备份。
- v1.1.1、RC11、历史备份及恢复资产本轮均未删除。

## 待负责人验收

- 技术发布完成；按负责人 2026-09-21 指令，真实扫码验收暂时暂停。恢复时的服务商入口：企业微信服务商管理后台 → 应用管理 → 本地应用 → MarketClaw 应用详情 → 页面右上角“安装测试”。
- 负责人使用“优势文化”系统管理员扫码一次后，必须取得 `create_auth`/换码/开通成功、授权状态 `active`、CorpID 到正确企业映射以及管理员登录证据，才能把企业接入标记为完成。
- 若页面提示需要重新授权，应从上述“安装测试”入口重新扫码取得新的 AuthCode；不得复用旧 AuthCode，也不得仅依赖 `change_auth` 恢复。

## 执行偏差

- 原生产主机直拉 GHCR 时，镜像层传输长时间未完成；改用已授权的本地固定 digest 拉取、逐 blob 校验、OCI 离线传输及生产导入。制品身份未改变。
- 首次迁移命令继承的 Docker `--env-file` PATH 带引号，`npm` 在实际迁移前以 `spawn sh ENOENT` 退出；数据库保持 12 个 migration。随后仅传递 `DATABASE_URL` 并使用镜像内绝对 Prisma 路径，唯一 migration 成功应用。
- 候选 Caddy 刚启动时正式部署脚本立即检查到 `health=starting` 并停止；约 15 秒后容器自然进入 healthy，随后完整候选门禁通过。未在门禁通过前切流。
- `assets.cnzhengmu.com` 当前无 DNS 解析；本轮未改其配置。已核实实际数字云店站点 `m.cnzhengmu.com` 无 5xx。

## 生产账号体系与模型只读核查

### 当前模型

- 生产 v1.1.3 实际运行配置为 `volcengine-ark`，模型 ID 为 `doubao-seed-2-0-lite-260215`，API 主机名为 `ark.cn-beijing.volces.com`；运行架构为 `v3`，候选确认标志为 `true`，销售响应模式为 `fast`。
- Ark 凭据存在但未读取或输出；Dify 凭据和 workflow 均不存在。生产 `AUTH_MODE=required`、`NODE_ENV=production`，测试会话在边缘返回 401，mock/demo 登录未启用。
- 当前代码没有备用模型。V3 和 Fast Sales 的 provider 失败、超时或输出校验失败均安全失败，不切换到另一个模型，也不使用可见的 V2/mock 回退。
- 管理后台的 AI 状态来自配置完整性诊断：它确认 provider、模型、主机格式、凭据存在和适配器可用，但不发起在线模型健康调用。因此该状态不能单独作为真实调用证明。
- 生产数据库有 7 条 `BattleRecord`，时间范围为 2026-09-13 至 2026-09-19；这些记录的 `analysisJson` 均未保存 provider、模型 ID 或 providerCallCount。v1.1.3 容器日志同样没有 provider/model 调用行或 provider 失败行。现有离线验收记录明确写有 `realProviderCalled=false`。
- 结论：可以确认“生产配置模型”和“代码发请求时使用的模型”均为上述豆包模型；现有证据不能确认哪一条历史业务记录真实调用过该模型，也不能把配置就绪写成实际调用成功。本轮没有新增付费调用。

### 角色、入口与权限

- 生产数据库当前只有“原配精材”一个企业、1 个 `admin` 和 1 个 `sales`。应用角色类型只实现 `admin` 与 `sales`，没有 platform/super-admin 角色，也没有创始记平台企业或平台总后台入口。
- 统一密码登录入口为 `/login`。登录成功后签名 session 只保存邮箱；每次服务端鉴权再按邮箱读取启用的用户、角色和 `enterpriseId`，客户端不能选择企业。
- 企业管理员入口为 `/admin`，包含企业概览、企业成员、企业知识库和销售资料。`requireAdminIdentity()` 强制 `admin` 角色；管理 API 所有查询和写入均使用 session 派生的 `enterpriseId`。
- 企业管理员可以新增同企业 `admin` 或 `sales` 并查看成员角色和状态。当前没有成员角色修改、启停或删除接口，因此“完整管理成员与权限”只实现了新增和查看，尚未闭环。
- 员工入口为 `/`，企业微信侧边栏页面位于 `/wecom-sidebar/*`。Sales、客户、状态和工作台 API 使用 `requireApplicationIdentity()`，随后用服务端身份的 `enterpriseId` 约束客户、BusinessPack、武器库和记录。`sales` 访问管理 API 会被拒绝。
- 企业微信免密码入口为 `/api/wecom/oauth/start`，但只允许本地存在 `active` 授权且员工已有 `WecomEmployeeBinding` 时建立 session；它不是绕过认证的入口。

### 企业知识库与租户边界

- 企业管理员可在 `/admin/knowledge` 粘贴文字或上传 TXT/MD，并查看本企业已导入资料列表。生产知识开关为 `true`，当前“原配精材”知识资料数量为 0。
- 上传接口拒绝表单中的 `enterpriseId`，只使用管理员 session 派生的企业身份。创建、去重、列表和销售检索均以 `enterpriseId` 过滤；销售检索只读取当前员工企业的 `KnowledgeSource`。
- 当前没有知识删除或版本功能，符合 v1.1.2 已锁定范围，但“完整管理知识库”目前只包含上传、列表和使用。
- 源码与已有隔离门禁未发现跨企业访问路径。生产只有一个企业，因而本轮无法用真实第二企业账户形成生产双租户实证；结论是服务端边界已实现、生产多租户实证仍缺失，不能用单租户现状替代双租户验收。

### 杭育授权与合法登录

- 生产中 `WecomAuthorization=0`、active 授权为 0、`WecomEmployeeBinding=0`、授权尝试为 0；数据库也没有杭育企业或杭育用户。只读核查没有重置授权、新建管理员或修改认证。
- 因本地没有杭育 active 授权与员工绑定，当前 MarketClaw 不能通过企业微信 OAuth 恢复杭育登录。即使企业微信服务商侧仍显示旧授权，当前应用也不会仅凭外部状态或企业名称建立租户 session。
- `/login` 是无需重新扫码的合法入口，但只适用于数据库中已有、已启用且有密码的账号；当前没有杭育账号。因此杭育目前没有已证实可用的免重扫登录路径。

### 最小下一步

- 先补“平台管理员”最小闭环设计：新增独立 platform-admin 身份和平台企业列表/进入企业管理入口，同时保持企业管理员只能管理自己的成员、权限和知识库；在实现前不要把现有企业 `admin` 提升为平台管理员。
- 在同一改动中补企业管理员的成员角色修改和启停能力，并用两个真实隔离测试企业完成跨企业成员、知识、客户和检索拒绝验收。杭育是否重新授权应在平台账号闭环确认后单独决定，当前继续保持扫码暂停。

## Related Versions

- `WECOM_INSTALL_RECOVERY_V1`：本次发布的代码、迁移、并发去重、恢复边界与脱敏日志来源。
- `WECOM_THIRD_PARTY_FIRST_AUTH_V1`：继续使用 SuiteID/CorpID 服务端身份关系，禁止按企业名称绑定租户。
- `TOPOLOGY_RECOVERY_CHAIN_V1`：使用命名拓扑、原子 upstream 切换及可信回滚快照。
- `STABLE_RELEASE_TAG_COMPATIBILITY_V1`：固定正式 tag、OCI version/revision 与 digest 的发布身份约束。
- `ENTERPRISE_KNOWLEDGE_MVP_V1` 与 `ADMIN_CONSOLE_V112`：知识库开关、管理后台、Sales 和租户隔离保持现有行为。

## 企业独立使用最小闭环（本地候选）

- 分支：`codex/platform-enterprise-minimum-loop`；基线：`10a5e215ff5184e83d1ebf447027e9fb433ab392`。该候选尚未合并、发布或部署，生产继续运行 v1.1.3，企业微信真实扫码继续暂停。
- 新增独立 `PlatformAdmin` 身份和 `/platform` 平台入口。首位平台管理员只能通过显式一次性初始化命令创建；脚本拒绝已有平台管理员和企业账号邮箱冲突，不会把现有企业管理员提升为平台管理员。
- 平台管理员只能列出企业元信息并创建企业、首位企业管理员和默认 BusinessPack；没有跨企业代登录入口，也不返回知识、客户或销售内容。
- 新增 `EnterpriseWebsiteProvisioning`，网站开通单独记录。平台开通不会创建 `WecomAuthorization`；企微仍以 SuiteID、CorpID 和受验证绑定为身份依据，不按企业名称合并租户。
- 企业管理员可以在 `/admin/members` 修改本企业成员的 `admin`/`sales` 角色及启停状态。服务端拒绝 `platform_admin`，数据库事务锁和 Serializable 重试共同保证并发操作后仍至少保留一名已启用企业管理员。角色或状态变化会在旧 session 的下一次服务端鉴权时生效。
- 登录仍使用 `/login`：平台管理员默认进入 `/platform`，企业管理员默认进入 `/admin`，员工默认进入 `/`。v1 session 继续按企业身份兼容，新的 v2 session 明确区分 `platform` 与 `enterprise` 主体。
- 增量 migration `20260921143000_platform_enterprise_admin_loop` 仅新增两张独立表、索引和外键，不修改现有企业、用户、知识、客户、企微授权或销售表。应用回滚到 v1.1.3 时保留新增表即可；旧版本不会读取它们，不执行破坏性 down migration。

### 本地验收证据

- 全新隔离 PostgreSQL 数据库从零应用 14/14 migrations，`prisma validate`、`prisma migrate status`、TypeScript、正式 build、lint 和 scope-guard regression 均通过。
- `ENTERPRISE_PLATFORM_MINIMUM_LOOP_PASS`：真实浏览器完成平台创建两家企业 → 首位管理员登录 → 添加管理员/员工 → 上传各自知识 → 员工创建客户并在 Sales 分析中引用本企业知识。
- 同一验收验证平台私有数据访问被拒绝、跨企业成员/知识/客户/BusinessPack 和直接 API 请求被拒绝、企业管理员不能授予平台角色、停用与降权影响旧会话、并发降权不能移除最后一名有效管理员、跨企业并发创建同邮箱仅一方成功。
- 网站开通的两家测试企业均有 `EnterpriseWebsiteProvisioning`，`WecomAuthorization` 为 0；测试结束后 fixture 清零，未使用生产数据。
- 回归通过：`V1_AUTH_BOUNDARY_PASS`、`PILOT_MULTI_USER_PASS`、知识上传/检索/引用/租户隔离、客户上下文、RC11 API tenant contract，以及企微授权跨进程、崩溃恢复、migration rollback compatibility、日志脱敏和租户隔离套件。
- `test:local-loop` 在当前 main 基线已因页面文案断言“下一步怎么做”与现有组件不一致而失败；该脚本不在当前 CI 工作流，本轮未修改相关销售 UI 或为其扩大范围。
- GitHub PR #49 已以非 Draft 状态提交审查。GitHub Actions 的 10 个检查均在执行任何 step 前结束，注解明确为账号近期付款失败或 spending limit 限制；这是平台级执行阻塞，不能记为 CI PASS，也没有仓库测试失败证据。恢复 Actions 执行额度后需重跑同一 HEAD 的完整 CI。

### PR #49 发布前审查（目标 HEAD `cb7836f798019b5af1dc0119f4037e905241856f`）

- 开始审查时，目标 HEAD 与 GitHub PR #49 均为 `cb7836f798019b5af1dc0119f4037e905241856f`。审查发现的问题已用后续最小提交更新到同一 PR；PR 仍为 OPEN、非 Draft、GitHub 判定 MERGEABLE，且没有批准结论。新 HEAD 触发的 10 个 GitHub check 仍全部在执行任何 step 前被账号付款/spending limit 阻断，状态继续记为 `CI_BLOCKED_NOT_RUN`，不得写成测试失败或 CI PASS。
- 权限边界：平台 session 与企业 session 使用不同 subject；平台 API 只返回和修改企业元信息，不提供跨企业代登录；企业管理 API 每次按服务端 session 重新读取成员的启用状态、角色和 `enterpriseId`，客户端不能选择租户，也不能授予 `platform_admin`。
- 首位平台管理员：显式初始化脚本拒绝自动提升现有企业管理员、拒绝重复初始化和跨账号体系的邮箱冲突。审查发现初始化与企业成员创建之间缺少同一邮箱的共享事务锁；候选修订增加 `marketclaw:account-email:<email>` advisory lock，保持初始化语义不变。
- 企业开通：审查发现平台创建企业表单在异步请求结束后继续读取 React 事件的 `currentTarget`，可能导致成功后的 reset/刷新不稳定；候选修订提前保存表单节点，并把浏览器验收中的第一家企业改为通过真实平台表单创建。
- 旧会话失效：角色与启用状态不信任 cookie 中的旧值，下一次服务端鉴权重新加载数据库身份。停用后旧会话不能继续访问受保护数据；降权后旧 admin session 立即失去管理权限。部分 Sales API 对失效身份返回通用错误页面而非统一 401，数据访问仍被拒绝；这是可观察性/体验残余风险，不改变本轮安全结论。
- 最后一名管理员：同一企业 advisory lock、Serializable 事务和冲突重试共同保护最后一名有效管理员；独立进程并发降权验收中仅一个请求成功，提交后始终保留一名已启用 admin。
- migration 兼容：`20260921143000_platform_enterprise_admin_loop` 只新增 `PlatformAdmin` 与 `EnterpriseWebsiteProvisioning` 及其索引/外键；从空库 14/14 migration 通过，v1.1.3 可继续忽略新增表。应用回滚不删除新表；仅在迁移或数据损坏时停写并恢复迁移前备份，禁止 Prisma reset 或破坏性 down migration。
- 登录验收脚本原先仍断言所有生产用户进入 `/`，与三类角色入口不一致。候选修订改为验证服务端返回的受限角色决定 `/platform`、`/admin`、`/`，并保留显式安全 deep-link；这修正测试契约，没有放宽认证或授权。

### `test:local-loop` 基线对照

- 当前 HEAD 与 `origin/main` 在 `scripts/local-loop-acceptance.js` 及其覆盖的 Sales 页面/存储文件上无差异；两者在同一 Windows、Node `v24.14.1`、同一依赖和同一命令下均以相同断言失败：`missing 下一步怎么做`。
- 失败根因是 main 中提交 `e3af412` 已把界面标题改为“下一步行动”，旧脚本仍匹配“下一步怎么做”。当前组件继续渲染 `analysis.recommendedAction`，本轮的浏览器销售闭环、Fast Sales、fresh holdout 和多用户回归均通过。
- 结论：这是 main 已有的测试文案漂移，不是 PR #49 引入的业务回归，也不影响实际下一步建议的显示或使用。该脚本不在当前 10 项 GitHub workflow 中；本轮保留失败证据，不删除或放宽断言，也不顺带修改 Sales UI/测试。

### GitHub 10 项检查与本地等效覆盖

| GitHub check | 本地证据 | 结论/差异 |
| --- | --- | --- |
| build | 带正式必需配置的 Next production build | `PASS_LOCAL`；本地 Windows/Node 24 与 GitHub Ubuntu/Node 22.18 有环境差异 |
| typecheck | `next typegen` + `tsc --noEmit` | `PASS_LOCAL` |
| lint | 项目 lint、scope-guard regression、build-info contract | `PASS_LOCAL` |
| shared-host release chain | Prisma connection exhaustion、RC9 WeCom security、RC11 API tenant 通过；RC8 shared-host scope gate 失败 | `BLOCKED_RELEASE_RULE`：门禁把 v1.1.1 之后合法范围写死为 v1.1.2 管理 UI与企微恢复文件集合，必然拒绝 PR #49 文件 |
| prisma validate | `prisma validate`、`prisma generate`、空库 14/14 migrations | `PASS_LOCAL` |
| database tenant isolation | tenant attack、multi-tenant、shared-database、content supply、pilot multi-user、企微跨进程/崩溃/回滚套件 | `PASS_LOCAL`，fixture 残留为 0 |
| security scan | `npm audit --omit=dev --audit-level=high` 为 0 个漏洞；Gitleaks v8.28.0 对 HEAD tracked source 叠加本次修订后的 4.42 MB 文件扫描未发现泄漏 | `PASS_LOCAL`；文件扫描不含 Git 历史，仍与 GitHub Action 的提交扫描存在覆盖差异 |
| Fast Sales acceptance | Fast Sales + RC5 fresh holdout | `PASS_LOCAL` |
| Deep contract safety | commercial readiness、V3 contract/provider/offline/fault/runtime-reference/live-runner | `PASS_LOCAL` |
| release-gate | auth boundary、auth mode、customer context、fixture isolation、RC5/RC9/RC11、provider contracts 均通过 | `BLOCKED_RELEASE_RULE`；未把 Docker/Compose 发布链记为通过，正式制品只能在门禁规则获批修订且完整 CI 实际执行后构建 |

GitHub 仍为 `CI_BLOCKED_NOT_RUN`。本地结果证明大部分代码与业务合同，但不能替代 GitHub runner 的 Ubuntu/Node 22、Actions 权限、精确 Docker/Compose 发布链和 required-check 状态。若负责人决定允许本地等效验证作为临时发布依据，必须单独批准该例外，并接受上述环境差异；本记录不自行视为批准。

### 固定制品、迁移、初始化、生产验收与回滚方案

1. **解除代码门禁**：只在负责人另行授权后，把 `scripts/rc8-shared-host-gate.js` 的历史精确范围升级为包含 PR #49 的版本化精确文件集合；不得使用通配符、关闭检查或放宽共享主机/租户拓扑规则。修订后重新跑完整本地检查，并在 GitHub 可执行时重跑 10 项检查。
2. **固定来源**：PR 获得审查批准和 10 项实际 CI PASS 后才允许合并；记录唯一 main merge commit。拟发布版本为 `v1.1.4`，最终版本号由负责人发布授权确认。仅从该 commit 构建一次，OCI `version` 与 `revision` 必须匹配，推送后固定唯一 image digest。
3. **发布前门禁**：只读确认生产仍运行 v1.1.3 固定 digest、HTTPS/health/登录/知识/Sales 正常，磁盘足够，v1.1.3 容器与代理回滚路径可用；不恢复企微扫码。
4. **备份与恢复实证**：迁移前制作 PostgreSQL custom-format dump、上传存储归档、迁移列表、表计数和校验和；在隔离数据库完成恢复并核对 migration、关键表计数与登录所需关系。备份不得包含明文凭据或进入仓库。
5. **migration**：候选仅执行 `20260921143000_platform_enterprise_admin_loop`，先用 `prisma migrate status` 核对 13 个既有 migration，再以 `migrate deploy` 达到 14/14；不得 reset、手工改表或直接修改生产代码。
6. **候选与切流**：以固定 digest 启动独立候选，核对 OCI version/revision/digest、容器 healthy、`/api/health`、未认证边界、既有企业登录、知识和 Sales。门禁通过后原子切流；v1.1.3 作为 N-1 保持可启动。
7. **首位平台管理员初始化**：切流到新应用后，通过一次性进程环境传入全新且未占用的邮箱/强密码运行显式初始化；不写日志、文件或镜像。脚本必须在同一事务中取得首位管理员锁和邮箱锁，完成后核对恰好一名 enabled `PlatformAdmin`、同邮箱不存在 `User`，随后清除临时进程环境。不得把现有企业 admin 提升为平台管理员。
8. **生产验收**：平台管理员从 `/login` 登录并进入 `/platform`，只查看企业元信息；企业 admin 从 `/login` 进入 `/admin`，验证成员角色/启停和最后管理员保护；sales 从 `/login` 进入 `/`。继续验证旧会话停用/降权、双企业直接 API 隔离、知识上传/检索、客户与 Sales 核心流程。未经单独授权，不在生产创建测试企业或测试业务数据。
9. **回滚**：公网、登录、租户身份、知识、Sales、平台授权、migration 或数据硬故障时原子切回 v1.1.3 digest。新增表保持不动，旧应用不会读取；只有确认数据库损坏且停止后续写入时才恢复迁移前备份，因为数据库恢复会丢失备份后的合法写入。

### 当前发布阻塞与负责人决策点

- **代码门禁已解除**：负责人授权的 v1.1.4 独立精确范围已在本地通过 shared-host 和完整 release-gate 等效验证；历史规则、依赖锁、租户、迁移、凭据和固定身份检查保持启用。
- **GitHub 执行阻塞**：10 项 check 仍未执行任何 step。不能把本地等效结果写成 CI PASS，也不能在本轮合并、迁移或部署。
- **所需单一动作**：负责人审查最终新 HEAD，并单独决定是否接受有明确环境差异的 `PASS_LOCAL` 作为后续发布决策依据；如不接受，则等待 GitHub Actions 恢复执行后重跑 10 项检查。

### PR #49 v1.1.4 精确发布范围

- 负责人已授权仅为 PR #49 增加版本化精确范围。固定比较基线为 main `10a5e215ff5184e83d1ebf447027e9fb433ab392`；历史 v1.1.1→v1.1.3 规则继续以正式 tag `e6d6224b8be3485da8eb47352e1f7bee44916411` 独立校验，不被新版本覆盖。
- 相对 main 的 21 个既有 PR 文件，加上本次两个必要发布治理文件，共 23 个精确路径。门禁不使用通配符、目录放行、自动收集 diff、跳过或无条件成功。

| 精确文件 | 用途 |
| --- | --- |
| `app/admin/admin.css` | 成员角色和状态控件的现有后台样式 |
| `app/admin/members/page.tsx` | 企业管理员管理本企业成员角色与启停 |
| `app/api/admin/route.ts` | session 派生企业身份下的成员管理 API |
| `app/api/auth/login/route.ts` | 区分平台、企业管理员与员工登录主体 |
| `app/api/platform/enterprises/route.ts` | 平台管理员创建企业及首位企业管理员 |
| `app/login/page.tsx` | 按服务端返回角色进入三个明确入口 |
| `app/platform/layout.tsx` | 平台入口的独立布局和鉴权边界 |
| `app/platform/page.tsx` | 企业元信息列表和安全开通表单 |
| `docs/version-history/2026-09-21-v113-production-release.md` | 同一主记录中的审查、发布与回滚事实 |
| `docs/version-history/INDEX.md` | 更新现有版本主索引状态 |
| `lib/admin/member-management.ts` | 最后一名有效企业管理员并发保护 |
| `lib/auth-mode.ts` | 三类服务端认证主体合同 |
| `lib/auth/session.ts` | 签名 session subject 及逐请求身份重载 |
| `lib/platform/enterprise-provisioning.ts` | 企业、首位管理员和网站开通原子事务 |
| `package.json` | 两条固定命令：平台管理员初始化与闭环验收 |
| `prisma/migrations/20260921143000_platform_enterprise_admin_loop/migration.sql` | 两张增量表、唯一约束、索引与外键 |
| `prisma/schema.prisma` | `PlatformAdmin` 和网站开通记录模型 |
| `scripts/auth-mode-acceptance.js` | 三类入口、subject 和认证边界验收 |
| `scripts/enterprise-platform-loop-acceptance.js` | 双企业浏览器闭环、旧会话和越权验收 |
| `scripts/init-platform-admin.js` | 显式首位平台管理员初始化及邮箱并发锁 |
| `scripts/pilot-multi-user-acceptance.js` | 既有多用户测试适配服务端身份合同 |
| `scripts/rc8-shared-host-gate.js` | v1.1.4 基线、精确路径和正负范围门禁 |
| `scripts/security-patch-contract.test.js` | 精确允许两条新增 npm script，继续锁定依赖与 lockfile |

门禁正向用例要求上述 23 个路径与实际 diff 完全相等；负向用例分别加入额外应用文件、未批准 migration，并替换为错误发布基线，三者必须失败。`security-patch-contract` 继续逐项比较完整 `package.json`、`package-lock.json`、Next/Sharp/企微 SDK 固定版本、registry 来源与 integrity，并新增两条脚本命令篡改负向用例。

### v1.1.4 范围门禁本地结果

- `rc8SharedHostGate=PASS`：23 文件精确范围、额外应用文件、未批准 migration、错误基线、14 个动态 migration、共享数据库复用、无第二可写数据库、制品身份、拓扑、备份和回滚 dry-run 全部通过。
- `securityPatchContract=PASS`：Next `16.3.3`、Sharp `0.35.4`、WeCom SDK `2.4.4`、官方 registry、integrity、完整 lockfile 与 13 个负向变体通过；只增加两条精确 npm script。
- shared-host job 其余步骤通过：Prisma singleton/连接预算、scope-guard regression、RC9 企微协议安全、RC11 API tenant contract。
- release-gate 等效链在一次性隔离 PostgreSQL 中从零应用 14/14 migrations，并通过 commercial readiness、database tenant attack、双租户、企微授权恢复、pilot multi-user、认证、客户上下文、fixture 隔离、provider fault、runtime leak、TypeScript、正式 build 和 audit（0 vulnerabilities）。
- 以代码治理提交 `64824260796bb6ffa9ed4b90e33cb3205be24e3c` 构建 Node 22.23.2 本地候选镜像；Compose 候选 healthy，`/api/health=200`、未认证 build-info `401`、管理员登录 `200`，认证后的 release tag `v1.0.0-rc11` 与 commit 完全匹配。该 tag 仅用于复现现有 workflow，不是正式 v1.1.4 制品。
- 测试结束后已删除本轮一次性数据库、合成角色、临时网络、卷、凭据文件、测试脚本和本地候选 tag；未删除任何生产、历史或回滚资产。
- GitHub 10 项 check 仍因账号付款/spending limit 在执行任何 step 前结束，继续记为 `CI_BLOCKED_NOT_RUN`。本地 Windows/Node 24 主机与 GitHub Ubuntu/Node 22.18 runner 的差异，以及 GitHub required-check 状态本身，无法由本地结果覆盖。

### PR #49 本地验证发布例外

- 负责人于 2026-09-21 明确同意以已完成的本地验证作为 PR #49 后续发布依据。该例外只适用于已完成补充审查的代码 HEAD `73fc67da10c4ef9d612819d653eb352d043d2816`；后续只允许增加本段发布记录，不得改变该 HEAD 的产品、权限、migration、测试或门禁内容。
- 证据对应关系：`64824260796bb6ffa9ed4b90e33cb3205be24e3c` 引入 v1.1.4 精确范围及必要安全合同，并通过完整 shared-host/release-gate 本地等效链；`73fc67da10c4ef9d612819d653eb352d043d2816` 只追加最终证据记录，并通过 23 路径复核、安全合同和 Gitleaks 补充审查。
- 接受范围：23 个精确路径及额外应用文件、未批准 migration、错误基线负向检查；GitHub 10 项检查的本地映射；发布、迁移、候选验收和回滚方案。该决定不把 GitHub check 写成成功，也不删除或修改 workflow、required checks 或分支保护。
- 环境差异：主要命令在 Windows、Node `24.14.1` 执行；Docker 候选使用锁定的 Linux Node `22.23.2`，GitHub workflow 预期 Ubuntu、Node `22.18.0`。本地 Gitleaks 扫描最终 Git archive 的 4.43 MB tracked source，不包含 Git 历史；GitHub runner 权限、checkout 行为和 required-check 状态不能由本地复现。
- GitHub 状态继续固定为 `CI_BLOCKED_NOT_RUN`：10 项 job 均因账号付款/spending limit 在执行任何 step 前结束。负责人接受的是上述明确边界内的本地证据，不是对 GitHub 成功状态的替代声明。
- 合并纪律：合并前必须确认 PR 产品树与 `73fc67d...` 相同、仅本发布记录变化，且无新增评论或审查阻塞；使用仓库允许的普通 merge commit，不使用管理员绕过。合并后从实际 merge commit 构建一次 `v1.1.4-rc1` 固定候选，正式生产 migration、切流和首位平台管理员初始化仍需单独审批。

### PR #49 合并与 v1.1.4-rc1 固定候选

- PR #49 已于 2026-09-21 使用仓库允许的普通 merge commit 合并；未使用管理员绕过、未修改 workflow、required checks 或分支保护。main 合并提交为 `92d8f9308aebbea4077c3e30124cb69840d1265c`。
- 合并提交 tree `4d07ebdcf2b8d2703dc9dc53c3a43988b34219b8` 与 PR 最终 HEAD `801bdc848f56c95e15cf72b422dc6af04be5a639` 的 tree 完全相同；其中产品树继续与负责人批准的 `73fc67da10c4ef9d612819d653eb352d043d2816` 相同，后续差异只有本发布记录和版本索引。
- GitHub 状态保持 `CI_BLOCKED_NOT_RUN`：合并前最终 10 项 job 均因账号付款/spending limit 在执行任何 step 前结束。合并依据是负责人明确批准的本地验证例外，不是伪造或覆盖 GitHub 结论。
- 固定候选版本：`v1.1.4-rc1`；本地镜像：`ghcr.io/yinuocheng123-cloud/marketclaw:v1.1.4-rc1`；当前未推送 GHCR。
- 镜像 ID 与本地 RepoDigest：`sha256:054e041836fb46b0b8e83b3c22725dfdf6ac2a9fd5e3687f285a1730cd9c5999`。
- OCI 标签：`org.opencontainers.image.version=v1.1.4-rc1`、`org.opencontainers.image.revision=92d8f9308aebbea4077c3e30124cb69840d1265c`、`org.opencontainers.image.source=https://github.com/yinuocheng123-cloud/qiweimarket`。
- 离线包：`C:\Users\Administrator\Documents\New project 14\release-artifacts\marketclaw-v1.1.4-rc1-92d8f930.tar`；大小 `263821824` bytes；SHA-256 `f05d6d80031e8339821df1fec1099610e96227888c16e185005d3dd38e28ebbf`。离线包已通过 `docker load`，导入后的 Image ID 与 OCI version/revision 保持一致。
- 固定制品验收：镜像内从空库应用 14/14 migrations；容器 healthy；`/api/health=200`；未认证 build-info `401`；企业管理员登录 `200`、admin API `200`；企业管理员访问 platform API 按明确合同返回 `401`；`PlatformAdmin=0`、`WecomAuthorization=0`。未初始化平台管理员、未恢复企微扫码、未使用生产数据。
- 制品验收第一次因直接 `docker run` 未注入 Compose healthcheck 而停止；增加与正式 Compose 等同的 healthcheck 后通过。第二次因验收脚本预期 platform API `403` 而停止；源码明确把非 platform subject 定义为 `AuthenticationRequiredError` 并返回 `401`，按该精确合同验证后通过。两次停止均完成临时容器、卷、数据库、角色和凭据文件清理，未修改产品代码。

### v1.1.4-rc1 生产执行审批清单

以下步骤尚未授权执行；必须取得一次明确的生产 migration、平台管理员初始化和切流批准后才能开始：

1. **固定审批对象**：只接受 main `92d8f9308aebbea4077c3e30124cb69840d1265c`、镜像 ID/RepoDigest `sha256:054e041836fb46b0b8e83b3c22725dfdf6ac2a9fd5e3687f285a1730cd9c5999`、离线包 SHA-256 `f05d6d80031e8339821df1fec1099610e96227888c16e185005d3dd38e28ebbf`。任一不一致立即停止。
2. **只读生产门禁**：确认 v1.1.3 当前容器、`/api/health`、HTTPS、登录、知识库和 Sales 健康；核对磁盘容量、当前数据库 13 个 migration、`MARKETCLAW_KNOWLEDGE_V1_ENABLED=true`；确认 v1.1.3 固定镜像和原子代理回滚入口可用。
3. **备份与恢复**：在 migration 前生成数据库 custom-format dump、存储归档、迁移清单、表计数和校验和；在隔离数据库恢复并核对关键表及登录关系。不得使用 Prisma reset，备份不得包含明文凭据。
4. **离线传输与导入**：经已验证加密 SSH 传输固定 tar；生产端先核对 tar SHA-256，再 `docker load`，核对 Image ID、OCI version/revision/source。不得仅凭 tag 接受制品，也不得重建镜像。
5. **migration**：只执行 `prisma migrate deploy` 应用 `20260921143000_platform_enterprise_admin_loop`，从 13/13 达到 14/14；核对失败、未完成和回滚记录为 0。任何异常停止，保留 v1.1.3 服务。
6. **独立候选**：使用固定镜像和现有生产数据库/存储启动暗端口候选，不切流；验证容器 healthy、health=200、commit/version/digest、未认证边界、现有企业管理员与 sales 登录、知识库和 Sales 核心流程、租户隔离。
7. **平台管理员初始化**：仅在候选门禁通过且获得单独授权后，用一次性进程环境执行首位平台管理员初始化；凭据不写文件、日志或镜像。核对恰好一名 enabled `PlatformAdmin`、同邮箱不存在企业 `User`，立即清除临时上下文。
8. **切流与生产验收**：原子切换 MarketClaw 入口，保持 v1.1.3 为 N-1。验证公网、实际运行 commit/image、三类登录入口、平台企业元信息边界、企业成员管理、知识上传/检索、Sales、旧会话停用/降权和双租户拒绝；企微真实扫码继续暂停，除非另行恢复。
9. **回滚**：公网、登录、租户身份、知识、Sales、平台权限、migration 或数据硬故障时立即原子切回 v1.1.3。新增两表默认保留；只有确认数据库损坏、停止写入且负责人批准时才恢复迁移前备份。
10. **发布后记录**：记录实际生产 image digest、运行 commit/version、备份、migration、验收和回滚状态；在真实平台管理员及企业管理员验收前，不标记企业独立使用闭环完成。

当前状态：`PRODUCTION_DEPLOYMENT_APPROVAL=PENDING`。最终部署审批已通过仅文档 PR #50 提交；PR HEAD 只修改本记录和版本索引。该 PR 的 10 项 GitHub job 仍因付款/spending limit 在 0 steps 时结束，状态为 `CI_BLOCKED_NOT_RUN`；本地 scope guard、负向范围回归和 security patch contract 均通过。本记录及其合并不授权生产 migration、平台管理员初始化或切流。

### v1.1.4-rc1 已授权执行窗口：候选就绪、首位平台管理员初始化

- 本节覆盖上面的历史待授权状态。负责人随后明确批准固定离线制品发布、备份、增量 migration、指定账号初始化及候选业务验收通过后的切流。PR #50 按指定 HEAD `80d731bcdb41952fc6decebdcab2cabf41a16202` 普通合并至 `2637d49af2daf966f82ff826566a77ebe728f7c1`；相对应用提交只有原发布记录及版本索引，无应用差异。GitHub 仍为 `CI_BLOCKED_NOT_RUN`，沿用已批准本地验证例外。
- 制品身份口径更正：`sha256:054e041836fb46b0b8e83b3c22725dfdf6ac2a9fd5e3687f285a1730cd9c5999` 在本次执行中只用作 **Docker Image ID**，不是已经证明的 GHCR registry digest。固定离线包 SHA-256 `f05d6d80031e8339821df1fec1099610e96227888c16e185005d3dd38e28ebbf` 在本机与生产端一致；生产导入 Image ID、OCI version `v1.1.4-rc1`、revision `92d8f9308aebbea4077c3e30124cb69840d1265c` 均匹配，未重新构建。
- 新备份 `/opt/marketclaw/backups/v114-predeploy-20260921T061703Z` 已完成数据库 dump、存储与必要配置归档、隔离数据库恢复及源/恢复表数、migration、企业、用户、知识计数匹配。备份已通过 SSH 复制到本机 `secure-backups/v114-predeploy-20260921T061703Z`；11 文件、138314 bytes，逐文件校验通过，SHA256SUMS 自身哈希为 `746615286664b74f7635301af76caca367a837cf67e34328414e33029e0ef549`。临时恢复库已删除，备份保留。
- 唯一增量 `20260921143000_platform_enterprise_admin_loop` 已应用，数据库 14/14、失败 0。候选 `marketclaw-v114-candidate-app-1` / `marketclaw-v114-candidate-caddy-1` 在回环端口 `3225` healthy，复用已核实 MarketClaw 数据库网络和存储卷。生产业务数据未写入验收 fixture。
- 首位平台管理员已按负责人明确指定的身份创建，姓名与邮箱匹配；平台管理员数为 1，不提升企业管理员、不创建企微授权。密码随机生成，明文仅经 SSH stdin/进程内存传递，本机交付副本使用 Windows 用户 DPAPI 加密，不写入 Git、聊天或日志。登录密码和 session 均未出现在验收输出中。
- 真实平台账号 HTTP 验收通过：`POST /api/auth/login=200`、角色 `platform_admin`、`GET /platform=200`、`GET /api/platform/enterprises=200`，返回指定身份；平台账号访问真实企业管理 API `/api/admin=401`、企业知识 API `/api/admin/knowledge=403`。认证后的 `/api/build-info` 确认为应用提交 `92d8f9308aebbea4077c3e30124cb69840d1265c`、版本 `v1.1.4-rc1`。这不是负责人真实浏览器操作验收。
- 当前公网仍是 v1.1.3、上游 `127.0.0.1:3224`，切流次数为 0。v1.1.3 健康，14 个 migration 为增量兼容状态。**企业管理员与员工真实登录、生产知识上传/检索和 Sales 操作仍为 PENDING**；未获得这两类账号凭据或负责人验收结果，不能用 health 200、平台登录或本地隔离测试替代切流前业务门禁。
- 已开本机回环 SSH 候选入口 `http://localhost:33225/login`，供负责人验收；临时隧道保留至本次候选验收结束，届时停止该隧道，不涉及历史资产清理。平台入口 `/platform`、企业管理员 `/admin`、员工 `/`；公网 `/login` 当前仍指向 v1.1.3，不能用来验收新平台。

#### 已定位的执行偏差与处理

- 前序窗口备份校验第一次缺少 `docker exec -i`，修正后完整备份/隔离恢复通过；PowerShell 远端命令插值失败后改为 stdin 脚本通道，未在失败时迁移或切流。
- migration 前 Docker `--env-file` 与 Compose 的引号解析差异造成 PATH/URL 无效。曾错误推断镜像无 shell，随后确认 `/bin/sh` 存在，根因是 PATH 引号及 env 解析。最终使用已验证的 Compose 解析与镜像内 Node/Prisma CLI，14/14 成功。候选使用权限 `0600` 的独立 env 副本，仅恢复镜像默认 PATH，原生产 env 未修改。Compose run 消费 stdin 后续脚本的问题通过独立候选启动步骤处理。
- 固定镜像漏带初始化源码；不重建或改动应用镜像。从授权提交原样导出 `scripts/init-platform-admin.js`、`scripts/typescript-module-loader.js`、`lib/auth/production-credentials.ts` 三文件，工具 tar SHA-256 `870ad53849c7de93a736b5456adf17b53727814e09bdd38d29e61ca6ee101c58`，SSH 校验后以只读挂载运行原初始化流程。未改写其业务逻辑或绕过首次账号锁/邮箱冲突检查。
- 初始化 stdin 的本机默认编码损坏中文显示姓名，首次身份校验拒绝通过；随后在精确邮箱、唯一新账号、旧乱码值与 enabled 前置条件下，仅修正该账号显示姓名，再次真实登录确认准确匹配。密码及权限未改变。
- 原验收脚本误用不存在的 `/api/admin/summary`、`/api/admin/members`，以及把所有拒绝状态预设为 401；已按源码核实真实 `/api/admin` 和 `/api/admin/knowledge` 的精确 401/403 合同验证。前序无 session 的通用 401 不能证明不存在路径的业务功能。
- `DEVIATION_VALUE=非零`：以上运维工具/编码/验收路径偏差均已明确记录；产品功能范围未扩大。当前阻塞是候选真实企业账号业务验收缺失，而不是新的生产部署授权缺失。企业微信扫码继续暂停，数字云店未修改。

本次实际重读：本发布记录、`WECOM_INSTALL_RECOVERY_V1`、`V112_RELEASE_PREPARATION`，并追溯 `TOPOLOGY_RECOVERY_CHAIN_V1`；分别用于固定授权与制品、保持企微身份边界、保持知识/Sales 范围和防止跳过候选/回滚门禁。

#### 初始化工具逐文件追溯与候选浏览器接力

来源提交固定为 `92d8f9308aebbea4077c3e30124cb69840d1265c`。本机 `core.autocrlf=true`，Git archive 导出三个文件时转换为 CRLF；因此前述“原样”指程序内容未变，不能解释为 Git blob 字节完全相同。逐文件计算 Git blob 转 CRLF 后哈希，与生产执行文件原始 SHA-256 三项全部一致，差异仅为行尾。

| 文件 | Git blob SHA-256（LF） | 生产执行文件 SHA-256（CRLF） |
| --- | --- | --- |
| `scripts/init-platform-admin.js` | `7cae466f5f3b53e0b724f4d4f52fec013063d52fde3d4698e64000473cf8d7fd` | `a2432d4473bf71282107fb98885a014af5e67ef57838be97ac7c00ab456b4562` |
| `scripts/typescript-module-loader.js` | `e7ea4654db6dbe8d269a9c18e1e2fbb2e90ab8965327a8294c063b8df1e6e382` | `36be47293b353fa007c36106b0a3f9354d51d231e7aa95853a511366c19a0689` |
| `lib/auth/production-credentials.ts` | `287ccd055c5fe674f68b310f33dfb018af484230ea97bcd5033dd27c57fe6c97` | `bedbdfd79778ab56385a1030e8dd82d52f0f184515afbbc41538c53521732086` |

初始化进程返回 `FIRST_PLATFORM_ADMIN_CREATED`；中文编码修正后，数据库只读检查确认平台账号唯一、指定身份匹配、原企业账号仍为 2、`WecomAuthorization=0`。真实平台密码 HTTP 登录及身份验证通过，未因此宣称企业管理员或员工验收通过。

负责人明确尚未手工测试，要求代理继续候选验收，只在缺失凭据时由本人登录。可用浏览器清单无现成登录会话；已在 Codex 可见浏览器打开 `http://localhost:33225/login` 并确认登录表单可操作。等待负责人仅完成企业管理员登录，之后由代理检查企业后台/知识，再完成员工登录与 Sales 检查。无需重新申请同范围发布授权，切流仍以业务门禁为准。


#### 2026-09-21 标记验收企业真实账号闭环（候选未切流）

负责人明确授权使用已有平台凭据创建标记验收企业、开通管理员及员工、完成知识/Sales 操作；不重置原配精材账号。本节覆盖前文“生产业务数据未写入验收 fixture”和等待负责人企业账号登录的状态：本次通过真实网站 API 在候选共用数据库中写入获授权验收数据，不是数据库直插或伪造 session。

- 主验收企业：发布验收企业-非业务-release114-20260921155630，企业 ID cmuaybmw00000qf0rfntmrm5k。固定候选 Image ID 和应用提交均未变化。
- 真实 HTTP 验收通过：平台创建企业 201；企业管理员密码登录 200、读取自身企业 200、添加员工 201；员工密码登录 200。三种知识入口文字/TXT/MD 均 201，重新登录列出 3 份资料；员工 Sales 真实分析 200、返回本企业“十五个工作日”知识引用、确认回复 200，重新登录后作战记录仍可见。本次没有修改模型、使用 mock 或向真实客户发消息。这些属于真实 HTTP 业务验收，不冒充浏览器人工验收。
- 权限负向验证通过：企业管理员和员工访问平台 API 为 401；员工管理 API/知识管理 API 为 403；客户端指定其他企业上传知识为 400；指定原配精材 enterpriseId 分析为 404；授予 platform_admin 为 400；降权最后管理员为 409。
- **成员显示 FAIL**：管理员已创建且可登录，但 GET /api/admin 的 members 返回 0（预期 1）。当前固定代码 app/api/admin/route.ts 中 placeholder 正则 /TEST_ONLY|Bootstrap|Acceptance|example\.invalid/i 过滤邮箱；验收邮箱域 acceptance.invalid 命中。继续测试保留此失败，没有把断言删除后记为全通过。员工使用相同域，也受该显示过滤影响。属于标记验收数据触发的可复现限制，未证明所有正常邮箱受影响；不直接修改固定制品。
- 验收执行偏差：尝试用不可用的 python 修订本地脚本失败后，编排仍调用旧脚本，额外创建发布验收企业-非业务-release114-20260921155728（cmuaycvid0003qf0rle70a0o6），只有首位管理员。之后改用已验证 Node 工具并明确复用首个企业，不再创建第三个；两个企业均保留并标记，不执行未经授权删除。该偏差不能归因于产品自动重复开通。
- 凭据仅保存在既有本机 DPAPI 加密交付目录，真实密码/session 不进入本记录或 Git。两次原始失败及续跑 JSON 证据在本机 docs/acceptance/release114-20260921155630-result.json、release114-20260921155728-result.json、release114-20260921155630-continued-result.json（工作区根目录下）。续跑状态 PARTIAL_PASS_MEMBER_VISIBILITY_FAIL。
- 只读数据库核对：企业 3，网站开通 2，WecomAuthorization 0；原配精材用户仍 2、知识 0；主验收企业用户 2、知识 3。未按企业名称合并租户、未改变企微授权、未重置原账号。
- 验收后当前 v1.1.3 与 v1.1.4-rc1 候选均 healthy；公网与候选 health 均成功，公网代理上游仍 127.0.0.1:3224。切流次数仍为 0。已有备份和 v1.1.3 回滚版本保留；因已有新增业务写入，禁止用旧备份直接覆盖数据库。
- 切流结论：HOLD。成员可见性未通过；此外原审批清单第 6 项明确要求“现有企业管理员与 sales 登录”，标记企业结果不等于原配精材原账号结果，该项 NOT_TESTED。当前优先处理明确成员显示问题，不再要求负责人重复平台登录。解除成员显示问题后，若继续沿用第 6 项原账号门禁，只需要负责人提供原账号必要登录，不让负责人自行判断整套流程。
- GITHUB_CI_STATUS=CI_BLOCKED_NOT_RUN；DEVIATION_VALUE=非零（上述脚本误重跑与候选成员显示失败）；未更换制品、未切流、未修改数字云店。下一步最小动作是审查该过滤规则对合法成员的影响并确定最小修复及固定制品更新范围，不能在服务器现场改代码或擅自重建当前版本。


#### 成员显示最小修复与 rc2 候选准备

定位到 df8e3f6 引入的接口层 placeholder 过滤：查询已使用服务端 enterpriseId，页面只映射接口返回数组。没有基于该关键字隐藏合法成员的产品规则；该启发式造成可管理成员丢失。只移除 app/api/admin/route.ts 的成员关键字过滤，保留其他资料展示、tenant 查询、字段 select、认证和所有写接口不变。停用成员同样必须可见，才能由管理员启用。

在既有 enterprise-platform-loop 验收脚本增加 --member-visibility 独立模式：执行实际 GET handler，验证含关键词的管理员、员工及停用成员可见，其他企业成员不可见，401/403 请求不查询成员；不创建数据库 fixture、不改变既有完整模式。针对性检查 PASS_LOCAL。历史完整知识/Sales 验收复用，新增候选版本 v1.1.4-rc2，保留 rc1 制品不覆盖。

原配精材证据核查：2026-09-15 knowledge configuration 报告明确属于隔离 QA、提交 ae20a7e，不是原生产账号，因此不能覆盖本次候选第 6 项；当前保持 NOT_TESTED。本轮只更新此原记录，不新增审批文档。前次记录中代理产品名触发文本 lint，本次用等义“公网代理”描述已验证上游，不变更任何 gate 规则。


#### rc2 固定制品与针对性真实账号验收结果

- PR #52：https://github.com/yinuocheng123-cloud/qiweimarket/pull/52。应用来源提交 cf844ce87871bfcb225210cf80e53408c52fe147。相对 rc1 应用代码只删除成员 placeholder 过滤并直接返回租户查询结果；其他三个变化路径是已有验收脚本、原发布记录和索引。补充复核无新增权限/租户问题；未声称 GitHub reviewer 已批准。PR 暂不合并，等待原账号切流前门禁完成；后续记录提交只改本文，不改变该固定应用制品。
- 历史依据补充：2026-09-15-admin-console-v112.md 记录“成员沿用原占位过滤”，是继承实现的说明，不能据此把正常账号按邮箱关键字排除管理。实际修复没有替换验收邮箱。
- 本地针对性真实 GET handler 回归、TypeScript、lint PASS_LOCAL；精确差异四路径及相对既有基线的 23 路径集合保持。镜像 Build/TypeScript PASS。其余知识/Sales、迁移、认证、旧会话失效验证沿用未受影响的已有证据，不重复完整流程。
- GitHub run 35576992970 / 35576992952 的 10 项检查均 0 steps，注释确认付款/spending limit 阻止启动；保持 CI_BLOCKED_NOT_RUN，绝不标记 PASS。范围规则、required checks 和分支保护未修改。
- 新版本 v1.1.4-rc2，Docker Image ID sha256:17ed31016e69f3013128865553019d200d79a280254b439a11811d1095327f4e，OCI revision cf844ce87871bfcb225210cf80e53408c52fe147，OCI source https://github.com/yinuocheng123-cloud/qiweimarket。此 Image ID 不宣称为已发布 GHCR registry digest，镜像未推送 registry。
- 唯一离线包 marketclaw-v1.1.4-rc2.tar，263792640 bytes，SHA256 2bf38fef4703c5be931e47099e318845816a3e780e171cee4a148046b38f5d62。本地 Git archive 精确提交构建，未包含未跟踪脚本/凭据；SSH 传输后先核对完整包哈希，再导入核对 Image ID 和 OCI。rc1 镜像和离线包均保留。
- rc2 独立候选 marketclaw-v114rc2-candidate-app-1 / caddy-1，回环端口 3226，两者 healthy；本机 SSH 候选入口 http://localhost:33226/login。候选运行精确 Image ID，认证 build-info 确认版本/提交。沿用已有只读 Compose 配置和候选环境文件，不修改服务器应用源码，不执行新 migration。
- 复用同一企业 cmuaybmw00000qf0rfntmrm5k 的原管理员与员工凭据，真实登录通过；GET /api/admin 精确返回原两名 enabled 成员，邮箱保持 acceptance.invalid。客户端指定另一企业仍只返回本企业同一成员集；没有额外字段/密码哈希。平台、员工、未登录访问 admin 分别 401/403/401；企业管理员访问平台 401，员工知识管理 403。知识 3 份和原 Sales 作战记录可读。结果 PASS_TARGETED_REAL_ACCOUNTS，证据为工作区根 docs/acceptance/release114-20260921155630-rc2-result.json。没有新增业务写入、企业或模型调用。
- 现场复核：当前生产 v1.1.3、rc1、rc2 均 healthy；公网和 rc2 /api/health=200，知识开关 true，migration 14、失败 0，企业仍 3，WecomAuthorization 仍 0。公网代理上游保持 3224，切流次数仍 0。原 v1.1.3 回滚链与数据库备份保留，不清理误建企业或历史资产。
- 剩余门禁：第 6 项原配精材原管理员、原员工登录为 NOT_TESTED。已查历史报告属于旧版隔离 QA；现有安全交付文件清单只有平台和本次标记验收账号（另有服务器维护凭据），没有可复用的原企业账号凭据。不读密码哈希推断密码、不重置账号、不用新企业冒充。最小负责人动作是仅在 rc2 候选入口依次完成这两类原账号登录，或指出已授权安全凭据交付路径；后续业务检查由代理完成，无需重复平台登录。
- DEPLOY_STATUS=HOLD_ORIGINAL_ACCOUNT_LOGIN；成员显示修复 PASS_TARGETED_REAL_ACCOUNTS；PRODUCTION_TRAFFIC_CHANGED=false。本轮增量 DEVIATION_VALUE=0（按授权生成 rc2，不覆盖 rc1、不新增功能）；此前误建企业等历史偏差保留，不回写为零。


#### 两个原账号恢复：本地实现，旧版回滚撤销门禁阻塞

负责人授权最小生产恢复工具及必要认证版本迁移。只读精确核实：管理员 tenant001-bootstrap-admin / cnas-preprod-acceptance@example.invalid / TENANT_001 / admin / enabled=true；员工 cmt97yuna0001qp0qp1narbhv / tenant001-sales-test-only@example.invalid / TENANT_001 / sales / enabled=true。未查询密码值或密码哈希。

本地增加 User.authVersion 默认 0 的增量迁移、登录签发认证版本及每请求版本检查；无版本的历史会话按 0 兼容，只有被恢复账号提升至 1。平台管理员流程不修改。固定双账号恢复工具检查全部 ID/企业/邮箱/角色/启用状态和初始认证版本，在行锁事务内仅更新密码哈希与 authVersion；stdin 接收两份不同强密码、不输出秘密、重复执行拒绝。此工具仍为待发布审查实现，不是已经执行的生产恢复。

本地定向模块测试 PASS：输入目标任一字段错误拒绝、数据库目标不匹配拒绝、模拟事务并发仅一次成功、旧密码验证失败、旧版本/无版本会话拒绝、新密码与版本可用、用户身份不变。Prisma client generate 和 TypeScript PASS。尚未执行真实 PostgreSQL 恢复/迁移验收，不能将模拟事务测试宣称为数据库并发验收。

回滚兼容性实验使用固定 v1.1.3 提交 e6d6224b8be3485da8eb47352e1f7bee44916411 的真实 lib/auth-mode.ts，与新认证模块共享同一本地模拟账号和 QA 签名会话。恢复前两者接受；将 authVersion 从 0 提升至 1 后，新模块拒绝，v1.1.3 仍接受。结果 NEW_RUNTIME_REVOCATION=PASS、V113_ROLLBACK_REACCEPTS_REVOKED_QA_SESSION=CONFIRMED。原因是旧运行时既不读取版本也不把会话绑定密码哈希；临时停用再启用不能解决。rc2 同样不具备该校验。

当前唯一阻塞是既定 v1.1.3 直接回滚链无法保持密码恢复后的撤销保证；不能只用健康恢复冒充安全回滚。本轮没有生成生产密码、没有恢复账号、没有执行迁移、没有构建覆盖 rc2、没有切流。新增代码保留于开发分支供审查；需要明确独立兼容回滚制品的发布范围后，才能把恢复与安全切流路径闭合。既有制品、数据、平台账号和历史验收证据保留。


#### 兼容回滚制品授权与真实数据库验收

负责人已明确授权独立兼容回滚制品和回滚对象更新，本节覆盖上节待授权状态。回滚分支 codex/v113-session-revocation-rollback 直接基于原 v1.1.3 e6d6224，仅修改登录签发、会话解析、每请求校验和 Prisma User 字段四文件；不包含平台管理、恢复工具或新后台功能。新版本拟为 v1.1.3-session-recovery.1，新候选为 v1.1.4-rc3，原 v1.1.3、rc2 保留且恢复后不再作为直接回滚目标。新增独立工作树仅用于不同源基线的必要回滚制品构建，发布完成前保留，不作为新的长期主线。

真实本地 PostgreSQL（专用 127.0.0.1:55441/recovery_qa）已通过 15 项迁移、第二个密码更新强制失败后的整笔事务回滚、企业目标不匹配拒绝、独立进程并发仅一次成功、非目标企业账号完全不变。不会用模拟事务结果冒充这些数据库结果。既有模块测试与 TypeScript 同时通过。

同一版本化 scope gate 保留原 23 路径规则，为此授权增量明确增加 Dockerfile、精确 migration 和三个恢复/验收脚本，共 28 个精确路径，额外文件/额外迁移/错误基线仍拒绝。未放宽认证、租户或凭据规则。两个固定制品共用上述数据库完成真实 HTTP 撤销及重新登录验收后，才允许生产迁移和恢复。

正常应用回滚只更改已验证的应用上游，必须保留恢复后的 passwordHash/authVersion，不执行旧备份覆盖；数据库恢复是单独的数据灾难处理，不能作为普通应用回滚步骤。GitHub CI 沿用已批准本地证据规则，未运行保持 CI_BLOCKED_NOT_RUN。

补充逐请求响应审查：状态接口原本在 try 外执行身份检查，认证拒绝会落入框架 500。候选及兼容回滚均仅补充此认证异常的明确 401，不改变状态数据查询。回滚现在为五个精确文件；候选恢复增量集合为 29 个精确路径，历史 23 路径规则保留。针对性测试证明撤销会话返回 401 且业务读取次数为零，有效会话仍为 200；固定镜像测试的原有 401 断言保留。生产依赖下载出现两次网络中断后，独立构建生产依赖阶段成功；没有更换依赖、关闭校验或生成覆盖原制品。

#### 双固定制品验收及恢复前备份完成（尚未生产恢复）

- 候选 v1.1.4-rc3：源码 4ba254ecbe096a169babfa2a049938f616c0b14d；Docker Image ID sha256:e770d1c04aeb57a44f1e74168b194a4cc8a6e2f016a2be3dfad8d849d1acd3d0；离线包 263783936 bytes，SHA256 8dc4dedd21ad72ea39184f1bab8d71434ecce22ca0c517b443372668f6c8c58f。生产导入后的包哈希、Image ID、OCI 版本和 revision 全部匹配，尚未启动。
- 兼容回滚 v1.1.3-session-recovery.1：源码 548015f287bdf03bc3144a9d8ee587243bf53718；Docker Image ID sha256:5027fd26a6120ea856801d735536663041e1f03e756f7be48ae8c4388f8c8b6d；离线包 263291392 bytes，SHA256 d46e23a9a40a8b0dcf468d0487b3acd6c401844dbc6dd2037cb4a9e85140ce29。独立版本保留原 v1.1.3，不宣称 Image ID 是 registry digest。
- 两张实际固定镜像在隔离 PostgreSQL 15 个迁移的数据库上完成真实密码 HTTP 登录：先取得恢复前 cookie，再执行一次性恢复工具；两镜像旧密码均 401、真实旧会话访问 state 均 401；新密码登录 200、跨镜像新会话 state 200，admin/sales 管理边界分别 200/403，其他企业账号认证版本未变。FIXED_IMAGES_RECOVERY_PASS。Build/TypeScript、定向模块测试、lint 和 29 路径正负向范围检查 PASS_LOCAL；未重复未受影响的完整知识/Sales 流程。
- 新备份 v114-recovery-predeploy-20260921T105616Z 包含数据库、存储及必要配置；隔离恢复计数相符，本机安全备份目录逐文件哈希校验通过，SHA256SUMS 哈希 315d8367afb67c40c79bb6506ebfdab1001b70616faa76af03c66bf56945200d。当前生产仍为原 v1.1.3、3224、healthy，公网 health 200；生产数据库仍 14 个迁移，两个目标密码未恢复。
- 发布顺序固定：备份和双制品通过后增量迁移至 15；启动 3227 新候选和 3228 兼容回滚；先将公网从 3224 切至已验收的 3228，再恢复两个原账号；原账号登录与定向检查通过后切至 3227。恢复后的直接回滚目标只能是 3228，普通应用回滚不恢复数据库旧密码/认证版本。
- PR #53 最后代码 HEAD 4ba254e、PR #54 HEAD 548015f 已补充审查，无新增阻塞意见；本次文档提交只记录固定制品，不改变应用内容，不重建。GitHub CI 继续 CI_BLOCKED_NOT_RUN，沿用负责人明确批准的本地证据例外，禁止修改分支保护或冒充云端通过。

#### 实际恢复、切流与公网入口阻塞后的兼容回滚

- 普通合并完成：PR #52 -> 088b980e642d252656510da3b12035b8e091070b；PR #53 -> 46175cc0ae3a76c33486ddfa38bde2a287502270。合并后的应用内容与固定候选 4ba254e 完全一致，唯一新增差异为本发布记录。PR #54 合并至独立 codex/v113-rollback-base，合并提交 ff6f67d6d3ef5c93207e54a50411cc2520fa47ea；未把回滚代码合入应用 main。GitHub CI=CI_BLOCKED_NOT_RUN，无管理员绕过、无保护规则修改。
- 两个离线包均在服务器按完整 SHA256 校验，导入 Image ID/OCI 与本机匹配。恢复前数据库备份和隔离恢复通过；另补齐当前/候选运行 env，服务端权限 0600、CONFIG_SHA256SUMS 单独保留，未改变原 SHA256SUMS。本机 runtime-config-archive.dpapi.xml 为经 SSH 直接传入内存后 DPAPI 加密的配置归档，已验证解密往返，不保存明文配置副本。
- 生产唯一增量 20260921170000_user_auth_version 成功，14→15、失败0。新候选 3227 与兼容回滚 3228 均 healthy；同一标记验收企业的既有 admin/sales 真实登录、知识3份、原 Sales 记录读取、权限边界通过，未创建新的企业/账号/业务数据，未发起新的模型调用。
- 先将公网 3224→3228，固定快照 20260921T112312Z-switch-candidate-BeSZx1，SHA256 c9265a8935ffb5752eb125eb458581a66430d2da3ef006ddb058477d4e6b285b。公网 HTTPS health、标记员工真实登录和固定提交/企业检查通过后，执行镜像内已审查恢复工具。两个固定原配精材账号事务恢复成功，authVersion=1，ID、TENANT_001、admin/sales、enabled=true 保持不变；其他用户 authVersion 变化数0，平台账号未修改。密码分别随机生成并先存本机 DPAPI，SSH stdin 交付工具，没有输出密码/哈希/session。
- 两个原账号在 3227 与 3228 均为“密码恢复后登录通过”，不是旧密码兼容。实际企业=原配精材、业务包=原配精材基础资料；候选四页面、成员两人显示、知识读取、Sales 页面、外企业业务包404、员工管理403、企业账号平台401均通过；平台账号候选登录和平台列表通过。证据：工作区 docs/acceptance/yuanpei-recovered-candidate-and-rollback-result.json。首次测试错误地要求首页直接200；源码合同是307补齐本企业业务包/唯一客户，保留 first-redirect 失败记录后核对跳转参数与最终200，未修改应用或降低权限断言。
- 随后公网 3228→3227，切流前后严格门禁通过；快照 20260921T112632Z-switch-candidate-xmf0Xc，SHA256 4ccecb74b60a07e1861e03a64a4bd26607a88f8efcd4c8b736a7108626eb52ea。公网应用 admin 登录/API 200、原配精材身份正确、跨企业404，但 /admin 页面401。公网页面验收 FAIL，未记为全部完成。
- 唯一实际阻塞：现有站点级 HTTP Basic Auth，响应 WWW-Authenticate: Basic realm="Maxia Internal Test"。既有 vhost 在 server 级启用，/api/ 显式关闭该层；/login、/platform、/admin 均401。应用 session 不替代这层认证。根路径还有既有302到 /wecom-sidebar/customer-sandbox；不能将候选首页307合同原样冒充公网边缘合同。未读取 htpasswd、未关闭认证、未现场修改 vhost。现有安全文件目录没有可用站点认证凭据，浏览器清单只有本机候选登录页，没有已认证公网标签。
- 两次最初公网脚本 TypeError 发生在请求之前：PowerShell 将单元素 endpoints 数组展开为对象。无凭据复现后修正本机验收输入，保留 first-transport 与 endpoint-shape 记录；这不是生产网络故障。随后真实请求才确定上述 Basic Auth 阻塞。只读末尾盘点首次使用错误的 WebsiteProvisioning 表名，按 schema 改为 EnterpriseWebsiteProvisioning 后补完剩余计数，未写数据库。
- 按未通过公网入口门禁的方案，已实际从3227回滚到3228；严格 post-rollback 门禁通过。当前公网运行 v1.1.3-session-recovery.1 / 548015f287bdf03bc3144a9d8ee587243bf53718 / Image ID sha256:5027fd26a6120ea856801d735536663041e1f03e756f7be48ae8c4388f8c8b6d，health200、容器healthy。回滚后两个原账号公网密码登录/API及TENANT_001身份再次通过，新密码/authVersion=1保留，未恢复数据库、未恢复旧凭据。rc3保持独立健康候选。
- 数据复核：原配精材客户1、作战记录7、知识0保持；总企业3、网站开通2、平台管理员1、企微授权0保持。原主验收企业及此前误建的标记企业均保留，本轮没有新增开通或删除；企微扫码仍暂停。
- 安全取密仍在本机 secure-backups/v114-platform-owner：平台 Copy-platform-password.cmd，原配精材分别 Copy-yuanpei-admin-password.cmd / Copy-yuanpei-sales-password.cmd；DPAPI 限当前 Windows 用户，脚本只复制到剪贴板、不回显密码。三个公网入口分别 /platform、/admin、/，目前后台/登录页不能宣称已可用。
- 只读资产盘点：当前兼容回滚和rc3候选各约1.07GB镜像；原v1.1.3、rc1、rc2、v1.1.1及已有历史制品仍在，原v1.1.3不再是恢复后的直接切流目标。两新离线包合计527075328 bytes。当前发布未完成、且有明确历史保留要求，本轮可自动清理=0，没有删除任何历史资产；实际可回收空间需后续共享层去重审计与单独清理授权，不把镜像标称大小相加冒充可回收空间。
- RELEASE_STATUS=ROLLED_BACK_COMPATIBLE_PUBLIC_ENTRY_AUTH_BLOCKED；ROLLBACK_READY=PASS_ACTUALLY_EXERCISED；PASSWORD_RECOVERY=PASS；CANDIDATE_ORIGINAL_ACCOUNT_LOGIN=PASS_AFTER_RECOVERY；PUBLIC_PLATFORM_PAGE=BLOCKED_BASIC_AUTH；PRODUCTION_CHANGED=true。DEVIATION_VALUE=非零（上述验收脚本合同/参数错误，以及当前公网入口阻塞导致按方案回滚），未扩大产品功能、未改变其他站点。
- 下一步只需负责人指出历史站点 Basic Auth 的已有安全凭据文件或已登录该认证的浏览器标签；不能索要聊天明文密码、擅自重置或取消认证。取得合法访问后复用全部有效证据，仅补公网页面验收并按已授权切流流程继续，无需重开完整发布审批。


### 2026-09-22：按负责人授权移除历史站点测试认证（配置变更，应用制品不变）

- 单一目标：在应用认证/角色/企业隔离补验通过后，仅取消 market.zhengmu.cn HTTPS server 级 Maxia Internal Test；不读取 htpasswd，不修改其他域名、SSH、应用账号、数据库或镜像。rc3 与兼容回滚的固定身份沿用上节。
- 已读取最近的本记录、2026-09-20-wecom-install-recovery-v1、2026-09-15-v112-release-preparation，以及相关 2026-09-09-topology-recovery-chain-v1 原始记录。前者固定恢复后账号和制品，后者要求新配置下切流和回滚均保留完整来源校验。
- 当前公网仍为 v1.1.3-session-recovery.1 / 3228；rc3 / 3227 保持候选。fresh read-only 确认目标 vhost SHA256=4857a9898a8b8abc10eb7f6067c7b6efbae9dcf7a0c493f28c65b648f5d2ea4b、两份 include 哈希不变。唯一字节差异：删除 server 级 realm 和对应 password-file 指令，改为显式 auth_basic off；新配置 SHA256=c434b388e3264802476e1b6fd768056c072c8f8b59e9f29bd013282476751f9e。独立历史预览 realm、路由、证书和 upstream 不变。
- 认证补验：rc3 匿名后台307登录，平台/成员/知识/客户/Sales/测试会话 GET 或空 POST 均401；内容导入503 INTAKE_DISABLED。原配精材两个恢复账号及平台账号真实密码登录、角色与跨企业业务包边界通过。原账号结论为“密码恢复后登录通过”。同域历史 cnas 预览 admin 页面307、admin/customer/state API401；公开 build-info 仅为该历史版本元信息，不作为业务访问通过依据。
- 配置工具保留旧精确哈希，并增加显式的新完整哈希版本；拒绝任意新哈希、混合版本、额外路由和 include 变化。回滚快照绑定明确验证后的版本哈希，不自动检测或降级。新变更脚本备份原 vhost/upstream、同目录原子替换、nginx -t/reload/HTTPS health；失败恢复原配置。正常应用回滚仍保留当前密码/authVersion。
- 本次只复用已批准的固定镜像和应用验证证据；针对配置执行精确差异审查、匿名边界、三角色真实登录及拓扑状态/故障恢复测试。不重新构建，不重复账号恢复、业务写入或付费模型调用。GitHub CI 沿用 CI_BLOCKED_NOT_RUN，不冒称通过。
- 配置恢复方式：使用脚本返回备份目录的 vhost.before，先核对旧完整哈希及未改变的 upstream/include，原子恢复目标 vhost，nginx -t 后 reload，并使用旧精确配置版本验证；不要恢复数据库或旧密码。实际备份路径、GitHub提交、切流与公网结果待执行后追加。
- 本地结果：新旧配置各 recoveryChainTests=PASS（positive=13、negative=15，实际执行已签入 shell + Node 工具，主机为隔离替身）；新脚本 dry-run/实际转换/配置测试失败/reload失败/health失败恢复通过；精确哈希七阶段及额外路由/include/混合版本负向通过。配置增量逐项审查限9路径：转换工具、执行脚本、两处原校验工具、两个针对性测试、scope-guard 精确名称与主记录/索引。无 app/lib/prisma/proxy/Dockerfile 差异。

#### 2026-09-22 实际发布结果（不重建应用，不重复恢复账号）

- PR #56 HEAD=818fea7c5ed6cde7be7f78ecbec3cb38c224cf8a，经9路径审查后正常合并，MERGE_COMMIT=7c3a2fd215f5abb31a2af9a82ad9085c3dec9ea2。合并前后配置代码一致，应用/认证/数据库代码无差异。GitHub两工作流的 annotations 均确认支付/额度导致作业未启动，仍为 CI_BLOCKED_NOT_RUN；未修改分支保护或使用 admin bypass。scopeGuard/回归通过；额外旧 named-topology 沙箱运行长时间无输出未计PASS，已通过的新旧完整实际 shell 恢复链及精确来源测试作为本次变更证据。
- 发布工具来自该合并提交 git archive；SHA256=d36d101fc2fe34e955c12d11d827943a10b9fc4968d3039e965971269ec2f74b，服务端再次核对后解包到 /opt/marketclaw/execution-packages/application-auth-7c3a2fd。没有现场编辑服务器源码。原 vhost 已离线保存至本机 secure-backups/application-auth-20260922/market.zhengmu.cn.conf.before，SHA256 与旧完整配置一致。
- 实际配置备份=/opt/marketclaw/release-artifacts/v114-recovery-cutover-evidence/application-auth-tBP3c772（vhost.before/upstream.before/SHA256SUMS）。dry-run通过后执行：新完整配置哈希 c434b388e3264802476e1b6fd768056c072c8f8b59e9f29bd013282476751f9e；nginx语法检查/reload/HTTPS health通过。已有其他域名 MIME 警告只记录，未修改。
- 公网 /login=200，/admin 匿名307登录，/api/admin匿名401，均无 Basic challenge；不是只以登录页200判定安全。之后3228→3227严格切流通过，快照ID=20260922T040313Z-switch-candidate-Hg8krK，SHA256=84a53e5831dbc6a499944bf686d8217dfb72cd12e44e18baeada350fb5788d79。新配置 acceptance 门禁通过，回滚 dry-run也通过。
- RUNNING_VERSION=v1.1.4-rc3；RUNNING_COMMIT=4ba254ecbe096a169babfa2a049938f616c0b14d；RUNNING_IMAGE_ID=sha256:e770d1c04aeb57a44f1e74168b194a4cc8a6e2f016a2be3dfad8d849d1acd3d0（离线 Image ID，不是 GHCR digest）。当前 app healthy，公网 HTTPS /api/health=200。
- ROLLBACK_VERSION=v1.1.3-session-recovery.1；COMMIT=548015f287bdf03bc3144a9d8ee587243bf53718；IMAGE_ID=sha256:5027fd26a6120ea856801d735536663041e1f03e756f7be48ae8c4388f8c8b6d；3228 healthy/health200。回滚需用新工具包与 APPLICATION_AUTH_V1 完整配置哈希，ACTIVE/ROLLBACK_PORT=3228、CANDIDATE_PORT=3227、DARK_PORT=3226；执行原 nginx-atomic.sh rollback-verified，保留当前数据库及authVersion。原v1.1.3仍保留，但不能直接切回。
- 公网实际密码 HTTP 登录（不是伪造session）：平台10174426@qq.com登录200，/platform及企业列表200，企业私有知识403；原配精材admin登录200、四管理页200、企业/BusinessPack身份正确；原配精材sales登录200、Sales入口200、管理/知识API403；两类企业账号访问平台401、外企业业务包404。结论为“密码恢复后登录通过”，不是旧密码兼容；没有声称负责人浏览器扫码通过。证据：工作区 docs/acceptance/yuanpei-recovered-public-result.json。
- 已开通的主验收企业 cmuaybmw00000qf0rfntmrm5k（发布验收企业-非业务-release114-20260921155630）沿用既有admin/sales；公网两个账号登录及GET读取通过，知识资料3份和既有作战记录cmuaydqmz000kqf0rjh35lazq存在。开通→成员→上传→员工使用的原有有效证据复用。本轮新建企业0、业务写入0、模型调用0；误建标记企业保留，不冒充原配精材。证据：docs/acceptance/rc3-public-existing-enterprise-readonly.json。
- 自动审批曾拒绝复用旧验收启动脚本，担心包含开通写入；未执行被拒操作。完整审查并改用仅登录POST与两个GET的独立只读脚本后获准执行并通过，没有绕过审批或重复创建企业。
- 只读复核：15项迁移已完成、失败0；本次无migration。两个固定原账号仍 TENANT_001/admin或sales/enabled=true/authVersion=1，平台账号未恢复。AUTH_MODE=required，MARKETCLAW_KNOWLEDGE_V1_ENABLED=true；企业3、网站开通记录2、企微授权0。其他域名配置聚合SHA256前后均55d171d83d60e006202824145aff119d47825bf5ee0d288587b097882046d420，数字云店未变。
- 入口：https://market.zhengmu.cn/platform；企业后台 /admin；销售 /。平台账号10174426@qq.com，安全取密仍为本机 secure-backups/v114-platform-owner/Copy-platform-password.cmd（同一Windows用户DPAPI解密，仅复制剪贴板，不显示聊天/日志）；两个企业账号取密方式同上节，未重新恢复密码。
- 生命周期只读盘点复用：N=rc3固定镜像，N-1=会话撤销兼容回滚；原v1.1.3/rc1/rc2/v1.1.1及已有历史资产按明确要求保留；配置工具归档与原配置备份为本次可恢复资产。磁盘约30.8GiB可用，本轮删除0，可自动清理0。企业微信扫码继续暂停。
- DEPLOY_STATUS=PASS；PUBLIC_AUTHENTICATION_AND_ROLE_TENANT_CHECKS=PASS；ROLLBACK_READY=PASS；PRODUCTION_CHANGED=true；BLOCKER=NONE。DEVIATION_VALUE=最小必要配置校验兼容修订（9路径，无业务扩展）；一次审批拒绝经证明只读的替代检查消除。下一步：负责人可直接使用公网平台总后台；不再存在历史Basic Auth取密阻塞。


### 2026-09-23：整木智库真实安装失败定位（服务商访问 IP 限制）

- 负责人已确认：优势文化企微名称为整木智库，CorpID=wwfa24a4e1df33d34a；杭育CorpID=ww364278ed8f2b9484。A/B均为发布验收记录，不能改名代表真实企业，也不得转移其账号/知识/客户。两家原自建应用保留；本轮按负责人授权先优势文化、后杭育，使用安装测试，页面90天限制，不宣称长期正式接入。
- 真实失败时间：2026-09-23T08:48:38.726155318Z（北京时间16:48:38）。实际活动upstream=3227，容器marketclaw-v114rc3-candidate-app-1；版本v1.1.4-rc3，提交4ba254ecbe096a169babfa2a049938f616c0b14d，Image ID sha256:e770d1c04aeb57a44f1e74168b194a4cc8a6e2f016a2be3dfad8d849d1acd3d0，healthy。
- 实际脱敏日志：route=command（/api/wecom/command）、operation=handle_instruction、InfoType=create_auth、phase=exchange、errorCode=WECOM_AUTH_CODE_EXCHANGE_FAILED、causeName=WecomProviderError、causeCode=WECOM_60020；correlationId=1b01e7ba-6ce0-4a58-acee-f3d3505d86c1。只提取允许字段，未输出XML、AuthCode、永久码、secret、token或数据库凭据。
- 对应时间的授权尝试：创建08:48:38.310Z、更新08:48:38.717Z；suiteId=wwae11000262742fc3，status=reauthorization_required，lastErrorCode=WECOM_AUTH_CODE_EXCHANGE_FAILED；AuthCode密文=false、永久码密文=false、CorpID/CorpName=null、completedAt=null。目标CorpID没有授权关系。这次未能取得可用的持久永久码，未进入企业开通事务，不能通过重跑开通事务恢复。CorpID未从提供商响应落库，目标归属来自负责人本次扫码陈述，不伪称数据库已验证身份。
- 最小诊断在同一生产容器中仅调用官方 /cgi-bin/service/get_suite_token，现有SuiteTicket/Secret只在内存使用并发送至原企业微信官方主机；HTTP200但业务errcode=60020，providerReportedIps=[123.60.14.103]，tokenReceived=false。诊断未使用AuthCode、未调用永久码接口、未写数据库。证明当前应用凭证获取被服务商IP白名单限制拒绝；本次原回调日志只记录exchange整体阶段，不能据此单独证明原回调是否曾进入后续永久码子接口。
- ROOT_CAUSE=PROVIDER_IP_ALLOWLIST_REJECTION_60020；RECOVERY_STATUS=NOT_RECOVERABLE_FROM_CURRENT_ATTEMPT；APP_CODE_CHANGE=NONE；SERVER_CONFIG_CHANGE=NONE；新镜像/迁移/恢复重试=0。独立诊断证据：工作区 docs/acceptance/20260923-wecom-provider-ip-diagnostic.json；回调与尝试证据：docs/acceptance/20260923-wecom-install-failure-redacted.txt。
- 唯一下一步：将已核实出口IP 123.60.14.103 加入当前服务商的IP白名单，保留已有条目，不改两家自建应用。配置完成后先从同一容器验证get_suite_token成功且不输出token，再安排整木智库管理员重新获取一次新授权码；现尝试已清除旧码且标为重新授权，不能复用旧码，不手工伪造active。目前配置尚未修复，不让负责人现在重复扫码，杭育暂不推进。
- 补记此前准备检查的局限：配置存在、SuiteTicket持续更新、回调验签拒绝和health通过，不能证明服务商出站API白名单已通过；本次发现的缺口是实际get_suite_token调用门禁。未把失败归因于菜单/浏览器，也不把本地授权0解释为历史从未授权。


#### 2026-09-23 服务商IP白名单修正后验证

- 配置位置：当前MarketClaw所属企业微信服务商管理后台的服务商级“IP白名单”（应用SuiteID=wwae11000262742fc3）。由负责人操作并确认加入123.60.14.103、保留原有条目；本轮没有读取其后台界面，不将未经现场核实的菜单层级写成事实。不是改两家企业自建应用的配置。
- 2026-09-23T09:24:44Z（北京时间17:24:44），活动upstream仍3227，当前容器marketclaw-v114rc3-candidate-app-1，v1.1.4-rc3 / 4ba254ecbe096a169babfa2a049938f616c0b14d，healthy。仅执行一次官方get_suite_token：HTTP200、errcode=0、tokenReceived=true，SUITE_TOKEN_VERIFICATION=PASS，此前60020阻塞已解除。
- 现有SuiteSecret/SuiteTicket只在生产容器内存使用，token不回显、不落文件或日志；仅保存状态布尔值及错误码，结束后清除临时引用。旧AuthCode未读取/未重试，永久码接口未调用，数据库无写入，未重建镜像或重跑已通过的发布验收。脱敏证据：工作区docs/acceptance/20260923-wecom-suite-token-after-allowlist.txt。
- 已通知负责人仅用整木智库管理员发起一次新的“安装测试”，CorpID必须为wwfa24a4e1df33d34a。真实授权/映射/登录仍PENDING，凭证获取PASS不等同于安装成功；继续遵守页面90天测试接入限制，杭育暂缓、A/B原样保留。下一步待新回调后检查授权active、CorpID到独立企业映射、安装管理员绑定和实际登录结果；不伪造session或active。


#### 2026-09-23 整木智库新安装落库核验（成功，真实登录待手机确认）

- 本节替代上一节“等待新回调”的当前状态，不改写此前60020失败事实。最新尝试创建于2026-09-23T09:26:49.603Z，09:26:50.351Z完成（北京时间17:26:50）；SuiteID=wwae11000262742fc3，status=completed，lastErrorCode=null。完成尝试与正式授权记录的授权码指纹匹配（不输出指纹）；临时授权码及尝试级永久码密文已按完成规则清除，正式WecomAuthorization中的永久码仍加密持久化。白名单修正后的活动容器日志未发现wecom_authorization_failure事件。没有重试旧授权码。
- 正式授权authorizationStatus=active、cancelledAt=null；提供商返回并存储的corpId=wpBti9DwAAIl5TZJ5Kggk0NjCoyQ_qAw、corpName=整木智库。独立企业ID=cmudwfh820001lm0ri2r5d0a2，创建时间09:26:50.355Z，不是A/B，不是按企业名称合并的关系。
- 在当前生产容器使用已有加密永久码，调用官方service/v2/get_auth_info只读核验：上述wp标识返回errcode=0、同一corpId、corpName=整木智库且存在授权应用。证明永久码能够解密并被提供商接受，不只是数据库字段非空；secret/ticket/token/永久码均不输出、不写入诊断日志。诊断业务写入0、一次性授权码使用0、镜像重建0。
- 身份证据边界：负责人提供的明文CorpID=wwfa24a4e1df33d34a，官方此次授权返回wpBti9DwAAIl5TZJ5Kggk0NjCoyQ_qAw。用ww标识执行同一只读授权信息查询返回710000，未返回企业元信息；不能将这一诊断当成本次安装失败，因为canonical wp查询成功。当前常规provider级转换凭据配置未发现，尚无独立ID转换证据证明ww与wp的一一对应。记录“负责人确认本次安装企业为整木智库（优势文化）+提供商返回整木智库”这一上下文，但不靠名称断言精确ID转换已通过，不改写存储的提供商标识、不合并租户。
- 安装管理员userId=cmudwfh870003lm0r4dnxnya4，role=admin、enabled=true；WecomEmployeeBinding中的suiteId/corpId/enterpriseId/userId及安装者企微userId匹配本次完成尝试。管理员没有网站密码，属于企微OAuth开通，不伪称网站密码登录已通过。企业现有成员1、有效管理员1；尚无员工账号/绑定，员工实际登录未验收。
- 使用已有DPAPI保护的平台凭据完成公网真实密码登录后，GET /api/platform/enterprises显示该独立企业：name=整木智库，memberCount=1、activeAdministratorCount=1、wecomAuthorizationCount=1、websiteProvisionedAt=null。A/B名称未变；本轮人工新建企业0、修改企业0，没有将验收数据转交真实企业，杭育继续暂缓。
- 公网登录入口https://market.zhengmu.cn/wecom：307进入/api/wecom/oauth/start，再302到官方open.weixin.qq.com OAuth；appid为目标SuiteID，redirect_uri=https://market.zhengmu.cn/api/wecom/oauth/callback，scope=snsapi_base，state cookie已签发。仅验证跳转合同，未伪造session、未把入口可达当成安装管理员登录通过。回调源码要求真实OAuth身份、active授权、同企业有效员工绑定后才签发应用session。
- 唯一当前用户动作：用刚才整木智库安装管理员身份在企业微信内打开上述/wecom链接，提供实际落地结果；这是登录验收，不需要重新安装或扫码。成功登录后企业后台入口为https://market.zhengmu.cn/admin。REAL_ADMIN_OAUTH_LOGIN=PENDING_PHONE；PLATFORM_ENTERPRISE_VISIBLE=PASS；INSTALLER_BINDING=PASS；AUTHORIZATION_ACTIVE=PASS；PERMANENT_CODE_PROVIDER_VALIDATION=PASS；PLAIN_TO_OPEN_CORP_ID_MAPPING=NOT_INDEPENDENTLY_VERIFIED。继续标记安装测试接入及页面90天限制，不宣称长期正式接入或全部登录验收完成。
- 脱敏证据沿用工作区docs/acceptance/20260923-zhengmu-install-result.txt、20260923-zhengmu-provider-identity-result.txt、20260923-zhengmu-platform-visible.json、20260923-zhengmu-authoritative-auth-info.json。应用制品、生产配置、A/B及杭育记录未修改。本节只补现有Master，不新增审批文档。


#### 2026-09-23 测试授权安装后 OAuth 被平台拦截的只读核验

- 唯一目标：定位负责人实际打开/wecom后“该应用未发布上线”“当前应用为测试授权，请扫描测试授权码安装使用”的原因，保留已完成安装、永久码和原绑定；不重复安装，不改A/B，不推进杭育。已重读总纲、最近主记录、WECOM_INSTALL_RECOVERY_V1、V112_RELEASE_PREPARATION及直接相关WECOM_THIRD_PARTY_FIRST_AUTH_V1；后者明确真实OAuth尚未验收，合成测试不能替代本次平台身份校验。本节更新现有Master，不新增审批文档。
- 实际生产容器仍marketclaw-v114rc3-candidate-app-1，healthy，Image ID sha256:e770d1c04aeb57a44f1e74168b194a4cc8a6e2f016a2be3dfad8d849d1acd3d0。公网实际跳转：/wecom=307 -> /api/wecom/oauth/start=302 -> https://open.weixin.qq.com/connect/oauth2/authorize；appid=wwae11000262742fc3，redirect_uri=https://market.zhengmu.cn/api/wecom/oauth/callback，response_type=code，scope=snsapi_base，带state、#wechat_redirect并设置state cookie。没有跳到open.work.weixin.qq.com/3rdapp/install，没有pre_auth_code或安装回调地址。不输出state或cookie。
- 已通过本机HTTP读取官方文档正文（web工具抓取失败不等于官方文档不存在）：/document/path/91120明确第三方OAuth使用SuiteID，当前端点、appid、scope和回调地址构造符合这一合同；/document/path/90597给出安装入口，与当前登录入口不同。尚未从服务商后台核对可信域名配置，不把参数正确等同于完整实际登录通过，也不把标识换成CorpID/AgentID来猜测绕过测试限制。
- 官方只读接口新证据：get_auth_info errcode=0，授权仍active，企业仍wpBti9DwAAIl5TZJ5Kggk0NjCoyQ_qAw / 整木智库；agentid=1000005、name=MarketClaw、auth_mode=1（成员授权）、is_customized_app=false，可见用户/部门/标签列表均空。get_admin_list errcode=0、adminCount=0。成员授权模式下管理员列表为空不能证明安装者不是企业系统管理员，见官方94496；此前“安装管理员绑定有效”仅指MarketClaw安装者与本地admin绑定一致，不代表已独立确认其企微管理员权限或可使用资格。
- get_agent errcode=0、close=0，已安装应用主页实际为https://market.zhengmu.cn/，不是/wecom；该根路径公网302到/wecom-sidebar/customer-sandbox，不能直接当作已完成OAuth的入口。当前用户明确访问/wecom的失败不能单独归因于此主页差异，未改动提供商主页或生产路由。
- 进一步交叉核验：对现有绑定安装者调用check_member_auth，errcode=0、is_member_auth=false；list_member_auth errcode=0、member_auth_list为空、next_cursor为空（不是只取首页遗漏）；读取同一安装者user/get返回60011，不能取得独立的open_userid转换证据。未输出安装者真实标识，仅记录已绑定ID以wo开头。上述接口证明当前提供商没有返回可使用该应用的已授权成员，不能以本地active记录替代成员授权。
- 官方/document/path/94496明确：未授权成员打开第三方OAuth链接时会进入安装授权流程；成员授权模式须核对该成员自己的使用授权。当前“授权成员列表为空”与负责人遇到测试安装/未上线提示相符，是已证实的提供商侧资格缺口；后台为何未形成成员使用授权、手机当前身份是否与安装者一致，仍需页面证据，不能宣称全部根因闭环。官方90595支持未正式上线应用的安装测试，现有证据不支持要求正式上架作为本次修复。
- 回调日志证据边界：目标站点现有旧访问日志最后写入为6月，全局access.log最后为9月16日；实际http层access_log off，目标vhost未显式开启。活动应用自09:26起没有OAuth路径/状态日志；回调代码捕获异常后仅重定向，不记录成功/失败明细。因此无法从现有日志确认本次是否到达/api/wecom/oauth/callback，不能以空日志断言从未到达；两条提示不是本地/wecom/status的文案，没有证据归因为UNBOUND_EMPLOYEE。未为取证临时修改Nginx、增加全量查询参数日志或热改服务器代码。
- 服务商浏览器只尝试读取一次，返回Browsers: nodeRepl.fetch request failed，无可用标签；未循环排查扩展。已用官方API核对当前安装的模式、主页及成员范围，但无法从API确定后台测试名单和界面控制项。下一最小动作：查看整木智库已安装MarketClaw详情页的“授权方式/可见范围或已授权成员”当前截图（遮盖密钥），仅补这项页面证据后确定最小配置修正；当前不要求再次扫码或盲目重试登录。协议已核对的入口仍https://market.zhengmu.cn/wecom，但实际可用状态BLOCKED_PROVIDER_MEMBER_ACCESS，未交付为已验证可用。
- 已保存脱敏证据：工作区docs/acceptance/20260923-zhengmu-oauth-diagnostic.txt、20260923-zhengmu-installer-member-auth.txt、20260923-zhengmu-member-visibility.txt；官方公开正文20260923-official-91120/94496/94513/94514/90595/100779/100073.txt。凭据只在当前容器内存发送官方接口，不回显、不写诊断文件；业务写入0、授权变更0、代码变更0、部署0。AUTHORIZATION_ACTIVE=PASS；PERMANENT_CODE_RETAINED=PASS；LOCAL_INSTALLER_BINDING_RETAINED=PASS；PROVIDER_MEMBER_ACCESS=FAIL；REAL_OAUTH_LOGIN=BLOCKED；OAUTH_CALLBACK_ARRIVAL=UNVERIFIED_LOG_COVERAGE_MISSING；REQUIRE_FORMAL_PUBLICATION=NOT_ESTABLISHED。


#### 2026-09-23 18:25 当前管理员授权状态复核（覆盖上一轮当前状态结论）

- 负责人最新页面信息：AgentId=1000005、企业管理员授权使用、可见5人（含两位同名程道敖）、免费试用2026-09-20至2026-09-27。本轮以新鲜官方接口复核，未修改授权、可见范围、永久码、本地绑定或企业数据；不要求重装。上一节PROVIDER_MEMBER_ACCESS=FAIL仅描述当时查询结果，不再表示当前状态；不能将成员授权列表为空推广为管理员授权模式无人可用。
- 2026-09-23T10:25:32Z起，实际活动容器healthy，Image ID仍sha256:e770d1c04aeb57a44f1e74168b194a4cc8a6e2f016a2be3dfad8d849d1acd3d0。执行前逐项assert运行SuiteID=wwae11000262742fc3、授权键corpId=wpBti9DwAAIl5TZJ5Kggk0NjCoyQ_qAw、enterpriseId=cmudwfh820001lm0ri2r5d0a2、agentId=1000005，不按企业名称检索。提供商返回同一corpId / 整木智库、单一agentid=1000005 / MarketClaw。
- get_auth_info在10:25:33.437Z返回errcode=0、auth_mode=0（管理员授权）、allow_user=5、allow_party/allow_tag为空；get_agent交叉返回5名可见成员、close=0。现在不调用仅适用于成员授权模式的list_member_auth/check_member_auth来判断使用资格。安装者在两个接口的可见成员标识中精确匹配，user/get返回errcode=0、status=1；目前官方成员使用资格复核通过，真实OAuth仍需本人完成。
- get_admin_list返回两名auth_type=1的应用管理员，标识SHA256前12位分别9e29aed77b28、9378cc4c43e1。安装尝试authUserId、本地WecomEmployeeBinding.wecomUserId与第二位9378cc4c43e1精确一致（实际标识末尾BH9neMw），其本地User=cmudwfh870003lm0r4dnxnya4、role=admin、enabled=true、企业ID不变。另一位应用管理员9e29aed77b28（标识末尾Ds8Ed-GQ）是不同成员；不能因同名自动绑定或授予本地账号权限。
- 姓名证据边界：五次user/get返回的name均为对应wo开头成员标识而非真实姓名，userid/open_userid一致。因此可以区分实际成员及确认安装者绑定，但不能独立将截图里的两行“程道敖”与这两个管理员逐行对应；不按姓名或列表顺序推断。一次真实OAuth返回的CorpId/UserId才是当前手机身份的依据，未伪造会话。
- 授权变更处理证据：本地WecomAuthorization.updatedAt=2026-09-23T10:22:35.260Z（北京时间18:22:35），晚于原安装完成09:26:50.351Z；authorizedAt不变、永久码仍加密保存、active不变。该企业只有原completed安装尝试，没有新安装尝试。当前运行代码change_auth路径会验签/解密后按suiteId+AuthCorpId找到现有授权，使用已存永久码读取get_auth_info，再更新agentId/active及updatedAt；不重新换码、不创建企业、也不缓存授权模式/可见列表。以上与成功处理授权变更一致，是间接证据；09:26起未见结构化授权失败。成功回调未逐条记日志且边缘访问日志未覆盖，无法直接确认该时间点的InfoType或HTTP响应，CHANGE_AUTH_RECEIPT=DIRECT_LOG_UNAVAILABLE，不能将推断写成日志已证实。
- 试用核验：get_auth_info的edition_info同一agent1000005返回edition_id=sp20e14241cab570d1、edition_name=基础版、app_status=1（限时试用）、expired_time=1790514071，即2026-09-27T13:01:11Z / 北京时间2026-09-27 21:01:11。页面所述7天对应应用版本试用；接口只证明当前限时试用及到期时刻，开始日期来自负责人页面。当前尚未到期，不能用它解释此前“未发布上线”提示。官方91912定义到期后版本状态为试用过期，与永久码是否持久保存不是同一状态。
- 90天须分层：负责人此前安装测试页面提示的90天属测试接入限制，不能覆盖或延长上述基础版7天试用；本次授权接口未提供该测试安装的到期时间，不能从本次09:26安装记录推算或宣称保证可用90天。官方95652另说明接口调用许可普通首次安装有90天免费期（重装不重置），以及“接口许可测试企业”配置下应用安装90天后自动删除、没有普通免费期；两者也不能与基础版收费/试用混同。当前未读取到provider级许可配置，不把整木智库擅自归类为该文档的接口许可测试企业，也不购买、激活许可或更改测试名单。官方依据：https://developer.work.weixin.qq.com/document/path/91912、https://developer.work.weixin.qq.com/document/path/95652，公开正文保存在工作区docs/acceptance/20260923-official-*.txt。
- 已安装应用主页仍为https://market.zhengmu.cn/，与直接OAuth入口不同。本轮一次实际登录使用已核对的https://market.zhengmu.cn/wecom，由当时完成安装的整木智库账号在企业微信内打开；不从姓名选择另一账号、不扫码、不更改授权。入口继续使用SuiteID及既有state/回调校验。已向负责人请求这一步，等待实际落地结果；未把接口资格通过标成登录通过。
- 当前结论：AUTHORIZATION_ACTIVE=PASS；EXACT_SUITE_CORP_AGENT=PASS；ADMIN_AUTH_MODE=PASS；VISIBLE_MEMBER_COUNT=5；INSTALLER_VISIBLE_AND_PROVIDER_ADMIN=PASS；LOCAL_INSTALLER_BINDING=PASS；REAL_OAUTH_LOGIN=PENDING_OWNER；CURRENT_TRIAL=ACTIVE_UNTIL_2026-09-27T21:01:11+08:00；APP_CODE_CHANGE=NONE；PRODUCTION_CONFIGURATION_CHANGE=NONE。没有证实需要代码修复或正式上架，复用已有安全验证；杭育暂缓、A/B原样、不新增企业。
- 脱敏证据：工作区docs/acceptance/20260923-zhengmu-current-admin-authorization.txt、20260923-zhengmu-edition-and-refresh.txt。凭据只在容器内存发送官方接口，未保存token或永久码明文。更正此前将当时成员授权查询推广为当前使用资格结论的偏差；当前以管理员授权模式及精确可见成员为准。

## 2026-09-23：企微销售 P0 独立开发（未部署）

- 新指令称 v1.1.3，但该正式版本已存在；本轮从 main `612403ce36784db758926ba2d80d080e603f65fa` 建立 `codex/v1.1.3-wecom-sales-p0`，不分配/覆盖正式版本，不退回旧认证代码。当前生产及会话撤销兼容回滚资产均未操作。
- 先核验官方能力：当前客户标识可通过受支持的客户联系工具栏 API 获取；普通 OAuth/JS-SDK 不提供聊天正文。当前没有数据与智能专区会话内容权限、SDK 和同意链路证据，自动聊天正文为 BLOCKED_CURRENT_CAPABILITY。四个应用内入口不能冒充已配置的原生聊天按钮。
- 本地完成智能回复、参谋部、武器库、跟进记录四入口。服务端核验企业/成员/外部联系人关系，首次建档需明确点击；提供身份不可取得时的手动选择降级。粘贴内容明确标记为销售提供；待确认草稿独立存储，编辑/确认/忽略后持久化，只有确认创建正式记录。
- 已完成本地真实密码与浏览器主链、双企业知识和 API 隔离、旧会话停用、并发暂存/确认、故障恢复；自动 SDK 身份采用受控接口测试，未标为 PC/手机企微真实通过。原配精材、整木智库、杭育及 A/B 记录均未操作。
- 本轮完整证据、能力偏离、增量 migration、历史断言失败及 PR/CI 状态见 [本轮版本记录](2026-09-23-wecom-sales-p0.md)。正式发布仍需真实平台/负责人验收，本轮不合并、不发布。
- P0 最终交付：代码提交 `80d6879f9d801681afb58bf8814ebd93497995b5`，Draft [PR #58](https://github.com/yinuocheng123-cloud/qiweimarket/pull/58)。54项本地新场景、最终构建/TypeScript/范围检查通过；GitHub 10项均因账户付款/消费限额问题在执行前失败，记 `CI_BLOCKED_NOT_RUN`。3个旧契约脚本失败已与main对照保存，未放宽断言。隔离临时测试资源已结束并按本轮清理授权移除，保留源代码和证据；真实 PC/手机企微及自动聊天能力未通过，本轮停止于 Draft，不合并、不发布。

### 2026-09-23 原生能力专项核验（纠正自建/第三方混同）

- 杭育四原生入口来自自建应用，不能作为当前第三方SaaS的实测证据。旧仓库提交 `cd315e709c45a094322e3917b8da26798586cefc` 的四路由和 v5.51 原始记录确认：管理员手工配置客户聊天工具栏，共享 CnasSalesAssistant，未接真实聊天读取；杭育实际 AgentId 在可用记录中未核实，不借用当前1000005。
- 当前官方文档独立支持第三方聊天工具栏与 getCurExternalContact；没有依据断言“第三方只能做页内入口”。同一应用四独立入口及各客户端同屏布局仍需实际配置/使用验证。本轮不改生产、不配置企微，不重试浏览器连接，不重装。
- **2026-09-23T13:34:51.557Z只读补查**：固定Suite `wwae11000262742fc3` / AgentId1000005 / enterpriseId `cmudwfh820001lm0ri2r5d0a2` / 现有provider corp键；active不变。get_permissions返回客户基础信息权限、无datazone权限；客户联系成员5人，已绑定安装者在范围内；get_corp_auth_info返回48002。不能将该拒绝解释为企业从未开通过存档，但可确认当前MarketClaw没有这项访问权限。数据库及配置写入0、聊天正文读取0，凭据只在容器内存发送官方接口。
- 自动理解聊天的官方路线是数据与智能专区内处理→返回脱敏分析/话术；禁止把原始聊天导出给现有外部模型。需要服务商专区准入/程序/能力审核、应用权限、企业二次数据授权和会话内容开通、范围与同意、公钥及事件设置。安装active和5人可见不是上述权限。
- 官方第三方接入指引99866：专区授权后30天免费数据试用，后续内外部会话150元/账号/年，含语音通话300元；本轮未购买/开通。数据权限90天续期、应用7天试用和安装测试/普通接口许可限制分别核算。企业侧帮助的“专区免费”不应覆盖服务商专项数据接口价格。
- 当前 `CHAT_CONTEXT=BLOCKED`；手工粘贴只为 `FALLBACK_MANUAL_CONTEXT`，不再要求负责人接受它作为最终目标。`A_B_SWITCH_TEST=NOT_TESTED`，真实PC/手机PoC未发生，权限只读查询不冒充业务验收。
- 完整原始路径/commit、官方链接、能力差异、费用与最小配置影响在[同一P0记录补充](2026-09-23-wecom-sales-p0.md#2026-09-23-native-capability-audit-supplement)。证据 `docs/acceptance/20260923-native-capability-live.jsonl`；诊断源为同目录 `20260923-native-capability-readonly.cjs`。PR #58只读核实仍OPEN/Draft，HEAD `dc59b5374af1a33d5794c143de168b8a7533ef18`，未推送/合并；杭育、A/B、授权、制品不变。
- 下一步仅只读核对：整木智库企业管理后台 → 客户与上下游 → 客户联系 → 聊天工具 → 聊天工具栏管理 → 配置应用页面，确认第三方MarketClaw及自定义页面控件，不保存。配置影响已在同一记录列出，尚未执行。偏离值为2个未完成产品目标（原生四入口实测、自动聊天上下文），不伪造完成分数。

### 2026-09-23 Owner决策更新：单原生入口＋当前客户识别 P0

- 上一节“核查四原生入口”的下一步已被Owner真实手机结果及新指令取代：从张宇@地板聊天可打开MarketClaw，故原生入口记 `PASS_REAL`（Owner证据）；同一应用重复添加只打开相同主页，四原生入口不再要求。保留单入口＋页内智能回复/参谋部/武器库/跟进记录；未修改或删除企微配置。
- 现有PR #58分支补齐：新客户显示官方可得姓名与“尚未建档/建立客户档案”；SDK身份成功不显示手选；WeCom不采用URL客户作为身份降级；页面隐藏/恢复使旧请求失效；resolve/create回包前复核SDK标识；四页签共享上下文及旧客户历史。仅显式建档增加来源、时间、建档成员，同企业复合外键与已有唯一键保护，增量migration只在本地执行。
- 本地24项契约、4组客户数据库验证、14项原有跟进数据库回归、5组Chrome真实组件＋模拟桥接测试通过。模拟桥接不代表真实external_userid或真实A→B→A；截图已明确本地/模拟客户。账号/知识/租户等未受影响证据复用；详细命令和边界在[同一P0记录](2026-09-23-wecom-sales-p0.md)。
- `CURRENT_EXTERNAL_USER_ID=NOT_VERIFIED_REAL`；`A_B_A_CONTEXT_SWITCH=PENDING_REAL`；`AUTO_CHAT_CONTEXT=BLOCKED_DATAZONE_PERMISSION`。PC未测，手机仅原生打开为Owner已验收；本分支真实识别仍待验收。
- 当前生产rc3未变，不合并、不发布、不重装、不修改授权、不申请专区。已请求确认手机当前页面域名/路径及独立测试入口，不收集OAuth查询秘密；在禁止改生产条件下，不能把未部署的新分支说成手机可验收。下一步：确认运行本分支的获准独立入口后执行一次真实A→B→A；PR保持Draft。P0偏离值=1（真实客户链路验收未完成），自动聊天为已明确分离的阻塞项目。

### 2026-09-23 夜间 P0 准备收口（不触碰生产）

- 从 `5cf8e120c7abbcde0434d66289f9caf1d5b202d5` 继续，代码修订 `ef6629e8ea157beffc92085531be26d34d19240d`：企微仅触发 focus 返回时先清除旧客户显示；新增默认关闭、仅记录验证成功后的散列标识诊断，不记录客户原标识/姓名/正文/凭据；无新数据库迁移、无账号或正式企微配置变更。
- 27项契约通过；14类矩阵由13组真实组件＋模拟桥接浏览器场景、隔离DB与SDK契约覆盖；8项扩展回归通过（知识上传检索、跨企业API、AI失败、旧链接、企业后台）。普通PC/手机尺寸浏览器真实本地登录退出通过；PC/手机企微客户链路仍 `NOT_TESTED_REAL`，Owner先前原生入口 `PASS_REAL` 保留。
- `test:customer-context` 在main原测试通过、分支旧静态JSX断言失败，已按共享页面更新认证/tenant/pack/禁止误选约束并保留全部原DB案例，更新后通过。管理员浏览器测试先出现导航时序错误，补等概览标题后8/8通过；没有修改应用权限或放宽断言。
- 本地复刻CI：核心/数据库/Provider/Fast Sales等通过；完整等效仍 `FAIL`，原因是历史发布范围门禁未覆盖P0、既有auth-mode/rc11契约失败，以及未完成Linux Docker制品链。GitHub仍 `BLOCKED_QUOTA`，不重复手动触发、不充值、不改required checks。
- 安全：npm audit生产依赖报告0漏洞；Gitleaks8.30.1（校验官方zip SHA256后临时运行）当前变更0发现。全历史280 commits扫描原始退出1、2命中：`818fea7c5ed6cde7be7f78ecbec3cb38c224cf8a` 的 `deployment/shared-host/tools/nginx-upstream-transform.js:15` 是 `APPLICATION_AUTH_VHOST_SHA256` 的64位配置散列；`b73e5ee196a431dfb442b96501e7cb91b981e423` 的报告JSON第51行是 `directProviderBenchmarkBlockedReason` 大写状态枚举。已确认均非访问凭据，未添加忽略规则或改历史，扫描原始结果不改成PASS。
- 已生成[五分钟真实企微验收清单](../acceptance/REAL_WECOM_ACCEPTANCE.md)。仓库没有PR预览部署；历史33225等端口是连接生产数据库的暗候选，不符合本轮隔离要求。现有本地33447＋55441可复跑，但不能给手机当真实企微入口。可行方案是独立开发服务/数据库、可达HTTPS、核实可信域和合法身份配置；没有现成获准入口的证据，本轮禁止变更相关配置，因此仅准备方案，未执行。
- `V1_1_3_P0_STATUS=LOCAL_READY_REAL_ENTRY_BLOCKED`；`REAL_ACCEPTANCE_READY=false`。明天尚不能保证只需手机验收；唯一入口依赖是另行批准并建立隔离真实测试入口，执行者完成技术核对后，Owner只做一次A→B→A。今晚不再索取信息或要求扫码。发布CI问题另列，不与手机操作混同。
- 本轮生产、数据库、容器、代理、域名、ENV及企微授权操作均为0；PR #58继续Draft，不合并、不发布。偏离值=1（真实入口/客户上下文实测未完成）。本地任务服务关闭，隔离测试文件暂存待验收，不清理生产或历史资产。

## 2026-09-23 独立真实企微测试入口：最小只读门禁

Owner 已授权为 PR #58 建立隔离真实测试入口，取代此前“未授权环境建立”的状态；不授权切换生产、共享生产库或改变正式授权。检查的分支 HEAD 为 197f08670383950a0f7b48426a5c33424f3de98a。

本轮通过既有严格 host-key SSH 只读核实：主机 ecs-197424，根盘可用 31G，MemAvailable 约 1274MB；market.zhengmu.cn 的 active upstream 仍为 127.0.0.1:3227，应用镜像 ID sha256:e770d1c04aeb57a44f1e74168b194a4cc8a6e2f016a2be3dfad8d849d1acd3d0，与现有 v1.1.4-rc3 记录一致，容器 healthy，公网 /api/health 返回 {"status":"ok"}。v1.1.2 的 3222 容器以及支持会话撤销的 3228 回滚容器均 healthy。未重新做业务验收，未将旧 v1.1.2 误认作当前公网版本。

入口门禁仍未通过：已核实的 MarketClaw HTTPS vhost、OAuth/SDK origin 与当前应用入口属于生产。未核实可独立指定测试地址且不改变现有生产聊天入口的企微配置。一次浏览器连接检查返回 apps=[]、browsers=[]、nodeRepl.fetch request failed；没有重试连接、扫码或改配置。此结果不证明企业微信不支持独立入口，仅表示本次无法核实其安全配置及撤销路径。不得用直接替换现有应用主页绕过此项。

PRODUCTION_IMPACT=NOT_PROVEN（拟建立入口的影响尚未证明；本轮实际操作只读）
PRODUCTION_DATABASE_SHARED=false（本轮未建立测试库或连接生产库作为测试库）
ROLLBACK_READY=NOT_VERIFIED_FOR_TEST_ENTRY（现有生产回滚容器健康不替代入口配置撤销验证）
REAL_ACCEPTANCE_READY=false
PRODUCTION_CHANGED=false

未创建容器、域名、数据库或镜像，未复制凭据或授权记录；未停止容器、修改代理、切流、合并或发布 PR。下一步只需核实服务商后台对当前 Suite 的独立测试 URL/可信域和聊天入口配置及恢复方法；在此之前不安排手机 A→B→A。现有本地验收证据继续保留，不重复跑完整流程。

## 2026-09-23 独立入口与一键交付补齐（PR #59，依赖 Draft #58）

### 本轮基线与范围
- 只读实测公网 → marketclaw_active → 127.0.0.1:3227 → marketclaw-v114rc3-candidate-app-1；容器 healthy，公网 health 返回 ok。镜像 ID 为 sha256:e770d1c04aeb57a44f1e74168b194a4cc8a6e2f016a2be3dfad8d849d1acd3d0；本地 Docker RepoDigests 元数据亦报告该摘要，但本轮未从 registry 独立验证，不能将 image ID 冒充已验证 GHCR manifest digest。
- OCI 标签与运行容器 `.next/required-server-files.json` 内嵌字段一致：v1.1.4-rc3 / 4ba254ecbe096a169babfa2a049938f616c0b14d。v1.1.2 只是保留容器，不是公网当前版本。
- GitHub default main = 612403ce36784db758926ba2d80d080e603f65fa；生产提交是 main 和 PR #58 的祖先。生产到 main 为发布记录/入口治理增量；PR #58 HEAD 197f08670383950a0f7b48426a5c33424f3de98a 的 lib/sales/customer-context.ts 不存在于生产提交。不得用版本名称推定已发布。
- 独立分支 codex/isolated-entry-onboarding，Draft PR https://github.com/yinuocheng123-cloud/qiweimarket/pull/59，以 #58 分支为 base。#58 保持 Draft，未改 HEAD、未合并。代码走本地提交→GitHub→本机固定制品；没有服务器写操作。
- 本轮核对 P0、同一 Master、安装恢复、原始第三方首次授权记录的相关段落。复用已有授权状态机、Prisma 唯一关系、authVersion、四功能共享工作区和专用 Compose；不引入新认证体系或新数据库字段。

### 三项能力与真实边界
| 能力 | 状态 | 实现与验证 |
| --- | --- | --- |
| ONE_CLICK_PLATFORM_DEPLOY | PARTIAL | scripts/deploy-isolated.js 复用 compose.yml/Caddyfile；一条命令完成本地 test/staging 固定镜像/OCI/容量检查、独立 DB、备份、另一隔离库恢复、migration、启动、health/运行身份、真实密码登录和四页面/权限验收。首次、重复执行保留数据、错误提交在变更前拒绝均 PASS_LOCAL。正式生产链未整合为该入口且未演练，不能报告生产一键完成。 |
| ONE_CLICK_TENANT_ONBOARDING | EXISTS_VERIFIED（本地） | 复用 lib/wecom/authorization-service.ts 首次授权/换码暂存/事务开通/重试；新增 employee-onboarding.ts 仅对官方 OAuth 返回且官方客户联系列表包含的精确成员 ID 首次创建 sales。既有角色/停用保留，不按名字合并。新企业、重复、重新授权、跨进程换码、崩溃恢复、失败重试等现有 suite 本轮 PASS_LOCAL；官方响应是模拟，真实新版本扫码仍 PENDING_REAL。 |
| FOUR_FEATURES_UNIFIED_DELIVERY | EXISTS_VERIFIED（本地固定制品） | 原 PR #58 components/wecom-sales-workspace.tsx 未重写；智能回复、参谋部、武器库、跟进记录在同一固定镜像/提交下通过真实密码 HTTP 登录访问。浏览器共享客户上下文、模拟原生 A→B→A 回归通过；不代表企微原生四按钮或真实 A→B→A。 |

### 最小修复与验证
- OAuth 登录使用用户当前 authVersion；取消授权事务内递增绑定成员的 authVersion，撤销旧应用会话，重复取消不重复递增。网站独立合法凭据仍按既有规则允许之后重新登录，未更改启用状态/角色/企业。
- change_auth 更新使用 active/未取消/同一永久码密文的条件写入；官方响应等待期间被取消时不能写回 active。隔离 DB 竞态用例通过。
- 新成员只在同一 Suite/CorpID 锁下查重，事务创建现有 User 与 Binding；官方权限错误、空列表、非精确成员不自动放行。未启用客户联系的普通成员仍走现有显式绑定流程，不声称自动覆盖所有通讯录成员。
- scripts/wecom-onboarding-database.js：10 项 PASS_LOCAL（官方 scope 模拟）；包含并发、企业隔离、停用保留、旧会话失效、重复取消、重新激活后当前版本登录、change/cancel 竞态。
- scripts/wecom-third-party-acceptance.js：本轮隔离 PostgreSQL 独立进程并发/崩溃/重授权/迁移兼容恢复及日志脱敏全通过；不是生产/真实扫码。
- scripts/wecom-sales-p0-browser.js --context-only：真实本地密码登录、四功能、模拟 A→B→A/刷新/缺失 ID/退出恢复/延迟响应/普通浏览器降级通过。复用未改变业务的其余有效证据。
- 协议验签/解密、v1-auth-boundary、build-info、TypeScript、生产构建和部署负向单测通过。两个已证实旧测试契约最小更新：auth-mode 保留 subject 并新增精确 authVersion 断言；rc11 state 使用当前 AuthenticationRequiredError 并断言 401，所有侧栏页面的租户/404约束转向实际共享组件。两项更新后 PASS_LOCAL，无应用权限放宽。
- 本地一键首次执行因 Windows 精简环境缺少 Docker 插件路径失败，定位后仅补非敏感系统路径；随后测试 Caddy hostname 不匹配返回空200，被权限检查阻断，改为独立回环端口站点匹配，并要求 health JSON 为 ok。最终全链一次命令 PASS_LOCAL。没有把空200或模拟测试当真实成功。

### 固定本地制品与入口
- CANDIDATE_COMMIT=0404ffbfc5d603aca9826c20578db1a42f3530bd（后续仅外部演练工具/测试/文档修订，不改镜像内应用）。
- VERSION=v1.1.3-p0-test，仅本地测试名，不覆盖任何正式版本。
- IMAGE_ID=sha256:b2d99096b3cc21878cd177e11a4433a1b6a15ac1f0e6cee6ec918c93d328acd6；未推送 registry，不宣称 GHCR registry digest。
- 本地入口 http://127.0.0.1:34447；项目 marketclaw-test-p0；三个独立容器、独立网络、数据库账号/库、存储卷和随机会话密钥；无生产永久码、客户或账号拷贝，无真实企微配置，无真实消息发送或付费模型调用。不是手机 HTTPS 企微入口。
- 重复执行保留 LOCAL REPEAT SENTINEL；错误 commit 被 OCI 校验阻断且容器 ID 不变。恢复探针写入独立 mc_restore_* 数据库，未覆盖源库。备份、恢复库及本地镜像暂存用于审查；正常应用回滚不恢复密码/认证版本，不删库删卷。
- 本地有两个测试构建（6441715 中间构建、0404ffb 修复后候选）、两个 Git 源归档和隔离测试卷/备份；中间构建可在审查后另行授权清理。未导出大型离线镜像包，未清理任何历史生产资产。
- 可执行入口和初始配置说明：deployment/ISOLATED_ENTRY.md；非敏感结果：docs/acceptance/20260923-isolated-delivery-results.json。安全 env 保存在 ignored 本机测试目录，不入 Git/聊天/日志。

### 未完成项与发布判断
- 独立真实 HTTPS、当前 Suite 的测试可信域/回调/原生入口作用范围及撤销路径仍未核实；未重试故障浏览器。独立测试库没有合法真实授权，明确禁止复制生产永久码。仅浏览器相关配置核实受阻，其他本地工作已继续完成。
- LOCAL_RELEASE_GATE=FAIL：完整 shared-host 链仍在旧 recovery-rc3 精确文件范围断言停止，且其收集了历史 untracked 运维文件；这是历史规则/当前版本范围不匹配，不是 GitHub 配额问题。没有扩大白名单、忽略额外路径或将失败记 PASS。需对新版本做明确范围审查；本轮没有把该旧生产链改造成测试入口。
- GITHUB_CI：#58 的10项为 BLOCKED_QUOTA/未启动；#59 以开发分支为 base，现有 workflow 只监听 main，statusCheckRollup 为空，记 NOT_RUN_BASE_BRANCH_FILTER。没有改 required checks、充值或伪造状态。
- REAL_ACCEPTANCE_READY=false；RELEASE_READY=false。平台生产一键整合未完成；新开通闭环只有本地/模拟证据；真实入口、A→B→A 和完整发布门禁未完成。
- PRODUCTION_APP_CHANGED=false；SERVER_TEST_RESOURCES_CHANGED=false；WECOM_CONFIG_CHANGED=false；LOCAL_TEST_RESOURCES_CHANGED=true。
- DEVIATION_VALUE=3，按未闭合交付组计数，不是质量百分比：①正式平台一键发布及完整门禁；②独立真实企微入口/客户 A→B→A；③新候选真实扫码开通与成员登录。四功能本地统一交付已经验证，自动聊天正文仍是单独权限项目，不冒充完成。
- Owner 当前无需扫码或配置排错；唯一外部下一步是提供当前服务商应用开发配置（可信域、授权回调、应用主页）的脱敏页面证据，以确定独立测试配置是否可新增且不覆盖正式配置；如必须新外部授权/正式配置变更，再汇总具体影响及撤销方案一次审批。执行者继续保留本地制品和验证结果。

### 本轮最终固定候选（替代上文中间候选 0404ffb）

- 应用提交 fbe7e719d35d71ce889c66af5a6883185f53b3c1；本地镜像 ID sha256:4193901f815f598572cb6f776ebe3762500b34986880fea35d1a12c54f7120f2，版本仍为仅测试的 v1.1.3-p0-test。没有 GHCR 推送/正式发布。
- 最终审查发现 OAuth 初次读取与签发之间的取消竞态，已通过同一授权行锁、事务内重新检查 active/绑定/角色及当前 authVersion 修复。新增实际隔离 PostgreSQL OAuth 用例：正常签发当前版本；读取绑定之后取消时拒绝签发且无 session cookie。新增开通套件共12项通过，官方身份响应仍为模拟。
- 新固定镜像已由同一条 deploy-isolated 命令完成本地升级、备份/另库恢复、迁移、运行身份、健康、真实密码登录、四功能和权限验证，最终 PASS_LOCAL。其余未受影响的有效验证复用。后续提交仅测试/文档，不重建该固定镜像。
- 当前仅本机 http://127.0.0.1:34447 可访问；真实手机 HTTPS/企微入口仍 BLOCKED。生产与企微设置未改，仍不得扫码或宣称发布就绪。
- 本轮合计3个不同提交的本地测试构建及3份构建源归档：两项中间制品因已证实运行时竞态修复被替代，暂存审查，不作为正式/回滚制品；审查后另行授权清理。临时本机 PostgreSQL 55441 已停止，独立 Docker 验收环境保留。

### 2026-09-24 连续执行收尾：候选锁定与范围门禁

- 沿用本轮已消耗时间；保守按 2026-09-23 22:50 CST 作为执行起点，最迟 03:50 收尾，03:20 后不启动代码修改。该起点只作为更严格的时间上限，不宣称精确起始日志。
- 唯一应用候选仍为 fbe7e719d35d71ce889c66af5a6883185f53b3c1 / v1.1.3-p0-test；本机 RepoDigest 为 marketclaw-isolated-local@sha256:4193901f815f598572cb6f776ebe3762500b34986880fea35d1a12c54f7120f2，与本地 OCI 索引及运行镜像身份一致；没有 GHCR 发布或远端 registry 验证。
- PR58 HEAD 197f08670383950a0f7b48426a5c33424f3de98a，PR59 修订前 HEAD e275ecd75ab0d6341887e07ea230a9ac47f3f763，均为 Draft；PR59 依赖 PR58。公网仍为已核实的 v1.1.4-rc3 / 4ba254ecbe096a169babfa2a049938f616c0b14d，v1.1.2 仅保留容器。
- 根因：rc8 shared-host gate 将最新工作目录从历史平台基线产生的全部差异及 untracked 文件，套入历史 recovery rc3 的精确29文件范围；当前 P0、正式后续治理及运维草稿均不属于该旧版本。
- 最小修订：增加显式 --scope-version v1.1.3-p0-test，使用固定 main 612403ce36784db758926ba2d80d080e603f65fa 与已提交 HEAD 的完整精确文件集合；每个路径及用途写在 scripts/wecom-p0-release-scope.js。旧版本规则与负向检查保留；全部其他 shared-host 检查继续执行。两处 CI 调用明确版本，不更改触发器/required checks。
- 本次范围是 committed Git archive，而不是任意本地目录；受跟踪改动必须先提交，后续运行时/构建输入不得偏离固定应用提交。历史 untracked 不进入 git archive，不加入允许集合。正式构建禁止使用脏目录 docker build . 代替此证据。
- 针对性负向单测 PASS_LOCAL；完整链待本次提交后执行，不预记通过。生产、服务器测试资源与企微配置均未修改。
- Related Versions：复读 2026-09-23-wecom-sales-p0（固定候选与已通过证据）、2026-09-21-v113-production-release（公网/回滚与发布边界）、2026-09-20-wecom-install-recovery-v1（授权落库/恢复与租户规则）；沿用本轮先前已读首次授权记录，不改变其约束。

### 2026-09-24 发布门禁与一键链补齐（本地验证完成）

- 应用候选及镜像不变：fbe7e719d35d71ce889c66af5a6883185f53b3c1；本机容器只读核对 healthy、health ok、内嵌提交及版本一致。没有重建镜像。
- 版本化范围已从历史 rc3 规则中独立：80 个手工审查精确路径（含本轮必要治理文件），负向拒绝额外路径、迁移、错误版本/基线、脏受跟踪文件及固定应用变化。禁止把本机 untracked 运维文件带入制品。
- 第二个历史契约缺口是 package.json 中已存在的四条 P0 测试命令；仅在明确 P0 版本下逐条匹配，依赖锁定及原有规则不变；18 个负向用例和图片编解码通过。
- 完整 shared-host 运行已越过拓扑状态转换、恢复链、安全/执行/fixture 检查，在 package provenance 的未知运行依赖处失败。具体包含 main 已有 APPLICATION_AUTH_APPROVED 和当前一键入口五项显式输入。现增加六个精确消费者声明与验证要求，不增加通配规则；近似未知名称仍被拒绝。哈希清单重新生成，按语义核对无删除：新增条目只对应本轮入口、既有 main 应用认证代码和相关参数/端点。声明不代表真实生产事实已经验证。
- 一键入口：sh deployment/shared-host/scripts/deploy.sh one-click。复用现有 backup/restore probe、Compose、不可变制品/拓扑检查、verify、切流与应用回滚；prepare/start 分段均保持身份校验。只支持已批准的当前共享主机模式，不新建平台。
- 新增生产编排测试6组 PASS_SIMULATION/本地契约：阶段顺序、重复复核、不重复迁移、每阶段失败停止、回滚前后正确状态、回滚失败保留主因、禁止测试版本用于生产；实际 verify.sh 对本机 HTTP 双重模拟的重定向、缺少标签、员工越权、知识库失败均拒绝。不是生产验收，也没有操作生产。
- 固定 Docker 制品的本地真实密码登录、四功能、租户权限、首次/重复部署、备份另库恢复证据复用。应用、schema、认证业务与模型没有新增修改。
- 最终完整 shared-host 门禁于 2026-09-24 01:51 CST 在已推送的 93063eaad8b576b03d68a9aadb6140133a6abf1e 上退出 0：rc8SharedHostGate=PASS，scopeVersion=v1.1.3-p0-test，migrationCount=17；拓扑/认证边界/双源快照/离线制品/迁移集合/版本身份及完整打包链通过。package provenance 的19项故障用例及六组编排测试通过。该结果为 PASS_LOCAL，不是生产或真实企微验收。历史 Gitleaks 两处非凭据命中仍保留原始 FAIL，GitHub 未执行状态不变，完整发布条件仍未全部满足。
- 真实入口、可信域/回调/独立合法授权及撤销路径未核实；今晚不请求扫码、截图、密码、额外授权或人工确认。PR58/59 继续 Draft；无生产/服务器测试资源/企微配置变更。

### 本轮安全收尾（2026-09-24 01:51 CST）

- 唯一应用候选 fbe7e719d35d71ce889c66af5a6883185f53b3c1 的隔离 Docker 验收复用；完整门禁测试提交 93063eaad8b576b03d68a9aadb6140133a6abf1e。收尾提交仅更新本记录、P0记录、索引和已有结果 JSON，不改变测试过的代码，不重建制品。镜像 RepoDigest 为本地 OCI 身份，不冒充 GHCR digest。
- PR58=197f08670383950a0f7b48426a5c33424f3de98a；PR59 叠加其上，两者保留 Draft。P0 未进入生产，公网沿用已核实 v1.1.4-rc3 / 4ba254ecbe096a169babfa2a049938f616c0b14d。补充约束后没有再次连接生产、复制凭据或建立服务器测试资源。
- LOCAL_RELEASE_GATE=PARTIAL：本次范围及完整 shared-host 链 PASS_LOCAL；全历史扫描 FAIL 未豁免。GitHub：#58 BLOCKED_QUOTA，#59 NOT_RUN_BASE_BRANCH_FILTER。早期无数据库的 fixture 失败有后续数据库套件通过证据，旧原始报告保留；不把本地结果写成 GitHub PASS。
- ONE_CLICK_DEPLOY_IMPLEMENTATION=IMPLEMENTED_DRAFT；独立 Compose 固定制品首次/重复、备份另库恢复、真实密码角色登录、四功能与租户隔离 PASS_LOCAL，复用已有证据；新增共享主机编排/故障注入 PASS_SIMULATION。生产一键链未实际执行，测试版本仍被正式版本门禁拒绝。
- REAL_ENTRY_STATUS=BLOCKED_CONFIG_UNVERIFIED；REAL_ACCEPTANCE_READY=false；RELEASE_READY=false。独立合法授权、可信域/回调作用范围与撤销路径尚未核实；禁止复制生产永久码、借生产库或覆盖正式入口。真实 A→B→A、新候选扫码开通及成员登录继续 PENDING_REAL。
- PRODUCTION_APP_CHANGED=false；SERVER_TEST_RESOURCES_CHANGED=false；WECOM_CONFIG_CHANGED=false。现有本地环境及审查资产保留，不清理历史资产，今晚不请求 Owner 配合。
- DEVIATION_VALUE=3，原三组计数不变：①生产一键链及完整门禁缺真实执行/扫描与 GitHub 条件；②真实企微入口及 A→B→A 未完成；③新候选真实扫码开通未完成。工程实现/模拟通过不代表交付组归零。
- 还有不依赖扫码但尚未完成的工作：独立公网 HTTPS/合法测试配置建立，受配置影响范围、撤销与外部授权证据阻塞；GitHub 受额度/触发条件限制；历史扫描两处命中的正式处置未获批准；生产一键执行不在本轮授权内。当前边界内无剩余可独立完成的代码任务，不扩展范围等待人工。
- NEXT_SINGLE_ACTION=取得可用的只读服务商配置证据后，一次核实独立测试可信域、回调、合法授权和撤销方案，必要外部配置统一审批；入口技术就绪后才安排手机验收。今晚安全停止，不要求盲目扫码。

## 2026-09-24 evening continuation: temporary runner transport and optional cache

Current PR59/test HEAD at resumption: f40873dcf08719ec5b5e7411f27e7c03944903a3; runtime pin f12ff2cfd8c61963d69c1334ea13b6e2210f525a. Runtime inputs have no difference between them. The old fbe7e71 image cannot represent the changed identity/followup code. No new application or production modification in this continuation.

GitHub Release Gate 35991826500 attempt 1 ended failure: the self-hosted runner lost communication during Docker build. Schema, tenant, shared-host, identity/auth-mode/customer-context/RC11, audit and npm build steps actually passed; Docker build has no success conclusion and Compose remains pending. Current CI 35991821942 had all nine jobs queued. This supersedes the older statement that GitHub never executed this later candidate.

The registered runner 21 and its installed files were preserved, but its WSL environment and temporary proxy were stopped. The same private mount namespace/independent Docker root were restored without registration, downloads or permissions expansion. WSL-to-Windows temporary proxy timed out; direct GitHub returned HTTP 200. The unused relay was stopped. Runner reconnected by direct transport, with cross-distribution sockets still hidden and Windows automount/interop disabled; kernel remains WSL2, not native Ubuntu. No production credentials, Docker API or data used.

The resumed setup-node step found Node 22.18.0 but its optional npm cache reported 0 of 130586308 bytes repeatedly, blocking mandatory work. Previous task records show the same cache-transfer problem; no blind repeat or dependency/test weakening is used. The minimal workflow change disables explicit and automatic npm caching ONLY for runner.name qiweimarket-release-20260924. Hosted/other runners retain npm caching. Official checked-out setup-node v6 action.yml explicitly supports these optional inputs. Removing the two cache input lines from before/after produces identical workflow content: npm ci, all ten checks, versions, actions, job conditions, timeouts and permissions are unchanged. No application/schema/scope allowlist modification. The corrected candidate must actually execute; no PASS is inferred.

Browser inventory became readable once, but navigation to the provider console timed out and reset the kernel. No repeated connection attempt, scan or formal configuration change. Existing independent-entry/legal-authorization/real A-B-A blockers remain; this does not prove absence of authorization or platform capability.

Related versions actually read: IDENTITY_ENTRY_ROUTING_V1 (later accepted runtime and runner scope); WECOM_SALES_P0 (concurrent draft fix and unchanged UI); V113_PRODUCTION_RELEASE (previous evidence and production boundaries). The active production is not re-observed in this continuation, so older production snapshots are not claimed fresh. PR58/59 remain Draft; PR60 remains sealed.

## 2026-09-24 continuation: actual GitHub results and remaining scanner defects

Tested source is 7b09141c92945dfc88581efdd3d33e1e997cb4bd; application/runtime pin remains f12ff2cfd8c61963d69c1334ea13b6e2210f525a. The only code change in this continuation is the temporary-runner-specific optional setup-node cache setting. Runtime/build-input diff from the application pin is empty. PR58 and PR59 were rechecked as Draft; no merge, production operation or WeCom configuration change.

GitHub CI 35997534657 actually completed on 7b09141: eight of its nine jobs PASS (lint, Fast Sales, Prisma, TypeScript, database tenant isolation, Deep contract safety, shared-host release chain, build); security scan FAIL. This replaces obsolete NOT_RUN statements for this exact source, without changing their historical meaning. Release Gate 35997539258 is recorded separately below; no ten-of-ten claim is permitted.

The security scan examined 277 commits and found one generic-api-key result at deployment/shared-host/tools/nginx-upstream-transform.js:15 in commit 818fea7c5ed6cde7be7f78ecbec3cb38c224cf8a. Its fingerprint is 818fea7c5ed6cde7be7f78ecbec3cb38c224cf8a:deployment/shared-host/tools/nginx-upstream-transform.js:generic-api-key:15. It corresponds to the previously reviewed APPLICATION_AUTH_VHOST_SHA256 configuration checksum, not a newly discovered credential. The prior local report's two findings and this run's one finding are distinct observations, not interchangeable counts. No ignore, rule relaxation, history rewrite or forced success was added; the job remains FAIL.

A second, independent failure is SARIF upload: rootDirectory /root is not a parent of /opt/qiweimarket-runner/_work/qiweimarket/qiweimarket/results.sarif. Read-only inspection of the workflow-pinned upstream source confirms src/gitleaks.js passes process.env.HOME as uploadArtifact's root directory (lines 123-127): https://github.com/gitleaks/gitleaks-action/blob/e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e/src/gitleaks.js#L123. A minimal follow-up must align the report/upload root for this isolated runner while retaining scan failure and artifact upload. It was NOT implemented during the code-freeze/closeout period. Security-job npm audit was skipped after the failure; a successful separate gate audit must not be mislabeled as success of this job.

Transport history: direct GitHub initially worked, but Docker Hub access timed out. The already installed Docker Desktop and existing limited HTTP-proxy relay were restored; this relay exposes only the HTTP proxy, not the Desktop Docker API. The private runner namespace, its independent Docker root/socket and hidden cross-distribution sockets were retained. Original proxy configuration was restored after the unsuccessful direct transport. An empty private tmpfs runtime directory restored container creation; a labeled no-network /bin/true probe exited zero and was removed. Gate attempts preserve direct registry failure, missing private runtime-directory failure and cancelled direct-checkout attempt; attempt 4 uses the corrected existing environment. No production credentials, data or database were used. These are environmental corrections, not application fixes or passed substitute tests.

Non-scan engineering is not finished: the SARIF path incompatibility still needs a small verified correction, the exact historical finding needs an explicit disposition without broad exclusions, and the independent HTTPS/WeCom configuration and rollback boundary remain unverified. Real A-B-A and new-candidate real scan onboarding remain pending; no owner action is requested before the entry is technically ready. No additional code changes are started in the final closeout period.
### Final gate outcome and safe stop (2026-09-24 evening)

Release Gate 35997539258 attempt 4 on 7b09141c92945dfc88581efdd3d33e1e997cb4bd completed FAIL. Its application/tenant/auth/database/scope/audit/npm build steps and Docker build passed. The final shared Compose integration failed: all health attempts returned HTTP 502; app logs report Next.js Ready in 799ms, while Caddy reports reverse-proxy EOF. The workflow's real login and authenticated build-identity assertions were consequently NOT_EXECUTED. Negative-test database constraint messages earlier in the log are expected test evidence, not the demonstrated cause of this later 502. No blind rerun or relaxed health assertion was performed. The exact upstream transport cause remains UNCONFIRMED; temporary proxy bypass configuration is a hypothesis, not a proven application defect.

Observed CI image before environment disappearance: tag marketclaw-v1:7b09141c92945dfc88581efdd3d33e1e997cb4bd; image ID sha256:3713ae23c5cb1e8ce7f0fed24a2f2edef88599cca36326fd4fcee5a044c5d9cf; local RepoDigest marketclaw-v1@sha256:3713ae23c5cb1e8ce7f0fed24a2f2edef88599cca36326fd4fcee5a044c5d9cf. This is an observed local CI identity, NOT a GHCR registry digest or accepted formal release. OCI version/revision labels were absent (null); existing Dockerfile embeds build identity through the application build, but the final running authenticated check did not execute. No export, GHCR push or production deployment occurred.

During post-failure inspection, WSL returned WSL_E_DISTRO_NOT_FOUND for MarketClaw-Runner-20260924, wsl --list showed only docker-desktop, and the previous local temporary runner directory was absent. This continuation did not unregister/delete the distro or directory; cause/actor is not established by this record. Do not claim the newly observed CI image is still retained or available. The repository runner then became offline/busy=false. Its exact temporary registration 21/name qiweimarket-release-20260924 was removed as task-end cleanup, and the repository API confirmed zero matching registrations. No environment reconstruction, historical asset cleanup or cross-project shutdown was attempted. GitHub execution logs remain available.

Final aggregate: GitHub ten-check mapping = 8 PASS / 2 FAIL (security scan; release-gate Compose health). Tests refer to 7b09141, not the following documentation-only closeout commit. FINAL_CANDIDATE_COMMIT and TESTED_COMMIT remain 7b09141; runtime pin f12ff2cf unchanged. Existing local exact scope tests 3/3 and prior runtime-specific evidence are retained, but cannot override either failed GitHub job. Historical fbe7e71 isolated-image acceptance cannot certify this changed runtime.

LOCAL_RELEASE_GATE=PARTIAL; GITHUB_CI=FAIL_8_OF_10; ONE_CLICK_DEPLOY_IMPLEMENTATION=IMPLEMENTED_DRAFT; ISOLATED_DEPLOY_REHEARSAL=CURRENT_CANDIDATE_COMPOSE_FAIL. Prior production orchestration fault injection remains PASS_SIMULATION, never actual production deployment. REAL_ENTRY_STATUS=BLOCKED_CONFIG_UNVERIFIED; REAL_ACCEPTANCE_READY=false; RELEASE_READY=false. PRODUCTION_APP_CHANGED=false; SERVER_TEST_RESOURCES_CHANGED=false; WECOM_CONFIG_CHANGED=false. Only local runner resources and temporary GitHub execution/registration were changed. No fresh production version claim is made.

DEVIATION_VALUE=3 under the unchanged grouping: (1) production one-click/release gates remain incomplete, now with concrete security and Compose failures; (2) independent real entry and A-B-A remain unverified; (3) new-candidate real scan onboarding remains unverified. Non-scan engineering DOES remain: first diagnose the isolated Caddy-to-app EOF on the same source with preserved GitHub logs, then correct SARIF root compatibility and explicitly dispose of the exact historical noncredential hit; finalize/verifiably retain a candidate only after those gates. Independent HTTPS/WeCom configuration still needs legal configuration evidence and any necessary external approval. No owner scan/password/screenshot request tonight. NEXT_SINGLE_ACTION=Diagnose and minimally repair the current candidate's isolated Compose 502 before arranging real WeCom acceptance. PR58/59 remain Draft, PR60 sealed, no merge/release.

### 2026-09-24 普通功能发布口径更新（Actions 外部阻塞）

- 负责人明确停止 GitHub 付费恢复与 self-hosted runner；GitHub-hosted Actions 当前统一记录为 `BLOCKED_EXTERNAL`，不得伪造 PASS，也不再作为轻量/普通功能改动的绝对上线前置。
- 本次四功能候选经逐项风险复核：两项 migration 只有增量建表/加可空列/索引/约束/同租户外键；没有 `DROP`、不可逆数据变换、认证体系大改、租户隔离放宽或企微授权范围扩大。因此可按普通功能流程，在最终候选完成完整本地隔离等价验证、GitHub 提交/PR 留档和既有负责人批准后，进入现有 Docker/Compose 最短发布路径。
- 本地等价验证仍须真实覆盖 build、typecheck、lint/scope、Prisma/migration、租户隔离、认证边界、四功能关键路径、security scan 与 Compose；未运行不得写 PASS。已有证据仅在候选及相关行为未变化时复用。备份、恢复点、应用回滚、生产烟测及真实企微验收均不减免。
- 若后续发现破坏性 migration、不可逆变换、租户/认证高风险或授权范围扩大，立即恢复严格高风险门禁并停止发布。不得引入新 CI、服务器、域名、Suite、镜像发布体系或服务器源码修改。
- 永久口径已最小写入 `docs/operations/MARKETCLAW_V1_RELEASE_STANDARD.md`；当前四功能执行状态见 `FOUR_FUNCTION_RELEASE_CLOSEOUT_V1`。本节不改变既有生产身份、回滚目标或企微共享配置。
