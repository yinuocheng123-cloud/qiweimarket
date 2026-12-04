# YUANPEI_RSA_REGISTRATION_GUARD_20261124

2026-11-24 北京时间。原配精材主站单人候选本机补丁。分支 codex/yuanpei-v4-on-v1438，基线 97a5f72f878c1adef649ff4f191bdb44f53bd8df。生产发布权限为 NONE。

修复会话准备结果的 RSA 版本配对。受保护的 WECOM_DATAZONE_CORPS_JSON 按 CorpID 保存 registeredPublicKeyFingerprints。其键为企微消息公钥版本，值为独立核实的登记公钥 SPKI DER SHA-256 小写十六进制。缺记录或错配时，当前会话服务在创建任务记录及调用模型之前结束。密钥保留在请求内存。企微的消息加密协议继续沿用。

隔离复验锁定原有 2f31b25 镜像摘要 sha256:8a7df87fcd8fe3906cef977a1495a7d0ea599da803cef42b73fc2d6115759fd2，读取挂载 97a5f72 原版模块或本轮补丁模块。原错配会向模型替身传入错误明文。补丁版正确配对启动一次，同版本错配、缺登记、跨企业或版本及混合批次均新增零模型任务和零分析记录。候选定向回归 39/39，TypeScript 通过。当前本机未出新的正式制品。

DATABASE_CHANGE=NONE。影响限当前会话服务及其运行配置。正式入场仍需核对目标企业接收程序登记、已生效公钥版本、登记公钥及原保管环境、正式模型回包和负责人的手机验收。若有异常，先关闭目标试点，再按既有发布机制恢复已验证版本与配置。无数据库迁移恢复步骤。不要通过回退让未核实密钥的试点继续运行。

## Related Versions

- [YUANPEI_V4_ON_V1438_20261123](2026-11-23-yuanpei-v4-on-v1438.md)。已读最近候选原文，继续使用原单人绑定、v4 协议和版本范围。
- [PR115_CUSTOMER_LOOP_PRE_RELEASE_20261123](2026-11-23-pr115-pre-release.md)。已读既有精确制品和隔离模式，本轮用原有固定摘要验证运行时。
- [FOLLOWUP_CONFIRMATION_CORRECTIONS_20261123](2026-11-23-followup-confirmation-corrections.md)。已读原有确认及重试行为，补丁范围限会话 RSA 校验。
- [WECOM_CURRENT_CONVERSATION_P0](2026-10-05-wecom-current-conversation-p0.md)。消息密钥只在内存解密的前置边界保持，修复增加同一企业和版本的登记对照。
