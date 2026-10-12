import type { ProductionLLMProvider } from "@/lib/ai/production-llm-provider";
import { configuredProductionLLMProvider } from "@/lib/ai/configured-production-llm-provider";
import { proposeFollowup } from "@/lib/sales/conversation";

export type FollowupDraft = {
  summary: string;
  customerConcern: string;
  result: string;
  actionTaken: string;
  suggestedStageId: string;
  nextAction: string;
  followUpAt: string;
  pendingFacts: string;
  mode: "ai" | "manual_fallback";
  provider: string;
  model: string;
};

type Stage = { id: string; label: string };
type ProviderDraft = Omit<FollowupDraft, "mode" | "provider" | "model">;

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "customerConcern", "result", "actionTaken", "suggestedStageId", "nextAction", "followUpAt", "pendingFacts"],
  properties: {
    summary: { type: "string" }, customerConcern: { type: "string" }, result: { type: "string" }, actionTaken: { type: "string" },
    suggestedStageId: { type: "string" }, nextAction: { type: "string" }, followUpAt: { type: "string" }, pendingFacts: { type: "string" }
  }
} as const;

function bounded(value: unknown, maximum = 1500) { return typeof value === "string" ? value.trim().slice(0, maximum) : ""; }

function unsupportedCompletedAction(source: string, action: string) {
  return ["已发送", "已确认", "已报价", "已签约", "已收款"].some(term => action.includes(term) && !source.includes(term));
}

function fallback(source: string, currentStageId: string): FollowupDraft {
  const extracted = proposeFollowup(source);
  const sentences = source.split(/[。；\n]/).map(value => value.trim()).filter(Boolean);
  const concern = sentences.filter(value => /问|关注|希望|需要|等级|交期|价格|样/.test(value)).join("；").slice(0, 1500);
  const result = sentences.filter(value => /希望|决定|确定|接受|暂不|考虑/.test(value)).join("；").slice(0, 1500);
  const actionTaken = sentences.filter(value => /我(?:已经|已)|我们(?:已经|已)|已记录|已解释|已提供/.test(value)).join("；").slice(0, 1500);
  const nextAction = extracted.nextAction || (/下周.*拿样|拿样/.test(source) ? "在下周前确认样品规格、数量和交接时间" : "确认客户下一步所需资料与具体时间");
  return { summary: source, customerConcern: concern, result, actionTaken, suggestedStageId: currentStageId, nextAction, followUpAt: "", pendingFacts: "具体时间、数量及责任人待销售确认", mode: "manual_fallback", provider: "", model: "" };
}

function validate(output: unknown, source: string, stages: Stage[], currentStageId: string): ProviderDraft | null {
  if (!output || typeof output !== "object" || Array.isArray(output)) return null;
  const value = output as Record<string, unknown>;
  const draft: ProviderDraft = {
    summary: bounded(value.summary), customerConcern: bounded(value.customerConcern), result: bounded(value.result), actionTaken: bounded(value.actionTaken),
    suggestedStageId: bounded(value.suggestedStageId, 128), nextAction: bounded(value.nextAction, 2000), followUpAt: bounded(value.followUpAt, 80), pendingFacts: bounded(value.pendingFacts)
  };
  if (!draft.summary || !draft.nextAction) return null;
  if (draft.suggestedStageId && !stages.some(stage => stage.id === draft.suggestedStageId)) draft.suggestedStageId = currentStageId;
  if (draft.followUpAt && Number.isNaN(new Date(draft.followUpAt).getTime())) draft.followUpAt = "";
  if (unsupportedCompletedAction(source, draft.actionTaken)) draft.actionTaken = "";
  return draft;
}

export async function organizeFollowupDraft(input: { sourceText: string; customer: { name: string; currentStageId: string; nextAction: string }; stages: Stage[]; provider?: ProductionLLMProvider }) {
  const provider = input.provider ?? configuredProductionLLMProvider();
  if (!provider?.capabilities().structuredOutput) return fallback(input.sourceText, input.customer.currentStageId);
  try {
    const result = await provider.invokeStructured<ProviderDraft>({
      operation: "FOLLOWUP_DRAFT",
      schemaName: "marketclaw_followup_draft",
      schemaVersion: "marketclaw.followup.draft.v1",
      jsonSchema: schema,
      systemContract: [
        "把销售提供的沟通原文整理成简洁、可编辑的中文跟进草稿，只返回 JSON。",
        "不得把建议、推测或未来动作写成已经发生的事实。只有原文明示时，actionTaken 才能写已发送、已确认、已报价等完成动作。",
        "建议阶段只能使用提供的 stage id；不确定时保持 currentStageId。下一步必须具体可执行。followUpAt 仅在原文有时间线索时给出 ISO 8601，否则为空。"
      ],
      input: { sourceText: input.sourceText, customer: input.customer, stages: input.stages },
      temperature: 0,
      maximumOutputTokens: 900
    });
    if (result.status !== "success") return fallback(input.sourceText, input.customer.currentStageId);
    const draft = validate(result.output, input.sourceText, input.stages, input.customer.currentStageId);
    return draft ? { ...draft, mode: "ai" as const, provider: provider.providerName, model: provider.modelId } : fallback(input.sourceText, input.customer.currentStageId);
  } catch {
    return fallback(input.sourceText, input.customer.currentStageId);
  }
}
