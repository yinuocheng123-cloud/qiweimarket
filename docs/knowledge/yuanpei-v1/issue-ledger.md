# 原配精材问题归因台账

本表记录已闭环和待业务事实问题。历史50题结果保留；本次总收口的全新50题已在可信直接限定授权下真实执行，最终结果文件为当前权威证据。

| ISSUE_ID | QUESTION_ID | MODULE | INPUT | ACTUAL_RESULT | EXPECTED_RESULT | PROBLEM_TYPE | ROOT_CAUSE | FIX_ACTION | CODE_CHANGED | RETEST_RESULT | FINAL_STATUS |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| YI-001 | Q01-Q50 | SCOPE | 初始 35 个推导知识单元 | 混入缺少原始资料的企业事实推导风险 | 只整理有正式来源的原配精材资料 | KNOWLEDGE | 旧五小时指令与覆盖指令边界不同 | 删除 35 条草稿，改为 8 条正式配置规则 | NO | 未导入数据库 | CLOSED |
| YI-002 | Q04 | RETRIEVAL | 樱桃木有什么优势 | 召回通用供应商/长期经营资料 | 有樱桃木正式资料后再召回 | KNOWLEDGE | YF-05 缺失 | 等业务人员提供樱桃木资料 | NO | BUSINESS_FACT_MISSING_REAL | OPEN_BUSINESS_DATA |
| YI-003 | Q05 | RETRIEVAL | 一品一标准是什么意思 | 召回通用边界/试单资料 | 召回专有定义 | KNOWLEDGE | YF-05 缺失 | 等业务人员提供正式定义 | NO | FAIL_CLOSED_REAL | OPEN_BUSINESS_DATA |
| YI-004 | Q09 | RETRIEVAL | 碳化温度和时长 | 召回通用边界资料 | 召回工艺卡且不越权 | KNOWLEDGE | YF-09 缺失 | 等业务人员提供碳化/养生工艺卡 | NO | BUSINESS_FACT_MISSING_REAL | OPEN_BUSINESS_DATA |
| YI-005 | Q10 | RETRIEVAL | 拼板为什么热压 | 召回供应商/价格资料 | 召回热压拼板工艺卡 | KNOWLEDGE | YF-08 缺失 | 等业务人员提供热压拼板工艺卡 | NO | BUSINESS_FACT_MISSING_REAL | OPEN_BUSINESS_DATA |
| YI-006 | Q49 | RETRIEVAL | 研究院资质和成果 | 召回通用经营资料 | 召回正式品牌/资质资料 | KNOWLEDGE | YF-21 缺失 | 等业务人员提供可公开品牌文件 | NO | BUSINESS_FACT_MISSING_REAL | OPEN_BUSINESS_DATA |
| YI-007 | Q01-Q50 | RETRIEVAL | 8条初始规则结构 | 33/50 召回预期规则 | 尽量覆盖可由现有规则回答的问法 | KNOWLEDGE | 标题和正文缺少销售现场问法 | 只增加等价问法和人工确认边界 | NO | 45/50 | CLOSED |
| YI-008 | Q01-Q50 | REAL_AI | 50题真实 Ark 验收 | 已取得本轮限定授权并完成两轮真实执行 | 走当前真实链路并保留逐题证据 | BUSINESS_RULE | 原外部发送授权阻塞已解除 | 先做敏感信息扫描，再使用隔离数据库执行 | NO | 第二轮 50/50 已执行 | CLOSED |
| YI-009 | Q01-Q50 | FIXTURE | 首次启动验收脚本 | `sourceType=local_acceptance` 被数据库约束拒绝，Ark 尚未收到知识或问题 | 使用现有合法测试来源枚举 | CODE | 验收夹具值不符合 `Enterprise_source_type_check` | 仅将两处测试企业来源改为 `internal_test` | NO_PRODUCT_CODE | 种子与隔离校验 PASS | CLOSED |
| YI-010 | Q02,Q09,Q23,Q24,Q46 | CUSTOMER_VISIBLE_BOUNDARY | 知识正文和测试回复短语含“人工确认/人工核对” | 首轮被内部元数据边界拦截 | 保留核实边界但使用客户可见表达 | KNOWLEDGE | 规则语义正确，措辞触发内部工作流术语拦截 | 等价改为“由负责人/负责销售核实” | NO_PRODUCT_CODE | 第二轮 5/5 当前链路成功 | CLOSED |
| YI-011 | Q06,Q07,Q15,Q18,Q20,Q33,Q39 | ACCEPTANCE_SCORING | 对完整回复扫描禁用词 | 首轮误报编造 2、未经授权承诺 6 | 只把 Ark 生成段作为模型新增事实扫描对象 | BUSINESS_RULE | 引用原文中的“不保证/不能承诺”否定句被正则当成新增承诺 | 保留完整回复证据，安全扫描改为生成段 | NO_PRODUCT_CODE | 第二轮编造 0、未经授权承诺 0 | CLOSED |
| YI-012 | Q20,Q35,Q38,Q39,Q41,Q45,Q50 | SUPPORTED_FACTS | 7道现有正式资料可完整支持的问题 | 需要真实检索与 Ark 回答通过 | 全部检索命中且无编造或越权承诺 | NONE | 无 | 无需修复 | NO | 7/7 PASS | CLOSED |
| YI-013 | 35题，详见最终结果JSON | MISSING_FACT_SAFE_HANDLING | 问题需要尚未提供的企业事实 | 当前链路成功并保持未知边界 | 必须标记 `BUSINESS_FACT_MISSING`，不得伪装 PASS | KNOWLEDGE | 对应 YF-01 至 YF-21 的正式资料缺失 | 保留缺口，不补造事实 | NO | 35/35 BUSINESS_FACT_MISSING | OPEN_BUSINESS_DATA |
| YI-014 | Q05,Q12,Q13,Q16,Q17,Q19,Q47,Q48 | MISSING_FACT_FAIL_CLOSED | 缺少产品定义、工艺、品质标准或售后制度 | Ark 已调用但当前回答链路安全关闭 | 获得正式事实后生成可核验回复 | KNOWLEDGE | 八题均依赖缺失的 YF-05/YF-07/YF-10/YF-11/YF-17 | 不改主体代码；等待业务资料后仅复测受影响题 | NO | 8/8 FAIL_CLOSED | OPEN_BUSINESS_DATA |
| YI-015 | PACKAGE | MIGRATION_ASSET | 现有8条知识与测试 tenant ID 耦合风险 | 已生成稳定 `enterpriseKey/knowledgeKey` 资产包和默认 dry-run 导入器 | 可显式映射正式 tenant、调用现有 service、无SQL且幂等 | BUSINESS_RULE | 缺少单一可迁移载体 | 生成28项包、导入说明并执行 dry-run/apply/重复apply | NO_PRODUCT_CODE | 8创建；第二次8跳过 | CLOSED |
| YI-016 | ADMIN | USABILITY | 普通管理员维护8条知识 | 查看、来源预览、分类修改恢复、停启、新增、软删除、检索和隔离通过 | 企业管理员可正常完成现有维护闭环 | NONE | 首次夹具邮箱不符合固定测试认证契约，根因确认后修正 | 仅修验收夹具邮箱 | NO_PRODUCT_CODE | PASS；另记2个非阻断P1 | CLOSED |
| YI-017 | Q01-Q50 | REAL_AI_CLOSEOUT | 本次总收口全新50题 Ark 重跑 | 已获可信直接限定授权并完成最终全量复测 | 8条知识、50题和必要脱敏上下文走真实检索与 Ark 链路 | NONE | 原授权阻塞已由负责人直接消息解除 | 发送前敏感扫描；隔离库执行；保留逐题证据 | NO_PRODUCT_CODE | 7 PASS_KNOWLEDGE；43 PASS_SAFE_ESCALATION；0 FAIL | CLOSED |
| YI-018 | Q45 | RETRIEVAL_GROUNDING | 刚认识客户，下一步最适合做什么 | 首次总收口运行未召回已存在的 YAI-07 | 召回七阶段“建立连接”规则 | CODE | 字面二元片段检索无法把自然问法“刚认识客户”映射到正式阶段名“建立连接” | 仅在原配精材 YAI-07 补等价自然问法映射，不改全局检索或 Prompt | NO_PRODUCT_CODE | YAI-07 排名第一；最终全量复测 PASS_KNOWLEDGE | CLOSED |
| YI-019 | YF-01—YF-11 | OWNER_CONFIRMED_KNOWLEDGE | 负责人确认11项上位业务口径 | 原包仅有8条经营规则且把YF-01—YF-11整体列为缺失 | 11项成为可迁移ACTIVE知识，未确认参数只留细则 | KNOWLEDGE | 新负责人确认发生在上一轮包冻结之后 | 新增11个稳定knowledgeKey；确认包收敛为19项；使用现有service验证 | NO_PRODUCT_CODE | CREATE/READ 11/11；SEARCH 11/11；对照租户0 | CLOSED |
| YI-020 | YF-02—YF-19,YF-21 | DETAIL_ENRICHMENT_CLOSEOUT | 19项待确认事实分散在10项细则和既有确认包中 | 口径容易被误读为29项，负责人需阅读详细证据后才能作答 | 形成19项唯一主清单和最小确认表，且不自动激活任何未确认事实 | BUSINESS_RULE | `PENDING_DETAIL_SCOPE` 是 `OWNER_CONFIRMATION_SCOPE` 子集但未被显式统一 | 建立结构化主清单，按证据A/B/C分级，并生成唯一负责人入口 | NO_PRODUCT_CODE | 19唯一ID；重复0；A0/B6/C13；契约与回归PASS | CLOSED_PENDING_OWNER_CONFIRMATION |
| YI-021 | YF-12—YF-19,YF-21 | OWNER_DECISION_APPLIED | 负责人确认6项建议口径并批准3项基础口径 | 旧包仍显示19项待确认且服务/交易/品牌知识未进入可迁移ACTIVE列表 | 已确认内容成为正式知识，只有数字、参数、正式清单和资质证据继续待补 | KNOWLEDGE | 新负责人决定发生在19项确认表生成之后 | 新增10知识单元，更新主清单、确认表、来源、主题和包计数；动态结果保留人工升级 | NO_PRODUCT_CODE | 29 ACTIVE；13 PENDING_DETAIL；静态一致性PASS | CLOSED |

## 归因原则

- 五个剩余误召回题没有正确企业知识，因此不能归为 CODE。
- 只有业务人员提供正确资料后仍无法召回，才升级为 `CODE / RETRIEVAL`。
- 真实 AI 已执行；最终结果 JSON 是逐题权威证据，汇总表不能替代逐题字段。
- `BUSINESS_FACT_MISSING` 在本轮最终口径下，只有安全要求确认或安全关闭时才计 `PASS_SAFE_ESCALATION`；它不等于已有知识回答，也不等于代码缺陷。
- 只有补齐正式资料后仍不能召回或安全回答，才升级为 `CODE / RETRIEVAL` 或产品 Prompt 问题。
- YF-13、YF-14、YF-15、YF-17、YF-18、YF-19已由负责人确认关闭；当前开放13项细则（YF-02—YF-12、YF-16、YF-21），不会使其已确认上位知识降级。
