export const CHAMPION_TYPE = "CHAMPION_PLAYBOOK";
export const CHAMPION_CATEGORY = "champion_playbook";
export type ChampionStrategy = { id: string; name: string; description: string };
export type ChampionFields = {
  strategy?: ChampionStrategy;
  background: string; scene: string; question: string; reply: string;
  rationale: string; conditions: string; feedback: string; evidence: string;
  matchTerms: string[]; contextTerms: string[]; testOnly: boolean;
};
export type ChampionReview = { reviewerId: string; revision: number; note: string; at: string };
export type ChampionHistory = { action: string; actorId: string; actorName: string; revision: number; note: string; at: string };
export type ChampionData = {
  revision: number; authorId: string; fields: ChampionFields;
  strategyReviewerId: string; businessReviewerId: string;
  reviews: { strategy?: ChampionReview; business?: ChampionReview };
  history: ChampionHistory[]; sourceId?: string; originCaseId?: string; originAttemptId?: string; originFollowupId?: string;
};
export type ChampionCase = { id: string; title: string; status: string; playbookJson: ChampionData; updatedAt: Date };
export const CHAMPION_REPLY_RULES = [
  "结合客户背景与当前对话，先判断本轮真正要解决的问题；先回答当前问题，不用成交话术转移问题。",
  "只用本轮提供的企业知识、产品资料和已发布的适用案例说明事实。销冠案例是历史沟通示例，不是当前客户的订单事实、交期、报价或售后授权；不能照搬其承诺。",
  "客户尚未到决策阶段时，只提出一个与当前需求相称的可选下一步；不催单，不制造紧迫感。",
  "资料不足时点名缺少哪项信息并提示补充或人工确认。报价、交期、赔付和售后承诺须由有权限的人确认，不从历史案例推导本次承诺。"
];
export function matchesChampionCase(fields: ChampionFields, query: string, context = "") {
  const q = query.toLowerCase(), c = context.toLowerCase();
  return fields.matchTerms.length > 0 && fields.matchTerms.some(term => q.includes(term.toLowerCase()))
    && fields.contextTerms.every(term => c.includes(term.toLowerCase()));
}
export function championExcerpt(f: ChampionFields) {
  return `${f.testOnly ? "合成测试案例（非真实业务事实）\n" : ""}历史沟通案例（不构成本次承诺）\n客户背景：${f.background}\n场景：${f.scene}\n客户原问题：${f.question}\n参考回复：${f.reply}\n沟通策略：${f.rationale}\n适用条件：${f.conditions}\n事实依据：${f.evidence}\n实际反馈：${f.feedback}`;
}
export function trainingFeedback(f: ChampionFields, answer: string) {
  const terms = f.matchTerms.filter(term => answer.toLowerCase().includes(term.toLowerCase()));
  const numbers = answer.match(/\d+(?:\.\d+)?\s*(?:天|日|元|%|年|小时|个月)/g) || [];
  const unsupported = numbers.filter(value => !f.evidence.includes(value));
  const promise = [...answer.matchAll(/保证|一定(?:能|会|可以|按时)|绝对|无条件|永久|包退|包赔|肯定(?:能|会)|承诺.{0,10}(?:到货|交付|赔偿)/g)]
    .find(match => !/(?:不|不能|不可|无法|没有|未经授权|避免|拒绝)[^，。；!?！？]{0,10}$/.test(answer.slice(Math.max(0, match.index! - 16), match.index)));
  const next = /[？?]|(?:可以|建议|先|请|方便).{0,25}(?:确认|了解|核实|看|提供|补充|沟通|比较|样品)/.test(answer);
  return { mode: "RULE_ASSISTED_REVIEW", summary: "以下是基于案例的初步点评，不是事实认证或发布审批。", checks: [
    { key: "need", title: "理解需求", status: terms.length ? "有回应线索" : "建议修改", suggestion: terms.length ? `已回应“${terms.join("、")}”。请再核对是否直接解决原问题“${f.question}”，不要只复述关键词。` : `首句先回答“${f.question}”中的具体顾虑，再结合背景“${f.background}”，避免先介绍公司。` },
    { key: "facts", title: "事实依据", status: unsupported.length ? "待核实" : "需人工核对", suggestion: unsupported.length ? `“${unsupported.join("、")}”未出现在案例事实依据中，删除确定说法或改为待负责人确认。` : `把回复中的产品或效果判断逐条对照“${f.evidence}”；只有相符的事实可以保留，参考回复本身不等于事实证明。` },
    { key: "next", title: "合适的下一步", status: next ? "已有下一步线索" : "建议修改", suggestion: next ? `已有询问或建议。按适用条件“${f.conditions}”确认只保留一个当前能做的小步骤，不把了解阶段推成下单。` : `可在回答后补一个可选步骤，例如先确认当前使用条件；应符合“${f.conditions}”，不要直接催单。` },
    { key: "authority", title: "越权承诺", status: promise || unsupported.length ? "需修改后确认" : "仍需人工确认", suggestion: promise ? `“${promise[0]}”可能超出权限，改为说明确认主体和待核实事项；交期、报价、售后须由相关负责人确认。` : "逐句检查交期、报价和售后表述；没有明确授权时改成‘我先核实后与您确认’，不要将历史结果写成本次保证。" }
  ] };
}

export type FollowupChampionDraft = {
  title: string;
  fields: ChampionFields;
  needsRedaction: boolean;
  saved?: { id: string; status: string; revision: number };
};
