# 2026-11-12 企业自助开通与三档知识回复候选

基线为 PR108 的 880f66d1a6e56ed2c54c2562a98b1d8e234968af；当前开发分支 codex/enterprise-self-service-v1。生产保持 v1.4.33 / 54d0bf8cd7f065847394150aba3ab5ab0df16a4a。本轮没有正式发布、部署、授权扩展或程序上传。

新增企业管理员扫码入口和服务端目标绑定、企业隔离加密运行配置、单次自动配置保护、增量知识与逐档真实引用。统一工具栏和既有客户经营继续复用。原配精材应用会话数据权限官方查询成功；会话授权员工为0、知识权限及生产绑定仍缺，准确 ProgramID / 模型 / 正式应用版本仍未知。

本地真实管理员登录、HTTP权限拒绝、390px页面和独立PostgreSQL事务验证已完成；腾讯响应模拟与真实官方只读证据严格区分。完整结果与 CHANGE_SCOPE 见 [本轮验收](../acceptance/2026-11-12-enterprise-self-service/README.md)。配置映射见 [运行说明](../operations/DATAZONE_SELF_SERVICE_CONFIGURATION.md)。只有新增 WecomDataZoneRuntime 表，ADD ONLY；生产迁移未执行。缺少真实手机端到端与业务方验收，BLOCKED_OWNER_ACCEPTANCE_MISSING。

## Related Versions

- [回调与知识审计](2026-11-11-callback-datazone-audit.md)：复用 PR108 的接收方解析和检索修复，不重复开发。
- [手机消息闭环](2026-11-11-datazone-mobile-reply-loop.md)：沿用只读证据与真实数据验收边界，更新48002已解除后的真实缺项。
- [原配客户基础](2026-11-11-yuanpei-customer-foundation-v1.md)、[客户批量交接](2026-11-11-customer-batch-handover-v1.md)：保持原入口、当前客户识别及客户经营功能。
- [现有企业绑定](2026-10-09-wecom-existing-tenant-binding-v1.md)：企业目标仅来自服务端，冲突不覆盖，不新增影子企业来绕过旧绑定。
- [已安装授权交接](2026-11-07-installed-authorization-handoff.md)：现有企业不重装，管理员身份不得猜测。
- [专区闭环](2026-10-11-wecom-datazone-v1410-closure.md)、[运行版本](2026-10-14-datazone-runtime-v1417.md)：保留租户/员工/客户精确范围、事件TTL、任务去重及无自动发送。
- [三档手机回复](2026-10-11-mobile-reply-levels-restored.md)、[知识召回](2026-10-16-knowledge-relevance-ranking.md)、[事实忠实性](2026-10-16-reply-fact-fidelity.md)：三档具有内容差异，每档依据独立校验，不夸大无依据输出。

UNIQUE_GOAL=企业自助开通和真实消息智能回复；DEVIATION_VALUE=0；DEVIATION_STATUS=范围内；GOAL_PROGRESS=本地候选完成，外部真实链路待授权和精确绑定；PROGRESS_DELTA=自动配置与增量知识候选已验证；已完成=本地和只读证据；BLOCKER=成员范围0/知识权限/正式程序绑定/真实手机验收；NEXT_SINGLE_ACTION=候选GitHub CI。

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
