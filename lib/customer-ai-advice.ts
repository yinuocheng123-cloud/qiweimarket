import { createHash } from "node:crypto";
import { configuredProductionLLMProvider } from "@/lib/ai/configured-production-llm-provider";
import type { ProductionLLMProvider } from "@/lib/ai/production-llm-provider";
import { assertCustomerFacingContent, internalMetadataLeaks } from "@/lib/internal-metadata-guard";
import type { SalesSceneId, SalesSceneTag } from "@/lib/arsenal-recommendation";

export const CUSTOMER_AI_ADVICE_SCHEMA_VERSION = "marketclaw.customer.active_advice.v1" as const;
export const CUSTOMER_AI_ADVICE_HARD_LIMIT_MS = 20_000;
export const CUSTOMER_AI_ADVICE_RETRY_COUNT = 0;

export type CustomerAdviceContext = {
  customerId: string;
  businessPackId: string;
  customerName: string;
  stageCode: string;
  stageLabel: string;
  coreNeed: string;
  obstacle: string;
  stakeholderRead: string;
  lastCommunication: string;
  risk: string;
  opportunity: string;
  nextAction: string;
  latestExecution?: string;
};

export type CustomerAdviceWeapon = {
  id: string;
  title: string;
  recommendationReason: string;
};

export type CustomerRuleAdvice = {
  mode: "rule";
  currentJudgment: string;
  priorityAction: string;
  reason: string;
  suggestedWording: string;
  nextAction: string;
  missingFields: string[];
  weapons: CustomerAdviceWeapon[];
  contextFingerprint: string;
  providerCallCount: 0;
  generatedAt: string;
  fallbackReason?: string;
};

export type CustomerAiAdvice = Omit<CustomerRuleAdvice, "mode" | "providerCallCount" | "fallbackReason"> & {
  mode: "ai" | "rule";
  providerCallCount: 0 | 1;
  fallbackReason?: string;
};

type Recommendation = {
  scene: SalesSceneTag;
  judgment: string;
  informationSufficient: boolean;
  weapons: Array<{ id: string; title: string; recommendationReason: string }>;
};

type AdviceProviderOutput = {
  current_judgment: unknown;
  priority_action: unknown;
  reason: unknown;
  suggested_wording: unknown;
  next_action: unknown;
};

type AdviceOptions = {
  currentJudgment: string[];
  priorityAction: string[];
  reason: string[];
  suggestedWording: string[];
  nextAction: string[];
};

const string = { type: "string" } as const;
const ADVICE_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["current_judgment", "priority_action", "reason", "suggested_wording", "next_action"],
  properties: {
    current_judgment: string,
    priority_action: string,
    reason: string,
    suggested_wording: string,
    next_action: string
  }
};

const ADVICE_SYSTEM_CONTRACT = [
  "Return only the compact JSON object required by the schema.",
  "For every field, select and copy exactly one value from that field's approved_options list.",
  "Do not rewrite, combine, explain, infer, or add any customer fact, promise, weapon, identifier, or metadata.",
  "Never output content outside approved_options."
];

const PLACEHOLDER = /(?:待确认|待补充)$|^(?:尚未确认|暂无|未设置|未知|无|[-—]|完成第一次客户沟通判断)$/;
const FIELD_LABELS: Array<[keyof Pick<CustomerAdviceContext, "stageLabel" | "coreNeed" | "obstacle" | "stakeholderRead" | "lastCommunication" | "risk" | "opportunity" | "nextAction">, string]> = [
  ["stageLabel", "客户阶段"],
  ["coreNeed", "核心需求"],
  ["obstacle", "主要障碍"],
  ["stakeholderRead", "关键人物判断"],
  ["lastCommunication", "最近沟通"],
  ["risk", "风险"],
  ["opportunity", "机会"],
  ["nextAction", "下一步动作"]
];

const SCENE_ACTIONS: Record<SalesSceneId, { priority: string; next: string; wording: [string, string, string] }> = {
  first_contact: {
    priority: "先确认客户当前目标、使用场景和判断标准",
    next: "完成一次需求澄清并记录客户的核心需求与主要障碍",
    wording: [
      "您好，我想先了解您当前最希望解决的问题、实际使用场景和判断标准，再按真实需求整理一份更贴合的建议，避免一开始就给您堆很多不相关资料。",
      "为了不占用您太多时间，我先确认三个关键信息：现在最关注什么、准备在哪个场景使用、最终由谁判断。确认后我再把合适资料和下一步建议发您。",
      "这次先不急着讲全部产品，我想从您的目标和实际困难开始。您方便说说当前最想改善的一件事，以及判断方案是否合适最看重哪个标准吗？"
    ]
  },
  interested: {
    priority: "把客户兴趣点转成可验证的需求和下一步",
    next: "围绕核心需求确认一个可验证的价值点和跟进时间",
    wording: [
      "您已经关注到这个方向，我们可以先围绕最核心的需求把适用条件、实际价值和验证方式对齐，再选一份最相关的资料说明，最后确认一个清晰的下一步。",
      "为了把兴趣变成可判断的方案，我建议先确认您最看重的结果和使用条件，再用对应案例或资料做一次验证；如果方向一致，我们就把下一步时间定下来。",
      "目前可以先抓住您最关心的需求，不必一次看太多内容。我会用一项最相关的资料说明价值和适用边界，然后和您确认是否进入下一步验证。"
    ]
  },
  comparison: {
    priority: "统一比较口径，先解释价值差异再讨论价格",
    next: "用同一规格、服务和风险口径完成一次价值对比",
    wording: [
      "价格可以比较，但建议先把规格、交付、质量稳定性和服务范围放在同一口径下看，这样才能判断真实成本。我们可以先用一份对比资料把差异逐项说清楚。",
      "我理解您需要比价。为了避免只看单价造成误判，我们先对齐产品条件、交付保障和后续服务，再比较整体投入；我会把关键差异整理得尽量直观。",
      "这一步先不回避价格，而是把比较标准统一。我们按同样的需求和使用条件核对价值、风险与服务差异，再一起判断哪种选择更适合当前项目。"
    ]
  },
  hesitation: {
    priority: "找出仍未确定的判断条件，降低客户决策压力",
    next: "确认客户犹豫点、关键决策人和可接受的验证动作",
    wording: [
      "您可以继续评估，我这边先不催决定。为了让判断更简单，想确认目前最难确定的是效果、风险还是内部意见；我们只针对这一点补充证据并约定一个小的验证动作。",
      "现在不必一次做最终决定，可以先把最犹豫的一项条件说清楚。我们用相关资料或小范围验证降低不确定性，再由您根据真实结果判断是否继续推进。",
      "我理解需要再考虑。与其反复发资料，不如先定位哪一项仍让您不放心，以及谁还需要参与判断；我再提供对应证据，帮助您更轻松地完成评估。"
    ]
  },
  objection: {
    priority: "正面确认异议，先提供可核验的证据",
    next: "针对主要异议完成一次证据核验并确认是否解除顾虑",
    wording: [
      "您提出的顾虑很重要，我先不急着反驳。我们把具体担心、判断标准和可接受的证据确认清楚，再用对应资料逐项核验，最后由您判断这个风险是否已经可控。",
      "这项异议需要正面处理。您最担心的是哪种结果，以及什么证据能帮助判断？我会只提供与这点直接相关的案例或说明，不用无关内容增加判断负担。",
      "我理解您的质疑。我们先把问题边界说准确，再看已有资料能证明什么、不能证明什么；如果证据不足也会明确说明，然后一起决定是否值得继续推进。"
    ]
  },
  closing: {
    priority: "把机会点转成明确、低风险的成交推进动作",
    next: "确认方案、责任人、时间和首个可执行动作",
    wording: [
      "目前方向已经比较明确，建议把方案范围、双方责任和首个执行动作一次对齐，再确认时间安排。这样可以降低启动风险，也让下一步不再停留在口头意向。",
      "如果核心条件已经认可，我们可以进入具体推进：先确认最终方案和参与人，再确定首个小而明确的执行动作与时间，确保合作能够真正开始。",
      "这一步不需要再增加大量介绍，重点是把未决条件收口。我们逐项确认方案、交付边界和下一步负责人，然后形成一个双方都清楚的启动动作。"
    ]
  },
  revival: {
    priority: "用新的价值点重新建立联系，不直接催单",
    next: "基于客户近况完成一次低压力回访并确认是否有新需求",
    wording: [
      "有一段时间没有联系，这次不直接谈成交。我想先了解您近期业务和需求有没有变化，再分享一项可能相关的新资料；如果现在没有需求，也以您的节奏为准。",
      "这次联系主要是做一次近况回访，看看之前关注的问题是否发生变化。我会带一项与原需求相关的信息，您觉得有价值我们再约下一步，没有也不打扰。",
      "最近整理资料时想到您之前关注的方向，想先确认当前情况是否仍然相关。若需求已有变化，我们按新目标重新判断；若暂时没有计划，就先保持轻量联系。"
    ]
  },
  repurchase: {
    priority: "复盘既有合作价值，寻找明确的新增机会",
    next: "确认现有使用结果并识别一个可验证的复购或扩展点",
    wording: [
      "我们可以先复盘现有合作中哪些结果最有价值、哪些地方还需要改善，再看新项目或新增需求是否适合沿用。确认真实机会后，再给出针对性的复购建议。",
      "这次不从重新介绍开始，先以已有合作结果为基础。想听听当前使用反馈和新的业务计划，再判断是继续原方案、做调整，还是只补充一项新的支持。",
      "基于之前的合作，我们先核对实际效果和仍未解决的问题，再看是否存在新项目、扩展场景或持续服务需求；只有匹配时才推进下一次合作。"
    ]
  }
};

function clean(value: string | null | undefined) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function meaningful(value: string | null | undefined) {
  const text = clean(value);
  return Boolean(text) && !PLACEHOLDER.test(text);
}

function compact(value: string, maximum = 38) {
  const text = clean(value).replace(/[。；;，,]+$/, "");
  return text.length > maximum ? `${text.slice(0, maximum)}…` : text;
}

function wordingWithinLimit(value: string) {
  const text = clean(value);
  if (text.length >= 50 && text.length <= 120) return text;
  if (text.length > 120) return text.slice(0, 119) + "。";
  return `${text}发送前请结合现场情况人工核对，不会自动发送。`.slice(0, 120);
}

function missingFields(context: CustomerAdviceContext) {
  return FIELD_LABELS.filter(([field]) => !meaningful(context[field])).map(([, label]) => label).slice(0, 3);
}

function reasonFor(context: CustomerAdviceContext, recommendation: Recommendation) {
  if (!recommendation.informationSufficient) {
    return `客户信息不足，暂按“${context.stageLabel || "当前阶段"}”给出建议。`;
  }
  if (meaningful(context.obstacle)) return `当前主要障碍是“${compact(context.obstacle)}”，应先降低这一阻力。`;
  if (meaningful(context.risk)) return `当前风险是“${compact(context.risk)}”，应先补充可核验依据。`;
  if (meaningful(context.opportunity)) return `当前机会是“${compact(context.opportunity)}”，适合推进一个明确动作。`;
  if (meaningful(context.coreNeed)) return `建议围绕核心需求“${compact(context.coreNeed)}”集中推进。`;
  return `当前处于“${recommendation.scene.label}”场景，建议按阶段推进。`;
}

function adviceFingerprint(context: CustomerAdviceContext, recommendation: Recommendation) {
  const facts = FIELD_LABELS.map(([field]) => clean(context[field]));
  return createHash("sha256").update(JSON.stringify({
    customerId: context.customerId,
    stageCode: clean(context.stageCode),
    facts,
    latestExecution: clean(context.latestExecution),
    scene: recommendation.scene.id,
    weapons: recommendation.weapons.slice(0, 3).map(weapon => ({
      id: weapon.id,
      title: clean(weapon.title),
      reason: clean(weapon.recommendationReason)
    }))
  })).digest("hex").slice(0, 24);
}

function adviceOptions(context: CustomerAdviceContext, recommendation: Recommendation): AdviceOptions {
  const scene = SCENE_ACTIONS[recommendation.scene.id] ?? SCENE_ACTIONS.first_contact;
  const priority = meaningful(context.nextAction) ? compact(context.nextAction, 56) : scene.priority;
  const next = meaningful(context.nextAction) ? compact(context.nextAction, 72) : scene.next;
  return {
    currentJudgment: [`当前主要问题：${recommendation.judgment}`],
    priorityAction: [priority],
    reason: [reasonFor(context, recommendation)],
    suggestedWording: scene.wording.map(wordingWithinLimit),
    nextAction: [next]
  };
}

export function buildCustomerRuleAdvice(context: CustomerAdviceContext, recommendation: Recommendation): CustomerRuleAdvice {
  const options = adviceOptions(context, recommendation);
  return {
    mode: "rule",
    currentJudgment: options.currentJudgment[0],
    priorityAction: options.priorityAction[0],
    reason: options.reason[0],
    suggestedWording: options.suggestedWording[0],
    nextAction: options.nextAction[0],
    missingFields: missingFields(context),
    weapons: recommendation.weapons.slice(0, 3).map(weapon => ({
      id: weapon.id,
      title: weapon.title,
      recommendationReason: weapon.recommendationReason
    })),
    contextFingerprint: adviceFingerprint(context, recommendation),
    providerCallCount: 0,
    generatedAt: new Date().toISOString()
  };
}

function allowed(value: unknown, options: string[]) {
  return typeof value === "string" && options.includes(value) ? value : null;
}

function guardProviderOutput(output: AdviceProviderOutput, options: AdviceOptions, context: CustomerAdviceContext) {
  const currentJudgment = allowed(output.current_judgment, options.currentJudgment);
  const priorityAction = allowed(output.priority_action, options.priorityAction);
  const reason = allowed(output.reason, options.reason);
  const suggestedWording = allowed(output.suggested_wording, options.suggestedWording);
  const nextAction = allowed(output.next_action, options.nextAction);
  if (!currentJudgment || !priorityAction || !reason || !suggestedWording || !nextAction) return null;
  if (suggestedWording.length < 50 || suggestedWording.length > 120) return null;
  const values = [currentJudgment, priorityAction, reason, suggestedWording, nextAction];
  for (const value of values) assertCustomerFacingContent(value, {
    customerId: context.customerId,
    businessPackId: context.businessPackId
  }, "Customer active advice");
  if (values.some(value => internalMetadataLeaks(value, { customerId: context.customerId, businessPackId: context.businessPackId }).length)) return null;
  return { currentJudgment, priorityAction, reason, suggestedWording, nextAction };
}

export async function generateCustomerAiAdvice(input: {
  context: CustomerAdviceContext;
  recommendation: Recommendation;
  provider?: ProductionLLMProvider;
}): Promise<CustomerAiAdvice> {
  const rule = buildCustomerRuleAdvice(input.context, input.recommendation);
  const options = adviceOptions(input.context, input.recommendation);
  const provider = input.provider ?? configuredProductionLLMProvider();
  if (!provider || !provider.capabilities().structuredOutput) {
    return { ...rule, fallbackReason: "PROVIDER_NOT_CONFIGURED" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CUSTOMER_AI_ADVICE_HARD_LIMIT_MS);
  try {
    const result = await provider.invokeStructured<AdviceProviderOutput>({
      operation: "CUSTOMER_ACTIVE_ADVICE",
      schemaName: "marketclaw_customer_active_advice",
      schemaVersion: CUSTOMER_AI_ADVICE_SCHEMA_VERSION,
      jsonSchema: ADVICE_JSON_SCHEMA,
      systemContract: ADVICE_SYSTEM_CONTRACT,
      input: {
        customer_context: {
          stage: clean(input.context.stageLabel || input.context.stageCode),
          core_need: clean(input.context.coreNeed),
          obstacle: clean(input.context.obstacle),
          stakeholder_read: clean(input.context.stakeholderRead),
          last_communication: clean(input.context.lastCommunication),
          risk: clean(input.context.risk),
          opportunity: clean(input.context.opportunity),
          next_action: clean(input.context.nextAction),
          latest_execution: clean(input.context.latestExecution)
        },
        sales_scene: input.recommendation.scene.label,
        approved_options: {
          current_judgment: options.currentJudgment,
          priority_action: options.priorityAction,
          reason: options.reason,
          suggested_wording: options.suggestedWording,
          next_action: options.nextAction
        },
        approved_weapons: rule.weapons.map(weapon => ({ title: weapon.title, reason: weapon.recommendationReason }))
      },
      temperature: 0,
      maximumOutputTokens: 700
    }, controller.signal);
    if (result.status !== "success") {
      return { ...rule, providerCallCount: 1, fallbackReason: result.safeErrorCode };
    }
    const guarded = guardProviderOutput(result.output, options, input.context);
    if (!guarded) return { ...rule, providerCallCount: 1, fallbackReason: "INVALID_PROVIDER_RESPONSE" };
    return {
      ...rule,
      ...guarded,
      mode: "ai",
      providerCallCount: 1,
      generatedAt: new Date().toISOString()
    };
  } catch (error) {
    return {
      ...rule,
      providerCallCount: 1,
      fallbackReason: controller.signal.aborted || (error instanceof Error && error.name === "AbortError")
        ? "PROVIDER_TIMEOUT"
        : "PROVIDER_UNAVAILABLE",
      generatedAt: new Date().toISOString()
    };
  } finally {
    clearTimeout(timer);
  }
}
