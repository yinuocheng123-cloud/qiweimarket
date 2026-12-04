# MarketClaw 1.5 发布候选登记

**版本** `MARKETCLAW_15_RELEASE_GATE_20261204`，2026-12-04，北京时间。应用修复 `7d4133c04b140b04d304146bbead5befd90f896c`，镜像构建源 `c82003a79d247e2bdf5bdafa3591206ed958cca1`，生产回退锚点 `v1.4.40 / 5e21061809d6fa3991da13aae4f3cab24c148a9f`。Claude Opus 5.5 编写发布登记与打包修正，Codex 复审和复测。[主仓库 PR #124](https://github.com/yinuocheng123-cloud/qiweimarket/pull/124)

## 当前范围

`7d4133c` 相对生产包含六个提交和 46 个文件，覆盖企微侧栏按需会话、沙盘的固定 OAuth 返回和人工重选、知识证据及三档答复。Prisma、依赖锁和部署脚本保持生产基线。当前生产健康接口返回 HTTP 200 和版本 `v1.4.40`。真实企微验收和 SuiteSecret 恢复属于各自的验证事项。

原有工作流对这个 PR 的默认分支使用历史测试版本 `v1.4.32-unified-entry-test`。对原样候选实际运行范围校验，返回 `candidate requires the exact reviewed P0 file set`。此次只为官方仓库 PR #124、固定 main、源 fork 和分支登记专用 CI 测试标识 `v1.4.41-marketclaw-lifecycle-test`。CI 构建、CI 范围检查和 Release Gate 复用已有检查。范围固定为生产锚点到本候选的逐文件清单，构建输入固定在 `c82003a`。与生产的 `package.json` 差异为两处既有测试命令，锁文件字节一致。

Alpine v3.23 正式 amd64 索引中的 `libcrypto3` 和 `libssl3` 均为 `3.5.10-r0`。修订后的 Dockerfile 与历史诊断提交 `d0b58ec` 的 Dockerfile 字节一致，只变更四阶段的这两个固定包版本。历史诊断制品构建及独立启动通过，本次 SHA 的镜像仍需从官方工作流生成并独立核验。[历史官方构建和独立启动](https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/46793628726)

## 本地验证

- 已复现旧范围登记拒绝。新增登记使用 54 个固定路径，正向与拒绝新增迁移、拒绝缺少 Dockerfile、拒绝错误基线的回归通过。两个工作流去掉三处新选择分支后与原版字节一致。两组范围测试 54/54 通过，两个工作流 YAML 解析通过。
- 依赖契约通过，含 25 个负向样例与 Sharp PNG/AVIF 来回转换。原应用默认套件 109/109、DataZone 回调及 RSA 定向 6/6 通过。
- 共享主机 Compose 配置解析及凭证残留扫描通过。镜像制品、GitHub Actions、生产容量、实际配置与真实企微接受状态以正式程序结果为准。

## 发布状态

主仓库 CI 和 Release Gate 等待管理员批准外部分支运行。当前登录账号尝试批准返回 HTTP 403。已有 SSH 主机指纹校验成功，当前会话的公钥登录被拒。生产运行实例、配置和数据均未执行变更。取得正式门禁结果、镜像 digest、可用的发布 SSH 身份后，依正式流程检查容量、备份可恢复性与同镜像候选，再执行切换。若上线后触发回退条件，优先恢复已保留的 v1.4.40 应用，数据库恢复仍需按正式流程单独判断。

## Related Versions

- [三档回复采用有依据的工艺说明](2026-12-04-marketclaw-15-grounded-reply.md)给出冻结业务代码及本地验证。
- [知识引用与证据不足标记](2026-12-03-marketclaw-15-knowledge-grounding.md)说明同一草稿选择的引用归属和真实企微验收的范围。
- [客户沙盘的企微登录与手动选客](2026-12-03-marketclaw-15-sandbox-oauth.md)保留对固定 OAuth 目标、已撤销会话和租户授权的验证要求。
- [原配当前会话发布门禁](2026-11-24-yuanpei-current-reply-gate.md)提供在既有工作流里登记准确基线、应用源和逐文件范围的先例。
- [正式发布标准](../operations/MARKETCLAW_V1_RELEASE_STANDARD.md)要求用同一已核验 digest 做预发布和投产，受备份、容量、业务验收及应用回退条件约束。
