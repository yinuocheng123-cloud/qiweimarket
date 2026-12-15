# MarketClaw V2 零迁移发布候选

2026 年 12 月 14 日，北京时间。作者 Codex。发布工具独立分支为 `codex/marketclaw-wecom-no-migration-release`。应用镜像仍固定使用 `315b7bd1abd445867deaf01e9297b63414bea6e9`，生产基线为 `v1.4.41` / `c82003a79d247e2bdf5bdafa3591206ed958cca1`。新提交只提供发布工具。当前停在本地验证与生产只读核验。

## 变更范围

| 文件 | 变更 |
| --- | --- |
| `scripts/release-production.ps1` | 显式选择 `NO_DATABASE_MIGRATION`，绑定固定应用提交和受控外置配置快照目录，沿用原制品身份与传输流程。 |
| `deployment/shared-host/scripts/release-formal-slot.sh` | 校验运行基线、候选 Prisma 文件与只读迁移账本，恢复库与生产库都跳过 Prisma 迁移。校验现有白名单、外置快照及回滚目标。 |
| `scripts/release-no-database-migration.cjs` | 校验 Prisma 文件、31 条账本、目标租户与外置备份挂载。 |
| `scripts/release-no-database-migration.test.js` | 核验固定提交文件、账本校验和、两种发布模式的命令数、切换后账本漂移、白名单拒绝和独立挂载。 |
| 版本记录索引及本文 | 记录当前证据、执行顺序、检查清单与回滚方法。 |

`DATABASE_CHANGE=NONE`。应用源码、接口契约、租户数据、权限、DataZone、知识和客户消息超出本次候选范围。此 V2 提交只能使用专用模式，其他版本的既有正式发布模式和容量门禁沿用原逻辑。

## 生产只读证据

| 项目 | 结果 |
| --- | --- |
| 当前运行与健康 | `v1.4.41` / `c82003a79d247e2bdf5bdafa3591206ed958cca1`，`BUILD_ID=c82003a79d24`，公网健康 HTTP 200，容器健康。 |
| 原镜像 | `sha256:4c3d6190b31aff14b4313e48cab7564461558ea063f7e4d85131de14b2f5a2d7` 在生产宿主机可用，与运行实例一致。 |
| 当前配置 | 活动槽配置和活动指针都存在，文件权限均为 `0600`。找到上一轮 v1.4.41 发布**之前**的回滚环境和归档。本次拟部署前的独立配置快照待建立。 |
| 外置配置快照 | 项目现有备份目录仍在根文件系统，发布环境未配置专用外置路径。未导出有效配置或密钥。 |
| V2 制品 | 生产宿主机上按确切提交标签核对得到 0 个镜像。仓库发布制品及不可变镜像摘要尚无本轮可验证证据。 |
| Prisma 文件 | Schema 原始 SHA-256 为 `1a70ecac60aa015e47526d6094491697d2b8e1b9d78282b0b40d68c09029b9a0`，全迁移文件清单 SHA-256 为 `5659690734371ed7d6ea1e34826881109c665c8131e497aa3dad32b245f5f487`。两个固定 Git 提交与运行镜像一致。迁移树涵盖 31 个 SQL 迁移、锁文件及一份回滚 SQL。候选镜像尚待按同一指纹校验。 |
| 迁移账本 | PostgreSQL 只读事务核验 31/31 已完成、0 回退。27 条原始 SHA-256 一致，另外 4 条与固定 SQL 内容的 CRLF 版本逐项一致。 |

CRLF 条目为 `20260921170000_user_auth_version`、`20260923110000_sales_followup_drafts`、`20260923140000_wecom_customer_origin` 和 `20260926150000_platform_enterprise_impersonation`。专用校验仅为这四条接受已核实的 CRLF 校验和。账本记录保持原值。Prisma 的校验实现支持换行等价比较。[Prisma 校验实现](https://raw.githubusercontent.com/prisma/prisma-engines/main/schema-engine/connectors/schema-connector/src/checksum.rs)

## 发布执行顺序

1. 选择 `-ReleaseMode NO_DATABASE_MIGRATION`，传入审批的不可变 V2 制品和 `-ConfigSnapshotRoot`。确认现运行镜像、标签和构建标识、产品健康、生产 Schema 和 31 条完整账本。摘要保存在发布进程中以供前后对比。
2. 复用原发布器的相同备份、校验和隔离 PostgreSQL 恢复演练。固定并验证候选镜像身份，在无网络、只读容器检查其 Schema 和整个迁移目录。比对隔离恢复库的完整账本摘要和发布前生产账本。两个数据库路径的 Prisma 迁移命令调用次数均为 0。
3. 校验候选与活动槽最终解析的 `WECOM_FORMAL_DIAGNOSTIC_TENANT_ID` 对应候选内置的整木智库指纹。发布器须读取已有批准配置，配置值缺失或不匹配即终止。发布器不写入或更换白名单值。
4. 在外置存储保存本轮 `deployment.tar.gz`、`rollback.env`、`rollback.runtime.env` 和回滚源路径清单，加校验文件。保留原有本机回滚材料供立即回退。目录 `0700`，文件 `0600`，将挂载点确认成项目专用、访问受限并受控的独立设备或远程文件系统。复制和切换前核验挂载及校验和。审批时确定路径与访问范围，禁止把配置或密钥放入 Git、日志或报告。
5. 候选预启动后核验实际进程白名单与现有健康冒烟，再切换。切换后校验实际镜像、构建标识、健康、实际白名单和整张迁移账本摘要。专用模式任一核验失败即终止，已开始切换时由原应用回滚流程恢复。

账本前后比对使用同一 PostgreSQL 只读查询和固定 UTC 序列化，按迁移名及行 ID 排序后计算整表摘要。名称、校验和、开始及结束时间、回滚字段等任一行变化都会反映在摘要。查询不输出账本日志或配置内容。保留 `pg_restore` 隔离恢复验证，生产发布与回滚均不对业务数据库执行迁移或还原。

## 本地测试

`node --test scripts/release-no-database-migration.test.js scripts/release-production.test.js scripts/release-capacity-exception.test.js` 共 41/41 通过，包括 8 项专用验证和 33 项既有回归。专用模式记录 0 次迁移调用，默认模式保留 2 次。测试还验证了两个固定提交的原始文件、镜像通过标准输入执行校验、候选文件篡改、异常账本、31/31 账本前后相等及漂移拒绝、外置路径校验、V2 默认模式拒绝和单租户配置缺失时拒绝。PowerShell `-PlanOnly` 的两种模式和 Bash、Node 语法检查通过。

## 回滚

通过正式发布器使用原镜像 `v1.4.41` 和本轮已校验的两份回滚环境文件恢复应用、代理和活动指针。检查镜像、`BUILD_ID=c82003a79d24` 及公网健康。若本机的回滚文件丢失，从外置目录验证 `SHA256SUMS`，按已校验的 `rollback-source-path` 恢复两个环境文件到原备份路径，再调用同一应用回滚流程。归档内另有槽位和发布配置，用于受控恢复。现网原镜像可用，自动回滚及中断处理按本地回归验证，生产切换与实际现场回退未发生。

## 最终发布检查清单

| 门槛 | 现状 |
| --- | --- |
| `SCHEMA_DIFF=NONE` / `MIGRATION_DIFF=NONE` | 固定提交与现网镜像通过，候选制品到位后再核验镜像内文件。 |
| `MIGRATION_LEDGER=31/31` | 生产只读核验通过，发布前、隔离恢复库、切换前及切换后再次比对。 |
| `MIGRATION_COMMAND_COUNT=0` | 专用发布模式已作本地验证，默认路径保留两次调用。 |
| `TENANT_ALLOWLIST=ADVANTAGE_ONLY` | 固定应用提交具备单租户限制，实际生产白名单待已批准配置与进程确认。 |
| `CONFIG_SNAPSHOT=PASS` | 待受控外置目录和本次快照校验。 |
| `ROLLBACK=PASS` | 原镜像和回滚目标已核对，本地回归验证；本次外置配置快照及现场回退待验证。 |
| `APP_HEALTH=PASS` | 当前生产已核对；发布后验证候选健康。 |
| 不可变 V2 制品 | 待确切镜像摘要及可用性。 |

生产未部署。白名单未写入。腾讯授权、知识同步、模型及客户消息操作均未发生。
