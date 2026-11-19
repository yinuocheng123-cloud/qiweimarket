import type { Prisma } from "@prisma/client";
import { privacyFilter } from "@/lib/conversation-analysis";
import { reportFilters, type ReportActor } from "@/lib/customer-report-contract";
import { followupWhere } from "@/lib/followup-report";
import { SalesFlowError } from "@/lib/sales/api-error";
import type { ChampionFields, FollowupChampionDraft } from "@/lib/knowledge/champion-contract";

const labels = {
  question: ["客户", "客户问", "客户提问", "客户原问题", "客户问题", "客户问了什么"],
  reply: ["销售", "销售答", "销售回复", "销售实际回复", "销售实际怎么回", "实际回复", "我回复", "我实际回复"],
  scene: ["场景", "沟通场景"],
  evidence: ["事实依据", "业务事实依据"],
  conditions: ["承诺边界", "适用条件", "适用条件与承诺边界"],
  feedback: ["实际反馈", "客户实际反馈"],
  rationale: ["为什么这样回", "沟通策略"],
  background: ["客户背景", "沟通背景"],
} satisfies Partial<Record<keyof ChampionFields, string[]>>;

type NoteField = keyof typeof labels;
const heading = /^\s*(?:[-*]\s+)?(?:\*\*)?([^:：\n]{1,22}?)(?:\*\*)?\s*[:：]\s*(?:\*\*)?\s*/;
const wordSegmenter = new Intl.Segmenter("zh", { granularity: "word" });
const genericWords = new Set(["可以", "是否", "怎么", "什么", "一下", "我们", "你们", "这个", "请问", "客户", "信息", "有没有", "想要", "看看"]);

export function unresolvedFollowupFact(value: string) {
  return !value.trim() || /^(?:待补充|待核实|待确认|未核实|未填写|未记录|未知|暂无|无)(?:[\s。；！!]*$|[：:])/u.test(value.trim());
}

export function missingActualFollowupReply(value: string) {
  return !value.trim() || /^(?:未实际回复|未回复|尚未回复|未发送|没有回复|暂无回复|无实际回复|未记录|待补充|建议回复|拟回复|AI\s*(?:生成|建议))/iu.test(value.trim());
}

export function suggestFollowupTitle(question: string) {
  return question.trim().split(/[\r\n？！。?!]/, 1)[0].slice(0, 44) || "跟进话术草稿";
}

function topic(question: string) {
  if (/小样|样品|打样|看样/u.test(question)) return "样品咨询";
  if (/报价|价格|预算/u.test(question)) return "报价咨询";
  if (/交期|排期|到货/u.test(question)) return "交期咨询";
  if (/售后|维修|安装/u.test(question)) return "服务咨询";
  return "客户咨询";
}

export function suggestFollowupTerms(question: string) {
  const words = [...wordSegmenter.segment(question.replace(/\[[^\]]+\]/gu, ""))]
    .filter(item => item.isWordLike && item.segment.length >= 2 && item.segment.length <= 40 && !genericWords.has(item.segment))
    .map(item => item.segment);
  return [...new Set(words)].slice(0, 6);
}

export function extractFollowupDraft(original: string, privateNames: string[]): FollowupChampionDraft {
  const written: Partial<Record<NoteField, string>> = {};
  let field: NoteField | undefined;
  for (const part of original.split(/\r?\n|[；;](?=\s*[^:：\n；;]{1,22}[:：])/u)) {
    const marker = part.match(heading);
    if (marker) {
      field = (Object.keys(labels) as NoteField[]).find(key => labels[key].includes(marker[1].trim()));
      if (field) written[field] = [written[field], part.slice(marker[0].length).trim()].filter(Boolean).join("\n");
    } else if (field && field !== "reply" && part.trim()) {
      written[field] = [written[field], part.trim()].filter(Boolean).join("\n");
    }
  }

  // The persisted finalReply field can contain generated or copied suggestions. Only
  // explicitly attributed text in the source notes is eligible as the actual reply.
  let needsRedaction = false;
  function clean(value = "") {
    const filtered = privacyFilter(value.slice(0, 3000), privateNames);
    if (!filtered.privacyChecked) {
      needsRedaction = true;
      return "";
    }
    return filtered.content;
  }
  const unlabelledQuestion = /^\s*[^：:\n]+[？?]/u.exec(original)?.[0] || "";
  const question = clean(written.question || unlabelledQuestion);
  const replyText = clean(written.reply?.split(/(?:^|[\s，。；；])(?:AI\s*)?(?:生成建议|建议回复|拟回复)\s*[:：]/iu, 1)[0]);
  const reply = missingActualFollowupReply(replyText) ? "" : replyText;
  return {
    title: suggestFollowupTitle(question),
    fields: {
      question, reply, scene: clean(written.scene) || topic(question),
      evidence: clean(written.evidence) || "待核实", conditions: clean(written.conditions) || "待核实",
      feedback: clean(written.feedback) || "未记录", rationale: clean(written.rationale) || "待核实",
      background: clean(written.background) || "来自已脱敏的客户跟进记录",
      matchTerms: suggestFollowupTerms(question), contextTerms: [], testOnly: false,
    },
    needsRedaction,
  };
}

export async function readChampionFollowup(tx: Prisma.TransactionClient, actor: ReportActor, input: Record<string, unknown>) {
  const { customerId, recordId } = input;
  if (typeof customerId !== "string" || !customerId || customerId.length > 128 ||
      typeof recordId !== "string" || !recordId || recordId.length > 128) {
    throw new SalesFlowError("INVALID_INPUT", 400, "客户或跟进记录标识无效");
  }
  const record = await tx.battleRecord.findFirst({
    where: { id: recordId, ...followupWhere(actor, reportFilters(new URLSearchParams()), customerId) },
    select: { id: true, originalCommunication: true, operator: true, customer: { select: { name: true, contact: true } } },
  });
  if (!record) throw new SalesFlowError("FOLLOWUP_NOT_FOUND", 404, "跟进记录不存在或无权查看");
  const privateNames = [record.customer.name, record.customer.contact, record.operator];
  return { id: record.id, privateNames, draft: extractFollowupDraft(record.originalCommunication, privateNames) };
}
