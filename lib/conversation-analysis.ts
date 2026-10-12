import { createHash } from "node:crypto";

export const CONVERSATION_TYPES = ["CUSTOMER_SINGLE", "CUSTOMER_GROUP", "INTERNAL_GROUP"] as const;
export const REPLY_STATUSES = ["WAITING_REPLY", "REPLIED", "OVERDUE", "NO_REPLY_REQUIRED"] as const;
export const MEMORY_TYPES = ["NEED", "PREFERENCE", "OBJECTION", "DECISION_MAKER", "RELATIONSHIP", "PRICE_CONCERN", "DELIVERY_CONCERN", "SERVICE_CONCERN", "COMPETITOR", "PROMISE", "PERSONAL_CONTEXT", "OTHER"] as const;
export const KNOWLEDGE_TYPES = ["FAQ", "PRICE_OBJECTION", "PRODUCT_KNOWLEDGE", "SERVICE_KNOWLEDGE", "CASE", "SALES_SCRIPT", "PROCESS_SOP", "CUSTOMER_INSIGHT", "COMPETITOR", "OTHER"] as const;
export const SENDER_TYPES = ["CUSTOMER", "STAFF", "INTERNAL_MEMBER", "SYSTEM"] as const;

export type ConversationType = typeof CONVERSATION_TYPES[number];
export type MessageDirection = "INBOUND" | "OUTBOUND" | "INTERNAL";
export type AnalysisMessage = { messageRef: string; senderType: string; senderId?: string; sentAt: string; messageType?: string; direction: MessageDirection; content: string };
export type MemoryCandidate = { memoryType: typeof MEMORY_TYPES[number]; content: string; source: string; confidence: number; duplicateKey: string };
export type KnowledgeCandidateDraft = { candidateType: typeof KNOWLEDGE_TYPES[number]; title: string; content: string; suggestedTags: string[]; confidence: number; privacyChecked: boolean; duplicateKey: string };
export type Commitment = { taskTitle: string; assignee: string; dueAt: string; sourceMessageRef: string; status: "PENDING"; confidence: number };

export type ConversationAnalysis = {
  conversationType: ConversationType;
  summary: string;
  topics: string[];
  needs: string[];
  objections: string[];
  decisions: string[];
  commitments: Commitment[];
  risks: string[];
  opportunities: string[];
  nextActions: string[];
  importantFacts: string[];
  memoryCandidates: MemoryCandidate[];
  knowledgeCandidates: KnowledgeCandidateDraft[];
  replyRequired: boolean;
  fingerprint: string;
};

const SENSITIVE_PATTERNS: Array<[RegExp, string]> = [
  [/(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)/g, "[手机号已移除]"],
  [/(?<!\d)\d{17}[\dXx](?!\d)|(?:护照|证件号)\s*[:：]?\s*[A-Z0-9]{6,20}/gi, "[证件号已移除]"],
  [/(?:微信|wx|wechat)\s*[:：号]?\s*[a-zA-Z][-_a-zA-Z0-9]{5,19}/gi, "[微信号已移除]"],
  [/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, "[邮箱已移除]"],
  [/(?:地址|住址|收货地|办公地)\s*[:：]?\s*[^，。；;\n]{4,80}/g, "[地址已移除]"],
  [/(?:银行卡号?|银行账号?|账户)\s*[:：]?\s*[0-9 -]{12,30}/g, "[银行账号已移除]"],
  [/(?:password|passwd|token|secret|api[_ -]?key|encodingaeskey|debug_token|application access token|reset token|密码|密钥)\s*[:=：]\s*\S+/gi, "[敏感凭据已移除]"],
  [/(?:报价|非公开报价|内部报价|底价|合同价|专属折扣|采购价|成本价)\s*[:：]?\s*[¥￥]?\d+(?:\.\d+)?(?:元|万)?/g, "[非公开商业信息已移除]"],
  [/(?:合同编号|合同条款|付款账号|回款安排)\s*[:：]?\s*[^，。；;\n]{2,100}/g, "[合同敏感信息已移除]"]
];
const CUSTOMER_PRIVATE_FACT = /(?:客户|对方|该公司|这家公司|他们).{0,12}(?:营收|利润|亏损|现金流|库存|欠款|回款|采购量|预算|内部决策|组织调整|裁员|经营困难|供应商|成交底线)|(?:家庭|婚姻|子女|病史|住院|个人背景|籍贯|生日)/i;

export function stableKey(value: string) {
  return createHash("sha256").update(value.trim().toLowerCase().replace(/\s+/g, " ")).digest("hex");
}

export function privacyFilter(value: string, privateNames: string[] = []) {
  let content = value;
  for (const [pattern, replacement] of SENSITIVE_PATTERNS) content = content.replace(pattern, replacement);
  for (const name of privateNames.filter(item => item.trim().length >= 2)) content = content.replaceAll(name.trim(), "[客户信息已移除]");
  const privateBusinessFact = CUSTOMER_PRIVATE_FACT.test(content);
  return { content: content.trim(), privacyChecked: !privateBusinessFact, privateBusinessFact };
}

export function isPublicKnowledgeSafe(value: string, privateNames: string[] = []) {
  const filtered = privacyFilter(value, privateNames);
  return filtered.privacyChecked && filtered.content === value.trim();
}

function unique(values: string[], maximum = 10) {
  return [...new Set(values.map(value => value.trim()).filter(Boolean))].slice(0, maximum);
}

function sentences(messages: AnalysisMessage[]) {
  return messages.flatMap(message => message.content.split(/[。！？!?；;\n]+/).map(content => ({ ...message, content: content.trim() })).filter(item => item.content));
}

function relativeDueAt(text: string, sentAt: string) {
  const base = new Date(sentAt);
  const due = new Date(base);
  if (/明天/.test(text)) due.setDate(due.getDate() + 1);
  else if (/后天/.test(text)) due.setDate(due.getDate() + 2);
  else if (/下周/.test(text)) due.setDate(due.getDate() + ((8 - due.getDay()) % 7 || 7));
  else if (/周五/.test(text)) due.setDate(due.getDate() + ((5 - due.getDay() + 7) % 7 || 7));
  else if (/今天/.test(text)) { /* same day */ }
  else return "";
  due.setHours(18, 0, 0, 0);
  return due.toISOString();
}

function memoryFor(text: string, source: string, privateNames: string[]): MemoryCandidate | null {
  const rules: Array<[RegExp, typeof MEMORY_TYPES[number]]> = [
    [/(?:家庭|婚姻|子女|病史|住院|个人背景|籍贯|生日)/, "PERSONAL_CONTEXT"],
    [CUSTOMER_PRIVATE_FACT, "OTHER"],
    [/决策人|老板.{0,6}(?:决定|拍板)|最终.{0,4}决定/, "DECISION_MAKER"],
    [/偏好|喜欢|倾向|更在意/, "PREFERENCE"],
    [/价格|报价|太贵|预算/, "PRICE_CONCERN"],
    [/交期|排期|延期|到货/, "DELIVERY_CONCERN"],
    [/售后|服务|安装|维护/, "SERVICE_CONCERN"],
    [/竞品|其他家|对比|比较/, "COMPETITOR"],
    [/承诺|答应|确认|会.{0,4}(?:提供|回复|处理)/, "PROMISE"],
    [/需要|需求|希望|想要/, "NEED"]
  ];
  const hit = rules.find(([pattern]) => pattern.test(text));
  if (!hit) return null;
  const content = privacyFilter(text.slice(0, 240), privateNames).content;
  return { memoryType: hit[1], content, source, confidence: 0.82, duplicateKey: stableKey(`${hit[1]}:${content}`) };
}

function knowledgeFor(text: string, privateNames: string[], isCustomerMemory: boolean): KnowledgeCandidateDraft | null {
  // Customer-specific memory and private business facts are never promoted into
  // the enterprise-public candidate stream, even after textual redaction.
  if (isCustomerMemory || CUSTOMER_PRIVATE_FACT.test(text)) return null;
  const type = /流程|步骤|标准|应该|先.{0,10}再/.test(text) ? "PROCESS_SOP"
    : /价格|报价|太贵/.test(text) ? "PRICE_OBJECTION"
      : /产品|材质|规格|工艺/.test(text) ? "PRODUCT_KNOWLEDGE"
        : /售后|安装|服务/.test(text) ? "SERVICE_KNOWLEDGE"
          : /如何|怎么|为什么|是否/.test(text) ? "FAQ" : null;
  if (!type) return null;
  const filtered = privacyFilter(text, privateNames);
  if (!filtered.content || filtered.content.length < 8) return null;
  return {
    candidateType: type,
    title: filtered.content.slice(0, 36),
    content: filtered.content.slice(0, 500),
    suggestedTags: unique([type === "PROCESS_SOP" ? "流程" : "会话提炼", type.toLowerCase()]),
    confidence: 0.76,
    privacyChecked: filtered.privacyChecked,
    duplicateKey: stableKey(`${type}:${filtered.content}`)
  };
}

export class ConversationAnalysisService {
  analyze(input: { conversationType: ConversationType; messages: AnalysisMessage[]; customerName?: string; customerEnterprise?: string }): ConversationAnalysis {
    if (!CONVERSATION_TYPES.includes(input.conversationType) || input.messages.length < 1 || input.messages.length > 50) throw new Error("会话分析输入无效");
    const items = sentences(input.messages);
    const inbound = input.messages.filter(message => message.direction === "INBOUND");
    const latest = [...input.messages].sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt)).at(-1);
    const topics = unique(items.filter(item => /价格|报价|交期|样品|图纸|合同|产品|售后|设计|付款/.test(item.content)).map(item => item.content.slice(0, 60)));
    const needs = unique(items.filter(item => /需要|需求|希望|想要|请.{0,4}(?:提供|确认|发送)/.test(item.content)).map(item => item.content));
    const objections = unique(items.filter(item => /太贵|价格高|顾虑|担心|异议|不确定|比较/.test(item.content)).map(item => item.content));
    const decisions = unique(items.filter(item => /决定|确认采用|确定|达成一致|就按|通过/.test(item.content)).map(item => item.content));
    const risks = unique(items.filter(item => /风险|延期|投诉|不满|出问题|无法|来不及|取消/.test(item.content)).map(item => item.content));
    const opportunities = unique(items.filter(item => /下单|采购|成交|合作|签约|预算已批|老板同意/.test(item.content)).map(item => item.content));
    const commitments = items.filter(item => /(?:明天|后天|今天|周五|下周).{0,30}(?:报价|寄样|确认|补|发送|回复|核对|约|提供)|(?:我|我们|设计师|财务|销售).{0,12}(?:会|来|负责|确认|核对|核一下)/.test(item.content)).slice(0, 10).map(item => ({
      taskTitle: item.content.slice(0, 120),
      assignee: /设计师/.test(item.content) ? "设计师" : /财务/.test(item.content) ? "财务" : item.direction === "OUTBOUND" || item.direction === "INTERNAL" ? "当前责任人" : "客户",
      dueAt: relativeDueAt(item.content, item.sentAt),
      sourceMessageRef: item.messageRef,
      status: "PENDING" as const,
      confidence: 0.84
    }));
    const names = [input.customerName || "", input.customerEnterprise || ""];
    const classified = items.map(item => ({ item, memory: memoryFor(item.content, item.messageRef, names) }));
    const memories = unique(classified.map(({ memory }) => JSON.stringify(memory)).filter(value => value !== "null")).map(value => JSON.parse(value) as MemoryCandidate);
    const knowledge = unique(classified.map(({ item, memory }) => JSON.stringify(knowledgeFor(item.content, names, input.conversationType !== "INTERNAL_GROUP" && Boolean(memory)))).filter(value => value !== "null")).map(value => JSON.parse(value) as KnowledgeCandidateDraft);
    const nextActions = unique(commitments.map(item => item.taskTitle).concat(needs.length ? [`确认并推进：${needs[0]}`] : []));
    const importantFacts = unique([...needs, ...decisions, ...risks, ...opportunities], 10);
    const summaryParts = unique([...topics.slice(0, 3), ...decisions.slice(0, 2), ...risks.slice(0, 2)], 7);
    return {
      conversationType: input.conversationType,
      summary: summaryParts.length ? summaryParts.join("；") : `本次产生 ${items.length} 条有效会话信息，待人工确认经营动作。`,
      topics,
      needs,
      objections,
      decisions,
      commitments,
      risks,
      opportunities,
      nextActions,
      importantFacts,
      memoryCandidates: input.conversationType === "CUSTOMER_SINGLE" ? memories : [],
      knowledgeCandidates: knowledge,
      replyRequired: Boolean(latest && latest.direction === "INBOUND" && inbound.length),
      fingerprint: stableKey(input.messages.map(item => `${item.messageRef}:${item.direction}:${item.content}`).join("|"))
    };
  }
}

export function deriveReplyStatus(input: { latestCustomerMessageAt?: Date | null; latestStaffReplyAt?: Date | null; replyRequired?: boolean; now?: Date; dueMinutes?: number }) {
  if (!input.latestCustomerMessageAt) return { status: "NO_REPLY_REQUIRED" as const, waitingMinutes: 0, overdue: false, urgency: "NORMAL" as const };
  if (input.latestStaffReplyAt && input.latestStaffReplyAt >= input.latestCustomerMessageAt) return { status: "REPLIED" as const, waitingMinutes: 0, overdue: false, urgency: "NORMAL" as const };
  if (!input.replyRequired) return { status: "NO_REPLY_REQUIRED" as const, waitingMinutes: 0, overdue: false, urgency: "NORMAL" as const };
  const waitingMinutes = Math.max(0, Math.floor(((input.now ?? new Date()).getTime() - input.latestCustomerMessageAt.getTime()) / 60_000));
  const overdue = waitingMinutes >= (input.dueMinutes ?? 120);
  return { status: overdue ? "OVERDUE" as const : "WAITING_REPLY" as const, waitingMinutes, overdue, urgency: waitingMinutes > 1440 ? "CRITICAL" as const : waitingMinutes >= 120 ? "OVERDUE" as const : waitingMinutes >= 30 ? "WAITING" as const : "NORMAL" as const };
}
