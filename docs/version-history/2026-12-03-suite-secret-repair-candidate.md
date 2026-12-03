# SUITE_SECRET_REPAIR_CANDIDATE_20261203

## Metadata

- Version ID: `SUITE_SECRET_REPAIR_CANDIDATE_20261203`
- Date: `2026-12-03`（Asia/Shanghai）
- Status: `IN_PROGRESS` — 本地评审候选，离线测试通过；未推送、未部署、未在服务器执行。
- Modules: `docs/acceptance/marketclaw-handoff-20261203/current-repair/`（凭证修复脚本、传输分片、离线测试）、同目录上一级 `README.md` 与 `SOURCE-MANIFEST.json`。
- Baseline commit/tag/release: 交接提交 `9b866e785aa7dc347ec6de4dc974166c8bd024d2`，其父提交为生产基线 `v1.4.40 / 5e21061809d6fa3991da13aae4f3cab24c148a9f`。
- Result commit/PR/release: `PENDING`

## Objective

接手交接提交里的 SuiteSecret 修复脚本，只修正经离线测试证实的问题，使它在不降低其他检查的前提下通过同镜像容器替换的属性比较，并在成功后保留旧容器。不改应用源码、依赖、数据库、发布门禁，不新建发布工具。

## Baseline Before Change

- 生产状态以交接说明为准，接手时未经现场核实：原 v1.4.40 应用容器在运行，新 Secret 未生效，真实登录未验收。
- 交接快照脚本 SHA256 `c837a246bdd9fd79be3cb2c299a65657027406e1c01b333b400f2083935fa875`，与说明、清单一致；8 个传输分片解码后与它逐字节一致。服务器上仍是更早的 `17bc7547…`。
- 现场记录：创建接口返回 201，`HostConfig_DIFF_FIELDS=["OomKillDisable"]`，其余一致。原/新字段的具体值和宿主是否支持禁用 OOM 尚未取证。
- 快照脚本从未在服务器执行，也没有任何测试。

## Changes

脚本共 36 行新增、21 行删除，八处：

1. 比较规则：仅当原 `OomKillDisable` 为显式 false、新值为显式 null（键存在）、且 `/info` 的 `OomKillDisable` 明确为 false 时视为等价；原值或新值不是 null/false、或任一方缺少该键（包括双方都缺）即停止；HostConfig、Config、挂载按 JSON 类型严格比较。原逻辑用 `.get()` 把“键缺失”也当成 null 接受，两边都是 true 时会通过，并且用 Python `==` 比较（false 与 0、true 与 1 相等）。
2. 原容器的 `OomKillDisable` 不是 null/false 时在预检阶段停止，不要求输入 Secret。
3. 成功后不再删除旧容器，输出旧容器名和 `DO_NOT_RUN_COMPOSE_UNTIL_RESOLVED`。
4. 回滚先确认原容器存在，再还原文件、删除新容器。原逻辑在原容器已不存在时仍先删掉新容器。
5. 失败处理一开始就忽略 SIGHUP/SIGTERM/SIGINT。原逻辑在输出期间收到第二个信号会跳过回滚。
6. 写配置前清掉本次执行目录对应的临时文件。原逻辑在写配置被中断后，回滚会因临时文件已存在而失败。
7. 回滚只清理本次创建响应返回并校验过的完整新 ID（64 位十六进制、不等于原 ID）。没有这样的 ID 时不认领同名容器，不停止、不改名、不删除，原状态恢复后输出 `ROLLBACK=INCOMPLETE … OWNERSHIP_UNKNOWN; NOT_TOUCHED`，不输出 `ROLLBACK=PASS`。原逻辑凭同名加相同 Labels 认领并删除。未给容器增加任何 Labels。
8. 回滚改为先恢复业务、后清理：先确认原容器在、新容器 ID 属于本次、要用的临时名没被别人占用，再还原配置、停掉新容器；新容器占着原名时先把它改回本次的临时名，然后把原容器改回原名、启动并验证健康和入口，最后才尝试删除新容器。删除失败时原应用已在线，输出 `ROLLBACK=INCOMPLETE; ORIGINAL_STATE=RESTORED; CLEANUP_PENDING=<临时名>; CANDIDATE_ID=<完整 ID>; RUNNING=false`，不输出 `ROLLBACK=PASS`。临时名被别的容器占用时不做任何改动，输出 `ROLLBACK=FAILED`，新应用和新配置保持原样在线。原逻辑在删除失败时不会恢复原容器。

同步修改：8 个传输分片按候选重新生成（命令行除 SHA256 外与快照一致）；`README.md` 更新规则、状态、保留旧容器的后果和手工恢复要点；`SOURCE-MANIFEST.json` 更新两个被改文件的 SHA256。新增 `test_fix_suite_secret.py`。

未修改的边界：Secret 隐藏输入与腾讯验证、镜像/环境/网络/卷检查、配置文件只改 `WECOM_SUITE_SECRET` 一行、健康检查、`NEW_OAUTH_PASS` 人工确认、失败自动回滚的整体顺序。

## Experiments, Tests, and Performance Results

- 命令：`python3 -I docs/acceptance/marketclaw-handoff-20261203/current-repair/test_fix_suite_secret.py`
- 方法：用语法树载入脚本，原样执行它自己的函数和主体；Docker、compose、腾讯验证、健康接口、终端全部用内存里的假对象代替，主机路径只把 4 个写死的常量改到临时目录，数据全部是合成值。不接触 Docker、网络、数据库或真实终端。
- 候选：43 项全部通过（比较规则 21、完整流程 19、语法 1、分片与说明一致性 2）。
- 原快照对照：41 项行为测试中 20 项失败、21 项通过。失败的 20 项即上面八处修改对应的问题。
- 语法：本机 Python 3.13 解析与编译通过，按 3.9 语法级别解析通过。服务器 Python 版本未核实。
- 分片：在临时目录按分片原样执行写入、解码、`sha256sum -c`（去掉最后的运行命令），还原结果与候选逐字节一致。
- 未运行：脚本主体从未对真实 Docker 执行；没有任何生产或网络操作。

## Success or Failure Analysis

离线测试能复现并排除的是逻辑问题。它不能证明真实 Docker 对新容器返回的字段形态，也不能证明新 Secret 有效或登录恢复。假 Docker 对“不支持禁用 OOM 时把该字段置为 null”的模拟依据的是交接说明引用的 Moby 行为，本次没有联网复核。

## Current Conclusion

- 后续更正：现场只读取证显示原值为 null，本记录中“反向（原 null→新 false）一律停止”的限制已由 [SUITE_SECRET_OOM_LIVEFIX_20261203](2026-12-03-suite-secret-oom-livefix.md) 更正；本记录的脚本 SHA 不再是当前候选。

可依赖：候选的比较规则只放行一种情况，其余一律停止；成功不删旧容器；已测的失败和中断场景下原容器回到原状态。
不能推出：生产可以执行、登录已恢复、回滚在真实环境必然成功。

## Known Risks and Open Items

- Known risks:
  - 回滚中停止新容器失败、或原容器启动后不健康时，脚本仍输出 `ROLLBACK=FAILED`，需人工处理；删除新容器失败已不再影响原应用恢复。
  - 保留旧容器后，新旧容器带相同 compose 标签；在所有者决定删除旧容器之前，对该项目运行 compose 或执行 container prune 都可能删掉其中一个。
  - 运行后的网络别名比较、`/info` 字段形态未经真实环境验证；不一致时脚本会停止并回滚。
- Open items: 现场只读取证原/新 `OomKillDisable` 值和 `/info`；核实生产容器与镜像；服务器 Python 版本；手机与电脑各一次全新 OAuth 登录。
- Assumptions requiring confirmation: 修复脚本尚未经过 GitHub PR 与 Release Gate，是否按 AGENTS.md 走该流程或由所有者明确豁免，待所有者决定。

## Rollback Conditions and Procedure

- 撤销本次修改：`git checkout 9b866e7 -- docs/acceptance/marketclaw-handoff-20261203` 并删除本记录、测试文件和索引中的对应行。没有数据库、依赖或应用代码需要回退。
- 脚本自身的回滚：失败或未输入 `NEW_OAUTH_PASS` 时自动还原配置文件、移除新容器、把原容器改回原名并启动。回滚后登录仍会因旧 Secret 失败，属于预期。

## Related Versions

- `RC13_LEGACY_POOL_CAPACITY_GOVERNANCE_V1`
  - 关系：相同技术路线（同镜像、保留完整 Config/HostConfig 重建应用容器）。
  - 原因：原始记录明确要求“保留每个已停止的原容器以便立即恢复”，本次据此取消成功后的删除。
- `YUANPEI_CURRENT_REPLY_GATE_20261124`
  - 关系：最近版本，发布门禁边界。
  - 原因：确认既有 CI、Release Gate 和部署脚本不得因单个候选被改动，本次不触碰它们。
- `YUANPEI_RSA_REGISTRATION_GUARD_20261124`
  - 关系：最近版本，凭证与恢复原则。
  - 原因：异常时按既有机制恢复已验证版本与配置，且必须有负责人手机验收；本次保留人工确认和自动回滚。
- `YUANPEI_V4_ON_V1438_20261123`
  - 关系：最近版本，验收口径。
  - 原因：合成数据和传输替身不证明正式效果；本次离线测试同样不作为生产验收。
- `CURRENT_REPLY_ABORT_20261202`、`OAuth gate historical object checkout repair`（2026-12-02）
  - 关系：同一恢复任务的最近进展，位于其他分支，不在本分支。
  - 原因：两条记录都写明生产只读访问受阻、手机与电脑验收未做、没有新的 OAuth 错误码；本次不重复其诊断，也不使用其诊断镜像。

## Historical Records Actually Read

### Recent Versions

- `YUANPEI_CURRENT_REPLY_GATE_20261124`（`docs/version-history/2026-11-24-yuanpei-current-reply-gate.md`）：门禁登记方式和“未修改部署脚本或生产”的边界。
- `YUANPEI_RSA_REGISTRATION_GUARD_20261124`（`docs/version-history/2026-11-24-yuanpei-rsa-registration-guard.md`）：恢复原则和手机验收要求。
- `YUANPEI_V4_ON_V1438_20261123`（`docs/version-history/2026-11-23-yuanpei-v4-on-v1438.md`）：合成验证不等于正式核验；回退保留镜像和运行配置。

### Relevant Historical Versions Followed

- `RC13_LEGACY_POOL_CAPACITY_GOVERNANCE_V1`（`docs/version-history/2026-09-02-rc13-legacy-pool-capacity-governance-v1.md`）：同镜像重建容器的既有做法和“保留已停止原容器”的要求。
- `origin/codex/current-reply-abort-20261202:docs/version-history/2026-12-02-current-reply-abort.md` 与 `origin/codex/oauth-diagnostics-gate-5ed1512:docs/version-history/2026-12-02-oauth-gate-checkout-repair.md`：通过 `git show` 读取原文。
- 未读取：`2026-11-07-admin-phone-handoff.md` 原文。“页面可达不等于真实 OAuth 成功”仅见于其他记录的转述，本次未据此改动任何实现。

## Historical Context Impact on Decisions

- RC13 记录使“成功后保留旧容器”成为与既有结论一致的选择，而不是新做法；也确认应继续复用完整 Config/HostConfig，而不是用 compose 重新渲染。
- 最近三条记录都把真实手机验收列为未完成项，因此保留 `NEW_OAUTH_PASS` 人工确认，且不把离线测试写成验收。
- 12 月 2 日两条记录说明诊断镜像和门禁已可用但与本次同镜像 Secret 修复无关，因此不构建、不升级版本。

## Evidence

- `docs/acceptance/marketclaw-handoff-20261203/current-repair/fix-suite-secret.py` — 候选脚本，SHA-256 `7268a1d196e59b792e65963b48d4daeae842c00c46fb77c785d38066209da2d6`
- `docs/acceptance/marketclaw-handoff-20261203/current-repair/fix-suite-secret-commands.md` — 重新生成的 8 个传输分片
- `docs/acceptance/marketclaw-handoff-20261203/current-repair/test_fix_suite_secret.py` — 离线测试
- `docs/acceptance/marketclaw-handoff-20261203/README.md` — 状态、规则和手工恢复要点
- 提交 `9b866e7` — 交接快照原文件，SHA-256 `c837a246bdd9fd79be3cb2c299a65657027406e1c01b333b400f2083935fa875`

## Index Update

- `docs/version-history/INDEX.md` updated: `true`
