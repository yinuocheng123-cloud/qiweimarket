# MarketClaw Version History Index

本文件只用于定位原始版本记录，不代替原始记录中的基线、证据、结论、风险或回滚条件。执行触发 `Version Context Retrieval` 的任务时，必须打开相应原始记录确认，不能只依赖本索引、Git Commit、PR 描述或后续摘要。

## 使用方式

1. 按下表从上到下读取最近 3 个版本记录；不足 3 个时读取全部已有记录。
2. 根据当前任务继续打开记录中与本次修改直接相关的 `Related Versions`。
3. 对直接影响实现、架构、兼容性、安全性或回滚的结论，必须以原始版本记录为准。
4. 新增版本记录后，将其插入表格首行，保持按日期与版本顺序倒序排列。

## 命名约定

- 文件名：`YYYY-MM-DD-<version-id-lowercase>.md`
- `Version ID` 使用稳定、可检索的大写标识，例如 `HUMAN_UI_PHASE1_V1`。
- 每个记录必须包含带关系和原因的 `Related Versions`；首个记录无可引用历史时，也必须明确说明历史缺失和交叉确认来源。

## 版本定位

| 日期 | Version ID | 状态 | 涉及模块 | 原始记录 |
| --- | --- | --- | --- | --- |
| 2026-09-27 | BUSINESSPACK_PRODUCT_MODEL_V123 | PASS_PRODUCTION_ACCEPTANCE | v1.2.3 已上线；客户推进阶段八字段、行业模板与企业实例分离、销售只读阶段及推荐武器通过生产验收；无 schema migration | [原始记录](2026-09-27-businesspack-product-model-v123.md) |
| 2026-09-27 | ENTERPRISE_OPERATION_CONFIG_V11_WHOLE_WOOD_BUSINESSPACK_V1 | LOCAL_BUILD_DATABASE_BROWSER_AND_SCOPE_PASS_PENDING_GITHUB_AND_RELEASE | 整木行业模板初始化、6/8/7/12/20 默认经营内容、结构化销售武器、销售只读武器库及 AI 读取准备；无 schema migration | [原始记录](2026-09-27-enterprise-operation-config-v11-whole-wood-businesspack-v1.md) |
| 2026-09-27 | ENTERPRISE_OPERATION_CONFIG_V1 | PRODUCTION_DEPLOYED_AND_ACCEPTED | 企业经营配置四模块、客户分类/标签、经营阶段、沟通规则及既有 Arsenal 复用；additive migration 未重复执行，连接容量恢复后 v1.2.1 已发布并通过生产角色/租户/健康验收 | [原始记录](2026-09-27-enterprise-operation-config-v1.md) |
| 2026-09-27 | ENTERPRISE_AI_OPERATIONS_V1 | LOCAL_BUILD_DATABASE_BROWSER_AND_SCOPE_PASS_PENDING_RELEASE | AI服务真实状态、真实Token账本、调用时价格快照、企业/成员/功能用量与最近20条；服务端租户与平台代管复用 | [原始记录](2026-09-27-enterprise-ai-operations-v1.md) |
| 2026-09-27 | ENTERPRISE_KNOWLEDGE_ASSETS_V1 | LOCAL_BUILD_BROWSER_DATABASE_AND_SCOPE_PASS_PENDING_GITHUB_AND_RELEASE | 企业知识资产首页、七分类、来源资料管理、销售资料并入分类及 additive KnowledgeSource 元数据；企微和 AI 调用链不变 | [原始记录](2026-09-27-enterprise-knowledge-assets-v1.md) |
| 2026-09-26 | WECOM_SMART_REPLY_OAUTH_V1 | PRODUCTION_V1_1_9_DEPLOYED_PENDING_REAL_WECOM_RECLICK | 企微直达智能回复时回到既有成员 OAuth；增加脱敏阶段事件与 Cookie 失败显式状态；旧 market 已删除；不改授权/其余三入口/数据库 | [原始记录](2026-09-26-wecom-smart-reply-oauth-v1.md) |
| 2026-09-26 | PLATFORM_ENTERPRISE_IMPERSONATION_V1 | LOCAL_BUILD_BROWSER_AND_TENANT_ISOLATION_PASS_PENDING_RELEASE | 平台管理员选择企业、独立代管会话、复用企业后台、持续状态栏、退出与关键写审计；不授予永久企业角色 | [原始记录](2026-09-26-platform-enterprise-impersonation-v1.md) |
| 2026-09-26 | PLATFORM_WECOM_TOOLBAR_ACCESS_V1 | PRODUCTION_RELEASED_AND_PLATFORM_ACCESS_VERIFIED | 平台管理员只读企微工具栏配置入口、共享平台导航；不改租户数据权限/账号/数据库/企微授权 | [原始记录](2026-09-26-platform-wecom-toolbar-access-v1.md) |
| 2026-09-25 | WECOM_TOOLBAR_CONFIGURATION_HELPER_V1 | LOCAL_BROWSER_AND_BUILD_PASS_NOT_DEPLOYED | 管理后台企微工具栏配置助手、环境Origin生成URL及复制交互；不改企微配置/授权/四功能 | [原始记录](2026-09-25-wecom-toolbar-configuration-helper-v1.md) |
| 2026-09-24 | FOUR_FUNCTION_RELEASE_CLOSEOUT_V1 | LOCAL_EQUIVALENT_VALIDATION_PENDING_ACTIONS_BLOCKED_EXTERNAL | Compose 代理旁路、精确历史误报处置、SARIF 根目录对齐及普通风险本地等价发布口径；不改应用运行时代码 | [原始记录](2026-09-24-four-function-release-closeout.md) |
| 2026-09-24 | IDENTITY_ENTRY_ROUTING_V1 | LOCAL_BROWSER_PASS_TEMP_RUNNER_CHECKS_PENDING_NOT_DEPLOYED | 三角色及四入口浏览器回归通过；负责人批准临时runner真实检查；最终范围固定至已验收身份补丁，生产未改 | [原始记录](2026-09-24-identity-entry-routing.md) |
| 2026-09-23 | WECOM_SALES_P0 | Draft；GitHub发现并发草稿缺陷，最小修复本地14项数据库回归通过 | 界面不变；最终候选GitHub检查与制品待完成，未发布；真实A→B→A待验收 | [原始记录](2026-09-23-wecom-sales-p0.md) |
| 2026-09-21 | `V113_PRODUCTION_RELEASE` | PUBLIC_V114_RC3_UNCHANGED | 本轮只读核实公网 v1.1.4-rc3 / 4ba254e；fbe7e71仅本地独立测试，未切流或更改正式企微配置 | [原始记录](./2026-09-21-v113-production-release.md) |
| 2026-09-20 | `WECOM_INSTALL_RECOVERY_V1` | LOCAL_PASS_CI_PENDING | WeCom install paths, staged authorization recovery, redacted diagnostics | [原始记录](./2026-09-20-wecom-install-recovery-v1.md) |
| 2026-09-15 | V112_RELEASE_PREPARATION | IN_PROGRESS | Locked admin UI release preparation and fixed artifact acceptance | [原始记录](./2026-09-15-v112-release-preparation.md) |
| 2026-09-15 | `ADMIN_CONSOLE_V112` | LOCAL_CHECKS_PASS_BROWSER_ACCEPTANCE_PENDING | Desktop admin routes, session-derived identity, scoped read-only summary, isolated static preview | [原始记录](./2026-09-15-admin-console-v112.md) |
| 2026-09-15 | `ENTERPRISE_KNOWLEDGE_MVP_V1` | LOCAL_MVP_ACCEPTANCE_PASS | Admin TXT/Markdown upload, existing KnowledgeSource, tenant retrieval, reply citations | [原始记录](./2026-09-15-enterprise-knowledge-mvp-v1.md) |
| 2026-09-14 | `WECOM_THIRD_PARTY_FIRST_AUTH_V1` | LOCAL_IMPLEMENTATION_PASS_REGRESSION_BASELINE_BLOCKED | Suite callback/token, tenant authorization, employee OAuth and single-contact JS-SDK | [原始记录](./2026-09-14-wecom-third-party-first-auth-v1.md) |
| 2026-09-12 | `SALES_ASSISTANT_POLISH_V1` | LOCAL_ACCEPTANCE_PASS | Sales reply structure, customer judgment and light UI; unchanged product scope | [原始记录](./2026-09-12-sales-assistant-polish-v1.md) |
| 2026-09-09 | `NEXT_SHARP_SECURITY_PATCH_V1` | LOCAL_VERIFIED_CI_PENDING | Exact production security pins and unchanged-product regression | [原始记录](./2026-09-09-next-sharp-security-patch-v1.md) |
| 2026-09-09 | `TOPOLOGY_RECOVERY_CHAIN_V1` | RECOVERY_LOCAL_VALIDATED_SECURITY_PATCH_PENDING | Trusted snapshot recovery through actual observation and rollback entries | [原始记录](./2026-09-09-topology-recovery-chain-v1.md) |
| 2026-09-08 | `DYNAMIC_TOPOLOGY_STATE_CONTRACT_V1` | LOCAL_PASS | Phase-aware exact topology and four-state transition regression | [原始记录](./2026-09-08-dynamic-topology-state-contract-v1.md) |
| 2026-09-08 | `STRICT_NAMED_TOPOLOGY_GATE_V1` | LOCAL_PASS | Exact named topology profile, dry-run parity and regression coverage | [原始记录](./2026-09-08-strict-named-topology-gate-v1.md) |
| 2026-09-08 | `STABLE_RELEASE_TAG_COMPATIBILITY_V1` | LOCAL_PASS | Stable/RC release contract and release governance tests | [原始记录](./2026-09-08-stable-release-tag-compatibility-v1.md) |
| 2026-09-07 | `ACCEPTED_SALES_WORKSPACE_CI_GATES_V1` | IN_VERIFICATION | Fast Sales contract, RC9 exact scope, Draft PR #38 CI gates | [原始记录](./2026-09-07-accepted-sales-workspace-ci-gates-v1.md) |
| 2026-09-07 | `MAIN_ALIGNED_SALES_WORKSPACE_CANDIDATE_V1` | LOCAL_CANDIDATE | Accepted sales workspace, relevant material copy, item records, tenant isolation, Studio/Arena removal | [原始记录](./2026-09-07-main-aligned-sales-workspace-candidate-v1.md) |
| 2026-09-03 | `CONTENT_SUPPLY_TO_MARKETCLAW_NONPROD_INTEGRATION_V1` | IN_VERIFICATION | Signed intake, existing Arsenal draft/review/copy, tenant/version/lifecycle safety | [原始记录](./2026-09-03-content-supply-arsenal-nonprod-integration-v1.md) |
| 2026-09-02 | `RC13_LEGACY_POOL_CAPACITY_GOVERNANCE_V1` | FIX_REQUIRED | Legacy pool limits, five-slot reserve, reversible maintenance and production-topology acceptance | [原始记录](./2026-09-02-rc13-legacy-pool-capacity-governance-v1.md) |
| 2026-09-02 | `RC13_PRISMA_CONNECTION_EXHAUSTION_REPAIR_V1` | FIX_REQUIRED | Prisma singleton, fixed pool budget, customer-sandbox fanout, capacity gate and double-instance soak | [原始记录](./2026-09-02-rc13-prisma-connection-exhaustion-repair-v1.md) |
| 2026-09-02 | `RC13_BUSINESSPACK_FIXTURE_SHAPE_SURGICAL_REPAIR_V1` | READY_FOR_PR | BusinessPack compatibility shape, fixture 013, Fixture Authority and deterministic regression | [原始记录](./2026-09-02-rc13-businesspack-fixture-shape-surgical-repair-v1.md) |
| 2026-09-02 | `RC13_READONLY_QUERY_LIFECYCLE_CONTRACT_REPAIR_V1` | READY_FOR_MERGE | Staged readonly-query Authority, initial/restore/candidate controllers, lifecycle coverage and first-failure evidence | [原始记录](./2026-09-02-rc13-readonly-query-lifecycle-contract-repair-v1.md) |
| 2026-09-01 | `RC13_SEALED_INITIAL_READONLY_QUERY_AND_EXIT_PROPAGATION_REPAIR_V1` | READY_FOR_DRAFT_PR | Sealed initial/read-only SQL, SSH stdin transport, exact exit propagation and query Authority | [原始记录](./2026-09-01-rc13-sealed-initial-readonly-query-and-exit-propagation-repair-v1.md) |
| 2026-09-01 | `RC13_EXECUTION_ROOT_NOEXEC_COMPATIBILITY_REPAIR_V1` | READY_FOR_DRAFT_PR | Exec-capable immutable package root, noexec window state root, entry dispatcher and kernel tests | [原始记录](./2026-09-01-rc13-execution-root-noexec-compatibility-repair-v1.md) |
| 2026-09-01 | `RC13_DATABASE_CAPACITY_QUERY_QUOTING_REPAIR_V1` | READY_FOR_DRAFT_PR | Read-only database capacity query stdin boundary, observable fail-closed wrapper and package closure | [原始记录](./2026-09-01-rc13-database-capacity-query-quoting-repair-v1.md) |
| 2026-09-01 | `RC13_RELEASE_MANIFEST_IDENTITY_AUTHORITY_REPAIR_V1` | READY_FOR_DRAFT_PR | Actions Artifact/inner Manifest/canonical identity authority, external identity closure and SCA integration | [原始记录](./2026-09-01-rc13-release-manifest-identity-authority-repair-v1.md) |
| 2026-09-01 | `RC13_SELF_CONTAINED_FIXTURE_AND_RUNTIME_CLOSURE_V1` | READY_FOR_DRAFT_PR | Embedded production Fixture, runtime dependency closure, SCA binding and clean-room package verification | [原始记录](./2026-09-01-rc13-self-contained-fixture-and-runtime-closure-v1.md) |
| 2026-09-01 | `RC13_PROVENANCE_AND_FAIL_CLOSED_REPAIR_V1` | READY_FOR_DRAFT_PR | Application identity authority, package provenance, deterministic fail-closed build and validation | [原始记录](./2026-09-01-rc13-provenance-and-fail-closed-repair-v1.md) |
| 2026-08-31 | `RC13_CHANGE_WRAPPER_FORENSIC_AND_REBUILD_V1` | READY_FOR_DRAFT_PR | Fixture-stage forensic boundary, atomic wrapper telemetry, redaction, fault injection | [原始记录](./2026-08-31-rc13-change-wrapper-forensic-and-rebuild-v1.md) |
| 2026-08-31 | `CANDIDATE_TRANSPORT_ORCHESTRATOR_V1` | IN_PROGRESS | Candidate transport preflight, temporary edge observability, explicit child status propagation | [原始记录](./2026-08-31-candidate-transport-orchestrator-v1.md) |
| 2026-08-31 | `FINAL_PACKAGE_EXECUTION_CONTRACT_V1` | IN_PROGRESS | Final package, shell invocation contract, Linux extraction | [原始记录](./2026-08-31-final-package-execution-contract-v1.md) |
| 2026-08-31 | `RC13_SECURITY_BOUNDARY_AND_ROLLBACK_PACKAGE_FIX_V1` | BLOCKED_SAFE | Shared-host security acceptance, rollback package wrappers, LF regression | [原始记录](./2026-08-31-rc13-security-boundary-and-rollback-package-fix-v1.md) |
| 2026-08-31 | `RC13_HAIRPIN_OBSERVATION_GATE_V1` | IN_PROGRESS | Shared-host multi-path observation, hairpin classification, verified rollback | [原始记录](./2026-08-31-rc13-hairpin-observation-gate-v1.md) |
| 2026-08-31 | `RC13_PRODUCTION_TOPOLOGY_BINDING_V1` | IN_PROGRESS | Shared-host topology binding, candidate port, verified rollback, backup source | [原始记录](./2026-08-31-rc13-production-topology-binding-v1.md) |
| 2026-08-30 | `RC13_DEPLOYMENT_CONTRACT_REMEDIATION_V1` | IN_PROGRESS | Shared-host release identity, dynamic migration reconciliation, deployment gates | [原始记录](./2026-08-30-rc13-deployment-contract-remediation-v1.md) |
| 2026-08-30 | `RC13_CONTAINER_SECURITY_REMEDIATION_V1` | IN_PROGRESS | Pinned Node/Alpine runtime, Docker Scout remediation, RC8 exact scope | [原始记录](./2026-08-30-rc13-container-security-remediation-v1.md) |
| 2026-08-30 | `COMMERCIAL_READINESS_SPRINT_V1` | COMPLETE | Authentication harness, tenant-safe workbench, admin recovery, commercial QA | [原始记录](./2026-08-30-commercial-readiness-sprint-v1.md) |
| 2026-08-30 | `VERSION_CONTEXT_GOVERNANCE_V1` | COMPLETE | Repository governance, Codex instructions, documentation | [原始记录](./2026-08-30-version-context-governance-v1.md) |

## 模板

- [版本记录模板](./TEMPLATE.md)

当前 v1.1.4-rc1 候选验收更新：标记企业两类账号、知识与 Sales 真实 HTTP 闭环通过；成员可见性失败，切流 HOLD；原配精材原账号未验收。详见 [同一发布记录](./2026-09-21-v113-production-release.md)。


- 2026-09-22：历史站点 Basic Auth 取消及 rc3 继续发布，沿用 [v1.1.3 生产/后续发布主记录](2026-09-21-v113-production-release.md)；配置提交与实际切流结果见原记录，不新建重复文档。
- 2026-09-22 已切流：v1.1.4-rc3 公网三角色真实密码登录通过，历史测试认证已移除；N-1=v1.1.3-session-recovery.1，主记录已保存配置备份和回滚快照，企微扫码仍暂停。

- 2026-09-23：整木智库测试安装active后OAuth核验：当前成员授权列表为空、真实登录受阻；保留原授权，详情见[同一Master](2026-09-21-v113-production-release.md)，不以未上线提示直接要求上架。

- 2026-09-23 18:25：官方重新核验整木智库现为管理员授权、可见5人，安装者可见且具有应用管理权限；基础版试用至9月27日21:01:11，真实OAuth待验收。以[同一Master最新节](2026-09-21-v113-production-release.md)覆盖此前当前状态判断。

2026-09-24 补充：P0 唯一应用候选仍为 fbe7e71；PR59 增加精确版本范围与现有一键链整合，完整 shared-host 门禁在 93063ea 上 PASS_LOCAL；历史扫描/GitHub/真实入口仍阻塞，生产和企微配置不变。详见同一 Master 和 P0 记录。
