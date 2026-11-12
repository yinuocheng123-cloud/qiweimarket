# CALLBACK_DATAZONE_AUDIT_20261111

2026-11-11 / Codex / LOCAL_VALIDATED_DRAFT_CANDIDATE。涉及回调、知识检索及对应CI；唯一目标、真实/合成验收边界、修复记录、已知风险、18文件范围、回滚和继续入口见 [审计报告](../acceptance/2026-11-11-callback-datazone-audit/README.md)。main基线717ca010aa02269d3c1d48fcc4e9c3d060800a22；应用冻结7f711c8435756127d6fa16a130639c98ec9c8640；候选v1.4.35-callback-audit-test，非正式发布。

已证实数据GET用错接收方、program_notify POST被SuiteID校验拒绝、知识完整主题漏召回。本地19项真实HTTP/DB、58项相关回归、41项范围、21项依赖负例、协议及构建通过；官方两回调、DataZone真实读取和手机闭环仍未通过。旧PR97未合并且基线过时，提取已验证部分到当前main新分支。生产v1.4.33保持只读，缺配置和正式绑定证据，未重复48002请求。新的未知/失败不得覆写成成功。

## Related Versions / 实际检索与决策影响

- 2026-11-11-callback-binding-verification（原工作树stash）：已有生产GET和配置审计，保留未知状态，恢复PR97修复。
- 2026-11-11-datazone-ordered-resume（原工作树stash）：优先官方回调，不重复专区启用/安装/程序发布。
- 2026-11-11-datazone-mobile-reply-loop：原知识检索修复bb07e3b，只重放已测试的最小主题匹配修正。
- 2026-11-11-yuanpei-customer-foundation-v1及customer-batch-handover-v1：当前main可信客户识别不回退，明确main与生产差异，不部署未批准版本。
- 2026-11-07-data-callback-receiver（PR97原始记录）：官方GET服务商CorpID事实和旧CI证据可复用；不误认为POST已覆盖。
- 2026-11-05回调可观测性及2026-11-07身份恢复记录：沿用脱敏错误日志与既有企业授权，不重装或扩大权限。
- 2026-10-11-wecom-datazone-v1410-closure、2026-10-12-datazone-single-knowledge-entry（候选原始记录）和2026-10-16-knowledge-relevance-ranking/reply-fact-fidelity：保存五字段受审契约及安全复制，未发布知识同步不能当正式生效，主题修复不放宽无证据生成。

唯一项目当前状态仍位于指定维护工作树 marketclaw_master.md；本文件是版本证据而非第二Master。真实负责人验收缺失，正式合并/发布资格为否。运行代码不再变更则无需重复本地构建；CI必须验证最终PR头。
