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
5. 分析阶段只允许返回 `intent_label`、`judgment`、`recommended_reply`、`next_action`、`risk`，回复30–150个Unicode字符；不返回原文、转录、人员标识、消息 ID、密钥和思考过程。prepare阶段的消息标识/加密密钥元数据需在程序审核输出范围内明确登记，不能视为已获准。
6. 销售必须人工确认并复制回复；程序没有发送接口。

## 构建与上传制品

历史已上传制品：`marketclaw-datazone-program-v1.tar`，一致性未证明。新本地审核候选：`marketclaw-datazone-program-v1.4.10-review.tar`，不得自动覆盖旧包或上传。

`build-artifact.ps1` 构建 Linux 镜像、运行纯逻辑测试，再用 `docker export` 生成上传 tar。它不会使用 MarketClaw 应用数据库或生产配置。若使用其他 Linux 构建机，也必须遵守相同的 `docker export` 规则。

构建同时生成 `.manifest.json`，记录源码提交、逐文件SHA256、锁定依赖、源集合摘要、镜像ID及tar摘要；所有制品源文件必须与该提交完全一致，否则构建拒绝。基础镜像固定摘要，审核包内写入版本与源码提交。旧程序ID继续复用；本候选不会自动上传或送审，真实专区、知识集和企业授权仍列为外部待验。

通知按官方SDK企业/应用身份隔离，原始事件到期即失效，不能因一个客户命中或模型失败提前消耗全企业事件。应用接收器仅在原有验签通过后识别 `event/program_notify/sys/ToUserName/NotifyId/CreateTime`，拒绝重复字段、冲突企业与过期通知；通过suite+corp有效授权映射tenant，不修改OAuth。

审核版本固定使用按 CorpID 配置且已审核绑定的 `knowledge_base_id → kb_id` 与 `{knowledge}`；普通应用不上传企业知识片段。文档片段转换代码保留协议校验但本版本不启用，避免伪造 `oper_userid/user_doc_ticket` 或扩大文档权限。配置必须同时登记知识源版本；没有真实知识命中、引用验证和模型结果时，不宣称知识依据验收通过。

服务商后台配置：

1. 复用 `MarketClaw DataZone` 现有程序。仅在另行批准替换时使用新的可追溯审核包，不点击添加自有程序。
2. 启动命令填 `/usr/local/marketclaw-datazone/start.sh`，不传调试 token、access token 或其他 secret。
3. 按 `config/program-config.json` 登记三项能力与输入/输出协议，并只勾选 `sync_msg`、`create_ww_model_task`、`get_ww_model_result`、`spec_notify_app`。
4. 配置 `conversation_new_message` 回调到该程序。
5. 在企业微信通用模型中按 `config/model-prompt.md` 创建并审核发布模型能力，记录其 `ability_id`；不上传自有模型。
6. 在 MarketClaw 第三方应用权限详情中开启“数据与智能专区权限”，选择会话内容、上述程序和通用模型；不启用会话展示组件，因为 MarketClaw 不显示原始聊天。

完成以上步骤且专区程序审核/部署成功、应用权限显示已绑定后，即达到本轮停止点：可以进入下一步“获得企业授权”。本轮不操作企业授权、不购买接口、不设置企业会话范围或公钥、不读取真实会话。

## 应用侧契约

v1.4.10 候选使用服务端授权企业 access token 调用官方 `sync_call_program`，接收专区通知，按 CorpID 隔离程序、模型、知识集、知识版本和RSA私钥配置，并按企业、员工、客户作用域保存结果。普通服务器不接收会话明文；未收到有效通知、未授权、处理中、失败和已生成必须分别展示。企微端只提供安全复制，不注册或调用 `sendChatMessage`。

## 官方文档

- 接入指引：https://developer.work.weixin.qq.com/document/path/99866
- 专区程序开发指引：https://developer.work.weixin.qq.com/document/path/99948
- 专区程序 SDK 与示例：https://developer.work.weixin.qq.com/document/path/100247
- 镜像文件配置：https://developer.work.weixin.qq.com/document/path/99955
- 获取会话记录：https://developer.work.weixin.qq.com/document/path/101365
- 产生会话回调：https://developer.work.weixin.qq.com/document/path/99853
- 通用模型：https://developer.work.weixin.qq.com/document/path/100289
