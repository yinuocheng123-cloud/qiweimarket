# 企业微信当前客户智能回复 P0（本地工作树）

- 日期：2026-10-05
- 基线：v1.3.2；当前工作树 HEAD `03ad253`
- 状态：本地实现与契约验证完成；未提交、未推送、未发布、未部署
- 唯一目标：企业微信当前客户消息自动识别后生成智能回复，由销售人工确认并一键发送到当前会话
- 非目标：自动发送、群聊/客服会话、完整聊天归档、手动粘贴作为正式链路、生产部署

## CHANGE_SCOPE

- 企业微信应用身份注册 `getContext`、`getCurExternalContact`、`sendChatMessage`，发送前再次核对外部单聊入口与当前客户。
- DataZone 通知按企业密文暂存，适配器仅选择“当前员工 + 当前外部客户”的客户入站消息，解密密钥仅在进程内短时保留。
- MarketClaw 将当前客户档案、最近跟进、企业知识和可用武器以租户过滤后的片段传入专区模型。
- 智能回复面板移除手动粘贴入口，提供自动分析、编辑、重新生成、放弃和人工确认发送。
- 发送使用服务端回复哈希与唯一幂等键，成功、失败和重试只记录状态，不保存发送正文。
- 未改动生产配置、权限设置、域名、代理、镜像或部署流程；未包含无关重构。

## DATABASE_CHANGE

- ADD ONLY：新增 `WecomDataZoneNotification`、`WecomSmartReplyResult`、`WecomSmartReplySendAttempt` 三张表及其索引、唯一约束和外键。
- 无表删除、字段删除、数据删除或数据回填。
- 回滚路径：在未产生需保留的审计数据且经明确授权后，反向迁移删除本次新增外键、索引和三张表；生产执行前须单独审批并备份。

## 验证

- `npx tsc --noEmit`：PASS。
- `npm run test:current-conversation-p0`：15/15 PASS。
- 企业微信回调协议测试：PASS。
- Prisma schema validate：PASS（使用本地占位连接串，仅做结构校验）；Prisma Client 生成：PASS。
- DataZone Python 单元测试未执行：本机未安装 Python；核心等价契约已由 Node P0 测试覆盖，仍需在具备 Python 的 CI/专区构建环境执行。
- 范围检查器：被既有文件 `docs/version-history/2026-09-29-unified-account-v132.md` 中的 `nginx` 规则冲突阻塞；该文件不是本轮改动。

## 外部阻塞与验收

- `DATAZONE_EXTERNAL_BLOCKER=48002`：若企业未获 DataZone 权限，正式链路按设计失败关闭，不回退到手动粘贴。
- `ENTRY_EXTERNAL_BLOCKER`：`chat_attachment` 官方入口可发送但不能用 `getCurExternalContact` 证明当前客户身份；P0 仅在 `single_chat_tools` 精确识别后发送。
- 未做真实企业微信/DataZone 端到端验收，未获得 owner acceptance，状态为 `BLOCKED_OWNER_ACCEPTANCE_MISSING`。
- `PRODUCTION_DEPLOY_PERMISSION=NONE`；未对 v1.3.2 生产环境产生影响。
