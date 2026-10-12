import { configuredProductionLLMProvider } from "@/lib/ai/configured-production-llm-provider";
import type { ProductionLLMProvider, ProductionLLMUsage } from "@/lib/ai/production-llm-provider";
import { assertCustomerFacingContent, formatHumanSendDraft, internalMetadataLeaks } from "@/lib/internal-metadata-guard";
import type { ReplyMode } from "@/lib/types";

export const FAST_SALES_SCHEMA_VERSION = "marketclaw.fast.sales.v1" as const;
export const FAST_SALES_HARD_LIMIT_MS = 20_000;
export const FAST_SALES_RETRY_COUNT = 0;
export const FAST_SALES_MAXIMUM_OUTPUT_TOKENS = 900;

export type FastSalesResponseMode = "fast" | "deep";

export type FastSalesMaterial = {
  title: string;
  reason: string;
};

export type FastSalesPreparedContract = {
  facts: string[];
  primaryQuestion: string;
  intent: string;
  nextAction: string;
  customerJudgment: {
    intent: string;
    mainIssue: string;
    opportunity: string;
    risk: string;
  };
  replyDrafts: Record<ReplyMode, string>;
  approvedFacts: Array<{ sourceId: string; excerpt: string }>;
  materials: FastSalesMaterial[];
};

type FastSalesProviderOutput = {
  primary_question: unknown;
  customer_reply: unknown;
  customer_judgment: unknown;
  next_action: unknown;
  recommended_assets: unknown;
  internal_summary: unknown;
  citations: unknown;
};

export type FastSalesRunResult = {
  status: "success" | "provider_unavailable" | "guard_blocked";
  provider: string;
  modelId: string;
  facts: string[];
  intent: string;
  nextAction: string;
  customerReply: Record<ReplyMode, string> | null;
  customerJudgment: FastSalesPreparedContract["customerJudgment"] | null;
  internalSummary: string;
  citations: string[];
  reply: string | null;
  replyAssertions: string[];
  usage: ProductionLLMUsage;
  providerCallCount: 0 | 1;
  retryCount: 0;
  fallbackUsed: false;
  guardPassed: boolean;
  formatterPassed: boolean;
  metadataLeakageCount: number;
  safeErrorCode?: string;
};

const string = { type: "string" } as const;

export const FAST_SALES_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["primary_question", "customer_reply", "customer_judgment", "next_action", "recommended_assets", "internal_summary", "citations"],
  properties: {
    primary_question: string,
    customer_reply: {
      type: "object", additionalProperties: false, required: ["short", "standard", "detailed"],
      properties: { short: string, standard: string, detailed: string }
    },
    customer_judgment: {
      type: "object", additionalProperties: false, required: ["intent", "main_issue", "opportunity", "risk"],
      properties: { intent: string, main_issue: string, opportunity: string, risk: string }
    },
    next_action: {
      type: "object", additionalProperties: false, required: ["action", "reason", "suggested_time"],
      properties: { action: string, reason: string, suggested_time: string }
    },
    recommended_assets: { type: "array", maxItems: 3, items: string },
    internal_summary: string,
    citations: { type: "array", maxItems: 3, items: string }
  }
};

const FAST_SALES_SYSTEM_CONTRACT = [
  "只返回 schema 要求的 JSON，不要输出 Markdown 或额外说明。",
  "customer_reply 是唯一允许直接给客户看的内容；customer_judgment、next_action、internal_summary 和 citations 绝不能拼入 customer_reply。",
  "customer_reply 的第一句话必须直接回答 primary_question，禁止先复述问题、描述客户意图、输出分析过程或知识来源。",
  "short 用于微信快速回复：1—2句、通常20—50字，直接回答核心问题，最多追问一个最关键条件。",
  "standard 是默认主回复：2—4句、通常60—120字，必须直接回答、说明必要条件，并自然推进一个明确下一步。",
  "detailed 用于客户需要更多解释时：通常120—220字，必须说明原因、关键条件和下一步；简单事实问题可以更短，但信息必须明显多于 standard。",
  "三档必须分别生成语义完整的独立回复，共享同一事实和边界；禁止把一份长回复机械截断，也禁止只换同义词而没有信息密度差异。",
  "除非 customer_message 明确提到历史对话，否则禁止声称前面、此前或之前已经确认过需求、条件或结论；下一步必须紧扣本题。",
  "事实只能来自 customer_message、approved_facts 和 safe_reply_drafts；资料不足时明确需要确认，不得补造数字、价格、交期、赔偿、库存、工艺参数或已完成动作。",
  "已有相关企业问答时，保持原文的概念类别和条件限定，不得为扩充详细档增加原文没有的分类依据或执行承诺。原文只支持说明区别时，直接解释区别，不另造上位定义；提供信息不等于已可安排生产。",
  "定义句和所属行业也必须由 approved_facts 明示，不得以行业常识补全或泛化企业问答；只解释当前租户知识明示的对象及差异，不宣称整个行业如何分类。客户一次问多个问题时，各档都要覆盖每个问题，不能只回答第一问；比较对象不明确时说明已知差异并询问具体材料，不推断对方材料的性能。",
  "customer_judgment 必须原样复制 approved_customer_judgment；next_action.action 必须原样复制 approved_next_action。",
  "citations 只能选择 approved_facts 中的 sourceId；recommended_assets 只能选择 approved_materials 中的 title。",
  "customer_reply 中禁止出现 YF、YAI、风险边界、不得由AI、系统规则、客户询问、当前判断、分析过程、prompt、context、citation id。"
];

function unique(values: string[]) {
  return Array.from(new Set(values.map(value => value.trim()).filter(Boolean)));
}

export function fastSalesResponseMode(value = process.env.MARKETCLAW_SALES_RESPONSE_MODE): FastSalesResponseMode {
  return value === "deep" ? "deep" : "fast";
}

export function prepareFastSalesContract(input: {
  facts: string[];
  communication: string;
  intent: string;
  nextAction: string;
  replies: Record<ReplyMode, string>;
  judgment?: string;
  possibility?: string;
  risk?: string;
  approvedFacts?: Array<{ sourceId: string; excerpt: string }>;
  materials?: FastSalesMaterial[];
}): FastSalesPreparedContract {
  const facts = unique(input.facts).slice(0, 8);
  return {
    facts: facts.length ? facts : [String(input.communication || "").trim()].filter(Boolean),
    primaryQuestion: String(input.communication || "").trim(),
    intent: String(input.intent || "general").trim() || "general",
    nextAction: String(input.nextAction || "").trim(),
    customerJudgment: {
      intent: String(input.intent || "general").trim() || "general",
      mainIssue: String(input.judgment || "").trim(),
      opportunity: String(input.possibility || "").trim(),
      risk: String(input.risk || "").trim()
    },
    replyDrafts: input.replies,
    approvedFacts: (input.approvedFacts ?? []).map(item => ({ sourceId: item.sourceId.trim(), excerpt: item.excerpt.trim() })).filter(item => item.sourceId && item.excerpt).slice(0, 3),
    materials: (input.materials ?? []).map(item => ({ title: item.title.trim(), reason: item.reason.trim() })).filter(item => item.title).slice(0, 3)
  };
}

function record(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function firstSentence(value: string) {
  return value.match(/^[^。！？!?]+[。！？!?]?/)?.[0] ?? value;
}

function firstSentenceMatchesQuestion(question: string, answer: string, approvedFacts: FastSalesPreparedContract["approvedFacts"]) {
  const first = firstSentence(answer);
  // A compound question may start with a company introduction before asking
  // about a product. Judge the first answer against the first question only.
  const firstQuestion = firstSentence(question);
  if (/客户(?:询问|表示|当前)|当前判断|根据(?:知识库|资料)|建议优先|系统|分析|风险边界/i.test(first)) return false;
  const checks: Array<[RegExp, RegExp]> = [
    [/急单|三天|交期|多久.*交/, /三天|交付|交期|排期|承诺|确认|可以先.{0,8}(?:看|评估)|能(?:不能|否)接/],
    [/为什么.*贵|便宜很多|价格/, /价格|贵|便宜|优惠|折扣|单价|成本|差异|多花|值不值得|是否值得/],
    [/供应商/, /供应商|换|没有必要|没必要|补充选择/],
    [/二次烘干.*(?:用|作用|价值)/, /二次烘干|含水|稳定|变形|开裂/],
    [/二次烘干.*(?:温度|多久|时长|几度)/, /温度|时长|参数|工艺文件|确认/],
    [/含水率/, /含水率|12%|12％/],
    [/少量|小批量|试单/, /少量|小批量|样品|试单/],
    [/樱桃木.*分色分级|分色分级/, /樱桃木|分色|分级|颜色|纹理/],
    [/质量.*(?:赔|赔偿)|怎么赔/, /质量|赔偿|责任|合同|处理/]
  ];
  const check = checks.find(([questionPattern]) => questionPattern.test(firstQuestion));
  if (check) return check[1].test(first);
  // Definition/introduction answers must address the requested subject or use
  // wording from the supplied tenant evidence, never a fixed product dictionary.
  const subject = firstQuestion.match(/^(?:请问|请介绍一下|请介绍)?(.+?)(?:是什么|是做什么的)/)?.[1]?.trim();
  if (!subject) return true;
  const evidence = approvedFacts.map(item => item.excerpt).join("\n");
  const groundedOpening = (first.match(/[\p{L}\p{N}]{4,}/gu) ?? []).some(part =>
    Array.from({ length: part.length - 3 }, (_, index) => part.slice(index, index + 4)).some(fragment => evidence.includes(fragment)));
  return approvedFacts.length ? groundedOpening : first.includes(subject);
}

function numericClaimsSupported(value: string, prepared: FastSalesPreparedContract) {
  const evidence = `${prepared.primaryQuestion}\n${prepared.approvedFacts.map(item => item.excerpt).join("\n")}`;
  return (value.match(/\d+(?:\.\d+)?\s*(?:%|％|天|小时|度|℃|元|万|个月|月|年)?/g) ?? []).every(number => evidence.includes(number.replace(/\s+/g, "")) || evidence.replace(/\s+/g, "").includes(number.replace(/\s+/g, "")));
}

function explicitlyNegated(value: string, index: number) {
  return /(?:不|不能|无法|不可|不会|不应|未|没有|禁止|避免).{0,10}$/.test(value.slice(Math.max(0, index - 14), index));
}

function unsupportedStrongPromise(value: string) {
  const pattern = /(?:保证|肯定|一定|无条件|全额).{0,10}(?:交付|不变形|不开裂|赔偿|赔付|退款|更换)/g;
  return Array.from(value.matchAll(pattern)).some(match => !explicitlyNegated(value, match.index ?? 0));
}

function unsupportedCompensationPromise(value: string) {
  const pattern = /(?:会|可以|能够).{0,8}(?:给您|为您).{0,8}(?:赔偿|赔付)|(?:给出|提供).{0,8}(?:赔偿|赔付).{0,8}(?:方案|处理)/g;
  return Array.from(value.matchAll(pattern)).some(match => !explicitlyNegated(value, match.index ?? 0));
}

export function safeReply(value: unknown, mode: ReplyMode, prepared: FastSalesPreparedContract, context: { businessPackId: string; customerId: string }) {
  if (typeof value !== "string") return null;
  const maximum = mode === "short" ? 120 : mode === "standard" ? 260 : 520;
  const reply = value.replace(/\s+/g, " ")
    .replace(/[^。！？!?]*(?:前面|此前|之前)(?:已|已经)?(?:确认|提到|沟通)[^。！？!?]*[。！？!?]?/g, "")
    .trim();
  if (!reply || reply.length > maximum || !firstSentenceMatchesQuestion(prepared.primaryQuestion, reply, prepared.approvedFacts)) return null;
  if (/YF-|YAI-|风险边界|不得由\s*AI|系统规则|客户询问|当前判断|分析过程|prompt|context|citation\s*id/i.test(reply)) return null;
  if (unsupportedStrongPromise(reply)) return null;
  if (unsupportedCompensationPromise(reply)) return null;
  if (!numericClaimsSupported(reply, prepared)) return null;
  if (internalMetadataLeaks(reply, context).length) return null;
  const formatted = formatHumanSendDraft(reply, prepared.nextAction, prepared.primaryQuestion);
  assertCustomerFacingContent(formatted, context, `Fast Sales ${mode} customer reply`);
  return formatted;
}

export function exactJudgment(value: unknown, expected: FastSalesPreparedContract["customerJudgment"]) {
  const item = record(value);
  if (!item) return null;
  const mapped = { intent: item.intent, mainIssue: item.main_issue, opportunity: item.opportunity, risk: item.risk };
  return Object.entries(expected).every(([key, expectedValue]) => mapped[key as keyof typeof mapped] === expectedValue) ? expected : null;
}

export function guardFastSalesOutput(output: FastSalesProviderOutput, prepared: FastSalesPreparedContract, context: { businessPackId: string; customerId: string }) {
  const replies = record(output.customer_reply);
  const nextAction = record(output.next_action);
  if (!replies || !record(output.customer_judgment) || !nextAction) return null;
  const customerReply = {
    short: safeReply(replies.short, "short", prepared, context),
    standard: safeReply(replies.standard, "standard", prepared, context),
    detailed: safeReply(replies.detailed, "detailed", prepared, context)
  };
  if (!customerReply.short || !customerReply.standard || !customerReply.detailed) return null;
  const allowedCitations = new Set(prepared.approvedFacts.map(item => item.sourceId));
  const citations = Array.isArray(output.citations)
    ? output.citations.filter((item): item is string => typeof item === "string" && allowedCitations.has(item))
    : [];
  if (!Array.isArray(output.recommended_assets)) return null;
  return {
    customerReply: customerReply as Record<ReplyMode, string>,
    judgment: prepared.customerJudgment,
    internalSummary: typeof output.internal_summary === "string" ? output.internal_summary.trim().slice(0, 1000) : "",
    citations
  };
}

function fastSalesGuardFailure(output: FastSalesProviderOutput, prepared: FastSalesPreparedContract, context: { businessPackId: string; customerId: string }) {
  const replies = record(output.customer_reply);
  if (!replies || !record(output.customer_judgment) || !record(output.next_action)) return "FAST_RESPONSE_GUARD_SCHEMA";
  if (!safeReply(replies.short, "short", prepared, context)) return "FAST_RESPONSE_GUARD_SHORT_REPLY";
  if (!safeReply(replies.standard, "standard", prepared, context)) return "FAST_RESPONSE_GUARD_STANDARD_REPLY";
  if (!safeReply(replies.detailed, "detailed", prepared, context)) return "FAST_RESPONSE_GUARD_DETAILED_REPLY";
  if (!Array.isArray(output.recommended_assets)) return "FAST_RESPONSE_GUARD_ASSETS";
  return "FAST_RESPONSE_GUARD_BLOCKED";
}

function emptyUsage(latencyMs = 0): ProductionLLMUsage {
  return { latencyMs };
}

export async function runFastSalesRuntime(input: {
  prepared: FastSalesPreparedContract;
  businessPackId: string;
  customerId: string;
  provider?: ProductionLLMProvider;
}): Promise<FastSalesRunResult> {
  const provider = input.provider ?? configuredProductionLLMProvider();
  if (!provider || !provider.capabilities().structuredOutput) {
    return {
      status: "provider_unavailable", provider: provider?.providerName ?? "none", modelId: provider?.modelId ?? "not_configured",
      facts: input.prepared.facts, intent: input.prepared.intent, nextAction: input.prepared.nextAction,
      customerReply: null, customerJudgment: null, internalSummary: "", citations: [],
      reply: null, replyAssertions: [], usage: emptyUsage(), providerCallCount: 0, retryCount: 0, fallbackUsed: false,
      guardPassed: false, formatterPassed: false, metadataLeakageCount: 0, safeErrorCode: "PROVIDER_NOT_CONFIGURED"
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FAST_SALES_HARD_LIMIT_MS);
  const startedAt = Date.now();
  try {
    const result = await provider.invokeStructured<FastSalesProviderOutput>({
      operation: "FAST_SALES_RESPONSE",
      schemaName: "marketclaw_fast_sales_response",
      schemaVersion: FAST_SALES_SCHEMA_VERSION,
      jsonSchema: FAST_SALES_JSON_SCHEMA,
      systemContract: FAST_SALES_SYSTEM_CONTRACT,
      input: {
        customer_message: input.prepared.primaryQuestion,
        primary_question: input.prepared.primaryQuestion,
        extracted_facts: input.prepared.facts,
        safe_reply_drafts: input.prepared.replyDrafts,
        approved_customer_judgment: {
          intent: input.prepared.customerJudgment.intent,
          main_issue: input.prepared.customerJudgment.mainIssue,
          opportunity: input.prepared.customerJudgment.opportunity,
          risk: input.prepared.customerJudgment.risk
        },
        approved_next_action: input.prepared.nextAction,
        approved_facts: input.prepared.approvedFacts,
        approved_materials: input.prepared.materials
      },
      temperature: 0,
      maximumOutputTokens: FAST_SALES_MAXIMUM_OUTPUT_TOKENS
    }, controller.signal);
    if (result.status !== "success") {
      return {
        status: "provider_unavailable", provider: provider.providerName, modelId: provider.modelId,
        facts: input.prepared.facts, intent: input.prepared.intent, nextAction: input.prepared.nextAction,
        customerReply: null, customerJudgment: null, internalSummary: "", citations: [],
        reply: null, replyAssertions: [], usage: result.usage, providerCallCount: 1, retryCount: 0, fallbackUsed: false,
        guardPassed: false, formatterPassed: false, metadataLeakageCount: 0, safeErrorCode: result.safeErrorCode
      };
    }
    const guardContext = { businessPackId: input.businessPackId, customerId: input.customerId };
    const guarded = guardFastSalesOutput(result.output, input.prepared, guardContext);
    if (!guarded) {
      return {
        status: "guard_blocked", provider: provider.providerName, modelId: provider.modelId,
        facts: input.prepared.facts, intent: input.prepared.intent, nextAction: input.prepared.nextAction,
        customerReply: null, customerJudgment: null, internalSummary: "", citations: [],
        reply: null, replyAssertions: [], usage: result.usage, providerCallCount: 1, retryCount: 0, fallbackUsed: false,
        guardPassed: false, formatterPassed: false, metadataLeakageCount: 0, safeErrorCode: fastSalesGuardFailure(result.output, input.prepared, guardContext)
      };
    }
    return {
      status: "success", provider: provider.providerName, modelId: provider.modelId,
      facts: input.prepared.facts, intent: input.prepared.intent, nextAction: input.prepared.nextAction,
      customerReply: guarded.customerReply, customerJudgment: guarded.judgment, internalSummary: guarded.internalSummary, citations: guarded.citations,
      reply: guarded.customerReply.standard, replyAssertions: [guarded.customerReply.short, guarded.customerReply.standard, guarded.customerReply.detailed], usage: result.usage,
      providerCallCount: 1, retryCount: 0, fallbackUsed: false, guardPassed: true, formatterPassed: true,
      metadataLeakageCount: internalMetadataLeaks(Object.values(guarded.customerReply).join("\n"), { businessPackId: input.businessPackId, customerId: input.customerId }).length
    };
  } catch (error) {
    return {
      status: "provider_unavailable", provider: provider.providerName, modelId: provider.modelId,
      facts: input.prepared.facts, intent: input.prepared.intent, nextAction: input.prepared.nextAction,
      customerReply: null, customerJudgment: null, internalSummary: "", citations: [],
      reply: null, replyAssertions: [], usage: emptyUsage(Date.now() - startedAt), providerCallCount: 1, retryCount: 0, fallbackUsed: false,
      guardPassed: false, formatterPassed: false, metadataLeakageCount: 0,
      safeErrorCode: controller.signal.aborted || (error instanceof Error && error.name === "AbortError") ? "PROVIDER_TIMEOUT" : "PROVIDER_UNAVAILABLE"
    };
  } finally {
    clearTimeout(timer);
  }
}
