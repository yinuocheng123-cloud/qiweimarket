# YUANPEI_ARK_SECURITY_RECOVERY_V1

- Date: 2026-10-07
- Status: `PASS_SECURITY_RECOVERY_AND_REAL_BROWSER_PENDING_OWNER_SIGNOFF`
- Enterprise: 原配精材
- Execution scope: `YUANPEI_TENANT_ONLY`
- Baseline commit: `b39e1a0157b6938d62d0bfa95abcdec4d1c370a2`
- Production deploy permission: `NONE`

## Objective and stopping condition

在旧 Ark 凭证由负责人撤销后，验证当前工作区与运行日志零凭证残留，使用本机安全运行环境中的新凭证恢复现有 `127.0.0.1:3224` 隔离实例，并从原专项未完成处继续完成真实 Ark、受控规则降级、成员用量和知识引用验收。通过后停止，等待负责人验收。

非目标：不重做已完成 UI，不扩大产品范围，不新建第二套环境，不修改生产、企微真实配置、其他企业、数据库结构、范围守卫或历史版本证据；不提交、不推送、不部署。

## Security recovery

- 新 Ark 凭证只以布尔存在性和真实鉴权结果验证，未读取、打印或写入任何凭证明文。
- Ark 鉴权、模型调用和结构化输出验证通过。
- Git 索引、工作区、项目/运行日志、测试夹具和验收产物严格格式扫描均为 0 命中。
- 旧凭证撤销状态来自负责人明确确认。
- `SECRET_EXPOSURE_STATUS=PASS_ZERO_CURRENT_REPOSITORY_AND_RUNTIME_OUTPUT`。

## Runtime and database

- 复用现有数据库 `127.0.0.1:55451/marketclaw_yuanpei_manual`；数据库范围为 `LOCAL_ONLY_ISOLATED`。
- 最终构建使用当前工作区运行代码，构建时间晚于全部运行代码修改时间，最终 3224 进程启动时间晚于构建时间。
- 最终运行代码指纹：`217af4343a10659a7cfc617562500d3fefb01de81636e83760d359c77b081216`。
- 最终运行配置为 `VOLCENGINE_ARK`，规则降级未激活；运行日志无错误行。
- 生产写连接、生产、企微真实配置和其他企业均未修改。

## Verification evidence

- 12 题真实 Ark 浏览器验收：`12/12 PASS`；客户内部信息泄露 0，越权承诺 0。
- 8 题同一 3224 实例受控规则降级浏览器验收：`8/8 PASS`；每题明确为 `RULE_FALLBACK / PROVIDER_NOT_CONFIGURED`。验收后已恢复 Ark 配置。
- 原始失败样例“我有个急单，客户要求比较高，能处理吗？”：Ark 与规则路径均围绕急单可行性、客户具体要求和交期，不进入价格异议。
- AI 用量：数据库与页面今日/7天/本月一致；总计 112 次，管理员 35 次，销售 77 次；成员与周期快速切换旧结果保护通过。
- 权限：不存在/越权成员筛选为 403；销售访问 AI 管理 API 为 403，真实浏览器显示管理员权限拒绝。
- 引用：真实浏览器打开正确资料、精确片段高亮、关闭后保留当前回复编辑内容；点击前后 AI 用量 `112 -> 112`、BattleRecord `3 -> 3`。
- 引用契约：同租户销售可读、资料更新信号、停用资料拒绝和跨租户拒绝均通过受控内存夹具，不修改正式 29 条知识或其他企业数据。
- 销售信息架构、跟进保存前零正式写入、29 条知识列表及大查看/大编辑回归通过。
- Webpack 构建与 TypeScript 通过；Fast Sales、最终闭环、客户经营、AI 用量、知识资产、统一账号和引用隔离契约通过。
- 完整证据：`docs/acceptance/20261007-yuanpei-ark-security-recovery-results.json`。

## Minimal repairs made while resuming acceptance

- 修正“比较高”在语义极性中的误判，使急单/品质高要求不进入价格异议。
- 细化高要求规则回复，要求客户补充可执行的外观、颜色、等级、验收与交期条件。
- 补充 Fast Sales 安全守卫的可诊断错误码，不输出模型原文。
- 将含水率回复中的泛化“检测”改为“复测工具/取样位置/复测频次”，避免合法木材质检语义被 CNAS 跨域词守卫误拦；未放宽业务域守卫。
- 引用阅读、成员筛选、权限与旧请求保护沿用已完成实现，仅完成验证。

## Scope guard

- `npm run lint` 仍只命中任务开始前已存在的四份历史版本记录中的 `nginx`。
- `PREEXISTING_SCOPE_GUARD_BLOCKER=YES`。
- `NEW_SCOPE_VIOLATION_THIS_ROUND=NO`。
- 分类：`NON_PRODUCT_RELEASE_GUARD_BLOCKER_PREEXISTING`；不属于本轮产品 P0。

## Rollback and owner acceptance

无生产回滚需求。现有隔离验收入口保持在 `http://127.0.0.1:3224/`，负责人仍需亲自验收。

`OWNER_ACCEPTANCE=PENDING`  
`FINAL_STATUS=PASS_SECURITY_RECOVERY_AND_REAL_BROWSER_PENDING_OWNER_SIGNOFF`

## Related Versions

- `YUANPEI_FINAL_INTERNAL_CLOSURE_V1`: 提供本轮继续验收的会话一致性、跟进草稿与旧结果保护基线。
- `YUANPEI_REAL_AI_FOLLOWUP_AUTOMATION_V1`: 提供原 12 题 Ark、跟进与三周期用量验收目标。
- `YUANPEI_SALES_INFORMATION_ARCHITECTURE_V1`: 提供智能回复六段顺序、三档回复、参谋部四块及知识大面板基线。
- `YUANPEI_OWNER_CONFIRMED_KNOWLEDGE_CLOSEOUT_V1`: 提供正式 29 条企业知识与业务事实边界。
- `ENTERPRISE_AI_OPERATIONS_V1`: 提供真实用量账本和服务端租户范围。
- `UNIFIED_ACCOUNT_V132`: 提供管理员/销售身份及会话权限边界。
