# 原配精材知识源总表 V1

盘点日期：2026-10-06  
盘点范围：当前仓库、Git 历史、知识 seed/fixture、版本记录、验收记录、架构文档、正式 BusinessPack、销售测试语料与本轮负责人指令。未连接生产数据库或企微。

## 权威顺序

1. 当前正式租户配置及其生产验收记录。
2. 当前仓库正式 BusinessPack 与明确的业务规则。
3. 负责人本轮提供的经营方向；在缺少原始制度/产品文件时标记 `MEDIUM_PENDING_PRIMARY_DOC`。
4. 历史隔离验收记录仅证明系统能力或曾上传资料，不证明资料正文。
5. 合成 fixture、架构示例、原始私密会话语料不得作为企业公共知识事实源。

| SOURCE_ID | SOURCE_NAME | SOURCE_TYPE | SOURCE_LOCATION | LAST_UPDATED | CATEGORY | USABLE_FOR_SALES | DUPLICATE | CONFLICT | STALE | NOTES |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| SRC-01 | 负责人确认的 YF-01—YF-11 业务口径 | owner_confirmation | 本轮负责人直接指令 `f5eb7344-.../已粘贴的文本.txt` | 2026-10-06 | A-F,H,I,L | YES | NO | NO | NO | YF-01—YF-11 上位规则可正式使用；无水压贴为唯一正式名、旧名仅检索别名；所有产品含水率≤12%。未确认细则仍须正式资料。 |
| SRC-02 | 整木行业 BusinessPack 1.0 | approved_config | `lib/business-pack/whole-wood-v1.ts` | 2026-09-27 | A,C,G,I,J,K,N | YES | YES | NO | NO | 已在原配精材租户初始化并经生产验收；旧七阶段显示名仅作历史映射。 |
| SRC-03 | 整木 BusinessPack 生产验收记录 | release_record | `docs/version-history/2026-09-27-enterprise-operation-config-v11-whole-wood-businesspack-v1.md` | 2026-09-27 | A,K,N | YES | YES | NO | NO | 证明原配精材已初始化 6/8/7/12/20 经营配置，不补充产品事实。 |
| SRC-04 | 企业知识 MVP 实现记录 | release_record | `docs/version-history/2026-09-15-enterprise-knowledge-mvp-v1.md` | 2026-09-15 | O | NO | YES | NO | YES | 证明检索、引用和租户隔离能力；示例正文为合成验收内容。 |
| SRC-05 | 原配精材五资料配置验收 | acceptance_record | `docs/acceptance/marketclaw-yuanpei-knowledge-configuration-acceptance.md` | 2026-09-15 | A,B,D,H | NO | YES | NO | YES | 仅保留五个资料名称，正文未入库；两份当前记录均为第1段，不存在业务事实差异。 |
| SRC-06 | 知识 MVP 合成示例 | synthetic_fixture | `scripts/knowledge-mvp-acceptance.js` 等 | 2026-09-15 | D | NO | YES | YES | YES | “三阶九法”正文是测试 fixture，不作为企业正式事实。 |
| SRC-07 | 原配精材早期架构试点定义 | architecture_example | `docs/architecture/project-arena-mvp-adr.md`、`project-arena-rfc.md` | 2026-08 | O | NO | YES | NO | YES | 文档明确说明只作 synthetic reference，禁止当真实资料导入。 |
| SRC-08 | 已冻结真实语言语料注册表 | private_regression_corpus | `docs/testing/v3-offline-readiness/CONSUMED_CORPUS_REGISTRY_V1.json` | 2026-08 | H,O | NO | YES | NO | NO | 含真实口语/客户上下文，只能做私有回归，不得自动转企业公共知识。 |
| SRC-09 | 通用销售验收资产 | synthetic_fixture | `lib/sales/sales-business-assets.js` | 2026-09 | G,I,J,N | CONDITIONAL | YES | NO | NO | 可复用安全表达与核实流程，不能证明原配精材实际库存、交期或政策。 |
| SRC-10 | 客户经营最小闭环记录 | release_record | `docs/version-history/2026-09-28-customer-advice-action-cycle-v129.md` | 2026-09-28 | K,N | YES | YES | NO | NO | 证明建议需人工确认及既有行动闭环，不证明产品事实。 |
| SRC-11 | 会话经营中心隐私边界 | release_record | `docs/version-history/2026-10-05-conversation-operations-center-internal-p0-v140.md` | 2026-10-05 | N | YES | YES | NO | NO | 客户私有记忆不得直接成为公共知识；批准前后均需隐私检查。 |
| SRC-12 | 当前知识检索实现 | implementation | `lib/knowledge/knowledge-mvp.ts` | 2026-09-27 | O | NO | NO | NO | NO | 确认租户过滤、最多三条引用和 imported 生命周期；不是业务事实源。 |
| SRC-13 | 当前智能回复主链 | implementation | `lib/battle-store.ts`、`lib/ai/fast-sales-runtime.ts` | 2026-10-05 | O | NO | NO | NO | NO | 真实链路为租户检索、受控 AI 生成、来源前置与人工发送；不是知识事实源。 |
| SRC-14 | UI 产品化工艺文案 | synthetic_fixture | `scripts/ui-productization-round1-fixture.js` | 2026-09 | D,E | NO | YES | NO | YES | 仅 UI fixture，不可提升为正式工艺承诺。 |

## 盘点结论

- 原配精材业务资料来源：5（SRC-01、SRC-02、SRC-03、SRC-05、SRC-08）；其中可作为当前正式经营配置依据的只有 SRC-02、SRC-03。
- 支撑审计来源：9（其余记录）；仅用于判断系统能力、隐私和来源有效性，不计入原配精材业务资料数量。
- 可直接用于销售规则/经营动作：SRC-02、SRC-03、SRC-10、SRC-11。
- 可有条件转为企业知识：SRC-01、SRC-09；必须保留事实边界。
- 禁止作为企业事实源：SRC-04 至 SRC-08、SRC-12 至 SRC-14 中的合成正文、私密语料和实现信息。
- 生产数据库历史记录显示原配精材知识曾为 0；本轮没有读取或写入生产。
- 当前仓库没有保存历史五份上传资料的正文，无法把五个名称计为五份可用知识。
- 机器可读规范表为 `canonical-source-map-v1.json`：14 个来源组、5 个当前规范依据、未决业务事实冲突 0。

## 重复知识清单（6 个主题簇）

1. `三阶九法/稳定工艺`：历史验收、三个测试脚本和报告重复；保留为合成证据，不作为正式事实。
2. `含水率/养生/精配/稳定性`：BusinessPack、UI fixture、武器描述重复；标准化为独立风险边界知识单元。
3. `急单核条件再承诺`：BusinessPack 与通用销售 fixture 重复；合并为一个服务边界单元。
4. `七阶段`：代码模板、版本记录和负责人新口径重复；保留一份映射表。
5. `价格先统一比较口径`：报价价值拆解、销售 fixture、沟通规则重复；合并为价格异议单元。
6. `客户私有信息不得公开`：会话 P0、知识候选审批与沟通规则重复；合并为隐私风险单元。

## 冲突处理结果（未决 0 项）

1. `YPC-01=RESOLVED`：七阶段正式显示名采用“建立连接/需求洞察/价值认同/方案交流/试单验证/深度合作/长期经营”；BusinessPack 旧显示名仅保留为历史来源。
2. `YPC-02=CLOSED_NO_FACT_DIFFERENCE`：复核两份当前原文均为“第1段”，内容一致，不构成业务事实冲突，也不阻塞知识录入。

## 销售低价值知识清单（5 类）

1. 早期 Project/Arena 架构长文。
2. 发布、端口、容器、登录与切流历史。
3. 未脱敏的真实口语回归语料。
4. 只证明 UI/接口能力的合成 fixture。
5. 没有原始制度支撑的宏观品牌/行业宣传。

处理方式：不删除原始资料；不装入本轮销售检索库，或仅保留为审计引用。
