# MarketClaw v1.4.0 候选快照冻结批次 1

## Status

`BLOCKED_TRUSTED_PRODUCTION_BACKUP_MISSING`

## Objective and boundary

本批次以 `b39e1a0157b6938d62d0bfa95abcdec4d1c370a2` 为 HEAD 基线，在独立 detached worktree 中精确组合负责人已验收的 Ark 真实调用、三级回复、阶段上下文、知识引用、会话一致性、权限与必要依赖。原 108 个脏路径所在工作区、127.0.0.1:3224、生产、企微正式配置及其他租户均未修改；未执行 commit、push 或 deploy。

## Candidate scope

- 从原工作区精确纳入 97 个已验收路径：2026-10-06 原配精材知识与销售信息架构 47 个、2026-10-07 Ark/销售闭环 46 个、2026-10-08 阶段上下文 4 个。
- 排除 11 个无关路径：企微 DataZone debug 构建/配置 7 个、对应 README 与两份历史记录/截图准备文档 3 个、旧 v126 临时验收脚本 1 个。
- 四项测试漂移仅调整测试：Schema 空白兼容、统一身份测试桩、确认发送断言、企微事件 DataZone 隔离桩。新增一个无数据库的候选 Q1–Q8 Ark 验收运行器。
- 依赖闭包包括销售分析 API、三级回复运行时、知识引用路由、跟进草稿、成员/AI 用量、管理员与销售 UI、原配精材知识包、验收脚本和原始证据。共享依赖通过既有 node_modules junction 复用，没有安装或升级依赖。

精确候选变更清单由最终 alternate-index tree 相对本 HEAD 的 `git diff-tree --name-status` 生成；tree hash 不嵌入本记录，以避免记录内容与其自身 tree hash 构成循环依赖。

## Owner acceptance supplement

- `OWNER_ACCEPTANCE=PASS`
- `ARK_REAL_TEST=PASS_8_OF_8`
- `THREE_LEVEL_REPLY=PASS`
- `STAGE_CONTEXT=PASS`

补充记录新增于 `docs/acceptance/20261008-marketclaw-v140-owner-acceptance-supplement.json`。此前原始验收与版本记录未修改或覆盖。

## Current candidate verification

- TypeScript `--noEmit`: PASS。
- Next.js Webpack build: PASS，33 个静态页面生成。
- 本轮真实 Ark Q1–Q8: 8/8 PASS；每题一次调用、无 fallback，默认标准档正确，简短/标准/详细三档均存在且密度不同，泄漏计数 0。
- “我有个急单，客户要求比较高，能处理吗？”：PASS，未进入价格异议，回复围绕急单可行性、交期和具体要求。
- smart-reply-v131、今日作战、客户经营、知识资料、武器推荐、销售端信息架构、会话一致性、跟进保存边界、引用权限、管理员权限、统一账号、AI 用量、企微入口与回调契约：PASS。
- 四项漂移测试：4/4 PASS。企微数据库子项明确为 `NOT_RUN_NO_DATABASE_URL`，没有用空数据库冒充结果。
- Secret 扫描：Git、worktree、日志、fixtures、acceptance artifacts 均为 0。

## Blocking gate

仓库共有 26 条 migration，v1.3.2 生产基线为 24/24。本地只找到 2026-09-21 及更早的生产恢复点和两个 2026-09-05 本地 dump；没有来源、时间和校验链能证明它们是 migration 24 后的可信生产副本。因此 24→26 升级、重复执行幂等、数据完整性、应用回滚和数据库恢复演练均未执行，状态为 `BLOCKED_TRUSTED_PRODUCTION_BACKUP_MISSING`。未使用空数据库、3224 隔离库或旧备份替代。

数据库多租户攻击测试与企业管理员/销售完整浏览器闭环同样未在候选上执行，因为本候选没有可用的独立数据库与登录环境；这些不是当前静态断言失败，但仍是冻结门禁未完成项。

## Release conclusion

候选代码组合、依赖闭包、真实 Ark、三级回复、核心契约与 Secret 扫描通过；负责人验收补充记录完整。由于 Migration 演练和依赖独立数据库的最终回归未完成，`CANDIDATE_FREEZE_STATUS=BLOCKED`、`COMMIT_READY=NO`。获得可信 v1.3.2 生产备份副本后，应只在独立数据库执行 24→26 及恢复演练，再运行数据库/浏览器回归；通过前不得 commit、push、deploy。

## Related Versions

- `UNIFIED_ACCOUNT_V132`：定义当前生产基线为 migration 24/24，并要求后续版本保留 v1.3.2 回滚能力。
- `SMART_REPLY_V131`：提供当前智能回复与人工确认发送的生产行为基线；本批次只校准已过时测试断言，不恢复旧能力。
- `YUANPEI_ARK_RUNTIME_THREE_LEVEL_DENSITY_V1`：提供 Ark 与三级回复验收基线，本批次从候选快照重新执行真实 Q1–Q8。
- `YUANPEI_FINAL_INTERNAL_CLOSURE_V1`：提供会话一致性、跟进草稿和保存边界依赖。
- `YUANPEI_ARK_SECURITY_RECOVERY_V1`：提供 Ark 凭证轮换后的安全边界和零残留要求。
- `YUANPEI_SALES_INFORMATION_ARCHITECTURE_V1`：提供销售端六层顺序、参谋部、武器库和知识阅读布局范围。
- `YUANPEI_OWNER_CONFIRMED_KNOWLEDGE_CLOSEOUT_V1` 与 `YUANPEI_YF01_YF11_BUSINESS_KNOWLEDGE_V1`：提供原配精材正式知识事实边界。

## Production and external systems

`PRODUCTION_CHANGED=NO`  
`PRODUCTION_WRITE_CONNECTION=NO`  
`WECOM_REAL_CONFIGURATION_CHANGED=NO`  
`OTHER_TENANT_CHANGED=NO`
