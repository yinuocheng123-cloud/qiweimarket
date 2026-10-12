# BUSINESS_OWNER_CONFIRMATION_PACK｜原配精材 V1

详细证据登记包保留历史19个FACT_ID。负责人已关闭 YF-13、YF-14、YF-15、YF-17、YF-18、YF-19；当前只剩13项数字、参数、正式清单或资质细则，权威列表为 `yuanpei-pending-fact-master-list-v1.json`，填写入口为 `business-owner-final-confirmation-table-v1.md`。YF-02—YF-11、YF-12、YF-16、YF-21 的基础口径均已进入 ACTIVE 或 ACTIVE_WITH_DETAIL_PENDING，未填写细则不会使上位知识降级。

## YF-02

```text
FACT_ID=YF-02
TOPIC=产品目录、等级与适用场景
CURRENT_KNOWN_FACTS=已确认产品按木种、产品形态、规格、等级和应用场景管理；只回答知识库中已有明确记录的产品，禁止泛化承诺。
SOURCE=SRC-01（负责人确认上位规则）
MISSING_FACT=在售产品完整目录、产品类别、完整等级、适用/不适用场景与停产项。
WHY_NEEDED=回答“卖什么、适合什么”。
SUGGESTED_ANSWER_TEMPLATE=[产品名]｜类别[ ]｜等级[ ]｜适用场景[ ]｜不适用场景[ ]。
USER_ONLY_NEEDS_TO_FILL=逐项产品名；类别；等级；适用/不适用场景；状态；产品表版本。
RISK_IF_NOT_CONFIRMED=推荐不存在或错误等级的产品。
```

## YF-03

```text
FACT_ID=YF-03
TOPIC=常规与定制规格
CURRENT_KNOWN_FACTS=已确认产品区分常规规格与定制规格；超出常规长宽厚或有特殊加工要求时必须由生产端按产品、木种、数量、加工要求和生产条件确认。
SOURCE=SRC-01（负责人确认上位规则）
MISSING_FACT=各产品常规规格表、定制范围、单位及最小/最大边界。
WHY_NEEDED=规格咨询和报价前置。
SUGGESTED_ANSWER_TEMPLATE=[产品]常规规格为[ ]；[ ]范围需定制并由[角色]确认。
USER_ONLY_NEEDS_TO_FILL=产品；长宽厚/单位；常规范围；定制范围；规格表版本。
RISK_IF_NOT_CONFIRMED=AI乱报规格或把定制说成现货。
```

## YF-04

```text
FACT_ID=YF-04
TOPIC=真实经营木种
CURRENT_KNOWN_FACTS=经营木种必须有实际采购、生产和销售依据；已确认樱桃木是“一品一标准”的首个重点样板木种，其他木种不得按行业常识扩展。
SOURCE=SRC-01（负责人确认）
MISSING_FACT=除樱桃木外的完整经营木种、对应产品与适用场景、是否常备。
WHY_NEEDED=木种推荐和库存核对。
SUGGESTED_ANSWER_TEMPLATE=当前确认经营的木种包括[ ]；其中[木种]适用于[场景]，供应状态需实时核对。
USER_ONLY_NEEDS_TO_FILL=其他木种清单；对应产品；适用场景；常备/非标标识；来源版本。
RISK_IF_NOT_CONFIRMED=虚构在售木种或库存。
```

## YF-05

```text
FACT_ID=YF-05
TOPIC=樱桃木“一品一标准”
CURRENT_KNOWN_FACTS=已确认围绕选材、含水率、分色分级、加工、养生和出厂品质形成统一管理标准；目标是降低品质波动。樱桃木所有产品含水率≤12%。
SOURCE=SRC-01（负责人确认）
MISSING_FACT=具体等级数量、规格、允许缺陷、样板、验收项目、容差与异常处理。
WHY_NEEDED=樱桃木专项问答和验收。
SUGGESTED_ANSWER_TEMPLATE=樱桃木[产品]按[等级/规格]管理，以[样板/标准]按[项目]验收。
USER_ONLY_NEEDS_TO_FILL=具体产品；等级数量与定义；规格；允许缺陷；样板规则；验收项目；容差；异常处理；来源。
RISK_IF_NOT_CONFIRMED=错误解释等级或作出绝对品质承诺。
```

## YF-06

```text
FACT_ID=YF-06
TOPIC=二次烘干
CURRENT_KNOWN_FACTS=已确认二次烘干是在原有干燥基础上按产品和生产要求再次干燥与状态调整，用于控制含水状态、提高稳定性并降低变形开裂风险。
SOURCE=SRC-01（负责人确认）；SRC-02（验证方法）
MISSING_FACT=适用产品、触发条件、具体流程、设备/环境、温度、时长、工艺曲线、检测指标和不适用边界。
WHY_NEEDED=公开工艺细则和验收口径。
SUGGESTED_ANSWER_TEMPLATE=[产品]在[条件]下执行二次烘干，流程为[ ]，以[检测方法/指标]验证；不代表[禁止绝对承诺]。
USER_ONLY_NEEDS_TO_FILL=适用产品；触发条件；步骤；允许公开温度/时长/曲线；检测方法；合格口径；边界；工艺卡版本。
RISK_IF_NOT_CONFIRMED=补造温度、时长或“永不变形”。
```

## YF-07

```text
FACT_ID=YF-07
TOPIC=无水压贴具体工艺细则
CURRENT_KNOWN_FACTS=正式名称为“无水压贴”；“恒心无水压贴”只作为历史检索别名。已确认其通过减少额外水分因素并采用受控压贴，重点提升结合稳定性、平整性和后续使用稳定性。
SOURCE=SRC-01（负责人确认）
MISSING_FACT=适用产品、具体材料体系、压力、时间、过程参数、可证明指标和检测证据。
WHY_NEEDED=公开具体工艺参数和验收口径。
SUGGESTED_ANSWER_TEMPLATE=无水压贴用于[产品]，通过[材料/过程]控制[可核验指标]；不等于零含水或完全防水。
USER_ONLY_NEEDS_TO_FILL=产品；材料/过程；压力；时间；指标；检测证据；SOP版本。
RISK_IF_NOT_CONFIRMED=误称零含水、完全防水或永久稳定。
```

## YF-08

```text
FACT_ID=YF-08
TOPIC=热压拼板
CURRENT_KNOWN_FACTS=已确认热压拼板通过选料、配板、拼接和受控热压，提高结合稳定性和平整度，并降低明显拼缝、开裂和变形风险。
SOURCE=SRC-01（负责人确认）
MISSING_FACT=适用产品、胶合体系、前处理、温度、压力、时长、验收标准和边界。
WHY_NEEDED=公开具体工艺参数和验收口径。
SUGGESTED_ANSWER_TEMPLATE=[产品]采用热压拼板是为了[经确认目的]，按[过程]并以[标准]验收。
USER_ONLY_NEEDS_TO_FILL=适用产品；目的；胶合体系；公开参数；检验项目；合格标准；工艺卡。
RISK_IF_NOT_CONFIRMED=补造胶种、参数或强度结论。
```

## YF-09

```text
FACT_ID=YF-09
TOPIC=碳化与养生
CURRENT_KNOWN_FACTS=已确认碳化与养生用于改善加工后的稳定状态；养生是在相对受控环境中完成状态平衡和内部应力释放，不是简单存放。
SOURCE=SRC-01（负责人确认）；SRC-02（验证边界）
MISSING_FACT=两项工艺分别适用的产品/木种、碳化条件、养生时间、养生环境参数、具体过程、检测与不适用边界。
WHY_NEEDED=公开适用范围和工艺参数。
SUGGESTED_ANSWER_TEMPLATE=[碳化/养生]适用于[产品/条件]，目的是[ ]，按[过程]执行，以[方法]验证。
USER_ONLY_NEEDS_TO_FILL=分别填写适用产品、目的、条件、时长、步骤、指标、边界和工艺卡版本。
RISK_IF_NOT_CONFIRMED=补造温度、周期或性能。
```

## YF-10

```text
FACT_ID=YF-10
TOPIC=分色分级
CURRENT_KNOWN_FACTS=已确认按颜色、纹理、天然特征和外观表现分色分级；目标是提高同项目/批次的视觉一致性，使天然差异进入可预期、可选择、可验收范围，而不是消灭全部自然差异。
SOURCE=SRC-01（负责人确认）；SRC-02（批次验证方法）
MISSING_FACT=等级数量与定义、每级允许色差、节疤、白边、矿物线、其他缺陷、样板、测量方式、容差、抽检和异常处理。
WHY_NEEDED=具体等级与验收标准。
SUGGESTED_ANSWER_TEMPLATE=[产品]按[规则]分为[等级]，以[样板/测量方法]和[容差]验收，异常按[流程]处理。
USER_ONLY_NEEDS_TO_FILL=产品；规则；等级；样板；方法；容差；抽检；异常流程；标准版本。
RISK_IF_NOT_CONFIRMED=承诺完全一致或乱报等级。
```

## YF-11

```text
FACT_ID=YF-11
TOPIC=含水率检测具体SOP
CURRENT_KNOWN_FACTS=已确认原配精材所有产品统一执行含水率≤12%，适用范围为ALL_PRODUCTS；现场复测差异需结合仪器、位置、环境和时间，由品质人员复核后再判断责任。
SOURCE=SRC-01（负责人确认）
MISSING_FACT=检测仪器、检测频次、抽检比例、测量部位、检测环境、检测时间、报告规则和复核流程。
WHY_NEEDED=形成可执行质检SOP，不影响≤12%全产品上位标准生效。
SUGGESTED_ANSWER_TEMPLATE=所有产品含水率标准为≤12%；使用[仪器]在[测点]按[频次/抽检]检测，现场差异按[复核流程]处理。
USER_ONLY_NEEDS_TO_FILL=仪器；测点；频次；抽检比例；环境；时间；报告；复核流程；标准版本。
RISK_IF_NOT_CONFIRMED=现场复测缺少统一操作口径，不能据单次结果直接判断责任。
```

## YF-12

```text
FACT_ID=YF-12
TOPIC=“72变急单快补”服务定义
CURRENT_KNOWN_FACTS=已确认这是针对急单、补单等特殊交付需求的服务表达；可承接性、数量和交付时间以材料、规格、数量、工艺、产能和物流实际确认结果为准；72禁止解释为72小时。
SOURCE=SRC-01
STATUS=ACTIVE_WITH_DETAIL_PENDING
MISSING_FACT=72的正式含义、是否存在公开固定时效、具体适用范围。
WHY_NEEDED=防止错误SLA。
SUGGESTED_ANSWER_TEMPLATE=“72变急单快补”指[正式定义]，适用于[范围]；可行性需按[条件]确认，不承诺[排除项]。
USER_ONLY_NEEDS_TO_FILL=72正式含义；是否存在公开固定时效；具体适用范围。
RISK_IF_NOT_CONFIRMED=误承诺72小时交付。
```

## YF-13

```text
FACT_ID=YF-13
TOPIC=急单、补单、小批量与试单流程
CURRENT_KNOWN_FACTS=现有规则要求先核对材料、规格、数量、工艺、产能和物流；可用样品/小单明确验证标准。
SOURCE=SRC-02
STATUS=RESOLVED_ACTIVE
CLOSED_BY_OWNER_CONFIRMATION=统一收集产品/木种、规格、数量、品质目标、期望时间和地点；急补补充原订单/批次并核对材料、产能、工艺、物流；样品/小单书面确认验证范围、标准、责任和复盘；动态数量和日期转人工。
WHY_NEEDED=把通用评估方法变成可执行企业流程。
SUGGESTED_ANSWER_TEMPLATE=[服务]需提供[字段]，由[角色]在[节点]确认可行性；确认前不承诺数量和日期。
USER_ONLY_NEEDS_TO_FILL=NONE
RISK_IF_NOT_CONFIRMED=乱报可接、数量或交期。
```

## YF-14

```text
FACT_ID=YF-14
TOPIC=库存与交期确认SOP
CURRENT_KNOWN_FACTS=实时库存和最终交期必须核对，现有知识仅有评估维度。
SOURCE=SRC-02
STATUS=RESOLVED_ACTIVE
CLOSED_BY_OWNER_CONFIRMATION=库存以指定系统/台账最新记录为准；条件齐备后计算交期并由指定角色确认；条件变化时重新确认；动态库存和日期转人工。
WHY_NEEDED=高频交易问答。
SUGGESTED_ANSWER_TEMPLATE=库存以[系统/台账]由[角色]在[时点]确认；交期按[字段]核算，最终由[角色]确认。
USER_ONLY_NEEDS_TO_FILL=NONE
RISK_IF_NOT_CONFIRMED=乱报现货、日期或锁货。
```

## YF-15

```text
FACT_ID=YF-15
TOPIC=报价规则
CURRENT_KNOWN_FACTS=报价前应统一产品、规格、数量、品质、交付和责任边界。
SOURCE=SRC-02
STATUS=RESOLVED_ACTIVE
CLOSED_BY_OWNER_CONFIRMATION=报价至少收集产品/木种、规格、等级/品质、数量、加工、交付、税运和责任边界；以含有效期和审批人的书面报价为准；AI不生成金额。
WHY_NEEDED=价格与竞品异议。
SUGGESTED_ANSWER_TEMPLATE=报价需确认[字段]，按[税运/品质口径]形成，有效期[ ]，由[角色]审批。
USER_ONLY_NEEDS_TO_FILL=NONE
RISK_IF_NOT_CONFIRMED=AI报具体价格或错误有效期。
```

## YF-16

```text
FACT_ID=YF-16
TOPIC=首单与折扣政策
CURRENT_KNOWN_FACTS=已确认允许针对首次合作采用首单优惠/折扣策略，以降低首次合作和试单门槛；具体结果按订单审批，AI不得自行承诺比例。
SOURCE=SRC-01
STATUS=ACTIVE_WITH_DETAIL_PENDING
MISSING_FACT=具体优惠比例/形式、适用品类、数量门槛、有效期和审批规则。
WHY_NEEDED=防止未授权优惠。
SUGGESTED_ANSWER_TEMPLATE=首单政策适用于[范围]，满足[门槛]后可按[规则]申请，由[角色]审批；未批准前不承诺。
USER_ONLY_NEEDS_TO_FILL=优惠比例/形式；适用品类；数量门槛；有效期；审批规则。
RISK_IF_NOT_CONFIRMED=未授权折扣或免费承诺。
```

## YF-17

```text
FACT_ID=YF-17
TOPIC=售后、退换与赔偿
CURRENT_KNOWN_FACTS=现有规则只允许先调查产品、批次、现场环境、样板和验收依据。
SOURCE=SRC-02
STATUS=RESOLVED_ACTIVE
CLOSED_BY_OWNER_CONFIRMATION=先登记订单、产品、批次并取证；品质/业务调查标准、偏差、原因和改进；责任及处理依据标准、合同和审批结论；动态赔付和结论转人工。
WHY_NEEDED=质量异议处理。
SUGGESTED_ANSWER_TEMPLATE=收到异议后先收集[证据]，由[角色]按[标准/合同]调查；处理方式须经[审批]确认。
USER_ONLY_NEEDS_TO_FILL=NONE
RISK_IF_NOT_CONFIRMED=错误认责、退换或赔付。
```

## YF-18

```text
FACT_ID=YF-18
TOPIC=30家核心客户经营
CURRENT_KNOWN_FACTS=只有“30家核心客户”方向；现有通用规则支持年度规划和批次复盘。
SOURCE=SRC-01、SRC-02
STATUS=RESOLVED_ACTIVE
CLOSED_BY_OWNER_CONFIRMATION=按贡献稳定性、增长潜力、协同意愿、交付适配和标杆价值评估；名单不进公共知识；建立责任人、沟通节点、年度规划和批次复盘。
WHY_NEEDED=内部客户经营，不用于公开客户名单。
SUGGESTED_ANSWER_TEMPLATE=核心客户按[标准]评估，由[角色]维护；经营动作包括[ ]，每[周期]复盘。
USER_ONLY_NEEDS_TO_FILL=NONE；不得向公共知识提供真实客户名单。
RISK_IF_NOT_CONFIRMED=泄露客户或虚构经营制度。
```

## YF-19

```text
FACT_ID=YF-19
TOPIC=一客一策略
CURRENT_KNOWN_FACTS=策略只能基于客户当前阶段和已确认事实，不能复制其他客户私有策略。
SOURCE=SRC-02、SRC-11
STATUS=RESOLVED_ACTIVE
CLOSED_BY_OWNER_CONFIRMATION=至少记录阶段、需求/痛点、决策链、验证目标、下一步、负责人和计划时间；事实变化时更新；仅授权成员可见且不得串客户。
WHY_NEEDED=让经营策略可执行且不串客户。
SUGGESTED_ANSWER_TEMPLATE=策略基于[阶段/事实字段]形成，由[角色]制定、[角色]审批，在[触发条件]更新，每[周期]复盘。
USER_ONLY_NEEDS_TO_FILL=NONE
RISK_IF_NOT_CONFIRMED=策略空泛、越权或跨客户泄露。
```

## YF-21

```text
FACT_ID=YF-21
TOPIC=品牌表达与原木工艺研究院
CURRENT_KNOWN_FACTS=品牌表达“原木源于天然，品质不能偶然”已正式确认；“原木工艺研究院”允许作为当前品牌/业务项目名称记录。
SOURCE=SRC-01
STATUS=ACTIVE_NAME_ONLY_WITH_DETAIL_PENDING
MISSING_FACT=研究院正式主体/组织性质；如需对外表达时可公开的资质与证据。
WHY_NEEDED=品牌介绍时避免虚构机构或资质。
SUGGESTED_ANSWER_TEMPLATE=[品牌原文]；“原木工艺研究院”是[正式性质]，负责[职责]，可公开成果为[有证据项目]。
USER_ONLY_NEEDS_TO_FILL=正式主体/组织性质；可公开资质与证据。
RISK_IF_NOT_CONFIRMED=虚构研究院资质或成果。
```

## 已关闭项

```text
FACT_ID=YF-01
STATUS=RESOLVED_ACTIVE
CANONICAL_VALUE=原配精材面向整木、定制及相关木作企业，提供稳定、标准化的原木与木材精加工供应服务；禁止扩展未确认规模、产能、客户数量或行业排名。

FACT_ID=YF-20
STATUS=RESOLVED
CANONICAL_VALUE=建立连接/需求洞察/价值认同/方案交流/试单验证/深度合作/长期经营
HISTORICAL_MAPPING=认识客户/了解需求/认可价值/沟通方案/开始合作/持续合作/长期经营

RESOLVED_DETAIL=YF-07_CANONICAL_NAME
STATUS=RESOLVED
CANONICAL_VALUE=无水压贴
HISTORICAL_ALIAS=恒心无水压贴

RESOLVED_DETAIL=YF-11_STANDARD_SCOPE
STATUS=RESOLVED
CANONICAL_VALUE=≤12%
APPLIES_TO=ALL_PRODUCTS
```
