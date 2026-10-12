export const WHOLE_WOOD_TEMPLATE_ID = "whole_wood_v1";

export const WHOLE_WOOD_BUSINESS_PACK_V1 = {
  id: WHOLE_WOOD_TEMPLATE_ID,
  industry: "整木定制",
  name: "整木行业 BusinessPack 1.0",
  version: "1.0",
  customerCategories: [
    { name: "战略客户", description: "具备长期协同与标杆价值的重点客户", focusPoints: "年度合作空间\n核心决策链\n联合规划\n长期价值" },
    { name: "核心客户", description: "当前贡献稳定、需要重点维护的客户", focusPoints: "订单稳定性\n交付体验\n关键诉求\n复购机会" },
    { name: "成长客户", description: "合作规模正在提升、值得持续投入的客户", focusPoints: "增长速度\n品类扩展\n合作障碍\n培养动作" },
    { name: "普通客户", description: "需求明确、按标准流程持续服务的客户", focusPoints: "需求匹配\n服务效率\n交付节点\n满意度" },
    { name: "潜力客户", description: "尚未充分合作但具备业务潜力的客户", focusPoints: "项目机会\n需求成熟度\n决策进度\n下一步验证" },
    { name: "沉睡客户", description: "较长时间未互动或未复购的历史客户", focusPoints: "沉睡原因\n历史体验\n新需求信号\n唤醒时机" }
  ],
  customerTags: ["高端住宅", "设计师渠道", "整装公司", "工程项目", "原木需求", "品质导向", "供应链痛点", "急单需求"],
  stages: [
    { value: "whole_wood_connect", label: "认识客户", description: "客户与企业已建立初步连接，正在了解企业能力与合作价值。", goal: "建立初步连接，让客户了解企业。", recommendedActions: "确认客户身份与业务场景\n用一句话说明差异价值\n约定下一次沟通", aiRules: "已确认客户基本信息、核心场景，并约定下一次有效沟通。" },
    { value: "whole_wood_discovery", label: "了解需求", description: "客户愿意交流现状、问题、机会与决策背景。", goal: "了解客户现状、问题和合作机会。", recommendedActions: "追问使用场景与项目背景\n识别品质、交付和供应链痛点\n确认决策人与时间窗口", aiRules: "已形成经客户确认的需求摘要，关键问题、决策人与时间窗口基本清楚。" },
    { value: "whole_wood_value", label: "认可价值", description: "客户理解企业的差异价值，愿意超越单纯价格进行比较。", goal: "让客户理解合作价值，避免价格竞争。", recommendedActions: "匹配案例与专业资料\n解释工艺和服务差异\n确认客户认同点", aiRules: "客户已明确认可至少一个差异价值，并愿意继续讨论合作方案。" },
    { value: "whole_wood_solution", label: "沟通方案", description: "客户正在围绕已确认需求评估合作方案与边界。", goal: "围绕客户需求形成合作方案。", recommendedActions: "明确产品与服务组合\n核对关键参数和边界\n形成下一版方案动作", aiRules: "方案范围、关键参数、责任边界与下一步动作已得到双方确认。" },
    { value: "whole_wood_trial", label: "开始合作", description: "客户愿意通过样品或小单验证合作能力与交付结果。", goal: "通过样品、小单验证合作。", recommendedActions: "明确验证目标\n约定样品或试单标准\n复盘验证结果", aiRules: "样品或试单的范围、标准、责任与复盘时间已确认并启动。" },
    { value: "whole_wood_cooperation", label: "持续合作", description: "客户认可验证结果，合作正在扩大并趋于稳定。", goal: "扩大合作范围，形成稳定合作。", recommendedActions: "复盘交付表现\n规划持续供货节奏\n解决协同瓶颈", aiRules: "双方已形成稳定订单或协同节奏，并明确持续改进事项。" },
    { value: "whole_wood_growth", label: "长期经营", description: "客户与企业形成长期伙伴关系，共同创造复购与增长机会。", goal: "形成长期伙伴关系。", recommendedActions: "定期回访使用结果\n识别复购与新品机会\n邀请转介绍或联合案例", aiRules: "已建立定期经营机制，并形成复购、转介绍或共同成长计划。" }
  ],
  communicationRules: [
    { ruleType: "prohibited", content: "不先谈价格：需求、场景和价值尚未澄清前，不直接进入价格比较。", priority: 10 },
    { ruleType: "communication_style", content: "先建立价值认知：先帮助客户理解差异价值，再介绍具体产品。", priority: 20 },
    { ruleType: "brand_expression", content: "用案例证明：优先使用可核验的同类案例说明能力和结果。", priority: 30 },
    { ruleType: "brand_expression", content: "用专业内容教育客户：用工艺、材料和交付知识降低理解成本。", priority: 40 },
    { ruleType: "prohibited", content: "避免同质化竞争：不贬低同行，不把沟通简化为参数和低价对比。", priority: 50 },
    { ruleType: "communication_style", content: "推动下一步行动：每次沟通都明确一个客户容易执行的下一步。", priority: 60 },
    { ruleType: "communication_style", content: "先听后说：先复述客户问题并确认理解，再给建议。", priority: 70 },
    { ruleType: "brand_expression", content: "表达必须真实可验证，不承诺未经确认的价格、交期和效果。", priority: 80 },
    { ruleType: "communication_style", content: "复杂方案分步讲解，先给结论，再说明依据和选择。", priority: 90 },
    { ruleType: "communication_style", content: "客户有异议时先承认顾虑合理，再拆成可以验证的事项。", priority: 100 },
    { ruleType: "brand_expression", content: "把产品能力连接到客户的品质、交付和经营结果。", priority: 110 },
    { ruleType: "prohibited", content: "未经授权不泄露其他客户信息、内部成本或企业私有资料。", priority: 120 }
  ],
  weapons: [
    { name: "《整木企业价值速览》", stage: "whole_wood_connect", category: "product_weapon", audience: "首次接触的潜力客户", useScenario: "客户不了解企业能力和差异", material: "整木企业能力、服务范围与合作价值的一页说明。", talkTrack: "我们先不急着谈产品，我用一页内容让您快速判断我们的能力是否适合当前项目。", nextAction: "确认客户最关注的能力并预约需求沟通", knowledgeReference: "企业知识库：企业介绍与核心能力" },
    { name: "《首次沟通问题清单》", stage: "whole_wood_connect", category: "progress_action", audience: "首次沟通客户", useScenario: "需要快速判断客户场景与合作可能", material: "项目类型、渠道模式、材料偏好、交期与决策链问题清单。", talkTrack: "为了不占用您太多时间，我先确认几个关键问题，再判断哪些内容真正值得聊。", nextAction: "补齐客户基础画像并约定下次沟通", knowledgeReference: "企业知识库：客户需求访谈方法" },
    { name: "《高端住宅需求洞察表》", stage: "whole_wood_discovery", category: "progress_action", audience: "高端住宅客户与设计师渠道", useScenario: "客户需求较模糊或只给出风格方向", material: "空间、风格、木种、质感、预算、工期与关键决策人洞察表。", talkTrack: "针对您的高端项目，我想把空间效果、稳定性和交付要求一起梳理清楚，而不只看木种。", nextAction: "形成可确认的需求摘要", knowledgeReference: "企业知识库：高端住宅需求模型" },
    { name: "《供应链痛点诊断表》", stage: "whole_wood_discovery", category: "progress_action", audience: "整装公司与工程项目客户", useScenario: "客户抱怨品质波动、交付不稳或协同低效", material: "从选材、精配、排产、交付到售后的供应链痛点诊断。", talkTrack: "我们先和您把问题发生在哪个环节找出来，再区分是产品问题还是协同问题。", nextAction: "选择一个优先验证的供应链问题", knowledgeReference: "企业知识库：整木供应链诊断" },
    { name: "《为什么原木需要精配》", stage: "whole_wood_value", category: "product_weapon", audience: "原木需求、品质导向客户", useScenario: "客户认为供应商差异不大", material: "原木精配价值说明，解释纹理、色差、稳定性与空间效果的关系。", talkTrack: "您看到的供应商差异不只在木材名称，更在如何把自然差异控制成最终空间的一致体验。", nextAction: "邀请客户看样品", knowledgeReference: "企业知识库：原木精配工艺" },
    { name: "《同材不同结果对比》", stage: "whole_wood_value", category: "case_weapon", audience: "品质导向和比价客户", useScenario: "客户只按材料名称或单价比较", material: "同类材料在选材、养生、精配和工艺控制后的结果对比。", talkTrack: "您会看到材料名字相同不等于交付结果相同，我们可以从四个可验证环节来比较。", nextAction: "确认客户最重视的品质指标", knowledgeReference: "企业知识库：材料与工艺对比案例" },
    { name: "《设计落地案例集》", stage: "whole_wood_value", category: "case_weapon", audience: "设计师渠道与高端住宅客户", useScenario: "客户需要看到设计还原能力", material: "从设计意图、选材到落地效果的代表性案例。", talkTrack: "我选了与您项目气质接近的案例，重点看设计意图如何在材料和工艺上被还原。", nextAction: "邀请设计方进行案例拆解交流", knowledgeReference: "企业知识库：设计落地案例" },
    { name: "《品质稳定性证据包》", stage: "whole_wood_value", category: "case_weapon", audience: "担心色差、开裂和批次稳定的客户", useScenario: "客户对原木稳定性和品控能力有顾虑", material: "选材标准、含水率控制、养生、精配和质量记录说明。", talkTrack: "您关心的稳定性无法靠口头保证绝对一致，但可以用完整控制过程把风险降到可管理范围。", nextAction: "确认样品或验证标准", knowledgeReference: "企业知识库：品质控制标准" },
    { name: "《项目方案共创画布》", stage: "whole_wood_solution", category: "progress_action", audience: "方案交流阶段客户", useScenario: "多方诉求需要汇总成合作方案", material: "需求、材料、工艺、交期、预算、责任与风险的共创画布。", talkTrack: "我们把与您确认的需求放进同一张画布，方便各方看到取舍和责任边界。", nextAction: "输出双方确认的方案版本", knowledgeReference: "企业知识库：项目方案方法" },
    { name: "《木种与效果选择指南》", stage: "whole_wood_solution", category: "product_weapon", audience: "对木种和效果难以选择的客户", useScenario: "客户在质感、稳定性和预算之间犹豫", material: "常用木种的纹理、色泽、适用风格和工艺注意点。", talkTrack: "对您的项目来说，没有绝对最好的木种，关键是效果目标、使用环境和预算之间的匹配。", nextAction: "确定候选木种并安排实样确认", knowledgeReference: "企业知识库：木种与应用指南" },
    { name: "《报价价值拆解表》", stage: "whole_wood_solution", category: "objection_handling", audience: "进入比价的客户", useScenario: "客户觉得报价高或只比较单价", material: "将材料、精配、工艺、交付与服务拆成可比较的价值项。", talkTrack: "我们不回避您关心的价格，但建议先把报价范围和最终风险放在同一口径比较。", nextAction: "确认统一比价口径和方案边界", knowledgeReference: "企业知识库：报价构成与价值说明" },
    { name: "《样品验证计划》", stage: "whole_wood_trial", category: "progress_action", audience: "希望先看样或验证的客户", useScenario: "客户认可方向但希望降低首次合作风险", material: "样品目标、选材、制作、确认标准和时间节点计划。", talkTrack: "给您看的样品不是简单做一块板，我们先约定它需要验证哪些关键问题。", nextAction: "双方确认样品标准与交付日期", knowledgeReference: "企业知识库：样品验证流程" },
    { name: "《小批量试单清单》", stage: "whole_wood_trial", category: "progress_action", audience: "首次合作或谨慎决策客户", useScenario: "客户希望通过小批量订单验证合作", material: "试单范围、质量标准、交期、沟通机制与复盘项清单。", talkTrack: "试单的目标是用最小成本验证您关心的关键能力，我们把成功标准提前写清楚。", nextAction: "确认试单范围并启动排期", knowledgeReference: "企业知识库：试单执行标准" },
    { name: "《急单可行性评估》", stage: "whole_wood_trial", category: "objection_handling", audience: "急单需求客户", useScenario: "客户要求压缩常规交付周期", material: "从材料、产能、工艺、确认与物流评估急单可行性。", talkTrack: "我们先和您逐项核对影响交期的条件，再给可执行时间，不做未经确认的承诺。", nextAction: "完成急单条件确认并给出可行节点", knowledgeReference: "企业知识库：急单评估与交付边界" },
    { name: "《交付协同看板说明》", stage: "whole_wood_cooperation", category: "progress_action", audience: "持续下单的核心客户", useScenario: "订单增多后需要提升交付协同效率", material: "订单、确认、排产、质检、物流和异常处理节点说明。", talkTrack: "与您合作进入稳定期后，透明的协同节点比临时催单更能保障整体交付。", nextAction: "建立固定协同节奏和责任人", knowledgeReference: "企业知识库：订单交付协同机制" },
    { name: "《批次品质复盘模板》", stage: "whole_wood_cooperation", category: "case_weapon", audience: "核心客户与工程项目客户", useScenario: "完成一批交付后需要复盘质量表现", material: "按批次记录标准、偏差、原因、处理与改进动作。", talkTrack: "这次和您的复盘不只看有没有问题，还要把可持续复制的标准沉淀下来。", nextAction: "确认改进动作和下一批标准", knowledgeReference: "企业知识库：品质复盘记录" },
    { name: "《年度合作规划表》", stage: "whole_wood_cooperation", category: "progress_action", audience: "战略客户与核心客户", useScenario: "双方希望从单次订单转向持续合作", material: "年度需求、品类、产能、交付节奏与联合改进规划。", talkTrack: "如果要与您长期合作，建议把需求节奏和关键能力提前规划，而不是每单临时协调。", nextAction: "安排年度合作规划会", knowledgeReference: "企业知识库：战略客户经营" },
    { name: "《客户成果回访表》", stage: "whole_wood_growth", category: "progress_action", audience: "已完成交付的客户", useScenario: "交付后需要确认真实使用结果", material: "效果、品质、交付、服务与后续需求的结构化回访。", talkTrack: "我想先了解您的实际使用结果和需要改进的地方，再讨论后续合作。", nextAction: "形成回访结论与后续机会", knowledgeReference: "企业知识库：客户回访方法" },
    { name: "《复购机会地图》", stage: "whole_wood_growth", category: "product_weapon", audience: "有持续项目的客户", useScenario: "需要从既有合作识别新项目和新产品机会", material: "按空间、项目周期、产品线和痛点梳理复购机会。", talkTrack: "基于与您的这次合作结果，我们一起看哪些后续项目最适合复用现有经验。", nextAction: "选择一个优先复购机会", knowledgeReference: "企业知识库：复购经营模型" },
    { name: "《客户转介绍邀请指南》", stage: "whole_wood_growth", category: "progress_action", audience: "满意度高的战略与核心客户", useScenario: "合作成果明确且适合邀请转介绍", material: "转介绍时机、对象、表达方式与跟进边界。", talkTrack: "如果您身边有遇到类似问题的伙伴，欢迎帮我们建立一次认识；我们会先了解需求，不给您添麻烦。", nextAction: "确认合适的转介绍对象或时机", knowledgeReference: "企业知识库：转介绍经营方法" }
  ]
} as const;
