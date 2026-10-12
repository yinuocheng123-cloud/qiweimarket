import type {
  BusinessMeaningFamily,
  BusinessProposition,
  BusinessImplication,
  BusinessImplicationType,
  CustomerFactStatus,
  EventFrame,
  GroundingRequirement,
  KnowledgeRoute,
  MeaningAnalysis,
  MeaningModality,
  MeaningSourceType,
  MeaningUnit,
  MeaningUnitType,
  PropositionAttribution,
  PropositionModality,
  PropositionQuantity,
  PropositionTense,
  SalesSemanticFrame,
  SemanticBusinessSubject,
  SemanticConfidence,
  SemanticPolarity,
  SemanticTemporal,
  SpeakerRole
} from "@/lib/types";

type SubjectRule = { subject: SemanticBusinessSubject; patterns: RegExp[] };

const SUBJECT_RULES: SubjectRule[] = [
  { subject: "PRICE", patterns: [/价格|报价|价钱|费用|成本|金额|单价|预算|多少钱|多钱/] },
  { subject: "DISCOUNT", patterns: [/优惠|折扣|打(?:个|点|些)?折|让价|让(?:一|些|点)|便宜|折\s*\d+/] },
  { subject: "PAYMENT", patterns: [/付款|收款|账期|货款|尾款|定金|要钱|结款|付钱|款.{0,4}(?:付|结|收)/] },
  { subject: "QUOTE", patterns: [/报价|报个价|报价单/] },
  { subject: "DELIVERY", patterns: [/发货|发出|交货|到货|交付|发齐|货没|货未|货物|批货|排产|排期|排到|交期|周期|物流|延期|延误|推迟/] },
  { subject: "ORDER", patterns: [/订单|单子|下单|大单|小单|有单|一单/] },
  { subject: "PURCHASE", patterns: [/采购|买入|购买|去买|买一点/] },
  { subject: "INVENTORY", patterns: [/库存|仓库|备货|囤货|存货|放多少/] },
  { subject: "QUALITY", patterns: [/质量|品质|品控|稳定性|验收|可控性/] },
  { subject: "COLOR", patterns: [/颜色|色差|色泽|色调/] },
  { subject: "APPEARANCE", patterns: [/美观|外观|纹理效果|视觉效果|直纹|山纹|白边/] },
  { subject: "CRACK", patterns: [/开裂|裂纹|裂缝|裂开|裂(?:了|掉)/] },
  { subject: "MATERIAL", patterns: [/材料|材质|材种|木种|木材|木料|原木|实木|板材|精配料|胡桃|橡木|白蜡|含水率|硬度|纹理|直纹|山纹|废料|边角料/] },
  { subject: "PROCESS", patterns: [/工艺|加工|自己开|开料|自己拼|拼板|结构工艺|处理工艺|烘干|烘(?:得|得不|不)?到位/] },
  { subject: "PRODUCT", patterns: [/产品|台面|桌面|柜体|型号|货品|这个东西|这个货|这款/] },
  { subject: "COMPANY_CAPABILITY", patterns: [
    /你们.{0,10}(?:保证|做到|控制|能做|提供|产品|服务|能力|优势|承接|选择|合作)/,
    /(?:选择|考虑|合作).{0,6}你们/,
    /贵司/,
    /公司.{0,8}(?:能力|标准|保证|能做|提供|产品|服务|品类|优势|范围)/
  ] },
  { subject: "WARRANTY", patterns: [/售后|质保|保修|保障|出售后/] },
  { subject: "RESPONSIBILITY", patterns: [/责任|负责|承担|归谁|哪方/] },
  { subject: "HISTORY", patterns: [/上次|以前|之前|过去|曾经|后来/] }
];

const QUESTION_CUES = /[？?]|吗(?:$|[。！!])|怎么|怎样|如何|为什么|为何|哪个|哪些|哪种|哪天|何时|多少|多长|多久|什么时候|什么时间|能否|是否|会不会|能不能|是不是|有没有|有什么|是什么|以什么为准|还是|什么(?:差异|区别|特点|原因|标准|范围|指标|要求|条件|作用|影响|周期|材质|材料|成分|节点)/;
const CONDITION_CUES = /如果|假如|要是|万一|一旦|只要|除非/;
const POSSIBILITY_CUES = /可能|也许|或许|会不会|不一定|怕|担心/;
const FUTURE_CUES = /以后|未来|将来|后面|接下来|到时候|一年后|半年后|几个月后|用个.{0,4}(?:月|年)|装个.{0,4}(?:月|年)/;
const PAST_CUES = /上次|以前|之前|此前|先前|前面|过去|曾经|后来|当时|去年|前年|做过|用过|买了|出现过|发生过/;
const CURRENT_CUES = /现在|目前|当前|这次|这批|正在|还没|尚未|基本上都是/;
const GENERAL_CUES = /一般|通常|平时|往往|都是|行业|市场上/;
const ESTIMATE_CUES = /应该|大概|大约|估计|差不多|左右|上下|也不多吧|来万|多万|[一二三四五六七八九两]{2}十万/;
const OPINION_CUES = /认为|觉得|看来|无所谓|敏感|优势|好(?:多了|一些|一点|不少)|(?:更|挺|很|比较)好|好的|不到位|风险.{0,3}(?:高|大)|不划算|划算|不多/;

type PropositionSeed = {
  span: string;
  subject?: SemanticBusinessSubject;
  family?: BusinessMeaningFamily;
  predicate?: string;
  object?: string;
  condition?: string;
  comparison?: string;
  qualifier?: string;
};

function unique<T>(items: T[]) {
  return Array.from(new Set(items));
}

function compact(text: string) {
  return text.replace(/\s+/g, "").trim();
}

function clausesOf(input: string) {
  const clauses = input.split(/[。！？!?；;]/).flatMap(part => part.split(/[，,]/)).map(item => item.trim()).filter(Boolean);
  return clauses.length ? clauses : [input.trim()].filter(Boolean);
}

function speakerRoleOf(input: string): SpeakerRole {
  const text = compact(input);
  const companySelf = /我司|本厂|我们公司|我们(?:的)?(?:销售|客服|生产|品质|质检|团队|员工|制度|流程)|(?:销售|客服|生产|品质|质检|团队|员工|制度|流程).{0,12}我们/.test(text)
    || /我们.{0,24}(?:规定|原则|碰到|例外|会审|审批|补发|核算|管理|监管)|(?:向|给)客户/.test(text);
  const supplierToCustomer = /(?:我们|我).{0,20}(?:客户|老客户|给到你|承诺|提供|服务|建议).{0,20}(?:退|换|报告|报关|订单|不做|服务)?/.test(text);
  const internalManagement = /(?:工资|提成|产前会|内部|管理|监管|互检|巡检|成品检|换了人|创造价值|老客户).{0,24}(?:我们|我|销售|客服|生产|人员|制度|流程|做|建议)?/.test(text);
  if (companySelf || supplierToCustomer || internalManagement) return "INTERNAL_COMPANY";
  if (/(?:别家|别人|他们|供应商).{0,20}(?:说|表示|认为).{0,30}(?:转述|未核实|没有核实|还没核实)/.test(text)) return "THIRD_PARTY_NARRATOR";
  if (/他们|别人|别家|人家|其他工厂|经销商|供应商/.test(text) && !/(?:^|[，,。！？!?])我(?:们)?/.test(text)) return "THIRD_PARTY_NARRATOR";
  if (/我|我们|我的|我们的|您|你/.test(text)) return "CUSTOMER";
  return "UNKNOWN";
}

function subjectsOf(text: string) {
  return unique(SUBJECT_RULES.filter(rule => rule.patterns.some(pattern => pattern.test(text))).map(rule => rule.subject));
}

function quantitiesOf(text: string): PropositionQuantity[] {
  const matches = text.match(/\d+米[零〇一二三四五六七八九]{1,3}|\d+(?:\.\d+)?\s*(?:[-到至~—]\s*\d+(?:\.\d+)?)?\s*(?:来?万|多万|万元?|元|块钱?|天|包|件|个|批|%|％|厘米|毫米|米)|[一二三四五六七八九两]{2}(?:十万|百万)|[一二三四五六七八九两]百多万|[一二三四五六七八九两]\s*(?:包|件|批)/g) || [];
  return unique(matches.map(item => item.replace(/\s+/g, ""))).map(item => {
    const unit = item.match(/(万元?|万|元|块钱?|天|包|件|个|批|%|％|厘米|毫米|米)(?:[零〇一二三四五六七八九]{1,3})?$/)?.[1] || (/万/.test(item) ? "万" : "");
    const kind = /天$/.test(item) ? "DURATION" as const
      : /%|％/.test(item) ? "PERCENTAGE" as const
      : /厘米|毫米|米(?:[零〇一二三四五六七八九]{1,3})?$/.test(item) ? "DIMENSION" as const
      : /[-到至~—]|[一二三四五六七八九两]{2}十万/.test(item) ? "RANGE" as const
      : /万/.test(item) ? "AMOUNT" as const
      : "QUANTITY" as const;
    return { text: item, kind, unit, approximate: /来|多|左右|上下|[一二三四五六七八九两]{2}十万/.test(item) };
  });
}

function propositionTenseOf(text: string): PropositionTense {
  if (/(?:合作|开始|下单|采购)之前/.test(text)) return "GENERAL";
  if (PAST_CUES.test(text) || /原来/.test(text)) return "PAST";
  if (CURRENT_CUES.test(text) || /现买|现做/.test(text)) return "CURRENT";
  if (FUTURE_CUES.test(text)) return "FUTURE";
  if (GENERAL_CUES.test(text)) return "GENERAL";
  return "UNKNOWN";
}

function propositionModalityOf(text: string): PropositionModality {
  if (/(?:不是|并非)(?:说)?(?:现在|目前|已经)|没有(?:说|表示).{0,8}(?:已经|现在)/.test(text)) return "HYPOTHETICAL";
  if (CONDITION_CUES.test(text) || /(?:合作|开始|下单|采购)之前|看订单|按订单|订单.{0,8}(?:才|就|再)|有生意.{0,6}就/.test(text)) return "CONDITIONAL";
  if (ESTIMATE_CUES.test(text)) return "ESTIMATE";
  if (/可能|也许|或许|不一定/.test(text)) return "POSSIBLE";
  if (OPINION_CUES.test(text)) return "OPINION";
  if (/假设|假如|要是/.test(text)) return "HYPOTHETICAL";
  if (subjectsOf(text).length || quantitiesOf(text).length) return "ACTUAL";
  return "UNKNOWN";
}

function attributionOf(text: string): PropositionAttribution {
  if (/他们|别人|别家|人家|经销商|(?:^|[，,。！？!?])?他(?:说|表示|认为)/.test(text)) return "THIRD_PARTY";
  if (/你们|贵司|供应商/.test(text)) return "SUPPLIER";
  if (/我们|我司|本厂/.test(text)) return "CUSTOMER_COMPANY";
  if (/我说|^我(?:再|去|做|拿|懒)/.test(text)) return "CUSTOMER_SELF";
  if (/行业|市场|国外|国内|美国|泰国|越南/.test(text)) return "INDUSTRY";
  return "UNKNOWN";
}

function isSupplierCapabilityClaim(text: string) {
  return /你们|贵司|供应商/.test(text)
    && /不做|不能做|做不了|能做|能力|范围/.test(text)
    && /材料|材种|产品|加工|业务|服务|能力|范围|小众/.test(text);
}

function familyOf(text: string, subjects: SemanticBusinessSubject[]): BusinessMeaningFamily {
  if (/对接|沟通|自己聊|懒得|太差|差劲|糟|失望|不满意|窝火/.test(text)) return "RELATIONSHIP_SIGNAL";
  if (isSupplierCapabilityClaim(text)) return "SUPPLIER_CAPABILITY";
  if (/烘|工艺|技术|加工/.test(text) && /好|不到位|差|关键|风险/.test(text)) return "PROCESS_JUDGMENT";
  if (/风险|开裂|售后|不稳/.test(text)) return "QUALITY_RISK";
  if (/指定|要求|认可|说清楚/.test(text)) return "PRODUCT_REQUIREMENT";
  if (/采购|买|进货|备货|库存|囤货|看订单|按订单/.test(text)) return "PROCUREMENT_PRACTICE";
  if (/木工|生产|现做|加工|做(?:得|的)?不多/.test(text)) return "PRODUCTION_PRACTICE";
  if (/价格|成本|核算|体量|金额|单子.{0,6}(?:万|大|小)|\d+.*万/.test(text) || quantitiesOf(text).some(item => ["AMOUNT", "RANGE"].includes(item.kind))) return "COMMERCIAL_ECONOMICS";
  if (/拒绝|走多远|不考虑|不合作|有机会|愿意/.test(text)) return "CUSTOMER_DECISION";
  if (subjects.includes("DELIVERY")) return "DELIVERY_CONTEXT";
  if (subjects.includes("MATERIAL") && /来源|材种|材料/.test(text)) return "MATERIAL_KNOWLEDGE";
  return "OPERATING_CONTEXT";
}

function predicateOf(text: string, family: BusinessMeaningFamily) {
  if (/走多远|滚|离远|太差|差劲|糟|失望|不满意|窝火/.test(text)) return "STRONG_NEGATIVE_STANCE";
  if (/不做|不能做/.test(text) && family === "SUPPLIER_CAPABILITY") return "CAPABILITY_LIMIT_CLAIM";
  if (/核算/.test(text)) return "ACCOUNT_SEPARATELY";
  if (/指定|要求/.test(text)) return "SPECIFY_REQUIREMENT";
  if (/认可/.test(text)) return "REQUIRE_RECOGNITION";
  if (/说清楚/.test(text)) return "CLARIFY_BEFORE_COOPERATION";
  if (/现买/.test(text)) return "BUY_ON_DEMAND";
  if (/现做/.test(text)) return "MAKE_ON_DEMAND";
  if (/不(?:自己|自行)?采购|不采购/.test(text)) return "DO_NOT_SELF_PURCHASE";
  if (/采购|去买|买材料/.test(text)) return "PURCHASE";
  if (/先送|看看货|同一个批次/.test(text)) return "VALIDATE_THEN_CONTINUE_BATCH";
  if (/不一样|不同|对比|比(?!较|如).{1,}/.test(text)) return "COMPARE";
  if (/不到位/.test(text)) return "NEGATIVE_PROCESS_JUDGMENT";
  if (/风险/.test(text)) return "RISK_ASSESSMENT";
  if (/懒得.{0,5}对接|对接.{0,8}懒得/.test(text)) return "COMMUNICATION_FATIGUE";
  if (/做(?:得|的)?不多|也不多|没那么多/.test(text)) return "LIMITED_SCALE";
  if (/有生意.{0,6}做/.test(text)) return "CONDITIONAL_OPERATION";
  return family.endsWith("PRACTICE") ? "OPERATING_PRACTICE" : "STATEMENT";
}

function meaningPolarity(text: string) {
  const withoutHighRequirement = text
    .replace(/(?:要求|标准)(?:比较|较|很|挺|特别|更)?高/g, "")
    .replace(/(?:不是|并非|没有|并没有).{0,6}(?:嫌|说|认为|觉得)?.{0,4}(?:价格|报价|费用|成本).{0,4}(?:高|贵)/g, "");
  return /不|没|未|贵|高|麻烦|问题|开裂|不能/.test(withoutHighRequirement) ? "NEGATIVE" : "NEUTRAL";
}

function propositionSeeds(communication: string): PropositionSeed[] {
  const clauses = clausesOf(communication).map(compact).filter(Boolean);
  const seeds: PropositionSeed[] = clauses.map(span => ({ span }));
  const document = compact(communication);
  if (isSupplierCapabilityClaim(document)) {
    seeds.push({ span: document, subject: "COMPANY_CAPABILITY", family: "SUPPLIER_CAPABILITY", predicate: "CAPABILITY_LIMIT_CLAIM" });
  }
  if (/(?:合作|交易|下单)之前/.test(document) && /说清楚|讲清楚|确认清楚/.test(document)) {
    seeds.push({ span: document, subject: "ORDER", family: "OPERATING_CONTEXT", predicate: "PRE_COOPERATION_CLARIFICATION", condition: "合作之前" });
  }
  if (/订单.{0,12}材料/.test(document) && /采购.{0,12}材料/.test(document)) {
    seeds.push({ span: document, subject: "ORDER", family: "PROCUREMENT_PRACTICE", predicate: "ORDER_DETERMINES_MATERIAL", condition: "按订单材料" });
    seeds.push({ span: document, subject: "PURCHASE", family: "PROCUREMENT_PRACTICE", predicate: "PURCHASE_MATCHES_ORDER", condition: "订单确定后" });
  }
  for (const clause of clauses) {
    if (/现买/.test(clause) && /现做/.test(clause)) {
      seeds.push({ span: clause, subject: "PURCHASE", family: "PROCUREMENT_PRACTICE", predicate: "BUY_ON_DEMAND", object: "材料" });
      seeds.push({ span: clause, subject: "PROCESS", family: "PRODUCTION_PRACTICE", predicate: "MAKE_ON_DEMAND", object: "材料" });
    }
    if (/先送/.test(clause) && /看看货/.test(clause)) seeds.push({ span: clause, subject: "ORDER", family: "DELIVERY_CONTEXT", predicate: "INSPECT_INITIAL_QUANTITY", condition: "先验货" });
    if (/同一个批次/.test(clause) && /再送/.test(clause)) seeds.push({ span: clause, subject: "QUALITY", family: "QUALITY_RISK", predicate: "CONTINUE_SAME_BATCH", condition: "验货后" });
    if (/订单.{0,8}材料/.test(clause) && /采购.{0,8}材料/.test(clause)) {
      seeds.push({ span: clause, subject: "ORDER", family: "PROCUREMENT_PRACTICE", predicate: "ORDER_DETERMINES_MATERIAL", condition: "按订单材料" });
      seeds.push({ span: clause, subject: "PURCHASE", family: "PROCUREMENT_PRACTICE", predicate: "PURCHASE_MATCHES_ORDER", condition: "订单确定后" });
    }
    if (/经销商/.test(clause) && /指定.{0,8}材料/.test(clause)) {
      seeds.push({ span: clause, subject: "MATERIAL", family: "PROCUREMENT_PRACTICE", predicate: "DISTRIBUTOR_SPECIFIES_MATERIAL", condition: /不看订单/.test(clause) ? "不按订单决定" : "" });
    }
  }
  return seeds;
}

function hasInformativePredicate(text: string) {
  return /是|有|没有|没|未|会|可以|能够|需要|要|来|去|做|拿|给|发|讲|联系|缺少|完成|符合|要求|开始|结束|使用|采用|整理|跟进|支付|收取|报价|下单|交付|取/.test(text)
    || quantitiesOf(text).length > 0
    || CONDITION_CUES.test(text)
    || PAST_CUES.test(text)
    || CURRENT_CUES.test(text)
    || FUTURE_CUES.test(text);
}

export function extractBusinessPropositions(communication: string): BusinessProposition[] {
  const documentSubjects = subjectsOf(compact(communication));
  const propositions: BusinessProposition[] = [];
  for (const seed of propositionSeeds(communication)) {
    const localSubjects = subjectsOf(seed.span);
    const family = seed.family ?? familyOf(seed.span, localSubjects);
    const attribution = attributionOf(seed.span);
    const modality = propositionModalityOf(seed.span);
    const quantities = quantitiesOf(seed.span);
    const familySubject: SemanticBusinessSubject | undefined = family === "RELATIONSHIP_SIGNAL" && /服务|客服|售后|对接|沟通/.test(seed.span) ? "SERVICE"
      : family === "SUPPLIER_CAPABILITY" ? "COMPANY_CAPABILITY"
      : family === "PROCESS_JUDGMENT" ? "PROCESS"
      : undefined;
    const contextualReference = /^(?:这|这个|这种|该|它|其|这些|那些|其中)/.test(seed.span);
    const subject = seed.subject ?? familySubject ?? localSubjects[0] ?? (contextualReference ? documentSubjects[0] : undefined) ?? "UNKNOWN";
    const predicate = seed.predicate ?? predicateOf(seed.span, family);
    const condition = seed.condition ?? (seed.span.match(/(?:如果|假如|要是|按[^，。；]{0,10}(?:订单|单子)|看(?:订单|单子)|有生意)[^，。；]{0,24}/)?.[0] || "");
    const comparison = seed.comparison ?? (seed.span.match(/[^，。；]{0,16}(?:不一样|不同|对比|比(?!较|如))[^，。；]{0,20}/)?.[0] || "");
    const qualifier = seed.qualifier ?? (seed.span.match(/应该|大概|大约|估计|可能|不一定|也不多吧|来万|多万/)?.[0] || "");
    const implicitTarget = subject === "UNKNOWN"
      || (family === "PROCESS_JUDGMENT" && attribution === "UNKNOWN" && !/比|国内|国外|具体|产品|材料/.test(seed.span));
    const confidence: SemanticConfidence = implicitTarget || (family === "RELATIONSHIP_SIGNAL" && !/对接/.test(seed.span)) ? "LOW"
      : ["ESTIMATE", "POSSIBLE", "CONDITIONAL", "HYPOTHETICAL"].includes(modality) ? "MEDIUM"
      : "HIGH";
    const key = `${seed.span}|${subject}|${predicate}`;
    const ungroundedGenericFragment = subject === "UNKNOWN" && family === "OPERATING_CONTEXT" && predicate === "STATEMENT"
      && !quantities.length && !condition && !comparison && !hasInformativePredicate(seed.span)
      && !QUESTION_CUES.test(seed.span);
    if (ungroundedGenericFragment) continue;
    if (propositions.some(item => `${item.textSpan}|${item.subject}|${item.predicate}` === key)) continue;
    propositions.push({
      id: `prop-${String(propositions.length + 1).padStart(2, "0")}`,
      textSpan: seed.span,
      subject,
      predicate,
      object: seed.object ?? (subject === "UNKNOWN" ? "待确认对象" : subject),
      qualifier,
      condition,
      comparison,
      temporal: propositionTenseOf(seed.span),
      modality,
      attribution,
      confidence,
      family,
      quantities
    });
  }
  return propositions;
}

function modalityOf(text: string): MeaningModality {
  if (CONDITION_CUES.test(text)) return "CONDITIONAL";
  if (ESTIMATE_CUES.test(text)) return "ESTIMATE";
  if (POSSIBILITY_CUES.test(text)) return "POSSIBILITY";
  if (OPINION_CUES.test(text)) return "OPINION";
  if (FUTURE_CUES.test(text) || /(?:会|将|要).{0,12}(?:开裂|出问题|麻烦|影响|不稳)/.test(text)) return "EXPECTED_FUTURE";
  if (PAST_CUES.test(text)) return "ACTUAL_PAST";
  if (CURRENT_CUES.test(text)) return "ACTUAL_CURRENT";
  return "UNKNOWN";
}

function temporalOf(modality: MeaningModality): SemanticTemporal {
  if (modality === "ACTUAL_PAST") return "PAST_EVENT";
  if (["EXPECTED_FUTURE", "HYPOTHETICAL", "CONDITIONAL", "POSSIBILITY"].includes(modality)) return "FUTURE_EXPECTATION";
  if (modality === "ACTUAL_CURRENT") return "CURRENT_CASE";
  return "UNSPECIFIED";
}

function sourceTypeOf(text: string): MeaningSourceType {
  return /他们|别人|别家|客户说|人家/.test(text) ? "CUSTOMER_REPORTED_THIRD_PARTY" : "CUSTOMER_EXPLICIT";
}

function certaintyOf(type: MeaningUnitType, subject: SemanticBusinessSubject, modality: MeaningModality): SemanticConfidence {
  if (subject === "UNKNOWN") return "LOW";
  if (["CONDITIONAL", "POSSIBILITY", "HYPOTHETICAL"].includes(modality)) return "MEDIUM";
  if (["CONSTRAINT", "REJECTION", "TRIAL_INTENT", "BUSINESS_PRACTICE", "ECONOMIC_JUDGMENT", "CUSTOMER_EXPERIENCE"].includes(type)) return "HIGH";
  return "MEDIUM";
}

function groundingFor(type: MeaningUnitType, subject: SemanticBusinessSubject, text: string): GroundingRequirement {
  const enterpriseGuarantee = /你们|贵司|公司/.test(text) || /保证|标准|可控|做到/.test(text);
  if (enterpriseGuarantee && ["MATERIAL", "APPEARANCE", "PROCESS", "QUALITY", "COMPANY_CAPABILITY", "WARRANTY"].includes(subject)) return "APPROVED_SOURCE_REQUIRED";
  if (type === "KNOWLEDGE_QUERY" && ["MATERIAL", "APPEARANCE", "PROCESS", "QUALITY"].includes(subject)) return "GENERAL_KNOWLEDGE_ALLOWED";
  if (["CUSTOMER_EXPERIENCE", "BUSINESS_FACT", "FOLLOW_UP"].includes(type)) return "CUSTOMER_CONTEXT_REQUIRED";
  return "CLARIFICATION_REQUIRED";
}

function implication(type: BusinessImplicationType, subject: SemanticBusinessSubject, ids: string[], certainty: SemanticConfidence = "HIGH"): BusinessImplication {
  return { type, subject, inference: true, certainty, basedOnMeaningUnitIds: unique(ids) };
}

function eventActionOf(proposition: BusinessProposition) {
  if (proposition.predicate !== "STATEMENT") return proposition.predicate;
  return proposition.textSpan.match(/联系|宣讲|讲|报价|支付|付款|收款|发货|交付|下单|跟进|整理|准备|展示|使用|采用|符合|完成|取|拿|来|做|给|发|问/)?.[0] || "STATE";
}

function eventTimeOf(proposition: BusinessProposition) {
  return proposition.textSpan.match(/今天晚上|今晚|明天|今天|昨天|去年|前年|今年|下半年|晚上|白天|现在|目前|当前|以前|之前|过去|以后|未来/)?.[0] || "";
}

function propositionFactStatus(proposition: BusinessProposition): CustomerFactStatus {
  if (proposition.confidence === "LOW" || (proposition.subject === "UNKNOWN" && proposition.object === "待确认对象")) return "AMBIGUOUS";
  if (["OPINION", "ESTIMATE", "POSSIBLE", "HYPOTHETICAL"].includes(proposition.modality)) return "INFERRED_HYPOTHESIS";
  return "EXPLICIT_FACT";
}

function buildUnderstanding(communication: string, propositions: BusinessProposition[], units: MeaningUnit[]) {
  const hasQuestionPunctuation = /[？?]/.test(communication);
  const linguisticQuestion = QUESTION_CUES.test(communication) && (hasQuestionPunctuation || propositions.length <= 2);
  const dialogue = hasQuestionPunctuation && /\r?\n/.test(communication) && /(?:^|[\r\n，,。])(?:对|对啊|是|是的|没错)(?:[，,。！!]|$)/.test(communication);
  const explicitRequest = /(?:请|麻烦|帮(?:我|忙)?|劳驾).{0,12}(?:发|给|拿|做|查|确认|报(?:个)?价|寄)|(?:给我|帮我).{0,8}(?:发|报|寄|查)|发.{0,8}(?:资料|目录|方案).{0,4}(?:给我|给我们)|把.{0,8}(?:资料|目录|方案).{0,4}(?:发|给)|(?:能否|能不能|可不可以).{0,12}(?:发|给|报|寄|查|确认)|(?:想|希望|需要)(?:先|再)?(?:了解|确认|核实|看看)|(?:优惠|便宜|折扣|让价).{0,3}(?:一点|一些|点)?[。！!]*$/.test(communication);
  const instruction = !hasQuestionPunctuation && /(?:^|[，,。；;])(?:你|让|请|把).{0,14}(?:发|给|拿|做|报|查|确认)/.test(communication);
  const utteranceType = dialogue ? "DIALOGUE" as const
    : explicitRequest ? "REQUEST" as const
    : linguisticQuestion ? "QUESTION" as const
    : instruction ? "INSTRUCTION" as const
    : propositions.length ? "STATEMENT" as const
    : "FRAGMENT" as const;
  const speakerRole = speakerRoleOf(communication);
  const evidenceClauses = clausesOf(communication).map(compact).filter(Boolean);
  const evidenceSpans = evidenceClauses.map((textSpan, index) => {
    const propositionIds = propositions.filter(item => item.textSpan === textSpan || item.textSpan.includes(textSpan) || textSpan.includes(item.textSpan)).map(item => item.id);
    return { id: `evidence-${String(index + 1).padStart(2, "0")}`, textSpan, propositionIds, confidence: propositionIds.length ? "HIGH" as const : "LOW" as const };
  });
  const coveredCharacters = evidenceSpans.filter(item => item.propositionIds.length).reduce((total, item) => total + item.textSpan.length, 0);
  const evidenceCharacters = evidenceSpans.reduce((total, item) => total + item.textSpan.length, 0);
  const evidenceCoverage = evidenceCharacters ? Number((coveredCharacters * 100 / evidenceCharacters).toFixed(2)) : 0;
  const events: EventFrame[] = propositions.map((proposition, index) => ({
    id: `event-${String(index + 1).padStart(2, "0")}`,
    sourcePropositionIds: [proposition.id],
    textSpan: proposition.textSpan,
    actor: proposition.attribution === "UNKNOWN" ? "" : proposition.attribution,
    action: eventActionOf(proposition),
    object: proposition.object === "待确认对象" ? "" : proposition.object,
    target: proposition.subject === "UNKNOWN" ? "" : proposition.subject,
    condition: proposition.condition,
    time: eventTimeOf(proposition),
    status: /还没|尚未|未完成|没.{0,6}完/.test(proposition.textSpan) ? "INCOMPLETE" : /符合|认可|完成|好了/.test(proposition.textSpan) ? "CONFIRMED_OR_COMPLETE" : "STATED",
    attribution: proposition.attribution,
    factStatus: propositionFactStatus(proposition),
    confidence: proposition.confidence
  }));
  const explicitContentSummary = evidenceSpans.map(item => item.textSpan).join("；").slice(0, 260);
  const missingInformation = unique([
    ...(events.some(event => !event.actor) ? ["actor"] : []),
    ...(events.some(event => !event.object && !event.target) ? ["object"] : []),
    ...(events.some(event => event.factStatus === "AMBIGUOUS") ? ["reference"] : [])
  ]);
  const uncertainty = unique(events.filter(event => event.factStatus !== "EXPLICIT_FACT").map(event => `${event.id}:${event.factStatus}`));
  const hasPractice = units.some(unit => unit.type === "BUSINESS_PRACTICE");
  const hasJudgment = units.some(unit => ["BUSINESS_JUDGMENT", "ECONOMIC_JUDGMENT", "RISK_CONCERN"].includes(unit.type));
  const explicitNeedUnit = units.find(unit => ["QUESTION", "REQUEST", "KNOWLEDGE_QUERY", "OBJECTION"].includes(unit.type));
  const internalStatement = speakerRole === "INTERNAL_COMPANY" && utteranceType === "STATEMENT";
  const internalPracticeCue = internalStatement && /流程|制度|规定|原则|管理|监管|审批|会审|检验|质检|负责|服务|提供|建议|核算|团队|例外|补发/.test(communication);
  const uncertaintyCue = /不清|不明确|不知道|还不知道|没确认|未确认|待确认|待查|还要核对|还得查|没讲清|说不准|没定|未定|不确定|究竟.*(?:还|待)|到底.*(?:还|待)/.test(communication);
  const unresolvedReference = /(?:按|照|还是|就是|那个|这个|之前说的).{0,8}(?:那个|这个|来|办|做)?/.test(communication)
    && !propositions.some(item => item.subject !== "UNKNOWN" && item.confidence === "HIGH");
  const bareReference = /^(?:还是|就|按|照)?(?:之前说的)?(?:那个|这个|那件事|这件事)(?:来|办|做)?[。！!？?]*$/.test(communication.trim());
  const explicitNoAction = /不用处理|无需处理|不用跟进|无需跟进|不需要回复|只(?:是)?记录|先记录|暂时不用动作|不需要动作/.test(communication);
  const actionableObjection = speakerRole !== "INTERNAL_COMPANY" && explicitNeedUnit?.type === "OBJECTION" && explicitNeedUnit.certainty !== "LOW";
  const recommendedBehavior = explicitNoAction ? "NO_ACTION" as const
    : utteranceType === "FRAGMENT" ? "ASK_CLARIFICATION" as const
    : (uncertaintyCue || unresolvedReference || bareReference) && evidenceSpans.length <= 2 ? "ASK_CLARIFICATION" as const
    : utteranceType === "QUESTION" ? (propositions.some(item => item.subject !== "UNKNOWN") ? "ANSWER" as const : "ASK_CLARIFICATION" as const)
    : utteranceType === "REQUEST" ? "PROPOSE_NEXT_ACTION" as const
    : actionableObjection ? "PROPOSE_NEXT_ACTION" as const
    : utteranceType === "DIALOGUE" || evidenceSpans.length >= 2 || events.length >= 3 ? "STRUCTURE" as const
    : internalPracticeCue ? "RECORD_PRACTICE" as const
    : hasPractice ? "RECORD_PRACTICE" as const
    : hasJudgment ? "RECORD_JUDGMENT" as const
    : units.some(unit => ["BUSINESS_FACT", "STATUS", "CUSTOMER_EXPERIENCE", "REQUIREMENT", "CONSTRAINT"].includes(unit.type)) ? "RECORD_FACT" as const
    : "ACKNOWLEDGE" as const;
  const explicitNeed = internalStatement || explicitNoAction ? ""
    : explicitNeedUnit?.target || (utteranceType === "QUESTION" || utteranceType === "REQUEST" ? unique(propositions.map(item => item.subject).filter(item => item !== "UNKNOWN")).join("、") : "");
  const factStatuses = unique(events.map(event => event.factStatus));
  const factStatus: CustomerFactStatus = !events.length ? "UNKNOWN"
    : factStatuses.includes("AMBIGUOUS") ? "AMBIGUOUS"
    : factStatuses.includes("INFERRED_HYPOTHESIS") ? "INFERRED_HYPOTHESIS"
    : "EXPLICIT_FACT";
  const needDecision = recommendedBehavior === "ASK_CLARIFICATION" ? "CLARIFY" as const
    : explicitNeed && (["QUESTION", "REQUEST"].includes(utteranceType) || actionableObjection) ? "ACTIONABLE" as const
    : "NONE" as const;
  const actionableNeedConfidence: SemanticConfidence = needDecision !== "ACTIONABLE" ? "LOW"
    : missingInformation.includes("reference") || evidenceCoverage < 70 ? "MEDIUM"
    : "HIGH";
  const retrievalAuthorized = needDecision === "ACTIONABLE"
    && actionableNeedConfidence !== "LOW"
    && ["ANSWER", "PROPOSE_NEXT_ACTION"].includes(recommendedBehavior)
    && Boolean(explicitNeed)
    && propositions.some(item => item.subject !== "UNKNOWN" && item.confidence !== "LOW");
  return { utteranceType, speakerRole, evidenceSpans, evidenceCoverage, events, factStatus, explicitContentSummary, explicitNeed, inferredNeed: "", uncertainty, missingInformation, recommendedBehavior, needDecision, actionableNeedConfidence, retrievalAuthorized };
}

export function extractMeaningAnalysis(communication: string): MeaningAnalysis {
  const text = compact(communication);
  const clauses = clausesOf(communication).map(compact).filter(Boolean);
  const documentSubjects = subjectsOf(text);
  const propositions = extractBusinessPropositions(communication);
  const units: MeaningUnit[] = [];
  const add = (type: MeaningUnitType, subject: SemanticBusinessSubject, span: string, target = "", overrides: Partial<Pick<MeaningUnit, "polarity" | "modality" | "groundingRequirement" | "sourceType" | "certainty" | "family" | "attribution" | "quantities" | "temporal">> = {}) => {
    const normalizedSpan = span || text;
    const modality = overrides.modality ?? modalityOf(normalizedSpan);
    const proposition = propositions.find(item => item.textSpan === normalizedSpan && (item.subject === subject || item.subject === "UNKNOWN"));
    const key = `${type}|${subject}|${normalizedSpan}`;
    if (units.some(unit => `${unit.type}|${unit.subject}|${unit.textSpan}` === key)) return;
    const attribution = overrides.attribution ?? proposition?.attribution ?? attributionOf(normalizedSpan);
    const factStatus: CustomerFactStatus = ["BUSINESS_JUDGMENT", "ECONOMIC_JUDGMENT", "RISK_CONCERN"].includes(type)
      || ["ESTIMATE", "OPINION", "POSSIBILITY", "CONDITIONAL", "HYPOTHETICAL"].includes(modality)
      ? "INFERRED_HYPOTHESIS"
      : subject === "UNKNOWN" && attribution === "UNKNOWN" ? "AMBIGUOUS"
      : "EXPLICIT_FACT";
    units.push({
      id: `mu-${String(units.length + 1).padStart(2, "0")}`,
      type,
      subject,
      target,
      polarity: overrides.polarity ?? (["QUESTION", "KNOWLEDGE_QUERY"].includes(type) ? "NEUTRAL" : meaningPolarity(normalizedSpan)),
      temporal: overrides.temporal ?? temporalOf(modality),
      modality,
      certainty: overrides.certainty ?? certaintyOf(type, subject, modality),
      sourceType: overrides.sourceType ?? sourceTypeOf(normalizedSpan),
      family: overrides.family ?? proposition?.family ?? familyOf(normalizedSpan, subjectsOf(normalizedSpan)),
      attribution,
      factStatus,
      quantities: overrides.quantities ?? proposition?.quantities ?? quantitiesOf(normalizedSpan),
      textSpan: normalizedSpan,
      groundingRequirement: overrides.groundingRequirement ?? groundingFor(type, subject, normalizedSpan)
    });
  };

  for (const proposition of propositions) {
    const modality: MeaningModality = proposition.modality === "CONDITIONAL" ? "CONDITIONAL"
      : proposition.modality === "HYPOTHETICAL" ? "HYPOTHETICAL"
      : proposition.modality === "POSSIBLE" ? "POSSIBILITY"
      : proposition.modality === "ESTIMATE" ? "ESTIMATE"
      : proposition.modality === "OPINION" ? "OPINION"
      : proposition.temporal === "PAST" ? "ACTUAL_PAST"
      : proposition.temporal === "CURRENT" ? "ACTUAL_CURRENT"
      : proposition.temporal === "FUTURE" ? "EXPECTED_FUTURE"
      : "UNKNOWN";
    const temporal: SemanticTemporal = proposition.temporal === "PAST" ? "PAST_EVENT"
      : proposition.temporal === "CURRENT" ? "CURRENT_CASE"
      : proposition.temporal === "FUTURE" ? "FUTURE_EXPECTATION"
      : proposition.temporal === "GENERAL" ? "GENERAL_POLICY"
      : temporalOf(modality);
    const type: MeaningUnitType = proposition.predicate === "COMMUNICATION_FATIGUE" || proposition.predicate === "STRONG_NEGATIVE_STANCE"
      ? "RELATIONSHIP_SIGNAL"
      : ["ACCOUNT_SEPARATELY", "PRE_COOPERATION_CLARIFICATION", "DISTRIBUTOR_SPECIFIES_MATERIAL", "INSPECT_INITIAL_QUANTITY", "CONTINUE_SAME_BATCH", "VALIDATE_THEN_CONTINUE_BATCH"].includes(proposition.predicate)
        ? "BUSINESS_PRACTICE"
      : proposition.family === "PROCUREMENT_PRACTICE" || proposition.family === "PRODUCTION_PRACTICE"
        ? "BUSINESS_PRACTICE"
        : proposition.family === "PRODUCT_REQUIREMENT"
          ? "REQUIREMENT"
          : proposition.family === "COMMERCIAL_ECONOMICS"
            ? "ECONOMIC_JUDGMENT"
            : ["PROCESS_JUDGMENT", "SUPPLIER_CAPABILITY"].includes(proposition.family)
              ? "BUSINESS_JUDGMENT"
              : proposition.family === "QUALITY_RISK"
                ? (proposition.temporal === "FUTURE" || ["CONDITIONAL", "POSSIBLE", "HYPOTHETICAL"].includes(proposition.modality) || /风险|担心|怕/.test(proposition.textSpan) ? "RISK_CONCERN" : /开裂|裂了|裂开/.test(proposition.textSpan) ? "BUSINESS_FACT" : "BUSINESS_JUDGMENT")
                : proposition.family === "CUSTOMER_DECISION" && proposition.predicate === "STRONG_NEGATIVE_STANCE"
                  ? "RELATIONSHIP_SIGNAL"
                  : "BUSINESS_FACT";
    const groundingRequirement: GroundingRequirement = proposition.family === "SUPPLIER_CAPABILITY"
      ? "APPROVED_SOURCE_REQUIRED"
      : groundingFor(type, proposition.subject, proposition.textSpan);
    add(type, proposition.subject, proposition.textSpan, proposition.object, {
      modality,
      temporal,
      certainty: proposition.confidence,
      family: proposition.family,
      attribution: proposition.attribution,
      quantities: proposition.quantities,
      groundingRequirement,
      polarity: /不到位|风险.{0,3}(?:高|大)|走多远|懒得|不做|不认可/.test(proposition.textSpan) ? "NEGATIVE" : "NEUTRAL"
    });
  }

  for (const clause of clauses) {
    const subjects = subjectsOf(clause);
    const contextualSubjects = unique([...subjects, ...documentSubjects]);
    const subject = contextualSubjects[0] ?? "UNKNOWN";
    const isQuestion = QUESTION_CUES.test(clause);

    if (/(?:价格|价钱|报价|费用|成本).{0,8}(?:高|贵|多)|(?:高|贵|多).{0,5}(?:价格|价钱|报价|费用|成本|钱)|钱.{0,4}(?:多|高)|(?:卖|报)得?(?:太|更|比较)?贵|(?:太|更|比较)贵(?!司)|比(?!较).{1,12}(?:贵|价格高|报价高|费用高|成本高)/.test(clause)) add("OBJECTION", "PRICE", clause, "price");
    if (contextualSubjects.includes("PRICE") && /有点高|偏高|太高|贵(?:了|不少)?/.test(clause)) add("OBJECTION", "PRICE", clause, "price");
    if (/比(?!较).{1,10}(?:贵|高|便宜|划算)|(?:比较|对比).{0,10}(?:价格|成本|方案|产品|材料|供应|对象|差异)|哪个|哪种/.test(clause)) add("COMPARISON", /贵|价格|价钱|钱|报价/.test(clause) ? "PRICE" : subject, clause, "alternative");
    if (/(?:不能|不得|必须|不要|不许|要求).{0,12}(?:带|露|有|用|做|出现|超过|低于|高于)/.test(clause)) add("CONSTRAINT", subject === "UNKNOWN" ? "PRODUCT" : subject, clause, "required boundary");
    if (/缺少|缺乏|没有.{0,8}(?:人|人员|资料|文件|文字|能力)|(?:还没|尚未).{0,8}(?:完成|建完|做完|准备好|到位)|未完成|没.{0,8}完|除非/.test(clause)) add("CONSTRAINT", subject, clause, "stated constraint");
    if (/(?:^|我|我们)(?:现在)?(?:不做|不买|不要|不考虑|不用)(?!.*(?:以后|再说|暂时))/.test(clause)) add("REJECTION", subject === "UNKNOWN" ? "PRODUCT" : subject, clause, "rejected option");
    if (/(?:有|来|碰到).{0,5}(?:单|订单).{0,5}(?:先)?试|(?:先试|试试|试单|试一单)/.test(clause)) add("TRIAL_INTENT", subjects.includes("ORDER") ? "ORDER" : subject, clause, "trial condition");
    if (/愿意|可以试|先看看效果|有机会再/.test(clause)) add("WILLINGNESS", subject, clause, "conditional continuation");
    if (/按.{0,4}(?:订单|单子).{0,8}(?:采购|买|进货)|(?:有|来|来了).{0,4}(?:订单|单子).{0,5}(?:才|再)(?:采购|买|进货)|(?:不|没|不会|不可能).{0,6}(?:备库存|囤货|放库存)|仓库.{0,8}(?:不放|放不了|放多少)|自己(?:能|会|可以)?(?:加工|采购|配料|拼|开料|开)/.test(clause)) add("BUSINESS_PRACTICE", subjects.includes("INVENTORY") ? "INVENTORY" : subjects.includes("PURCHASE") ? "PURCHASE" : subjects.includes("PROCESS") ? "PROCESS" : subject, clause, "operating practice");
    if (!/开裂|裂纹|裂缝|售后|质保|保修|责任|投诉|返工|问题/.test(clause)
      && (/(?:一般|通常|平时|基本|往往|都是|很少|比较少|规矩|习惯|优先|由[^，。]{0,10}(?:负责|报价|处理)|让[^，。]{0,10}(?:负责|报价|处理))/.test(clause)
        || /(?:如果|需要|有).{0,12}就/.test(clause))) add("BUSINESS_PRACTICE", subject, clause, "stated operating practice");
    if (/按.{0,4}(?:订单|单子)|(?:有|来|来了).{0,4}(?:订单|单子).{0,5}(?:才|再)/.test(clause)) add("BUSINESS_PRACTICE", "ORDER", clause, "order-triggered practice");
    if (/划算|不划算|省.{0,4}(?:钱|料|成本|时间)|(?:废料|边角料).{0,6}(?:利用|都用|能用)|利用率|大单|小单|量不大/.test(clause)) add("ECONOMIC_JUDGMENT", subjects.includes("ORDER") ? "ORDER" : subject, clause, "economic logic");
    if (/好处|优势|关键|方便|省事|费.{0,4}时间|差不了太多|最重要|最要紧|优先|主要(?:是|就是)/.test(clause)) add("BUSINESS_JUDGMENT", subject, clause, "customer judgment");
    if (/认为|觉得|判断|符合.{0,8}要求|要求.{0,6}(?:高|低)|能够?.{0,8}满足|可以.{0,8}(?:卖|满足)/.test(clause)) add("BUSINESS_JUDGMENT", subject, clause, "stated judgment");
    const pastExperienceCue = PAST_CUES.test(clause) && !/(?:合作|开始|下单|采购)之前/.test(clause);
    const experienceEventCue = /出现|发生|遇到|经历|问题|色差|开裂|投诉|返工|失败|用过|买过|做过|合作过|没弄明白|弄不清|另外买|自己.{0,8}买/.test(clause);
    if (!isQuestion && ((pastExperienceCue && experienceEventCue) || /(?:做|合作|用).{0,6}(?:这么多|很多|多年)/.test(clause))) add("CUSTOMER_EXPERIENCE", subjects.includes("HISTORY") ? (subjects.find(item => item !== "HISTORY") ?? "HISTORY") : subject, clause, "reported experience", { modality: "ACTUAL_PAST" });
    const causalQuestion = /(?:为什么|为何|怎么|如何).{0,12}(?:会|发生|出现|导致|造成).{0,12}(?:开裂|裂|麻烦|售后|风险|问题|不稳)/.test(clause);
    if ((FUTURE_CUES.test(clause) || CONDITION_CUES.test(clause) || POSSIBILITY_CUES.test(clause) || /(?:会|就).{0,10}(?:开裂|麻烦|出问题|不稳)/.test(clause)) && !causalQuestion && /开裂|裂|麻烦|售后|出售后|风险|问题|不稳/.test(clause)) add("RISK_CONCERN", subjects.includes("CRACK") ? "CRACK" : subjects.includes("WARRANTY") ? "WARRANTY" : subject, clause, "future risk");
    if (/还没|尚未|未完成|没发齐|没到齐|没到|未到|待确认|还有.{0,8}没(?:到|发|交)/.test(clause)) add("STATUS", subject, clause, "current status", { modality: "ACTUAL_CURRENT" });
    if (/没发齐|未发齐|没到齐|未交齐|没到|未到|还有.{0,8}没(?:到|发|交)/.test(clause)) add("BUSINESS_FACT", "DELIVERY", clause, "delivery completeness", { modality: "ACTUAL_CURRENT" });
    if (/要钱|催款|付款|结款|收款|款.{0,4}(?:付|结|收)/.test(clause)) add("BUSINESS_FACT", "PAYMENT", clause, "payment status or request");
    if (/报价.{0,6}(?:发|给|来)|(?:发|给).{0,5}报价/.test(clause)) add("REQUEST", "QUOTE", clause, "quotation");
    const transactionQuestion = ["DELIVERY", "PAYMENT", "QUOTE", "ORDER", "PURCHASE"].some(item => contextualSubjects.includes(item as SemanticBusinessSubject));
    if (isQuestion && !transactionQuestion && ["MATERIAL", "APPEARANCE", "PROCESS", "QUALITY"].some(item => contextualSubjects.includes(item as SemanticBusinessSubject))) {
      const querySubject = /木|材料|材质|胡桃|橡|白蜡/.test(text) && contextualSubjects.includes("MATERIAL")
        ? "MATERIAL"
        : contextualSubjects.includes("APPEARANCE") ? "APPEARANCE"
        : contextualSubjects.find(item => ["MATERIAL", "PROCESS", "QUALITY"].includes(item)) ?? subject;
      const currentCaseCausal = /(?:这批|本批|我的|我们这|当前|现在|上次).{0,16}(?:为什么|为何|怎么会|不一样|异常|问题)/.test(clause);
      const queryGrounding: GroundingRequirement = currentCaseCausal
        ? "CUSTOMER_CONTEXT_REQUIRED"
        : contextualSubjects.includes("PRODUCT") || /保证|可控|你们|标准/.test(clause) ? "APPROVED_SOURCE_REQUIRED"
        : /我的|我们这|当前|现在|上次|为什么这样/.test(clause) ? "CUSTOMER_CONTEXT_REQUIRED"
        : "GENERAL_KNOWLEDGE_ALLOWED";
      add("KNOWLEDGE_QUERY", querySubject, clause, "knowledge or capability", { groundingRequirement: queryGrounding });
    } else if (isQuestion && !units.some(unit => unit.textSpan === clause && ["QUESTION", "KNOWLEDGE_QUERY"].includes(unit.type))) add("QUESTION", subject, clause, "question target");
    const negatedActualEvent = /(?:不是|并非)(?:说)?(?:现在|目前|已经|已经发生|真的)|没有(?:说|表示).{0,8}(?:已经|现在)/.test(clause);
    if (!isQuestion && !negatedActualEvent && !units.some(unit => unit.textSpan === clause) && subjects.length > 0) add("BUSINESS_FACT", subject, clause, "stated subject");
  }

  const addWhole = (type: MeaningUnitType, subject: SemanticBusinessSubject, pattern: RegExp, target: string) => {
    if (pattern.test(text)) add(type, subject, text, target);
  };
  addWhole("RISK_CONCERN", subjectsOf(text).includes("CRACK") ? "CRACK" : subjectsOf(text).includes("WARRANTY") ? "WARRANTY" : subjectsOf(text).includes("RESPONSIBILITY") ? "RESPONSIBILITY" : "UNKNOWN", /(?:一年|以后|未来|如果|万一|要是|会不会).*(?:开裂|裂|麻烦|问题)/, "future quality risk");

  const implications: BusinessImplication[] = [];
  const ids = (predicate: (unit: MeaningUnit) => boolean) => units.filter(predicate).map(unit => unit.id);
  const pushImplication = (enabled: boolean, type: BusinessImplicationType, subject: SemanticBusinessSubject, basedOn: string[]) => {
    if (enabled && basedOn.length) implications.push(implication(type, subject, basedOn));
  };
  pushImplication(units.some(unit => unit.type === "OBJECTION" && unit.subject === "PRICE"), "PRICE_RESISTANCE", "PRICE", ids(unit => unit.subject === "PRICE"));
  pushImplication(units.some(unit => unit.subject === "PAYMENT") && units.some(unit => unit.subject === "DELIVERY"), "PAYMENT_DELIVERY_MISMATCH", "PAYMENT", ids(unit => ["PAYMENT", "DELIVERY"].includes(unit.subject)));
  pushImplication(units.some(unit => unit.type === "CONSTRAINT"), "PRODUCT_CONSTRAINT", units.find(unit => unit.type === "CONSTRAINT")?.subject ?? "PRODUCT", ids(unit => unit.type === "CONSTRAINT"));
  pushImplication(units.some(unit => unit.type === "TRIAL_INTENT" || unit.type === "WILLINGNESS"), "TRIAL_OPENNESS", "ORDER", ids(unit => ["TRIAL_INTENT", "WILLINGNESS"].includes(unit.type)));
  pushImplication(units.some(unit => unit.type === "BUSINESS_PRACTICE" && unit.subject === "PROCESS") && units.some(unit => unit.type === "BUSINESS_JUDGMENT" || unit.type === "ECONOMIC_JUDGMENT"), "SELF_PROCESSING_ADVANTAGE", "PROCESS", ids(unit => ["BUSINESS_PRACTICE", "BUSINESS_JUDGMENT", "ECONOMIC_JUDGMENT"].includes(unit.type)));
  pushImplication(units.some(unit => unit.type === "BUSINESS_PRACTICE" && unit.subject === "INVENTORY"), "INVENTORY_STRATEGY", "INVENTORY", ids(unit => unit.subject === "INVENTORY"));
  pushImplication(propositions.some(item => item.family === "PROCUREMENT_PRACTICE" && /订单|单子/.test(`${item.textSpan}${item.condition}`)), "ORDER_DEPENDENCY", "ORDER", ids(unit => ["ORDER", "PURCHASE"].includes(unit.subject)));
  pushImplication(units.some(unit => unit.type === "ECONOMIC_JUDGMENT" && /划算|成本|经济|省.{0,4}(?:钱|料|时间)/.test(unit.textSpan)), "ECONOMIC_THRESHOLD", "ORDER", ids(unit => unit.type === "ECONOMIC_JUDGMENT"));
  pushImplication(units.some(unit => unit.type === "RISK_CONCERN" && unit.subject === "CRACK"), "AFTERSALES_RISK", "CRACK", ids(unit => unit.type === "RISK_CONCERN"));
  pushImplication(units.some(unit => ["PROCESS", "MATERIAL", "QUALITY"].includes(unit.subject) && ["BUSINESS_JUDGMENT", "KNOWLEDGE_QUERY"].includes(unit.type)), "QUALITY_CONTROL_PRIORITY", "QUALITY", ids(unit => ["PROCESS", "MATERIAL", "QUALITY"].includes(unit.subject)));
  pushImplication(units.some(unit => unit.subject === "APPEARANCE"), "AESTHETIC_PRIORITY", "APPEARANCE", ids(unit => unit.subject === "APPEARANCE"));
  pushImplication(propositions.some(item => item.predicate === "COMMUNICATION_FATIGUE"), "COMMUNICATION_FATIGUE", "SERVICE", ids(unit => unit.family === "RELATIONSHIP_SIGNAL"));
  pushImplication(propositions.some(item => item.predicate === "STRONG_NEGATIVE_STANCE"), "STRONG_NEGATIVE_STANCE", "UNKNOWN", ids(unit => unit.family === "RELATIONSHIP_SIGNAL" || unit.family === "CUSTOMER_DECISION"));
  pushImplication(propositions.some(item => item.family === "SUPPLIER_CAPABILITY" && item.predicate === "CAPABILITY_LIMIT_CLAIM"), "CAPABILITY_GAP", "COMPANY_CAPABILITY", ids(unit => unit.family === "SUPPLIER_CAPABILITY"));
  pushImplication(propositions.some(item => item.predicate === "ACCOUNT_SEPARATELY"), "SEPARATE_ACCOUNTING", "ORDER", ids(unit => unit.family === "COMMERCIAL_ECONOMICS"));
  pushImplication(propositions.some(item => ["INSPECT_INITIAL_QUANTITY", "CONTINUE_SAME_BATCH", "VALIDATE_THEN_CONTINUE_BATCH"].includes(item.predicate)), "BATCH_VALIDATION", "QUALITY", ids(unit => ["DELIVERY_CONTEXT", "QUALITY_RISK"].includes(unit.family)));
  pushImplication(propositions.some(item => item.family === "COMMERCIAL_ECONOMICS" && item.predicate === "COMPARE" && /美国|泰国|越南|来源|过来/.test(item.textSpan)), "SOURCE_PRICE_VARIATION", "PRICE", ids(unit => unit.family === "COMMERCIAL_ECONOMICS"));

  const capabilityUnits = units.filter(unit => unit.groundingRequirement === "APPROVED_SOURCE_REQUIRED");
  pushImplication(capabilityUnits.length > 0, "APPROVED_SOURCE_NEEDED", capabilityUnits[0]?.subject ?? "COMPANY_CAPABILITY", capabilityUnits.map(unit => unit.id));
  const knowledgeUnits = units.filter(unit => unit.type === "KNOWLEDGE_QUERY");
  const hasApprovedRoute = capabilityUnits.length > 0;
  const hasGeneralRoute = knowledgeUnits.some(unit => unit.groundingRequirement === "GENERAL_KNOWLEDGE_ALLOWED");
  const hasCurrentFactRoute = knowledgeUnits.some(unit => unit.groundingRequirement === "CUSTOMER_CONTEXT_REQUIRED");
  const knowledgeRoute: KnowledgeRoute = hasApprovedRoute && hasGeneralRoute ? "HYBRID"
    : hasApprovedRoute ? "ENTERPRISE_CAPABILITY"
    : hasCurrentFactRoute ? "CURRENT_CUSTOMER_FACT"
    : hasGeneralRoute ? "GENERAL_DOMAIN_KNOWLEDGE"
    : "NONE";
  const missingSourceSubjects = unique(capabilityUnits.map(unit => {
    if (unit.subject === "APPEARANCE") return "美观与纹理控制标准";
    if (unit.subject === "MATERIAL") return "材质与纹理控制标准";
    if (unit.subject === "PROCESS") return "生产与处理工艺标准";
    if (unit.subject === "QUALITY") return "品质控制与验收标准";
    if (unit.subject === "WARRANTY") return "售后与保障政策";
    return "企业批准能力资料";
  }));
  const understanding = buildUnderstanding(communication, propositions, units);
  const hasActionableMeaning = understanding.events.length > 0 || units.some(unit => unit.subject !== "UNKNOWN" || !["QUESTION", "STATUS"].includes(unit.type));
  return { propositions, meaningUnits: units, businessImplications: implications, understanding, knowledgeRoute, missingSourceSubjects, hasActionableMeaning };
}

export function enrichSemanticFrameWithMeaning(frame: SalesSemanticFrame, meaning: MeaningAnalysis): SalesSemanticFrame {
  const subjects = unique([...frame.subjects.filter(subject => subject !== "UNKNOWN"), ...meaning.meaningUnits.map(unit => unit.subject).filter(subject => subject !== "UNKNOWN")]);
  const approvedSourceGap = meaning.knowledgeRoute === "CURRENT_CUSTOMER_FACT"
    ? meaning.missingSourceSubjects.length > 0
    : meaning.missingSourceSubjects.length > 0 || frame.approvedSourceGap;
  const groundingRequirement: GroundingRequirement = approvedSourceGap ? "APPROVED_SOURCE_REQUIRED"
    : meaning.knowledgeRoute === "GENERAL_DOMAIN_KNOWLEDGE" ? "GENERAL_KNOWLEDGE_ALLOWED"
    : frame.groundingRequirement;
  const modalities = meaning.meaningUnits.map(unit => unit.modality);
  const temporal: SemanticTemporal = modalities.some(item => ["CONDITIONAL", "HYPOTHETICAL", "POSSIBILITY", "EXPECTED_FUTURE"].includes(item)) ? "FUTURE_EXPECTATION"
    : modalities.includes("ACTUAL_PAST") ? "PAST_EVENT"
    : modalities.includes("ACTUAL_CURRENT") ? "CURRENT_CASE"
    : frame.temporal;
  const polarity: SemanticPolarity = meaning.meaningUnits.some(unit => unit.polarity === "NEGATIVE") ? "NEGATIVE" : frame.polarity;
  const meaningHasSpecificTarget = meaning.propositions.some(item => item.subject !== "UNKNOWN" && item.confidence !== "LOW");
  const explicitTransactionalTarget = meaning.propositions.some(item => ["ORDER", "DELIVERY"].includes(item.subject) && item.confidence === "HIGH");
  const preserveUnknownTarget = frame.speechActs.includes("PRAISE")
    || (frame.deliverySemantics.length === 1 && frame.deliverySemantics[0] === "URGENCY" && frame.subjects.every(subject => subject === "UNKNOWN"));
  return {
    ...frame,
    subjects: subjects.length ? subjects : ["UNKNOWN"],
    polarity,
    temporal,
    groundingRequirement,
    approvedSourceGap,
    confidence: meaning.hasActionableMeaning && frame.confidence === "LOW" ? "MEDIUM" : frame.confidence,
    targetSpecificity: explicitTransactionalTarget && frame.targetSpecificity === "IMPLIED_TARGET"
      ? "SPECIFIC_TARGET"
      : meaningHasSpecificTarget && frame.targetSpecificity === "UNKNOWN_TARGET" && !preserveUnknownTarget ? "IMPLIED_TARGET" : frame.targetSpecificity,
    evidence: unique([...frame.evidence, ...meaning.meaningUnits.map(unit => `meaning:${unit.type.toLowerCase()}`)])
  };
}
