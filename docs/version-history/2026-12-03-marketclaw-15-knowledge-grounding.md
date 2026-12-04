# 销售分析中的知识引用与证据不足标记

**版本** `MARKETCLAW_15_KNOWLEDGE_GROUNDING_20261203`，2026-12-03，北京时间。基线 `6c8b77099f57c7b76e0a853cd5dc05ab9837d46b`。目标是让销售看到支持当前回复的企业资料，并在资料不足时保留核实提示。本次使用真实应用代码、仅回环访问的 PostgreSQL 和合成企业资料。Claude Code 实际调用 `claude-opus-5-5`，参数为 `--effort xhigh`。网页版 GPT 已批准本地知识对照验收及由业务入口复现支持的最小修复。

## 修前证据

内存和 PostgreSQL 两个既有脚本在同一个旧断言退出，均为预期 1 条引用、实际 0 条。客户问“你们原木板材为什么稳定？”，原资料只有“一阶选材、二阶稳定、三阶精配”，没有说明为什么稳定。保留原问题，新增写明分段干燥、静置调湿和减少含水率差的合成文段后，实测检索只返回该文第 2 段。对仅描述配送周期的资料，检索返回 0 条。同期 FAQ、按需会话及三档回复的 38 项定向回归全部通过。[内存验收](../../scripts/knowledge-mvp-acceptance.js) · [PostgreSQL 验收](../../scripts/knowledge-mvp-postgres-acceptance.js)

三种资料条件各使用独立的合成企业与已建档客户，同一条件下分别调用普通 V2 和规则模式，共六次。物流反例同时含有产品词和“稳定”，正文为“本批原木板材的发货时间稳定，预计每周三统一发出。”下表的三个值依次为检索条数、用户可见引用条数、`approvedSourceGap`。标记为 `true` 表示仍有证据缺口。[业务分析入口](../../lib/battle-store.ts) · [检索及引用处理](../../lib/knowledge/knowledge-mvp.ts)

| 企业资料 | 普通 V2 | 仅规则模式 |
| --- | --- | --- |
| 无资料 | 0 / 0 / true | 0 / 0 / true |
| 原木板材发货排期 | **1 / 1 / false** | 1 / 0 / true |
| 有明确因果解释的工艺文段 | 1 / 1 / false | 1 / 0 / true |

在六次调用里，三个回复各自在不同资料条件下保持原文，均建议先核实，未声称具体工艺原因。普通 V2 却把发货排期列为依据，并清除了证据缺口。这是实际出现在应用返回值中的引用错误。本次直接调用服务函数，真实企业微信 DataZone、官方授权消息与真机均待单独验收。修前六次业务输出 SHA256 为 `9129a10ce6b6635706c7678ee8e04c853790a87d767822db631ed23f78823980`。

## 候选、复验与回退

普通 V2 现在只会为仍然展示的固定工艺模板附上参与选择该模板的资料。普通核实话术没有使用搜索结果时，保留原有的依据缺口。慢速 V3 选择保留 V2 草稿时沿用同一判断。其他回复不继承旧模板的引用。此次改动位于回答与可见引用的衔接处，沿用原有检索算法、快速模型路径、规则模式和企微专区实现。最终运行时代码 SHA256 为 `5cf05daac4eff7a8918c93c9a808d370afa89ad4c839e707bd32e0f7e2f1c3a7`。

最终 PostgreSQL 业务对照增加了一组“资料没有记载尺寸稳定的原因”的反例，合计两种模式、四组资料、八次调用。物流、否定性资料及明确因果资料都能被搜到，但三档实际回复均未采用这些资料，因此可见引用均为零，依据缺口均得到保留。既有原配工艺模板的正例仍显示触发模板的资料；深度 V3 用真实回复选择器和合成模型结果验证。修前失败的同一业务用例修后通过。内存及 PostgreSQL 知识验收、39 项定向 Node 测试、知识缺口、快速销售与 V3 契约套件、20 项认证回归和 22 项 Chromium 回归均通过。完整类型检查和 Next 构建通过，构建标识为 `LJUT_n3yNYDlUlKxNWKnN`。[业务回归](../../scripts/knowledge-faq-model-input.test.js) · [脱敏对照及流程节点](../acceptance/marketclaw-15-local-20261203/knowledge-grounding-results.json)

在修前及候选构建均运行过手动业务闭环。最终候选使用同一个真实本地会话完成选客、录入、三档、人工编辑、确认跟进和三处重读。确认返回 201，数据库仅增加一条记录，未发生对外发送。跟进整理采用本地降级路径。这个问题上的三档回复仍只建议进一步核实，尚未把正确召回的工艺原因写入回复。

**原配固定模板仍有已复现的局限。** 仅提供“二次烘干的具体原理尚未记载。”时，问“二次烘干有什么用？”，修前和修后都会列出这条资料，并给出提高稳定性的固定说明。材料触发了模板，但不足以证明这一说法。该场景继续列为失败。

网页版 GPT 依据提交的差异和验证记录签收 `LOCAL_V2_CITATION_ATTRIBUTION_ACCEPTED`，范围为普通 V2 及复用相同回复的慢速 V3 引用归属。网页端未独立复跑。Opus 5.5 提出应明确“材料触发固定模板”的含义，并在展示其他草稿时阻止继承其引用；最终候选已落实两项意见。一次 Opus 实施调用在写入代码与测试后触及五小时额度，最终修订、隔离复验和构建由 Codex 完成。

只有可复现的业务退化、有同条件下通过的旧版本、并能定位到具体变更时，才考虑撤销该处修改。对目前核对的工作树和验收记录，尚未确认获准的独立非生产企微入口。真实双端验证还需要账号方确认该入口、测试企业、授权员工和可配合的联系人。

## Related Versions

- [1.5 首包](2026-12-03-marketclaw-15-first-local-package.md)记录了原知识样例 0/1，要求保留失败证据及真假机边界。
- [客户沙盘授权修复](2026-12-03-marketclaw-15-sandbox-oauth.md)给出当前本地提交和两企业认证基线，本包沿用。
- [关闭会话取消处理](2026-12-02-current-reply-abort.md)和[按需会话分析](2026-11-30-on-demand-conversation-engine.md)界定了真实企微和隔离测试的适用范围。
- [企业知识库初版](2026-09-15-enterprise-knowledge-mvp-v1.md)留有同一问题和文章的历史验收。后续[知识相关性排序](2026-10-16-knowledge-relevance-ranking.md)明确过滤偶然命中的单片段，构成保留弱证据反例的依据。

## 阶段状态

```text
UNIQUE_GOAL=让销售回复的知识引用对应实际有据的内容，资料不足时保留核实提示
DEVIATION_VALUE=0
DEVIATION_STATUS=WITHIN_SCOPE
REPOSITORY=yinuocheng123-cloud/qiweimarket
BRANCH=codex/marketclaw-15-lifecycle
BASELINE_COMMIT=6c8b77099f57c7b76e0a853cd5dc05ab9837d46b
MODIFIED_FILES=lib/battle-store.ts, scripts/knowledge-faq-model-input.test.js, scripts/knowledge-mvp-acceptance.js, scripts/knowledge-mvp-postgres-acceptance.js, docs/acceptance/marketclaw-15-local-20261203/knowledge-grounding-results.json, docs/version-history/2026-12-03-marketclaw-15-knowledge-grounding.md, docs/version-history/INDEX.md
BUILD_STATUS=PASS
TEST_STATUS=FAIL
REAL_WECOM_STATUS=BLOCKED
MOBILE_STATUS=NOT_TESTED
SECURITY_STATUS=PASS
PRODUCTION_CHANGE=NO
BLOCKER=原配固定模板仍会在否定性资料上作肯定解释；通用三档回复尚未利用因果正例；未确认非生产企微授权入口
GOAL_PROGRESS=已修复普通 V2 的虚假引用，隔离环境内同一销售会话的人工业务闭环已复验
PROGRESS_DELTA=普通 V2 物流反例由1条可见引用及无缺口恢复为0条可见引用及保留缺口；39项定向回归通过
NEXT_SINGLE_ACTION=用已确认的企业工艺材料建立固定模板的有效依据和明确否定对照，修复已有的模板误触发
```

普通 V2 的本包回归通过。整体测试字段保留 FAIL，记录上述原配固定模板反例。安全项限定为此次实测的客户与企业范围、人工确认和零对外发送。
