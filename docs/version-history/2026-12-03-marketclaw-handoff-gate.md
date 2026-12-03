# MARKETCLAW_HANDOFF_GATE_20261203

## Metadata

- Version ID: `MARKETCLAW_HANDOFF_GATE_20261203`
- Date: `2026-12-03`（Asia/Shanghai）
- Status: `IN_PROGRESS` — 仅为评审分支上的登记补丁，供维护者复核；未获任何批准，不构成发布许可。初版 `4b7216e` 由所有者在 fork 实跑；本记录下方“三方评审收尾”是其后的增量提交，本机未在 GitHub 运行。
- Modules: `.github/workflows/v1-release-gate.yml`、`.github/workflows/v1-ci.yml`（初版只动 shared-host release chain；收尾后九个作业）、`scripts/marketclaw-handoff-gate-scope.{json,js,test.js}`、`scripts/marketclaw-handoff-gate-fetch.sh`、`scripts/rc8-shared-host-gate.js`、`scripts/security-patch-contract.test.js`、`scripts/oauth-diagnostics-release-scope.test.js`（一行）。
- Baseline commit/tag/release: 门禁分支 `codex/marketclaw-handoff-gate` 自 `45d3cd7dc0e59e42dc6fcaf2b072e8d36fc8fb4f`（`codex/oauth-diagnostics-gate-5ed1512` 顶端）创建；生产基线 `v1.4.40 / 5e21061809d6fa3991da13aae4f3cab24c148a9f`。
- Result commit/PR/release: `PENDING`

## Objective

让现有正式 Release Gate 与 CI 的 shared-host release chain 能对同镜像运维修复候选 `96a23c50d3012b5282e0179e82ccd636c7bc7a9b` 跑“已审精确范围 + 原有全部检查”，而不改候选、不改应用与部署资产、不影响已登记的其他分支。

## Baseline Before Change

- 候选相对生产基线只改 `docs/` 下 47 个文件（46 个新增、1 个修改即版本索引），其中 43 个来自交接提交 `9b866e785aa7dc347ec6de4dc974166c8bd024d2`，其后 5 个修复提交只动 8 个文件。应用、镜像、依赖、部署、门禁脚本与工作流与生产逐字节相同。
- 上游与 fork 均没有适用于本次同镜像维修的门禁登记（2026-12-03 只读列出两处远端分支核对）。候选分支在现有工作流下会落到默认的历史范围 `v1.4.32-unified-entry-test`，范围检查必然不通过。
- 交接提交归档了 5 个工作区 TypeScript 副本。生产 `tsconfig.json` 的 `include` 含 `**/*.ts`，所以候选上的类型检查与构建会把它们编进去并失败（本机实测 10 个错误，全部位于这 5 个文件中的 3 个）。

## Changes

- 沿用 `2026-12-01-oauth-independent-release-gate` 的做法：门禁策略与候选分开检出，候选保持不可变。手动触发只接受分支 `codex/marketclaw-handoff-gate`、完整候选 SHA。（初版把“谁能运行”和“候选从哪来”都写成 fork，已在下方收尾中拆开。）
- `scripts/marketclaw-handoff-gate-scope.json` 是评审过的固定名单，不由门禁在运行时生成：生产基线、交接基线、候选、6 个提交的单亲链、47 个精确文件及状态、两段内容摘要（交接基线 43 个文件、候选 47 个文件，按“状态+对象号+路径”计算）、生产根目录除 `docs` 外全部条目的对象号（应用、镜像、依赖、部署、门禁输入）、修复脚本与分片的 SHA-256、回归数 102。
- `scripts/marketclaw-handoff-gate-scope.js`：校验上述全部内容与工作区洁净；`--regression` 运行候选自带的修复回归并要求恰好 102 项、无跳过；另有两个只作用于门禁工作区的类型检查步骤（见下）。
- `rc8-shared-host-gate.js` 与 `security-patch-contract.test.js`：新增 `--handoff-candidate-root`。先核对登记版本和精确范围，通过后才替换三处历史文件集比较；其余检查不变。依赖契约要求候选的 `package.json` 与锁文件等于生产。
- `v1-release-gate.yml`：新增 `GATE_HANDOFF` 与版本标识 `v1.4.40-marketclaw-handoff-maintenance`；新增 5 个仅在该标志下执行的策略步骤；原有步骤一个不少、顺序不变；原配精材回调与 RSA 检查在本模式同样执行。
- `v1-ci.yml`：只动 shared-host release chain 作业。门禁分支手动触发时，把固定候选检出到 `handoff-candidate/`，范围、102 项回归、RC8 及该作业其余 5 项检查都在候选目录执行；其他分支与 PR 的行为不变。
- `oauth-diagnostics-release-scope.test.js`：在一处测试上下文补一个变量，使原测试继续覆盖三处历史比较。

### 五个归档 TypeScript 文件的处理

- 没有把 `1f5153d` 的 `tsconfig.json` 修改并入候选或作为“生产应用未变”的依据：`tsconfig.json` 属于固定应用输入（`scripts/wecom-p0-release-scope.js` 的固定应用比较清单、镜像构建上下文），并入后候选与生产不再逐字节相同，且候选本身不可变。登记脚本对这种并入会直接拒绝。
- 采用的最小方案：门禁在类型检查前，把与 `1f5153d` 完全相同的一行排除（对象号 `342a1c13…`）写入**门禁工作区**的 `tsconfig.json`，在镜像构建前恢复为生产字节；恢复只接受“原文件 + 这一行排除（可再加 Next 的 auth-mode 生成项）”，其他任何改动都拒绝且不写入。`docs` 已在 `.dockerignore` 中，镜像构建输入与生产相同。RC8 在写入之前运行，最终检查要求工作区完全洁净。
- 这只是让门禁能对固定生产应用做类型检查与构建，不是新的应用事实。

## 三方评审收尾（在 `4b7216e` 上的增量提交）

初版的问题：只登记 fork，上游仓库运行反而被拒；CI 除 shared-host 外八个作业检出的是策略提交而不是候选；加了排除后的类型检查与构建容易被当成原生结果；两处空 SHA 负例在 bash 3.2 上不退出；干净的候选检出里没有 `1f5153d` 对象。

- **拆开两件事。** `policyRun`（谁能运行策略）只列两个仓库：`yfccccc/qiweimarket` 标为 `FORK_REHEARSAL`，`yinuocheng123-cloud/qiweimarket` 标为 `UPSTREAM_REQUIRES_INDEPENDENT_MAINTAINER_REVIEW_OF_POLICY_SHA`；还要求手动触发、门禁分支、且策略检出就是工作流提交本身、已跟踪文件无改动。`candidateSource`（候选从哪来）对所有运行都相同：固定仓库 `https://github.com/yinuocheng123-cloud/qiweimarket.git`、固定引用 `refs/pull/121/head`、固定 SHA `96a23c5…`。上游维护者无需先复制任何私人分支。
- **显式拉取。** 新增 `scripts/marketclaw-handoff-gate-fetch.sh`：不带凭证，从固定地址拉固定引用到本地专用引用 `refs/handoff-gate/candidate`，核对 SHA、检出、再核对 HEAD 与洁净。PR 有新推送、引用消失、指向旧提交都拒绝。登记脚本只认这个专用引用，同名分支不算数。常量与登记文件由测试逐项对齐。
- **九个作业都验证候选。** `v1-ci.yml` 在门禁分支手动触发时：八个作业在自身检出之后立刻原地换成候选（策略脚本先复制到临时目录再执行），之后的命令一条不改；shared-host 作业保留策略检出，把候选拉到旁边。安全扫描保持 `fetch-depth: 0`，在候选就位之后运行，扫描动作、版本固定与设置不变。构建身份改用候选 SHA 与本次版本标识。原生类型检查与构建用候选自己的 `tsconfig.json`，预期失败并如实显示，没有排除、没有容错；独立修复已作为上游 PR 122 提出。
- **附加验证不冒称原生。** Release Gate 里加排除后的类型检查与构建，步骤名与运行摘要都写明是“使用 PR 122 `tsconfig.json` 字节的附加验证，不是候选的原生结果”。排除前先从固定引用 `refs/pull/122/head` 拉取并核对：提交为 `1f5153d…`、直接位于交接基线之上、只改 `tsconfig.json`、文件对象号等于登记值。恢复生产字节后的镜像构建单独记录（工作区为未改动的候选、镜像号写入运行摘要）。
- **bash 3.2。** 守卫里两处 `[[ … ]]` 补上显式 `|| exit 1`；新增的命令行与拉取脚本全部自带失败退出，不依赖 `set -e`，拉取脚本不使用 `[[ ]]`。原有 OAuth 正例保持通过。
- 其他分支与 PR：八个作业去掉新增的那一步后与 `45d3cd7` 逐字节相同；Release Gate 原有步骤不减不乱序。

## Experiments, Tests, and Performance Results

收尾提交（本机 Linux、bash 5.2、Node 24；无 Docker、无 PostgreSQL、无 bash 3.2）：

- `node --test scripts/marketclaw-handoff-gate-scope.test.js`：27 组全部通过。新增覆盖：两仓策略身份的正反向（仓库、事件、分支、SHA、检出不符、文件被改）；候选来源登记的 26 种越界；PR 122 来源的四类不符；拉取脚本对真实 Git 仓库的并排、原地（含浅克隆）、PR 122 三种模式及其拒绝；九个作业逐项结构对比；守卫在关闭 errexit 时仍拒绝空 SHA。
- 先例 `oauth-diagnostics-release-scope.test.js`：在 `5ed1512` 的临时克隆上 14 组全部通过（该测试本来就要求以先例候选为候选目录）。
- 真实上游只读实测：并排拉取得到 `96a23c5…`，该干净检出里确实没有 `1f5153d` 对象；在其中以上游身份跑 27 组测试全部通过（PR 122 由固定引用现场拉取）、102 项回归通过、候选自带 `wecom-p0-release-scope.test.js` 41 项通过；加排除与恢复后工作区洁净。用工作流里的原样命令对策略的浅克隆做原地切换，HEAD 为候选、历史完整、登记校验通过。
- RC8 维修模式在该候选上通过范围校验后停在 `docker compose config`（本机无 Docker）；依赖契约因未安装依赖未重跑。两者本次只经由登记校验函数受影响。
- 未执行：两个工作流在 GitHub 上的实际运行、bash 3.2 上的实跑、gitleaks。

以下为初版 `4b7216e` 的结果：


本机（无 Docker、无 PostgreSQL）：

- `node --test scripts/marketclaw-handoff-gate-scope.test.js`：21 组全部通过。含登记自身的负向（通配符、应用路径、删除、额外来源仓库等 28 种）、错误 SHA（含 4 个被替代的修复提交与交接基线）、来源分支移动、父链改动、任一固定输入改动（含并入 `1f5153d` 的 tsconfig）、三段文件集的增删改名、任一对象内容改动、工作区不洁、回归数不是 102 或有跳过、类型排除的 13 种越界、真实候选克隆上的正反向、手动触发 9 分支 × 11 SHA × 3 仓库组合、原有分支与 PR 选择逐项对比、原有步骤不减不乱序。
- `node --test scripts/oauth-diagnostics-release-scope.test.js`（先例，改后的策略脚本）：14 组全部通过。
- 真实候选克隆（按锁文件安装依赖，不执行安装脚本）：登记校验通过；102 项回归通过；不加排除时 `tsc --noEmit` 报 10 个错误，加排除后为 0；`npm run build` 通过且 `BUILD_ID` 为候选前 12 位；恢复后工作区洁净。`npm run lint`、`test:scope-guard`、`test:build-info`、`security-residue-scan.js`、`wecom-p0-release-scope.test.js`、`test:commercial-readiness`、`ark-model-version.test.js`、依赖契约（策略副本）均通过。
- RC8 维修模式在候选上通过，先例 OAuth 模式在 `d0b58ec` 上通过；两者的 `docker compose config --quiet` 用本地替身代替，**不是**真实 Docker 校验。
- `node --test scripts/wecom-p0-release-scope.test.js` 在本策略分支自身的工作区有 1 项不通过（第 499 行，检出引用的断言）；未改动的 `45d3cd7` 上同一处同样不通过，不是本次引入。门禁里这项测试在候选目录运行，候选上 41 项全部通过。
- 未执行：两个工作流在 GitHub 上的实际运行、数据库类检查、镜像构建与 Compose 集成、gitleaks。YAML 仅做语法解析与表达式求值，`run` 块仅做 `bash -n`。

## Success or Failure Analysis

本地可执行的部分符合预期。工作流表达式（`working-directory` 中使用 `env`、嵌套检出）只在本地求值过，需以 fork 上的真实运行为准。

## Current Conclusion

- 登记补丁可供维护者复核，并可在 fork 上执行；不是正式批准，也不是生产 PASS。
- 候选 `96a23c5` 未改动；应用镜像不重建、不替换，门禁里构建的镜像只用于校验。

## Known Risks and Open Items

- CI 的 security scan 作业未改。该作业扫描历史；先例分支上已有的报警对象（如 `d8526ba` 的登记文件）仍在本分支历史中，是否处理由所有者决定。本次登记文件避免把摘要紧挨含敏感关键词的路径，但没有用 gitleaks 实测。
- 上游仓库已列入可运行名单，但这不是批准：正式使用前仍需维护者对策略提交的 SHA 做独立审核。
- PR 121 或 PR 122 一旦有新推送，对应引用即不再是登记的提交，门禁拒绝，需要重新登记。固定来源须可匿名读取。
- CI 的 typecheck 与 build 作业在候选上预期失败（五个归档副本），在 PR 122 合入并重新登记之前会一直显示为失败。
- 安全扫描在候选就位后运行，扫描范围仍包含运行仓库已拉取的全部分支历史，既有报警不受本次影响。
- 生产新容器的 OomKillDisable 实际值仍未观测；三方放行未完成。

## Rollback Conditions and Procedure

仅涉及门禁策略与工作流。放弃时不使用本分支即可；无应用或生产回滚。若新增路径影响既有分支，回退本提交。

## Related Versions

- [OAuth independent release gate](2026-12-01-oauth-independent-release-gate.md)
  - 关系：相同技术路线。
  - 原因：策略与候选分离检出、手动触发只收固定分支与完整 SHA、RC8 的独立范围参数，本次原样沿用并扩展。
- [OAuth gate historical object checkout repair](2026-12-02-oauth-gate-checkout-repair.md)
  - 关系：历史失败与修正。
  - 原因：稀疏检出导致策略历史不可读、auth-mode 测试会改 `tsconfig.json`、恢复必须放在正式构建之后镜像构建之前；本次检出不使用稀疏参数，类型排除的恢复位置与校验方式据此确定。
- [MARKETCLAW_V1440_COMMAND_GET_CORPID](2026-11-26-v1440-command-get-corpid.md)
  - 关系：现役 v1.4.40 的实际门禁登记。
  - 原因：确认生产应用与门禁提交必须分开登记，依赖以生产基线逐项核对。
- [YUANPEI_CURRENT_REPLY_GATE_20261124](2026-11-24-yuanpei-current-reply-gate.md)
  - 关系：相同问题（未登记候选被默认历史范围拒绝）。
  - 原因：新候选必须单独登记基线、固定应用和逐文件范围，不能借用旧档案。
- `SUITE_SECRET_OOM_LIVEFIX_20261203`、`SUITE_SECRET_REPAIR_CANDIDATE_20261203`（位于候选分支，不在本分支）
  - 关系：被登记的候选本身。
  - 原因：提供候选 SHA、脚本与分片哈希、102 项回归及“生产新值未观测”的边界。

## Historical Records Actually Read

本分支最近三条：`2026-12-02-oauth-gate-checkout-repair.md`、`2026-12-01-oauth-independent-release-gate.md`、`2026-11-26-v1440-command-get-corpid.md`；继续追溯 `2026-11-24-yuanpei-current-reply-gate.md`；候选分支上的两条修复记录。另读总纲与 `AGENTS.md`。

## Historical Context Impact on Decisions

- 不新建发布体系或工作流，只在现有两个工作流内增加一条受限路径（总纲“不得恢复旧发布体系”“不提前建设平台能力”）。
- 候选不可变、策略单独成提交，来自 12-01 记录。
- 不用稀疏检出、恢复步骤的位置与“只恢复精确已知改动”，来自 12-02 记录。
- 依赖与应用输入以生产基线逐字节核对，来自 11-26 记录。

## Evidence

- `scripts/marketclaw-handoff-gate-scope.json` — 登记名单。
- `scripts/marketclaw-handoff-gate-scope.test.js` — 21 组测试。
- 候选修复脚本 — SHA-256 `a1ba0400212631b36c216ede07292e22dd6b3f886eaf9a878be7087ae3574d10`。

## Index Update

已在 `docs/version-history/INDEX.md` 顶部登记。
