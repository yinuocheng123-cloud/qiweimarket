# 当前本地候选：企业自助开通与三档有依据回复

本轮按2026-11-12专项扩展：四项能力（增加逐文档知识增量同步）；客户档案使用官方var_args；输出三项reply_options及逐档source_refs。普通服务器校验当前企业文档Hash与引用原文；无依据明确待核实。程序、模型、应用版本均须核对现网差异并单独批准后更新。当前仅本地候选，未上传、未发布、未生产部署。现行合同以config/program-config.json和config/model-prompt.md为准；历史上传包不能作为本候选已上线的证据。

# MarketClaw 企业微信数据与智能专区程序

## 单一目标

该程序只完成：收到企业微信专区的会话新消息事件后，在销售显式查看当前单聊时，限定到当前员工与当前外部联系人，取得最多 30 条可分析消息的消息 ID/密钥材料，并调用企业微信专区通用模型生成结构化智能回复结果。

它不是聊天归档平台，不导出会话明文，不做质检、批量扫描、后台定时任务或自动发送。MarketClaw 普通服务器只处理消息 ID、加密密钥材料、任务 ID 和最终允许的结构化分析结果；原始聊天正文只在企业微信专区模型内使用。

## 官方约束

- 第三方应用接入时专区程序必须上传；模型可使用企业微信提供的通用模型。
- 专区程序必须监听 `0.0.0.0:8080`，使用官方 SDK 验签、解密和构造回包。
- 上传物是 `docker export` 生成的 Linux 根文件系统 tar，不能使用 `docker save`。
- 专区中的 `PATH`/`ENV` 可能丢失，所以启动命令固定为绝对路径 `/usr/local/marketclaw-datazone/start.sh`。
- 当前制品使用官方 Python 3.12 SDK 1.2.3；官方 SDK 来源与摘要见 `vendor/README.md`。

## 最小数据流

1. 专区收到 `conversation_new_message`，只临时保存 10 分钟有效 token，并通过 `spec_notify_app` 通知应用；不拉取正文。
2. 销售显式打开当前客户后，应用以通知 `notify_id`、服务端已验证的员工 userid 和当前 external_userid 调用 `prepare_current_conversation`。
3. 程序按官方 `next_cursor` 有界分页，每次调用最多处理 5 页/8 秒，进度仅保存在专区挂载目录；中断或重启后续拉，未完成时只返回 `SYNCING`，不冒充没有消息。完整批次精确筛选当前外部联系人入站、唯一接收员工的单聊，去重并保留最新30条；身份枚举遵循官方1=员工、2=外部联系人、3=机器人。
4. 应用使用按 CorpID 隔离配置的专区公钥私钥解开消息密钥，再调用 `start_analysis`。程序验证消息属于同一专区企业/应用/员工/客户作用域，并以 `operation_id` 阻止重复模型任务；未知超时不会盲目重试。应用随后用相同作用域查询 `get_analysis`。
5. 分析阶段只允许返回 `intent_label`、`judgment`、三项`reply_options`、`next_action`、`risk`，每档回复20–300个Unicode字符且具有内容差异；每档`source_refs`只含当前已审核知识的来源ID、Hash与原文摘录；不返回原文、转录、人员标识、消息 ID、密钥和思考过程。prepare阶段的消息标识/加密密钥元数据需在程序审核输出范围内明确登记，不能视为已获准。
6. 销售必须人工确认并复制回复；程序没有发送接口。

## 构建与上传制品

历史已上传制品：`marketclaw-datazone-program-v1.tar`，一致性未证明。新本地审核候选：`marketclaw-datazone-program-enterprise-self-service-v1-review.tar`，不得自动覆盖旧包或上传。

`build-artifact.ps1` 构建 Linux 镜像、运行纯逻辑测试，再用 `docker export` 生成上传 tar。它不会使用 MarketClaw 应用数据库或生产配置。若使用其他 Linux 构建机，也必须遵守相同的 `docker export` 规则。

构建同时生成 `.manifest.json`，记录源码提交、逐文件SHA256、锁定依赖、源集合摘要、镜像ID及tar摘要；所有制品源文件必须与该提交完全一致，否则构建拒绝。基础镜像固定摘要，审核包内写入版本与源码提交。旧程序ID继续复用；本候选不会自动上传或送审，真实专区、知识集和企业授权仍列为外部待验。

通知按官方SDK企业/应用身份隔离，原始事件到期即失效，不能因一个客户命中或模型失败提前消耗全企业事件。应用接收器仅在原有验签通过后识别 `event/program_notify/sys/ToUserName/NotifyId/CreateTime`，拒绝重复字段、冲突企业与过期通知；通过suite+corp有效授权映射tenant，不修改OAuth。

候选通过知识增量能力同步当前企业已审核资料，使用官方 type=6/file_media_id/docx 合同。逐文档记录版本和Hash，只移除本程序拥有且已失效的副本；成功导入后才能使用该企业 kb_id 和 {knowledge}。不使用 oper_userid/user_doc_ticket，不扩大在线文档权限。没有真实知识命中、引用验证和模型结果时，不宣称真实知识依据验收通过。

服务商后台配置：

1. 复用 `MarketClaw DataZone` 现有程序。仅在另行批准替换时使用新的可追溯审核包，不点击添加自有程序。
2. 启动命令填 `/usr/local/marketclaw-datazone/start.sh`，不传调试 token、access token 或其他 secret。
3. 按 `config/program-config.json` 登记四项能力与输入/输出协议，仅使用 `sync_msg`、`create_ww_model_task`、`get_ww_model_result`、`spec_notify_app` 及合同列明的五个 knowledge_base 管理方法。
4. 配置 `conversation_new_message` 回调到该程序。
5. 在企业微信通用模型中核对已有模型能力与 `config/model-prompt.md` 的差异，必要更新按正常审核流程处理，避免重复创建，记录其 `ability_id`；不上传自有模型。
6. 在 MarketClaw 第三方应用权限详情中开启“数据与智能专区权限”，选择会话内容、上述程序和通用模型；不启用会话展示组件，因为 MarketClaw 不显示原始聊天。

服务商正式版本、原程序和模型合同一致后，仍须核验企业应用数据权限、有效会话成员范围、每企业独立运行配置及真实手机端到端结果。企业专区已启用时不重复申请，已安装企业不重复安装，公钥不盲目轮换。详见 docs/operations/DATAZONE_SELF_SERVICE_CONFIGURATION.md 与本轮验收报告。

## 应用侧契约

本候选使用服务端授权企业 access token 调用官方 `sync_call_program`，接收专区通知，按 CorpID 隔离程序、模型、知识集、知识版本和RSA私钥配置，并按企业、员工、客户作用域保存结果。普通服务器不接收会话明文；未收到有效通知、未授权、处理中、失败和已生成必须分别展示。企微端只提供安全复制，不注册或调用 `sendChatMessage`。

## 官方文档

- 接入指引：https://developer.work.weixin.qq.com/document/path/99866
- 专区程序开发指引：https://developer.work.weixin.qq.com/document/path/99948
- 专区程序 SDK 与示例：https://developer.work.weixin.qq.com/document/path/100247
- 镜像文件配置：https://developer.work.weixin.qq.com/document/path/99955
- 获取会话记录：https://developer.work.weixin.qq.com/document/path/101365
- 产生会话回调：https://developer.work.weixin.qq.com/document/path/99853
- 通用模型：https://developer.work.weixin.qq.com/document/path/100289
