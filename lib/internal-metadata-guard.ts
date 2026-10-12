import type { AdvisorAnalysis, Customer } from "@/lib/types";

type MetadataContext = {
  businessPackId?: string;
  customerId?: string;
};

const INTERNAL_METADATA_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: "anonymous fixture marker", pattern: /\bANONYMOUS\b/i },
  { label: "local test-only marker", pattern: /LOCAL\s+TEST-ONLY/i },
  { label: "test-only marker", pattern: /\bTEST-ONLY\b/i },
  { label: "Canary customer id", pattern: /\bcanary-c[1-5]\b/i },
  { label: "BusinessPack internal id", pattern: /\bbp-[a-z0-9-]+\b/i },
  { label: "internal lifecycle enum", pattern: /\b(?:deep_following|risk_or_stalled)\b/i },
  { label: "intent field", pattern: /\b(?:intent|primaryIntent|secondaryIntent|detectedIntents)\b/i },
  { label: "customer profile field", pattern: /\b(?:coreNeed|stakeholderRead|nextFollowUpAt)\b/i },
  { label: "meaning field", pattern: /\b(?:meaningUnitType|meaningUnits?|businessImplications?)\b/i },
  { label: "grounding field", pattern: /\b(?:groundingRequirement|approvedSourceGap|missingSourceSubjects)\b/i },
  { label: "confidence field", pattern: /\b(?:confidence|signalConfidenceHint|targetConfidence)\b/i },
  { label: "reasoning actor field", pattern: /\bactor\b/i },
  { label: "reasoning object field", pattern: /\bobject\b/i },
  { label: "reasoning reference field", pattern: /\breference\b/i },
  { label: "reasoning Need decision", pattern: /\bNeed(?:\s*=\s*(?:NONE|ACTIONABLE|CLARIFY))?\b/i },
  { label: "reasoning Arsenal field", pattern: /\bArsenal\b/i },
  { label: "debug metadata", pattern: /\b(?:debug\s*field|internal\s*tags?|traceId|analysisRevision)\b/i }
];

const VISIBLE_REPLACEMENTS: Array<[RegExp, string]> = [
  [/未经确认/g, "还需核对"],
  [/影响分析/g, "当前关注"],
  [/\b(?:没有|缺少)?\s*标准\s*intent\b/gi, "不是标准问句"],
  [/\bcoreNeed\b/gi, "既有需求记录"],
  [/\b(?:primaryIntent|secondaryIntent|detectedIntents|intent)\b/gi, "客户诉求"],
  [/\bmeaningUnitType\b/gi, "表达类型"],
  [/\bmeaningUnits?\b/gi, "客户表达"],
  [/\bbusinessImplications?\b/gi, "业务影响"],
  [/\bgroundingRequirement\b/gi, "核实要求"],
  [/\bapprovedSourceGap\b/gi, "正式资料缺口"],
  [/\bmissingSourceSubjects\b/gi, "待核实资料"],
  [/\b(?:signalConfidenceHint|targetConfidence|confidence)\b/gi, "可信程度"],
  [/\bactor\b/gi, "相关参与方"],
  [/\bobject\b/gi, "相关事项"],
  [/\breference\b/gi, "相关指代"],
  [/\bNeed\s*=\s*(?:NONE|ACTIONABLE|CLARIFY)\b/gi, "行动需求状态"],
  [/\bNeed\b/gi, "行动需求"],
  [/\bArsenal\b/gi, "推荐资料"],
  [/\b(?:debug\s*field|internal\s*tags?|traceId|analysisRevision)\b/gi, "内部分析信息"]
];

const INTERNAL_REASONING_PROSE_PATTERNS = [
  /(?:这段输入|本轮输入).{0,16}(?:属于|识别为)/,
  /说话方的内部业务(?:事实|实践|政策|判断)/,
  /(?:客户意图判断|回复策略说明|策略上应该)/
];

const CUSTOMER_REPLY_FORBIDDEN_PATTERNS: Array<[string, RegExp]> = [
  ["internal confirmation", /内部(?:确认|评审|核对|审查)/i],
  ["consultant narration", /作为AI|作为人工智能|我的分析|不能凭营销语言|不能自由补充|不能自行创造|本轮可以判断为|这属于.*意向/i],
  ["manual review", /人工(?:复核|核实|确认)/i],
  ["local acceptance", /本地验收/i],
  ["model wording", /模型/i],
  ["risk review", /风险审查/i],
  ["technical field", /技术字段/i],
  ["HTTP marker", /\bHTTP\b/i],
  ["internal conclusion instruction", /不要直接下结论|不能自行具体化/i],
  ["sales operation instruction", /这对销售意味着|指导销售|销售应该|销售判断/i],
  ["system reasoning", /系统(?:推断|判断|分析)|分析性推断/i],
  ["technical reasoning marker", /\bNeed\s*=|\bArsenal\b/i],
  ["internal analysis narration", /这是一条可用于|下一步先做|这里对客户表达的分析|不能视为信息不足|先区分客户明说/i]
];

const CUSTOMER_REPLY_REPLACEMENTS: Array<[RegExp, string]> = [
  [/内部确认|内部评审/g, "确认"],
  [/内部核对|内部审查/g, "核对"],
  [/人工复核|人工核实|人工确认|人工核对/g, "核实"],
  [/本地验收|风险审查|技术字段|\bHTTP\b/gi, ""],
  [/模型/g, "方案"],
  [/不要直接下结论|不能自行具体化/g, "先确认具体情况"],
  [/这对销售意味着需要/g, ""],
  [/指导销售|销售应该/g, ""],
  [/供人工确认/g, "供您确认"],
  [/仍需人工核实后再确认/g, "核实后再回复"],
  [/相关结论仍需人工确认/g, "相关结论核实后再回复"]
];

const ARSENAL_INTERNAL_SCRIPT_PATTERNS = [
  /(?:为什么|推荐)(?:该|这份|这个)?资料|推荐依据|客户(?:风险|判断)/,
  /(?:销售|业务员).{0,10}(?:使用|复制|发送|跟进|判断|说明)/,
  /(?:适用|使用)(?:场景|时机|说明)|建议用法|内部参考/,
  /系统(?:字段|说明|分析)|人工(?:复核|核实|确认|审核)/,
  /不承诺结果|不能直接等同|再判断是否|用来(?:解释|说明|推进)/
];

const GENERIC_ROLE_ONLY = /^(?:采购|品质|质量|项目|销售|业务|技术|生产|行政|财务|部门)?\s*(?:负责人|联系人|经办人|采购|品质|质量|项目|销售|业务|技术|生产|行政|财务)$/;

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function internalMetadataLeaks(text: string, context: MetadataContext = {}, options: { allowLifecycleEnum?: boolean } = {}) {
  const value = String(text || "");
  const leaks = INTERNAL_METADATA_PATTERNS
    .filter(item => !options.allowLifecycleEnum || item.label !== "internal lifecycle enum")
    .filter(item => item.pattern.test(value))
    .map(item => item.label);
  for (const [label, candidate] of [["customer internal id", context.customerId], ["BusinessPack internal id", context.businessPackId]] as const) {
    if (candidate && new RegExp(`(^|[^a-z0-9-])${escapeRegExp(candidate)}([^a-z0-9-]|$)`, "i").test(value)) leaks.push(label);
  }
  return Array.from(new Set(leaks));
}

export function assertCustomerFacingContent(text: string, context: MetadataContext = {}, label = "customer-facing content") {
  const leaks = [
    ...internalMetadataLeaks(text, context),
    ...(/reply/i.test(label)
      ? CUSTOMER_REPLY_FORBIDDEN_PATTERNS.filter(([, pattern]) => pattern.test(String(text || ""))).map(([name]) => name)
      : [])
  ];
  if (leaks.length) throw new Error(`Internal metadata boundary violation in ${label}: ${leaks.join(", ")}`);
}

export function sanitizeVisibleSalesOutput(text: string) {
  let value = String(text || "");
  for (const [pattern, replacement] of VISIBLE_REPLACEMENTS) value = value.replace(pattern, replacement);
  return value.replace(/[ \t]{2,}/g, " ").replace(/\s+([，。；：！？])/g, "$1").trim();
}

const CUSTOMER_TIME_EXPRESSION = /今天|今日|明天(?:上午|下午|晚上)?(?:\d{1,2}(?:点|时)(?:半)?)?(?:前|之前|以内)?|后天(?:上午|下午|晚上)?(?:前|之前)?|(?:本|下)周[一二三四五六日天]?(?:前|之前)?|\d{1,2}月\d{1,2}[日号](?:上午|下午|晚上)?(?:前|之前)?|\d{1,2}(?:个)?小时内|24小时内|下午前|尽快/g;

export function sanitizeCustomerReplyCommitments(text: string, groundingText = "") {
  let removedUnsupportedTime = false;
  const grounded = String(groundingText || "");
  let value = String(text || "").replace(CUSTOMER_TIME_EXPRESSION, expression => {
    if (grounded.includes(expression)) return expression;
    removedUnsupportedTime = true;
    return /今天|今日/.test(expression) ? "" : "核对清楚后";
  });
  if (removedUnsupportedTime) {
    value = value
      .replace(/核对清楚后(?:前)?给您明确的原因判断、处理方案和后续预防办法/g, "核对清楚后再和您确认原因判断及下一步处理建议")
      .replace(/核对清楚后(?:前)?(?:给|向)您明确(?:的)?(?:答复|回复|结果)/g, "核对清楚后再给您反馈")
      .replace(/核对清楚后核对清楚后/g, "核对清楚后")
      .replace(/我\s+(?=先|会|把|整理|核对|确认)/g, "我")
      .replace(/，\s*，/g, "，")
      .replace(/；\s*；/g, "；");
  }
  value = value
    .replace(/(?:给|向)您第一版原因判断和处理方案/g, "再和您确认原因判断及下一步处理建议")
    .replace(/直到问题有清楚结论/g, "并根据核对结果继续确认后续安排")
    .replace(/收到后我会逐项整理，并给出清晰的处理方案和下一步安排/g, "收到后我会逐项核对，再和您确认可执行的处理建议和下一步安排");
  return sanitizeVisibleSalesOutput(value);
}

export function formatHumanSendDraft(text: string, fallbackAction = "确认本轮事实、相关对象和需要核实的事项", groundingText = "") {
  const raw = String(text || "").trim();
  let sanitized = sanitizeVisibleSalesOutput(raw);
  for (const [pattern, replacement] of CUSTOMER_REPLY_REPLACEMENTS) sanitized = sanitized.replace(pattern, replacement);
  sanitized = sanitizeCustomerReplyCommitments(sanitized, groundingText);
  if (!raw) return sanitized;
  const containsInternalReasoning = INTERNAL_REASONING_PROSE_PATTERNS.some(pattern => pattern.test(raw));
  const containsForbiddenLanguage = CUSTOMER_REPLY_FORBIDDEN_PATTERNS.some(([, pattern]) => pattern.test(sanitized));
  if (!internalMetadataLeaks(raw).length && !containsInternalReasoning && !containsForbiddenLanguage) return sanitized;
  const fallback = "我理解您的关注。您最希望先解决哪个具体问题？我先核对相关资料，再和您确认处理办法。";
  return sanitizeCustomerReplyCommitments(CUSTOMER_REPLY_REPLACEMENTS.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), fallback), groundingText);
}

export function isCustomerSendableScript(text: string) {
  const value = String(text || "").replace(/\s+/g, " ").trim();
  if (value.length < 12 || !/[您你]/.test(value)) return false;
  if (internalMetadataLeaks(value).length) return false;
  if (CUSTOMER_REPLY_FORBIDDEN_PATTERNS.some(([, pattern]) => pattern.test(value))) return false;
  return !ARSENAL_INTERNAL_SCRIPT_PATTERNS.some(pattern => pattern.test(value));
}

function replySentences(value: string) {
  return value.match(/[^。！？!?]+[。！？!?]?/g)?.map(item => item.trim()).filter(Boolean) ?? [];
}

function limitReply(value: string, maximum: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maximum) return normalized;
  const fitted: string[] = [];
  for (const sentence of replySentences(normalized)) {
    if (`${fitted.join("")}${sentence}`.length > maximum) break;
    fitted.push(sentence);
  }
  if (fitted.length) return fitted.join("");
  return `${normalized.slice(0, Math.max(1, maximum - 1)).replace(/[，、；：\s]+$/g, "")}。`;
}

function customerReplySet(source: Record<string, unknown>, fallbackAction: string, groundingText: string) {
  // Preserve the answer without padding it to an arbitrary minimum length.
  return {
    short: limitReply(formatHumanSendDraft(stringValue(source.short), fallbackAction, groundingText), 100),
    standard: limitReply(formatHumanSendDraft(stringValue(source.standard), fallbackAction, groundingText), 180),
    detailed: limitReply(formatHumanSendDraft(stringValue(source.detailed), fallbackAction, groundingText), 260)
  };
}

export function formatSalesNextAction(text: string) {
  let core = sanitizeVisibleSalesOutput(text)
    .replace(/人工(?:核对|复核|确认|核实)(?:后处理)?/g, "核对")
    .replace(/内部(?:确认|评审|核对|审查)/g, "确认")
    .replace(/^(?:下一步|建议)[：:\s]*/g, "")
    .replace(/[。；;]+$/g, "")
    .trim();
  if (!core || /^(?:确认具体事项|确认目标|了解使用场景|完成需求澄清|结合实际情况|进一步沟通|进一步了解客户需求|持续跟进|加强沟通|确认影响|确认经营陈述适用范围)$/.test(core)) {
    core = "联系客户，问清具体产品、规格、数量和期望时间，再记录由谁在什么时间完成下一步"
  }
  return `${core}。`;
}

function recordValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

export function sanitizeAdvisorVisibleOutput(analysis: unknown): AdvisorAnalysis {
  const source = recordValue(analysis);
  const replies = recordValue(source.replies);
  const sanitize = (value: unknown) => sanitizeVisibleSalesOutput(stringValue(value));
  const sanitizedAction = formatSalesNextAction(sanitize(source.recommendedAction));
  const formattedReplies = customerReplySet(replies, sanitizedAction, stringValue(source.summary));
  const risks = Array.isArray(source.risks) ? source.risks.filter((value): value is string => typeof value === "string") : [];
  const recommendedArsenalIds = Array.isArray(source.recommendedArsenalIds)
    ? source.recommendedArsenalIds.filter((value): value is string => typeof value === "string")
    : [];
  const recommendedArsenalReasons = Object.entries(recordValue(source.recommendedArsenalReasons))
    .filter((entry): entry is [string, string] => typeof entry[1] === "string");
  return {
    ...source,
    summary: stringValue(source.summary),
    customerState: stringValue(source.customerState),
    realNeed: sanitize(source.realNeed),
    relationshipRead: sanitize(source.relationshipRead),
    cooperationStage: stringValue(source.cooperationStage),
    possibility: sanitize(source.possibility),
    strategy: sanitize(source.strategy),
    recommendedAction: sanitizedAction,
    recommendedReply: formattedReplies.standard,
    replies: formattedReplies,
    risks: risks.map(sanitize),
    recommendedArsenalIds,
    recommendedArsenalReasons: Object.fromEntries(recommendedArsenalReasons.map(([id, value]) => [id, sanitize(value)]))
  } as AdvisorAnalysis;
}

export function safeCustomerSalutation(customer: Pick<Customer, "contact" | "id">) {
  const candidate = String(customer.contact || "").split(/[\/／|｜]/, 1)[0].trim();
  if (!candidate || GENERIC_ROLE_ONLY.test(candidate)) return "";
  if (internalMetadataLeaks(candidate, { customerId: customer.id }).length) return "";
  return candidate;
}

export function salutationPrefix(customer: Pick<Customer, "contact" | "id">) {
  const salutation = safeCustomerSalutation(customer);
  return salutation ? `${salutation}，` : "";
}

export function assertAdvisorCustomerFacingBoundary(analysis: AdvisorAnalysis, context: MetadataContext = {}) {
  const fields: Array<[string, string]> = [
    ["realNeed", analysis.realNeed],
    ["relationshipRead", analysis.relationshipRead],
    ["possibility", analysis.possibility],
    ["strategy", analysis.strategy],
    ["recommendedAction", analysis.recommendedAction],
    ["recommendedReply", analysis.recommendedReply],
    ["short reply", analysis.replies.short],
    ["standard reply", analysis.replies.standard],
    ["detailed reply", analysis.replies.detailed],
    ...analysis.risks.map((value, index) => [`risk ${index + 1}`, value] as [string, string]),
    ...Object.entries(analysis.recommendedArsenalReasons || {}).map(([id, value]) => [`Arsenal reason ${id}`, value] as [string, string])
  ];
  for (const [label, value] of fields) assertCustomerFacingContent(value, context, label);

  const internalStateLeaks = internalMetadataLeaks(`${analysis.customerState}\n${analysis.cooperationStage}`, context, { allowLifecycleEnum: true });
  if (internalStateLeaks.length) throw new Error(`Internal metadata boundary violation in Advisor state: ${internalStateLeaks.join(", ")}`);
}
