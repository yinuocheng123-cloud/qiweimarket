import { prisma } from "@/lib/prisma";

export type TodayPriority = "立即处理" | "今天处理" | "可以随后处理" | "建议关注";

export type TodayBattleCustomer = {
  customerId: string;
  businessPackId: string;
  name: string;
  stageLabel: string;
  priority: TodayPriority;
  reason: string;
  currentIssue: string;
  riskOpportunity: string;
  todayAction: string;
  nextFollowUpAt: string;
  latestActivityAt: string;
  adviceState: "adopted" | "completed" | "none";
};

export type TodayBattleResult = {
  generatedAt: string;
  customers: TodayBattleCustomer[];
  suggestions: TodayBattleCustomer[];
  aiCallCount: 0;
};

type Candidate = {
  id: string;
  businessPackId: string;
  name: string;
  stage: string;
  coreNeed: string;
  obstacle: string;
  stakeholderRead: string;
  lastCommunication: string;
  risk: string;
  opportunity: string;
  nextAction: string;
  nextFollowUpAt: Date | null;
  lastFollowUpAt: Date | null;
  createdAt: Date | null;
  currentStage: { value: string; label: string } | null;
  records: Array<{ nextAction: string; actionTaken: string; createdAt: Date }>;
  followupDrafts: Array<{ sourceHash?: string; status: string; fieldsJson: string; createdAt: Date; resolvedAt: Date | null }>;
};

type Ranked = TodayBattleCustomer & { tier: number; signal: number; dueAt: number };

const DAY = 86_400_000;
const HIGH_OPPORTUNITY = /明确|强烈|主动|已确认|预算|决策|成交|意向|机会|复购|报价|样品|试单|推进|积极/;
const HIGH_RISK = /高风险|严重|流失|投诉|停滞|延期|竞品|价格|决策人|失联|拒绝|卡点|异议|风险/;
const EMPTY_SIGNAL = /^(?:无|暂无|待明确|待补充|尚未明确|未填写|-)$/;

function meaningful(value: string) {
  const normalized = value.trim();
  return normalized && !EMPTY_SIGNAL.test(normalized) ? normalized : "";
}

function shanghaiDayBounds(now: Date) {
  const shifted = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const start = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - 8 * 60 * 60 * 1000;
  return { start, end: start + DAY - 1 };
}

function latestActivity(candidate: Candidate) {
  return Math.max(
    candidate.lastFollowUpAt?.getTime() ?? 0,
    candidate.records[0]?.createdAt.getTime() ?? 0,
    candidate.createdAt?.getTime() ?? 0
  );
}

function activeAdvice(candidate: Candidate) {
  const draft = candidate.followupDrafts[0];
  if (!draft) return { state: "none" as const, action: "" };
  try {
    const fields = JSON.parse(draft.fieldsJson) as { schemaVersion?: string; source?: string; priorityAction?: string; nextAction?: string };
    const conversationAction = draft.sourceHash?.startsWith("conversation:");
    if (!conversationAction && (fields.schemaVersion !== "marketclaw.customer.advice_cycle.v1" || fields.source !== "customer_active_advice")) {
      return { state: "none" as const, action: "" };
    }
    return {
      state: draft.status === "pending" ? "adopted" as const : "completed" as const,
      action: meaningful(fields.priorityAction || "") || meaningful(fields.nextAction || "")
    };
  } catch {
    return { state: "none" as const, action: "" };
  }
}

function rankCandidate(candidate: Candidate, now: Date): Ranked {
  const { start, end } = shanghaiDayBounds(now);
  const dueAt = candidate.nextFollowUpAt?.getTime() ?? Number.POSITIVE_INFINITY;
  const activityAt = latestActivity(candidate);
  const inactiveDays = activityAt ? Math.max(0, Math.floor((now.getTime() - activityAt) / DAY)) : 999;
  const opportunity = meaningful(candidate.opportunity);
  const risk = meaningful(candidate.risk);
  const obstacle = meaningful(candidate.obstacle);
  const stakeholder = meaningful(candidate.stakeholderRead);
  const highOpportunity = Boolean(opportunity && (HIGH_OPPORTUNITY.test(opportunity) || /成交|签约|复购|决策|报价/.test(`${candidate.stage} ${candidate.currentStage?.value || ""} ${candidate.currentStage?.label || ""}`)));
  const highRisk = Boolean((risk && HIGH_RISK.test(risk)) || candidate.stage === "risk_or_stalled" || /未触达|未确认|找不到/.test(stakeholder));
  const advice = activeAdvice(candidate);
  let tier = 5;
  let priority: TodayPriority = "可以随后处理";
  let reason = "已有下一步计划，可按安排继续推进";
  let signal = 0;

  if (dueAt < start) {
    const overdueDays = Math.max(1, Math.ceil((start - dueAt) / DAY));
    tier = 1; priority = "立即处理"; signal = 100 - overdueDays;
    reason = `下一步动作已逾期 ${overdueDays} 天`;
  } else if (dueAt <= end) {
    tier = 1; priority = "立即处理"; signal = 110;
    reason = "今天已有计划跟进";
  } else if (highOpportunity && inactiveDays >= 5) {
    tier = 2; priority = "今天处理"; signal = 90 + Math.min(inactiveDays, 20);
    reason = `客户机会明确，但 ${inactiveDays} 天没有有效推进`;
  } else if (highRisk) {
    tier = 3; priority = "今天处理"; signal = 80 + Math.min(inactiveDays, 20);
    reason = candidate.stage === "risk_or_stalled" ? "客户处于风险或停滞阶段，需要处理当前障碍" : "当前风险或关键关系尚未处理";
  } else if (opportunity && inactiveDays >= 14) {
    tier = 4; priority = "今天处理"; signal = 70 + Math.min(inactiveDays, 30);
    reason = `客户已 ${inactiveDays} 天没有有效沟通，仍存在推进机会`;
  }

  const latestRecord = candidate.records[0];
  const todayAction = advice.state === "adopted"
    ? advice.action
    : meaningful(candidate.nextAction) || meaningful(latestRecord?.nextAction || "") || "补齐客户当前情况并明确下一步";
  const currentIssue = obstacle || meaningful(candidate.coreNeed) || meaningful(candidate.lastCommunication) || "当前主要问题待补充";
  const riskOpportunity = [risk ? `风险：${risk}` : "", opportunity ? `机会：${opportunity}` : ""].filter(Boolean).join("；") || "风险与机会待补充";

  return {
    customerId: candidate.id,
    businessPackId: candidate.businessPackId,
    name: candidate.name,
    stageLabel: candidate.currentStage?.label || candidate.stage || "阶段待确认",
    priority,
    reason,
    currentIssue,
    riskOpportunity,
    todayAction,
    nextFollowUpAt: candidate.nextFollowUpAt?.toISOString() ?? "",
    latestActivityAt: activityAt ? new Date(activityAt).toISOString() : "",
    adviceState: advice.state,
    tier,
    signal,
    dueAt
  };
}

export function buildTodayBattle(candidates: Candidate[], now = new Date()): TodayBattleResult {
  const ranked = candidates.map(candidate => rankCandidate(candidate, now)).sort((left, right) =>
    left.tier - right.tier || left.dueAt - right.dueAt || right.signal - left.signal || left.name.localeCompare(right.name, "zh-CN")
  );
  const required = ranked.filter(item => item.tier < 5);
  const selected = required.length ? [...required, ...ranked.filter(item => item.tier === 5)].slice(0, 10) : [];
  if (selected.length && selected.length < 5) selected.push(...ranked.filter(item => item.tier === 5 && !selected.includes(item)).slice(0, 5 - selected.length));
  const suggestions = required.length ? [] : ranked.slice(0, 3).map(item => ({ ...item, priority: "建议关注" as const }));
  return {
    generatedAt: now.toISOString(),
    customers: selected.map(({ tier: _tier, signal: _signal, dueAt: _dueAt, ...item }) => item),
    suggestions: suggestions.map(({ tier: _tier, signal: _signal, dueAt: _dueAt, ...item }) => item),
    aiCallCount: 0
  };
}

export async function readTodayBattle(enterpriseId: string, now = new Date()) {
  const candidates = await prisma.customer.findMany({
    where: {
      enterpriseId,
      NOT: { source: { startsWith: "internal_acceptance" } },
      businessPack: { enabled: true },
    },
    orderBy: [{ nextFollowUpAt: "asc" }, { lastFollowUpAt: "asc" }, { name: "asc" }],
    take: 100,
    select: {
      id: true, businessPackId: true, name: true, stage: true, coreNeed: true, obstacle: true,
      stakeholderRead: true, lastCommunication: true, risk: true, opportunity: true, nextAction: true,
      nextFollowUpAt: true, lastFollowUpAt: true, createdAt: true,
      currentStage: { select: { value: true, label: true } },
      records: { orderBy: { createdAt: "desc" }, take: 1, select: { nextAction: true, actionTaken: true, createdAt: true } },
      followupDrafts: {
        where: { OR: [{ sourceHash: { startsWith: "customer-advice:" } }, { sourceHash: { startsWith: "conversation:" } }], status: { in: ["pending", "confirmed"] } },
        orderBy: { createdAt: "desc" }, take: 1,
        select: { sourceHash: true, status: true, fieldsJson: true, createdAt: true, resolvedAt: true }
      }
    }
  });
  return buildTodayBattle(candidates, now);
}
