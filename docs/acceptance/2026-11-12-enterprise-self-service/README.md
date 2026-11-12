# MarketClaw 企业自助开通与 DataZone 闭环候选验收

日期：2026-11-12。范围：复用 PR #108，企业管理员自助授权、企业隔离运行配置、已审核知识增量同步、当前单聊三档有依据回复。人工确认发送；没有自动发送能力。当前是开发候选，尚未获得真实手机端到端验收和生产发布批准。

## 当前实际结果

生产只读核验：`v1.4.33`，Commit `54d0bf8cd7f065847394150aba3ab5ab0df16a4a`，运行镜像 ID／当前 RepoDigest `sha256:703dee542d9b4b13a26b28115cb7df8c6ffb6a00992d23bd1addf0c84a5261cb`。运行健康。本轮未部署、未迁移生产数据库、未更改生产配置、未扩展企业权限、未安装应用、未发布 DataZone 程序。

09:57 CST 官方只读结果：原配精材 CorpID 引用 `wpBti9Dw…N42w` 与 AgentID `1000014` 匹配；应用有效权限含 `datazone:data:chat`，专区授权查询返回 HTTP 200 / errcode 0。原先的 48002 已解除，企业专区无需重新申请。知识权限 `datazone:data:knowledge_base` 不在当前列表中。版本 2、3 的试用状态均为 1，授权成员数均为 0，成员／部门／标签授权范围均为空；有效期截至 2026-12-11 23:59:59 CST。应用可见员工 5 人不能代替会话授权范围。

生产缺少 `WECOM_DATAZONE_CORPS_JSON` 及该企业程序／模型／密钥绑定。官方现有接口响应未提供可验证的正式应用版本、准确 ProgramID、模型 AbilityID、modelId 和程序上线版本；这些值仍为 **UNKNOWN**，不能填入猜测值。企业后台已定位到应用管理及 MarketClaw，但详情交互超时后停止了重复浏览器尝试。

| 完成项 | 状态 | 证据与边界 |
| --- | --- | --- |
| DATAZONE_APP_PERMISSION | PASS_REAL | 当前应用含会话内容数据权限；官方查询成功 |
| DATAZONE_SESSION_PERMISSION | BLOCKED_EXTERNAL | 完整可用会话授权尚缺试点员工范围，人数为 0 |
| DATAZONE_RUNTIME | BLOCKED_EXTERNAL | 生产绑定未配置，正式程序及模型标识未核实 |
| REAL_CHAT_READ | BLOCKED_EXTERNAL | 未运行真实客户读取，不以合成消息替代 |
| KNOWLEDGE_SYNC | PASS_LOCAL / PASS_MOCK | 逐文档增量、Hash、版本及异常恢复测试通过；真实专区知识权限仍缺 |
| KNOWLEDGE_RETRIEVAL | PASS_LOCAL / PASS_MOCK | 沿用 PR108 检索修复；逐段来源标记及当前企业引用校验通过；未证明真实专区召回 |
| SMART_REPLY | PASS_LOCAL / PASS_MOCK | 三项不同策略及逐档来源合同通过，真实模型未验收 |
| MOBILE_DISPLAY | PASS_LOCAL | 390px 本地 IAB 页面截图；不是员工手机真实消息截图 |
| REAL_SINGLE_CHAT_E2E | BLOCKED_EXTERNAL | 无真实消息、真实模型与员工手机串联证据 |

## 已实现的用户流程

1. `/wecom/connect` 提供官方管理员扫码授权入口。带签名、10 分钟有效、单次使用的状态绑定 Cookie；现有企业管理员的目标企业只从服务端身份取得。重复回调和并发回调去重，撤销管理员权限后不允许继续绑定。CorpID 冲突拒绝覆盖。
2. 官方可信授权身份存在时建立首位企业管理员；缺少可信管理员身份时保留待开通记录，不猜测员工身份、不把任意人提升为管理员。现有企业不重装，现有业务数据和成员沿用。
3. 管理员通过原 OAuth 的 `target=setup` 进入开通检查。企业管理员无需平台代操作；正式测试转正式操作仍仅限平台权限。检查区分配置存在、官方有效权限、成员范围和真实运行；过期权限不得算通过。
4. 平台一次配置已核实的程序／模型元信息；新安装企业的密钥通过现有 AES-256-GCM 密钥渠道加密存储。只有真实有效权限、非空会话成员范围满足后，首次配置才调用官方公钥和事件绑定接口。并发仅执行一次；结果不明停止自动重试；已安装企业不自动轮换密钥。
5. 保持唯一聊天工具栏 `/wecom?target=reply`，保留既有业务功能。当前客户须由原生 `single_chat_tools` 与服务端员工跟进关系共同确认；不使用 chat_attachment，不猜客户。新增同一客户可见页面的有界刷新；编辑草稿后不自动覆盖。
6. 只同步当前企业已审核导入的知识；按文档版本／Hash 更新变化项，记录当前来源清单；每段文档带来源与 Hash。模型输出“稳妥回应／价值沟通／推进下一步”三档不同内容，每档引用在当前企业快照中核验原文、Hash 和版本。无依据明确待核实；不把聊天全文写入知识库。

## 本地验收

- 本地独立库 `marketclaw_selfservice_20261112_test`，现有原生 PostgreSQL，32 个迁移全部成功。未启动 Docker 或 WSL，未安装依赖。
- 真实数据库验证：首次配置并发只注册一个公钥和一次回调；企业间密文不可互换，复合外键拒绝跨企业；旧安装不换密钥；撤销授权和版本不符拒绝使用；不确定写入不盲重试；一次性授权并发、管理员撤销和回滚演练见 `local-runtime.json`。
- 真实 HTTP 验证：管理员无需平台代操作，普通员工／匿名／跨来源拒绝；伪造 enterpriseId 和 CorpID 被忽略，检查记录只属于已登录管理员企业。见 `local-http.json`。
- 浏览器实际登录与 390px 页面检查通过，公开页无虚假退出按钮；截图 `connect-390-local.jpg`、`admin-390-local.jpg`、`checks-390-local.jpg`。
- `npm test` 80 项通过；授权状态与现有企业绑定专项 44 项通过；回调持久化及协议专项 31 项通过；Python 19 项通过；引用专项 2 项及有效期专项 1 项通过。以上组有交集，不相加冒充独立总数。TypeScript 与 scope guard 通过。
- 官方真实授权回调耗时、生产真实模型、手机 single_chat_tools 消息流尚未实测。自动化和本地浏览器不代表业务方验收。`BLOCKED_OWNER_ACCEPTANCE_MISSING`。

## CHANGE_SCOPE / DATABASE_CHANGE

改动文件按候选 scope 清单逐项列出。应用改动仅包含开通页与配置检查、签名授权目标、管理员 OAuth 目标、企业运行配置读取、三档回复及知识引用。DataZone 改动仅包含知识增量能力和与应用匹配的三档输出合同。测试更新匹配新增表及新合同；未调整依赖、现有客户经营功能、生产部署脚本或其他企业配置。

`DATABASE_CHANGE=ADD_ONLY`：新增 `WecomDataZoneRuntime`，复合键绑定 Suite / Corp / Enterprise。字段只保存状态、元信息 Hash 与加密运行配置；不存聊天明文。现有表数据零回填、零删除、零权限变更。应用回滚保留新增表和密文；空测试表可执行提供的 SQL 回滚，非空表回滚明确拒绝删除。生产迁移尚未批准、未执行。

`PRODUCTION_DEPLOY_PERMISSION=NONE`。后续只有候选范围、真实验收及确切 Commit 被批准后，才可按本地→GitHub→服务器流程部署。当前生产版本和制品均保持不变。

## 外部真实验收剩余动作

平台侧：核验服务商 MarketClaw 正式应用版本所绑定的原有 DataZone 程序和模型精确 ID／版本。当前代码使用四项能力及三档输出合同；必须比对已上线内容，不能声称线上已经匹配，也不能重复发布相同程序。按实际差异走正常版本审核流程；只处理知识集和会话闭环必需权限。

企业管理员集中待办：原配精材企业微信管理后台 → 应用管理 → MarketClaw → 授权信息，核对并完成必需的数据权限确认，并将会话授权范围限定为已确定的试点员工。需要的是应用数据授权和成员范围，不是重新申请企业专区、重新安装或扩大组织架构权限。详情页内控件尚未取得浏览器证据，不虚构按钮名称。

授权和精确绑定确认后：补齐该企业安全运行配置；在原有统一入口验证真实客户 A→B、不同员工、重复／迟到消息、无法匹配与无权访问拒绝；检查三档内容与逐档知识引用，最后由员工手机编辑、人工发送验收。不得在这些证据缺失时把上述 BLOCKED_EXTERNAL 改成 PASS_REAL。

## 官方依据

- [应用权限详情及到期规则](https://developer.work.weixin.qq.com/document/path/99052)
- [专区授权版本与成员范围](https://developer.work.weixin.qq.com/document/path/100244)
- [设置公钥](https://developer.work.weixin.qq.com/document/path/99845)
- [配置接收事件的程序](https://developer.work.weixin.qq.com/document/path/99850)
- [知识集管理协议](https://developer.work.weixin.qq.com/document/path/99836)
- [通用模型及 var_args](https://developer.work.weixin.qq.com/document/path/100289)

UNIQUE_GOAL=企业自助开通与真实消息智能回复；DEVIATION_VALUE=0；DEVIATION_STATUS=范围内；GOAL_PROGRESS=本地候选与权限缺项已验证，真实闭环未完成；PROGRESS_DELTA=新增自助开通、加密运行配置和三档知识引用；已完成=上述本地及只读验证；BLOCKER=范围0、知识授权、正式绑定和真实验收；NEXT_SINGLE_ACTION=完成候选 GitHub CI 后核对正式服务商绑定。

## GitHub 候选与收尾修正（2026-11-12 12:20 CST）

[Draft PR109](https://github.com/yinuocheng123-cloud/qiweimarket/pull/109) 已创建，依赖 PR108，保持未合并。应用和专区程序源码冻结于 fdcb2469f9217312756825b96a41f8671d7ad500；精确范围清单现为 82 文件。首轮 head 4d439b5756706b348677d0731259e79735d4fe5c 的 [主 CI](https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/43151665047) 成功；[Release Gate](https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/43151665078) 停在统一身份数据库测试。

本地复现：11 项身份业务断言全部通过，但收尾删除测试授权时被新增 WecomDataZoneRuntime_auth_fkey 阻止（P2003）。只修改统一身份与现有企业绑定测试的 Suite 限定清理顺序，先删本测试运行配置，再删本测试授权；未放宽外键、业务断言或运行代码。修复后统一身份完整退出 0，现有企业绑定 8 项在独立空合成库通过，范围检查 42 项通过。现有绑定测试首次在非空任务库触发总企业数断言，改用空库后保持原断言通过。最终头的 CI 结果以 PR 检查与唯一 Master 为准。

12:12 CST 新生产只读快照仍为 v1.4.33 / 54d0bf8c，healthy，运行镜像及 RepoDigest 不变；受保护文件和容器缺少 WECOM_DATAZONE_CORPS_JSON，原配精材通知与回复结果均 0。未重复权限 API、未消费真实聊天、未写生产。候选尚无正式发布镜像 Digest，不能把生产 Digest 充当候选制品。

## 最终接通续跑：Release Gate 第28步（2026-11-12 14:00 CST）

本轮不重新开发，应用及 DataZone 程序源码仍冻结于 fdcb2469f9217312756825b96a41f8671d7ad500。旧 HEAD 43c318bec30cc9fd77df8f71eb5d6256c64d4654 的主 CI 43154787287 已通过。Release Gate 43154787285 在第28步停滞：取消后取得的 GitHub job 130972079663 日志确认 04:29:14 UTC 的 automatic success remains automatic without manual action 断言失败；到 05:53:26 UTC 被取消前未退出。本地同 HEAD 的限定20秒复现得到相同断言失败与进程不退出。

根因限定在测试：成功样例未提供现有三档 customerReply 合同；测试未接管组件新增 setTimeout 轮询，且未执行 useEffect 清理。只修改 scripts/manual-wecom-reply.test.js：按现有三档合同修正成功样例；测试专用计时器注入、effect 清理和全局恢复；补验缺失/重复三档拒绝、隐藏页及编辑草稿不轮询和卸载清理。没有修改组件、API、权限、数据、配置、依赖、工作流或已发布专区程序。

定点验收：该文件15项通过且正常退出；原第28步9个文件共49项通过、退出0，耗时约6秒。未重跑已通过的全部本地测试。精确范围新增该测试路径，候选83文件；只有本测试、范围清单及这两份既有记录变化。最终提交的 GitHub 自动检查需以新 HEAD 为准，旧 HEAD 成功不冒充新 HEAD 成功。

PR108复核：HEAD 880f66d1a6e56ed2c54c2562a98b1d8e234968af；main基线717ca010aa02269d3c1d48fcc4e9c3d060800a22；18个文件，其中运行代码3处。签名/解密后才取企业接收方，并要求当前Suite有效企业授权；重复/歧义身份拒绝，通知去重/TTL沿用；检索修复只补完整2–8字焦点词的召回，未放宽企业范围。本次审查未发现新增代码阻塞。既有主CI43040997878和Release Gate43040997661均成功；PR仍Draft，mergeable=true，无远程review记录，未合并。复用原HTTP与隔离验收，不重新执行。PR109在PR108之上的增量为71文件，保留原ADD_ONLY表变更及应用/专区合同；本轮不改变这些成果。

13:53 CST生产只读仍为v1.4.33 / 54d0bf8cd7f065847394150aba3ab5ab0df16a4a，healthy，镜像ID及RepoDigest仍为sha256:703dee542d9b4b13a26b28115cb7df8c6ffb6a00992d23bd1addf0c84a5261cb。Agent1000014授权active；受保护env及容器缺WECOM_DATAZONE_CORPS_JSON；原配精材通知/回复结果均0。providerCalls=0，不重复已通过会话权限查询。当前阻塞仍是知识权限、成员范围0、正式程序模型和运行绑定、真实手机验收。服务商页面读取超时后停止该渠道，未猜测正式ID、付费权益或线上三档合同。PRODUCTION_CHANGED=NO；PRODUCTION_DEPLOY_PERMISSION=NONE。


## V3 候选制品收尾（2026-11-12）

用户明确授权候选构建与 GitHub 更新，不授权本轮直接生产部署。PR108 → PR109 为依赖顺序；基线318df6b的主CI43166098252及Release Gate43166098327通过，业务/专区源码仍冻结fdcb2469。PR108原18路径及PR109增量71路径已核对；正式版本、知识权限和真实手机证据仍缺，不能判为发布就绪。

实际缺项：既有Gate测试镜像没有保存成可下载制品。Windows Docker两次有界启动失败，日志报WSL前置检测失败；只读WSL版本正常，未升级、重装或重置。采用现有Release Gate的仅手动候选打包分支：只允许codex/enterprise-self-service-v1，权限仍contents:read，无生产凭据、无Registry推送、不创建正式tag。普通PR事件和完整Gate默认路径不变。新模式明确不代表Release Gate通过；复用既有业务源码验收，仅执行候选范围、原DataZone构建脚本中的全量Python/原生SDK测试、rootfs逐文件校验和应用候选归档。

CHANGE_SCOPE：仅.github/workflows/v1-release-gate.yml及本验收记录、对应原版本记录；无应用/协议/依赖/数据库/权限/用户数据/生产配置变化。已有83路径scope不扩大。DATABASE_CHANGE=NONE（本次增量）；PR109原新增表仍ADD_ONLY，生产未迁移。

18:24生产只读仍v1.4.33/54d0bf8，healthy。原配精材34份imported知识均非空、原文SHA256全部匹配。39份服务器历史env未发现DataZone绑定或私钥；37份本地历史配置记录和3个专属备份归档未找到该企业DataZone私钥。扫描不代表所有外部密钥库已查完，不能宣称私钥遗失。官方99845要求更换公钥版本严格递增，但未提供旧版本回滚保障；当前公钥版本未证实，不执行set_public_key。单人会话授权冻结，不再次改动。

实际tar、manifest、镜像与制品摘要由本次工作流产出后记录至唯一Master；未生成前不填占位摘要。准备对象均为审核候选，未上传腾讯、未发布模型、未购买接口、未部署。正式发布仍需真实手机验收、当前备份/恢复证据和准确目标批准。
