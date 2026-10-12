export const SALES_SCENES = [
  { id: "first_contact", label: "初次沟通" },
  { id: "interested", label: "客户有兴趣" },
  { id: "comparison", label: "客户比价" },
  { id: "hesitation", label: "客户犹豫" },
  { id: "objection", label: "客户异议" },
  { id: "closing", label: "推进成交" },
  { id: "revival", label: "沉睡唤醒" },
  { id: "repurchase", label: "老客复购" }
] as const;

export type SalesSceneId = typeof SALES_SCENES[number]["id"];
export type SalesSceneTag = { id: SalesSceneId; label: string };

export type ArsenalRecommendationCustomer = {
  stageCode: string;
  stageLabel: string;
  currentStageId: string;
  coreNeed: string;
  obstacle: string;
  stakeholderRead: string;
  lastCommunication: string;
  risk: string;
  opportunity: string;
  nextAction: string;
};

export type ArsenalRecommendationWeapon = {
  id: string;
  title: string;
  category: string;
  description: string;
  script: string;
  relatedStageId?: string | null;
  applicableStage?: string;
  applicableStageCode?: string;
  audience?: string;
  useScenario?: string;
  nextAction?: string;
  knowledgeReference?: string;
};

type RankedWeapon<T> = T & {
  salesScenes: SalesSceneTag[];
  recommendationReason: string;
  recommendationScore: number;
};

const PLACEHOLDER = /(?:待确认|待补充)$|^(?:尚未确认|暂无|未设置|未知|无|[-—]|完成第一次客户沟通判断)$/;
const SIGNALS = {
  price: /价格|报价|单价|成本|预算|投入|贵|比价|费用/,
  trust: /信任|担心|顾虑|证明|案例|品质|质量|稳定|开裂|色差|品控/,
  difference: /差异|同质|对比|比较|竞品|替代|优势/,
  decision: /决策|老板|负责人|关键人|审批|商量|拍板/,
  delivery: /交期|交付|急单|排期|排产|物流|周期/,
  service: /服务|售后|协同|响应|复盘/,
  requirement: /需求|场景|目标|痛点|不明确|尚未明确|了解/,
  trial: /样品|样板|试单|验证|小批量|首次合作/,
  repeat: /复购|长期|年度|新项目|新品|转介绍|持续合作/,
  dormant: /沉睡|唤醒|久未|长期未|没有联系|重新联系|回访/
} as const;

const STAGE_SCENES: Record<string, SalesSceneId[]> = {
  whole_wood_connect: ["first_contact"],
  whole_wood_discovery: ["interested", "first_contact"],
  whole_wood_value: ["interested", "comparison", "objection"],
  whole_wood_solution: ["hesitation", "closing"],
  whole_wood_trial: ["closing", "objection"],
  whole_wood_cooperation: ["repurchase"],
  whole_wood_growth: ["revival", "repurchase"]
};

function clean(value: string | null | undefined) {
  return (value || "").replace(/\s+/g, " ").trim();
}

function meaningful(value: string | null | undefined) {
  const text = clean(value);
  return Boolean(text) && !PLACEHOLDER.test(text);
}

function sceneTag(id: SalesSceneId): SalesSceneTag {
  return SALES_SCENES.find(scene => scene.id === id) ?? SALES_SCENES[0];
}

function sceneIdsForStage(stageCode: string, stageLabel = "") {
  const exact = STAGE_SCENES[stageCode];
  if (exact) return exact;
  const stage = `${stageCode} ${stageLabel}`;
  if (/认识|初次|连接|新客户|new/i.test(stage)) return ["first_contact"] as SalesSceneId[];
  if (/需求|了解|意向|interest|discover/i.test(stage)) return ["interested"] as SalesSceneId[];
  if (/价值|比较|认可|value/i.test(stage)) return ["interested", "comparison"] as SalesSceneId[];
  if (/方案|犹豫|solution/i.test(stage)) return ["hesitation", "closing"] as SalesSceneId[];
  if (/试|开始合作|成交|trial|close/i.test(stage)) return ["closing"] as SalesSceneId[];
  if (/持续|合作|复购|cooperation/i.test(stage)) return ["repurchase"] as SalesSceneId[];
  if (/长期|经营|沉睡|growth|revival/i.test(stage)) return ["revival", "repurchase"] as SalesSceneId[];
  return [];
}

export function inferArsenalSalesScenes(weapon: ArsenalRecommendationWeapon): SalesSceneTag[] {
  const source = clean([
    weapon.title,
    weapon.category,
    weapon.description,
    weapon.script,
    weapon.audience,
    weapon.useScenario,
    weapon.nextAction,
    weapon.knowledgeReference
  ].filter(Boolean).join(" "));
  const ids = new Set<SalesSceneId>(sceneIdsForStage(weapon.applicableStageCode || "", weapon.applicableStage));

  if (/首次|初次|速览|问题清单|需求访谈|基础画像/.test(source)) ids.add("first_contact");
  if (/有兴趣|需求|痛点|案例|了解|认可|看样/.test(source)) ids.add("interested");
  if (SIGNALS.price.test(source) || /同材不同结果/.test(source)) ids.add("comparison");
  if (/犹豫|选择|取舍|评估|共创|验证计划/.test(source)) ids.add("hesitation");
  if (/异议|顾虑|风险|稳定性|急单|品质证明/.test(source)) ids.add("objection");
  if (/推进|成交|试单|启动|确认方案|共创|样品/.test(source)) ids.add("closing");
  if (SIGNALS.dormant.test(source) || /成果回访/.test(source)) ids.add("revival");
  if (SIGNALS.repeat.test(source) || /合作规划|协同看板|批次品质/.test(source)) ids.add("repurchase");

  if (!ids.size) ids.add("first_contact");
  return SALES_SCENES.filter(scene => ids.has(scene.id)).map(scene => ({ ...scene }));
}

export function withArsenalSalesScenes<T extends ArsenalRecommendationWeapon>(weapon: T): T & { salesScenes: SalesSceneTag[] } {
  return { ...weapon, salesScenes: inferArsenalSalesScenes(weapon) };
}

function primaryCustomerScene(customer: ArsenalRecommendationCustomer): SalesSceneId {
  const value = (field: string) => meaningful(field) ? field : "";
  const fields = [customer.coreNeed, customer.obstacle, customer.stakeholderRead, customer.lastCommunication, customer.risk, customer.opportunity, customer.nextAction]
    .map(value).join(" ");
  if (SIGNALS.dormant.test(fields)) return "revival";
  if (SIGNALS.repeat.test(fields)) return "repurchase";
  if (SIGNALS.price.test(`${value(customer.obstacle)} ${value(customer.risk)} ${value(customer.lastCommunication)}`)) return "comparison";
  if (/异议|反对|质疑|不认可/.test(fields) || SIGNALS.trust.test(`${value(customer.obstacle)} ${value(customer.risk)}`)) return "objection";
  if (/犹豫|观望|考虑|再看看/.test(fields) || SIGNALS.decision.test(`${value(customer.obstacle)} ${value(customer.stakeholderRead)}`)) return "hesitation";
  if (/签约|下单|试单|样品|方案确认|推进合作/.test(`${value(customer.opportunity)} ${value(customer.nextAction)}`)) return "closing";
  return sceneIdsForStage(customer.stageCode, customer.stageLabel)[0] ?? "first_contact";
}

function matchingSignals(customerText: string, weaponText: string) {
  return Object.values(SIGNALS).filter(pattern => pattern.test(customerText) && pattern.test(weaponText)).length;
}

function compact(value: string, maximum = 20) {
  const text = clean(value).replace(/[。；;，,]+$/, "");
  return text.length > maximum ? `${text.slice(0, maximum)}…` : text;
}

function reasonFor<T extends ArsenalRecommendationWeapon>(
  customer: ArsenalRecommendationCustomer,
  weapon: T,
  scene: SalesSceneId,
  informationSufficient: boolean
) {
  if (!informationSufficient) return "客户信息不足，暂按当前阶段推荐。";
  const weaponText = `${weapon.title} ${weapon.description} ${weapon.useScenario || ""} ${weapon.nextAction || ""}`;
  if (meaningful(customer.obstacle) && matchingSignals(customer.obstacle, weaponText)) {
    return `当前主要障碍是“${compact(customer.obstacle)}”，建议优先处理。`;
  }
  if (meaningful(customer.coreNeed) && matchingSignals(customer.coreNeed, weaponText)) {
    return `与核心需求“${compact(customer.coreNeed)}”直接相关。`;
  }
  if (meaningful(customer.risk) && matchingSignals(customer.risk, weaponText)) {
    return `当前风险是“${compact(customer.risk)}”，适合先降低顾虑。`;
  }
  if (meaningful(customer.opportunity) && matchingSignals(customer.opportunity, weaponText)) {
    return `客户已有明确机会点，适合继续推进。`;
  }
  if (meaningful(customer.nextAction) && matchingSignals(customer.nextAction, weaponText)) {
    return `可直接支持下一步“${compact(customer.nextAction)}”。`;
  }
  if (weapon.relatedStageId && weapon.relatedStageId === customer.currentStageId) {
    return `客户当前处于${customer.stageLabel || "此阶段"}，适合现在使用。`;
  }
  return `当前属于${sceneTag(scene).label}场景，优先使用。`;
}

export function customerCurrentJudgment(customer: ArsenalRecommendationCustomer) {
  if (meaningful(customer.obstacle)) return compact(customer.obstacle, 42);
  if (meaningful(customer.risk)) return compact(customer.risk, 42);
  if (meaningful(customer.coreNeed)) return compact(customer.coreNeed, 42);
  if (meaningful(customer.stakeholderRead)) return compact(customer.stakeholderRead, 42);
  if (meaningful(customer.nextAction)) return compact(customer.nextAction, 42);
  return "客户信息不足，暂按当前阶段推荐";
}

export function recommendArsenalForCustomer<T extends ArsenalRecommendationWeapon>(
  customer: ArsenalRecommendationCustomer,
  weapons: T[],
  maximum = 5
): {
  scene: SalesSceneTag;
  judgment: string;
  informationSufficient: boolean;
  weapons: RankedWeapon<T>[];
} {
  const scene = primaryCustomerScene(customer);
  const informationSufficient = new Set([
    customer.coreNeed,
    customer.obstacle,
    customer.stakeholderRead,
    customer.lastCommunication,
    customer.risk,
    customer.opportunity,
    customer.nextAction
  ].filter(meaningful).map(clean)).size >= 2;
  const customerFields = [
    customer.coreNeed,
    customer.obstacle,
    customer.stakeholderRead,
    customer.lastCommunication,
    customer.risk,
    customer.opportunity,
    customer.nextAction
  ];
  const ranked: Array<RankedWeapon<T> & { _index: number }> = weapons.map((weapon, index) => {
    const salesScenes = inferArsenalSalesScenes(weapon);
    const weaponText = `${weapon.title} ${weapon.description} ${weapon.useScenario || ""} ${weapon.audience || ""} ${weapon.nextAction || ""}`;
    let score = 1;
    if (weapon.relatedStageId && weapon.relatedStageId === customer.currentStageId) score += 60;
    if (weapon.applicableStageCode && weapon.applicableStageCode === customer.stageCode) score += 60;
    if (salesScenes.some(item => item.id === scene)) score += 45;
    for (const field of customerFields) if (meaningful(field)) score += matchingSignals(field, weaponText) * 9;
    score += matchingSignals(customer.obstacle, weaponText) * 9;
    score += matchingSignals(customer.nextAction, weaponText) * 5;
    return {
      ...weapon,
      salesScenes,
      recommendationReason: reasonFor(customer, weapon, scene, informationSufficient),
      recommendationScore: score,
      _index: index
    };
  }).sort((left, right) => right.recommendationScore - left.recommendationScore
    || left.title.localeCompare(right.title, "zh-CN")
    || left._index - right._index);

  const limit = Math.min(Math.max(maximum, 3), 5, ranked.length);
  return {
    scene: sceneTag(scene),
    judgment: customerCurrentJudgment(customer),
    informationSufficient,
    weapons: ranked.slice(0, limit).map(entry => {
      const { _index: _ignored, ...weapon } = entry;
      return weapon as RankedWeapon<T>;
    })
  };
}
