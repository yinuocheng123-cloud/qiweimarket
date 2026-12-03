# SUITE_SECRET_OOM_LIVEFIX_20261203

## Metadata

- Version ID: `SUITE_SECRET_OOM_LIVEFIX_20261203`
- Date: `2026-12-03`（Asia/Shanghai）
- Status: `IN_PROGRESS` — 本地候选，离线测试通过；未推送、未部署、未在服务器执行，未获生产放行。
- Modules: `docs/acceptance/marketclaw-handoff-20261203/current-repair/`（修复脚本、传输分片、离线测试）及上一级 `README.md`、`SOURCE-MANIFEST.json`。
- Baseline commit/tag/release: 上一版受审候选 `16404f5bd5ba2d19f61ce29a46464f3d07bf13dd`（未改动）；生产基线 `v1.4.40 / 5e21061809d6fa3991da13aae4f3cab24c148a9f`。
- Result commit/PR/release: `PENDING`

## Objective

让同镜像容器替换的属性比较与现场实际值相符：原容器 OomKillDisable 为 null 时，新容器读回 false 也能通过，同时不放宽其他任何检查。

## Baseline Before Change

- 现场只读结果（经 OWNER 核实的 ecs-197424，未创建容器）：原容器身份、镜像、revision 与 v1.4.40 一致，running / healthy；Docker 29.7.2 / API 1.55；原容器 `HostConfig.OomKillDisable` 键存在、值 null；`/info.OomKillDisable` 键存在、值 false。
- 上一版候选只接受“原 false→新 null”，把“原 null→新 false”一律停止。若现场新容器读回 false，上一版会在创建后比较阶段停止并回滚，修复无法完成。
- 生产新容器的实际值没有观测到。

## Changes

- `fix-suite-secret.py` 的 `verified()`：两边键都在、值都只能是 null/false 的前提不变；两边不同（一个 null 一个 false，任一方向）时，要求 `/info` 是对象、`OomKillDisable` 键存在且严格为 false，才把该字段按原值对齐后继续严格比较。输出按方向区分：`UNSUPPORTED_DISABLE_NULL_EQUALS_FALSE`（原 false→新 null）、`UNSET_NULL_STORED_AS_FALSE`（原 null→新 false）。其余代码未动。
- 三方交叉评审后追加：仅新增方向（原 null→新 false）再要求 `/info.CgroupVersion` 严格等于字符串 "2"；原 false→新 null 保持原条件，不看 CgroupVersion；两边相等不查 /info。依据是现场 `/info.CgroupVersion` 为 "2"、驱动 systemd、`/version.GitCommit` 为 `6a43e3d`，与 `docker-v29.7.2` 标签（`6a43e3d5afddf4111da0f864bbc7cae5d7e95001`）一致。
- 再次收窄（依据：非生产精确版本实验的引擎日志里，false 只出现在启动前）：原 null→新 false 只在创建后、启动前的那次检查有效，且候选 `State.Status` 为 created、`State.Running` 严格为 false；启动后检查或终检仍为 false 一律回滚。提交 `fff2662` 及之前的本分支版本在启动后仍为 false 时会继续，这一点已收回。原 false→新 null 不看容器状态，行为不变。最终相对 `16404f5` 为 9 行替换原 4 行。
- 测试：比较规则 21→49 项，完整流程 19→28 项（含 CgroupVersion 缺键、数字 2、"1"、null、true、"2 "、"v2"、列表均停止，以及原方向在这些情况下仍通过）。新增原 null→新 false 在 /info 为 true、缺键、null、0、字符串时停止，新值缺键、true、0、字符串时停止，原缺键新 false 停止，其他字段有差异时停止；完整流程新增成功保留旧容器、登录未确认时回滚、/info 不满足或引擎丢键/返回 true 时原容器不被停止。
- 传输分片按原方法重新生成（先验证同一方法能逐字节重建上一版分片），由 8 块变为 9 块，各块小于 2000 字符。
- 说明第 5 条改为双向规则并注明上一版限制已更正；清单哈希更新。

## Experiments, Tests, and Performance Results

- `python3 -I -B docs/acceptance/marketclaw-handoff-20261203/current-repair/test_fix_suite_secret.py`：102 项全部通过（比较规则 65、完整流程 34、语法 1、分片与说明一致性 2）。上一版候选 `16404f5` 的 43 项中 42 项原名保留，1 项（原 null→新 false 一律停止）按更正改为有条件放行并拆成多条停止用例。
- 原“启动后持续 false 也成功”的用例改为必须回滚；新增：创建后检查时候选已在运行或状态缺失不能使用例外、终检时变回 false 回滚、`complete.json` 只在现场输入确认之后写入（确认前不存在；回车、大小写不符、其他输入、空输入均不写并回滚）。
- 加 CgroupVersion 条件前的 64 项版本换用上一版脚本时 5 项不通过（3 项原 null→新 false 行为、2 项哈希）；80 项版本未再对上一版重跑。
- 编写本修复时（提交 `b57b1e1`、`61c09bf`）本机没有 Docker，当时没有 29.7.2 的实测结果。现状：精确版本的非生产实验（[Actions 运行 47084296048](https://github.com/yfccccc/qiweimarket/actions/runs/47084296048)，由另一份隔离工程完成，本记录按其报告转述，编写者未重跑）：Docker 29.7.2 / API 1.55 / `6a43e3d`，cgroup v2，`/info.OomKillDisable` 为 false；两轮，创建请求分别传 null、传 false、不传，三种写法结果相同：创建后读回显式 false，启动后读回显式 null。与现场的差别：实验环境 cgroup 驱动是 cgroupfs，现场是 systemd，所以这不是生产观察，生产新容器的值仍然未知。
- 按上述生命周期补了入口回归（脚本字节未改）：原 null → 创建后 false → 启动后 null → 健康验证 → 登录确认，断言创建后检查时原容器仍在运行、例外只在创建后用了一次、原容器按原逻辑改名保留且其字段未被改写；另有登录未确认时回滚、启动后读回 true 时回滚两条。

## Success or Failure Analysis

离线结果符合预期。能否在生产通过，取决于生产新容器的实际读回值，这一点尚无观测。

## Current Conclusion

- 本地候选可供评审，不是生产结论。
- 评估过用不同的创建请求让新容器读回 null 以取消等价规则：脚本已是原样传回 null；本地真实引擎（Docker Desktop 29.4.3）上传 null、传 false、不传读回都是 false，无法做到，故保留等价规则。精确版本实验也显示三种写法创建后都是 false。

## Known Risks and Open Items

- 生产新容器读回值未知（非生产精确版本实验为创建后 false、启动后 null，驱动与现场不同）。创建后读回 null 直接通过；读回 false 且 /info.OomKillDisable 为 false、CgroupVersion 为 "2" 通过；其他情况在停旧容器之前停止。启动后和终检各再比较一次，必须与原值相同，仍为 false 也回滚。
- Moby 源码依据为联网读取所得（master 与 `docker-v29.7.2` 标签的 `daemon/daemon_unix.go`），未逐行本地复核，两段处理的先后顺序未核实。
- 发布评审、门禁登记与三方放行均未完成。

## Rollback Conditions and Procedure

本次只改本地分支上的文件。放弃时不使用本分支即可；上一版候选 `16404f5` 原样保留。脚本自身的回滚行为未改。

## Related Versions

- [SUITE_SECRET_REPAIR_CANDIDATE_20261203](2026-12-03-suite-secret-repair-candidate.md)：上一版候选，本次更正其方向限制。

## Historical Records Actually Read

- `2026-12-03-suite-secret-repair-candidate.md`，以及交接说明 `docs/acceptance/marketclaw-handoff-20261203/README.md`。

## Historical Context Impact on Decisions

沿用上一版的做法：区分缺键与显式 null、按 JSON 类型严格比较、宿主能力必须明确为 false；只把方向限制按现场证据放开。

## Evidence

- `docs/acceptance/marketclaw-handoff-20261203/current-repair/fix-suite-secret.py` — SHA-256 `a1ba0400212631b36c216ede07292e22dd6b3f886eaf9a878be7087ae3574d10`
- `docs/acceptance/marketclaw-handoff-20261203/current-repair/fix-suite-secret-commands.md` — SHA-256 `87043e04e37e570cc01fdbb90bbbd8ef0221cbb301b3529a442009daf083e08f`
- `docs/acceptance/marketclaw-handoff-20261203/current-repair/test_fix_suite_secret.py` — 102 项离线测试

## Index Update

已在 `docs/version-history/INDEX.md` 顶部登记。
