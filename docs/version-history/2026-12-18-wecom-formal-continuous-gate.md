# WECOM_FORMAL_CONTINUOUS_GATE_20261218

2026-12-18（北京时间） · Codex · 仅本地发布范围登记

生产基线 `c82003a79d247e2bdf5bdafa3591206ed958cca1`。统一应用固定在 `8d6f158b15bcc156d768c8b4b1d27ead1bb75c8f`，应用分支与门禁登记分开。正式版本、制品摘要和上线批准均未生成。

默认范围登记指向旧版 42 个文件，无法匹配本次增量。沿用现有 V1 CI、Release Gate、逐文件范围和依赖合同，仅在本仓库手动触发 `codex/wecom-formal-continuous-gate` 时选择 `v1.4.41-wecom-formal-continuous-test`。此为测试标识。原有运行器、其他分支、拉取请求触发条件和正式制品工作流不变。应用和门禁的合并范围为 23 个路径，两个提交之间仅 8 个登记路径，版本索引有重叠。登记本身不进入正式应用镜像。

验收覆盖基线、冻结应用、增删文件拒绝、工作流精确差异和依赖不变。正式验证仍需审核两个提交、运行既有托管门禁，使用固定应用构建一次并独立校验同一不可变制品。发布前核实备份、配置快照、回滚和数据库迁移计划。门禁未通过时保留原线上版本，撤回登记不需要生产操作。

## Related Versions

- [本地统一修复](2026-12-18-wecom-formal-continuous.md) 给出本次应用冻结范围、定向验收与回退条件。
- [授权兼容修复](2026-12-18-wecom-formal-state.md) 固定复用已认可的验证。
- 已读 `10ffc58` 的 `2026-12-04-marketclaw-15-release-gate.md` 及[统一发布标准](../operations/MARKETCLAW_V1_RELEASE_STANDARD.md)，沿用独立登记和不可变制品要求，不复用旧版本放行资格。
