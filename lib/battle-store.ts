import { prisma } from "@/lib/prisma";
import type { Customer as PrismaCustomer, Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { customerStageLabel, customerStageOrder, customerStageSelect, effectiveCustomerStage, type CustomerStageOption } from "@/lib/customer-stage";
import { reasoningArchitectureMode } from "@/lib/ai/reasoning-v3-runtime";
import { V3_SAFE_UNAVAILABLE_MESSAGE, runAdvisorV3Shadow, selectVisibleAdvisorAnalysis } from "@/lib/ai/reasoning-v3-shadow";
import { markAiUsageKnowledge } from "@/lib/ai/usage-ledger";
import { fastSalesResponseMode, prepareFastSalesContract, runFastSalesRuntime } from "@/lib/ai/fast-sales-runtime";
import { assertAdvisorCustomerFacingBoundary, assertCustomerFacingContent, formatHumanSendDraft, formatSalesNextAction, isCustomerSendableScript, salutationPrefix, sanitizeAdvisorVisibleOutput, sanitizeVisibleSalesOutput } from "@/lib/internal-metadata-guard";
import { enrichSemanticFrameWithMeaning, extractMeaningAnalysis } from "@/lib/sales/meaning-units";
import { applyBusinessReasoningGuidance, buildBusinessReasoning } from "@/lib/sales/business-reasoning";
import { extractSalesSemanticFrame } from "@/lib/sales/semantic-signals";
import type { AdvisorAnalysis, AdvisorDomain, ArsenalItem, BattleState, Customer, KnowledgeCitation, ReplyMode, SalesIntent, SalesSignalAnalysis, SalesSignals } from "@/lib/types";
import { availableArsenalWhere, rejectSuppliedSendRecord } from "@/lib/integration/arsenal-access";
import { groundAnalysisWithKnowledge, retrieveKnowledgeSources, type KnowledgeStore } from "@/lib/knowledge/knowledge-mvp";
import { parseArsenalSolutionContent } from "@/lib/arsenal-solution";
import { readConfirmedFollowupFacts } from "@/lib/followup-facts";

export const DEFAULT_BUSINESS_PACK_ID = "bp-cnas-sample";
export const FALLBACK_BUSINESS_PACK_ID = "bp-local-default";
export const SALES_BUSINESS_PACK_ID = "bp-sales-sample";

type CustomerRow = PrismaCustomer & {
  currentStage?: CustomerStageOption | null;
  tagAssignments?: Array<{ tag: { id: string; name: string; enabled: boolean } }>;
};
type SalesScenario = "first_inquiry" | "objection" | "next_step" | "general";
type ScopedReplyPhrase = { id: string; title: string; content: string };

const SCENARIO_REPLY_PRIORITY: Record<SalesScenario, string[]> = {
  first_inquiry: ["reply-005", "reply-009", "reply-001"],
  objection: ["reply-004", "reply-009", "reply-006"],
  next_step: ["reply-007", "reply-002", "reply-008"],
  general: ["reply-001", "reply-002", "reply-006"]
};

const SALES_REPLY_PRIORITY: Record<SalesScenario, string[]> = {
  first_inquiry: ["sales-reply-general", "sales-reply-material"],
  objection: ["sales-reply-price", "sales-reply-general"],
  next_step: ["sales-reply-delivery", "sales-reply-quality"],
  general: ["sales-reply-general", "sales-reply-quality", "sales-reply-delivery"]
};

const CNAS_DOMAIN_TERMS = ["CNAS", "CMA", "检测", "认证", "实验室", "资质", "能力范围", "评审", "校准", "拿证"];

export function advisorDomainForBusinessPack(businessPackId: string): AdvisorDomain {
  if (businessPackId === DEFAULT_BUSINESS_PACK_ID) return "cnas";
  if (businessPackId === SALES_BUSINESS_PACK_ID) return "sales";
  return "generic_sales";
}

function currentTurnAdvisorDomain(packDomain: AdvisorDomain, communication: string, signals: SalesSignals): AdvisorDomain {
  if (packDomain !== "cnas") return packDomain;
  const explicitlyCnas = /CNAS|CMA|认可|认证|申请范围|能力范围|方法验证|体系运行|现场评审|拿证/i.test(communication);
  const operationalCustomerIssue = signals.qualityConcern
    || signals.colorConsistency
    || signals.crackingConcern
    || signals.deliveryIntent
    || signals.stabilityConcern;
  return operationalCustomerIssue && !explicitlyCnas ? "generic_sales" : packDomain;
}

function materialMatchesCurrentTurnDomain(item: RankableArsenal, packDomain: AdvisorDomain, currentDomain: AdvisorDomain) {
  if (packDomain === currentDomain) return true;
  const source = `${item.title} ${item.category} ${item.description} ${item.script}`;
  return !/CNAS|CMA|认可|认证|实验室|申请条件|申请范围|能力范围|方法验证|体系运行|现场评审|校准|拿证/i.test(source);
}

const SIGNAL_ASSET_RELEVANCE: Array<{ enabled: (signals: SalesSignals) => boolean; weight: number; terms: string[] }> = [
  { enabled: signals => signals.pilotIntent, weight: 5, terms: ["基础条件", "评估", "项目", "范围", "清单"] },
  { enabled: signals => signals.investmentResistance, weight: 4, terms: ["区别", "费用", "投入", "价值", "评估"] },
  { enabled: signals => signals.delayIntent, weight: 3, terms: ["区别", "周期", "时间", "影响"] },
  { enabled: signals => signals.timelineIntent, weight: 5, terms: ["周期", "流程", "排期", "阶段"] },
  { enabled: signals => signals.blockerIntent, weight: 6, terms: ["风险", "难点", "短板"] },
  { enabled: signals => signals.ownershipIntent, weight: 5, terms: ["推进计划", "服务方案", "协作", "分工", "责任"] },
  { enabled: signals => signals.priceObjection || signals.selfSupplyComparison, weight: 7, terms: ["价格", "成本", "报价", "自备", "供料", "对比"] },
  { enabled: signals => signals.colorConsistency, weight: 8, terms: ["色差", "颜色", "批次", "一致", "样板"] },
  { enabled: signals => signals.qualityConcern && !signals.colorConsistency, weight: 8, terms: ["品质", "质量", "品控", "验收"] },
  { enabled: signals => signals.crackingConcern, weight: 8, terms: ["开裂", "裂纹", "裂缝", "裂开"] },
  { enabled: signals => signals.stabilityConcern && !signals.colorConsistency, weight: 8, terms: ["稳定", "批次", "品质", "质量"] },
  { enabled: signals => signals.deliveryIntent || (signals.urgencyIntent && signals.urgencyTargetKnown), weight: 7, terms: ["交期", "交付", "急单", "排期", "现货", "进度"] },
  { enabled: signals => signals.caseRequest || signals.trustConcern, weight: 6, terms: ["案例", "证明", "客户", "信任", "保障"] },
  { enabled: signals => signals.sampleRequest, weight: 6, terms: ["样品", "打样", "样板"] },
  { enabled: signals => signals.materialRequest, weight: 5, terms: ["资料", "目录", "说明", "方案"] }
];

const SCENARIO_ASSET_TERMS: Record<SalesScenario, string[]> = {
  first_inquiry: ["介绍", "区别", "首次", "条件"],
  objection: ["费用", "风险", "评估", "条件"],
  next_step: ["清单", "计划", "评估", "准备"],
  general: ["流程", "风险", "条件", "清单"]
};

function normalizeStage(stage: string): Customer["stage"] {
  if (stage === "deep_following" || stage === "risk_or_stalled") return stage;
  return "new";
}

function customerStageDisplayName(stage: Customer["stage"]) {
  if (stage === "deep_following") return "持续推进";
  if (stage === "risk_or_stalled") return "存在风险 / 推进可能停滞";
  return "初步了解";
}

function toCustomer(item: CustomerRow, stages: CustomerStageOption[]): Customer {
  const stage = effectiveCustomerStage(item.currentStage ?? null, item.stage, stages);
  return {
    id: item.id,
    businessPackId: item.businessPackId,
    source: item.source ?? "",
    name: productionDisplayName(item.name, "未命名客户"),
    contact: productionDisplayName(item.contact, "联系人待补充"),
    enterprise: "",
    stage: normalizeStage(item.stage),
    coreNeed: item.coreNeed,
    obstacle: item.obstacle,
    stakeholderRead: item.stakeholderRead,
    lastCommunication: item.lastCommunication,
    risk: item.risk,
    opportunity: item.opportunity,
    nextAction: item.nextAction,
    nextFollowUpAt: item.nextFollowUpAt?.toISOString() ?? "",
    lastFollowUpAt: item.lastFollowUpAt?.toISOString() ?? "",
    currentStageId: stage?.id ?? "",
    stageLabel: customerStageLabel(stage, item.stage),
    tags: item.tagAssignments?.map(assignment => assignment.tag) ?? []
  };
}

const placeholderPattern = /TEST_ONLY|WAITING_FOR_BUSINESS_CONFIRMATION|INITIALIZING|Bootstrap|Acceptance|example\.invalid/i;

export function productionDisplayName(value: string, fallback: string) {
  return placeholderPattern.test(value) ? fallback : value;
}

export class BusinessPackUnavailableError extends Error {
  readonly code = "BUSINESS_PACK_UNAVAILABLE";

  constructor() {
    super("BusinessPack 不存在或不可访问");
    this.name = "BusinessPackUnavailableError";
  }
}

function generatedDefaultBusinessPackId(enterpriseId: string) {
  return `bp-${createHash("sha256").update(enterpriseId).digest("hex").slice(0, 16)}-default`;
}

export async function resolveOrCreateDefaultBusinessPackId(
  enterpriseId: string,
  database: Pick<Prisma.TransactionClient, "businessPack"> = prisma
) {
  const existing = await database.businessPack.findFirst({
    where: { enterpriseId, enabled: true },
    orderBy: { id: "asc" },
    select: { id: true }
  });
  if (existing) return existing.id;
  const id = generatedDefaultBusinessPackId(enterpriseId);
  const occupied = await database.businessPack.findUnique({ where: { id }, select: { enterpriseId: true } });
  if (occupied && occupied.enterpriseId !== enterpriseId) throw new Error("默认业务包标识冲突");
  const created = await database.businessPack.upsert({
    where: { id },
    update: { enabled: true },
    create: { id, enterpriseId, name: "企业基础资料", enabled: true },
    select: { id: true }
  });
  return created.id;
}

async function resolveBusinessPackId(enterpriseId: string, requested?: string) {
  const enabled = await prisma.businessPack.findMany({
    where: { enterpriseId, enabled: true },
    orderBy: { id: "asc" }
  });
  if (!enabled.length) return resolveOrCreateDefaultBusinessPackId(enterpriseId);
  if (requested) {
    if (enabled.some(item => item.id === requested)) return requested;
    throw new BusinessPackUnavailableError();
  }
  if (enabled.some(item => item.id === DEFAULT_BUSINESS_PACK_ID)) return DEFAULT_BUSINESS_PACK_ID;
  if (enabled.some(item => item.id === FALLBACK_BUSINESS_PACK_ID)) return FALLBACK_BUSINESS_PACK_ID;
  return enabled[0].id;
}

export function arsenalResourceUrl(contentJson: string) {
  try {
    const value = JSON.parse(contentJson) as { url?: unknown };
    const url = typeof value.url === "string" ? value.url.trim() : "";
    if (!url) return "";
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

async function readBattleState(enterpriseId: string, businessPackId: string, options: { enterpriseArsenal?: boolean; recordLimit?: number } = {}): Promise<BattleState> {
  const [enterprise, businessPacks, currentBusinessPack, customers, arsenal, records] = await Promise.all([
    prisma.enterprise.findUniqueOrThrow({
      where: { id: enterpriseId }, select: { id: true, name: true, stages: { select: customerStageSelect, orderBy: customerStageOrder } }
    }),
    prisma.businessPack.findMany({ where: { enterpriseId, enabled: true }, orderBy: { id: "asc" } }),
    prisma.businessPack.findFirstOrThrow({ where: { id: businessPackId, enterpriseId, enabled: true } }),
    prisma.customer.findMany({
      where: { enterpriseId },
      include: {
        currentStage: { select: customerStageSelect },
        tagAssignments: { include: { tag: { select: { id: true, name: true, enabled: true } } } }
      },
      orderBy: { name: "asc" }
    }),
    prisma.arsenalItem.findMany({ where: { ...(options.enterpriseArsenal ? { enterpriseId } : { enterpriseId, businessPackId }), ...availableArsenalWhere() }, include: { relatedStage: { select: { label: true } } }, orderBy: { title: "asc" } }),
    prisma.battleRecord.findMany({ where: { businessPackId, customer: { enterpriseId }, NOT: { OR: [{ actionTaken: { startsWith: "已生成建议" } }, { actionTaken: { contains: "|analysis-session:" } }] } }, orderBy: { createdAt: "desc" }, ...(options.recordLimit ? { take: options.recordLimit } : {}) })
  ]);
  return {
    enterprise: { id: enterprise.id, name: productionDisplayName(enterprise.name, "企业工作空间") },
    businessPacks: businessPacks.map(item => ({ id: item.id, name: productionDisplayName(item.name, "基础业务包"), enabled: item.enabled })),
    currentBusinessPack: { id: currentBusinessPack.id, name: productionDisplayName(currentBusinessPack.name, "基础业务包"), enabled: currentBusinessPack.enabled },
    customers: customers.map(customer => toCustomer(customer, enterprise.stages)),
    arsenal: arsenal.map(item => ({
      id: item.id,
      title: productionDisplayName(item.title, "企业资料"),
      category: item.category,
      description: item.description,
      script: item.script,
      recommendedScript: isCustomerSendableScript(item.script) ? item.script : "",
      url: arsenalResourceUrl(item.contentJson),
      stage: normalizeStage(item.category),
      applicableStage: item.relatedStage?.label ?? "",
      ...parseArsenalSolutionContent(item.contentJson),
      ...(item.sourceAssetId ? { sourceAssetId: item.sourceAssetId } : {})
    })),
    records: records.map(item => ({
      id: item.id,
      customerId: item.customerId,
      operator: item.operator,
      originalCommunication: item.originalCommunication,
      analysis: sanitizeAdvisorVisibleOutput(JSON.parse(item.analysisJson)),
      finalReply: formatHumanSendDraft(item.finalReply, item.nextAction, item.originalCommunication),
      arsenalIds: JSON.parse(item.arsenalIdsJson),
      actionTaken: item.actionTaken,
      nextAction: item.nextAction,
      followUpAt: item.followUpAt?.toISOString() ?? "",
      createdAt: item.createdAt.toISOString()
    }))
  };
}

export async function getBattleState(enterpriseId: string, requested?: string, options: { enterpriseArsenal?: boolean; recordLimit?: number } = {}): Promise<BattleState> {
  return readBattleState(enterpriseId, await resolveBusinessPackId(enterpriseId, requested), options);
}

function identifySalesScenario(communication: string, intents: SalesIntent[]): SalesScenario {
  if (intents.some(intent => ["investment_concern", "price_objection", "comparison", "self_supply_comparison", "budget_concern"].includes(intent))) return "objection";
  if (intents.some(intent => ["pilot_start", "urgency", "delivery_question", "replenishment", "sample_request", "meeting_invitation"].includes(intent))) return "next_step";
  if (/决定推进|下一步|双方.*配合|需要准备|准备哪些|正式评估|开始推进/.test(communication)) return "next_step";
  if (/第一次|初次|了解\s*CNAS|能解决什么|适合哪些|服务内容|什么能力/.test(communication)) return "first_inquiry";
  return "general";
}

function hasAny(text: string, patterns: RegExp[]) {
  return patterns.some(pattern => pattern.test(text));
}

function explicitlyOccurred(text: string, issue: RegExp) {
  return text.split(/[，。；！？,;!?]/).some(clause => issue.test(clause)
    && /(?:已经|已|曾经|此前|之前|最近|上周|那批|本批|这批|几个批次|出现了|发生了|发现了)/.test(clause)
    && !/(?:如果|假如|万一|会不会|是否会|怎么会|为什么|可能|担心|能不能保证以后)/.test(clause));
}

function hasCustomerMaterialCommitment(text: string, item: RegExp) {
  return text.split(/[，。；！？：,;!?:]/).some(clause => item.test(clause)
    && /(?:今天|下午|稍后|晚点|之后|随后|明天)/.test(clause)
    && /(?:发|提供|补充|提交|传)/.test(clause)
    && !/(?:不发|不提供|不能发|无法提供|什么时候|能否|可以吗|会不会|是否)/.test(clause));
}

export function analyzeSalesSignals(communication: string): SalesSignalAnalysis {
  const text = communication.replace(/\s+/g, "");
  const meaning = extractMeaningAnalysis(communication);
  const semantic = enrichSemanticFrameWithMeaning(extractSalesSemanticFrame(communication), meaning);
  const requestLikeUtterance = ["QUESTION", "REQUEST"].includes(meaning.understanding.utteranceType);
  const investmentSubject = hasAny(text, [/预算|成本|费用|报价|投入|花(?:这|一)?笔?钱|资金|开支|账上|现金流/]);
  const costResistance = investmentSubject && hasAny(text, [/高|贵|大|多|紧|不低|超|压力|承担|追加|又(?:做|搞|投|花)/]);
  const timingResistance = investmentSubject && hasAny(text, [/早|现在|目前|今年|暂时|以后|晚些|过段时间|明年/]);
  const necessityResistance = hasAny(text, [/有没有必要|是否有必要|值(?:不值|得)?吗|值不值|值得吗|划算吗|非.{0,3}不可|硬性要求|必须(?:现在|马上|今年)?(?:做|办|拿|启动)/]);
  const roiResistance = investmentSubject && hasAny(text, [/回报|收益|值不值|值得|划算|效果/]);
  const investmentNegated = hasAny(text, [/预算.{0,6}不是问题|费用.{0,6}不是问题|成本.{0,6}(?:可接受|没问题)|投入.{0,6}没问题|(?:只是|只想).{0,6}(?:了解|确认).{0,6}(?:预算|费用)|问.{0,6}(?:预算数字|预算金额|费用数字)/]);
  const investmentResistance = !investmentNegated && (costResistance || timingResistance || necessityResistance || roiResistance);

  const futureTiming = hasAny(text, [/明年|以后|晚(?:几个月|些|点)|过段时间|延后|推迟|往后|缓一缓|等等再说|先等等/]);
  const deferAction = hasAny(text, [/(?:不|先不|暂不|暂时不)(?:做|办|拿|启动|推进)|再(?:做|办|拿|启动|推进)|今年.{0,8}(?:不做|不启动|不拿)/]);
  const lowUrgency = hasAny(text, [/不急|非.{0,3}不可|不是硬性要求|没有硬性要求|还用不到|目前没.{0,4}要求|现在没.{0,4}要求|不(?:是|算)必须/]);
  const delayImpactQuestion = hasAny(text, [/(?:不做|不启动|晚.{0,4}做|延后).{0,6}(?:影响|问题|关系)/]);
  const explicitOptionRejection = meaning.meaningUnits.some(unit => unit.type === "REJECTION" && ["MATERIAL", "PRODUCT", "PROCESS"].includes(unit.subject));
  const delayIntent = !explicitOptionRejection && !meaning.meaningUnits.some(unit => unit.type === "RISK_CONCERN") && (futureTiming || deferAction || lowUrgency || delayImpactQuestion);

  const reducedScope = hasAny(text, [/小范围|一小部分|部分(?:项目|范围)?|几个项目|几项|一批|一个领域|一个方向|一个检测方向|最急的.{0,4}项目|全范围|微生物/]);
  const stagedStart = hasAny(text, [/(?:先|只|从).{0,10}(?:做|跑|试|选|开始|启动|验证)|先(?:拿|选)?几个项目(?:呢|吗|吧|？)?|试(?:一)?试|试点|看看效果|不(?:想|要).{0,10}(?:全做|全范围|铺开|一次做完)/]);
  const pilotIntent = (reducedScope && stagedStart) || meaning.meaningUnits.some(unit => unit.type === "TRIAL_INTENT");
  const pilotScopeMatch = pilotIntent ? text.match(/先从([^，。？！]{1,12}?)(?:做|开始|启动)|先拿([^，。？！]{1,12}?)(?:几个项目|项目)/) : null;
  const pilotScope = pilotScopeMatch?.[1] || pilotScopeMatch?.[2] || undefined;

  const durationConcept = hasAny(text, [/周期|工期|排期|多长时间|几个月|多少天|多久|什么时候|何时|年底|年内|月底|节点|阶段|进度/]);
  const completionConcept = hasAny(text, [/下来|拿到|完成|做完|推进完|结束|来得及|怎么排|耗时|赶上|交付/]);
  const speedConcept = hasAny(text, [/最快|加快|赶|速度|快一点|提速/]);
  const processParameterQuestion = hasAny(text, [/温度|压力|含水率|工艺参数|设备参数|胶黏参数|养生环境|检测频次|抽检比例|测量部位/])
    && hasAny(text, [/多久|时长|时间|多少|参数|条件/]);
  const timelineIntent = !processParameterQuestion && ((durationConcept && (completionConcept || /几|多少|怎么|哪|吗|？/.test(text) || /(?:想|要)?(?:确认|了解|咨询).{0,8}(?:周期|工期|排期|时间|进度)/.test(text))) || speedConcept || /(?:时间|排期|进度).{0,8}(?:安排|计划|怎么走|如何走|怎么排|如何排)/.test(text));
  const timelineQuestionType = !timelineIntent ? undefined
    : /来得及|赶上|年底|年内|月底/.test(text) ? "deadline_feasibility" as const
    : speedConcept ? "speed" as const
    : /节点|阶段|排期|进度|怎么排/.test(text) ? "milestone" as const
    : "overall_duration" as const;

  const problemConcept = hasAny(text, [/卡点|卡(?:在|住|壳)|难点|短板|问题|风险|麻烦|障碍|坑|返工|拖进度|耽误|过不了|不满足|缺口|薄弱|需要补/]);
  const problemInquiry = hasAny(text, [/什么|哪些|哪里|哪块|在哪|怎么避免|提前解决|需要补|容易|可能/]);
  const blockerIntent = problemConcept && problemInquiry;
  const blockerFocus = !blockerIntent ? undefined
    : /人员|授权|能力|负责人/.test(text) ? "people" as const
    : /设备|校准|仪器/.test(text) ? "equipment" as const
    : /方法|验证|确认/.test(text) ? "method" as const
    : /体系|运行/.test(text) ? "system" as const
    : /资料|记录|文件/.test(text) ? "documentation" as const
    : "unknown" as const;

  const actorConcept = hasAny(text, [/谁|哪(?:个|些)人|人员|负责人|质量负责人|主任|老板|管理层|你们|我们|双方|两边/]);
  const responsibilityConcept = hasAny(text, [/负责|牵头|配合|对接|分工|参与|准备|盯进度|跟进|安排|职责|责任|边界/]);
  const ownershipIntent = actorConcept && responsibilityConcept;
  const riskResponsibilityQuestion = hasAny(text, [
    /(?:如果|万一|要是|一旦).{0,10}(?:出|发生|出现).{0,6}(?:问题|故障|异常|损坏).{0,8}(?:谁|哪方|你们|我们).{0,4}(?:负责|承担|处理)/,
    /(?:出|发生|出现).{0,6}(?:问题|故障|异常|损坏).{0,8}(?:谁负责|责任归谁|怎么负责|如何负责)/,
    /(?:色差|质量|品质|开裂|裂纹|裂缝|问题|异常|损坏).{0,12}(?:后续)?责任.{0,5}(?:怎么算|怎么界定|如何界定|归谁|谁负责)/,
    /(?:质量|品质).{0,8}(?:出|发生|出现).{0,4}(?:问题|异常).{0,8}(?:怎么赔|如何赔|赔偿|怎么处理)/,
    /(?:怎么赔|如何赔偿|赔偿).{0,8}(?:质量|品质|问题)?/
  ]);
  const warrantyCoverageQuestion = (requestLikeUtterance && semantic.subjects.includes("WARRANTY") && (semantic.speechActs.includes("QUESTION") || semantic.speechActs.includes("REQUEST"))) || hasAny(text, [
    /(?:开裂|裂纹|裂缝|变形|损坏|故障|问题).{0,8}(?:有|有没有|是否有|算不算|在不在|属于).{0,5}(?:保障|质保|保修|售后|保)/,
    /(?:开裂|裂纹|裂缝|变形|损坏|故障|问题).{0,18}(?:保障|质保|保修|售后).{0,6}(?:吗|么|是否|覆盖|范围|管|保)/,
    /(?:开裂|裂纹|裂缝|变形|损坏|故障|问题).{0,5}保(?:吗|么)/,
    /(?:保障|质保|保修|售后).{0,8}(?:包括|包含|覆盖|管|保).{0,5}(?:开裂|裂纹|裂缝|变形|损坏|故障|问题)/
  ]);
  const customerConfirmationPending = hasAny(text, [
    /(?:等|等待|待)(?:终端)?客户(?:确认|回复|反馈|拍板)/,
    /(?:等|等待|待)(?:业主|甲方)(?:确认|回复|反馈|拍板)/,
    /(?:终端)?客户.{0,4}(?:还没|尚未|未|待)(?:确认|回复|反馈|拍板)/,
    /(?:业主|甲方).{0,4}(?:还没|尚未|未|待)(?:确认|回复|反馈|拍板)/
  ]);

  const discountNegated = hasAny(text, [/(?:不用|不需要|不要).{0,5}(?:优惠|折扣|便宜|让价)/, /按原价/]);
  const competitorCheaperObjection = hasAny(text, [
    /(?:别人|别家|其他供应商).{0,10}(?:比你们)?(?:便宜|价格低)/,
    /你们.{0,8}(?:比|相较).{0,8}(?:别人|别家|其他供应商).{0,8}(?:贵|价格高)/
  ]);
  const discountRequest = !discountNegated && !competitorCheaperObjection && ((semantic.subjects.includes("DISCOUNT") && (semantic.speechActs.includes("REQUEST") || semantic.speechActs.includes("QUESTION"))) || hasAny(text, [
    /(?:给|报|来|做|算).{0,6}(?:优惠价|折扣价|优惠|折扣|便宜点|便宜一点)/,
    /(?:优惠|便宜|让).{0,3}(?:一点|点|一些)/,
    /(?:再)?便宜(?:\d+(?:\.\d+)?%|百分之[一二三四五六七八九十百]+|\d+元)/,
    /(?:降|减|少)(?:\d+(?:\.\d+)?%|百分之[一二三四五六七八九十百]+|\d+元).{0,8}(?:就定|成交|下单)?/,
    /(?:打|给).{0,3}(?:个|一点|点)?折/,
    /能不能.{0,5}(?:优惠|便宜|打折|让价)/,
    /让个价/
  ]));
  const historicalLowPriceSensitivity = hasAny(text, [/(?:原来|以前|过去).{0,10}(?:对)?价格.{0,10}(?:没|不).{0,5}敏感/, /(?:原来|以前|过去).{0,10}敏感度.{0,5}(?:没|不).{0,5}(?:大|高)/]);
  const priceObjectionNegated = hasAny(text, [
    /(?:不是|并非|没有|并没有).{0,8}(?:嫌|说|认为|觉得)?.{0,5}(?:价格|报价|费用|成本).{0,5}(?:高|贵)/,
    /(?:价格|报价|费用|成本).{0,5}(?:高|贵).{0,6}(?:不是|并非).{0,4}(?:问题|重点|顾虑)/,
    /(?:不是|并非).{0,5}(?:价格问题|价格异议|嫌贵)/
  ]);
  const priceObjection = !historicalLowPriceSensitivity && !discountRequest && !discountNegated && !priceObjectionNegated && ((semantic.subjects.includes("PRICE") && semantic.polarity === "NEGATIVE" && !/含税|税率|开票|付款|预付|先付/.test(text)) || competitorCheaperObjection || hasAny(text, [
    /(?:价格|报价|费用|成本).{0,8}(?:高|贵|不低|超预算|有压力)/,
    /(?:太贵|有点贵|价格高|报价高)/
  ]));
  const comparisonNegated = hasAny(text, [/(?:不用|无需|不需要|不要).{0,5}(?:再)?(?:比较|对比|比价)/, /别(?:再)?(?:比较|对比|比价)/, /(?:已经|早就).{0,4}(?:比较|对比).{0,4}(?:完|过)/]);
  const comparisonIntent = !comparisonNegated && hasAny(text, [/比价|对比|别家|其他供应商|哪家更|划算|比较.{0,8}(?:其他|供应商|方案|报价|价格)/, /(?:再|还要|需要|想|先)比较(?:一下|下|看看)?/, /比较(?:一下|下|看看)/]);
  const comparisonTargetKnown = comparisonIntent && hasAny(text, [/比价|别家|其他供应商|哪家更|划算|(?:比较|对比).{0,8}(?:其他|供应商|方案|报价|价格|成本|产品)/, /(?:和|跟|与).{0,8}(?:比较|对比)/]);
  const selfSupplyComparison = hasAny(text, [/自备料|自己备料|自己供料|自供料|材料自己(?:买|做|准备|提供)/]);
  const explicitPastCue = hasAny(text, [/(?:之前|此前|前面|过去|以前|上次|前一批|那批|曾经)/]);
  const explicitPastColorIssue = explicitPastCue && hasAny(text, [/色差|颜色.{0,8}(?:差|偏|不一致|不统一|不均匀)/]);
  const explicitPastIssue = explicitPastCue && hasAny(text, [/问题|事项|反馈|失败|不稳定|色差|颜色.{0,8}(?:差|偏|不一致|不统一|不均匀)|投诉|返工/]);
  const qualityConcern = semantic.subjects.includes("QUALITY") || hasAny(text, [/品质|质量|品控/]);
  const orderContinuationConcern = hasAny(text, [
    /(?:怎么敢|哪敢|还敢|不敢|不放心|信不过|不会|不能|没法).{0,10}(?:继续|再|追加)?(?:下单|采购|订货|合作|购买)/,
    /(?:继续|再|追加)(?:下单|采购|订货|合作|购买).{0,8}(?:怎么敢|哪敢|不敢|不放心|信不过|不会|不能|没法)/
  ]);
  const crackingConcern = !warrantyCoverageQuestion && semantic.subjects.includes("CRACK");
  const colorAcceptanceConcern = hasAny(text, [
    /(?:颜色|色调|色泽|颜色表现).{0,12}(?:接受不了|不能接受|无法接受|不接受|不喜欢|不满意|不合适|不行|看不上)/,
    /(?:接受不了|不能接受|无法接受|不接受|不喜欢|不满意|不合适|看不上).{0,8}(?:这个|这种|当前)?(?:颜色|色调|色泽)/
  ]);
  const colorConsistency = hasAny(text, [/色差|颜色.{0,8}(?:差|偏|不一致|不统一|不均匀|一致|统一|均匀|稳定)|批次.{0,5}(?:颜色|色差)/]);
  const confirmedColorIssue = explicitlyOccurred(text, /色差|颜色.{0,8}(?:差|偏|不一致|不统一|不均匀)/);
  const confirmedCrackingIssue = explicitlyOccurred(text, /开裂|裂纹|裂缝|裂开/);
  const confirmedCustomerFacts: SalesSignals["confirmedCustomerFacts"] = [
    ...(confirmedColorIssue ? ["COLOR_DIFFERENCE_OCCURRED" as const] : []),
    ...(confirmedCrackingIssue ? ["CRACKING_OCCURRED" as const] : [])
  ];
  const explicitOperationalStability = hasAny(text, [/稳定交付|交付(?:不)?稳定|批次(?:不)?稳定/]);
  const stabilityConcern = explicitOperationalStability || (!qualityConcern && hasAny(text, [/不稳定|稳定性/]));
  const deliveryIntent = semantic.deliverySemantics.includes("CURRENT_DELIVERY_DATE") || semantic.deliverySemantics.includes("GENERAL_LEAD_TIME") || hasAny(text, [/交期|交货|交付|到货|排期|发货|延期|延误|推迟|多久能(?:做|到|交)|什么时候能(?:做|到|交)|(?:三天|3天).{0,6}(?:能不能|能否)?(?:交|到|发)/]);
  const standardDeliveryCycleQuestion = semantic.deliverySemantics.includes("GENERAL_LEAD_TIME") || (deliveryIntent && hasAny(text, [
    /(?:你们|贵司|公司).{0,6}(?:通常|一般|正常|标准)?(?:交货|交付).{0,5}(?:周期|多久)/,
    /(?:标准|通常|一般|正常).{0,6}(?:交期|交货|交付).{0,5}(?:周期|多久)/
  ]));
  const urgencyNegated = hasAny(text, [/不需要.{0,4}(?:加快|提速|加急)|无需.{0,4}(?:加快|提速|加急)|不用.{0,4}(?:加快|提速|加急)|(?:进度|速度).{0,4}正常/]);
  const urgencyIntent = !urgencyNegated && (semantic.deliverySemantics.includes("URGENCY") || hasAny(text, [/急单|比较急|很急|着急|赶时间|尽快|马上要|快一点|快点|加急|加快|提速/]));
  const urgencyTargetKnown = urgencyIntent && (deliveryIntent || hasAny(text, [
    /急单|订单|货物|材料/,
    /项目.{0,8}(?:急|赶|加急|提速|快)/,
    /(?:生产|排产|发货|物流|交货|到货|交付).{0,8}(?:快|急|赶|尽快|加急)/
  ]));
  const replenishmentIntent = requestLikeUtterance && hasAny(text, [/补单|追加订单|返单|加单|续单/]);
  const caseRequest = hasAny(text, [/案例|同类客户|客户实例|成功经验|做过.{0,6}(?:吗|没有)/]);
  const historicalFactQuestion = hasAny(text, [
    /(?:原来|以前|之前|过去|曾经).{0,10}(?:有没有|是否|有无)/,
    /(?:有没有|是否|有无).{0,10}(?:发生过|出现过|遇到过)/
  ]) && hasAny(text, [/问题|这种|类似|同类|发生过|出现过|遇到过/]);
  const unresolvedPastIssue = explicitPastIssue && hasAny(text, [/(?:还|仍然|一直|至今).{0,6}(?:没|未)(?:有)?(?:解决|处理|弄好|搞定)/, /(?:没有|没|未)(?:解决|处理|弄好|搞定).{0,6}(?:上次|之前|此前|那个|问题)?/]);
  const serviceComplaint = (semantic.polarity === "NEGATIVE" && semantic.subjects.includes("SERVICE")) || hasAny(text, [
    /(?:你们的人|你们人员|员工|工作人员|服务|态度|办事|处理).{0,10}(?:真差|太差|很差|不行|不专业|不负责)/,
    /投诉|不满.{0,8}(?:服务|人员|办事|处理|售后)/
  ]);
  const existingSupplier = hasAny(text, [
    /已有供应商|已经有供应商|现有供应商|现在的供应商|现在供应商|固定供应商|别家|其他供应商/,
    /供应商.{0,8}(?:用得|合作).{0,4}(?:挺好|很好|稳定|没问题)/
  ]);
  const positiveFeedback = semantic.polarity === "POSITIVE" && !existingSupplier;
  const negativeFeedback = !positiveFeedback && !serviceComplaint && semantic.polarity === "NEGATIVE" && semantic.subjects.includes("UNKNOWN");
  const resolutionTimelineQuestion = semantic.deliverySemantics.includes("RESOLUTION_TIME") || hasAny(text, [
    /(?:什么时候|何时|多久).{0,6}(?:能|可以)?(?:好|解决|处理完|弄好|恢复|完成)/,
    /(?:问题|事项|维修|返工|处理).{0,8}(?:什么时候|何时|多久).{0,6}(?:好|解决|完成)?/
  ]);
  const ambiguousReferenceQuestion = semantic.ambiguousReference;
  const delayCauseQuestion = semantic.deliverySemantics.includes("DELAY_REASON") || hasAny(text, [
    /为什么.{0,8}(?:耽误|延误|延期|推迟|拖延)/,
    /(?:耽误|延误|延期|推迟|拖延).{0,8}(?:为什么|原因|怎么回事)/
  ]);
  const materialComparison = hasAny(text, [
    /(?:木|木材|材料|材种|橡木|红橡|白橡|白蜡木).{0,12}(?:和|与|跟).{0,12}(?:木|木材|材料|材种|橡木|红橡|白橡|白蜡木)/,
    /[\u4e00-\u9fa5]{1,6}木.{0,6}(?:和|与|跟).{0,6}[\u4e00-\u9fa5]{1,6}木/,
    /(?:木|木材|材料|材种).{0,18}(?:对比|比较|区别)/,
    /(?:和|与|跟).{0,18}(?:木|木材|材料|材种).{0,8}(?:区别|怎么选)/
  ]);
  const materialBenefit = hasAny(text, [/(?:木|木材|材料|材种).{0,12}(?:哪里好|有什么好|优点|特点|优势|适合什么)/]);
  const materialTermDefinition = hasAny(text, [/(?:配料|精配料|材种|木种).{0,8}(?:是什么|什么意思|定义)/]);
  const semanticMaterialKnowledge = semantic.subjects.includes("MATERIAL")
    && semantic.groundingRequirement === "GENERAL_KNOWLEDGE_ALLOWED"
    && !semantic.subjects.includes("PRODUCT");
  const materialKnowledgeQuestion = !semantic.subjects.includes("PRODUCT") && (semanticMaterialKnowledge || materialComparison || materialBenefit || materialTermDefinition);
  const materialQuestionType = !materialKnowledgeQuestion ? undefined
    : materialComparison ? "comparison" as const
    : materialBenefit ? "general_benefit" as const
    : "term_definition" as const;
  const enterpriseProducts = hasAny(text, [/你们.{0,8}(?:有什么|有哪些|提供什么).{0,4}(?:产品|品类|材料)/, /你们的产品(?:有|包括|是)/]);
  const enterpriseCapability = hasAny(text, [/你们.{0,8}(?:能做什么|可以做什么|做哪些|提供哪些服务|服务范围|能力范围)/]);
  const enterpriseValue = hasAny(text, [/(?:为什么|凭什么).{0,8}(?:找|选|选择|考虑|合作).{0,4}你们/, /你们.{0,8}(?:优势|价值|值得选择)/]);
  const enterpriseProfileQuestion = (semantic.subjects.includes("COMPANY_CAPABILITY") && !semantic.deliverySemantics.includes("GENERAL_LEAD_TIME") && !(semantic.subjects.includes("PRODUCT") && semantic.subjects.includes("MATERIAL"))) || enterpriseProducts || enterpriseCapability || enterpriseValue;
  const genericEnterpriseIntroduction = enterpriseProfileQuestion
    && semantic.speechActs.includes("REQUEST")
    && !enterpriseProducts
    && !enterpriseCapability
    && !enterpriseValue;
  const enterpriseQuestionType = !enterpriseProfileQuestion ? undefined
    : enterpriseProducts ? "products" as const
    : enterpriseCapability ? "capability" as const
    : "value" as const;
  const commitmentNegated = hasAny(text, [/从未.{0,4}(?:承诺|答应|保证)|没有.{0,4}(?:承诺|答应|保证)|未曾?.{0,4}(?:承诺|答应|保证)|不(?:会|能)?承诺/]);
  const commitmentConcern = !commitmentNegated && (semantic.trustSemantics.includes("PAST_PROMISE_FULFILLMENT") || hasAny(text, [
    /(?:承诺|答应|保证|说过|讲过|说的|讲的).{0,12}(?:不|没|未)(?:兑现|做到|实现|算数)/,
    /(?:不|没|未)(?:兑现|做到|实现).{0,10}(?:承诺|答应|说过|讲过|说的|讲的)/,
    /(?:光说不做|只说不做|说[得的]?好听)/
  ]));
  const explicitTrustConcern = orderContinuationConcern || semantic.trustSemantics.includes("TRUST_CONCERN") || semantic.trustSemantics.includes("FUTURE_GUARANTEE") || hasAny(text, [/不信任|不放心|信不过|信任顾虑|踩过坑|失败经历/]);
  const trustConcernInferred = !explicitTrustConcern && explicitPastIssue;
  const trustConcern = explicitTrustConcern || trustConcernInferred;
  const deferralIntent = hasAny(text, [
    /暂时不考虑|先不考虑|以后再说|过段时间再说|过几天再说|先放一放|先放着|晚点再看|下个月再联系|下周再联系|月底再联系/,
    /(?:^|[，,。！？!?]\s*)(?:我|我们)?(?:先|再)(?:考虑(?:考虑|一下|下)?|想想)(?:吧|哈|再回复|再联系|，?回头(?:再)?联系)?[。！？!?\s]*$/,
    /(?:^|[，,。！？!?]\s*)容我(?:再)?考虑(?:一下|下)?(?:吧|哈)?[。！？!?\s]*$/
  ]);
  const browseIntent = hasAny(text, [/先看看|先了解|了解一下|随便看看|先发来看看/]);
  const quoteRequest = requestLikeUtterance && hasAny(text, [/报价|报个价|价格表|多少钱|询价/]) && !priceObjection;
  const sampleRequest = requestLikeUtterance && hasAny(text, [/样品|寄样|打样|样板|试样|少量(?:做|试|订)|小批量|试单/]);
  const materialRequest = requestLikeUtterance && hasAny(text, [/要资料|发资料|资料发|产品资料|目录|说明书|方案发/]);
  const explicitMaterialQuestion = hasAny(text, [/[？?]/, /(?:是不是|是否|属于|用的是).{0,8}(?:原木|实木|复合材|复合板|板材|木材)/, /(?:材质|材料构成|成分).{0,8}(?:是什么|怎么确认|如何确认)/]);
  const materialOperatingStatement = !explicitMaterialQuestion && meaning.meaningUnits.some(unit => ["BUSINESS_PRACTICE", "REQUIREMENT"].includes(unit.type) && ["ORDER", "PURCHASE", "MATERIAL"].includes(unit.subject));
  const productMaterialQuestion = !materialOperatingStatement && ((semantic.subjects.includes("PRODUCT") && semantic.subjects.includes("MATERIAL")) || (semantic.subjects.includes("MATERIAL") && hasAny(text, [/材质.{0,6}(?:核实|确认)/])) || hasAny(text, [
    /(?:这个|这种|该|产品|东西|货|板材).{0,12}(?:到底)?(?:是不是|是否|属于|用的是).{0,8}(?:原木|实木|复合材|复合板|板材|木材)/,
    /(?:什么|哪种)(?:材质|材料|木材|板材)/,
    /(?:材质|材料构成|成分).{0,8}(?:是什么|是不是|是否|怎么确认|如何确认)/
  ]));
  const meetingInvitation = hasAny(text, [/邀约|约个时间|约一下|见面|到店|上门|电话沟通|开会|会议/]);
  const photoCommitment = hasCustomerMaterialCommitment(text, /(?:照片|图片)/);
  const batchNumberCommitment = hasCustomerMaterialCommitment(text, /(?:批次号|批号)/);
  const customerCommitments = [photoCommitment ? "提供问题照片" : "", batchNumberCommitment ? "提供批次号" : ""].filter(Boolean);
  const pendingCustomerItems = Array.from(new Set([
    ...customerCommitments,
    ...(confirmedCustomerFacts.length ? ["涉及产品和问题批次", "发生时间和范围", "对照样板或验收标准"] : [])
  ]));
  const strategicCooperation = hasAny(text, [/战略合作|战略伙伴|长期战略|联合发展/]);
  const regionalStoreCooperation = hasAny(text, [/区域|华东|华南|华北|西南|西北|东北|省内|市内|当地/])
    && hasAny(text, [/(?:\d+|[一二三四五六七八九十百]+)家门店/])
    && hasAny(text, [/合作|意向|试销|代理|经销/]);
  const distributionCooperation = !strategicCooperation
    && (hasAny(text, [/区域经销|经销合作|区域代理|代理合作|渠道合作/]) || regionalStoreCooperation)
    && hasAny(text, [/合作|想谈|意向|计划|试销|门店|政策/]);
  const procurementCooperation = !strategicCooperation && !distributionCooperation
    && hasAny(text, [/采购合作|供应合作|供货合作|长期采购|长期供货/]);
  const ordinaryInquiry = !strategicCooperation && !distributionCooperation && !procurementCooperation
    && (quoteRequest || hasAny(text, [/普通询价|咨询价格|了解价格/]));
  const commercialIntent: SalesSignals["commercialIntent"] = strategicCooperation ? "strategic_cooperation"
    : distributionCooperation ? "distribution_cooperation"
    : procurementCooperation ? "procurement_cooperation"
    : ordinaryInquiry ? "ordinary_inquiry"
    : undefined;
  const decisionComparisonPending = comparisonIntent && hasAny(text, [/(?:老板|负责人|决策人|内部|领导).{0,10}(?:再|还要|需要|想|先)?(?:比较|对比)/]);
  const decisionPending = decisionComparisonPending || hasAny(text, [
    /(?:老板|负责人|决策人|内部).{0,6}(?:还没定|没有定|没决定|未决定|未定|待定|还没拍板|尚未拍板)/,
    /合伙人.{0,8}(?:商量|确认|决定)|(?:商量|确认|决定).{0,8}合伙人/
  ]);
  const decisionMakerIntent = decisionPending || hasAny(text, [/决策人|谁拍板|谁决定|老板决定|负责人决定|内部审批/]);
  const budgetConcern = hasAny(text, [/预算|预算有限|超预算|成本压力|资金压力/]);
  const milestoneIntent = hasAny(text, [/时间节点|关键节点|里程碑|月底|年底|上线时间|开业时间|投产时间/]);

  const signals: SalesSignals = {
    semantic,
    meaning,
    investmentResistance,
    investmentResistanceType: roiResistance ? "roi" : costResistance ? "cost" : timingResistance ? "timing" : necessityResistance ? "necessity" : undefined,
    delayIntent,
    urgencyLevel: delayIntent ? "low" : undefined,
    pilotIntent,
    pilotScope,
    timelineIntent,
    timelineQuestionType,
    blockerIntent,
    blockerFocus,
    ownershipIntent,
    riskResponsibilityQuestion,
    warrantyCoverageQuestion,
    customerConfirmationPending,
    discountRequest,
    priceObjection,
    comparisonIntent,
    comparisonTargetKnown,
    selfSupplyComparison,
    qualityConcern,
    orderContinuationConcern,
    crackingConcern,
    colorAcceptanceConcern,
    colorConsistency,
    stabilityConcern,
    deliveryIntent,
    standardDeliveryCycleQuestion,
    urgencyIntent,
    urgencyTargetKnown,
    replenishmentIntent,
    caseRequest,
    historicalFactQuestion,
    unresolvedPastIssue,
    serviceComplaint,
    negativeFeedback,
    positiveFeedback,
    resolutionTimelineQuestion,
    ambiguousReferenceQuestion,
    delayCauseQuestion,
    materialKnowledgeQuestion: materialKnowledgeQuestion && !productMaterialQuestion,
    materialQuestionType,
    enterpriseProfileQuestion,
    enterpriseQuestionType,
    commitmentConcern,
    trustConcern,
    trustConcernInferred,
    explicitPastIssue,
    explicitPastColorIssue,
    existingSupplier,
    deferralIntent,
    browseIntent,
    quoteRequest,
    sampleRequest,
    materialRequest,
    productMaterialQuestion,
    meetingInvitation,
    confirmedCustomerFacts,
    pendingCustomerItems,
    customerCommitments,
    commercialIntent,
    decisionMakerIntent,
    decisionPending,
    budgetConcern,
    milestoneIntent,
    genericFallbackTriggered: genericEnterpriseIntroduction || (!meaning.hasActionableMeaning && !(investmentResistance || delayIntent || pilotIntent || timelineIntent || blockerIntent || ownershipIntent || riskResponsibilityQuestion || warrantyCoverageQuestion || customerConfirmationPending || discountRequest || priceObjection || comparisonIntent || selfSupplyComparison || qualityConcern || crackingConcern || colorAcceptanceConcern || colorConsistency || stabilityConcern || deliveryIntent || urgencyIntent || replenishmentIntent || caseRequest || historicalFactQuestion || unresolvedPastIssue || serviceComplaint || negativeFeedback || positiveFeedback || resolutionTimelineQuestion || ambiguousReferenceQuestion || delayCauseQuestion || materialKnowledgeQuestion || enterpriseProfileQuestion || commitmentConcern || trustConcern || existingSupplier || deferralIntent || browseIntent || quoteRequest || sampleRequest || materialRequest || productMaterialQuestion || meetingInvitation || customerCommitments.length || commercialIntent || decisionMakerIntent || budgetConcern || milestoneIntent))
  };
  const retrievalDriver = discountRequest || priceObjection || selfSupplyComparison || warrantyCoverageQuestion
    || riskResponsibilityQuestion || productMaterialQuestion || materialKnowledgeQuestion || enterpriseProfileQuestion
    || standardDeliveryCycleQuestion || deliveryIntent || qualityConcern || colorConsistency || crackingConcern
    || confirmedCustomerFacts.length > 0 || customerCommitments.length > 0 || caseRequest || sampleRequest || materialRequest;
  const explicitActionableSpeech = ["QUESTION", "REQUEST"].includes(meaning.understanding.utteranceType)
    || semantic.speechActs.some(act => ["QUESTION", "REQUEST", "OBJECTION"].includes(act))
    || discountRequest || priceObjection || (urgencyIntent && deliveryIntent)
    || standardDeliveryCycleQuestion || materialKnowledgeQuestion || enterpriseProfileQuestion
    || (productMaterialQuestion && explicitMaterialQuestion) || historicalFactQuestion
    || (qualityConcern && (orderContinuationConcern || /担心|不放心|不敢|靠谱吗|能稳定|没说明白/.test(text)));
  const clarificationBoundaryAllowsAction = meaning.understanding.needDecision !== "CLARIFY"
    || (semantic.speechActs.includes("QUESTION") && semantic.targetSpecificity === "SPECIFIC_TARGET");
  const explicitBusinessRequest = confirmedCustomerFacts.length > 0
    || customerCommitments.length > 0
    || Boolean(commercialIntent)
    || hasAny(text, [/(?:你们|贵司).{0,20}(?:能不能|是否|怎么|如何|需要|什么时候)/, /(?:请|希望).{0,12}(?:判断|建议|回复|提供|确认)/]);
  const taskNeedAuthorized = (meaning.understanding.speakerRole !== "INTERNAL_COMPANY" || explicitBusinessRequest)
    && clarificationBoundaryAllowsAction
    && explicitActionableSpeech
    && semantic.targetSpecificity !== "UNKNOWN_TARGET"
    && semantic.confidence !== "LOW";
  if (meaning.understanding.speakerRole === "INTERNAL_COMPANY" && !explicitBusinessRequest) {
    meaning.understanding.explicitNeed = "";
    meaning.understanding.needDecision = "NONE";
    meaning.understanding.actionableNeedConfidence = "LOW";
    meaning.understanding.retrievalAuthorized = false;
    if (["ANSWER", "PROPOSE_NEXT_ACTION", "ASK_CLARIFICATION"].includes(meaning.understanding.recommendedBehavior)) {
      const hasInternalJudgment = meaning.meaningUnits.some(unit => ["BUSINESS_JUDGMENT", "ECONOMIC_JUDGMENT"].includes(unit.type));
      const hasInternalPractice = meaning.meaningUnits.some(unit => unit.type === "BUSINESS_PRACTICE");
      meaning.understanding.recommendedBehavior = meaning.understanding.evidenceSpans.length >= 2 ? "STRUCTURE"
        : hasInternalPractice ? "RECORD_PRACTICE"
        : hasInternalJudgment ? "RECORD_JUDGMENT"
        : "ACKNOWLEDGE";
    }
  }
  if (taskNeedAuthorized) {
    meaning.understanding.explicitNeed ||= semantic.subjects.filter(subject => subject !== "UNKNOWN").join("、") || "explicit_actionable_need";
    meaning.understanding.needDecision = "ACTIONABLE";
    meaning.understanding.actionableNeedConfidence = semantic.confidence === "HIGH" ? "HIGH" : "MEDIUM";
    meaning.understanding.retrievalAuthorized = retrievalDriver;
    if (!["ANSWER", "PROPOSE_NEXT_ACTION"].includes(meaning.understanding.recommendedBehavior)) {
      meaning.understanding.recommendedBehavior = semantic.speechActs.includes("QUESTION") ? "ANSWER" : "PROPOSE_NEXT_ACTION";
    }
  }
  const intents: SalesIntent[] = [];
  const evidence: SalesSignalAnalysis["evidence"] = {};
  const add = (enabled: boolean, intent: SalesIntent, features: string[]) => {
    if (!enabled) return;
    intents.push(intent);
    evidence[intent] = features;
  };
  add(signals.investmentResistance, "investment_concern", [signals.investmentResistanceType ?? "general_resistance"]);
  add(signals.delayIntent, "delay_impact", [signals.urgencyLevel === "low" ? "low_urgency_or_deferral" : "deferral"]);
  add(signals.pilotIntent, "pilot_start", [signals.pilotScope ? "explicit_scope_reduction" : "scope_reduction"]);
  add(signals.timelineIntent, "timeline_question", [signals.timelineQuestionType ?? "timeline"]);
  add(signals.blockerIntent, "blocker_question", [signals.blockerFocus ?? "unknown"]);
  add(signals.ownershipIntent, "ownership_question", ["actor_and_responsibility"]);
  add(signals.riskResponsibilityQuestion, "risk_responsibility_question", ["conditional_issue_responsibility_requires_policy"]);
  add(signals.warrantyCoverageQuestion, "warranty_coverage_question", ["warranty_scope_requires_approved_policy"]);
  add(signals.customerConfirmationPending, "customer_confirmation_pending", ["internal_status_waiting_for_customer_confirmation"]);
  add(signals.discountRequest, "discount_request", ["discount_requires_scope_and_approval"]);
  add(signals.priceObjection, "price_objection", ["price_resistance"]);
  add(signals.comparisonIntent, "comparison", ["supplier_or_cost_comparison"]);
  add(signals.selfSupplyComparison, "self_supply_comparison", ["customer_supplied_material"]);
  add(signals.qualityConcern || signals.crackingConcern, "quality_concern", [signals.crackingConcern ? "cracking_cause_inquiry" : "quality_stability"]);
  add(signals.colorAcceptanceConcern, "color_acceptance", ["color_acceptance_requires_clarification"]);
  add(signals.colorConsistency, "color_consistency", ["color_difference_or_batch_consistency"]);
  add(signals.stabilityConcern, "stability_concern", ["delivery_or_batch_stability"]);
  add(signals.deliveryIntent, "delivery_question", ["delivery_timing"]);
  add(signals.urgencyIntent, "urgency", ["urgent_order_or_speed"]);
  add(signals.replenishmentIntent, "replenishment", ["repeat_or_additional_order"]);
  add(signals.caseRequest, "case_request", ["reference_case"]);
  add(signals.historicalFactQuestion, "historical_fact_question", ["enterprise_history_requires_verified_record"]);
  add(signals.unresolvedPastIssue, "unresolved_past_issue", ["explicit_past_issue_reported_unresolved"]);
  add(signals.serviceComplaint, "service_complaint", ["explicit_service_dissatisfaction"]);
  add(signals.negativeFeedback, "negative_feedback", ["negative_evaluation_subject_unknown"]);
  add(signals.positiveFeedback, "positive_feedback", ["positive_feedback"]);
  add(signals.resolutionTimelineQuestion, "resolution_timeline_question", ["completion_or_resolution_time_subject_unknown"]);
  add(signals.ambiguousReferenceQuestion, "ambiguous_reference_question", ["referent_missing"]);
  add(signals.delayCauseQuestion, "delay_cause_question", ["delay_reported_cause_unknown"]);
  add(signals.materialKnowledgeQuestion, "material_knowledge_question", [signals.materialQuestionType ?? "material_knowledge"]);
  add(signals.enterpriseProfileQuestion, "enterprise_profile_question", [signals.enterpriseQuestionType ?? "enterprise_profile"]);
  add(signals.commitmentConcern, "commitment_concern", ["commitment_or_credibility_challenge"]);
  add(signals.trustConcern, "trust_concern", [signals.trustConcernInferred ? "inference_from_explicit_past_issue" : "explicit_trust_concern"]);
  add(signals.existingSupplier, "existing_supplier", ["incumbent_supplier"]);
  add(signals.deferralIntent, "deferral", ["explicit_deferral"]);
  add(signals.browseIntent, "browsing", ["early_information_gathering"]);
  add(signals.quoteRequest, "quote_request", ["quote_request"]);
  add(signals.sampleRequest, "sample_request", ["sample_request"]);
  add(signals.materialRequest, "material_request", ["sales_material_request"]);
  add(signals.productMaterialQuestion, "product_material_question", ["product_material_requires_approved_source"]);
  add(signals.meetingInvitation, "meeting_invitation", ["meeting_or_call"]);
  add(signals.customerCommitments.length > 0, "customer_material_commitment", signals.customerCommitments);
  add(signals.commercialIntent === "ordinary_inquiry", "ordinary_inquiry", ["ordinary_price_inquiry"]);
  add(signals.commercialIntent === "procurement_cooperation", "procurement_cooperation", ["procurement_or_supply_cooperation"]);
  add(signals.commercialIntent === "distribution_cooperation", "distribution_cooperation", ["regional_distribution_or_channel_cooperation"]);
  add(signals.commercialIntent === "strategic_cooperation", "strategic_cooperation", ["explicit_strategic_cooperation"]);
  add(signals.decisionMakerIntent, "decision_maker", [signals.decisionPending ? "decision_pending" : "decision_authority"]);
  add(signals.budgetConcern, "budget_concern", ["budget_constraint"]);
  add(signals.milestoneIntent, "milestone", ["explicit_time_milestone"]);
  return { signals, semantic, meaning, intents, evidence, confidenceHint: intents.length === 0 ? (meaning.hasActionableMeaning ? "single" : "none") : intents.length === 1 ? "single" : "combined" };
}

export type ResolvedBattleContext = {
  state: BattleState;
  resolvedCustomerId: string;
  resolvedBusinessPackId: string;
  requestedCustomerValid: boolean;
  requestedBusinessPackValid: boolean;
  failure: "invalid_customer" | "invalid_business_pack" | "customer_business_pack_mismatch" | null;
};

export async function resolveBattleContext(input: { enterpriseId: string; businessPackId?: string; customerId?: string; enterpriseArsenal?: boolean; autoSelectSingleCustomer?: boolean; recordLimit?: number }): Promise<ResolvedBattleContext> {
  const requestedCustomerId = input.customerId?.trim() || "";
  const requestedBusinessPackId = input.businessPackId?.trim() || "";
  const requestedBusinessPack = requestedBusinessPackId
    ? await prisma.businessPack.findFirst({ where: { id: requestedBusinessPackId, enterpriseId: input.enterpriseId, enabled: true }, select: { id: true } })
    : null;
  const requestedCustomer = requestedCustomerId
    ? await prisma.customer.findFirst({
        where: {
          id: requestedCustomerId,
          enterpriseId: input.enterpriseId,
          businessPack: { enabled: true, enterpriseId: input.enterpriseId }
        },
        select: { id: true, businessPackId: true }
      })
    : null;
  const failure = requestedBusinessPackId && !requestedBusinessPack
    ? "invalid_business_pack" as const
    : requestedCustomerId && !requestedCustomer
      ? "invalid_customer" as const
      : requestedCustomer && requestedBusinessPack && requestedCustomer.businessPackId !== requestedBusinessPack.id
        ? "customer_business_pack_mismatch" as const
        : null;
  const resolvedBusinessPackId = failure === "customer_business_pack_mismatch"
    ? requestedBusinessPack!.id
    : requestedCustomer?.businessPackId ?? requestedBusinessPack?.id ?? await resolveBusinessPackId(input.enterpriseId);
  const state = await readBattleState(input.enterpriseId, resolvedBusinessPackId, { enterpriseArsenal: input.enterpriseArsenal, recordLimit: input.recordLimit });
  const resolvedCustomerId = failure ? "" : requestedCustomer?.id ?? (input.autoSelectSingleCustomer !== false && state.customers.length === 1 ? state.customers[0].id : "");
  return {
    state,
    resolvedCustomerId,
    resolvedBusinessPackId,
    requestedCustomerValid: Boolean(requestedCustomer),
    requestedBusinessPackValid: !requestedBusinessPackId || Boolean(requestedBusinessPack),
    failure
  };
}

export function detectSalesSignals(communication: string) { return analyzeSalesSignals(communication).signals; }
export function detectSalesIntents(communication: string) { return analyzeSalesSignals(communication).intents; }

const intentLabels: Record<SalesIntent, string> = {
  investment_concern: "投入必要性与成本边界",
  delay_impact: "暂缓启动的影响",
  pilot_start: "小范围试点启动",
  timeline_question: "周期与关键节点",
  blocker_question: "实施卡点",
  ownership_question: "双方分工",
  risk_responsibility_question: "风险责任与保障边界",
  warranty_coverage_question: "质保与售后覆盖范围",
  customer_confirmation_pending: "等待客户确认",
  discount_request: "优惠与让价请求",
  price_objection: "价格异议",
  comparison: "方案或供应商比较",
  self_supply_comparison: "自备料比较",
  quality_concern: "品质稳定性",
  color_acceptance: "颜色接受度问题",
  color_consistency: "色差与批次一致性",
  stability_concern: "稳定性顾虑",
  delivery_question: "交期与交付",
  urgency: "急单与提速",
  replenishment: "补单",
  case_request: "案例需求",
  historical_fact_question: "企业历史记录核实",
  unresolved_past_issue: "历史问题尚未解决",
  service_complaint: "服务投诉与强烈不满",
  negative_feedback: "负面评价与体验不满",
  positive_feedback: "正面反馈",
  resolution_timeline_question: "完成或解决时间追问",
  ambiguous_reference_question: "指代不明的确认追问",
  delay_cause_question: "延误原因追问",
  material_knowledge_question: "材料知识咨询",
  enterprise_profile_question: "企业能力与产品咨询",
  commitment_concern: "承诺兑现与可信度质疑",
  trust_concern: "信任顾虑",
  existing_supplier: "已有供应商",
  deferral: "暂缓考虑",
  browsing: "先了解看看",
  quote_request: "报价需求",
  sample_request: "样品需求",
  material_request: "资料需求",
  product_material_question: "产品材质核实",
  meeting_invitation: "邀约沟通",
  customer_material_commitment: "客户承诺提供资料",
  ordinary_inquiry: "普通询价",
  procurement_cooperation: "采购合作意向",
  distribution_cooperation: "经销合作意向",
  strategic_cooperation: "战略合作意向",
  decision_maker: "决策人",
  budget_concern: "预算顾虑",
  milestone: "时间节点"
};

function prioritizeIntents(intents: SalesIntent[]) {
  const priority: SalesIntent[] = [
    "service_complaint", "commitment_concern", "negative_feedback", "positive_feedback", "risk_responsibility_question", "warranty_coverage_question", "customer_confirmation_pending", "delay_cause_question", "resolution_timeline_question", "ambiguous_reference_question", "material_knowledge_question", "enterprise_profile_question", "urgency", "quality_concern", "color_acceptance", "delivery_question", "discount_request", "price_objection", "self_supply_comparison",
    "customer_material_commitment", "strategic_cooperation", "distribution_cooperation", "procurement_cooperation", "ordinary_inquiry",
    "historical_fact_question", "unresolved_past_issue", "color_consistency", "stability_concern", "trust_concern", "quote_request", "sample_request",
    "product_material_question", "material_request", "meeting_invitation", "decision_maker", "budget_concern", "milestone",
    "replenishment", "case_request", "existing_supplier", "deferral", "browsing", "comparison",
    "investment_concern", "delay_impact", "pilot_start", "timeline_question", "blocker_question", "ownership_question"
  ];
  const primaryIntent = priority.find(intent => intents.includes(intent)) ?? intents[0];
  return { primaryIntent, secondaryIntents: intents.filter(intent => intent !== primaryIntent) };
}

function cnasGuidance(scenario: SalesScenario, customer: Customer, phrases: ScopedReplyPhrase[], intents: SalesIntent[], signals?: SalesSignals) {
  const phrase = (id: string) => phrases.find(item => item.id === id)?.content ?? "";
  if (intents.length) return {
    realNeed: [
      signals?.investmentResistance ? "判断当前投入时机、必要性和投入边界" : "",
      signals?.delayIntent ? "确认暂缓启动对业务机会的实际影响" : "",
      signals?.pilotIntent ? `评估是否可从${signals.pilotScope ? `${signals.pilotScope}项目` : "小范围项目"}低风险启动` : "",
      signals?.timelineIntent ? "确认整体推进周期、关键节点和时间确定性" : "",
      signals?.blockerIntent ? "识别实施过程中最可能影响进度的卡点" : "",
      signals?.ownershipIntent ? "明确客户侧、服务侧的牵头人与责任分工" : ""
    ].filter(Boolean).join("；"),
    possibility: [
      signals?.investmentResistance ? "客户对投入有顾虑，但不等于拒绝。" : "",
      signals?.delayIntent ? "当前紧迫度较低，需要结合客户准入、投标和项目要求判断启动时间。" : "",
      signals?.pilotIntent ? "客户主动提出缩小范围，存在用试点推进决策的机会。" : "",
      signals?.timelineIntent ? "客户需要可解释的阶段计划，而不是未经评估的固定周期承诺。" : "",
      signals?.blockerIntent ? "客户正在提前评估实施风险，应把障碍拆成可核对的问题清单。" : "",
      signals?.ownershipIntent ? "客户希望确认协作方式，需要说清参与人和双方边界。" : ""
    ].filter(Boolean).join(""),
    strategy: `${signals?.investmentResistance ? "先回应投入时机和必要性，不急于推动全范围投入。" : ""}${signals?.delayIntent ? "说明暂缓未必影响现有业务，但未来依赖相应能力证明的机会可能顺延，具体影响按业务目标核对。" : ""}${signals?.pilotIntent ? `承接客户的小范围方案，先评估${signals.pilotScope ? `${signals.pilotScope}项目` : "候选项目"}。` : ""}${signals?.timelineIntent ? "周期按范围、基础和整改差距评估后形成阶段安排，不承诺固定时间。" : ""}${signals?.blockerIntent ? `结合此前记录的障碍背景，把${customer.obstacle.replace(/待核对$/, "")}核对为问题清单。` : ""}${signals?.ownershipIntent ? "说明客户侧牵头人与服务侧支持边界，形成双方责任清单。" : ""}${phrase("reply-004")}`,
    action: signals?.timelineIntent || signals?.blockerIntent || signals?.ownershipIntent
      ? "客户提供拟申请项目清单和现有资料目录，双方用30分钟确认范围，随后输出阶段安排、问题清单和责任清单"
      : signals?.pilotIntent
      ? `收集${signals.pilotScope || "候选"}项目清单、人员情况和设备台账，用基础条件评估表做轻量评估，30分钟确认范围后再决定启动时间`
      : "确认业务目标、当前基础和投入边界，再形成是否启动及分阶段投入建议"
  };
  if (scenario === "first_inquiry") return {
    realNeed: "理解 CNAS 与 CMA 的差异、适用价值和启动前置条件",
    possibility: "当前问题可能处于首次认知阶段，需要先讲清能力认可价值，再用范围和基础条件判断是否启动。",
    strategy: `先回答 CNAS 能解决什么，再确认拟申请检测项目和使用目标；用区别说明、首次沟通清单和自查表降低理解成本。${phrase("reply-005")}`,
    action: "发送《CNAS与CMA区别说明》和首次沟通问题清单，确认拟申请项目、使用目标及现有能力证据"
  };
  if (scenario === "objection") return {
    realNeed: "判断 CNAS 投入是否必要、报价依据是否合理，以及如何降低投入风险",
    possibility: "客户不是单纯拒绝，而是在比较投入与必要性；应先拆清申请范围、目标和现状差距，再讨论费用。",
    strategy: `先认可成本顾虑，不争辩、不承诺结果；把费用拆到申请范围、项目数量、体系成熟度和整改工作量，并先做轻量评估。${phrase("reply-004")}`,
    action: "用基础条件评估表确认申请范围和现状差距，再给出分阶段投入建议与费用依据"
  };
  if (scenario === "next_step") return {
    realNeed: "明确首批申请范围、双方分工、资料清单和首次正式评估安排",
    possibility: "当前问题指向推进准备，但是否已经决定启动仍需确认；可以先把范围、责任人、资料和时间节点列清楚。",
    strategy: `围绕首批项目建立清单：客户准备人员授权、设备校准、方法验证、质量控制和体系运行记录；双方确认范围后预约正式评估。${phrase("reply-007")}`,
    action: "发送前期资料清单和基础条件评估表，确认首批项目、双方负责人，并预约第一次正式评估"
  };
  return {
    realNeed: "当前输入未提供足够信息，具体诉求待澄清",
    possibility: "当前信息不足，无法确认客户本轮意图、结论或推进状态。",
    strategy: "先承认信息不足，追问本轮最想确认的问题和期望下一步；不要用历史需求替代当前诉求。",
    action: "请客户补充本轮最想确认的问题、相关范围和期望下一步，再生成具体建议"
  };
}

function buildCnasReply(mode: ReplyMode, customer: Customer, communication: string, scenario: SalesScenario, phrases: ScopedReplyPhrase[], intents: SalesIntent[], signals: SalesSignals) {
  const guidance = cnasGuidance(scenario, customer, phrases, intents, signals);
  const recipient = salutationPrefix(customer);
  const intentText = intents.length ? intents.map(item => intentLabels[item]).join("、") : "需要先补齐基础信息";
  const concern = customer.obstacle.replace(/待核对$/, "");
  const nextAction = guidance.action || customer.nextAction;

  if (mode === "short") {
    if (scenario === "first_inquiry") return `${recipient}CMA 是基础，CNAS 还要看具体申请项目、人员设备和方法证据。您先把拟申请范围发我，我帮您快速判断适不适合启动。`;
    if (scenario === "objection") return `${recipient}您的投入顾虑很合理，先别急着定做不做。我们先做一次轻量评估，把必要性、差距和费用依据看清楚再决定。`;
    if (scenario === "next_step") return `${recipient}可以先确认首批项目和双方负责人，再判断是否进入正式推进。您把项目清单和现有资料发我，我先做预审并整理第一次评估建议。`;
    if (intents.length) return `${recipient}这个问题可以先按小范围评估，不急着一次性铺开。您把项目清单和现有资料发我，我先帮您判断下一步怎么走。`;
    return `${recipient}这条信息还不足以确认本轮具体诉求。我先不根据过往记录替您判断，方便补充一下这次最想确认的问题吗？`;
  }

  if (mode === "standard") {
    if (scenario === "first_inquiry") return `${recipient}CMA 可以作为理解现有基础的一个参考，但 CNAS 还要落到具体检测项目，看人员授权、设备校准、方法验证、质控和体系运行证据是否支撑。建议先确认拟申请范围和使用目标，再做一次基础条件判断。这样能先判断是否适合启动，也能避免一开始就把周期和费用说死。您把首批项目发我，我先按清单帮您过一遍。`;
    if (scenario === "objection") return `${recipient}您担心投入和回报是正常的，这一步不建议靠承诺结果来判断。更稳妥的做法是先看申请范围、项目数量、现有体系成熟度和整改工作量，再判断现在做是否值得。我们可以先做一次轻量评估，把“已有基础、必须补齐、可后置”的事项列清楚。这样再谈费用和节奏，会更有依据。`;
    if (scenario === "next_step") return `${recipient}如果这次是在准备推进，建议先把意向转成可执行清单。第一步确认首批项目、方法标准和双方负责人；第二步整理人员、设备、方法验证、质控和体系运行资料；第三步我们做预审并标出缺口。资料清单确认后，再一起判断是否安排第一次正式评估。`;
    if (signals.timelineIntent || signals.blockerIntent || signals.ownershipIntent) return `${recipient}关于周期、卡点或分工，需要先确认申请范围和基础条件，再按项目清单与现有资料做预审。预审会标出可能影响进度的环节，并据此整理阶段安排和双方责任；在这些信息核实前不承诺固定时间或结果。`;
    return `${recipient}目前这条信息还不足以确认本轮具体诉求，我先不沿用过往记录替您下结论。方便补充一下这次最想确认的问题、相关范围和期望下一步吗？信息明确后，我再给出对应判断和建议。`;
  }

  return `${recipient}我理解您主要想确认${intentText}。CNAS 是否适合现在启动，需要结合申请范围、人员设备、方法验证、质控和体系运行证据一起判断，不能只凭单一报价或现有资质下结论。建议先做一次轻量预审，把已有基础、主要缺口和可分阶段推进的部分列清楚，再确定投入和时间安排。您把拟申请项目和现有资料目录发我，我先按清单帮您过一遍，再一起确认下一步。`;
}

function meaningDrivenGuidance(signals: SalesSignals) {
  if (!signals.meaning.hasActionableMeaning) return null;
  const units = signals.meaning.meaningUnits;
  const implications = new Set(signals.meaning.businessImplications.map(item => item.type));
  const hasType = (...types: string[]) => units.some(unit => types.includes(unit.type));
  const futureRisk = units.some(unit => unit.type === "RISK_CONCERN" && ["EXPECTED_FUTURE", "HYPOTHETICAL", "CONDITIONAL", "POSSIBILITY"].includes(unit.modality));
  const statedQuantities = Array.from(new Set(signals.meaning.propositions.flatMap(item => item.quantities.map(quantity => quantity.text))));
  const hasUnknownTarget = signals.meaning.propositions.some(item => item.confidence === "LOW" || item.attribution === "UNKNOWN");
  const hasEstimatedQuantity = signals.meaning.propositions.some(item => item.quantities.length > 0 && item.modality === "ESTIMATE");
  const hasPastCurrentContrast = signals.meaning.propositions.some(item => item.temporal === "PAST") && signals.meaning.propositions.some(item => item.temporal === "CURRENT");
  const hasRequirementAndCommercialMeaning = units.some(unit => unit.type === "REQUIREMENT")
    && signals.meaning.propositions.some(item => item.family === "COMMERCIAL_ECONOMICS"
      && (/采购|体量|数量|规模|大单|小单|成本|优势/.test(item.textSpan) || item.quantities.some(quantity => ["AMOUNT", "RANGE"].includes(quantity.kind))));

  if (hasRequirementAndCommercialMeaning) return {
    realNeed: "理解不同要求、采购体量与潜在价格优势之间的关系",
    possibility: "客户说明要求可能不同，并认为采购体量更大时价格可能有一些优势；这里的优势保留为可能性，不是确定报价承诺。",
    strategy: "分别确认要求差异、材料范围、采购量级和价格口径，再验证规模是否真的形成优势。",
    action: "确认不同要求对应的材料、采购量级和价格口径，再核实可能的规模优势"
  };
  if (signals.meaning.propositions.some(item => item.family === "COMMERCIAL_ECONOMICS" && item.temporal === "PAST" && /敏感/.test(item.textSpan))) return {
    realNeed: "理解客户对过去价格敏感度较低的经营判断",
    possibility: "客户回顾的是过去生意和利润条件较好时对价格没那么敏感，并未提出当前价格异议。",
    strategy: "保留过去时态和当时的经营条件，确认当前敏感度及其变化原因，不按现价异议处理。",
    action: "确认过去与当前的价格敏感度、利润和业务条件分别如何，以及变化发生在何时"
  };
  if (signals.meaning.propositions.some(item => item.predicate === "RISK_ASSESSMENT")) return {
    realNeed: "理解临时采购、临时生产带来的经营风险判断",
    possibility: "客户把按需现买、现做与较高风险联系起来；具体风险类型、概率和影响仍需确认。",
    strategy: "保留采购、生产和风险之间的关系，确认风险落在材料、工期、品质还是成本。",
    action: "确认现买现做分别会触发哪些材料、工期、品质或成本风险，以及可提前控制的节点"
  };
  if (signals.meaning.propositions.some(item => item.predicate === "DISTRIBUTOR_SPECIFIES_MATERIAL")) return {
    realNeed: "理解经销商指定材料的采购安排",
    possibility: "客户是在说明某类客户不按订单决定材料，而由经销商指定；具体客户范围、指定流程和责任边界仍需确认。",
    strategy: "保持材料指定方和适用客户范围，不把陈述改写成产品材质问句。",
    action: "确认哪些客户适用经销商指定材料、由谁确认材种规格，以及如何传递到采购"
  };
  if (signals.meaning.propositions.some(item => item.family === "PROCESS_JUDGMENT" && item.predicate === "COMPARE")) return {
    realNeed: "理解客户对不同来源工艺技术的比较判断",
    possibility: "这是客户关于国外与国内烘干技术的比较观点，不是已经核实的行业结论，也不代表任何供应商采用了某种技术。",
    strategy: "先承接客户观点，再确认其比较的材料、工艺指标和实际经历；需要事实结论时另行核实。",
    action: "确认客户比较的烘干对象、指标、经历和影响，并把客户观点与可核实资料分开记录"
  };
  if (signals.meaning.propositions.some(item => item.predicate === "CONDITIONAL_OPERATION" && item.confidence === "LOW")) return {
    realNeed: "保留客户可能表达的条件性经营态度并澄清对象",
    possibility: "这段口语可能在说单个企业有生意就做相关业务，但主语、行业指向和适用边界不可靠，应保持低置信度。",
    strategy: "不把残缺口语升级为确定经营事实，只复述可辨认的条件关系并确认指代。",
    action: "确认所说的单个企业、这个行业和“有生意就做”分别指什么，以及该说法适用什么条件"
  };

  if (implications.has("STRONG_NEGATIVE_STANCE")) return {
    realNeed: "识别客户的强烈负面态度并确认具体指向",
    possibility: "客户用了强烈排斥性表达，但当前对象和事件不明确；不能自动解释为拒绝供应商、终止采购或结束全部合作。",
    strategy: "先承接情绪，保持对象未知和低置信度，再确认这句话针对的人、事或方案。",
    action: "确认强烈负面表达所针对的具体对象、事件和客户期望的处理方式"
  };
  if (implications.has("COMMUNICATION_FATIGUE")) return {
    realNeed: "理解客户对反复沟通和对接的疲劳",
    possibility: "客户表达了较低的对接意愿，并可能希望相关双方直接沟通；具体人物关系、责任和冲突原因尚未确认。",
    strategy: "减少重复转述，确认客户愿意保留的参与程度和可以直接对接的双方，不虚构人物职责。",
    action: "确认后续由哪些角色直接沟通、客户希望参与到什么程度，以及只需同步哪些关键结果"
  };
  if (implications.has("CAPABILITY_GAP")) return {
    realNeed: "核实客户所说的小众材料供应能力边界",
    possibility: "这是客户对供应商能力范围的判断，不是已经批准的企业事实；当前缺少正式能力依据，不能直接承认或否认。",
    strategy: "先识别材料和需求，再依据批准资料核实可做范围、条件或替代方案。",
    action: "确认小众材料的具体名称、规格和需求量，并核对经批准的能力范围后回复"
  };
  if (implications.has("SOURCE_PRICE_VARIATION")) return {
    realNeed: "理解客户关于材料来源与价格差异的市场判断",
    possibility: "客户在说明不同来源材料的价格可能不同，并没有提出当前价格异议，也没有断言某一来源质量更好。",
    strategy: "保留来源与价格的关系判断，确认材种、等级、规格和贸易口径后再做同口径比较。",
    action: "确认材料来源、材种、等级、规格和价格口径，再比较可核实的差异"
  };
  if (implications.has("BATCH_VALIDATION")) return {
    realNeed: "理解客户先验货再延续同批次供货的做法",
    possibility: "客户陈述了分步验货和批次一致性要求；这不等于样品已通过或后续供货已经确认。",
    strategy: "确认首批数量、验货标准、通过条件和同批次留货安排。",
    action: "确认首批验货数量、标准、通过条件和后续同批次供货安排"
  };
  if (implications.has("SEPARATE_ACCOUNTING")) return {
    realNeed: "理解客户转述的单独核算方式",
    possibility: "客户明确重复了单独核算这一做法，但核算对象、主体和口径仍需确认。",
    strategy: "保留第三方归因，不把核算方式写成客户公司或供应商既定政策。",
    action: "确认由谁对什么项目单独核算，以及费用、订单或利润采用什么口径"
  };

  if (implications.has("PRICE_RESISTANCE")) return {
    realNeed: "确认客户认为价格偏高的比较口径",
    possibility: "客户表达了价格阻力，但规格、数量、报价范围和比较对象仍未确认；不能把金额表达自动解释成付款或优惠请求。",
    strategy: "先承接价格顾虑，再按相同规格、数量和服务范围核对价值与成本口径。",
    action: "确认报价范围、规格、数量和比较对象，再核对同口径价格与价值依据"
  };
  if (implications.has("PAYMENT_DELIVERY_MISMATCH")) return {
    realNeed: "交付未完成时的付款推进条件",
    possibility: "客户明确同时提到交付尚未完成和付款要求；这是当前交易状态，不代表已确认违约、欠款责任或处理结果。",
    strategy: "先核对未交付范围、对应订单与合同付款节点，再说明可确认的付款和补货安排。",
    action: "确认未发齐的货物、对应订单、付款节点和双方已有记录，核实后再回复"
  };
  if (implications.has("PRODUCT_CONSTRAINT")) return {
    realNeed: "客户提出的产品、材料或外观硬性约束",
    possibility: "客户已经给出明确限制条件；即使具体产品尚未指明，约束本身也应保留，不能被降级为未知意图。",
    strategy: "先复述约束并确认适用产品、范围与验收阈值；涉及企业能否保证时只依据批准资料。",
    action: "确认约束适用的产品、规格、范围和验收方式，再核对可满足性"
  };
  if (implications.has("TRIAL_OPENNESS")) return {
    realNeed: "客户在特定条件下愿意先试单",
    possibility: "客户表达的是有条件的继续意愿，不等于已经下单，也不应被改写成全面采购承诺。",
    strategy: "把试单触发条件、产品规格、数量、验收标准和时间节点确认清楚。",
    action: "确认试单触发条件、产品、规格、数量、验收标准和期望时间"
  };
  if (implications.has("SELF_PROCESSING_ADVANTAGE")) return {
    realNeed: "客户认为自加工模式具有经营优势",
    possibility: "客户正在说明自己的经营逻辑；优势可能来自废料利用、人员安排、质量控制或交付灵活性，具体权重仍需确认。",
    strategy: "承接客户的自加工价值判断，用同一范围比较材料利用、人工、品质与交期，不先否定其现有模式。",
    action: "确认客户最看重的自加工收益，并按同一订单口径比较替代方案"
  };
  if (implications.has("INVENTORY_STRATEGY") || implications.has("ORDER_DEPENDENCY")) return {
    realNeed: "客户按订单采购并控制库存的经营方式",
    possibility: "这是客户陈述的采购或库存习惯，不是询价问题；它意味着交期、起订量和补货节奏会影响合作可行性。",
    strategy: "先确认常见订单规模、采购触发点、可接受库存和补货周期，再评估供货方式。",
    action: "确认订单规模、采购触发条件、库存边界、起订量和补货周期"
  };
  if (implications.has("ECONOMIC_THRESHOLD")) return {
    realNeed: "客户对不同订单规模的经济性判断",
    possibility: "客户给出了经营判断，但尚未形成可验证的成本结论；小单与大单应按相同成本口径分别核对。",
    strategy: "确认订单规模分界和主要成本驱动，不把客户判断简化为普通价格异议。",
    action: "确认大小单分界、材料利用、人工、仓储和交付成本口径"
  };
  if (implications.has("AFTERSALES_RISK") && futureRisk) return {
    realNeed: "客户对未来可能出现开裂或售后问题的顾虑",
    possibility: "客户表达的是未来、条件性或可能性风险，并未陈述已经发生开裂；不得改写成当前或历史事故。",
    strategy: "保持未来风险模态，确认产品、使用条件、验收要求和正式售后政策，不猜原因或承诺覆盖。",
    action: "确认产品、使用环境、预期年限和关注的风险条件，并核对批准的品质与售后资料"
  };
  if (implications.has("APPROVED_SOURCE_NEEDED")) return {
    realNeed: `核对企业关于${signals.meaning.missingSourceSubjects.join("、") || "相关能力"}的正式依据`,
    possibility: "系统已经理解客户在询问企业保证或控制能力，但当前缺少经批准资料；资料缺口不等于客户意图未知。",
    strategy: "一般原理与企业能力分开说明；企业标准、保证和可控范围必须由批准资料支撑。",
    action: "确认客户关注的产品和指标，并补齐或核对相应 Approved Source 后再回复"
  };
  if (signals.meaning.knowledgeRoute === "GENERAL_DOMAIN_KNOWLEDGE") return {
    realNeed: `了解“${units.find(unit => unit.type === "KNOWLEDGE_QUERY")?.textSpan.slice(0, 80) || "材料、纹理或工艺"}”涉及的一般知识`,
    possibility: "可以说明有边界的一般材料认知；比较具体材料或树种时还要确认等级、用途和验收维度，不能把行业常识写成具体产品、订单或企业能力事实。",
    strategy: "先确认材料、用途和比较维度；一般原理与产品资料、企业保证分层回答。",
    action: "确认具体材料或树种、等级、用途和比较维度，再提供有边界的一般说明"
  };
  const structuralBehavior = ["ACKNOWLEDGE", "SUMMARIZE", "STRUCTURE", "RECORD_FACT", "RECORD_PRACTICE", "RECORD_JUDGMENT"].includes(signals.meaning.understanding.recommendedBehavior);
  if (structuralBehavior && implications.size === 0 && signals.meaning.understanding.explicitContentSummary) return {
    realNeed: "准确保留并结构化客户明确陈述的事实、实践、判断与条件",
    possibility: `客户明确提到“${signals.meaning.understanding.explicitContentSummary}”。未明确的主体、对象、原因或结果仍保持未知。`,
    strategy: "先按原意区分事实、实践、判断、条件和时间；只对会影响下一步的缺口做最小澄清，不把陈述改写成新请求。",
    action: signals.meaning.understanding.missingInformation.length
      ? "保留已明确内容，并只确认仍会影响下一步的主体、对象或适用范围"
      : "先按客户原意记录已明确的事实、条件和时间，再确认它是否需要形成下一步动作"
  };
  const experienceSpans = units.filter(unit => unit.type === "CUSTOMER_EXPERIENCE").map(unit => unit.textSpan).join("；");
  const experienceIssues = ["色差", "交付", "开裂", "品质", "质量", "售后"].filter(term => experienceSpans.includes(term));
  const experienceFocus = experienceIssues.length ? experienceIssues.join("与") : "过往问题";
  const thirdPartyQualityExperience = units.some(unit => unit.sourceType === "CUSTOMER_REPORTED_THIRD_PARTY"
    && unit.temporal === "PAST_EVENT"
    && /色差|交付|品质|质量|稳定/.test(unit.textSpan));
  if (thirdPartyQualityExperience) return {
    realNeed: `承接客户提到的第三方材料曾出现${experienceFocus}的经历`,
    possibility: `客户是在转述既往第三方材料的${experienceFocus}问题；这说明了当前关注点，但不能归因于本企业，也不能补写未经确认的原因或责任。`,
    strategy: `保留第三方归属和过去时态，确认${experienceFocus}的具体情形，以及客户本次希望控制的验收和交付边界。`,
    action: `确认既往${experienceFocus}问题的产品、批次、影响和本次验收要求，再依据正式品质与交付资料回应`
  };
  if (hasType("CUSTOMER_EXPERIENCE")) return {
    realNeed: `承接客户转述的过往${experienceFocus}经历及其业务影响`,
    possibility: "客户陈述了过去经历；可以保留其原意，但原因、责任和企业内部记录均未因此得到证实。",
    strategy: `先确认${experienceFocus}经历造成的实际影响和当前诉求，必要时再查询可用记录，不自行补根因或责任。`,
    action: `确认过去${experienceFocus}发生在什么产品或批次、造成什么影响以及客户现在最希望解决什么，再决定是否查记录`
  };
  if (hasType("REJECTION")) return {
    realNeed: "客户明确拒绝当前材料、产品或处理方式",
    possibility: "这是对特定选项的拒绝，不等同于延迟启动，也不能据此推断客户拒绝全部合作。",
    strategy: "尊重被拒绝的选项，确认拒绝原因和可接受替代边界，不继续围绕原选项施压。",
    action: "确认被拒绝的具体选项、原因和可接受替代条件"
  };
  if ((implications.has("QUALITY_CONTROL_PRIORITY") || implications.has("AESTHETIC_PRIORITY"))
    && !units.some(unit => unit.family === "PROCESS_JUDGMENT" && unit.polarity === "NEGATIVE")) return {
    realNeed: implications.has("AESTHETIC_PRIORITY") ? "客户对外观与纹理效果的要求" : "客户对工艺与品质控制的关注",
    possibility: "客户表达了业务判断或关注重点；具体控制能力仍需结合产品、指标和批准资料核对。",
    strategy: "确认客户优先级和验收指标，将一般工艺认知与企业可保证范围分开。",
    action: "确认关注的产品、效果、验收指标和优先级，再核对可提供的控制依据"
  };
  if (units.some(unit => unit.family === "PROCESS_JUDGMENT" && unit.polarity === "NEGATIVE")) return {
    realNeed: "承接客户对当前工艺状态的负面判断",
    possibility: `客户表达了当前工艺“不到位”的判断；${hasUnknownTarget ? "具体指向对象仍需结合上下文确认，不能自动归到某个供应商或产品。" : "仍需确认适用对象和评价依据。"}`,
    strategy: "保留负面判断及其当前时态，先确认对象、指标和影响，不把判断反转为表扬。",
    action: "确认客户所指的工艺对象、不到位的具体表现、评价依据和业务影响"
  };
  if (hasType("REQUIREMENT")) return {
    realNeed: "理解客户提出的合作前提、认可条件或材料要求",
    possibility: "客户是在说明一项要求或合作条件，不是提出普通产品问句；适用对象和验收方式仍需确认。",
    strategy: "先复述要求及条件，再确认由谁认可、适用什么订单或材料，以及如何形成双方一致记录。",
    action: "确认要求的适用对象、认可方、判断标准和合作前需要说清楚的事项"
  };
  if (hasType("RISK_CONCERN")) return {
    realNeed: "理解客户所说的经营或品质风险",
    possibility: "客户表达了风险判断，但风险发生概率、具体对象和原因尚未得到证实，不能改写成已经发生的事故。",
    strategy: "保留风险判断与条件，确认触发场景、影响和可核实的控制点。",
    action: "确认风险对应的订单、材料或工序、触发条件、可能影响和可核实的控制措施"
  };
  if (statedQuantities.length) return {
    realNeed: "保留客户陈述的业务数字并确认各数字的指代",
    possibility: `客户明确提到${statedQuantities.join("、")}；${hasEstimatedQuantity ? "其中包含估计或约数，不能改写为精确确定事实。" : "这些数字可以原样保留。"}${hasPastCurrentContrast ? "表达同时包含过去与当前的对比。" : ""}${hasUnknownTarget ? "具体对象或口径尚不明确，不能擅自归到某个供应商、订单或交期。" : "仍需确认统计范围和口径。"}`,
    strategy: "区分过去、当前、估计和确定事实，逐一确认数字对应的对象、单位与统计口径。",
    action: `确认${statedQuantities.join("、")}分别对应的对象、时间、单位和统计口径`
  };
  if (hasType("BUSINESS_PRACTICE", "BUSINESS_JUDGMENT", "ECONOMIC_JUDGMENT", "BUSINESS_FACT", "STATUS")) return {
    realNeed: "理解客户陈述的经营事实、习惯与判断",
    possibility: "这是一条可用于销售判断的经营陈述，即使不是标准问句，也不能视为信息不足。",
    strategy: "先区分客户明说的事实与系统推断，再确认它对采购、合作或下一步的实际影响。",
    action: "今天由销售向客户确认这项经营陈述对应的订单或产品、适用范围和条件，确认后再评估对当前合作的影响"
  };
  return null;
}

function shouldUseMeaningFirst(signals: SalesSignals, hasMeaningGuidance: boolean, intentCount: number) {
  if (!hasMeaningGuidance) return false;
  const understanding = signals.meaning.understanding;
  if (understanding.speakerRole === "INTERNAL_COMPANY" && understanding.utteranceType === "STATEMENT") return true;
  const futureRisk = signals.meaning.meaningUnits.some(unit => unit.type === "RISK_CONCERN"
    && ["EXPECTED_FUTURE", "HYPOTHETICAL", "CONDITIONAL", "POSSIBILITY"].includes(unit.modality));
  if (futureRisk && !signals.riskResponsibilityQuestion && !signals.warrantyCoverageQuestion) return true;
  const explicitSpecialHandling = signals.serviceComplaint || signals.negativeFeedback || signals.positiveFeedback
    || signals.resolutionTimelineQuestion || signals.ambiguousReferenceQuestion || signals.delayCauseQuestion
    || signals.materialKnowledgeQuestion || signals.enterpriseProfileQuestion || signals.commitmentConcern
    || signals.riskResponsibilityQuestion || signals.warrantyCoverageQuestion || signals.customerConfirmationPending
    || signals.unresolvedPastIssue || signals.historicalFactQuestion || signals.productMaterialQuestion
    || signals.discountRequest || signals.priceObjection || signals.selfSupplyComparison || signals.colorAcceptanceConcern
    || signals.crackingConcern || signals.qualityConcern || signals.stabilityConcern
    || signals.colorConsistency || signals.decisionPending || signals.deferralIntent || signals.trustConcern;
  if (explicitSpecialHandling) return false;
  if (["NO_ACTION", "ASK_CLARIFICATION"].includes(understanding.recommendedBehavior) && understanding.needDecision !== "ACTIONABLE") return true;
  if (["ACKNOWLEDGE", "SUMMARIZE", "STRUCTURE", "RECORD_FACT", "RECORD_PRACTICE", "RECORD_JUDGMENT", "NO_ACTION"].includes(signals.meaning.understanding.recommendedBehavior)
    && !explicitSpecialHandling) return true;
  if (intentCount === 0) return true;
  if (signals.priceObjection) return false;
  if (signals.qualityConcern && signals.orderContinuationConcern) return false;
  const explicitStatement = !signals.semantic.speechActs.includes("QUESTION") && signals.meaning.meaningUnits.some(unit =>
    ["BUSINESS_PRACTICE", "BUSINESS_JUDGMENT", "ECONOMIC_JUDGMENT", "RELATIONSHIP_SIGNAL", "REQUIREMENT"].includes(unit.type)
      || (unit.type === "BUSINESS_FACT" && unit.quantities.length > 0)
  );
  if (explicitStatement) return true;
  const implications = new Set(signals.meaning.businessImplications.map(item => item.type));
  if ((["COMMUNICATION_FATIGUE", "STRONG_NEGATIVE_STANCE", "CAPABILITY_GAP", "SOURCE_PRICE_VARIATION", "BATCH_VALIDATION", "SEPARATE_ACCOUNTING"] as const).some(item => implications.has(item))) return true;
  if (implications.has("PAYMENT_DELIVERY_MISMATCH") || implications.has("TRIAL_OPENNESS") || implications.has("SELF_PROCESSING_ADVANTAGE")
    || implications.has("INVENTORY_STRATEGY") || implications.has("ORDER_DEPENDENCY") || implications.has("ECONOMIC_THRESHOLD")) return true;
  if (implications.has("PRODUCT_CONSTRAINT")) return true;
  if (implications.has("AFTERSALES_RISK")) return (!signals.warrantyCoverageQuestion && !signals.riskResponsibilityQuestion)
    || !signals.semantic.speechActs.includes("QUESTION");
  if (implications.has("APPROVED_SOURCE_NEEDED")) return !signals.productMaterialQuestion
    && !signals.enterpriseProfileQuestion
    && !signals.warrantyCoverageQuestion
    && !signals.riskResponsibilityQuestion
    && !signals.discountRequest
    && !(signals.qualityConcern && signals.orderContinuationConcern);
  if (signals.meaning.knowledgeRoute === "GENERAL_DOMAIN_KNOWLEDGE"
    || implications.has("QUALITY_CONTROL_PRIORITY")
    || implications.has("AESTHETIC_PRIORITY")) return true;
  return false;
}

function salesGuidance(_customer: Customer, intents: SalesIntent[], signals: SalesSignals, communication: string) {
  const moistureQuestion = /含水率/.test(communication);
  if (signals.confirmedCustomerFacts.length) {
    const factLabels = [
      signals.confirmedCustomerFacts.includes("COLOR_DIFFERENCE_OCCURRED") ? "色差" : "",
      signals.confirmedCustomerFacts.includes("CRACKING_OCCURRED") ? "轻微开裂" : ""
    ].filter(Boolean).join("和");
    return {
      realNeed: `处理已明确发生的${factLabels}，并建立可核对的排查路径`,
      possibility: `客户本轮明确提到${factLabels}已经发生；原因、影响范围和责任仍待核对，不能改写成未来风险，也不能在核实前归责或保证不再发生。`,
      strategy: "先确认产品、问题批次、发生时间、范围、照片和对照标准，再按材料、结构、环境与工艺逐项核对；只回复已确认事实和下一步。",
      action: "先收集涉及的材料和问题批次、发生时间与范围、现场照片、对照样板、使用环境及当时的交付情况；资料收到后逐项核对，区分已知情况与待确认事项；核对清楚后向客户确认原因判断、处理建议及后续风险控制方式"
    };
  }
  if (signals.customerCommitments.length) {
    const materials = signals.customerCommitments.map(item => item.replace(/^提供/, "")).join("和");
    return {
      realNeed: `承接客户已明确的资料提供承诺，等待${materials}后继续判断`,
      possibility: `客户明确承诺提供${materials}；目前资料尚未收到，不能提前给出排查结果或确定时间。`,
      strategy: "先确认待收资料和接收节点；收到后核对涉及批次、问题表现和历史记录，再人工回复排查节点。",
      action: `等待客户提供${materials}；收到后核对涉及批次和问题表现，再继续判断并回复排查节点`
    };
  }
  if (signals.commercialIntent) {
    const cooperationType = signals.commercialIntent === "distribution_cooperation" ? "经销合作"
      : signals.commercialIntent === "strategic_cooperation" ? "战略合作"
      : signals.commercialIntent === "procurement_cooperation" ? "采购合作"
      : "普通询价";
    if (signals.commercialIntent === "distribution_cooperation") return {
      realNeed: "评估区域经销合作的试销范围、供货能力和双方支持边界",
      possibility: "对方明确提出区域经销合作，并给出门店覆盖和试销周期；这是可推进的经销合作意向，但产品范围、预计销量、供货能力和正式合作政策仍需核实。",
      strategy: "按经销合作而非普通试单处理；先确认区域、门店、试销目标、产品组合、预计销量和双方支持边界，再准备下一次会议。",
      action: "确认合作区域、门店范围、试销目标、产品范围、预计销量和双方支持边界；内部核对供货能力与正式合作政策后，准备下一次会议议程"
    };
    return {
      realNeed: `确认${cooperationType}的目标、范围和双方边界`,
      possibility: `本轮识别为${cooperationType}意向；合作条件和企业承诺仍需依据正式资料核对。`,
      strategy: "先确认合作对象、范围、数量、周期和决策人，再核对产品、供货能力与正式政策。",
      action: `确认${cooperationType}的范围、数量、周期、决策人和所需资料，再安排下一步沟通`
    };
  }
  if (signals.decisionPending && !signals.comparisonIntent) {
    return {
      realNeed: "与共同决策人确认方案价值、投入范围和实施安排",
      possibility: "客户尚未形成最终决定，需要和共同决策人商量；目前没有明确拒绝，也不能假定对方已经同意。",
      strategy: "提供便于共同讨论的价值、投入和实施要点，并针对共同决策人的具体顾虑逐项回应。",
      action: "整理方案价值、投入范围、实施安排和待确认事项，明天下午前发给客户供其与共同决策人讨论"
    };
  }
  const meaningGuidance = meaningDrivenGuidance(signals);
  const meaningFirst = shouldUseMeaningFirst(signals, Boolean(meaningGuidance), intents.length);
  const genericQualityConcern = signals.qualityConcern && !signals.colorConsistency;
  const qualityOrderTrustConcern = genericQualityConcern && signals.orderContinuationConcern;
  const openDecisionComparison = signals.decisionPending && signals.comparisonIntent && !signals.comparisonTargetKnown;
  const needs = [
    signals.serviceComplaint ? "客户对办事或服务表现表达强烈不满；具体事件待确认" : "",
    signals.negativeFeedback && !signals.serviceComplaint ? "客户明确表达负面评价；具体不满对象和原因待确认" : "",
    signals.positiveFeedback ? "客户给予正面反馈；具体认可点待确认" : "",
    signals.resolutionTimelineQuestion ? "客户追问某事项何时完成或解决；具体事项和当前节点待确认" : "",
    signals.ambiguousReferenceQuestion ? "客户正在强烈确认某个对象或情况；当前指代对象不明确" : "",
    signals.delayCauseQuestion ? "客户认为存在延误并追问原因；具体事项、节点和原因待核实" : "",
    signals.materialKnowledgeQuestion ? (signals.materialQuestionType === "comparison" ? "比较材料的一般特性与适用差异" : signals.materialQuestionType === "general_benefit" ? "了解材料的一般优点与适用边界" : "确认材料或产品术语的正式定义") : "",
    signals.enterpriseProfileQuestion ? (signals.enterpriseQuestionType === "products" ? "了解企业经批准的产品范围" : signals.enterpriseQuestionType === "capability" ? "了解企业经批准的能力与服务范围" : "了解选择企业的可核对理由") : "",
    signals.commitmentConcern ? "客户质疑既有表达或承诺是否兑现；具体承诺、来源、条件和履行状态待核实" : "",
    signals.riskResponsibilityQuestion ? "发生问题时的责任与售后保障边界；具体情形和正式政策待核对" : "",
    signals.warrantyCoverageQuestion ? "所问风险是否属于质保或售后覆盖范围；具体产品、条件和正式政策待核对" : "",
    signals.customerConfirmationPending ? "当前业务状态是等待终端客户确认；待确认内容、确认人和时间节点尚未明确" : "",
    signals.unresolvedPastIssue ? "客户明确表示此前问题尚未解决；具体事项和当前处理状态待确认" : "",
    signals.historicalFactQuestion ? "企业过去是否发生过同类问题；历史记录待核实" : "",
    signals.productMaterialQuestion ? (moistureQuestion ? "不同产品和批次适用的含水率及对应条件" : "具体产品是否属于所问材质；产品指向和批准资料待确认") : "",
    signals.discountRequest ? "是否存在可批准的优惠空间；报价范围、规格、数量和审批依据待确认" : "",
    signals.priceObjection ? "价格是否合理" : "",
    signals.selfSupplyComparison ? "自备料与供料方案的整单成本比较" : "",
    signals.colorAcceptanceConcern ? "当前颜色表现无法被客户接受；具体是颜色选择还是颜色偏差待确认" : "",
    signals.urgencyIntent ? (signals.urgencyTargetKnown ? "明确事项能否提速" : "客户希望加快；具体催办事项待确认") : "",
    signals.deliveryIntent ? (signals.standardDeliveryCycleQuestion ? "企业通常交货周期；正式标准和适用条件待核对" : "交期和排期确定性") : "",
    signals.crackingConcern ? "开裂原因待排查；目前仅确认客户询问开裂现象" : "",
    qualityOrderTrustConcern ? "质量顾虑已影响继续下单信心；具体质量表现和涉及范围待确认" : "",
    genericQualityConcern && !signals.crackingConcern && !qualityOrderTrustConcern ? "品质能否稳定达到要求；具体品质指标尚未确认" : "",
    signals.colorConsistency ? (signals.explicitPastColorIssue ? "此前批次的颜色差异（本轮明确提到）" : "当前色差顾虑") : "",
    signals.stabilityConcern ? (signals.deliveryIntent ? "稳定交付" : "稳定性范围与验证方式") : "",
    openDecisionComparison ? "决策人要求继续比较；比较对象、维度和待补信息尚未明确" : "",
    signals.decisionPending && !openDecisionComparison ? "内部决策尚未完成；具体待确认事项尚不明确" : "",
    signals.deferralIntent ? "客户希望暂缓并继续考虑；具体顾虑和后续时间尚未确认" : "",
    signals.trustConcern && !signals.trustConcernInferred && !qualityOrderTrustConcern ? "明确表达的信任顾虑" : ""
  ].filter(Boolean);
  const realNeed = meaningFirst && meaningGuidance
    ? meaningGuidance.realNeed
    : needs.length
    ? needs.join("、")
    : intents.length
      ? intents.map(intent => intentLabels[intent]).join("、")
      : meaningGuidance?.realNeed ?? "当前输入未提供足够信息，具体诉求待澄清";
  const possibility = meaningFirst && meaningGuidance
    ? meaningGuidance.possibility
    : signals.serviceComplaint
    ? "客户本轮明确表达强烈不满；涉及哪位人员、什么事件、哪个环节、发生时间、实际影响和责任归属都尚未确认。"
    : signals.negativeFeedback
    ? "客户本轮明确表达负面评价，但没有说明是在评价质量、服务、交期、价格、人员还是产品；不能自行确定投诉对象。"
    : signals.positiveFeedback
    ? "客户本轮给出正面评价；可以承接认可并确认具体做得好的部分，但不应把表扬改写成投诉、风险或强行成交信号。"
    : signals.resolutionTimelineQuestion
    ? "客户本轮追问某件事何时能完成或解决，但尚未说明具体事项、当前节点和可核对时间依据；不能直接给日期。"
    : signals.ambiguousReferenceQuestion
    ? "客户正在追问某个对象或情况，但当前输入没有足够指代信息；不能猜成产品、材质、价格、方案或问题。"
    : signals.delayCauseQuestion
    ? "客户本轮认为存在延误并追问原因；目前不知道涉及生产、设计、确认、物流还是其他环节，也不能先归责。"
    : signals.materialKnowledgeQuestion
    ? "这是一般材料知识或术语问题；一般行业认知必须与具体产品、订单、库存、价格和企业正式定义分开。"
    : signals.enterpriseProfileQuestion
    ? "这是企业产品、能力或价值事实问题；只能依据经批准的正式资料回答，没有依据时应明确资料缺口，不能自由营销。"
    : signals.commitmentConcern
    ? "客户本轮质疑某项表达或承诺没有兑现；具体内容、承诺人、时间、适用条件和当前履行状态均未确认，不能先承认违约或虚构处理进度。"
    : signals.riskResponsibilityQuestion
    ? "客户本轮询问若发生问题由谁负责；问题类型、发生条件、责任归属和正式售后或质量政策都尚未确认，不能现场承诺全责、赔偿、更换或保障年限。"
    : signals.warrantyCoverageQuestion
    ? "客户本轮询问某类风险是否有保障，并未表示风险已经发生；具体产品、适用条件、排除项和正式质保或售后政策尚未确认，不能承诺覆盖、赔偿、更换或期限。"
    : signals.customerConfirmationPending
    ? "这句话更像销售侧的内部状态记录，而不是终端客户对销售说的话；只能确认目前在等待客户确认，不能假定客户已收到信息、确认了哪项内容或何时会回复。"
    : signals.unresolvedPastIssue
    ? "客户本轮明确表示上次的问题仍未解决；具体是什么问题、何时发生、谁在处理以及内部实际状态尚未确认，不能声称已经安排或正在跟进。"
    : signals.historicalFactQuestion
    ? "客户本轮询问企业过去是否发生过同类问题；当前没有经过核实的企业历史记录支持肯定或否定结论。"
    : signals.productMaterialQuestion
    ? moistureQuestion
      ? "客户在问全部产品的含水率，但不同木种、产品、批次和使用条件不能直接套用同一数值；需要按对应正式记录核对。"
      : "客户本轮明确询问某个尚未指明的产品是否为原木或特定材质；没有具体产品、型号和批准资料，不能回答是或不是，也不能混同原木、实木与复合材。"
    : signals.discountRequest
    ? "客户本轮明确提出优惠或让价请求；报价范围、规格、数量、当前价格和可用审批政策尚未确认，不能现场承诺折扣、金额或审批结果。"
    : !intents.length && meaningGuidance
    ? meaningGuidance.possibility
    : !intents.length
    ? "当前信息不足，无法确认客户本轮意图、结论或推进状态。"
    : signals.colorAcceptanceConcern
    ? "本轮只能确认说话者转述其客户无法接受当前颜色表现；尚不能据此认定存在色差、质量事故、发错颜色或需要返工赔偿。"
    : signals.urgencyIntent && !signals.urgencyTargetKnown
    ? "客户本轮明确希望加快，但没有说明需要加快的具体事项；不能据此推断具体催办环节。"
    : signals.crackingConcern
    ? "客户本轮明确询问开裂现象的原因；具体产品、部位、发生时间和现场条件尚未确认，不能判断单一原因。"
    : qualityOrderTrustConcern
    ? "客户本轮明确表示质量顾虑已影响继续下单信心；具体质量表现、涉及订单或批次、验收依据和实际影响尚未确认，不能先认定某类质量事故或责任。"
    : genericQualityConcern
    ? "客户本轮明确表达了品质稳定性顾虑；具体指哪些品质指标尚不明确，需要先追问确认。"
    : signals.explicitPastColorIssue
    ? "客户本轮明确提到此前批次存在颜色差异；可以围绕本轮明确事实继续核对标准和复核方式。"
    : signals.colorConsistency
    ? "客户本轮明确表达了色差顾虑，但没有说明这是历史问题；需要继续确认标准和发生范围。"
    : signals.trustConcernInferred
    ? "本轮明确提到过去的问题，可能存在信任顾虑，但这只是判断，需要进一步确认。"
    : signals.trustConcern
    ? "客户本轮明确表达了信任顾虑；可以通过可核对证据和人工复核节点继续确认。"
    : openDecisionComparison
    ? "客户本轮只明确转述决策人要求继续比较；尚不能据此认定是在比较价格、供应商、产品或方案，也不能判断最终决策倾向。"
    : signals.decisionPending
    ? "客户本轮明确表示内部决策尚未完成；尚不能据此推断其他核心需求。"
    : signals.deferralIntent
    ? "客户本轮表示需要继续考虑；这代表暂缓，而不等于明确拒绝、已经决定不买或存在某项特定异议。"
    : signals.selfSupplyComparison
      ? "客户正在比较自备料与供料的整单成本；需要先核对两种方案的材料责任、损耗和适配边界。"
      : signals.priceObjection
      ? "客户明确认为当前价格偏高，但比较口径、规格和数量尚未确认；需要先按同一口径核对成本。"
      : `当前输入明确涉及${realNeed}，可以先补齐关键条件，再判断下一步。`;
  const strategy = [
    signals.serviceComplaint ? "先接住客户情绪，不争辩、不急于解释；请客户说明具体不满意的事项，再基于事实决定后续核实与处理。" : "",
    signals.negativeFeedback && !signals.serviceComplaint ? "先接住负面情绪，明确当前不知道客户在评价哪一方面；追问具体事项，不直接进入技术解释。" : "",
    signals.positiveFeedback ? "接收正面反馈，确认客户具体认可的部分，将其作为关系推进信息；不过度销售，也不硬转成交。" : "",
    signals.resolutionTimelineQuestion ? "先确认客户所指的具体事项、当前实际节点和目标时间，再人工核对可承诺进度；对象不明时不猜测。" : "",
    signals.ambiguousReferenceQuestion ? "明确指出当前指代对象不足，结合上一轮对话核对客户具体问的是产品、材料、问题还是事项。" : "",
    signals.delayCauseQuestion ? "先确认延误涉及的事项、原计划、当前节点和已核实事实；不猜原因、不甩锅。" : "",
    signals.materialKnowledgeQuestion ? (signals.materialQuestionType === "term_definition" ? "明确术语定义需要正式产品资料；当前资料不足时标记缺口，不用行业习惯替企业下定义。" : "提供有边界的一般材料认知，并明确它不代表具体产品或订单事实。") : "",
    signals.enterpriseProfileQuestion ? "只依据经批准的企业、产品和服务资料回答；资料不足时明确缺口，并先确认客户关注场景。" : "",
    signals.commitmentConcern ? "先承接可信度质疑，核对客户所指的具体承诺、来源、条件和当前履行状态；不先辩解，也不承认未经核实的违约。" : "",
    signals.riskResponsibilityQuestion ? "先确认客户关注的具体风险情形，再依据正式售后、质量政策或合同条款说明责任边界；没有批准依据时只承诺核实，不创造政策。" : "",
    signals.warrantyCoverageQuestion ? "先确认具体产品和客户所问风险，再依据正式质保、售后政策或合同条款核对覆盖范围与条件；不把询问改写成已发生事故。" : "",
    signals.customerConfirmationPending ? "把它作为待确认状态处理：补齐待确认事项、确认人和下一次检查节点；不要把内部状态原样当作客户回复，也不要虚构客户态度。" : "",
    signals.unresolvedPastIssue ? "先查询可用内部记录并确认具体事项、当前处理状态和客户仍认为未解决的部分；避免让客户无谓重复，也不虚构已安排的处理。" : "",
    signals.historicalFactQuestion ? "明确区分客户提问与企业历史事实；只核对经批准的内部记录，不用案例资料、测试数据或其他客户记录代替证据。" : "",
    signals.productMaterialQuestion ? (moistureQuestion ? "先确认木种、产品或批次和使用环境，再依据对应正式含水率记录回答；不把单一记录扩展为全部产品事实。" : "先确认具体产品或型号，再只依据批准的产品规格、材质说明或可追溯资料回答；不用名称、话术或行业常识猜测。") : "",
    signals.discountRequest ? "先确认本次报价范围、规格和数量，再按正式优惠或报价政策核对可申请空间；没有批准结果时只承诺核实，不口头让价。" : "",
    signals.priceObjection ? "先认可价格顾虑，比较整单成本而不是争论单价。" : "",
    signals.crackingConcern ? "先确认开裂位置、发生时间、产品结构和现场情况；材料、结构、环境或工艺只能作为待验证方向。" : "",
    signals.selfSupplyComparison ? "把自备料与供料两种方案的材料责任、损耗、品质和进度风险列清楚。" : "",
    signals.colorAcceptanceConcern ? "先确认无法接受的是整体颜色选择、实物与样板偏差、局部色差、深浅还是其他视觉问题，再判断处理方向。" : "",
    signals.standardDeliveryCycleQuestion ? "先核对正式交付标准以及产品、规格、数量和订单条件；没有统一依据时明确条件边界，不编造固定周期。" : signals.deliveryIntent || (signals.urgencyIntent && signals.urgencyTargetKnown) ? "先核具体事项、当前实际节点和目标时间，再确认可承诺的进度，不做空口承诺。" : "",
    signals.urgencyIntent && !signals.urgencyTargetKnown ? "确认客户希望加快的具体事项、当前实际节点和期望时间；在对象不明时不猜测催办环节。" : "",
    qualityOrderTrustConcern ? "先承接质量引发的继续下单信任顾虑，再确认具体质量表现、涉及订单或批次、验收依据和实际影响；不先假定事故类型或责任。" : "",
    genericQualityConcern && !qualityOrderTrustConcern ? "先确认客户具体担心的品质指标，再针对确认项提供可核对说明；信息不足时不自行假设具体问题。" : "",
    signals.colorConsistency ? "围绕本轮明确的色差顾虑，先确认颜色标准、涉及范围和复核方式，再提供对应的可核对说明。" : "",
    signals.stabilityConcern ? "先明确本轮所指的稳定性范围，再用可核对指标和复核节点说明。" : "",
    signals.trustConcernInferred ? "将信任顾虑保持为待确认判断，先询问客户希望优先核对的证明，不把过去的问题改写成已经失去信任。" : "",
    signals.trustConcern && !signals.trustConcernInferred && !qualityOrderTrustConcern ? "针对本轮明确表达的信任顾虑提供可核对证明，避免泛泛保证。" : "",
    openDecisionComparison ? "确认要比较的对象、维度、决策人还缺的信息和下一次确认节点；比较口径不明时不先推送价格或其他资料。" : "",
    signals.decisionPending && !openDecisionComparison ? "先确认由谁决策、还缺哪些信息以及下一次确认节点，不擅自补充未表达的核心需求。" : "",
    signals.deferralIntent ? "尊重客户暂缓节奏，只确认还需要考虑的因素和合适的后续联系时间；不擅自归因，也不施压。" : "",
    meaningFirst && meaningGuidance ? meaningGuidance.strategy : !intents.length && meaningGuidance ? meaningGuidance.strategy : ""
  ].filter(Boolean).join("");
  const action = meaningFirst && meaningGuidance
    ? meaningGuidance.action
    : signals.serviceComplaint
    ? "先请客户说明具体发生了什么、哪个环节最不满意；听清事实后，再决定需要核实和处理的下一步"
    : signals.negativeFeedback
    ? "先确认客户具体对质量、服务、交期、价格、人员还是产品不满意，再按已核实事实安排下一步"
    : signals.positiveFeedback
    ? "感谢客户反馈并确认这次具体认可的环节，记录为后续保持与关系推进依据，不强行转成交"
    : signals.resolutionTimelineQuestion
    ? "确认客户所指的具体事项、当前实际节点和目标时间，人工核对后再回复可承诺进度"
    : signals.ambiguousReferenceQuestion
    ? "结合上一轮对话确认客户具体指的是哪个产品、材料、问题或事项，再给出对应说明"
    : signals.delayCauseQuestion
    ? "确认延误事项、原计划、当前节点和已核实记录，再说明可确认原因与下一步；核实前不归责"
    : signals.materialKnowledgeQuestion
    ? (signals.materialQuestionType === "term_definition" ? "由销售向企业产品负责人核对术语的正式定义、适用产品和范围，再准确回复客户；不要求客户提供企业内部资料" : "确认具体材种、用途和比较维度；一般知识与正式产品资料分开说明")
    : signals.enterpriseProfileQuestion
    ? "确认客户关注的产品、能力或价值场景，并核对经批准的正式资料；资料不足时先补资料再回复"
    : signals.commitmentConcern
    ? "核对客户所指的具体承诺、来源、条件和当前履行状态，再基于记录说明下一步"
    : signals.riskResponsibilityQuestion
    ? "确认客户关注的具体问题情形，并核对正式售后、质量政策或合同条款后，再说明责任与保障边界"
    : signals.warrantyCoverageQuestion
    ? "确认具体产品和风险情形，核对正式质保、售后政策或合同条款后，再说明是否覆盖及适用条件"
    : signals.customerConfirmationPending
    ? "记录待客户确认的具体事项、确认人和下一次检查节点；需要对客沟通时，再基于明确事项单独拟稿"
    : signals.unresolvedPastIssue
    ? "先查询可用内部记录，确认具体事项、当前处理状态和待解决部分；信息不足时只追问必要信息"
    : signals.historicalFactQuestion
    ? "核对经批准的企业历史记录；确认有可靠依据后，再向客户准确回复是否存在同类记录"
    : signals.productMaterialQuestion
    ? "确认具体产品或型号并查验批准的产品规格、材质说明或可追溯资料，再准确回复材质结论"
    : signals.discountRequest
    ? "确认报价范围、规格、数量和当前报价，再依据正式优惠或报价政策发起人工核对；批准前不承诺优惠"
    : !intents.length && meaningGuidance
    ? meaningGuidance.action
    : !intents.length
    ? "先追问本轮最想确认的问题、关键条件和期望下一步，不沿用既有需求记录代替当前诉求"
    : signals.selfSupplyComparison
    ? "收集规格、数量、用料方式和目标交期，人工核对自备料/供料两套成本与最快可承诺排期"
    : signals.priceObjection
      ? "确认报价范围、规格、数量和客户当前比较口径，人工核对同口径成本与可确认的报价边界"
    : signals.colorAcceptanceConcern
      ? "确认是整体颜色选择、实物与样板偏差、局部色差、深浅还是其他视觉问题，再决定后续核对与处理方向"
    : signals.standardDeliveryCycleQuestion
      ? "核对正式交付标准和适用的产品、规格、数量及订单条件，再回复通常周期；没有依据时不提供固定天数"
    : signals.deliveryIntent || (signals.urgencyIntent && signals.urgencyTargetKnown)
      ? "先问清木种、规格、数量和送货地点，再核对现有库存、生产排期与物流时间，回复最早可确认的交付节点"
    : signals.urgencyIntent
      ? "追问需要加快的具体事项、当前节点和期望时间，确认后再给出可执行的进度答复"
    : signals.crackingConcern
      ? "确认开裂位置、发生时间、产品结构、现场环境和照片，再按材料、结构、环境与工艺方向逐项排查"
    : signals.colorConsistency
      ? "确认颜色标准、样板和批次复核方式，再提供对应控制说明供人工确认"
    : qualityOrderTrustConcern
      ? "确认具体质量表现、涉及订单或批次、验收依据和实际影响，再核对可验证记录与恢复继续下单信心的处理路径"
    : genericQualityConcern
      ? "追问具体担心的品质指标和验收标准，确认后再提供对应说明供人工确认"
    : signals.stabilityConcern
      ? "确认本轮所指的稳定性范围和复核方式，再提供对应说明供人工确认"
    : openDecisionComparison
      ? "确认比较对象、比较维度、决策人还缺的信息和下一次确认节点，再准备对应的可核对内容"
    : signals.decisionPending
      ? "确认决策人、待补信息和下一次内部确认节点，再安排安全的跟进动作"
    : signals.deferralIntent
      ? "确认客户还需要考虑的因素和合适的后续联系时间；若客户不愿补充，则尊重其暂缓决定"
    : signals.existingSupplier
      ? "先问清客户对现供应商在品质、交付、补单或服务中哪一项存在实际缺口，再决定提供对比样品、补单方案还是继续保持联系"
    : signals.sampleRequest
      ? "确认客户想试的产品、规格、数量、验收标准和期望时间，再核对可执行的小批量试单方案"
    : signals.trustConcern
      ? "确认希望优先核对的证明与复核节点，再提供对应资料供人工确认"
      : "围绕本轮明确问题补齐关键条件，给出一个需要人工确认的安全下一步";
  return { realNeed, possibility, strategy: strategy || meaningGuidance?.strategy || (intents.length ? "围绕本轮明确问题补齐判断依据，不把历史画像改写成当前事实。" : "先澄清本轮诉求，不把历史画像改写成当前事实。"), action, intents };
}

function salesClarifyingPoints(signals: SalesSignals) {
  const qualityOrderTrustConcern = signals.qualityConcern && !signals.colorConsistency && signals.orderContinuationConcern;
  const openDecisionComparison = signals.decisionPending && signals.comparisonIntent && !signals.comparisonTargetKnown;
  const points = [
    signals.riskResponsibilityQuestion ? "具体风险情形，以及适用的正式售后、质量政策或合同条款" : "",
    signals.warrantyCoverageQuestion ? "具体产品、所问风险情形，以及适用的正式质保、售后政策或合同条款" : "",
    signals.customerConfirmationPending ? "待客户确认的具体事项、确认人和下一次检查节点" : "",
    signals.unresolvedPastIssue ? "具体事项、当前处理状态和仍待解决的部分" : "",
    signals.productMaterialQuestion ? "具体产品或型号，以及对应的批准产品规格、材质说明或可追溯资料" : "",
    signals.discountRequest ? "报价范围、规格、数量、当前报价和适用的正式优惠或报价政策" : "",
    signals.selfSupplyComparison ? "报价范围、规格、数量和用料方式" : "",
    signals.priceObjection ? "报价范围、规格、数量和客户当前比较口径" : "",
    signals.colorAcceptanceConcern ? "整体颜色选择、实物与样板偏差、局部色差、深浅或其他视觉问题" : "",
    signals.deliveryIntent || (signals.urgencyIntent && signals.urgencyTargetKnown) ? "具体事项、当前实际节点和目标时间" : "",
    signals.urgencyIntent && !signals.urgencyTargetKnown ? "需要加快的具体事项、当前节点和期望时间" : "",
    signals.crackingConcern ? "开裂位置、发生时间、产品结构、现场情况和照片" : "",
    qualityOrderTrustConcern ? "具体质量表现、涉及订单或批次、验收依据和实际影响" : "",
    signals.qualityConcern && !signals.colorConsistency && !qualityOrderTrustConcern ? "具体担心的品质指标和验收标准" : "",
    signals.colorConsistency ? "颜色标准、样板和批次复核方式" : "",
    signals.stabilityConcern ? "需要重点核对的稳定性指标和复核节点" : "",
    signals.trustConcern && !qualityOrderTrustConcern ? "希望优先核对的证明和人工复核节点" : "",
    openDecisionComparison ? "比较对象、比较维度、决策人还缺的信息和下一次确认节点" : "",
    signals.decisionPending && !openDecisionComparison ? "决策人、待补信息和下一次确认节点" : "",
    signals.deferralIntent ? "还需要考虑的因素和合适的后续联系时间" : ""
  ].filter(Boolean);
  return Array.from(new Set(points)).join("；") || "本轮问题的关键条件和期望结果";
}

function salesCommitmentBoundary(signals: SalesSignals) {
  if (signals.riskResponsibilityQuestion) return "责任、赔偿、更换或保障年限";
  if (signals.warrantyCoverageQuestion) return "质保覆盖、赔偿、更换或保障期限";
  if (signals.customerConfirmationPending) return "客户态度、确认结果或回复时间";
  if (signals.productMaterialQuestion) return "产品材质";
  if (signals.discountRequest) return "折扣、优惠金额或审批结果";
  if (signals.priceObjection || signals.selfSupplyComparison) return "成本或方案";
  if (signals.colorAcceptanceConcern) return "色差原因、质量责任或处理方案";
  if (signals.deliveryIntent || (signals.urgencyIntent && signals.urgencyTargetKnown)) return "进度或时间";
  if (signals.urgencyIntent) return "具体事项或时间";
  if (signals.qualityConcern || signals.colorConsistency || signals.stabilityConcern) return "品质或稳定性";
  return "结果";
}

function statedFollowUpWindow(communication: string) {
  return communication.match(/今天|明天|后天|过几天|下周|下个月|月底|下月(?:上旬|中旬|下旬)?/)?.[0] ?? "合适的时候";
}

function specificSalesAction(communication: string, signals: SalesSignals, fallback: string) {
  if (signals.riskResponsibilityQuestion) return "先登记涉及的产品、订单批次、问题表现、数量和现场证据，再按合同与正式质量政策核对责任边界和可执行的处理方案";
  if (signals.existingSupplier) return "先问清客户对现供应商在品质、交付、补单或服务中哪一项存在实际缺口，再决定提供对比样品、补单方案还是继续保持联系";
  if (signals.urgencyIntent && !signals.deliveryIntent) return "先确认客户希望加快的具体事项，以及所说时间对应的动作；未经确认不把它记为交货期限";
  if (signals.deliveryIntent && /急单|(?:三天|3天).{0,8}(?:交|到|发)/.test(communication)) return "先问清木种、规格、数量和送货地点，再核对现有库存、生产排期与物流时间，回复最早可确认的交付节点";
  if (signals.sampleRequest && /少量|小批量|试单/.test(communication)) return "确认客户想试的产品、规格、数量、验收标准和期望时间，再核对可执行的小批量试单方案";
  if (signals.priceObjection) return "确认报价范围、材料规格、数量和客户当前比较口径，再按同一口径说明单价、损耗、品质责任与交付差异";
  if (/樱桃木|分色分级/.test(communication)) return "确认客户的应用项目、目标色板、纹理要求和验收方式，再按同一标准准备可核对的分色分级说明或样板";
  if (/二次烘干/.test(communication)) return "确认木种、厚度、当前含水状态和后续使用环境，再依据正式工艺资料核对适用的二次烘干条件";
  if (/含水率/.test(communication)) return "确认产品批次、木种、测量位置和使用环境，再按正式含水率记录核对是否满足对应要求";
  return fallback;
}

function highRequirementKind(communication: string) {
  const compact = communication.replace(/\s+/g, "");
  if (!/(?:要求|标准)(?:比较|较|很|挺|特别|更)?高/.test(compact)) return "";
  if (/外观|颜色|色泽|纹理|分色|等级/.test(compact)) return "外观、颜色或等级";
  if (/品质|质量|品控|验收/.test(compact)) return "品质和验收";
  return "具体要求";
}

function citationText(item: KnowledgeCitation) {
  return `${item.name}\n${item.excerpt}`;
}

type KnowledgeReplyResult = { analysis: AdvisorAnalysis; templateCitations: KnowledgeCitation[]; handled: boolean };

function statesKnowledgeGap(excerpt: string) {
  return /尚未记载|未记载|没有记载|未说明|未发现|资料没有|无相关记载|待补|暂无|(?:仅|只)(?:为|是|登记|记录|列出|有)[^。！？\n]{0,10}名称/.test(excerpt);
}

function knowledgeSentences(excerpt: string) {
  return excerpt.split(/(?<=[。！？；])|\n+/).map(value => value.trim()).filter(Boolean);
}

// Scope limits such as "不代表…", "不等于…" or "不高于12%" narrow a statement; they do not deny it.
function affirmativeStatement(sentence: string) {
  const core = sentence
    .replace(/无水压贴|是否/g, "")
    .replace(/不(?:高于|超过|大于)/g, "")
    .replace(/不(?:代表|等于|意味着|能直接|可直接|宜直接)[^，。；！？]*/g, "");
  return !statesKnowledgeGap(sentence) && !/[不没未无非否]/.test(core);
}

function asSentence(text: string) {
  const value = text.trim();
  return /[。！？]$/.test(value) ? value : `${value.replace(/[；;，,]+$/, "")}。`;
}

const CAUSAL_COMMERCIAL_TOPIC = /发货|备货|物流|交期|交货|交付|报价|价格|订单|库存|这批|本批|多少|几天/;
// Price, delivery and compensation questions never take a knowledge-only draft, even when combined with a process topic.
const COMMERCIAL_QUESTION_TOPIC = /报价|价格|多少钱|费用|成本|优惠|折扣|交期|交货|交付|发货|到货|排期|赔付|赔偿|理赔|索赔|补偿/;
const INTERNAL_EXCERPT = /仅限内部|仅供内部|内部(?:资料|说明|使用|文件|参考|安排|培训|材料)/;
const REGISTRY_ONLY = /目录|培训|标题|名称|登记|标签|清单/;
const MOISTURE_LIMIT = /(?:≤|<=|不高于|不超过|不大于)\s*\d+(?:\.\d+)?\s*[%％]|\d+(?:\.\d+)?\s*[%％]\s*(?:以下|以内)|执行[^，。；！？]{0,20}标准/;

// The body may answer "why is X stable" only if every sentence stays on X (or its head noun right
// after X was named), the cause is explicit, and nothing is negated, internal, compared or about orders.
function causalStabilityEvidence(excerpt: string, subject: string) {
  const text = excerpt.trim();
  // Short drafts are capped at 100 characters; leave room for the closing full stop.
  if (text.length > 98 || /\n|[：:]/.test(text)) return false;
  if (statesKnowledgeGap(text) || /[不没未无非否]/.test(text) || CAUSAL_COMMERCIAL_TOPIC.test(text)) return false;
  if (/仅限内部|仅供内部|内部(?:资料|说明|使用|文件|参考|安排)|已安排|(?:只|仅)(?:在|限|用于|供)员工培训|不得对外|不可对外|勿对外/.test(text)) return false;
  // A comparison or a switched referent (后者, 另一组) may carry the cause for a different object.
  if (/对比|后者|前者|另一(?:个|种|类|组)/.test(text)) return false;
  const head = subject.slice(-2);
  const determiner = "(?:本组|该组|这组|该|这|此|其)?";
  const sentences = knowledgeSentences(text);
  if (!sentences.length || sentences.length > 3) return false;
  if (!new RegExp(`^${determiner}${subject}`).test(sentences[0])) return false;
  if (!sentences.slice(1).every(value => new RegExp(`^${determiner}(?:${subject}|${head})`).test(value))) return false;
  // A clause opening with another material (e.g. 泡沫板) has a different subject.
  const clauses = text.split(/[，,。；！？]/).map(value => value.replace(/^(?:本组|该组|这组|该|这|此|其|所以|因此|因而|从而|再|并|且|先|又)+/, "")).filter(Boolean);
  if (clauses.some(value => !value.startsWith(subject) && !value.startsWith(head) && /^[一-鿿]{0,3}[板材料木品件]/.test(value))) return false;
  const causal = text.match(/(?:所以|因此|因而|从而)([^，。；！？]{0,16}?)(?:尺寸|形状|含水率?)(?:较|更|相对)?稳定/);
  if (!causal) return false;
  return !/[板材料木品件]/.test(causal[1].split(subject).join("").split(head).join(""));
}

// A single "why is X stable" question may reuse one retrieved body that passes the evidence check.
function applyCausalKnowledgeReply(analysis: AdvisorAnalysis, communication: string, citations: KnowledgeCitation[]): KnowledgeReplyResult {
  const unchanged = { analysis, templateCitations: [] as KnowledgeCitation[], handled: false };
  const compact = communication.replace(/\s+/g, "");
  const questions = compact.split(/[？?]+/).filter(Boolean);
  if (questions.length !== 1 || CAUSAL_COMMERCIAL_TOPIC.test(compact) || COMMERCIAL_QUESTION_TOPIC.test(compact)) return unchanged;
  const subject = questions[0].match(/^(?:你们的?|贵司的?)?([一-鿿]{2,12}?)为什么(?:会|能|比较|这么|那么)?稳定$/)?.[1];
  if (!subject) return unchanged;
  const evidence = citations.find(item => causalStabilityEvidence(item.excerpt, subject));
  if (!evidence) return unchanged;
  // The body is at most 98 characters, so the short draft keeps the full fact after formatting.
  const body = asSentence(evidence.excerpt);
  const replies: Record<ReplyMode, string> = {
    short: body,
    standard: `资料中的说明是：${body}以上仅限资料所述范围，其他产品或使用条件需另行核对。`,
    detailed: `资料中的说明是：${body}这一说明只适用于资料所述范围，不扩展到其他产品、批次或使用条件。如果您关心具体产品或使用条件，我再按对应资料核对后回复。`
  };
  return {
    analysis: {
      ...analysis,
      realNeed: `说明${subject}稳定的资料依据`,
      possibility: "资料说明了所述范围内较稳定的原因；不扩展到其他产品、批次或条件。",
      recommendedAction: "如客户继续询问具体产品或使用条件，再按对应资料核对",
      recommendedReply: replies.standard,
      replies
    },
    templateCitations: [evidence],
    handled: true
  };
}

function selectRuleCitations(citations: KnowledgeCitation[], communication: string, analysis: AdvisorAnalysis) {
  if (!citations.length) return [];
  const compact = communication.replace(/\s+/g, "");
  const topicPatterns: Array<[RegExp, RegExp]> = [
    [/二次烘干/, /二次烘干/],
    [/无水压贴|恒心无水压贴/, /无水压贴/],
    [/含水率/, /含水率|12%|12％/],
    [/供应商/, /供应商|补单|合作/],
    [/价格|报价|便宜|贵/, /价格|报价|成本|差价/],
    [/急单|赶交期|交期|交付/, /急单|交期|交付|排期/],
    [/品质|质量|外观|等级|验收/, /品质|质量|外观|等级|验收/]
  ];
  const topic = topicPatterns.find(([question]) => question.test(compact));
  if (topic) {
    const matched = citations.filter(item => topic[1].test(citationText(item)));
    if (matched.length) return matched.slice(0, 2);
  }
  const replyText = `${analysis.replies.short}\n${analysis.replies.standard}\n${analysis.replies.detailed}`;
  return citations.filter(item => {
    const terms = item.excerpt.match(/[\u4e00-\u9fff]{2,8}/g) ?? [];
    return terms.some(term => compact.includes(term) && replyText.includes(term));
  }).slice(0, 1);
}

// Only a body sentence that affirmatively states the fact may select and cite a fixed template.
function applyYuanpeiKnowledgeReplies(analysis: AdvisorAnalysis, communication: string, citations: KnowledgeCitation[], businessPackId: string): KnowledgeReplyResult {
  const unchanged = { analysis, templateCitations: [] as KnowledgeCitation[], handled: false };
  if (businessPackId !== "yuanpei-manual-acceptance-pack") return unchanged;
  const compact = communication.replace(/\s+/g, "");
  if (COMMERCIAL_QUESTION_TOPIC.test(compact)) return unchanged;
  // An excerpt marked for internal use is rejected as a whole, even if one sentence looks usable.
  const usable = citations.filter(item => !INTERNAL_EXCERPT.test(item.excerpt));
  const statedIn = (item: KnowledgeCitation, test: (sentence: string) => boolean) => knowledgeSentences(item.excerpt).find(sentence => affirmativeStatement(sentence) && test(sentence));
  const withReplies =(templateCitations: KnowledgeCitation[], replies: Record<ReplyMode, string>, realNeed: string, possibility: string, action: string) => ({
    analysis: {
      ...analysis,
      realNeed,
      possibility,
      recommendedAction: action,
      recommendedReply: replies.standard,
      replies,
      // Without a usable body the drafts only ask to verify, so the evidence gap stays open.
      ...(templateCitations.length ? {} : { approvedSourceGap: true })
    },
    templateCitations,
    handled: true
  });
  if (/二次烘干/.test(compact)) {
    // The sentence itself must say what 二次烘干 is used for or does; lists, titles and labels do not count.
    const purposeSentence = (item: KnowledgeCitation) => statedIn(item, sentence => sentence.length <= 98
      && /[。！？；]$/.test(sentence) && !/[：:#《》【】]/.test(sentence) && !REGISTRY_ONLY.test(sentence) && /含水|稳定/.test(sentence)
      && /二次烘干(?:的)?(?:主要)?(?:目的|作用)?(?:是|在于)?[，,]?(?:在[^，,。；！？]{1,12}?基础上[，,]?)?(?:再次|重新)?(?:用于|用来|为了|以|从而|可以|能够|能|可|通过|会|将|把|使|让|帮助|进一步|降低|减少|稳定|控制|调整|平衡|后)/.test(sentence));
    const purpose = usable.filter(item => purposeSentence(item));
    // A parameter boundary may be cited for verification; a bare registration may not.
    const parameterSources = usable.filter(item => purposeSentence(item)
      || (/二次烘干/.test(citationText(item)) && statedIn(item, sentence => /温度|时长|参数|曲线|工艺文件/.test(sentence))));
    if (/温度|多少度|几度|多久|时长|小时|曲线|参数/.test(compact)) {
      return withReplies(parameterSources, {
        short: "二次烘干的温度和时长要按具体产品及正式工艺文件确认，现在不能直接报一个通用参数。",
        standard: "二次烘干没有可以直接套用到所有产品的温度和时长。需要先确认产品、木种和规格，再按正式工艺文件核对；资料未确认前我不随意报参数。",
        detailed: "二次烘干的温度、时长和工艺曲线会受产品、木种、规格、厚度及当前材料状态影响，不能把某一批次的参数当成所有产品的通用标准。您把具体产品、木种、规格和目前的材料状态发我，我会按对应的正式工艺文件核对适用条件，再回复可执行的参数；没有文件依据的数字不会随意提供。"
      }, "确认二次烘干参数的正式适用条件", "具体温度、时长与曲线需按正式工艺文件核对，当前不报通用参数。", "确认产品、木种和规格后，查询正式工艺文件中的适用参数");
    }
    if (purpose.length) {
      // Drafts repeat the source sentence; no effect beyond what it states is added.
      const stated = asSentence(purposeSentence(purpose[0])!);
      return withReplies(purpose.slice(0, 1), {
        short: stated,
        standard: `资料中的说明是：${stated}具体产品是否适用，需要按正式工艺资料核对。`,
        detailed: `资料中的说明是：${stated}这是资料对二次烘干用途的说明，不代表所有产品都套用同一参数。如果您想确认某批产品是否需要做，请把木种、规格和使用场景发我，我再按正式工艺资料核对。`
      }, "说明二次烘干的用途", "资料说明了二次烘干的用途；温度、时长和其他效果未在该说明中给出，不补充。", "如客户继续询问某批产品，再确认产品与规格并核对正式工艺文件");
    }
    return withReplies([], {
      short: "二次烘干的作用，现有资料没有可以直接引用的说明，我先核对正式工艺资料再回复您。",
      standard: "关于二次烘干的作用，现有资料还没有可以直接引用的说明。我先按正式工艺资料核对，确认后再给您准确回复，不先下结论。",
      detailed: "关于二次烘干的作用，目前查到的资料没有给出可以直接引用的说明，我不凭经验先下结论。您方便的话把关注的产品、木种和规格发我，我按正式工艺资料核对后再回复您。"
    }, "核对二次烘干用途的正式资料", "现有资料没有可直接引用的二次烘干用途说明，不能给出肯定解释。", "按正式工艺资料核对二次烘干的用途和适用产品后再回复");
  }
  const moistureQuestion = /含水率/.test(compact);
  // Only a body sentence naming all products, moisture and an explicit limit or standard counts; scope labels and test results do not.
  const moistureSentence = (item: KnowledgeCitation) => statedIn(item, sentence => sentence.length <= 60
    && /(?:所有|全部)的?产品/.test(sentence) && /含水率/.test(sentence) && MOISTURE_LIMIT.test(sentence)
    && !/抽测|抽检|实测|测得|检测结果|上次|本次|这次|曾/.test(sentence));
  const moisture = moistureQuestion ? usable.filter(item => moistureSentence(item)) : [];
  if (moisture.length) {
    // Drafts repeat the source value and scope only, plus how to verify a batch.
    const stated = asSentence(moistureSentence(moisture[0])!);
    return withReplies(moisture, {
      short: `资料写明：${stated}具体批次需按正式质检记录核对。`,
      standard: `资料中的说明是：${stated}这里只注明资料写明的数值和范围。如需确认具体批次，请提供产品批次、复测工具和取样位置，我们按正式质检要求核对。`,
      detailed: `资料中的说明是：${stated}这里只转述资料写明的数值和适用范围，不补充其他结论。如果现场复测结果不同，请记录产品批次、复测工具、取样位置、环境和时间，交由品质人员按对应记录复核后再给出结论。`
    }, "确认所有产品适用的正式含水率标准", "资料写明了所有产品适用的含水率限值或执行标准；资料未写明的结论不补充，现场复测细节仍需按正式质检要求核对。", "如涉及现场复测，记录使用工具、取样位置、环境和时间并交由品质人员复核");
  }
  if (/无水压贴|恒心无水压贴/.test(compact)) {
    // The body must describe the process or define it; a name, label or registration is not evidence.
    const pressingSentence = (item: KnowledgeCitation) => statedIn(item, sentence => {
      const rest = sentence.replace(/无水压贴/g, "");
      return sentence.length <= 98 && /无水压贴/.test(sentence) && !REGISTRY_ONLY.test(sentence)
        && /通过|用于|减少|降低|提高|控制|受控|是指|指的是|是一种|是在|方式|工艺|采用|利用/.test(rest)
        && /压贴|压合|贴合|水分|含水|胶|压力|温度/.test(rest);
    });
    const pressing = usable.filter(item => pressingSentence(item));
    if (pressing.length) {
      // Drafts repeat the source sentence; effects it does not state are not added.
      const stated = asSentence(pressingSentence(pressing[0])!);
      return withReplies(pressing, {
        short: stated,
        standard: `无水压贴是正式名称。资料中的说明是：${stated}这不等于零含水或完全防水；具体产品是否适用，需要按正式工艺资料核对。`,
        detailed: `无水压贴是原配精材的正式工艺名称，历史名称只作为检索别名。资料中的说明是：${stated}这里只转述资料写明的工艺做法，不代表零含水或完全防水，也不补充资料未写明的效果。如果您想确认某款产品是否适用，还需要结合产品、材料和正式工艺要求再核对。`
      }, "解释无水压贴的正式定义和做法", "资料说明了无水压贴的工艺做法；资料未写明的效果不补充，具体材料、压力与时间仍需正式SOP。", "如客户询问具体参数，再按产品和正式SOP核对");
    }
    return withReplies([], {
      short: "无水压贴的具体做法，现有资料没有可以直接引用的说明，我先核对正式工艺资料再回复您。",
      standard: "关于无水压贴的具体工艺，现有资料还没有可以直接引用的说明。我先按正式工艺资料核对，确认后再给您准确回复，不先下结论。",
      detailed: "关于无水压贴的具体工艺和定义，目前查到的资料没有给出可以直接引用的说明，我不凭经验先下结论。您方便的话把关注的产品和材料发我，我按正式工艺资料核对后再回复您。"
    }, "核对无水压贴的正式工艺说明", "现有资料没有可直接引用的无水压贴工艺或定义说明，不能给出肯定解释。", "按正式工艺资料核对无水压贴的做法和适用产品后再回复");
  }
  // Retrieved moisture material without a usable limit is not cited and no value is stated.
  if (moistureQuestion && citations.some(item => /含水率/.test(citationText(item)))) {
    return withReplies([], {
      short: "含水率现有资料没有可以直接引用的统一限值，我先按具体产品和批次的正式记录核对后再回复您。",
      standard: "现有资料没有可以直接引用的统一含水率限值，不能把某次抽测结果或资料范围标签当成所有产品的标准。请告诉我您关注的产品或批次，我按正式含水率记录核对后准确回复。",
      detailed: "目前查到的资料没有写明可以直接引用的统一含水率限值或执行标准，不能把某个产品、批次或某次抽测的数据套用到全部产品。请告诉我您关注的木种、产品或批次，以及使用环境；我会按对应的正式含水率记录核对适用数值和条件，再给您准确回复。"
    }, "核对含水率的正式限值或执行标准", "现有资料没有写明所有产品统一适用的含水率限值或执行标准；范围标签和抽测结果不能当作标准引用。", "确认产品、批次和使用环境后，按正式含水率记录核对");
  }
  return unchanged;
}

function buildSalesReply(mode: ReplyMode, customer: Customer, communication: string, guidance: { realNeed: string; action: string }, signals: SalesSignals, intentCount = 0) {
  const recipient = salutationPrefix(customer);
  const requirementKind = highRequirementKind(communication);
  if (signals.urgencyIntent && !signals.deliveryIntent && signals.meaning?.understanding?.needDecision === "CLARIFY") {
    if (mode === "short") return `${recipient}收到，您这边比较急。想先确认哪件事、什么时候办好？`;
    if (mode === "standard") return `${recipient}收到，您这边比较急。想先确认哪件事、什么时候办好？我先问清楚，再核实能否安排。`;
    return `${recipient}收到，您这边比较急。您说的时间是希望见面沟通、看样，还是完成其他事情？先确认具体事项和时间要求，我再核实能否安排，不先替您定成交货期限。`;
  }
  if (signals.explicitPastColorIssue && signals.existingSupplier && signals.stabilityConcern) {
    if (mode === "short") return `${recipient}理解，之前的色差和交付问题让您担心稳定性。方便发一下涉及的材料和批次吗？我先核对，再和您确认处理建议。`;
    if (mode === "standard") return `${recipient}理解，之前其他供应商的色差和交付问题让您担心稳定性。方便提供涉及的材料、批次和现场照片吗？我先核对样板、使用条件和交付记录，再和您确认处理建议。`;
    return `${recipient}理解，之前其他供应商出现过色差和交付不稳定，您希望把后续风险看清楚。方便提供材料、批次、现场照片和当时的交付情况吗？我结合样板与使用条件逐项核对，再把可确认的处理建议发您讨论。`;
  }
  if (signals.confirmedCustomerFacts.length) {
    const facts = [
      signals.confirmedCustomerFacts.includes("COLOR_DIFFERENCE_OCCURRED") ? "色差" : "",
      signals.confirmedCustomerFacts.includes("CRACKING_OCCURRED") ? "轻微开裂" : ""
    ].filter(Boolean).join("和");
    if (mode === "short") return `${recipient}收到，已经出现${facts}。方便把批次和现场照片发我吗？我先核对，再和您确认处理建议。`;
    if (mode === "standard") return `${recipient}收到，已经出现${facts}，这个问题我来跟进。方便把涉及的产品、批次和现场照片发我吗？我结合对照样板和使用环境核对，再和您确认原因判断及处理建议。`;
    return `${recipient}收到，已经出现${facts}，理解您对后续稳定性的担心。方便提供产品、批次、发生范围和现场照片吗？我结合样板、使用环境和发现时间逐项核对，再把可确认的原因与处理建议发您讨论。`;
  }
  if (signals.customerCommitments.length) {
    const materials = signals.customerCommitments.map(item => item.replace(/^提供/, "")).join("和");
    if (mode === "short") return `${recipient}好的，等您发${materials}。资料收到后，我先核对涉及批次和问题表现，再回复排查节点。`;
    if (mode === "standard") return `${recipient}好的，等您发${materials}。资料收到后，我先核对涉及批次、问题表现和已有记录，再和您确认排查安排。`;
    return `${recipient}好的，等您发${materials}。资料收到后，我会核对涉及批次、照片中的表现和发生范围，再结合已有记录和您确认排查安排。`;
  }
  if (signals.commercialIntent) {
    const cooperation = signals.commercialIntent === "distribution_cooperation" ? "经销合作"
      : signals.commercialIntent === "strategic_cooperation" ? "战略合作" : "采购合作";
    if (signals.commercialIntent === "ordinary_inquiry") {
      if (mode === "short") return `${recipient}收到您的询价。具体要哪款产品、多少数量？我核对报价后回复您。`;
      if (mode === "standard") return `${recipient}收到，先帮您核对报价。您需要的产品规格、数量和期望时间是什么？我按这个范围核对，再把可选方案发您确认。`;
      return `${recipient}收到，先把这次询价的范围对齐。您需要哪款产品、什么规格、多少数量，期望何时使用？我按这些信息核对价格和交付条件，再发您确认。`;
    }
    if (mode === "short") return `${recipient}收到您的${cooperation}想法。您准备先从哪些产品和区域开始？我核对供货条件后和您约一次沟通。`;
    if (mode === "standard") return `${recipient}可以先把${cooperation}的安排聊清楚。您希望先覆盖哪些区域和门店、选择哪些产品，试销目标是多少？我核对供货能力与合作政策，再和您确认会议议题。`;
    return `${recipient}收到您的${cooperation}计划，我们先把首批安排对齐。您希望覆盖哪些区域和门店、选择哪些产品，预计销量与试销目标是多少？我会核对供货能力、合作政策和双方支持范围，整理后和您约时间逐项确认。`;
  }

  if (requirementKind) {
    const timing = signals.urgencyIntent || signals.deliveryIntent;
    const requirementQuestion = requirementKind === "具体要求" ? "客户具体有哪些要求" : `客户对${requirementKind}具体有什么要求`;
    const requirementCondition = requirementKind === "具体要求" ? "客户的具体要求" : `客户对${requirementKind}的具体要求`;
    if (mode === "short") return `${recipient}可以先帮您看看。${requirementQuestion}${timing ? "，最晚什么时候要" : ""}？`;
    if (mode === "standard") return `${recipient}可以先评估，能不能接要看${requirementCondition}${timing ? "和交付时间" : ""}。请把具体要求、产品或木种、规格、数量${timing ? "和最晚到货时间" : ""}发我，我跟生产确认。`;
    return `${recipient}可以先评估，但现在还不能直接承诺能接${timing ? "或按期交" : ""}。请把${requirementCondition}、验收方式、产品或木种、规格、数量${timing ? "、最晚到货时间和送货地点" : ""}发我${timing ? "；如果是补单，再带上原订单或批次" : ""}。我会核对对应的材料和生产条件${timing ? "、库存、工艺、排期和物流" : ""}，再回复哪些要求可以满足、哪些需要调整，并给出可执行的下一步。`;
  }
  if (signals.priceObjection) {
    if (mode === "short") return `${recipient}价格可以谈，但要先看看比较的是不是相同木种、规格和数量。把对方报价范围发我，我帮您看看差别在哪。`;
    if (mode === "standard") return `${recipient}价格可以一起看。先确认双方是不是同样的木种、规格、数量和加工要求，再比较单价、损耗、品质责任和交付条件，这样才知道差价在哪里。`;
    return `${recipient}价格是否合适，不能只看一个单价，还要看双方提供的是不是同样的材料、加工和交付范围。请把两边报价对应的木种、规格、等级、数量、加工要求和交付条件发我；我会把材料损耗、品质责任、返工风险、补单配合和交付条件放在一起比较，再说明差价来自哪里，方便您判断哪种方案的整单成本更合适。`;
  }
  if (signals.existingSupplier) {
    if (mode === "short") return `${recipient}现有供应商配合得好就继续合作，不用为了换而换。平时有没有补单、交期、品质或服务上不太方便的地方？`;
    if (mode === "standard") return `${recipient}现有供应商配合得好就继续合作，不用急着换。您可以看看平时有没有补单不方便、交期赶不上、品质不太稳定或服务响应慢的情况；有明确缺口时，我们再只针对那一项比较。`;
    return `${recipient}现有供应商如果在品质、交付、补单和服务上都稳定，就没有必要为了换而换。多一个供应选择的价值，主要是在急单、补单、特殊规格或某项品质要求出现缺口时，您还有可比较、可验证的备选。您告诉我目前最想改善的是哪一项，我只围绕这个实际问题准备样品或小批量方案；先验证结果，再由您判断是否值得增加一个选择。`;
  }
  if (signals.sampleRequest && /少量|小批量|试单/.test(communication)) {
    if (mode === "short") return `${recipient}可以先讨论样品或小批量试单。具体最低数量和条件需要按产品、规格与交期确认，您先告诉我想试哪款和大概数量。`;
    if (mode === "standard") return `${recipient}可以先用样品或小批量试单验证您最关心的品质和配合能力，但具体最低数量、价格和交期还要按产品条件确认。您把产品、规格、数量和验收重点发我，我先核对可执行的试单方案。`;
    return `${recipient}可以先从样品或小批量试单开始，用较小范围验证品质、交付和沟通配合，再决定是否继续合作。具体最低数量、价格和固定交期目前不能直接承诺，需要结合产品、规格、数量和验收标准核对。您把想试的产品、规格、大概数量和期望时间发我，我先整理一份可执行的试单方案供您确认。`;
  }
  if (signals.deliveryIntent && /三天|3天/.test(communication)) {
    if (mode === "short") return `${recipient}三天能不能交现在还不能直接承诺，但可以马上帮您确认。请把木种、规格、数量和送货地点发我。`;
    if (mode === "standard") return `${recipient}三天能不能交现在还不能直接承诺，但可以马上帮您确认。您把木种、规格、数量和送货地点发我，我会核对现有库存、生产排期和物流时间，再回复最早可确认的交付节点。`;
    return `${recipient}三天能不能交现在还不能直接承诺，但可以马上按订单条件核实。请把木种、规格、数量、品质要求和送货地点发我；我会分别核对现有库存、生产排期与物流时间，确认哪些条件可满足、哪些需要调整，再给您一个可执行的最早交付节点。`;
  }
  if (signals.deliveryIntent || signals.timelineQuestionType || signals.resolutionTimelineQuestion) {
    if (mode === "short") return `${recipient}理解，您需要安排好时间。具体是哪项产品或订单，期望什么时候完成？我核对当前节点后回复您可行的时间。`;
    if (mode === "standard") return `${recipient}理解，交付时间需要说清楚。您想确认哪项产品或订单，期望什么时间完成？我先核对当前进度和排期条件，再把可执行的时间安排发您确认。`;
    return `${recipient}理解，您需要明确的交付安排。方便确认涉及的产品或订单、数量和期望完成时间吗？我会核对当前进度、剩余环节和排期条件，把可执行的时间及需要双方配合的事项发您确认。`;
  }
  if ((signals.decisionPending || /合伙人.{0,8}(?:商量|确认|决定)|(?:商量|确认|决定).{0,8}合伙人/.test(communication)) && !signals.comparisonIntent) {
    if (mode === "short") return `${recipient}好的，您先商量。还有哪些问题需要一起确认？我把对应重点整理给您，方便讨论。`;
    if (mode === "standard") return `${recipient}理解，先和合伙人商量清楚。还有哪些重点问题需要一起确认？我把相关资料和待决定事项整理给您，方便讨论。`;
    return `${recipient}好的，您和合伙人先商量。还有哪些重点问题需要一起确认？我把相关资料和需要共同决定的事项整理成简短要点发您，你们讨论后我们再确认下一步安排。`;
  }
  const meaningGuidance = meaningDrivenGuidance(signals);
  const meaningReplyRequired = shouldUseMeaningFirst(signals, Boolean(meaningGuidance), intentCount);
  if (meaningReplyRequired && meaningGuidance) {
    const understanding = signals.meaning.understanding;
    const summary = understanding.explicitContentSummary || communication.slice(0, 260);
    if (understanding.speakerRole === "INTERNAL_COMPANY") {
      const uncertaintyText = understanding.missingInformation.length
        ? `未明确的${understanding.missingInformation.join("、")}继续保持未知。`
        : "未出现的新事实不会由上下文补齐。";
      const noAction = understanding.needDecision === "NONE" || understanding.recommendedBehavior === "NO_ACTION";
      if (mode === "short") return `已记录内部业务陈述：${summary}。该内容不等于客户提出诉求；${uncertaintyText}${noAction ? "当前不生成客户回复或资料推荐。" : "如需对外行动，先人工确认适用对象。"}`;
      if (mode === "standard") return `这段输入属于说话方的内部业务事实、实践、政策或判断：${summary}。它不能被改写成客户的价格、品质、交期或售后顾虑。${uncertaintyText}${noAction ? "当前 Need 决策为 NONE，不生成客户异议、客户事实或 Arsenal 推荐。" : `如需形成下一步，先${meaningGuidance.action}。`}`;
      return `证据记录：${summary}。说话人角色为内部公司，事件中的客户、供应商或第三方只是业务参与者，不自动成为本段话的说话人。${uncertaintyText}系统保留事实、实践、判断、条件和时间边界；Need=${understanding.needDecision}，不得将分析性推断表述成客户已明确表达的事实，也不会自动形成跟进、发送或资料推荐。`;
    }
    const isFutureRisk = signals.meaning.meaningUnits.some(unit => unit.type === "RISK_CONCERN" && ["EXPECTED_FUTURE", "HYPOTHETICAL", "CONDITIONAL", "POSSIBILITY"].includes(unit.modality));
    if (isFutureRisk) {
      if (mode === "short") return `${recipient}理解，您担心后续使用出问题。具体是什么产品、用在什么环境？我核对品质和售后资料后回复您。`;
      if (mode === "standard") return `${recipient}理解，您想提前确认后续使用风险。具体是哪款产品、用于什么环境，预计使用多久？我先核对品质和售后资料，再把适用条件与注意事项发您确认。`;
      return `${recipient}理解，您希望提前把使用风险弄清楚。方便确认产品、使用环境和预计年限吗？我会核对对应的品质要求与售后资料，把适用条件、注意事项和可核对的依据发您，再一起确认是否适合。`;
    }
    if (mode === "short") return `${recipient}收到，您说的情况我记下了。您最希望先确认哪一点？我核对相关资料后和您继续聊。`;
    if (mode === "standard") return `${recipient}收到，先把您最关心的事聊清楚。具体涉及哪些产品或环节，您最想先确认哪一点？我结合相关资料核对，再和您确认下一步安排。`;
    return `${recipient}收到，我们先看这次的具体问题。方便补充涉及的产品或环节，以及您最想先确认的问题吗？我按这个范围核对相关资料，把可确认的信息整理给您，再一起确定下一步安排。`;
  }
  if (signals.serviceComplaint) {
    if (mode === "short") return `${recipient}听到了，您对我们的办事表现很不满意。我先不跟您解释，麻烦您说说具体是哪件事没处理好，我先把情况了解清楚。`;
    if (mode === "standard") return `${recipient}您这样说，说明这次体验让您很不满意。我先不争辩，也不急着解释。麻烦您告诉我具体是哪件事、哪个环节让您不满意，我先把事实了解清楚，再确认怎么处理。`;
    return `${recipient}我明白您现在对我们的办事表现很不满意。仅凭这句话还不知道是哪位人员、哪件事或哪个环节，也不能先认定责任或承诺处理结果。您方便把具体经过和最不满意的点告诉我吗？我先把事实听清楚，再据此安排后续核实。`;
  }
  if (signals.negativeFeedback) {
    if (mode === "short") return `${recipient}听到了，您对这次体验很不满意。目前还不知道具体是哪一方面，麻烦您告诉我最让您不满意的事项，我先把事实了解清楚。`;
    if (mode === "standard") return `${recipient}听得出来这次体验让您很不满意。我先不争辩，也不把它猜成质量、服务、交期、价格或其他问题。麻烦您说说具体是哪件事、哪个环节最让您不满意，我先把情况听清楚，再确认下一步。`;
    return `${recipient}目前能确认的是，您对这次体验给出了明确的负面评价；但还不知道是在评价质量、服务、交期、价格、人员还是产品，也不能先认定原因、责任或处理结果。我先接住您的反馈，麻烦您说明具体事项和最不满意的点；事实确认后，再据此安排核实与处理。`;
  }
  if (signals.positiveFeedback) {
    if (mode === "short") return `${recipient}谢谢您的认可。方便说说这次具体哪一点做得好？我们会把您认可的部分继续保持。`;
    if (mode === "standard") return `${recipient}谢谢您的正面反馈，很高兴这次的表现得到了您的认可。方便告诉我您最认可的是哪个环节吗？我们会把做得好的部分记录下来并继续保持，不打扰您做额外决定。`;
    return `${recipient}感谢您明确的正面评价。目前还不知道您具体认可的是产品、沟通、服务、品质还是交付环节，因此我不会自行归因或借机强推下一步。如果方便，请告诉我这次最认可的具体点，我们会记录并保持；后续是否继续推进，仍按您的实际需要来。`;
  }
  if (signals.resolutionTimelineQuestion) {
    if (mode === "short") return `${recipient}您是在问这件事什么时候能完成或解决。请先确认具体指哪件事和当前节点；核清后我再回复可承诺的时间。`;
    if (mode === "standard") return `${recipient}您是在追问某件事什么时候能完成或解决，但目前还不知道指的是生产、交货、维修、返工、售后、设计还是其他事项。请先确认具体事项、当前实际节点和目标时间，我再人工核对可承诺的进度，不直接猜日期。`;
    return `${recipient}目前能确认的是，您在追问某项工作的完成或解决时间；具体事项、当前节点、原计划和可用排期依据都还不明确，因此不能直接给出日期。下一步先确认您指的是哪件事、当前实际状态和目标时间，再依据可核对记录回复可承诺进度。`;
  }
  if (signals.standardDeliveryCycleQuestion) {
    if (mode === "short") return `${recipient}您问的是我们通常的交货周期，不是某一订单的具体日期。需要按正式交付标准，并结合产品、规格、数量和订单条件核对；目前不能编造固定天数。`;
    if (mode === "standard") return `${recipient}您是在问企业通常的交货周期，这与某一订单“什么时候交”不同。目前没有可直接引用的统一周期，不能给出未经核实的固定天数。请先确认产品、规格、数量和订单条件，我再核对正式交付标准后准确回复。`;
    return `${recipient}目前能确认的是，您在询问企业通常适用的交货周期，而不是某个订单的当前交货日期。标准周期必须来自正式交付资料，并结合产品、规格、数量、备料、排产和订单条件判断；当前没有足够依据支持统一天数。为了避免把个别订单经验当成企业承诺，请先确认适用条件，再引用正式标准回复。`;
  }
  if (signals.ambiguousReferenceQuestion) {
    if (mode === "short") return `${recipient}您是在确认某个对象或情况，但当前指代还不清楚。请告诉我具体指哪个产品、材料、问题或事项，我再准确说明。`;
    if (mode === "standard") return `${recipient}您是在强烈确认某个对象或情况，但仅凭这句话还不能判断具体指产品、材料、价格、方案还是某个问题。我不会自行猜测；请结合上一轮对话确认具体指代，我再按已确认对象准确说明。`;
    return `${recipient}目前只能确认您正在追问某个对象、事实或情况，当前输入没有足够的指代信息。为了避免把它误解成材质、产品、价格、问题、工艺、品牌或方案，请确认上一轮谈到的具体对象，或直接说明您指的是哪个产品、材料、问题或事项；明确后我再给出对应解释。`;
  }
  if (signals.delayCauseQuestion) {
    if (mode === "short") return `${recipient}您是在追问为什么发生延误。目前还不能确认是哪个环节或谁的原因；请先确认具体事项、原计划和当前节点，我再依据记录核实。`;
    if (mode === "standard") return `${recipient}您认为当前存在延误并在追问原因。目前还不知道涉及生产、设计、确认、物流还是其他环节，也不能先归责。建议先确认具体事项、原计划、当前节点和已有记录，再说明能够核实的原因与下一步。`;
    return `${recipient}目前能确认的是，您认为某项工作发生了延误，并希望知道原因；但具体事项、原计划、当前节点、实际状态和责任边界都尚未核实。因此不能把原因直接归到生产、设计、物流、内部流程或客户一方。下一步先核对时间线与记录，再基于已确认事实说明原因和可执行动作。`;
  }
  if (signals.materialKnowledgeQuestion) {
    const comparesAshAndRedOak = /(?:白蜡木.*红橡|红橡.*白蜡木)/.test(communication);
    if (signals.materialQuestionType === "term_definition") {
      const term = communication.match(/精配料|配料|材种|木种/)?.[0] ?? "这个材料术语";
      if (mode === "short") return `${recipient}“${term}”的准确含义我需要向产品负责人核实，确认后再给您说明。`;
      if (mode === "standard") return `${recipient}“${term}”的准确含义我需要先向产品负责人核实，避免给您不准确的解释。我会核对它对应的产品和适用范围，再向您说明。`;
      return `${recipient}“${term}”的准确含义目前还需要向产品负责人核实，不能直接套用行业里的通用说法。我会核对正式定义、对应的产品和适用范围，确认后再向您解释清楚。您如果有看到这个说法的产品名称或使用场景，也可以告诉我，方便我核对。`;
    }
    if (signals.materialQuestionType === "comparison") {
      const comparison = comparesAshAndRedOak
        ? "一般材料认知下，白蜡木通常更强调直而清晰的纹理与韧性，红橡通常孔隙和山形纹理更明显、色调偏暖；实际表现仍受具体树种、等级、含水率和涂装影响。"
        : "材料比较应至少从纹理与色调、硬度与韧性、加工与涂装、稳定性以及使用场景几个维度核对。";
      if (mode === "short") return `${recipient}${comparison}这只是一般材料认知，不代表具体产品、库存、价格或订单结论。`;
      if (mode === "standard") return `${recipient}${comparison}建议再结合具体用途、等级、含水率、规格和涂装样板比较；这属于一般材料知识，不代表本公司具体产品、库存、价格或客户订单事实。`;
      return `${recipient}${comparison}如果用于实际选材，还需要把用途、等级、含水率、规格、表面处理和验收样板放在同一口径下比较。当前回答仅是一般材料知识，不能据此推断本公司正在销售的产品、现货、价格或您的订单情况；具体结论仍需核对正式产品资料。`;
    }
    if (mode === "short") return `${recipient}橡木是较宽泛的材料类别，一般会关注纹理表现、硬度耐用性和涂装效果；不同树种、等级和处理方式差异很大，需先确认具体材种与用途。`;
    if (mode === "standard") return `${recipient}“橡木”是较宽泛的材料称呼。一般材料认知会关注它的纹理表现、硬度与耐用性、加工和涂装效果，但不同树种、等级、含水率和处理方式差异很大。建议先确认具体材种与用途；这些是一般知识，不代表某个具体产品或订单事实。`;
    return `${recipient}从一般材料认知看，橡木常被关注的方向包括纹理表现、硬度与耐用性、加工和涂装适配；但“橡木”不是单一树种，不同树种、等级、产地、含水率和处理方式会明显影响实际表现。选材时应结合具体用途、规格和样板核对。以上不代表本公司某个具体产品、库存、价格或客户订单结论。`;
  }
  if (signals.enterpriseProfileQuestion) {
    if (mode === "short") return `${recipient}可以，我先核对产品资料。您主要关注哪类产品或用途？核对后发您对应介绍。`;
    if (mode === "standard") return `${recipient}可以，我帮您找对应的产品介绍。您主要用于什么项目，最关心哪项要求？我先核对产品和服务资料，再发您相关说明。`;
    return `${recipient}可以，先从您的使用场景看合适的产品。您准备做什么项目，对规格、使用效果或服务有哪些具体要求？我会按这些要求核对正式产品介绍和相关证明，再把适用范围发您确认。`;
  }

  if (signals.commitmentConcern) {
    if (mode === "short") return `${recipient}理解您在质疑之前说过的内容是否兑现。请告诉我具体是哪项承诺、来源和当前状态，我先核实，不先辩解或认定违约。`;
    if (mode === "standard") return `${recipient}理解您认为之前说过的内容没有兑现，这会直接影响信任。目前还不知道具体承诺、由谁在何时提出、适用条件和当前履行状态，我不会先辩解，也不能先承认违约。请确认您指的具体事项，我先按记录核实并说明下一步。`;
    return `${recipient}目前能确认的是，您对既有表达或承诺的兑现情况提出了质疑，并且存在明显的信任风险；但具体承诺内容、来源、承诺人、时间、适用条件和当前履行状态都尚未核实。因此不能说“我们之前确实承诺过”、不能先认定没有履行或已经违约，也不能虚构处理进度。下一步先核对您所指事项和内部记录，再基于事实说明状态与可执行动作。`;
  }
  if (signals.riskResponsibilityQuestion) {
    if (mode === "short") return `${recipient}您是在确认出了问题后的责任边界。需要先明确具体情形，并依据正式售后、质量政策或合同条款核对；目前不能直接承诺由谁全责或如何赔偿。`;
    if (mode === "standard") return `${recipient}理解您关心如果出了问题由谁负责。目前还不知道具体问题情形，责任归属和保障方式也需要以正式售后、质量政策或合同条款为依据。建议先确认您重点担心的风险，再核对适用条款后准确说明，不现场承诺全责、赔偿或更换。`;
    return `${recipient}您本轮是在确认发生问题后的责任与保障边界，这是成交或使用前需要核实的重要事项。但目前问题类型、发生条件、责任归属和适用政策都尚未明确，因此不能直接承诺公司全部负责、无条件赔偿、免费更换或具体保障年限。下一步先确认您关注的风险情形，再核对正式售后、质量政策或合同条款，依据批准内容说明责任和处理边界。`;
  }
  if (signals.warrantyCoverageQuestion) {
    if (mode === "short") return `${recipient}您是在确认开裂是否属于保障范围，并不代表已经发生开裂。需要先确认具体产品，并按正式质保、售后政策或合同条款核对；目前不能直接承诺覆盖、赔偿或更换。`;
    if (mode === "standard") return `${recipient}理解您想确认开裂是否有保障。目前只能确认这是保障范围的询问，不能据此认定已经发生开裂。具体是否覆盖，需要结合产品、适用条件和排除项，依据正式质保、售后政策或合同条款核对；核实前不能承诺赔偿、更换或保障期限。`;
    return `${recipient}您本轮询问的是开裂是否属于保障范围，并未表示已经发生开裂，因此现在不进入原因或责任判断。具体产品、使用条件、适用范围、排除项和正式政策都尚未明确，不能直接承诺质保覆盖、无条件赔偿、免费更换或具体期限。下一步先确认产品和所问情形，再按正式质保、售后政策或合同条款核对后准确说明。`;
  }
  if (signals.customerConfirmationPending) {
    if (mode === "short") return `${recipient}想跟您确认一下，之前的方案还有哪些地方需要补充？您方便时回我，我好继续安排。`;
    if (mode === "standard") return `${recipient}想跟您确认一下之前发的方案。您这边如果还在比较或需要和其他人商量都没问题；方便告诉我目前最需要补充的是价格、交付还是方案细节吗？我今天把对应信息整理好，明天下午前发给您。`;
    return `${recipient}想跟您确认一下之前发的方案，不着急催您做决定。您这边如果还在比较、需要和合伙人商量，或者有某个条件暂时没想清楚，都可以直接告诉我。为了不反复打扰，您只需要说一下目前最关心的是价格、交付、实施安排还是其他问题，我今天会把对应信息和可选方案整理清楚，明天下午前发给您。您方便时看一下，我们再按您的节奏确认是否继续推进以及下一次沟通时间。`;
  }
  if (signals.unresolvedPastIssue) {
    if (mode === "short") return `${recipient}明白，您认为上次的问题还没有解决。我先核对可用记录和当前状态；若记录不足，再只向您确认具体事项和仍待解决的部分。`;
    if (mode === "standard") return `${recipient}明白，您明确表示上次的问题目前仍未解决。我不会先说已经安排处理或正在跟进；先核对可用内部记录，确认具体事项、当前处理状态和仍待解决的部分，记录不足时再请您补充必要信息。`;
    return `${recipient}目前能确认的是，您认为上次的问题到现在仍未解决；但具体问题、发生时间、经手人员和内部实际处理状态都还不清楚。我不会把它擅自写成某类质量问题，也不会声称已经安排、正在跟进或已有负责人。下一步先查询可用内部记录，核对具体事项与当前状态；只有记录不足时，再请您补充最必要的信息，避免重复描述。`;
  }
  if (signals.historicalFactQuestion) {
    if (mode === "short") return `${recipient}这个情况过去是否有过同类记录，我需要先核实，不能现在替您下结论。确认后我再给您准确回复。`;
    if (mode === "standard") return `${recipient}您问的是我们过去是否发生过同类问题。目前还没有经过核实的企业历史记录支持肯定或否定结论，我先核对内部记录，确认后再准确回复您。`;
    return `${recipient}目前能确认的是，您在询问我们过去是否发生过同类问题；企业历史上实际发生过、没有发生过，还是出现频率如何，都还没有可靠记录支持结论。我不会把案例资料、测试数据或没有查到记录当成事实依据。下一步先核对经批准的内部记录，有可靠依据后再给您准确回复。`;
  }
  if (signals.colorAcceptanceConcern) {
    if (mode === "short") return `${recipient}目前能确认的是，您转述客户无法接受这个颜色，但还不能认定是色差或质量问题。请先确认是整体颜色选择、样板偏差、局部色差还是深浅问题。`;
    if (mode === "standard") return `${recipient}目前能确认的是，您转述客户无法接受当前颜色表现，但具体问题还不清楚，不能先认定是色差、发错颜色或质量事故。建议先确认是整体颜色选择、实物与样板偏差、局部色差、深浅还是其他视觉问题，再据此核对和处理。`;
    return `${recipient}您转述的是客户无法接受当前颜色表现；这与明确提出“色差太大”不是同一个事实。现在还不知道是整体颜色选择不合适、实物与样板有偏差、局部色差、颜色深浅，还是其他视觉问题，也不能先承诺返工或赔偿。建议先把具体表现、涉及范围和可对照样板确认清楚，再决定核对与处理方向。`;
  }
  if (signals.productMaterialQuestion) {
    if (/含水率/.test(communication)) {
      if (mode === "short") return `${recipient}不能把所有产品概括成同一个含水率数值，需要按具体产品和批次的正式记录核对。请告诉我您关注的产品或批次。`;
      if (mode === "standard") return `${recipient}不能直接把所有产品说成同一个含水率数值。不同木种、产品和批次的适用条件可能不同；请告诉我您关注的产品或批次，我按正式含水率记录核对后准确回复。`;
      return `${recipient}不能直接把所有产品概括成同一个含水率数值，也不能把某个产品或批次的数据套用到全部产品。请告诉我您关注的木种、产品或批次，以及使用环境；我会按对应的正式含水率记录核对适用数值和条件，再给您准确回复。`;
    }
    if (mode === "short") return `${recipient}需要先确认您指的是哪个具体产品或型号，再按批准的产品规格或材质说明核实；目前不能直接回答是不是原木。`;
    if (mode === "standard") return `${recipient}您是在确认这个产品是否为原木，但目前还不知道具体产品或型号，也没有对应的批准材质资料，不能直接回答“是”或“不是”。请先确认产品信息，我再依据正式规格、材质说明或可追溯资料准确回复。`;
    return `${recipient}目前能确认的是，您在询问某个产品是否为原木；具体产品、型号和对应资料都还未明确。原木、实木、实木复合等概念不能凭产品名称、营销话术或行业常识互相替代，因此现在不能猜测“是”或“不是”。建议先确认产品或型号，再核对批准的产品规格、材质说明或可追溯资料，依据明确记录回复。`;
  }
  if (signals.discountRequest) {
    if (mode === "short") return `${recipient}理解，您希望再优惠一些。能把本次报价范围和数量确认给我吗？我按正式政策核实，给您可执行的报价。`;
    if (mode === "standard") return `${recipient}理解，您希望价格再合适一点。能把本次报价范围、数量和付款条件确认给我吗？我按正式政策核实可申请空间，再给您可执行的报价。`;
    return `${recipient}收到，您希望通过优惠确定合作。能把本次报价范围、规格、数量和付款条件确认给我吗？我核对正式优惠政策与交付条件，确认可申请空间后再给您可执行的报价。`;
  }
  if (signals.decisionPending && signals.comparisonIntent && !signals.comparisonTargetKnown) {
    if (mode === "short") return `${recipient}明白，老板希望再比较一下。请确认这次要比较的对象和维度，以及还缺哪些信息；口径明确后我再准备对应内容。`;
    if (mode === "standard") return `${recipient}明白，目前能确认的是老板希望再比较一下，但还不知道是在比较价格、供应商、产品还是方案，也不能判断最终倾向。建议先确认比较对象、比较维度、还缺的信息和下一次确认节点，再按同一口径准备可核对内容。`;
    return `${recipient}目前明确的信息是，老板要求继续比较；这说明内部决策尚未完成，但不能据此认定重点一定是价格、供应商、产品或方案，也不能推断最终会选哪一方。建议先确认比较对象、比较维度、决策人还缺的信息和下一次确认节点，再围绕已确认口径准备对应依据，避免提前推送无关资料。`;
  }
  if (signals.deferralIntent) {
    const followUpWindow = statedFollowUpWindow(communication);
    if (mode === "short") return `${recipient}好的，您先考虑，我不催。您主要还在权衡价格、方案还是时间？我保留当前方案，${followUpWindow}再联系。`;
    if (mode === "standard") return `${recipient}理解，您先按自己的节奏考虑。您主要还在权衡价格、方案还是时间？我保留当前方案并准备对应信息，${followUpWindow}再联系时接着聊。`;
    return `${recipient}好的，您先忙，我这边不反复打扰。您主要还在权衡价格、方案还是时间？我保留当前方案和已确认条件，把对应信息准备好，${followUpWindow}再联系时直接接着聊。`;
  }
  if (signals.genericFallbackTriggered) {
    if (mode === "short") return `${recipient}我在。您这次最想解决什么问题？我帮您逐项核对。`;
    if (mode === "standard") return `${recipient}我在，先把这次的问题聊清楚。您具体想确认哪件事，期望什么时候处理？我按您补充的情况核对，再给您回复。`;
    return `${recipient}我在，我们先聚焦您这次最关心的事。涉及什么产品或项目，目前遇到了什么问题？您把具体情况和期望时间告诉我，我先核对相关资料，再和您确定下一步。`;
  }

  if (signals.crackingConcern) {
    if (mode === "short") return `${recipient}目前仅凭开裂现象还不能确认原因。请先提供开裂位置、发生时间和现场照片，我们再按相关条件逐项排查。`;
    if (mode === "standard") return `${recipient}目前只能确认出现了开裂现象，具体原因还不能直接下结论。建议先核对开裂位置、发生时间、产品结构和现场情况，再把材料、结构、环境或工艺作为可能方向逐项验证。`;
    return `${recipient}目前已知的是出现了开裂现象，但产品、部位、发生时间和现场条件都还未确认，因此不能认定是含水率、材料、安装或某个生产环节造成的。建议先收集开裂位置、时间、产品结构、现场环境和照片，再把材料、结构、环境与工艺作为可能方向逐项排查，确认后再给出结论。`;
  }
  if (signals.qualityConcern && !signals.colorConsistency && signals.orderContinuationConcern) {
    if (mode === "short") return `${recipient}理解您对质量的顾虑已经影响继续下单。请先确认具体质量表现、涉及订单或批次和验收依据；核清前我不会先认定问题类型或责任。`;
    if (mode === "standard") return `${recipient}理解您现在的质量顾虑已经影响继续下单的信心。目前还不知道具体是哪项质量表现、涉及哪个订单或批次，也不能先认定问题类型或责任。建议先把具体表现、验收依据和实际影响确认清楚，再核对相应记录和处理路径。`;
    return `${recipient}您本轮明确表示，质量顾虑已经影响是否继续下单；这一点需要正面回应。但目前具体质量表现、涉及订单或批次、验收依据和实际影响都还不清楚，不能先假定已经发生某类质量事故、认定责任或承诺赔偿。建议先逐项确认事实，再核对相应的检查记录、复核节点和可执行处理路径，用可验证结果判断后续合作。`;
  }
  if (signals.qualityConcern && !signals.colorConsistency) {
    if (mode === "short") return `${recipient}理解您对品质稳定性的担心。具体是哪些品质指标需要重点确认？确认后我再提供对应的控制标准和检查方式供您核对。`;
    if (mode === "standard") return `${recipient}理解您对品质稳定性的担心。目前具体指哪些品质指标还不明确，建议先把关注点和验收标准确认清楚，再针对确认项提供控制标准、检查方式和可核对记录，相关结论仍需人工核实后确认。`;
    return `${recipient}理解您本轮明确表达的是品质稳定性顾虑，但具体问题尚未确认。我先不把它自行具体化为某一类问题。建议先确认重点品质指标和验收标准，再逐项提供对应的控制方法、检查记录和人工复核节点，所有结论仍需人工核实后确认。`;
  }
  if (signals.colorConsistency) {
    const qualityFact = signals.qualityConcern ? "您本轮明确表达了品质稳定性顾虑，并" : "您本轮";
    const colorFact = signals.explicitPastColorIssue ? "提到此前批次存在颜色差异" : "提到对色差有顾虑";
    const deliveryFact = signals.deliveryIntent ? "，同时提到交付顾虑" : "";
    const fact = `${qualityFact}${colorFact}${deliveryFact}`;
    if (mode === "short") return `${recipient}${fact}。可以先确认颜色标准、涉及范围和复核方式，再提供对应控制说明供您核对。`;
    if (mode === "standard") return `${recipient}${fact}。建议先确认颜色标准、涉及范围和样板复核方式，再针对本轮明确的问题提供可核对的控制说明，相关结论仍需人工确认。`;
    return `${recipient}${fact}。下一步建议核对颜色标准、涉及范围、样板和复核节点，再整理对应控制方法和记录供人工确认。`;
  }
  const focus = guidance.realNeed;
  const clarifyingPoints = salesClarifyingPoints(signals);
  if (mode === "short") return `${recipient}收到，先看${focus}。${clarifyingPoints}方便确认一下吗？我核对后回复您。`;
  if (mode === "standard") return `${recipient}收到，先帮您核对${focus}。${clarifyingPoints}方便发我吗？我按这些条件核对，再和您确认可执行的方案。`;
  return `${recipient}收到，我们先把${focus}的条件对齐。${clarifyingPoints}具体是什么情况？您发我后，我会核对相关资料和适用条件，再把可执行的方案整理给您确认。`;

}

export function analyzeCommunication(customer: Customer, communication: string, arsenalIds: string[], phrases: ScopedReplyPhrase[] = [], providedSignalAnalysis?: SalesSignalAnalysis, domain: AdvisorDomain = "cnas"): AdvisorAnalysis {
  const signalAnalysis = providedSignalAnalysis ?? analyzeSalesSignals(communication);
  const semanticSignals = signalAnalysis.signals;
  const detectedIntents = signalAnalysis.intents;
  const { primaryIntent, secondaryIntents } = prioritizeIntents(detectedIntents);
  const scenario = identifySalesScenario(communication, detectedIntents);
  const baseGuidance = domain === "cnas"
    ? cnasGuidance(scenario, customer, phrases, detectedIntents, semanticSignals)
    : salesGuidance(customer, detectedIntents, semanticSignals, communication);
  const businessReasoning = buildBusinessReasoning(signalAnalysis.meaning);
  const guidance = domain === "cnas"
    ? baseGuidance
    : applyBusinessReasoningGuidance(baseGuidance, businessReasoning, signalAnalysis.meaning);
  const replies = {
    short: domain === "cnas" ? buildCnasReply("short", customer, communication, scenario, phrases, detectedIntents, semanticSignals) : buildSalesReply("short", customer, communication, guidance, semanticSignals, detectedIntents.length),
    standard: domain === "cnas" ? buildCnasReply("standard", customer, communication, scenario, phrases, detectedIntents, semanticSignals) : buildSalesReply("standard", customer, communication, guidance, semanticSignals, detectedIntents.length),
    detailed: domain === "cnas" ? buildCnasReply("detailed", customer, communication, scenario, phrases, detectedIntents, semanticSignals) : buildSalesReply("detailed", customer, communication, guidance, semanticSignals, detectedIntents.length)
  } satisfies Record<ReplyMode, string>;
  const stageDisplayName = customer.stageLabel || customerStageDisplayName(customer.stage);
  const customerState = customer.coreNeed
    ? `当前处于${stageDisplayName}阶段；已记录的核心需求：${customer.coreNeed}`
    : `当前处于${stageDisplayName}阶段；暂无已确认的历史核心需求。`;
  const relationshipRead = customer.stakeholderRead
    ? `已记录的关系判断：${customer.stakeholderRead}`
    : "暂无已确认的关系判断。";
  const recordedRisk = customer.risk
    ? `已记录的风险：${customer.risk}`
    : "暂无已确认的历史风险。";
  const analysis = {
    detectedIntents,
    primaryIntent,
    secondaryIntents,
    semanticSignals,
    semanticFrame: signalAnalysis.semantic,
    propositions: signalAnalysis.meaning.propositions,
    meaningUnits: signalAnalysis.meaning.meaningUnits,
    businessImplications: signalAnalysis.meaning.businessImplications,
    businessReasoning,
    understanding: signalAnalysis.meaning.understanding,
    knowledgeRoute: signalAnalysis.meaning.knowledgeRoute,
    missingSourceSubjects: signalAnalysis.meaning.missingSourceSubjects,
    customerSandboxSignals: {
      customerFacts: signalAnalysis.meaning.meaningUnits.filter(unit => ["BUSINESS_FACT", "STATUS", "CUSTOMER_EXPERIENCE"].includes(unit.type)
        && !["ESTIMATE", "OPINION", "POSSIBILITY", "CONDITIONAL", "HYPOTHETICAL"].includes(unit.modality)
        && unit.factStatus === "EXPLICIT_FACT"
        && unit.sourceType === "CUSTOMER_EXPLICIT"),
      customerPreferences: signalAnalysis.meaning.meaningUnits.filter(unit => unit.type === "PREFERENCE"),
      customerConstraints: signalAnalysis.meaning.meaningUnits.filter(unit => ["CONSTRAINT", "REQUIREMENT"].includes(unit.type)),
      customerConcerns: signalAnalysis.meaning.meaningUnits.filter(unit => ["OBJECTION", "RISK_CONCERN", "COMPLAINT"].includes(unit.type)),
      businessPractices: signalAnalysis.meaning.meaningUnits.filter(unit => unit.type === "BUSINESS_PRACTICE"),
      decisionSignals: signalAnalysis.meaning.meaningUnits.filter(unit => ["TRIAL_INTENT", "WILLINGNESS", "REJECTION"].includes(unit.type)),
      relationshipSignals: signalAnalysis.meaning.meaningUnits.filter(unit => ["PRAISE", "COMPLAINT", "FOLLOW_UP", "RELATIONSHIP_SIGNAL"].includes(unit.type)),
      confirmedFacts: semanticSignals.confirmedCustomerFacts.map(type => ({
        type,
        status: "CONFIRMED" as const,
        label: type === "COLOR_DIFFERENCE_OCCURRED" ? "客户明确描述色差已经发生" : "客户明确描述开裂已经发生"
      })),
      pendingItems: semanticSignals.pendingCustomerItems,
      customerCommitments: semanticSignals.customerCommitments,
      commercialIntent: semanticSignals.commercialIntent,
      analysisOnly: true,
      persistentWriteAuthorized: false
    },
    approvedSourceGap: signalAnalysis.semantic.approvedSourceGap,
    signalEvidence: signalAnalysis.evidence,
    signalConfidenceHint: signalAnalysis.confidenceHint,
    summary: communication,
    customerState,
    realNeed: guidance.realNeed,
    relationshipRead,
    cooperationStage: customer.stage,
    possibility: guidance.possibility,
    risks: domain === "cnas"
      ? [recordedRisk, "不要自动发送客户消息；不要承诺包过、固定费用或固定拿证时间。", "回复和资料必须由销售人工确认后再使用。"]
      : [recordedRisk, "不要自动发送客户消息；价格、品质和交期须经人工核实后再承诺。", "回复和资料必须由销售人工确认后再使用。"],
    strategy: guidance.strategy,
    recommendedReply: replies.standard,
    replies,
    recommendedAction: specificSalesAction(communication, semanticSignals, guidance.action),
    recommendedArsenalIds: arsenalIds
  } satisfies AdvisorAnalysis;
  const visibleSafeAnalysis = sanitizeAdvisorVisibleOutput(analysis);
  assertAdvisorCustomerFacingBoundary(visibleSafeAnalysis, { customerId: customer.id });
  return visibleSafeAnalysis;
}

type RankableArsenal = Pick<ArsenalItem, "id" | "title" | "category" | "description" | "script" | "audience" | "useScenario">;

type RankedArsenal = { id: string; score: number; reasons: string[]; index: number };

const SALES_ASSET_MINIMUM_RELEVANCE = 10;

export function combineSalesSignalsForRetrieval(current: SalesSignals, history?: SalesSignals) {
  if (!history || !current.customerCommitments.length) return current;
  return {
    ...current,
    confirmedCustomerFacts: Array.from(new Set([...current.confirmedCustomerFacts, ...history.confirmedCustomerFacts])),
    pendingCustomerItems: Array.from(new Set([...current.pendingCustomerItems, ...history.pendingCustomerItems])),
    qualityConcern: current.qualityConcern || history.qualityConcern,
    crackingConcern: current.crackingConcern || history.crackingConcern,
    colorConsistency: current.colorConsistency || history.colorConsistency,
    stabilityConcern: current.stabilityConcern || history.stabilityConcern,
    explicitPastIssue: current.explicitPastIssue || history.explicitPastIssue,
    explicitPastColorIssue: current.explicitPastColorIssue || history.explicitPastColorIssue
  };
}

function rankSalesArsenal(arsenal: RankableArsenal[], signals: SalesSignals): RankedArsenal[] {
  const semantic = signals.semantic;
  const lowMeaningConfidence = signals.meaning.propositions.some(item => item.confidence === "LOW")
    && !signals.meaning.propositions.some(item => item.confidence === "HIGH");
  const meaningNegatesAction = signals.meaning.meaningUnits.some(unit => {
    const assertionText = unit.textSpan.replace(/是不是|能不能|会不会|有没有|可不可以/g, "");
    return /不是|不用|无需|从未|不在|不再/.test(assertionText);
  });
  const hasArsenalDriver = signals.discountRequest || signals.priceObjection || signals.standardDeliveryCycleQuestion || signals.deliveryIntent
    || signals.productMaterialQuestion || signals.materialKnowledgeQuestion || signals.enterpriseProfileQuestion || signals.warrantyCoverageQuestion
    || signals.riskResponsibilityQuestion || signals.colorConsistency || signals.qualityConcern || signals.crackingConcern
    || signals.selfSupplyComparison || signals.caseRequest || signals.sampleRequest || signals.materialRequest;
  const understanding = signals.meaning.understanding;
  const normalValidatedRetrievalNeed = understanding.retrievalAuthorized
    && understanding.needDecision === "ACTIONABLE"
    && understanding.actionableNeedConfidence !== "LOW"
    && understanding.speakerRole !== "INTERNAL_COMPANY"
    && semantic.targetSpecificity !== "UNKNOWN_TARGET"
    && Boolean(understanding.explicitNeed);
  const groundedQualityRetrieval = (signals.confirmedCustomerFacts.length > 0
    || (signals.customerCommitments.length > 0 && (signals.qualityConcern || signals.colorConsistency || signals.crackingConcern)))
    && (signals.qualityConcern || signals.colorConsistency || signals.crackingConcern)
    && semantic.targetSpecificity !== "UNKNOWN_TARGET";
  const validatedRetrievalNeed = normalValidatedRetrievalNeed || groundedQualityRetrieval;
  const noRecommendation = !validatedRetrievalNeed
    || (signals.genericFallbackTriggered && !groundedQualityRetrieval)
    || (semantic.confidence === "LOW" && !groundedQualityRetrieval)
    || (lowMeaningConfidence && !groundedQualityRetrieval)
    || (semantic.targetSpecificity === "UNKNOWN_TARGET" && !groundedQualityRetrieval)
    || signals.negativeFeedback
    || signals.positiveFeedback
    || signals.serviceComplaint
    || (signals.resolutionTimelineQuestion && !groundedQualityRetrieval)
    || signals.ambiguousReferenceQuestion
    || signals.delayCauseQuestion
    || signals.commitmentConcern
    || signals.unresolvedPastIssue
    || signals.customerConfirmationPending
    || signals.deferralIntent
    || (signals.urgencyIntent && !signals.urgencyTargetKnown)
    || (signals.decisionPending && signals.comparisonIntent && !signals.comparisonTargetKnown)
    || (signals.meaning.hasActionableMeaning && !hasArsenalDriver)
    || (meaningNegatesAction && !groundedQualityRetrieval)
    || (signals.crackingConcern && signals.warrantyCoverageQuestion);
  if (noRecommendation) return [];

  return arsenal.map((item, index) => {
    const source = `${item.title} ${item.category} ${item.description} ${item.script} ${item.audience || ""} ${item.useScenario || ""}`.toLowerCase();
    const identity = `${item.title} ${item.category}`.toLowerCase();
    let score = 0;
    const reasons: string[] = [];
    const add = (enabled: boolean, weight: number, reason: string) => {
      if (!enabled) return;
      score += weight;
      reasons.push(reason);
    };

    add(signals.discountRequest && /优惠|折扣|让价|价格审批|报价政策/.test(source), 14, "discount subject + approved policy metadata");
    add(signals.priceObjection && !signals.discountRequest && /价格|报价|成本|费用/.test(source) && !/优惠|折扣|审批政策/.test(source), 12, "price objection + pricing metadata");
    add(signals.standardDeliveryCycleQuestion && !signals.discountRequest && /标准交期|交货周期|交付周期|交期政策|交付标准|稳定交付保障/.test(source), 14, "general lead time + approved delivery metadata");
    add(signals.deliveryIntent && !signals.standardDeliveryCycleQuestion && /交期|交付|交货|排产|发货|到货|急单/.test(source) && !/标准交期|交期政策|交付标准/.test(source), 12, "current delivery + operational delivery metadata");
    add(signals.productMaterialQuestion && !signals.deliveryIntent && /产品规格|材质说明|材料构成|产品参数|成分|材质/.test(identity) && !/通用|知识|材料对比/.test(identity), 14, "specific product material + approved specification metadata");
    add(signals.materialKnowledgeQuestion && /材料知识|木材知识|材种|材料对比|材质对比|木材|精配料|产品定义/.test(source) && !/产品规格|材料构成|可追溯/.test(source), 12, "general material knowledge + domain reference metadata");
    add(signals.enterpriseProfileQuestion && /企业介绍|公司介绍|产品目录|产品手册|服务能力|能力说明|企业优势|产品范围|企业产品|企业.*能力/.test(identity), 14, "enterprise question + approved enterprise metadata");
    add(signals.warrantyCoverageQuestion && /质保|保修|售后政策|保障范围|保障政策|合同条款/.test(source), 14, "warranty question + approved policy metadata");
    add(signals.riskResponsibilityQuestion && /责任|售后|质量政策|保修|质保|合同条款/.test(identity), 14, "responsibility question + approved policy metadata");
    add(signals.colorConsistency && /色差|颜色|样板|批次一致|颜色确认/.test(source), 12, "客户明确提到色差或批次一致性问题，可用于核对颜色标准与复核方式。");
    add(signals.qualityConcern && signals.semantic.groundingRequirement !== "GENERAL_KNOWLEDGE_ALLOWED" && /品质|质量|品控|验收|复核/.test(identity), 12, "客户明确提到品质问题，可用于核对品质标准与检查方式。");
    add(signals.crackingConcern && /开裂|裂纹|裂缝/.test(source), 12, "客户明确提到开裂问题，可用于支持问题信息收集和逐项排查。");
    add((signals.confirmedCustomerFacts.length > 0 || signals.customerCommitments.length > 0) && /样品|首批|复核表|问题批次|批次.{0,6}复核/.test(source), 12, "客户已描述批次问题或承诺提供资料，可用于收到资料后的样品或问题批次复核。");
    add(signals.selfSupplyComparison && /自备料|供料|整单成本|材料责任/.test(source), 12, "supply comparison + comparison metadata");
    add(signals.caseRequest && /案例|客户实例|成功经验/.test(source), 12, "case request + case metadata");
    add(signals.sampleRequest && /样品|打样|样板|试样/.test(source), 12, "sample request + sample metadata");
    add(signals.materialRequest && !signals.productMaterialQuestion && /资料|目录|说明|方案/.test(source), 10, "material request + requested document metadata");
    return { id: item.id, index, score, reasons };
  }).filter(item => item.score >= SALES_ASSET_MINIMUM_RELEVANCE)
    .sort((left, right) => right.score - left.score || left.index - right.index);
}

export function rankArsenalForSignals(arsenal: RankableArsenal[], signals: SalesSignals, scenario: SalesScenario = "general", domain: AdvisorDomain = "sales") {
  if (domain !== "cnas") return rankSalesArsenal(arsenal, signals).map(item => item.id);
  if (signals.colorAcceptanceConcern) return [];
  if (signals.unresolvedPastIssue) return [];
  if (signals.warrantyCoverageQuestion) {
    return arsenal.filter(item => /质保政策|保修政策|售后政策|保障范围|保障政策|合同条款|质保条款|保修条款/.test(`${item.title} ${item.category} ${item.description} ${item.script}`)).map(item => item.id);
  }
  if (signals.customerConfirmationPending) return [];
  if (signals.deferralIntent) return [];
  if (signals.discountRequest) {
    return arsenal.filter(item => /优惠政策|折扣政策|报价政策|价格审批|折扣审批|优惠审批|授权折扣/.test(`${item.title} ${item.category} ${item.description} ${item.script}`)).map(item => item.id);
  }
  if (signals.riskResponsibilityQuestion) {
    return arsenal.filter(item => /售后|保障政策|质量政策|保修|质保|责任条款|合同条款/.test(`${item.title} ${item.category} ${item.description} ${item.script}`)).map(item => item.id);
  }
  if (signals.urgencyIntent && !signals.urgencyTargetKnown && !signals.deliveryIntent) return [];
  if (signals.decisionPending && signals.comparisonIntent && !signals.comparisonTargetKnown) return [];
  if (signals.productMaterialQuestion) {
    return arsenal.filter(item => /材质|材料构成|产品规格|产品参数|成分|原木|实木/.test(`${item.title} ${item.category} ${item.description} ${item.script}`)).map(item => item.id);
  }
  const qualityFocused = signals.qualityConcern
    && !signals.priceObjection
    && !signals.selfSupplyComparison
    && !signals.deliveryIntent
    && !signals.urgencyIntent;
  const scenarioTerms = SCENARIO_ASSET_TERMS[scenario];
  return arsenal.map((item, index) => {
    const source = `${item.title} ${item.category} ${item.description} ${item.script}`.toLowerCase();
    if (qualityFocused && (/价格解释|成本对比/.test(source) || !/品质|质量|品控|验收|样品|复核|批次/.test(source))) {
      return { id: item.id, index, score: 0 };
    }
    let score = 0;
    for (const rule of SIGNAL_ASSET_RELEVANCE) {
      if (!rule.enabled(signals)) continue;
      score += rule.terms.reduce((total, term) => total + (source.includes(term.toLowerCase()) ? rule.weight : 0), 0);
    }
    if (signals.genericFallbackTriggered) score += scenarioTerms.reduce((total, term) => total + (source.includes(term) ? 1 : 0), 0);
    return { id: item.id, index, score };
  }).filter(item => item.score > 0).sort((left, right) => right.score - left.score || left.index - right.index).map(item => item.id);
}

export function buildGroundedArsenalReasons(arsenal: RankableArsenal[], signals: SalesSignals, domain: AdvisorDomain = "sales") {
  if (domain !== "cnas") {
    const ranked = new Set(rankSalesArsenal(arsenal, signals).map(item => item.id));
    const reason = signals.priceObjection || signals.selfSupplyComparison
      ? "用于按同一口径比较单价、损耗、品质责任和交付影响，帮助客户理解整单价值。"
      : signals.discountRequest
        ? "用于核对经批准的报价与优惠边界，避免口头承诺无法执行。"
        : signals.qualityConcern || signals.colorConsistency || signals.crackingConcern
          ? "用于核对客户已提出的品质问题、复核条件和处理步骤。"
          : signals.deliveryIntent || signals.urgencyIntent
            ? "用于核对排期、交付条件和可确认的时间节点。"
            : signals.materialRequest || signals.sampleRequest
              ? "用于回应客户本轮明确提出的资料需求。"
              : "这份资料与本轮问题相关，发送前仍需确认客户的具体条件。";
    return Object.fromEntries(arsenal.map(item => [item.id, ranked.has(item.id) ? reason : "当前问题与这份资料的匹配度不足，本轮不建议发送。"]));
  }
  const reason = signals.explicitPastColorIssue
    ? "客户在本轮明确提到此前批次存在颜色差异；这份资料可用于说明相关控制与人工复核方式。"
    : signals.colorConsistency
      ? "客户本轮明确表达了色差顾虑；这份资料可用于说明相关控制与人工复核方式。"
      : signals.qualityConcern
        ? "客户本轮明确表达了品质稳定性顾虑；这份资料可用于说明一般品质控制与人工复核方式，具体指标仍需确认。"
        : signals.stabilityConcern
          ? "客户本轮表达了稳定性顾虑；这份资料可作为说明一般控制与复核方式的参考，具体范围仍需确认。"
          : signals.deliveryIntent || (signals.urgencyIntent && signals.urgencyTargetKnown)
            ? "客户本轮关注交付安排；这份资料可作为核对相关条件的参考，实际结论仍需人工确认。"
            : signals.materialKnowledgeQuestion
              ? "客户本轮询问材料知识或术语；这份资料仅在属于经批准的正式材料说明时使用。"
              : signals.enterpriseProfileQuestion
                ? "客户本轮询问企业产品、能力或价值；这份资料可作为经批准的企业事实依据。"
            : signals.genericFallbackTriggered
              ? "当前信息不足；这份资料仅作为可选参考，使用前需先确认客户本轮诉求。"
              : "这份资料与本轮已识别的关注方向相关；使用前仍需核对客户的具体条件。";
  return Object.fromEntries(arsenal.map(item => [item.id, reason]));
}

function unauthorizedDomainTerms(analysis: AdvisorAnalysis, communication: string, domain: AdvisorDomain) {
  if (domain === "cnas") return [];
  const rendered = JSON.stringify(analysis);
  return CNAS_DOMAIN_TERMS.filter(term => rendered.includes(term) && !communication.includes(term));
}

export async function analyzeCustomer(input: { enterpriseId: string; customerId: string | null; communication: string; businessPackId?: string; confirmedHistory?: string; onKnowledgeUnavailable?: () => void; providerMode?: "normal" | "rules_only" }) {
  const businessPackId = input.customerId === null
    ? (await prisma.businessPack.findFirst({ where: { enterpriseId: input.enterpriseId, enabled: true }, orderBy: { id: "asc" }, select: { id: true } }))?.id
    : await resolveBusinessPackId(input.enterpriseId, input.businessPackId);
  if (!businessPackId) throw new BusinessPackUnavailableError();
  const packDomain = advisorDomainForBusinessPack(businessPackId);
  const [row, stages] = await Promise.all([
    input.customerId === null ? null : prisma.customer.findFirst({
      where: { id: input.customerId, enterpriseId: input.enterpriseId, businessPackId },
      include: { currentStage: { select: customerStageSelect } }
    }),
    prisma.stageOption.findMany({ where: { enterpriseId: input.enterpriseId }, orderBy: customerStageOrder, select: customerStageSelect })
  ]);
  if (input.customerId !== null && !row) throw new Error("客户不存在或不属于当前 BusinessPack");
  // Unassigned replies have no persisted customer and never inherit history.
  const customer: Customer = row ? toCustomer(row, stages) : {
    id: "", businessPackId, name: "", contact: "", enterprise: "", stage: "new",
    coreNeed: "", obstacle: "", stakeholderRead: "", lastCommunication: "", risk: "", opportunity: "", nextAction: "",
    nextFollowUpAt: "", lastFollowUpAt: "", currentStageId: "", stageLabel: "身份待确认", tags: []
  };
  if (row) customer.lastCommunication = input.confirmedHistory ?? await readConfirmedFollowupFacts(prisma, input.enterpriseId, row.id);
  const signalAnalysis = analyzeSalesSignals(input.communication);
  const semanticSignals = signalAnalysis.signals;
  const domain = currentTurnAdvisorDomain(packDomain, input.communication, semanticSignals);
  const historySignals = customer.lastCommunication ? analyzeSalesSignals(customer.lastCommunication).signals : undefined;
  const retrievalSignals = combineSalesSignalsForRetrieval(semanticSignals, historySignals);
  const detectedIntents = signalAnalysis.intents;
  const scenario = identifySalesScenario(input.communication, detectedIntents);
  const [arsenal, phrases, knowledgeCitations] = await Promise.all([
    prisma.arsenalItem.findMany({ where: { enterpriseId: input.enterpriseId, businessPackId, ...availableArsenalWhere() } }),
    prisma.replyPhrase.findMany({ where: { enterpriseId: input.enterpriseId, businessPackId, enabled: true }, select: { id: true, title: true, content: true } }),
    retrieveKnowledgeSources(prisma as unknown as KnowledgeStore, input.enterpriseId, input.communication).catch(error => {
      if (!input.onKnowledgeUnavailable) throw error;
      input.onKnowledgeUnavailable();
      return [];
    })
  ]);
  const currentTurnArsenal = arsenal.filter(item => materialMatchesCurrentTurnDomain(item, packDomain, domain))
    .map(item => ({ ...item, ...parseArsenalSolutionContent(item.contentJson) }));
  markAiUsageKnowledge(knowledgeCitations.length);
  const recommendedArsenalIds = rankArsenalForSignals(currentTurnArsenal, retrievalSignals, scenario, domain);
  const phrasePriority = domain === "cnas"
    ? SCENARIO_REPLY_PRIORITY[scenario]
    : semanticSignals.qualityConcern || semanticSignals.colorConsistency || semanticSignals.stabilityConcern || semanticSignals.trustConcern
      ? ["sales-reply-quality", "sales-reply-delivery", "sales-reply-general"]
      : SALES_REPLY_PRIORITY[scenario];
  const scopedPhrases = phrasePriority.map(id => phrases.find(item => item.id === id)).filter((item): item is ScopedReplyPhrase => Boolean(item));
  let localAnalysis = analyzeCommunication(customer, input.communication, recommendedArsenalIds, scopedPhrases, signalAnalysis, domain);
  const yuanpeiReplies = applyYuanpeiKnowledgeReplies(localAnalysis, input.communication, knowledgeCitations, businessPackId);
  const knowledgeReplies = yuanpeiReplies.handled || domain === "cnas"
    ? yuanpeiReplies
    : applyCausalKnowledgeReply(localAnalysis, input.communication, knowledgeCitations);
  localAnalysis = knowledgeReplies.analysis;
  localAnalysis.recommendedArsenalReasons = buildGroundedArsenalReasons(currentTurnArsenal.filter(item => recommendedArsenalIds.includes(item.id)), retrievalSignals, domain);
  localAnalysis.grounding = {
    enterpriseId: input.enterpriseId,
    businessPackId,
    customerId: customer.id,
    domain,
    customerSource: row ? "database" : "unassigned",
    template: domain === "cnas" ? "cnas-advisor-v1" : domain === "sales" ? "sales-advisor-v1" : "generic-sales-v1",
    fallback: domain === "cnas" ? "same-domain-generic-cnas" : "same-domain-generic-sales",
    replyPhraseIds: scopedPhrases.map(item => item.id),
    arsenalIds: arsenal.map(item => item.id)
  };
  const localLeakage = unauthorizedDomainTerms(localAnalysis, input.communication, domain);
  if (localLeakage.length) throw new Error(`BusinessPack grounding violation: ${localLeakage.join(", ")}`);
  if (input.providerMode === "rules_only") {
    // Same sources as V2 for a handled topic (an evidence gap cites nothing); gap notes never become citations.
    const ruleCitations = knowledgeReplies.handled
      ? knowledgeReplies.templateCitations
      : selectRuleCitations(knowledgeCitations.filter(item => !statesKnowledgeGap(item.excerpt)), input.communication, localAnalysis);
    const groundedAnalysis = groundAnalysisWithKnowledge(sanitizeAdvisorVisibleOutput(localAnalysis), ruleCitations);
    assertAdvisorCustomerFacingBoundary(groundedAnalysis, { businessPackId, customerId: customer.id });
    return groundedAnalysis;
  }
  const architectureMode = reasoningArchitectureMode();
  const candidateValidated = process.env.MARKETCLAW_V3_CANDIDATE_VALIDATED === "true";
  const useFastSales = architectureMode === "v3"
    && candidateValidated
    && domain !== "cnas"
    && fastSalesResponseMode() === "fast";
  if (useFastSales) {
    const selectedArsenal = arsenal.filter(item => recommendedArsenalIds.includes(item.id));
    // A complete retrieved FAQ supersedes generic rule drafts (e.g. "definition missing").
    // Seed drafts with the unmodified answer; these are evidence, not generated reply levels.
    const hasFaqAnswer = /^第\d+题（第\d+段）(?:；第\d+题（第\d+段）)*$/.test(knowledgeCitations[0]?.location ?? "");
    const faqAnswer = hasFaqAnswer ? knowledgeCitations[0].excerpt.split("\n").slice(1).join("\n") : "";
    const prepared = prepareFastSalesContract({
      facts: signalAnalysis.meaning.understanding.evidenceSpans.map(item => item.textSpan),
      communication: input.communication,
      intent: semanticSignals.commercialIntent ?? localAnalysis.primaryIntent ?? "general",
      customerHistory: customer.lastCommunication,
      unconfirmedDelivery: semanticSignals.urgencyIntent && !semanticSignals.deliveryIntent && signalAnalysis.meaning.understanding.needDecision === "CLARIFY",
      nextAction: hasFaqAnswer ? "依据已确认问答回答当前问题；涉及具体订单时再核对产品、规格和适用条件。" : localAnalysis.recommendedAction,
      replies: hasFaqAnswer ? { short: faqAnswer, standard: faqAnswer, detailed: faqAnswer } : localAnalysis.replies,
      judgment: localAnalysis.realNeed,
      possibility: hasFaqAnswer ? "已有相关企业问答，按原文说明事实和适用条件。" : localAnalysis.possibility,
      risk: localAnalysis.risks[0] ?? "",
      approvedFacts: knowledgeCitations.map(item => ({ sourceId: item.sourceId, excerpt: item.excerpt })),
      materials: selectedArsenal.map(item => ({ title: item.title, reason: localAnalysis.recommendedArsenalReasons?.[item.id] ?? "" })),
      stageContext: {
        current: stages.find(stage => stage.id === customer.currentStageId)?.value ?? null,
        stages: stages.filter(stage => stage.enabled).map(({ value, label }) => ({ code: value, name: label }))
      }
    });
    const fast = await runFastSalesRuntime({ prepared, businessPackId, customerId: customer.id });
    if (fast.status !== "success" || !fast.reply || !fast.customerReply || !fast.guardPassed || !fast.formatterPassed) {
      throw new Error(V3_SAFE_UNAVAILABLE_MESSAGE, { cause: fast.safeErrorCode ?? "FAST_RESPONSE_UNAVAILABLE" });
    }
    const selectedAnalysis = sanitizeAdvisorVisibleOutput({
      ...localAnalysis,
      recommendedReply: fast.customerReply.standard,
      replies: fast.customerReply,
      recommendedAction: fast.nextAction
    });
    const usedCitationIds = new Set(fast.citations);
    const groundedAnalysis = groundAnalysisWithKnowledge(selectedAnalysis, knowledgeCitations.filter(item => usedCitationIds.has(item.sourceId)));
    assertAdvisorCustomerFacingBoundary(groundedAnalysis, { businessPackId, customerId: customer.id });
    return groundedAnalysis;
  }
  const v3Shadow = architectureMode === "v2" ? null : await runAdvisorV3Shadow({
    communication: input.communication,
    customer,
    businessPackId,
    allowedMaterialIds: arsenal.map(item => item.id)
  });
  const v2SelectedAnalysis = sanitizeAdvisorVisibleOutput(localAnalysis);
  const selectedAnalysis = selectVisibleAdvisorAnalysis({
    v2: v2SelectedAnalysis,
    shadow: v3Shadow,
    mode: architectureMode,
    candidateValidated
  });
  // A different set of reply drafts must not inherit the fixed template's citations.
  const visibleCitations = selectedAnalysis.replies === v2SelectedAnalysis.replies ? knowledgeReplies.templateCitations : [];
  const groundedAnalysis = groundAnalysisWithKnowledge(sanitizeAdvisorVisibleOutput(selectedAnalysis), visibleCitations);
  assertAdvisorCustomerFacingBoundary(groundedAnalysis, { businessPackId, customerId: customer.id });
  return groundedAnalysis;
}

export async function saveBattleRecord(input: {
  enterpriseId: string;
  businessPackId?: string;
  customerId: string;
  operator: string;
  operatorUserId?: string;
  originalCommunication: string;
  finalReply: string;
  arsenalIds: string[];
  actionTaken: string;
  nextAction: string;
  followUpAt: string;
  analysis?: AdvisorAnalysis;
  analysisSessionId?: string;
}) {
  const businessPackId = await resolveBusinessPackId(input.enterpriseId, input.businessPackId);
  const finalReply = formatHumanSendDraft(input.finalReply, input.nextAction, input.originalCommunication);
  const sessionId = String(input.analysisSessionId || "").trim();
  if (sessionId && !/^[a-zA-Z0-9-]{8,80}$/.test(sessionId)) throw new Error("分析会话标识无效");
  const sessionMarker = sessionId ? `|analysis-session:${sessionId}` : "";
  const actionTaken = sessionId ? `已生成建议${sessionMarker}` : sanitizeVisibleSalesOutput(input.actionTaken);
  const nextAction = formatSalesNextAction(input.nextAction);
  assertCustomerFacingContent(finalReply, { businessPackId, customerId: input.customerId }, "Action Log final reply");
  assertCustomerFacingContent(actionTaken, { businessPackId, customerId: input.customerId }, "Action Log customer-facing action copy");
  assertCustomerFacingContent(nextAction, { businessPackId, customerId: input.customerId }, "Action Log next action copy");
  await rejectSuppliedSendRecord(prisma, input.enterpriseId, businessPackId, input.arsenalIds);
  const analysis = input.analysis
    ? sanitizeAdvisorVisibleOutput(input.analysis)
    : await analyzeCustomer({ enterpriseId: input.enterpriseId, customerId: input.customerId, communication: input.originalCommunication, businessPackId });
  assertAdvisorCustomerFacingBoundary(analysis, { businessPackId, customerId: input.customerId });
  const followUpAt = input.followUpAt ? new Date(input.followUpAt) : null;
  return prisma.$transaction(async tx => {
    const customer = await tx.customer.findFirstOrThrow({ where: { id: input.customerId, enterpriseId: input.enterpriseId, businessPackId } });
    const allowedArsenal = await tx.arsenalItem.findMany({ where: { id: { in: input.arsenalIds }, enterpriseId: input.enterpriseId, businessPackId, ...availableArsenalWhere() }, select: { id: true, sourceAssetId: true } });
    if (allowedArsenal.some(item => item.sourceAssetId)) throw new Error("来源资产只能通过显式人工复制操作记录使用，不能推断已发送");
    const data = {
      customerId: customer.id,
      businessPackId,
      operator: input.operator,
      operatorUserId: input.operatorUserId,
      originalCommunication: input.originalCommunication,
      analysisJson: JSON.stringify(analysis),
      finalReply,
      arsenalIdsJson: JSON.stringify(allowedArsenal.map(item => item.id)),
      actionTaken,
      nextAction,
      followUpAt
    };
    const existing = sessionMarker
      ? await tx.battleRecord.findFirst({ where: { customerId: customer.id, businessPackId, actionTaken: { contains: sessionMarker } }, select: { id: true } })
      : null;
    const record = existing
      ? await tx.battleRecord.update({ where: { id: existing.id }, data })
      : await tx.battleRecord.create({ data });
    if (!sessionMarker) await tx.customer.update({ where: { id: customer.id }, data: {
      lastCommunication: input.originalCommunication,
      lastFollowUpAt: record.createdAt,
      nextAction,
      nextFollowUpAt: followUpAt
    } });
    return { ...record, analysis, arsenalIds: allowedArsenal.map(item => item.id), followUpAt: record.followUpAt?.toISOString() ?? "", createdAt: record.createdAt.toISOString() };
  });
}

export async function updateBattleRecord(input: {
  enterpriseId: string;
  businessPackId?: string;
  customerId: string;
  recordId: string;
  finalReply: string;
  status: "已生成建议" | "已复制回复" | "已复制资料";
  arsenalId?: string;
}) {
  const businessPackId = await resolveBusinessPackId(input.enterpriseId, input.businessPackId);
  const existing = await prisma.battleRecord.findFirstOrThrow({
    where: { id: input.recordId, customerId: input.customerId, businessPackId, customer: { enterpriseId: input.enterpriseId } }
  });
  if (!existing.actionTaken.includes("|analysis-session:")) throw new Error("正式记录不可覆盖，请新增补充更正记录");
  const finalReply = formatHumanSendDraft(input.finalReply || existing.finalReply, existing.nextAction, existing.originalCommunication);
  assertCustomerFacingContent(finalReply, { businessPackId, customerId: input.customerId }, "Action Log final reply");
  const existingArsenalIds = JSON.parse(existing.arsenalIdsJson) as string[];
  const requestedArsenal = input.arsenalId
    ? await prisma.arsenalItem.findFirst({ where: { id: input.arsenalId, businessPackId, enterpriseId: input.enterpriseId, ...availableArsenalWhere(), sourceAssetId: null }, select: { id: true } })
    : null;
  if (input.arsenalId && !requestedArsenal) throw new Error("资料不可用或不属于当前客户范围");
  const arsenalIds = Array.from(new Set([...existingArsenalIds, ...(requestedArsenal ? [requestedArsenal.id] : [])]));
  const replyWasCopied = existing.actionTaken.includes("已复制回复");
  const replyCopied = replyWasCopied || input.status === "已复制回复";
  const sessionMarker = existing.actionTaken.match(/\|analysis-session:[a-zA-Z0-9-]{8,80}/)?.[0] ?? "";
  const actionTaken = `${replyCopied ? "已复制回复" : "已生成建议"}${arsenalIds.length ? "；已复制资料" : ""}${sessionMarker}`;
  const record = await prisma.battleRecord.update({
    where: { id: existing.id },
    data: {
      ...(input.status === "已复制回复" || (!replyWasCopied && input.status === "已生成建议") ? { finalReply } : {}),
      arsenalIdsJson: JSON.stringify(arsenalIds),
      actionTaken
    }
  });
  return {
    ...record,
    analysis: sanitizeAdvisorVisibleOutput(JSON.parse(record.analysisJson)),
    arsenalIds,
    followUpAt: record.followUpAt?.toISOString() ?? "",
    createdAt: record.createdAt.toISOString()
  };
}
