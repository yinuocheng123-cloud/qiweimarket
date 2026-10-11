import type { AdvisorAnalysis, SalesIntent } from "@/lib/types";

export const SMART_REPLY_CAPABILITY = {
  autoChatReadStatus: "MANUAL_INPUT",
  wecomChatReadBlocker: "若企业尚未开通 DataZone 权限，官方接口会返回 48002 并停止读取。",
  manualPasteRequired: false,
  sendMode: "SAFE_COPY",
  confirmRequired: true,
  autoSend: false
} as const;

const intentLabels: Partial<Record<SalesIntent, string>> = {
  discount_request: "优惠条件",
  price_objection: "价格与价值异议",
  comparison: "产品差异与比较",
  self_supply_comparison: "供料方案比较",
  quality_concern: "品质稳定性",
  color_acceptance: "颜色验收",
  color_consistency: "批次色差",
  stability_concern: "稳定性顾虑",
  delivery_question: "交期安排",
  urgency: "紧急交付",
  case_request: "案例依据",
  service_complaint: "服务问题",
  negative_feedback: "负面反馈",
  material_knowledge_question: "产品与材料知识",
  enterprise_profile_question: "企业能力",
  commitment_concern: "承诺可信度",
  trust_concern: "信任顾虑",
  deferral: "继续考虑",
  browsing: "初步了解",
  quote_request: "报价需求",
  sample_request: "样品需求",
  material_request: "资料需求",
  product_material_question: "产品差异",
  meeting_invitation: "推进沟通",
  decision_maker: "决策人确认",
  budget_concern: "预算顾虑",
  milestone: "推进节点",
  ordinary_inquiry: "一般咨询",
  procurement_cooperation: "采购合作",
  distribution_cooperation: "经销合作",
  strategic_cooperation: "战略合作"
};

function compact(value: string | undefined, limit: number) {
  const normalized = (value || "").replace(/\s+/g, " ").replace(/[。；;]+$/g, "").trim();
  return normalized.length > limit ? `${normalized.slice(0, limit)}…` : normalized;
}

export function smartReplyIntentLabel(analysis: AdvisorAnalysis) {
  const intent = analysis.primaryIntent || analysis.detectedIntents?.[0];
  if (intent && intentLabels[intent]) return intentLabels[intent];
  if (analysis.semanticSignals?.genericFallbackTriggered) return "信息不足，需澄清";
  return "继续沟通";
}

export function smartReplyJudgment(analysis: AdvisorAnalysis) {
  const intent = smartReplyIntentLabel(analysis);
  const need = compact(analysis.realNeed || analysis.customerState, 56);
  if (analysis.semanticSignals?.genericFallbackTriggered || analysis.understanding?.needDecision === "CLARIFY") {
    return `客户表达较简短，当前先围绕“${intent}”澄清关键条件，不推测未说明的意图。`;
  }
  return need ? `客户当前主要关注“${intent}”，本轮重点是${need}。` : `客户当前主要关注“${intent}”，建议先确认具体条件再推进下一步。`;
}

function stageReplySuffix(stage: string) {
  const normalized = stage.toLowerCase();
  if (/new|connect|discovery|first|初次|认识|了解/.test(normalized)) return "如果方便，我们先把本次重点和使用场景对齐。";
  if (/risk|stalled|hesitation|objection|犹豫|风险|停滞|异议/.test(normalized)) return "这次先把当前顾虑和未决条件核清，再决定下一步。";
  return "为了回答得更准确，建议再确认具体使用场景和本次重点。";
}

export function applySmartReplyStageContext(analysis: AdvisorAnalysis, stage: string) {
  const needsStageBridge = Boolean(
    analysis.semanticSignals?.genericFallbackTriggered
    || analysis.semanticSignals?.deferralIntent
    || analysis.semanticSignals?.decisionPending
    || analysis.understanding?.needDecision === "CLARIFY"
  );
  if (!needsStageBridge) return analysis;
  const suffix = stageReplySuffix(stage);
  const standard = `${analysis.replies.standard}${suffix}`;
  return { ...analysis, recommendedReply: standard, replies: { ...analysis.replies, standard } };
}

export function smartReplyCustomerContext(customer: {
  stage: string;
  coreNeed: string;
  obstacle: string;
  stakeholderRead: string;
  lastCommunication: string;
  risk: string;
  opportunity: string;
  nextAction: string;
  currentStage?: { label?: string | null } | null;
}) {
  return {
    stage: customer.currentStage?.label || customer.stage,
    coreNeed: customer.coreNeed,
    obstacle: customer.obstacle,
    stakeholderRead: customer.stakeholderRead,
    lastCommunication: customer.lastCommunication,
    risk: customer.risk,
    opportunity: customer.opportunity,
    nextAction: customer.nextAction
  };
}

export function isSmartReplyProviderFailure(error: unknown) {
  return error instanceof Error && error.message === "客户判断暂时无法完成，请稍后再试；当前客户资料和跟进记录没有被修改。";
}

const safeFallbackReasons = new Set(["PROVIDER_NOT_CONFIGURED", "PROVIDER_TIMEOUT", "PROVIDER_UNAVAILABLE", "FAST_RESPONSE_GUARD_BLOCKED", "FAST_RESPONSE_UNAVAILABLE"]);

export function smartReplyProviderFailureReason(error: unknown) {
  if (!isSmartReplyProviderFailure(error)) return "";
  const cause = error instanceof Error ? error.cause : undefined;
  return typeof cause === "string" && (safeFallbackReasons.has(cause) || /^FAST_RESPONSE_GUARD_[A-Z_]+$/.test(cause)) ? cause : "PROVIDER_UNAVAILABLE";
}
