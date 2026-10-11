# WECOM_DATAZONE_V1410_CLOSURE

- Version ID: `WECOM_DATAZONE_V1410_CLOSURE`
- Date: 2026-10-11
- Status: `CODE_READY_AND_PROGRAM_REVIEW_READY_REAL_E2E_EXTERNAL_PENDING`
- Production baseline: v1.4.9 / `e4c576ff2441af3ec661ef214d2cb3c7d88eaeca`（未改动）
- Local source baseline: `6510b7d055121d3c98696fd7daeb233011ac3a19`
- Objective: 在不触碰生产、正式客户消息和企微外部配置的前提下，收口官方通知到智能回复展示的程序可控缺陷，形成可追溯审核制品。
- Non-goals: 不重做 OAuth，不上传/送审，不开启权限，不绑定应用，不改生产回调/密钥/数据库，不读取正式聊天，不自动发送。

## 最终状态

| 状态 | 结论 | 边界 |
| --- | --- | --- |
| A. CODE_READY | **YES** | 源码、离线协议、数据库隔离、应用回归、Linux 镜像及恢复验证完成。 |
| B. REVIEW_READY | **YES（仅程序审核制品）** | 制品可上传并提交程序审核；尚未执行上传/送审。模型能力、知识集、应用权限与企业授权仍是外部步骤。 |
| C. REAL_E2E_PASS | **NO** | 官方程序审核/发布、应用绑定、企业二次授权和真实测试会话尚未完成；不得以本地结果替代。 |

真实业务验收 `BLOCKED_OWNER_ACCEPTANCE_MISSING`。当前不具备生产发布审批条件，也未获得生产部署权限。

## 修复清单

1. 通知入口严格支持官方 `ToUserName`、`sys/program_notify`，在验签解密后按有效 suite + corp 授权映射企业；重复通知幂等，日志不记录正文、授权码、Cookie、令牌或密钥。
2. 严格按官方 `sender_type` 区分方向：仅接收外部联系人入站（2），要求唯一员工接收者（1）；拒绝群聊、出站、错企业/员工/客户和不支持消息类型。
3. 同步消息支持官方 cursor 分页、批次继续、乱序/重复/冲突、延迟、超时和重启恢复；“未收到通知”“同步中”“已确认空批次”“失败”不再混为无新消息。
4. 事件、消息、模型操作和结果均按 corp / agent / employee / external-contact 范围约束；切客使用 `conversationScope`，旧无作用域结果不可见，迟到结果不能覆盖当前客户。
5. 模型请求改用官方 `doc_retrieval_params.retrieved_knowledge_list` / `{doc_fragments}` 契约；严格检查失败列表、过滤片段、30–150 字回复和五字段输出。知识缺失或模型状态不确定时失败关闭，不编造事实或引用。
6. 应用端改为每企业强制配置 program/model/knowledge-base/revision/private-key；先验证专区有效权限，48002 明确阻塞；不再使用跨企业全局密钥或知识配置回退。
7. 手机端真实显示未授权、未接通、处理中、空批次、失败、已生成；企微入口仅保留安全复制，不注册 `sendChatMessage`，发送接口失败关闭，未经销售确认绝不发送。
8. 参谋部收敛为客户判断和一项优先行动；跟进记录只保存人工确认事实；企微模式移除重复资料/判断/下一步区块。

对应本地提交：`ecd6712`（链路与交互）、`865c638` 与 `6510b7d`（审核构建脚本 PowerShell 5.1 兼容）。

## CHANGE_SCOPE

- 应用：当前会话通知解析、专区调用、结果作用域、智能回复状态和安全复制边界。
- DataZone：程序核心、协议配置、提示词、依赖锁、Docker 构建、分页/事件/幂等测试。
- 数据库：为 `WecomSmartReplyResult` 增加可空 `conversationScope`，唯一约束改为企业 + 用户 + 客户 + 消息 + 作用域。
- 测试/文档：新增协议、事件保留、数据库隔离验收；更新旧智能回复与企微 SDK 契约；记录官方外部步骤。
- 权限/API：不降低认证或租户检查；专区请求改为每企业显式配置并在调用前验证权限。
- 用户数据：本地测试仅使用合成隔离数据并事务回滚；正式客户、29 条知识及生产数据库未写入。
- Incidental/refactor: NONE。未修改已通过 OAuth、CorpID、员工绑定或四入口路由。

## DATABASE_CHANGE

- ADD ONLY: `WecomSmartReplyResult.conversationScope String?`。
- INDEX ADDITION: 增加包含 `conversationScope` 的作用域唯一索引，并保留旧 enterprise/customer/message 唯一索引，以维持 v1.4.9 应用回滚兼容。
- DELETE/DATA MIGRATION: NONE；旧行保持 `NULL` 且运行时失败关闭，不跨会话复用。
- Rollback: v1.4.9 应用可以在前向兼容 schema 上直接回滚；如需回退 schema，仅在尚未产生 scoped rows 时执行随迁移提供的 `rollback.sql`，否则必须使用迁移前数据库备份或兼容性版本恢复。

## 完整测试矩阵

| 项目 | 结果 | 说明 |
| --- | --- | --- |
| 官方通知字段、验签后企业映射、消息方向/类型 | PASS | Node 协议 5/5；Python 镜像协议 13/13。 |
| 分页、重复、缺失、乱序、延迟、超时、重启续跑 | PASS_LOCAL_SYNTHETIC | 覆盖 cursor 续页、持久化状态、冲突拒绝和幂等；不冒充官方真实消息。 |
| 企业/员工/客户三级隔离与越权拒绝 | PASS | 当前会话 Node 15/15；隔离 PostgreSQL 事务测试通过并回滚。 |
| 模型与知识输入契约、命中/缺失/异常降级 | PASS_CONTRACT | 官方结构、失败列表、过滤片段和长度已覆盖；真实官方 KB 命中为外部待验。 |
| 通知→结果→前端展示 | PASS_LOCAL_CONTRACT | 应用状态机及 390×844 本地布局通过；真实专区回传外部待验。 |
| 服务重启、恢复、镜像启动 | PASS | 固定镜像无网络健康通过；tar `docker import` 后无网络健康通过。 |
| OAuth、企业识别、客户识别、四入口回归 | PASS_EXISTING_LOCAL | 回调、四入口、第三方授权及企微销售 29/29 保持通过；未重做生产 OAuth。 |
| Prisma / TypeScript / Next / lint | PASS | Prisma validate/generate、`tsc --noEmit`、Next production build（35 页）、scope guard、diff check 通过。 |
| 智能回复旧核心回归 | PASS | 10 场景；安全复制、单次生成、无自动发送。 |
| 真实原配精材“精配料是什么？” | **EXTERNAL_PENDING** | 未使用正式消息或假知识；需官方审核授权后验证真实 KB 命中与回复。 |

## 审核制品

- Path: `integrations/wecom-datazone/artifacts/marketclaw-datazone-program-v1.4.10-review.tar`
- Version: `v1.4.10-review`
- Baseline commit: `6510b7d055121d3c98696fd7daeb233011ac3a19`
- Source digest: `3fa32718e7bbb51e3a4784e094bae08b72e4e09376fc2351e040fe8b6e3c15dc`
- Image: `marketclaw-datazone-program:review-3fa32718e7bb`
- Image ID: `sha256:ede640455162fbe5b33d08537e0bdefc8a7a7c27cd8042802b94123bf5f34475`
- Artifact SHA-256: `1e88159d02e0c1c247826927f8f7bc5a3554c372f5e127450fd75dbb64df4f7a`
- Manifest: 同路径 `.manifest.json`，含逐文件哈希、精确依赖、官方契约、镜像身份与恢复方法。
- Restore verification: `docker import` 后使用包内固定启动命令运行，`/health` 返回 ok；内嵌 revision/version 与 manifest 一致。

## 官方契约兼容结论

- 兼容官方 99843 `program_notify`、99849 `spec_notify_app`、101365 `sync_msg`、100289 通用模型/文档片段契约的当前已公开必需字段与方向。
- `sendChatMessage` 是发送能力，不是输入框草稿能力；本版本未注册/调用，继续由销售复制、核对并手动发送。
- 程序输出不伪造知识引用。只有官方模型实际返回且能与授权知识来源对应时才展示依据；否则明确为无可核验引用。

## 外部待验与最短后台步骤

以下均未执行，且需要分别批准外部写入：

1. 服务商后台 → 数据与智能专区 → **MarketClaw DataZone**：用上述 SHA-256 核对并上传 v1.4.10 审核包，确认启动命令 `/usr/local/marketclaw-datazone/start.sh`、三项已有 ability ID 和包内版本，再点击“提交审核”；审核通过后按页面实际动作发布。不要覆盖身份不明旧包后直接送审。
2. 同一专区 → **Hunyuan · 快速回答** → 已有自定义模型能力：核对本版本提示词与五字段输出，绑定原配精材获准知识集；记录真实 model ability ID、knowledge base ID 和知识修订号。知识集中必须包含负责人确认的“精配料”定义；缺失则先补知识，不用模型猜测。
3. [MarketClaw 应用权限页](https://open.work.weixin.qq.com/wwopen/developers/tools#/sass/apps/detail/apiAuth/wwae11000262742fc3) → 数据与智能专区权限 → 编辑/开启：仅选择已审核程序、模型和批准数据范围后保存。
4. 原配精材企业管理后台 → 应用管理 → MarketClaw → 授权信息：完成专区二次授权；随后安全与管理 → 管理工具 → 数据与智能专区 → 会话内容，只启用获准测试范围。
5. 获得单独批准后，Codex 才配置每企业公钥/事件接收及 `WECOM_DATAZONE_CORPS_JSON`，用授权测试员工和同意测试联系人验证真实通知、真实 KB、结果回传和手机展示。测试只复制，不发送，不写正式跟进。

真实验收清单：自动登录；当前企业/员工/客户匹配；新客户消息产生真实通知；处理中/空/失败状态准确；“精配料是什么？”命中授权知识且不编造价格库存交期工艺；切客不残留；重复/迟到不串户；回复仅安全复制；无正式客户数据变更。

## 回滚、资源与风险

- Production rollback: v1.4.9 保持原样，本轮无生产操作。
- Candidate rollback: 删除/停用未上传的本地候选即可；未来若执行数据库迁移，按 DATABASE_CHANGE 的备份条件回滚。
- Main blocker: `PROGRAM_REVIEW_AND_DATAZONE_AUTHORIZATION_PENDING`。
- Knowledge risk: 现有 MarketClaw 29 条知识不等于已进入官方获准知识集；未核对真实 KB 前不能宣称知识问答通过。
- Asset lifecycle: 保留当前 v1.4.10 审核 tar、manifest 和构建镜像；历史 1.0.1 manifest 仅为旧候选证据，不是本次上传目标。生产 N/N-1 资产未触碰。

## Related Versions

- `WECOM_CONVERSATION_V1410_PHASE1`：提供后台已知状态和早期协议缺口，本记录用已完成修复与制品证据取代其本地待修结论。
- `WECOM_MOBILE_CONVERSATION_AUDIT_V1`：保留“未接通不能显示等待新消息”和安全复制边界。
- `WECOM_ENTRY_RECOVERY_V149`：生产 OAuth、企业/客户识别基线保持不变。
- `WECOM_DATAZONE_APPLICATION_ADAPTATION_V1`：历史包不可证明身份，本记录以新 commit/hash/manifest 建立可追溯替代。
