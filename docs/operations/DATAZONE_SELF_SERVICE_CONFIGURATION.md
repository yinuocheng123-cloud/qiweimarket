# DataZone 配置映射与安全运行

适用于企业自助开通候选；不是已生效生产配置。不得将下列示例标识当成腾讯真实 ID。

| 参数／来源 | 精确名称 | 使用位置 |
| --- | --- | --- |
| 服务商 Suite | WECOM_SUITE_ID / WECOM_SUITE_SECRET | 现有服务商 Token 获取链 |
| 回调及接收方 | WECOM_CORP_ID / WECOM_CALLBACK_TOKEN / WECOM_ENCODING_AES_KEY | 现有 command / events 回调验证 |
| 应用原点 | WECOM_APP_ORIGIN | 官方授权返回及 OAuth |
| 密文根密钥 | WECOM_CREDENTIAL_ENCRYPTION_KEY | 现有 AES-256-GCM 存储，32 字节 Base64 |
| 会话状态签名 | MARKETCLAW_SESSION_SECRET | 现有身份与新增限时授权状态 |
| 服务商统一程序元数据（新增） | WECOM_DATAZONE_PROVIDER_JSON | lib/wecom/datazone-runtime.ts |
| 既有按企业配置 | WECOM_DATAZONE_CORPS_JSON | lib/wecom/datazone-client.ts，继续优先读取当前 Corp 对应项 |
| 企业 CorpID / AgentID | 官方授权返回，WecomAuthorization | 不接受浏览器提供的企业身份 |

新参数 `WECOM_DATAZONE_PROVIDER_JSON` 精确字段为 `programId`、`modelAbilityId`、`modelId`、`programVersion`、`applicationVersion`、`contractVersion`。最后一项固定为 `three-strategy-v1`；其余值均从已核实的服务商正式配置取得，缺失或格式不符拒绝自动配置。该参数只保存程序与模型元信息，不保存企业私钥。

新安装企业：授权提交事务建立 `WecomDataZoneRuntime` 首次安装凭据；管理员进入开通检查后自动检查权限和成员范围。前置条件满足才生成 RSA2048 密钥，私钥与企业／应用身份一起加密。公钥通过 `chatdata/set_public_key` 注册 version 1，`chatdata/set_receive_callback` 只绑定已配置的原程序。状态通过数据库条件更新防并发；超时结果不明进入 unknown 状态，由平台核查，不重新生成密钥或自动重试不确定写入。

既有企业：不存在首次安装凭据时不会修改腾讯公钥或事件配置。沿用已有安全配置渠道管理 `WECOM_DATAZONE_CORPS_JSON`：以精确 CorpID 为键，每企业项含 `programId`、`modelAbilityId`、可选 `modelId`、`privateKeys`（公钥版本到 PEM 私钥的映射）。本候选三档模型需要核实 modelId；任何企业均不回退到其他企业的键。无密钥则留待安全补齐，不把值写进 Git、Master、普通日志或报告。

应用 Access Token 链：加密 SuiteTicket → SuiteToken → 当前授权企业 PermanentCode → 企业 AccessToken；撤销授权后必须拒绝继续使用。官方二次授权权限检查到期时间，应用可见范围不等于会话成员授权范围。

程序运行：监听 `0.0.0.0:8080`，启动 `/usr/local/marketclaw-datazone/start.sh`，沿用官方 SDK 验签与解密。四项能力见 `integrations/wecom-datazone/config/program-config.json`。知识来源仅为当前企业已审核导入资料，使用官方 docx/type=6 协议和逐文档 Hash；不申请个人文档票据权限。

应用、程序、模型合同需一致后才可进行真实验收。当前准确 ProgramID、AbilityID、modelId、正式应用及程序版本尚未完成现场核验，禁止用示例补成“已配置”。生产只读核验发现原配精材配置为空；本轮没有写入生产。
