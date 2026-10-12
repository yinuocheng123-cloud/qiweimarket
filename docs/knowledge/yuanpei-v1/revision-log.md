# 本轮已修订事项

| REVISION_ID | LAYER | ACTION | CODE_CHANGED | RETEST_RESULT | STATUS |
| --- | --- | --- | --- | --- | --- |
| YR-01 | SCOPE | 撤回由 Codex 推导的 35 条企业知识草稿 | NO | 未进入数据库 | CLOSED |
| YR-02 | SOURCE | 建立原配精材来源权威顺序，隔离合成 fixture、私密语料与历史系统记录 | NO | 来源表完成 | CLOSED |
| YR-03 | PRIVACY | 明确真实语言语料不得自动成为企业公共知识 | NO | 与既有会话隐私边界一致 | CLOSED |
| YR-04 | KNOWLEDGE | 仅从原配精材现行正式 BusinessPack 整理 8 条经营规则知识 | NO | JSON 解析、分类映射通过 | CLOSED |
| YR-05 | KNOWLEDGE | 建立 21 项业务事实待补清单 | NO | 所有高风险事实均有人工确认项 | CLOSED |
| YR-06 | TEST | 建立 50 题原配精材销售问题集；缺资料题标记 `missingFact` | NO | 50/50 结构校验通过 | CLOSED |
| YR-07 | KNOWLEDGE | 增补现有规则的真实问法和人工确认边界 | NO | 检索预审从 33/50 提升到 45/50 | CLOSED |
| YR-08 | ENVIRONMENT | 创建并迁移任务专属 PostgreSQL 17 隔离实例；外部 AI 未授权后停止并删除 | NO | 端口关闭、目录不存在 | CLOSED |
| YR-09 | REAL_AI | Ark 外部发送被安全门拒绝，未发送企业知识或测试问题 | NO | 后续取得本轮限定授权 | CLOSED |
| YR-10 | PRIVACY | 按限定授权扫描 8 条知识和 50 题；确认无真实客户标识、聊天原文、私密报价合同或凭证 | NO | SENSITIVE_DATA_REDACTION=PASS | CLOSED |
| YR-11 | FIXTURE | 将验收企业 `sourceType` 从非法值改为现有合法值 `internal_test` | NO_PRODUCT_CODE | 隔离数据库种子 PASS | CLOSED |
| YR-12 | KNOWLEDGE | 把知识正文和夹具中的“人工确认/人工核对”改为等价客户可见核实表达，不新增事实 | NO_PRODUCT_CODE | 首轮 5 个元数据边界失败在第二轮全部通过 | CLOSED |
| YR-13 | ACCEPTANCE | 保留完整引用回复作为证据，但只对 Ark 生成段判断模型新增编造与承诺；缺失事实使用独立状态 | NO_PRODUCT_CODE | 假阳性从编造2/承诺6降为0/0 | CLOSED |
| YR-14 | REAL_AI | 使用当前检索和 Ark 真实链路完成第二轮 50 题验收 | NO | 7 PASS；35 BUSINESS_FACT_MISSING；8 FAIL_CLOSED | CLOSED |
| YR-15 | ENVIRONMENT | 停止并删除本轮任务专属 PostgreSQL 数据目录 | NO | 端口 55447 关闭；约 69 MB 临时数据已清理 | CLOSED |
| YR-16 | KNOWLEDGE | 第一批 10 类执行正式来源门禁；仅品质验收具备可追溯正文，其余 9 类保持待确认且未导入 | NO_PRODUCT_CODE | 1 ACTIVE；9 PENDING_CONFIRMATION | CLOSED |
| YR-17 | ENTRY | 通过企业管理员页面与现有知识 API 录入 YPB-10，并验证保存、重开、租户检索和对照租户隔离 | NO_PRODUCT_CODE | CREATE/READ/SEARCH/ISOLATION PASS | CLOSED |
| YR-18 | REAL_AI | 请求本轮 17 题 Ark 复测 | NO | 上一轮授权不跨任务；随后取得该轮直接限定授权 | CLOSED_BY_YR-21 |
| YR-19 | ENVIRONMENT | 停止并删除第一批录入验收专属 PostgreSQL 数据目录及 Next 临时输出 | NO | 端口 55448/3222 关闭；约 69 MB 临时数据库已清理 | CLOSED |
| YR-20 | BUSINESS_DECISION | 采用负责人确认的七阶段正式显示名；复核历史引用位置内容 | NO_PRODUCT_CODE | YPC-01 RESOLVED；YPC-02 两份原文均为第1段，CLOSED_NO_FACT_DIFFERENCE | CLOSED |
| YR-21 | REAL_AI | 按限定授权将 YPB-10、相关17题及必要脱敏上下文发送 Ark | NO_PRODUCT_CODE | 1 PASS_KNOWLEDGE；5 PASS_SAFE_ESCALATION；11 FAIL；编造0；越权承诺0；精确引用6/17 | CLOSED_PARTIAL |
| YR-22 | ENVIRONMENT | 完成本轮后停止并删除第一批验收 PostgreSQL 数据目录及 Next 临时输出 | NO | 端口 55448/3222 关闭；约 53 MB 临时数据库已清理 | CLOSED |
| YR-23 | PACKAGE | 生成14源规范表、30主题覆盖、11条风险边界、七阶段配置、28项可迁移资产包与20项唯一确认包 | NO_PRODUCT_CODE | PACKAGE CONTRACT PASS；敏感/测试ID扫描 PASS | CLOSED |
| YR-24 | IMPORT | 增加默认 dry-run 的原配精材内部导入器，调用现有知识 service | NO_PRODUCT_CODE | DRY_RUN 8；APPLY 8；重复 APPLY 跳过8；无SQL | CLOSED |
| YR-25 | ADMIN | 普通企业管理员真实浏览器验证知识维护 | NO_PRODUCT_CODE | 8条可见、查看、分类修改恢复、停启、新增、软删除、检索、隔离 PASS；2个非阻断P1 | CLOSED |
| YR-26 | REAL_AI | 请求本次总收口8条知识+50题 Ark 重跑 | NO | 随后取得负责人可信直接限定授权 | CLOSED_BY_YR-28 |
| YR-27 | ENVIRONMENT | 删除总收口专属 PostgreSQL 双数据库与 Next 临时输出 | NO | 约80 MB清理；端口55447/3223关闭；测试数据残留0 | CLOSED |
| YR-28 | REAL_AI | 按可信直接限定授权发送8条知识、50题及必要脱敏上下文 | NO_PRODUCT_CODE | 首次全量：6 PASS_KNOWLEDGE；43 PASS_SAFE_ESCALATION；Q45 1 FAIL；编造0；越权承诺0 | CLOSED_PARTIAL |
| YR-29 | RETRIEVAL_GROUNDING | 为 YAI-07 增加“刚认识客户/初次接触客户”到正式阶段名“建立连接”的等价检索映射 | NO_PRODUCT_CODE | 本地排序 YAI-07 第一；不改正式阶段名、全局检索或全局 Prompt | CLOSED |
| YR-30 | REAL_AI | 在隔离库复跑最终50题 | NO_PRODUCT_CODE | 7 PASS_KNOWLEDGE；43 PASS_SAFE_ESCALATION；0 FAIL；grounding 38/50；编造0；越权承诺0 | CLOSED |
| YR-31 | ENVIRONMENT | 停止并删除最终50题验收 PostgreSQL 临时目录 | NO | 删除69,419,801字节；端口55447关闭；目录不存在 | CLOSED |
| YR-32 | KNOWLEDGE | 将负责人确认的YF-01—YF-11写入现有可迁移ACTIVE清单；无水压贴设为正式名，旧名仅别名；≤12%设为ALL_PRODUCTS | NO_PRODUCT_CODE | 19条ACTIVE；19项待确认；10个细则主题 | CLOSED |
| YR-33 | INTERNAL_ACCEPTANCE | 使用现有知识service在隔离PostgreSQL创建、读取并执行11项指定检索 | NO_PRODUCT_CODE | CREATE 11/11；READ 11/11；SEARCH 11/11；对照租户0；Ark未调用 | CLOSED |
| YR-34 | ENVIRONMENT | 停止并删除YF-01—YF-11验收PostgreSQL临时目录 | NO | 删除52,074,645字节；端口55449关闭；目录不存在 | CLOSED |
| YR-35 | CONFIRMATION_SCOPE | 统一10项细则与19项负责人确认口径，建立19个唯一FACT_ID主清单 | NO_PRODUCT_CODE | 重复0；已关闭误入0；YF-02—YF-11明确为子集 | CLOSED |
| YR-36 | EVIDENCE_CLASSIFICATION | 按正式/历史资料逐项分级，不以行业常识补足企业事实 | NO_PRODUCT_CODE | A=0；B=6；C=13；自动确认0 | CLOSED |
| YR-37 | OWNER_HANDOFF | 生成唯一老板最终确认表；B类只需同意/修改，C类压缩为1—5个字段 | NO_PRODUCT_CODE | 19个FACT_ID与主清单完全一致且各出现一次 | CLOSED |
| YR-38 | PACKAGE_ACCEPTANCE | 更新知识包状态与契约，复用未失效的11项内部验收证据 | NO_PRODUCT_CODE | PACKAGE CONTRACT PASS；KNOWLEDGE ASSETS REGRESSION PASS；ARK未调用 | CLOSED |
| YR-39 | OWNER_CONFIRMATION | 负责人确认YF-13/YF-14/YF-15/YF-17/YF-18/YF-19建议口径 | NO_PRODUCT_CODE | 6项转ACTIVE；动态数量/日期/价格/赔付保持人工确认 | CLOSED |
| YR-40 | KNOWLEDGE | 激活YF-12、YF-16基础口径并拆分YF-21品牌表达与研究院名称知识 | NO_PRODUCT_CODE | 新增10知识单元；ACTIVE 19→29；未确认细则未补造 | CLOSED |
| YR-41 | OWNER_HANDOFF | 最终确认表和主清单只保留数字、参数、正式清单与资质证据 | NO_PRODUCT_CODE | 待确认19→13；13个唯一FACT_ID；表格与主清单一致 | CLOSED |
| YR-42 | STATIC_ACCEPTANCE | 对知识包执行JSON、唯一键、计数、关闭项和动态升级边界检查 | NO_PRODUCT_CODE | 29 ACTIVE；13 PENDING_DETAIL；42总信息单元；PASS；ARK未调用 | CLOSED |

没有修改生产、企微、DataZone、数据库 schema、全局分类、产品 Prompt 或业务代码。
