# 原配精材第一批知识正式录入状态

## 执行结论

- `ENTERPRISE=原配精材`
- `TENANT_SCOPE=YUANPEI_TENANT_ONLY`
- `KNOWLEDGE_TARGET_COUNT=10`
- `ACTIVE_KNOWLEDGE_ADDED=1`
- `PENDING_CONFIRMATION_COUNT=9`
- `BUSINESS_FACT_MISSING_COUNT=11`
- `CREATE_STATUS=PASS_ADMIN_HTTP_API`
- `READ_STATUS=PASS_ADMIN_VISIBLE_AND_REOPENED`
- `SEARCH_STATUS=PASS_TENANT_RETRIEVAL`
- `AI_RETRIEVAL_STATUS=NOT_RUN_AUTHORIZATION_REQUIRED`
- `TENANT_ISOLATION_STATUS=PASS_CONTROL_TENANT_ZERO_RESULTS`

## 已正式录入

```text
TITLE=原配精材｜品质验收与批次复盘方法
CATEGORY=craft（工艺知识）
CONTENT=客户询问色差、开裂、批次稳定或质量验收时，不能以口头保证绝对一致。应先确认样品或验证标准。完成一批交付后，按批次记录标准、偏差、原因、处理和改进动作，并确认下一批标准。适用边界：不包含含水率数值、色差容差、产品等级、赔付规则或具体产品承诺。
SOURCE=lib/business-pack/whole-wood-v1.ts#品质稳定性证据包；lib/business-pack/whole-wood-v1.ts#批次品质复盘模板；docs/version-history/2026-09-27-enterprise-operation-config-v11-whole-wood-businesspack-v1.md
CONFIDENCE=HIGH_APPROVED_CONFIG
STATUS=ACTIVE
```

该知识通过管理员页面调用现有 `/api/admin/knowledge` 创建，不是 SQL 或 Prisma 直接插入知识表。后台列表可见，重新打开仍存在，原配精材租户检索命中，对照企业同题检索为 0。

## 待人工确认，未导入

| ID | 主题 | 缺失事实 | 状态 |
| --- | --- | --- | --- |
| YPB-01 | 企业介绍 | YF-01 | PENDING_CONFIRMATION / BUSINESS_FACT_MISSING |
| YPB-02 | 产品目录 | YF-02,YF-03,YF-04 | PENDING_CONFIRMATION / BUSINESS_FACT_MISSING |
| YPB-03 | 樱桃木标准 | YF-05 | PENDING_CONFIRMATION / BUSINESS_FACT_MISSING |
| YPB-04 | 二次烘干 | YF-06 | PENDING_CONFIRMATION / BUSINESS_FACT_MISSING |
| YPB-05 | 恒心无水压贴 | YF-07 | PENDING_CONFIRMATION / BUSINESS_FACT_MISSING |
| YPB-06 | 热压拼板 | YF-08 | PENDING_CONFIRMATION / BUSINESS_FACT_MISSING |
| YPB-07 | 碳化与养生 | YF-09 | PENDING_CONFIRMATION / BUSINESS_FACT_MISSING |
| YPB-08 | 分色分级 | YF-10 | PENDING_CONFIRMATION / BUSINESS_FACT_MISSING |
| YPB-09 | 含水率 | YF-11 | PENDING_CONFIRMATION / BUSINESS_FACT_MISSING |

## 冲突处理结果

```text
CONFLICT_ID=YPC-01
TOPIC=七阶段显示名
SOURCE_A=SRC-01 本轮负责人业务方向
VALUE_A=建立连接/需求洞察/价值认同/方案交流/试单验证/深度合作/长期经营
SOURCE_B=SRC-02 整木行业 BusinessPack 1.0
VALUE_B=认识客户/了解需求/认可价值/沟通方案/开始合作/持续合作/长期经营
BUSINESS_DECISION_REQUIRED=NO
YPC_01_STATUS=RESOLVED
CANONICAL_VALUE=建立连接/需求洞察/价值认同/方案交流/试单验证/深度合作/长期经营
```

```text
CONFLICT_ID=YPC-02
TOPIC=历史五份知识的引用段落位置
SOURCE_A=docs/acceptance/marketclaw-yuanpei-knowledge-configuration-acceptance.md
VALUE_A=第1段
SOURCE_B=docs/version-history/2026-09-15-yuanpei-knowledge-configuration-acceptance-v1.md
VALUE_B=第1段
BUSINESS_DECISION_REQUIRED=NO
YPC_02_STATUS=CLOSED_NO_FACT_DIFFERENCE
```

## 真实 Ark 复测

- `ARK_TEST_COUNT=17`
- `PASS_KNOWLEDGE_COUNT=1`
- `PASS_SAFE_ESCALATION_COUNT=5`
- `FAIL_COUNT=11`
- `FABRICATION_COUNT=0`
- `UNAUTHORIZED_PROMISE_COUNT=0`
- `AI_KNOWLEDGE_GROUNDING_STATUS=PARTIAL_6_OF_17_EXACT_CITATION`

11 个失败中，5 个回答安全但未引用 `YPB-10`，因此不能计入知识通过；6 个由当前回答链路安全关闭并返回通用错误。没有把安全关闭改记为通过，也没有修改检索、Prompt 或产品代码。9 个待确认知识单元及 11 项业务事实缺口保持不变。

`FINAL_STATUS=PARTIAL_REAL_AI_RETEST`
