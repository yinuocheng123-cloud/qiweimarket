# MarketClaw 接手入口（2026-12-03，Asia/Shanghai）

本分支用于交接，不是发布版本。所有者要求停止当前生产操作，将修改上传 GitHub 后由家人接手。不要直接部署或整体合并工作区快照。

## 先看这里

生产最后一次实际观察：ecs-197424，原 v1.4.40 应用容器仍 running / healthy。新 Secret 尚未完成生产修复，真实登录、读取、回复均未验收通过。

- 生产源码：`5e21061809d6fa3991da13aae4f3cab24c148a9f`。
- 原容器：`marketclaw-v145-7dd942a-app-1`。
- 完整 ID：`a9a8baf23164afcc6c431cb38a4bcf6b517360ea28e2eaa90677bfc107e05daf`。
- 原镜像 ID：`sha256:cc73c1af6db1dfb04a79dc1916cdb8f5cc0a041ff056d773bf586044ea84dd0d`。
- 生产环境未做代码升级、数据库迁移或其他服务重启。

## 已确认根因与本次失败点

1. 原生产 SuiteSecret 请求腾讯：HTTP 200，errcode 40001，未取得 Token。当前官方 Secret 曾成功取得 Token；不得再把 OAuth 代码、审核或 Ticket 当作已证实根因。
2. 成功返回可以没有 errcode。脚本成功条件已修为 HTTP 200、非空 suite_access_token、正整数 expires_in，且 errcode 缺失或明确为 0。
3. 所有者本次隐藏输入后，现场显示 `ENV_DIFF_FIELDS=[]`、腾讯验证成功，然后 `FIX_STOPPED_PHASE=CREATE_STOPPED_APP`、`ROLLBACK=PASS; OAUTH_REMAINS_UNFIXED`。此阶段在写生产配置、停止原容器之前。
4. 随后的单次不启动容器创建核验取得 `CREATE_HTTP=201`、`Config_DIFF_FIELDS=[]`、`HostConfig_DIFF_FIELDS=["OomKillDisable"]`、`MOUNTS_MATCH=True`、`NETWORK_NAMES_MATCH=True`、`TEMP_REMOVED=true`。因此已复现的是创建后属性比较失败，不是 Docker 创建接口失败；没有非成功 Docker HTTP 错误码。
5. 当前候选的比较规则（2026-12-03 现场只读取证后更正，见下文“现场取证后的更正”）：原、新两边的 OomKillDisable 键都必须存在，且值只能是显式 null 或显式 false。两边相同时不需要任何例外。两边一个是 null、一个是 false 时（两个方向都算：原 false→新 null，原 null→新 false），只有 Docker /info 里 OomKillDisable 键存在且严格为 false，才把这一个字段视为等价；其中新增的方向（原 null→新 false）还要求 /info 的 CgroupVersion 严格等于字符串 "2"（缺键、数字 2、"1" 等都停止），并且只在“创建后、启动前”那一次检查里有效：候选的 State.Status 必须是 created、State.Running 必须严格为 false；启动后的检查和登录确认后的终检如果仍读到 false，一律停止并回滚。原 false→新 null 保持原条件、不看 CgroupVersion 也不看容器状态，并分别输出 `OOM_GUARD=ENABLED; UNSUPPORTED_DISABLE_NULL_EQUALS_FALSE` 或 `OOM_GUARD=ENABLED; UNSET_NULL_STORED_AS_FALSE`。其余一律停止：任一边缺键（包括双方都缺）、任一边为 true 或 0、字符串等非 null/false 的值、/info 为 true、缺键、null、0 或其他类型。原值为 true 或原容器缺键时在预检阶段就停止，不会要求输入 Secret。HostConfig 其他字段、Config、挂载仍按 JSON 类型严格比较（false 与 0、true 与 1 不相等），镜像、环境、网络检查保留。语义依据：null 表示“未设置”，false 表示“明确不关闭”，两者都是 OOM 保护保持开启；/info 为 false 说明宿主本来就不能关闭它。上一版候选 `16404f5` 把原 null→新 false 一律停止，这一限制与现场实际值不符，已在本版更正。

## 当前脚本状态，避免用错版本

- `current-repair/fix-suite-secret.py` 是接手后的本地候选，SHA256：`a1ba0400212631b36c216ede07292e22dd6b3f886eaf9a878be7087ae3574d10`。上一版候选（提交 `16404f5`）的 SHA256 为 `7268a1d196e59b792e65963b48d4daeae842c00c46fb77c785d38066209da2d6`，不适用于现场（原值为 null），不要再用。
- 交接快照里的原文件 SHA256 为 `c837a246bdd9fd79be3cb2c299a65657027406e1c01b333b400f2083935fa875`，保存在提交 `9b866e7`（`git show 9b866e7:docs/acceptance/marketclaw-handoff-20261203/current-repair/fix-suite-secret.py`）。它在成功后会删除旧容器，不再作为候选；该提交里的旧分片同样作废。
- 同目录九块命令已按当前候选重新生成，各块小于 2000 字符；`current-repair/test_fix_suite_secret.py` 校验分片解码后与候选逐字节一致。不是要求所有者手动拼接。
- 候选已完成本地 Python 语法解析和离线测试（假 Docker、临时目录、合成数据）。它 **尚未传至服务器、未执行、未做真实 Docker 重建验收**。不能把离线测试或打包校验当作修复成功。
- 服务器现有脚本仍为旧 SHA256 `17bc75474477585a7935c5b111dc77dc5f14f330601efe179f48d1cdcb31b209`，位于现有 Bash 的 `$MCFIX/fix-suite-secret.py`。以前观察到目录 `/opt/marketclaw/release-runner/secret-fix.38FTNu`，实际操作前从现有会话确认，不能猜路径。
- 失败进程已退出，原执行目录已经有受限权限的备份和 original.json。原脚本禁止在这个目录重复执行；不要删除备份或绕过该门禁，应保留旧记录，在新的受限执行目录运行已审查修正。
- 新 Secret 未由助手读取或留存，原进程退出后不能恢复其内存。继续修复确需所有者再次在真实隐藏提示输入一次当前官方 Secret，不重新生成或更换。
- 在配置修改前仍需单次官方验证；失败不得修改。只修正已解析的活动/候选 runtime.env 及后续发布来源，环境仅 WECOM_SUITE_SECRET 变化。
- 应用健康后保留旧容器。直到所有者确认真实全新 OAuth 登录，才允许输入 `NEW_OAUTH_PASS`；确认前回车或失败会回滚。不得用健康接口或已有 Session 代替此确认。
- 确认成功后，当前候选 **不再删除旧容器**：旧容器保持停止，名称为 `<原容器名>-rollback-<执行目录名>`，脚本输出 `OLD_CONTAINER_RETAINED=true; OLD_CONTAINER_NAME=...; DO_NOT_RUN_COMPOSE_UNTIL_RESOLVED`。保留期间新旧容器带相同的 compose 标签，不得对该项目运行 compose，也不得执行 `docker container prune`。何时删除旧容器，由所有者在手机、电脑登录验收之后单独决定。
- 验收分两件事：回滚验收是旧容器回到原状态（原容器 ID、原名、健康、配置文件与备份逐字节一致），此时登录仍会因旧 Secret 失败，属于预期；登录验收是新 Secret 下手机、电脑各一次全新 OAuth。

## 接手修订（2026-12-03，本地评审候选，未推送、未部署）

相对交接快照 `c837a246…`，脚本只改了八处，共 36 行新增、21 行删除：

1. 比较规则收紧为上文第 5 条：区分键缺失和显式 null；禁止 true；按 JSON 类型严格比较。
2. 原容器 OomKillDisable 不是 null/false 时在预检阶段停止。
3. 成功后保留旧的停止容器，不再删除。
4. 回滚先确认原容器还在，再动别的。原逻辑在原容器已不存在时仍会先删掉新容器，结果一个应用容器都不剩。
5. 进入失败处理后先忽略 SIGHUP/SIGTERM/SIGINT，再输出和回滚。原逻辑在输出期间收到第二个信号会跳过回滚。
6. 写配置文件前先清掉本次执行目录对应的临时文件。原逻辑在写配置的瞬间被中断后，回滚会因临时文件已存在而失败。
7. 回滚只清理“本次创建响应返回、格式为 64 位十六进制、且不等于原容器 ID”的新容器。没拿到这样的 ID 时（同名冲突、创建响应丢失都可能），对同名容器一律不停止、不改名、不删除；原容器和配置确认回到原状态后输出 `ROLLBACK=INCOMPLETE; ORIGINAL_STATE=RESTORED; UNVERIFIED_CONTAINER=<名称>; OWNERSHIP_UNKNOWN; NOT_TOUCHED`，不输出 `ROLLBACK=PASS`。原逻辑会凭“同名加相同 Labels”认领并删除它。该容器由有权限的人现场核实归属后手工处理。

8. 回滚改为先恢复业务、后清理：先确认原容器在、新容器 ID 属于本次、要用的临时名没被别人占用，再还原配置、停掉新容器；新容器占着原名时先把它改回本次的临时名，然后把原容器改回原名、启动并验证健康和入口，最后才尝试删除新容器。删除失败时原应用已在线，输出 `ROLLBACK=INCOMPLETE; ORIGINAL_STATE=RESTORED; CLEANUP_PENDING=<临时名>; CANDIDATE_ID=<完整 ID>; RUNNING=false`，不输出 `ROLLBACK=PASS`。临时名被别的容器占用时不做任何改动，输出 `ROLLBACK=FAILED`，新应用和新配置保持原样在线。原逻辑在删除失败时不会恢复原容器。

离线测试：`python3 -I -B docs/acceptance/marketclaw-handoff-20261203/current-repair/test_fix_suite_secret.py`，共 102 项（比较规则 65、完整流程 34、语法 1、分片与说明一致性 2），在当前候选上全部通过。同一套测试换成上一版候选 `16404f5` 的脚本时，原 null→新 false 的行为测试不通过（另有哈希对不上）。详见版本记录 `docs/version-history/2026-12-03-suite-secret-repair-candidate.md` 与 `docs/version-history/2026-12-03-suite-secret-oom-livefix.md`。

## 现场取证后的更正（2026-12-03，本地候选，未推送、未部署、未在服务器执行）

已观测（经 OWNER 核实的 ecs-197424，只读，未创建任何容器）：原容器 ID、镜像、revision 与 v1.4.40 完全一致，running / healthy；Docker 29.7.2 / API 1.55；原容器 `HostConfig.OomKillDisable` 键存在、值为 null；Docker `/info.OomKillDisable` 键存在、值为 false；`/info.CgroupVersion` 为字符串 "2"，驱动 systemd，`/sys/fs/cgroup/cgroup.controllers` 存在；`/version.GitCommit` 为 `6a43e3d`（三方交叉评审提供，其中 cgroup 三项的原始记录在仓库外的 `tmp-oomkill-docker-verify-20261203/site-preflight-20261203.json`）。

未观测：生产上新建容器会得到什么值。生产没有创建过候选容器，下面两条只是参考，不能当成生产结果。

- 本地真实引擎（Docker Desktop 29.4.3，`/info` 为 false）：创建请求里该字段传 false、传 null、不传，新容器读回来都是显式 false。
- Moby 源码（`daemon/daemon_unix.go`，2026-12-03 经联网读取 master 与 `docker-v29.7.2` 标签，未逐行本地复核）：创建时字段为空会补成 false；宿主不支持时会把非空值改成空。两段的先后顺序没有核实。三方评审给出的固定位置：`docker-v29.7.2` 标签指向 `6a43e3d5afddf4111da0f864bbc7cae5d7e95001`，同文件第 366-369 行与第 448-454 行。
- 编写修复时本机没有 Docker，当时没有 29.7.2 实测。现状：精确版本的非生产实验（[Actions 运行 47084296048](https://github.com/yfccccc/qiweimarket/actions/runs/47084296048)，由另一份隔离工程完成，本记录按其报告转述，编写者未重跑）：Docker 29.7.2 / API 1.55 / `6a43e3d`，cgroup v2，`/info.OomKillDisable` 为 false；两轮，创建请求分别传 null、传 false、不传，三种写法结果相同：创建后读回显式 false，启动后读回显式 null。与现场的差别：实验环境 cgroup 驱动是 cgroupfs，现场是 systemd，所以这不是生产观察，生产新容器的值仍然未知。

脚本只改了 `verified()` 里 6 行（原 4 行）：两边一个 null 一个 false 时，两个方向都要求 /info 键存在且严格为 false 才放行，原 null→新 false 再加 CgroupVersion 必须是字符串 "2"，并限定在启动前的那次检查且候选确为刚创建未运行（三方评审后追加，只收窄新增方向，不改变原方向的行为；相对 `16404f5` 累计 9 行替换原 4 行）；其余代码（创建请求、预检、回滚）一行未动。

评估过“换一种创建请求让新容器也读回 null，从而不需要等价规则”：脚本现在就是把原 null 原样传回；本地真实引擎上传 null、传 false、不传三种写法读回都是 false，没有哪种写法能得到 null，所以这条路走不通，保留等价规则。若现场新容器读回 null，两边相同，直接通过，不触发例外；创建后读回 false，走上面的 /info 与 cgroup 检查；读回其他值或缺键，停止，原容器不会被停。启动后必须与原值相同（null），仍为 false 则回滚。

需要人工处理的三种输出：`ROLLBACK=INCOMPLETE … CLEANUP_PENDING` 表示原应用已恢复在线，只剩一个已停止、确属本次的候选容器待删除；`ROLLBACK=INCOMPLETE … OWNERSHIP_UNKNOWN` 表示原应用在线，有一个同名但归属未核实的容器，脚本没有碰它；`ROLLBACK=FAILED; BACKUP=<执行目录>` 表示脚本没能确认原状态。出现 `ROLLBACK=FAILED` 时不要运行 compose：先用 `docker ps -a` 看新旧两个容器的名字和状态；执行目录里的 `sources.json` 按顺序列出文件路径，依次对应 `backup-0`、`backup-1`……，`original.json` 是原容器的完整信息；须由有权限的人现场确认后手工处理。

## 接手源码与既有成果

本分支根目录源码保持生产 v1.4.40 基线。`workspaces/<工作区>/files/` 保存盘点得到的未提交源码及非敏感文档，`SOURCE-MANIFEST.json` 记录每个文件的原工作区、基线 commit、原分支和 SHA256。这些目录是独立快照，不是已经集成或验证的版本。

重点：

- `customer-loop-20261122`：PR118 工作区未提交的登录、DataZone 知识协议、读取检查点、Prisma 和相关测试修改。包含数据库候选变更，不得直接在生产执行迁移。
- `current-repair`：本次凭证修复脚本和两条既有脱敏只读命令。
- `current-reply-abort`：现有按需分析开发候选交付记录及类型检查材料。
- 其他历史工作区的候选及原始运维资料仍保存在本地。

已经在 GitHub 的关键开发线：

- [当前关闭/重开修正](https://github.com/yinuocheng123-cloud/qiweimarket/tree/codex/current-reply-abort-20261202)，commit `6b9ca7502eb245b95bd38a3668b350806c03086c`。
- [按需会话候选](https://github.com/yinuocheng123-cloud/qiweimarket/tree/codex/on-demand-conversation-engine-20261130)。
- [PR118](https://github.com/yinuocheng123-cloud/qiweimarket/pull/118)、[PR119](https://github.com/yinuocheng123-cloud/qiweimarket/pull/119)、[PR120](https://github.com/yinuocheng123-cloud/qiweimarket/pull/120)。候选不得当成生产验收。
- 已通过正式门禁 Run 46796319717、构建及独立启动 Run 46793628726，直接复用，不重跑。
- 诊断候选 `d0b58ec66a2d091de3b056bdc177f387fef621b6`；镜像 `ghcr.io/yinuocheng123-cloud/marketclaw@sha256:9ecbfbbaa78a7d0ad0d70127c0a2db4e08754fc05d7d81e70ed36bd7ab44a442`。此次同镜像 Secret 修复无需构建该镜像或升级生产版本。

## 登录之后的剩余业务

既有配置证据：pilotConfigPresent=false、targetMapPresent=false，需在合法授权范围恢复 DataZone 六字段试点配置、目标映射、程序配置和事件通知；不得关闭试点或 RSA 指纹校验，不得放宽企业/员工隔离。

回复程序协议要求 three-strategy-v4，简短、标准、详细独立生成，每档独立引用真实企业知识，可核原文和哈希。不能复制单一 recommended_reply 冒充三档。

必须真实验收：手机和电脑全新 OAuth；当前客户真实消息；三档回复与引用；三条新消息连续分析；打开才分析、关闭即停止；客户/员工隔离；人工编辑和复制保护；不自动发送。以上均未获得全部 PASS。

## 上传边界

上传源码、配置模板及经扫描的项目文档；不上传真实 production.env/runtime.env、Secret/Token/Ticket、数据库、生产备份、浏览器会话、原始日志或客户消息。被排除的运行数据与历史大体积证据保留在本机，不属于源码丢失。没有新建 PR、运行 CI、构建镜像、合并正式分支或进一步操作生产。

UNIQUE_GOAL=将现有修改完整交接给接手人，保留生产安全状态
DEVIATION_VALUE=0
DEVIATION_STATUS=按所有者要求停止生产修复并转为交接
GOAL_PROGRESS=源码交接进度以 GitHub 实际提交为准；业务恢复仍未通过
PROGRESS_DELTA=已定位容器创建后单字段比较失败，最小修正仅在本地
已完成=腾讯验证成功；原容器回滚及健康确认；临时容器清理；源码快照与敏感信息隔离
BLOCKER=业务恢复和新 OOM 比较修正尚未真实验收；控制台自动输入失效后已停止生产操作
NEXT_SINGLE_ACTION=接手人从当前脚本的 OOM 字段比较修正继续，先确认原/新字段值与 Docker 能力，再受控重建并完成真实 OAuth 验收
