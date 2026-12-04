# FINAL_RECOVERY_LOCAL_20261204

日期：2026-12-04（Asia/Shanghai）。作者：Codex。状态：LOCAL_REPAIR / BLOCKED_OWNER_ACCEPTANCE_MISSING。没有生产变更。

目标：修复 PR124 实际门禁失败及已经复现的连续读取阻断。起点 10ffc58501588dce1b206a314383f1793f9c469c；保留 Claude 的全部历史。

## CHANGE_SCOPE / DATABASE_CHANGE

- components/smart-reply-panel.tsx：选档标为 selection，不再等同键入草稿。
- components/wecom-sales-workspace.tsx：选档不取得人工所有权；成功复制当前版本草稿才解除暂停。复制失败、复制期间的新编辑或换客继续受版本保护。
- scripts/customer-context-acceptance.js、scripts/rc11-api-state-tenant-contract-acceptance.js：断言包含已接受的沙盘 entryTarget，失效沙盘会话按固定 OAuth 目标恢复；原401/404/隔离检查保留。
- scripts/current-conversation-p0.test.js：同步 selection 参数断言。
- scripts/continuous-current-reply-browser.test.cjs：复用原浏览器夹具，增加选档继续、编辑复制继续、失败复制保护和迟到复制保护。可指向已有依赖目录，不复制或安装依赖。
- docs/acceptance/final-recovery-20261204：修前/修后证据、66文件审查、生产脱敏状态及 OOM 比较补丁。
- 版本索引和本记录。后续只登记精确应用提交与逐文件范围，不放松原门禁。

DATABASE_CHANGE=NONE；权限、客户数据、API、依赖、生产配置均无修改。无无关重构。生产未使用本地修复；新运行时代码不能冒用 c82003a 的既有镜像。

## 实际验证

未修运行时的两个新浏览器场景都失败；最小修复后26/26浏览器场景、40/40受影响回复/手动契约、RC11身份隔离契约及客户上下文源码契约通过。浏览器运行真实 React，SDK/HTTP 为隔离替身，所有外部访问被阻断。未启动数据库/应用服务器/Docker/WSL，复用既有依赖；浏览器已关闭。完整类型检查、构建及客户上下文真实数据库用例尚未针对本地候选执行。

GitHub 原头10ffc58的 CI 47289390278 与 Release Gate 47289390233 实际失败，不能称为通过。失败起于旧组件参数断言，RC11继续运行还暴露旧密码登录目标断言，已据既有沙盘 OAuth 修复同步。没有重跑未修提交。

OOM补丁仅离线比较函数：拒绝true、缺字段、非布尔值；Docker明确不支持时才接受null/false差异；其他安全比较不变。27矩阵、24其他属性/缺字段和6异常类型验证通过。原恢复入口仍固定历史v1.4.40及4GiB检查，禁止对当前生产执行；没有上传/执行该脚本。

## 阻断与恢复边界

生产v1.4.41/c82003a容器、OCI和编译记录一致，但build-info需要身份（401），运行环境旧版本标识仍有漂移，正式镜像来源未完整证明。APP/Caddy/Postgres健康并不等同业务通过。系统盘20.67GiB/82%不满足35GiB/70%，禁止部署、Secret替换、清理或增加费用。备份7项Hash一致，未做恢复演练；回退镜像/配置存在但未复启验收。

当前DataZone企业/试点/目标映射三项未配置。企微通道仍为“稳妥回应/价值沟通/推进下一步”，尚未满足简短/标准/详细语义；来源只校验ID/Hash，不能标记原文采用验证通过。实际专区程序、RSA登记、权限和授权客户读链仍须真实核验，不猜测配置或自动发消息。

当前修复仅可进入授权开发分支与CI复验；没有合并/发布资格。真实手机全新OAuth、客户授权消息、连续消息、知识依据、跟进及电脑端均未验收。运行时回退可撤销本次两个组件提交，不涉及数据库恢复；生产回退必须使用另行核实且获批的目标。

## Related Versions 与实际检索

- 最近三条：2026-12-04-marketclaw-15-release-gate、2026-12-04-marketclaw-15-grounded-reply、2026-12-03-marketclaw-15-knowledge-grounding：保留固定范围、业务修复与知识依据边界，不将旧模拟结果认作本轮真实通过。
- 2026-12-03-marketclaw-15-sandbox-oauth：已接受的固定OAuth目标是修订旧断言依据，不能退回密码入口。
- 2026-12-03-marketclaw-15-first-local-package、2026-12-02-current-reply-abort、2026-11-30-on-demand-conversation-engine：保留换客、关闭停止、取消及人工草稿保护；此次只补选档和复制后的持续性。
- 2026-11-24-yuanpei-current-reply-gate、2026-11-24-yuanpei-rsa-registration-guard、2026-11-23-yuanpei-v4-on-v1438：保留精确版本登记、RSA与企业边界；未核实的实际专区程序不能当作已接通。

完整当前状态见 ../acceptance/final-recovery-20261204/status.json；逐文件审查见 ../acceptance/final-recovery-20261204/pr124-review.md。

## 开发候选固定范围

应用输入固定为 `49110b8aed999de1f5e3d130e92d76a3700a4a50`，来自 PR124 头10ffc58的普通后继提交。门禁登记精确64个路径；原生产锚点5e210618、精确文件比对、祖先关系、运行时冻结、依赖锁及35GiB/70%容量限制均保留。两个门禁测试中的应用身份同步到这一固定提交；工作流对照仍固定原c82003a，工作流文件未修改。此登记仅供 PR124 开发CI，不代表owner接受或生产批准。

门禁登记补充验证：范围回归43/43通过；固定应用及package/lock契约通过（未执行本地原生图片编解码）。Windows工作树CRLF使原工作流逐字比较失败，测试只归一化CRLF为LF后仍完整比较内容，没有修改工作流或删除断言。范围登记另涉及 scripts/marketclaw-lifecycle-release-scope.json、scripts/wecom-p0-release-scope.test.js、scripts/security-patch-contract.test.js。
