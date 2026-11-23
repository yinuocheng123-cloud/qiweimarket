# PR115_V1438_FORMAL_RELEASE

2026-11-23（北京时间） · Codex · 正式制品已验证，现网切换待完成。

## 目标与基线

发布已验收的 #115 客户经营闭环。业务基线 e1687f4214718fd3a186f1e8772676ac1cd8c11d，预发布 b049e47f53f8991b04a88bba2d9d20f6c918e814。PR 由 717ca010aa02269d3c1d48fcc4e9c3d060800a22 合并至 35c7697944395ad94fd582f8273906c07109ea3c。合并树 07cf22bb188be82ba578027ed01d79cdf04c0e6b 等于预发布树。未并入 #113，本次不修改企微后台。

正式版本 v1.4.38，GHCR 摘要 sha256:e24d409218d0f89fb58bcc9408ecaa00fddc49e193aadfe94f16067480bf18d5。原 Release Image 工作流 45182779996 构建、独立按摘要拉取、OCI 标签、BUILD_ID、模型合同、隔离迁移与启动检查通过。Actions 存储配额使离线附件不可下载。单独的发布工具分支验证同一正式镜像的合成人员登录和客户流程，并仅在重新导出的离线包与构建原始 SHA-256 完全一致时恢复私有草稿制品。

## CHANGE_SCOPE 与 DATABASE_CHANGE

生产至候选的 84 条审核路径继承预发布确认单。生产有 31 项已完成迁移，0 项未完成。候选无新增迁移。发布工程分支仅增加精确范围、正式镜像合成验收和本次一次性资源凭证。凭证校验正式版本、提交、镜像摘要、实例和原部署配置，测磁盘、内存和回退余量；既有版本规则及其凭证独立保留。正式应用从合并树构建一次。

## 结果与回滚

只读现网 v1.4.33 / 54d0bf8cd7f065847394150aba3ab5ab0df16a4a，公网 HTTP 200，现役回退镜像在位，保留 v1.4.31 旧正式冷备。切流前必须有本次备份、隔离恢复、当前资源余量、真实候选运行证据。切流后关键检查失败即用本次回滚环境和原镜像恢复现役版本。切换时间、现场资源、备份和生产验收另记退出报告。

两次发布入口在消费容量凭证前关闭。原因是本次容量工具对 Linux /proc/meminfo 的正则重复转义。仅修正解析并增加真实内核格式回归。已校验离线资产在重复验收时按原摘要和字节数复用。

## Related Versions

- PR115_PRE_RELEASE（2026-11-23-pr115-pre-release.md）。最近原始记录，提供预发布镜像、84 路径与隔离浏览器结果，使正式合并树与其交叉验证。
- FOLLOWUP_CONFIRMATION_CORRECTIONS（2026-11-23-followup-confirmation-corrections.md）。最近原始记录，锁定原计划、已确认事实和幂等保存的验收业务基线。
- CUSTOMER_OPERATIONS_LOOP（2026-11-22-customer-operations-loop.md）。最近原始记录，提供管理员分配、销售待办和跟进回查边界；正式镜像复用原浏览器验收。
- UNIFIED_CUSTOMER_RELEASE_V1432（2026-11-09-unified-customer-release.md）。合并树身份和旧容量票据互斥沿用该发布原则。
- WECOM_ADMIN_PHONE_HANDOFF（2026-11-07-admin-phone-handoff.md）。原正式回滚身份及一次性容量工具记录，要求继续保护历史规则和备份。
- YUANPEI_DATAZONE_MEASURED_PILOT_CAPACITY（2026-11-19 验收原始记录）。提供同主机采样方法。其应用不同，容量结论只用于预估和设计采样，本次需要正式镜像实测。

DEVIATION_VALUE=0
DEVIATION_STATUS=未偏离
