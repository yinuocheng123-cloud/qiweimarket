import type { AdvisorAnalysis } from "@/lib/types";

export type SalesTab = "reply" | "advisor" | "arsenal" | "followup";
export type ContextStatus = "MATCHED" | "NEW_CUSTOMER" | "NO_CURRENT_CUSTOMER";
export type FollowupFields = { summary: string; project: string; requirements: string; quantities: string; budget: string; timing: string; commitments: string; objections: string; stakeholders: string; decisions: string; nextAction: string };
export const FOLLOWUP_LABELS: Record<keyof FollowupFields, string> = {
  summary: "沟通摘要", project: "项目 / 地点", requirements: "需求 / 产品 / 规格", quantities: "数量 / 规模",
  budget: "金额 / 预算", timing: "采购 / 交付时间", commitments: "承诺事项", objections: "异议 / 关注点", stakeholders: "关键人物", decisions: "决策信息", nextAction: "下一步"
};
export const SALES_TABS: Array<{ id: SalesTab; label: string }> = [
  { id: "reply", label: "智能回复" }, { id: "advisor", label: "参谋部" },
  { id: "arsenal", label: "武器库" }, { id: "followup", label: "跟进记录" }
];

// Extract only source spans. These are proposals, never established facts until confirmed.
export function proposeFollowup(source: string): FollowupFields {
  const sentences = source.split(/[。；\n]/).map(value => value.trim()).filter(Boolean);
  const matching = (pattern: RegExp) => sentences.filter(value => pattern.test(value)).join("；").slice(0, 1500);
  return {
    summary: source.trim().slice(0, 1500),
    project: matching(/项目|工地|地址|地点|位于|小区/),
    requirements: matching(/需要|需求|想要|采购|产品|品类|规格|材质|尺寸|要求/),
    quantities: matching(/\d+\s*(?:\+|多|余)?\s*(?:户|套|件|个|平方米|平米|方|吨|米|箱|批)/),
    budget: matching(/预算|报价|金额|价格|[\d.]+\s*(?:万元|元|万块)/),
    timing: matching(/明天|后天|下周|下月|月底|年底|交付|交期|采购时间|\d+月|\d+日/),
    commitments: matching(/承诺|答应|保证|确认提供|会发|会给|我们负责|客户负责/),
    objections: matching(/太贵|担心|不接受|不同意|异议|顾虑|质量|色差|延期/),
    stakeholders: matching(/负责人|经理|老板|采购员|设计师|决策人|总监/),
    decisions: matching(/决定|拍板|审批|决策|选定|确定采用/),
    nextAction: matching(/下一步|明天.*(?:报价|跟进|联系)|下次.*(?:联系|沟通)|安排.*(?:寄样|拜访)/)
  };
}

export function validateFollowupFields(value: unknown): FollowupFields {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_FIELDS");
  const input = value as Record<string, unknown>;
  const fields = Object.fromEntries(Object.keys(FOLLOWUP_LABELS).map(key => {
    if (typeof input[key] !== "string" || input[key].length > 1500) throw new Error("INVALID_FIELDS");
    return [key, input[key].trim()];
  })) as FollowupFields;
  if (!fields.summary) throw new Error("INVALID_FIELDS");
  return fields;
}

export function confirmedText(fields: FollowupFields) {
  return Object.entries(fields).filter(([, value]) => value).map(([key, value]) => `${FOLLOWUP_LABELS[key as keyof FollowupFields]}：${value}`).join("\n");
}

export function emptyFollowupAnalysis(fields: FollowupFields): AdvisorAnalysis {
  return {
    summary: fields.summary, customerState: "销售已确认", realNeed: fields.requirements,
    relationshipRead: "", cooperationStage: "", possibility: "", risks: [], strategy: "",
    recommendedReply: "", replies: { short: "", standard: "", detailed: "" },
    recommendedAction: fields.nextAction, recommendedArsenalIds: []
  };
}

// Monotonically increasing revisions reject old A results after A→B→A as well as A→B.
export class ContextRevision {
  private revision = 0;
  advance() { return ++this.revision; }
  current(revision: number) { return revision === this.revision; }
}
