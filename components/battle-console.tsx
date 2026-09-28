"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { AdvisorAnalysis, ArsenalItem, BattleRecord, BattleState, Customer, ReplyMode, SalesIntent } from "@/lib/types";
import { WeComChannelAdapter } from "@/components/wecom-channel-adapter";
import { ContentSupplyArsenal } from "@/components/content-supply-arsenal";
import { CustomerProfileCard } from "@/components/customer-operations/customer-profile-card";
import { CustomerManualFollowupForm } from "@/components/customer-operations/customer-manual-followup-form";
import { WorkbenchOperationsOverview } from "@/components/workbench-operations-overview";
import type { TodayBattleResult } from "@/lib/today-battle";

const stageLabels: Record<Customer["stage"], string> = {
  new: "初步了解",
  deep_following: "持续推进",
  risk_or_stalled: "存在风险 / 推进可能停滞"
};

const modes: Array<{ id: ReplyMode; label: string; hint: string }> = [
  { id: "short", label: "简短", hint: "简洁回应，快速推进" },
  { id: "standard", label: "标准", hint: "回应 · 关键问题 · 推进动作" },
  { id: "detailed", label: "详细", hint: "补充细节，不含内部分析" }
];

type AdvisorGenerationState = "idle" | "dirty" | "loading" | "success" | "error";

const advisorGenerationMessages: Record<AdvisorGenerationState, string> = {
  idle: "当前内容尚未生成。点击生成后，系统才会开始分析。",
  dirty: "新内容尚未生成。请点击“生成客户判断和推荐回复”。",
  loading: "正在核对客户信息并生成回复，请勿重复提交……",
  success: "建议回复已生成。本次分析已自动记录。",
  error: "生成失败，请重试。当前客户数据和跟进记录未被修改。"
};

function SidebarWorkbenchHeader({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <header className="sidebar-workbench-header">
    <div>
      <p className="eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      <p className="sidebar-workbench-description">{description}</p>
    </div>
  </header>;
}

function normalizeReplyMessage(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function fingerprintReplyMessage(value: string) {
  let hash = 2166136261;
  for (const character of normalizeReplyMessage(value)) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function createReplyContextBase(businessPackId: string, customerId: string, messageFingerprint: string, analysisRevision: number) {
  return [businessPackId, customerId, messageFingerprint, String(analysisRevision)].map(encodeURIComponent).join(":");
}

function createReplyContextKey(contextBase: string, mode: ReplyMode) {
  return `${contextBase}:${mode}`;
}

const modules = [
  { id: "advisor", label: "参谋" },
  { id: "reply", label: "回复" },
  { id: "arsenal", label: "资料" },
  { id: "followup", label: "跟进" },
  { id: "record", label: "记录" }
];

const intentLabels: Record<SalesIntent, string> = {
  investment_concern: "投入时机与必要性",
  delay_impact: "当前是否必须启动",
  pilot_start: "小范围启动方案",
  timeline_question: "整体推进周期与节点",
  blocker_question: "主要实施卡点",
  ownership_question: "双方责任分工",
  risk_responsibility_question: "风险责任与保障边界",
  warranty_coverage_question: "质保与售后覆盖范围",
  customer_confirmation_pending: "等待客户确认",
  discount_request: "优惠与让价请求",
  price_objection: "价格异议",
  comparison: "比价/方案比较",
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

function advisorIntentLabel(intent: SalesIntent, analysis: AdvisorAnalysis) {
  if (intent === "pilot_start" && analysis.semanticSignals?.pilotScope) return `从${analysis.semanticSignals.pilotScope}小范围开始`;
  if (intent === "trust_concern" && analysis.semanticSignals?.trustConcernInferred) return "可能的信任顾虑（待确认）";
  if (intent === "decision_maker" && analysis.semanticSignals?.decisionPending) return "内部决策尚未完成";
  return intentLabels[intent];
}

function customerStageText(customer: Customer) {
  return `${stageLabels[customer.stage]} / ${customer.coreNeed}`;
}

function recordOperatorLabel(operator: string) {
  if (operator === "test-sales") return "销售测试账号";
  if (operator === "test-admin") return "管理员测试账号";
  return operator;
}

function recordTimeLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}

function materialFit(item: ArsenalItem, customer: Customer, analysis: AdvisorAnalysis | null) {
  const source = `${item.title} ${item.category} ${item.description} ${item.script}`.toLowerCase();
  const customerText = `${customer.coreNeed} ${customer.obstacle} ${customer.lastCommunication}`.toLowerCase();
  const score = ["周期", "费用", "资料", "流程", "风险", "评审", "案例", "清单"].reduce((total, keyword) => total + (source.includes(keyword) && customerText.includes(keyword) ? 1 : 0), 0);
  if (analysis?.recommendedArsenalIds.includes(item.id)) return "当前参谋推荐";
  if (score > 0) return "客户问题匹配";
  return "常用补充资料";
}

function materialCategoryLabel(category: string) {
  const labels: Record<string, string> = {
    new: "初步沟通",
    deep_following: "持续推进",
    risk_or_stalled: "风险提醒"
  };
  return labels[category] ?? category;
}

function customerStateLabel(value: string) {
  return value
    .replace(/^new[:：]\s*/, "初步了解：")
    .replace(/^deep_following[:：]\s*/, "持续推进：")
    .replace(/^risk_or_stalled[:：]\s*/, "存在风险 / 推进可能停滞：");
}

const arsenalScenarios = ["全部", "产品介绍", "客户案例", "价格解释", "品质证明", "交付保障", "异议处理", "成交工具", "活动邀约", "来源资产"] as const;
type ArsenalScenario = typeof arsenalScenarios[number];

function cleanWeaponTitle(title: string) {
  return title.replace(/\.(pdf|docx|xlsx|pptx)$/i, "");
}

function weaponScenario(item: ArsenalItem): ArsenalScenario {
  if (item.sourceAssetId) return "来源资产";
  const source = `${item.title} ${item.category} ${item.description} ${item.script}`;
  if (/价格|费用|报价|成本|投入|预算/.test(source)) return "价格解释";
  if (/案例|客户|成功|行业/.test(source)) return "客户案例";
  if (/质量|品质|能力|认可|证明|设备|方法|校准|验证/.test(source)) return "品质证明";
  if (/周期|流程|交付|排期|推进|计划/.test(source)) return "交付保障";
  if (/风险|异议|顾虑|不信任|成功率|区别|CMA/.test(source)) return "异议处理";
  if (/清单|自查|评估表|工具|资料准备/.test(source)) return "成交工具";
  if (/邀约|沟通|首次|会议|评估/.test(source)) return "活动邀约";
  return "产品介绍";
}

function weaponUseCase(item: ArsenalItem) {
  if (item.useScenario) return item.useScenario;
  if (item.sourceAssetId) return "按已批准事实与当前客户问题核对，不扩大能力或效果承诺。";
  const scenario = weaponScenario(item);
  if (scenario === "价格解释") return "客户质疑费用或投入时，用来拆清报价依据、范围和隐性工作量。";
  if (scenario === "品质证明") return "客户不确定能力基础时，用来解释人员、设备、方法和体系证据。";
  if (scenario === "交付保障") return "客户追问周期或排期时，用来说明推进步骤和影响变量。";
  if (scenario === "异议处理") return "客户犹豫、不信任或拿 CMA 对比时，用来降低理解成本。";
  if (scenario === "成交工具") return "客户愿意继续聊时，用来收集信息并推动下一步评估。";
  if (scenario === "活动邀约") return "首次沟通或邀约评估时，用来快速补齐判断信息。";
  if (scenario === "客户案例") return "客户想看同类经验时，用来建立信任和推进对话。";
  return item.description || "用于向客户解释产品价值和适用场景。";
}

function arsenalWeaponName(item: ArsenalItem) {
  return cleanWeaponTitle(item.title)
    .replace(/^CNAS/, "")
    .replace(/认可|申请|说明|资料/g, match => match === "资料" ? "" : match)
    .replace(/[_.-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim() || cleanWeaponTitle(item.title);
}

function arsenalProblemKeywords(item: ArsenalItem) {
  if (item.sourceAssetId) return ["事实核对", "授权范围", "人工确认"];
  const scenario = weaponScenario(item);
  if (scenario === "价格解释") return ["价格贵", "费用预算", "报价解释"];
  if (scenario === "品质证明") return ["品质疑虑", "能力证明", "客户不信任"];
  if (scenario === "交付保障") return ["交付周期", "急单", "流程不清"];
  if (scenario === "异议处理") return ["客户犹豫", "风险担心", "CMA 对比"];
  if (scenario === "成交工具") return ["补齐信息", "评估推进", "下一步确认"];
  if (scenario === "活动邀约") return ["首次沟通", "邀约评估", "约电话"];
  if (scenario === "客户案例") return ["要案例", "要背书", "同类客户"];
  return ["产品了解", "基础介绍", "价值说明"];
}

function arsenalUseMoment(item: ArsenalItem) {
  if (item.useScenario) return item.useScenario;
  if (item.sourceAssetId) return "当前客户的问题与已批准事实匹配，并经人工核对授权时。";
  const scenario = weaponScenario(item);
  if (scenario === "价格解释") return "客户觉得价格高、想先知道费用或拿其他方案比价时。";
  if (scenario === "品质证明") return "客户担心能力、质量、认证基础或交付可靠性时。";
  if (scenario === "交付保障") return "客户追问周期、排期、急单能不能做或流程怎么走时。";
  if (scenario === "异议处理") return "客户犹豫、不信任、担心风险或把 CNAS/CMA 混在一起问时。";
  if (scenario === "成交工具") return "客户愿意继续聊，但还缺资料、范围、决策信息或评估依据时。";
  if (scenario === "活动邀约") return "首次沟通后，需要把客户带到电话、评估或下一次具体沟通时。";
  if (scenario === "客户案例") return "客户想看同类经验、参考案例或需要增强信任时。";
  return "客户需要先理解产品/服务是什么、能解决什么问题时。";
}

function arsenalProblemSolved(item: ArsenalItem) {
  return item.description || weaponUseCase(item);
}

function arsenalHowToUse(item: ArsenalItem) {
  if (item.recommendedScript.trim()) return item.recommendedScript;
  if (item.sourceAssetId) return "在来源资产区核对原事实、证据和授权，人工确认后复制；不会自动发送。";
  const scenario = weaponScenario(item);
  if (scenario === "成交工具") return "先让客户按清单补齐关键信息，再约定评估或报价节奏。";
  if (scenario === "价格解释") return "不要直接甩文件，先点出客户比较口径，再用资料解释整单成本和范围。";
  if (scenario === "异议处理") return "先承认顾虑合理，再用资料拆成可验证事项，避免硬推成交。";
  if (scenario === "交付保障") return "先确认客户目标时间，再用资料说明哪些因素会影响周期。";
  return "先说明这是一份通用资料，再结合客户已确认的问题选择对应内容；不要把素材案例改写成当前客户事实。";
}

function compactSummary(value: string | null | undefined, length = 88) {
  const normalized = value?.replace(/\s+/g, " ").trim() ?? "";
  return normalized.length > length ? `${normalized.slice(0, length)}…` : normalized;
}

function customerIssueForMaterial(communication: string) {
  const source = compactSummary(communication, 180);
  if (/色差|颜色|开裂|质量|品质|批次|稳定/.test(source)) return "您提到产品出现色差、开裂或批次稳定性方面的问题";
  if (/交期|周期|交付|排期|排产|急单|物流/.test(source)) return "您提到交期和排期安排，希望确认可执行的交付节点";
  if (/价格|费用|成本|报价|预算|自备料|供料/.test(source)) return "您提到报价和供料方式，希望把费用范围与整单成本比较清楚";
  if (/考虑|观望|再看看|比较|评估|商量|决定|决策/.test(source)) return "您目前还在比较和评估，希望先把合作条件与判断依据看清楚";
  return "您刚才提到的问题";
}

function materialCustomerCopy(item: ArsenalItem, communication: string) {
  if (item.recommendedScript.trim()) return item.recommendedScript.trim();
  const description = compactSummary(item.description, 160).replace(/[。；;，,\s]+$/, "");
  if (!description) return "";
  const resourceEntry = item.url ? `资料入口：${item.url}。` : "";
  return `您好，${customerIssueForMaterial(communication)}。为了方便您核对，我把《${cleanWeaponTitle(item.title)}》的要点整理给您：${description}。${resourceEntry}您可以先看一下；看完后把最需要确认的部分告诉我，我再结合您的实际情况逐项核对。`;
}

function salesDoNotSay(analysis: AdvisorAnalysis) {
  const source = `${analysis.realNeed} ${analysis.possibility} ${analysis.strategy} ${analysis.risks.join(" ")}`;
  if (/色差|开裂|质量|品质|稳定/.test(source)) return "不要说“以后绝对不会再出问题”。";
  if (/价格|报价|费用|成本/.test(source)) return "不要只说“我们的价格就是这样”。";
  if (/交期|排期|时间|进度/.test(source)) return "不要在核对排期前承诺具体日期。";
  if (/合伙人|决策|商量|考虑/.test(source)) return "不要催客户马上做决定。";
  return "不要替客户下结论，也不要承诺尚未确认的结果。";
}

function recordReplyStatus(record: BattleRecord) {
  const copiedReply = record.actionTaken.includes("已复制回复");
  const copiedMaterial = record.actionTaken.includes("已复制资料") && record.arsenalIds.length > 0;
  if (copiedReply && copiedMaterial) return "回复和资料已备好";
  if (copiedReply) return "回复已备好";
  if (copiedMaterial) return "资料已备好";
  return "待人工处理";
}

function customerStageDecision(customer: Customer) {
  if (customer.stage === "deep_following") return "成交推进";
  if (customer.stage === "risk_or_stalled") return "异议处理 / 暂缓";
  return "需求了解";
}

function customerIntentLevel(customer: Customer, records: BattleRecord[]) {
  if (customer.stage === "deep_following" && records.length > 0) return "高";
  if (customer.stage === "deep_following") return "中";
  if (customer.stage === "risk_or_stalled") return "低";
  return "待判断";
}

function customerDealPossibility(customer: Customer, records: BattleRecord[]) {
  if (customer.stage === "deep_following") {
    return {
      level: "中",
      reason: `${customer.opportunity}，但还需要处理「${customer.obstacle}」。`
    };
  }
  if (customer.stage === "risk_or_stalled") {
    return {
      level: "低",
      reason: `当前主要风险是「${customer.risk}」，需要先解除卡点再推进成交。`
    };
  }
  if (records.length > 0) {
    return {
      level: "中",
      reason: `已有沟通记录，客户关注「${customer.coreNeed}」，下一步要验证真实需求强度。`
    };
  }
  return {
    level: "暂无法判断",
    reason: customer.coreNeed
      ? `当前只看到初始需求「${customer.coreNeed}」，还缺少预算、周期和决策信息。`
      : "暂无已确认的客户需求、预算、周期或决策信息。"
  };
}

function customerPrimaryConcern(customer: Customer) {
  const source = `${customer.coreNeed} ${customer.obstacle} ${customer.risk}`;
  if (/价格|费用|报价|成本|预算|投入/.test(source)) return "价格 / 成本";
  if (/质量|品质|能力|认证|CNAS|CMA|证明/.test(source)) return "品质 / 信任";
  if (/周期|交付|排期|时间|进度/.test(source)) return "交付 / 周期";
  if (/审批|决策|老板|负责人|权限/.test(source)) return "决策 / 审批";
  return customer.coreNeed || "暂无已确认信息。";
}

function recommendedCustomerWeapons(customer: Customer, arsenal: ArsenalItem[], limit = 2, analysis?: AdvisorAnalysis | null, communication = "") {
  const source = [
    communication,
    customer.coreNeed,
    customer.obstacle,
    customer.risk,
    customer.nextAction,
    customer.lastCommunication,
    analysis?.realNeed,
    analysis?.possibility,
    analysis?.strategy,
    analysis?.risks.join(" ")
  ].filter(Boolean).join(" ");
  if (!source.trim()) return [];
  const customerContext = `${customer.name} ${source}`;
  const domains = [/CNAS|CMA|实验室|认可|评审|方法验证|设备校准/i, /整木|家居|木材|自备料|供料|色差|柜门/];
  const needs = [
    /价格|费用|成本|报价|预算|自备料|供料/,
    /交期|周期|交付|排期|排产|急单|物流/,
    /质量|品质|色差|颜色|开裂|批次|样品|样板|复核/,
    /采购|合作|合伙人|决策|商量|方案|评估/,
    /案例|客户实例/,
    /申请|认可|评审|校准/
  ];
  const occurredQualityIssue = /(?:出现|发生|已经|已有|连续|多个|几个|影响|问题)/.test(communication)
    && /(?:质量|品质|色差|开裂|批次|稳定性)/.test(communication);
  const repeatedBatchConcern = /(?:连续|多个|几个|后续).*?批次|批次.*?(?:色差|开裂|一致性|稳定性)|(?:色差|开裂).*?(?:交付|稳定性)/.test(communication);
  const sampleOrFirstOrderIntent = /样品|打样|首单|首批订单|首次合作|第一次合作|下单前/.test(communication);
  const ranked = arsenal
    .filter(item => {
      const text = `${item.title} ${item.category} ${item.description} ${item.script}`;
      if (domains.some(domain => domain.test(text) && !domain.test(customerContext))) return false;
      if (!materialCustomerCopy(item, communication)) return false;
      const addressee = item.recommendedScript.match(/^\s*([\u4e00-\u9fff]{1,3}(?:经理|总|老师|主任|先生|女士))[，,：:]/)?.[1];
      return !addressee || customer.contact.includes(addressee);
    })
    .map((item, index) => {
      // Match the material itself; generic copy and stage alone do not establish relevance.
      const text = `${item.title} ${item.description}`;
      const relevance = needs.filter(need => need.test(source) && need.test(text)).length;
      const exactMatches = [/自备料/, /供料/, /整单成本/, /报价/, /色差/, /开裂/, /批次/, /样品/, /交期/, /排期/, /交付/, /合作/, /决策/]
        .filter(term => term.test(source) && term.test(text)).length;
      // The customer's current words carry the most weight; saved context and analysis may refine a tie but must not displace this turn's topic.
      const currentRelevance = needs.filter(need => need.test(communication) && need.test(text)).length;
      const currentExactMatches = [/自备料/, /供料/, /整单成本/, /报价/, /色差/, /开裂/, /批次/, /样品/, /交期/, /排期/, /交付/, /合作/, /决策/]
        .filter(term => term.test(communication) && term.test(text)).length;
      const batchQualityMaterial = /批次.*?(?:品质|质量|色差|一致性|控制)|(?:品质|质量|色差).*?批次|留样|样板确认/.test(text);
      const sampleOrFirstOrderMaterial = /样品|打样|首单|首批订单|首次合作|下单前/.test(text);
      const qualityStageFit = occurredQualityIssue && repeatedBatchConcern && batchQualityMaterial ? 90 : 0;
      const sampleStageFit = sampleOrFirstOrderIntent && sampleOrFirstOrderMaterial ? 90 : 0;
      const prematureSamplePenalty = occurredQualityIssue && repeatedBatchConcern && !sampleOrFirstOrderIntent && sampleOrFirstOrderMaterial ? 25 : 0;
      const analysisPriority = analysis?.recommendedArsenalIds.indexOf(item.id) ?? -1;
      const score = relevance
        ? currentRelevance * 30 + currentExactMatches * 8 + relevance * 10 + exactMatches * 3
          + qualityStageFit + sampleStageFit - prematureSamplePenalty + (item.stage === customer.stage ? 1 : 0)
        : 0;
      return { item, score, analysisPriority, index };
    })
    .sort((left, right) => right.score - left.score
      || (left.analysisPriority < 0 ? Number.MAX_SAFE_INTEGER : left.analysisPriority) - (right.analysisPriority < 0 ? Number.MAX_SAFE_INTEGER : right.analysisPriority)
      || left.index - right.index);
  return ranked.filter(entry => entry.score > 0).slice(0, limit).map(entry => entry.item);
}

function actionLogItemSummary(record: BattleRecord) {
  return compactSummary(record.analysis?.strategy || record.analysis?.realNeed, 120) || "本次跟进事项已记录，具体处理依据请查看详情。";
}

function actionLogCustomerConcern(record: BattleRecord, customer: Customer) {
  return compactSummary(record.analysis?.realNeed || customer.coreNeed, 120) || "尚未从现有信息确定。";
}

function customerNextActions(customer: Customer, weapons: ArsenalItem[]) {
  const hasGroundedContext = Boolean(`${customer.coreNeed} ${customer.obstacle} ${customer.risk} ${customer.nextAction} ${customer.lastCommunication}`.trim());
  if (!hasGroundedContext) return ["先回到智能回复，基于客户本轮原话生成判断；人工确认后再确定下一步。"];
  const actions = [customer.nextAction];
  if (weapons[0]) actions.push(`配合「${cleanWeaponTitle(weapons[0].title)}」解释：${weaponUseCase(weapons[0])}`);
  if (customer.stage === "new") actions.push("追问客户当前最急的产品、数量、交付时间和决策人。");
  if (customer.stage === "deep_following") actions.push("确认客户是否认可方案范围，并约定下一次推进时间。");
  if (customer.stage === "risk_or_stalled") actions.push("先拆解客户顾虑，不急于逼单，确认卡点是否仍可被解决。");
  return Array.from(new Set(actions.filter(Boolean))).slice(0, 3);
}

function formatSandboxDate(value: string) {
  if (!value) return "暂无记录";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value.slice(0, 10);
  return parsed.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
}

function actionLogMaterials(record: BattleRecord, arsenal: ArsenalItem[]) {
  if (!record.actionTaken.includes("已复制资料") && !record.actionTaken.includes("已人工引用武器")) return [];
  return record.arsenalIds
    .map(id => arsenal.find(item => item.id === id))
    .filter((item): item is ArsenalItem => Boolean(item));
}

function actionLogDoneAction(record: BattleRecord, arsenal: ArsenalItem[]) {
  const materials = actionLogMaterials(record, arsenal).map(item => cleanWeaponTitle(item.title));
  const copiedReply = record.actionTaken.includes("已复制回复");
  const recordedWeapons = record.actionTaken.includes("已人工引用武器");
  if (recordedWeapons && materials.length) {
    const action = record.actionTaken.replace(/；?已人工引用武器/g, "").trim() || "已完成人工跟进";
    return `${action}；已记录使用武器“${materials.join("、")}”（不代表系统发送）。`;
  }
  if (copiedReply && materials.length) return `已复制回复和资料“${materials.join("、")}”；系统未发送消息。`;
  if (copiedReply) return "已复制回复；系统未发送消息。";
  if (materials.length) return `已复制资料“${materials.join("、")}”；系统未发送消息。`;
  if (record.actionTaken.startsWith("已生成建议")) return "已完成分析并生成建议；尚未复制或发送。";
  return record.actionTaken || "已完成人工确认的客户沟通动作";
}

function actionLogCustomerFeedback(record: BattleRecord) {
  return record.originalCommunication.replace(/\s+/g, " ").slice(0, 120) || "本条记录未保存客户原话。";
}

function actionLogResult(record: BattleRecord) {
  return "已记录人工确认的沟通与资料动作；客户后续结果待跟进确认。";
}

function actionLogTodos(customer: Customer, records: BattleRecord[]) {
  const latest = records[0];
  const items = [
    latest?.nextAction,
    customer.nextAction,
    latest?.followUpAt ? `${formatSandboxDate(latest.followUpAt)} 跟进：${latest.nextAction}` : ""
  ];
  return Array.from(new Set(items.filter(Boolean))).slice(0, 3);
}

function actionLogResumePoint(customer: Customer, records: BattleRecord[], arsenal: ArsenalItem[]) {
  const latest = records[0];
  if (!latest) return `还没有跟进记录。先从「${customer.coreNeed}」切入，确认客户真实需求和下一步动作。`;
  const materials = actionLogMaterials(latest, arsenal).map(item => cleanWeaponTitle(item.title));
  const materialText = materials.length ? `上次已关联「${materials.join("、")}」。` : "";
  return `${customer.obstacle} ${materialText}下一步从「${latest.nextAction || customer.nextAction}」继续。`;
}

type ContextFailure = "invalid_customer" | "invalid_business_pack" | "customer_business_pack_mismatch" | null;
type SandboxDraft = { facts: string; needs: string; risk: string; commitments: string };
type SandboxSaveState = "idle" | "saving" | "saved" | "error";

function sandboxDraftFor(customer: Customer | undefined): SandboxDraft {
  return {
    facts: customer?.lastCommunication ?? "",
    needs: customer?.coreNeed ?? "",
    risk: customer?.risk ?? "",
    commitments: customer?.nextAction ?? ""
  };
}

export function BattleConsole({ initialState, initialModule = "advisor", channel = "web", advisorFocus = false, arsenalFocus = false, customerSandboxFocus = false, actionLogFocus = false, initialCustomerId = null, contextFailure = null, autoSelectSingleCustomer = true, initialTodayBattle = null }: { initialState: BattleState; initialModule?: string; channel?: "web" | "wecom"; advisorFocus?: boolean; arsenalFocus?: boolean; customerSandboxFocus?: boolean; actionLogFocus?: boolean; initialCustomerId?: string | null; contextFailure?: ContextFailure; autoSelectSingleCustomer?: boolean; initialTodayBattle?: TodayBattleResult | null }) {
  const router = useRouter();
  const [clientReady, setClientReady] = useState(false);
  useEffect(() => setClientReady(true), []);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedInitialCustomerId = initialCustomerId?.trim() || "";
  const requiresTrustedCustomerContext = advisorFocus || customerSandboxFocus || actionLogFocus;
  const missingCustomerContext = requiresTrustedCustomerContext && !requestedInitialCustomerId && initialState.customers.length > 0;
  const initialCustomer = requestedInitialCustomerId
    ? initialState.customers.find(item => item.id === requestedInitialCustomerId)
    : autoSelectSingleCustomer && initialState.customers.length === 1
      ? initialState.customers[0]
      : undefined;
  const explicitInvalidCustomer = Boolean((contextFailure && contextFailure !== "invalid_business_pack") || (requestedInitialCustomerId && !initialCustomer));
  const [state, setState] = useState(initialState);
  const [packId, setPackId] = useState(initialState.currentBusinessPack.id);
  const [customerId, setCustomerId] = useState(initialCustomer?.id ?? "");
  const [module, setModule] = useState(initialModule === "arsenal" || initialModule === "customer" || initialModule === "record" ? initialModule : "advisor");
  const [communication, setCommunication] = useState(initialCustomer?.lastCommunication ?? "");
  const [analysis, setAnalysis] = useState<AdvisorAnalysis | null>(null);
  const [replyMode, setReplyMode] = useState<ReplyMode>("standard");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [activeReplyContextBase, setActiveReplyContextBase] = useState("");
  const [manualReply, setManualReply] = useState("");
  const [replyDirty, setReplyDirty] = useState(false);
  const [regenerateConfirmed, setRegenerateConfirmed] = useState(false);
  const [activeRecordId, setActiveRecordId] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [advisorGenerationState, setAdvisorGenerationState] = useState<AdvisorGenerationState>("idle");
  const [arsenalQuery, setArsenalQuery] = useState("");
  const [arsenalScenario, setArsenalScenario] = useState<ArsenalScenario>("全部");
  const [expandedArsenalId, setExpandedArsenalId] = useState("");
  const [expandedRecordId, setExpandedRecordId] = useState("");
  const [entryCustomerId, setEntryCustomerId] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [sandboxDraft, setSandboxDraft] = useState<SandboxDraft>(() => sandboxDraftFor(initialCustomer));
  const [sandboxEditing, setSandboxEditing] = useState(false);
  const [sandboxSaveState, setSandboxSaveState] = useState<SandboxSaveState>("idle");
  const [sandboxSaveMessage, setSandboxSaveMessage] = useState("");
  const activeCustomerIdRef = useRef(initialCustomer?.id ?? "");
  const activeBusinessPackIdRef = useRef(initialState.currentBusinessPack.id);
  const activeMessageFingerprintRef = useRef(fingerprintReplyMessage(initialCustomer?.lastCommunication ?? ""));
  const activeReplyContextBaseRef = useRef("");
  const customerContextVersionRef = useRef(0);
  const analysisRequestSequenceRef = useRef(0);
  const packRequestSequenceRef = useRef(0);
  const sandboxSaveInFlightRef = useRef(false);
  const analysisSessionIdRef = useRef("");
  const recordUpdateQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveRecordInFlightRef = useRef(false);

  const customer = explicitInvalidCustomer || missingCustomerContext
    ? undefined
    : state.customers.find(item => item.id === customerId) ?? (arsenalFocus ? {
        id: "",
        businessPackId: packId,
        name: "企业全部资料",
        contact: "",
        enterprise: state.enterprise.name,
        stage: "new" as const,
        coreNeed: "",
        obstacle: "",
        stakeholderRead: "",
        lastCommunication: "",
        risk: "",
        opportunity: "",
        nextAction: "",
        nextFollowUpAt: "",
        lastFollowUpAt: "",
        currentStageId: "",
        stageLabel: "",
        tags: []
      } : undefined);
  const customerRecords = customer ? state.records.filter(item => item.customerId === customer.id).slice(0, 6) : [];
  const recommendedMaterials = useMemo(() => {
    const ids = analysis?.recommendedArsenalIds ?? [];
    return customer && analysis
      ? recommendedCustomerWeapons(
          customer,
          ids.map(id => state.arsenal.find(item => item.id === id)).filter((item): item is ArsenalItem => Boolean(item && !item.sourceAssetId)),
          ids.length,
          analysis,
          communication
        )
      : [];
  }, [analysis, communication, customer, state.arsenal]);
  const bestRecommendedMaterial = recommendedMaterials[0];
  const moreRecommendedMaterials = recommendedMaterials.slice(1);
  const arsenalWeapons = useMemo(() => {
    const query = arsenalQuery.trim().toLowerCase();
    const candidates = customer?.id ? recommendedCustomerWeapons(customer, state.arsenal, state.arsenal.length) : state.arsenal;
    return candidates
      .map(item => ({
        item,
        scenario: weaponScenario(item),
        displayName: arsenalWeaponName(item),
        useCase: weaponUseCase(item),
        useMoment: arsenalUseMoment(item),
        problemSolved: arsenalProblemSolved(item),
        howToUse: arsenalHowToUse(item),
        problemKeywords: arsenalProblemKeywords(item)
      }))
      .filter(entry => arsenalScenario === "全部" || entry.scenario === arsenalScenario)
      .filter(entry => {
        if (!query) return true;
        const searchable = `${entry.displayName} ${entry.item.title} ${entry.item.category} ${entry.item.description} ${entry.item.script} ${entry.item.applicableStage || ""} ${entry.item.audience || ""} ${entry.item.useScenario || ""} ${entry.item.nextAction || ""} ${entry.item.knowledgeReference || ""} ${entry.scenario} ${entry.useCase} ${entry.useMoment} ${entry.problemSolved} ${entry.howToUse} ${entry.problemKeywords.join(" ")}`.toLowerCase();
        return searchable.includes(query);
      });
  }, [arsenalQuery, arsenalScenario, customer, state.arsenal]);
  const usedArsenalIds = useMemo(() => new Set(state.records.flatMap(record => record.arsenalIds)), [state.records]);
  const sandboxWeapons = useMemo(() => customer ? recommendedCustomerWeapons(customer, state.arsenal) : [], [customer, state.arsenal]);
  const sandboxActions = useMemo(() => customer ? customerNextActions(customer, sandboxWeapons) : [], [customer, sandboxWeapons]);
  const sandboxDeal = useMemo(() => customer ? customerDealPossibility(customer, customerRecords) : null, [customer, customerRecords]);
  const sandboxIntent = useMemo(() => customer ? customerIntentLevel(customer, customerRecords) : "待判断", [customer, customerRecords]);
  const latestRecord = customerRecords[0];
  const latestSalesJudgment = latestRecord?.analysis;
  const actionLogTodoItems = useMemo(() => customer ? actionLogTodos(customer, customerRecords) : [], [customer, customerRecords]);
  const actionLogResume = useMemo(() => customer ? actionLogResumePoint(customer, customerRecords, state.arsenal) : "", [customer, customerRecords, state.arsenal]);
  const replyContextValid = Boolean(
    analysis
      && activeReplyContextBase
      && activeReplyContextBaseRef.current === activeReplyContextBase
      && activeBusinessPackIdRef.current === packId
      && activeCustomerIdRef.current === customer?.id
      && activeMessageFingerprintRef.current === fingerprintReplyMessage(communication)
  );

  function hrefWithCustomer(targetPath: string, nextCustomerId = customer?.id || customerId, nextBusinessPackId = packId) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("businessPackId", nextBusinessPackId);
    if (nextCustomerId) {
      params.set("customerId", nextCustomerId);
      if (params.get("context") !== "manual") params.delete("context");
    }
    else params.delete("customerId");
    const query = params.toString();
    return query ? `${targetPath}?${query}` : targetPath;
  }

  function syncContextToUrl(nextBusinessPackId: string, nextCustomerId: string) {
    if (!nextCustomerId) return;
    if (searchParams.get("customerId") === nextCustomerId && searchParams.get("businessPackId") === nextBusinessPackId) return;
    router.replace(hrefWithCustomer(pathname, nextCustomerId, nextBusinessPackId), { scroll: false });
  }

  function enterCustomerManually(nextCustomerId: string) {
    const nextCustomer = state.customers.find(item => item.id === nextCustomerId);
    if (!nextCustomer) return;
    const target = new URL(hrefWithCustomer(pathname, nextCustomer.id, nextCustomer.businessPackId), window.location.origin);
    target.searchParams.set("context", "manual");
    window.location.assign(`${target.pathname}${target.search}`);
  }

  function resetForCustomer(next: Customer) {
    activeCustomerIdRef.current = next.id;
    activeMessageFingerprintRef.current = fingerprintReplyMessage(next.lastCommunication);
    activeReplyContextBaseRef.current = "";
    customerContextVersionRef.current += 1;
    analysisRequestSequenceRef.current += 1;
    setCustomerId(next.id);
    setCommunication(next.lastCommunication);
    setAnalysis(null);
    setReplyMode("standard");
    setReplyDrafts({});
    setActiveReplyContextBase("");
    setManualReply("");
    setActiveRecordId("");
    analysisSessionIdRef.current = "";
    setReplyDirty(false);
    setRegenerateConfirmed(false);
    setNotice("");
    setError("");
    setBusy(false);
    setAdvisorGenerationState("idle");
    setSandboxDraft(sandboxDraftFor(next));
    setSandboxEditing(false);
    setSandboxSaveState("idle");
    setSandboxSaveMessage("");
  }

  function updateSandboxDraft(field: keyof SandboxDraft, value: string) {
    setSandboxDraft(previous => ({ ...previous, [field]: value }));
    setSandboxSaveState("idle");
    setSandboxSaveMessage("");
  }

  async function saveCustomerSandbox() {
    if (!customer?.id || sandboxSaveInFlightRef.current) return;
    const requestCustomerId = customer.id;
    const requestContextVersion = customerContextVersionRef.current;
    sandboxSaveInFlightRef.current = true;
    setSandboxSaveState("saving");
    setSandboxSaveMessage("");
    try {
      const response = await fetch(`/api/customers/${encodeURIComponent(requestCustomerId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sandboxDraft)
      });
      const payload = await response.json().catch(() => null) as { customer?: Pick<Customer, "id" | "businessPackId" | "lastCommunication" | "coreNeed" | "risk" | "nextAction">; error?: string } | null;
      if (!response.ok || !payload?.customer) throw new Error(payload?.error || "客户情况保存失败");
      if (activeCustomerIdRef.current !== requestCustomerId || customerContextVersionRef.current !== requestContextVersion) return;
      const saved = payload.customer;
      setState(previous => ({
        ...previous,
        customers: previous.customers.map(item => item.id === requestCustomerId ? {
          ...item,
          lastCommunication: saved.lastCommunication,
          coreNeed: saved.coreNeed,
          risk: saved.risk,
          nextAction: saved.nextAction
        } : item)
      }));
      setSandboxDraft(sandboxDraftFor({ ...customer, ...saved }));
      setCommunication(saved.lastCommunication);
      activeMessageFingerprintRef.current = fingerprintReplyMessage(saved.lastCommunication);
      activeReplyContextBaseRef.current = "";
      analysisRequestSequenceRef.current += 1;
      setAnalysis(null);
      setReplyDrafts({});
      setActiveReplyContextBase("");
      setManualReply("");
      setActiveRecordId("");
      analysisSessionIdRef.current = "";
      setSandboxEditing(false);
      setSandboxSaveState("saved");
      setSandboxSaveMessage("客户情况已保存。刷新或重新进入该客户后仍会保留。");
    } catch (reason) {
      if (activeCustomerIdRef.current === requestCustomerId && customerContextVersionRef.current === requestContextVersion) {
        setSandboxSaveState("error");
        setSandboxSaveMessage(reason instanceof Error ? reason.message : "客户情况保存失败");
      }
    } finally {
      sandboxSaveInFlightRef.current = false;
    }
  }

  function updateCommunication(value: string) {
    const nextFingerprint = fingerprintReplyMessage(value);
    if (nextFingerprint !== activeMessageFingerprintRef.current) {
      activeMessageFingerprintRef.current = nextFingerprint;
      activeReplyContextBaseRef.current = "";
      analysisRequestSequenceRef.current += 1;
      setAnalysis(null);
      setReplyDrafts({});
      setActiveReplyContextBase("");
      setManualReply("");
      setReplyDirty(false);
      setRegenerateConfirmed(false);
      setActiveRecordId("");
      analysisSessionIdRef.current = "";
      setNotice("");
      setError("");
      setBusy(false);
      setAdvisorGenerationState("dirty");
    }
    setCommunication(value);
  }

  function selectCustomer(id: string) {
    const next = state.customers.find(item => item.id === id);
    if (next) {
      if (next.businessPackId !== packId) {
        window.location.assign(hrefWithCustomer(pathname, next.id, next.businessPackId));
        return;
      }
      resetForCustomer(next);
      syncContextToUrl(packId, next.id);
    }
  }

  async function selectPack(id: string) {
    const requestSequence = packRequestSequenceRef.current + 1;
    packRequestSequenceRef.current = requestSequence;
    const requestIsCurrent = () => packRequestSequenceRef.current === requestSequence;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/state?businessPackId=${encodeURIComponent(id)}`, { cache: "no-store" });
      const next: BattleState = await response.json();
      if (!requestIsCurrent()) return;
      if (!response.ok) throw new Error("业务包加载失败");
      setState(next);
      setPackId(next.currentBusinessPack.id);
      activeBusinessPackIdRef.current = next.currentBusinessPack.id;
      const nextPackCustomers = next.customers.filter(item => item.businessPackId === next.currentBusinessPack.id);
      if (nextPackCustomers.length === 1) {
        resetForCustomer(nextPackCustomers[0]);
        syncContextToUrl(next.currentBusinessPack.id, nextPackCustomers[0].id);
      }
    } catch (reason) {
      if (requestIsCurrent()) {
        activeBusinessPackIdRef.current = packId;
        setError(reason instanceof Error ? reason.message : "业务包加载失败");
      }
    } finally {
      if (requestIsCurrent()) setBusy(false);
    }
  }

  async function analyze() {
    if (!customer || !communication.trim()) return;
    if (analysis && replyDirty && !regenerateConfirmed) {
      setRegenerateConfirmed(true);
      setNotice("当前回复含人工修改。再次点击“重新生成并覆盖人工修改”才会覆盖；跟进日期不会改变。");
      return;
    }
    const requestCustomerId = customer.id;
    const requestBusinessPackId = packId;
    const requestCommunication = communication;
    const requestMessageFingerprint = fingerprintReplyMessage(requestCommunication);
    const requestSequence = analysisRequestSequenceRef.current + 1;
    analysisRequestSequenceRef.current = requestSequence;
    const analysisSessionId = analysisSessionIdRef.current || crypto.randomUUID();
    analysisSessionIdRef.current = analysisSessionId;
    activeMessageFingerprintRef.current = requestMessageFingerprint;
    const requestIsCurrent = () => analysisRequestSequenceRef.current === requestSequence
      && activeBusinessPackIdRef.current === requestBusinessPackId
      && activeCustomerIdRef.current === requestCustomerId
      && activeMessageFingerprintRef.current === requestMessageFingerprint;
    setBusy(true);
    setAdvisorGenerationState("loading");
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/battle/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enterpriseId: state.enterprise.id, businessPackId: requestBusinessPackId, customerId: requestCustomerId, channel, conversationContext: requestCommunication, communication: requestCommunication, analysisSessionId })
      });
      const payload = await response.json();
      if (!requestIsCurrent()) return;
      if (!response.ok) throw new Error(payload.error || "参谋分析失败");
      if (payload.analysisSessionId !== analysisSessionId) throw new Error("分析会话上下文不一致");
      const nextAnalysis: AdvisorAnalysis = payload.analysis;
      const automaticRecord: BattleRecord = payload.record;
      if (nextAnalysis.grounding?.businessPackId !== requestBusinessPackId || nextAnalysis.grounding?.customerId !== requestCustomerId || normalizeReplyMessage(nextAnalysis.summary) !== normalizeReplyMessage(requestCommunication)) {
        throw new Error("分析与回复客户上下文不一致");
      }
      if (!automaticRecord || automaticRecord.customerId !== requestCustomerId || !automaticRecord.actionTaken.includes(`|analysis-session:${analysisSessionId}`)) throw new Error("本次分析未能绑定同一事项记录");
      const nextReplyContextBase = createReplyContextBase(requestBusinessPackId, requestCustomerId, requestMessageFingerprint, requestSequence);
      activeReplyContextBaseRef.current = nextReplyContextBase;
      setAnalysis(nextAnalysis);
      setReplyDrafts(Object.fromEntries(modes.map(item => [createReplyContextKey(nextReplyContextBase, item.id), nextAnalysis.replies[item.id]])));
      setActiveReplyContextBase(nextReplyContextBase);
      setReplyMode("standard");
      setManualReply(nextAnalysis.replies.standard);
      setActiveRecordId(automaticRecord.id);
      setReplyDirty(false);
      setRegenerateConfirmed(false);
      setModule("reply");
      setAdvisorGenerationState("success");
      setState(previous => ({
        ...previous,
        records: [automaticRecord, ...previous.records.filter(item => item.id !== automaticRecord.id)],
        customers: previous.customers.map(item => item.id === requestCustomerId ? {
          ...item,
          lastCommunication: requestCommunication,
          nextAction: automaticRecord.nextAction,
          nextFollowUpAt: automaticRecord.followUpAt
        } : item)
      }));
      setNotice("本次分析已自动记录。");
    } catch (reason) {
      if (requestIsCurrent()) {
        activeReplyContextBaseRef.current = "";
        setAnalysis(null);
        setReplyDrafts({});
        setActiveReplyContextBase("");
        setManualReply("");
        setActiveRecordId("");
        setReplyDirty(false);
        setError(advisorFocus ? "" : reason instanceof Error ? reason.message : "参谋分析失败");
        setAdvisorGenerationState("error");
      }
    } finally {
      if (requestIsCurrent()) setBusy(false);
    }
  }

  function chooseReplyMode(mode: ReplyMode) {
    const contextBase = activeReplyContextBaseRef.current;
    if (!contextBase || contextBase !== activeReplyContextBase) {
      setReplyMode(mode);
      setManualReply("");
      return;
    }
    const nextDraft = replyDrafts[createReplyContextKey(contextBase, mode)] || "";
    setReplyDrafts(previous => ({ ...previous, [createReplyContextKey(contextBase, replyMode)]: manualReply }));
    setReplyMode(mode);
    setManualReply(nextDraft);
    if (nextDraft) void updateActiveRecord(nextDraft, "已生成建议");
  }

  function updateManualReply(value: string) {
    setManualReply(value);
    const contextBase = activeReplyContextBaseRef.current;
    if (contextBase && contextBase === activeReplyContextBase) {
      setReplyDrafts(previous => ({ ...previous, [createReplyContextKey(contextBase, replyMode)]: value }));
    }
    setReplyDirty(true);
    setRegenerateConfirmed(false);
  }

  async function updateActiveRecord(finalReply: string, status: "已生成建议" | "已复制回复" | "已复制资料", arsenalId = "") {
    if (!customer || !activeRecordId || !finalReply.trim()) return false;
    const requestCustomerId = customer.id;
    const requestRecordId = activeRecordId;
    const requestContextVersion = customerContextVersionRef.current;
    let succeeded = false;
    const queuedUpdate = recordUpdateQueueRef.current.catch(() => undefined).then(async () => {
      try {
        const response = await fetch("/api/battle/record", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            enterpriseId: state.enterprise.id,
            businessPackId: packId,
            customerId: requestCustomerId,
            recordId: requestRecordId,
            finalReply,
            status,
            arsenalId
          })
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "本次跟进更新失败");
        if (customerContextVersionRef.current !== requestContextVersion || activeCustomerIdRef.current !== requestCustomerId) return;
        if (payload.record?.id !== requestRecordId || payload.record?.customerId !== requestCustomerId) throw new Error("跟进记录客户上下文不一致");
        setState(previous => ({
          ...previous,
          records: previous.records.map(item => item.id === requestRecordId ? payload.record : item)
        }));
        succeeded = true;
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "本次跟进更新失败");
      }
    });
    recordUpdateQueueRef.current = queuedUpdate;
    await queuedUpdate;
    return succeeded;
  }

  async function copyReply() {
    try {
      await navigator.clipboard.writeText(manualReply);
      if (await updateActiveRecord(manualReply, "已复制回复")) {
        setNotice("回复已复制，本次跟进已更新为“已复制回复”。系统不会自动发送消息。");
      }
    } catch {
      setError("剪贴板不可用，请手动选中文本复制。");
    }
  }

  async function copyMaterialForCustomer(item: ArsenalItem) {
    try {
      const copy = materialCustomerCopy(item, communication);
      if (!copy) throw new Error("资料话术不可用");
      await navigator.clipboard.writeText(copy);
      const updated = await updateActiveRecord(manualReply, "已复制资料", item.id);
      setNotice(updated
        ? `已复制“${cleanWeaponTitle(item.title)}”给客户的话术，本次跟进事项已更新。系统不会自动发送消息。`
        : `已复制“${cleanWeaponTitle(item.title)}”给客户的话术。系统不会自动发送消息。`);
    } catch {
      setError("剪贴板不可用，请手动选择资料话术复制。");
    }
  }

  function renderCustomerContextNav(hideIdentity = false, allowCustomerSwitch = false) {
    return <>
      <nav className="workbench-module-nav customer-context-nav" aria-label="客户作战模块导航" data-current-customer-id={customer?.id || ""}>
        <a className="workbench-brand" href="/"><strong>MarketClaw</strong><small>AI 销售作战助手</small></a>
        <div className="customer-context-links">
          <a aria-current={pathname === "/" || pathname === "/wecom-sidebar/advisor" ? "page" : undefined} href={hrefWithCustomer("/wecom-sidebar/advisor")}>智能回复</a>
          <a aria-current={pathname === "/wecom-sidebar/customer-sandbox" ? "page" : undefined} href={hrefWithCustomer("/wecom-sidebar/customer-sandbox")}>参谋部</a>
          <a aria-current={pathname === "/wecom-sidebar/arsenal" ? "page" : undefined} href={hrefWithCustomer("/wecom-sidebar/arsenal")}>武器库</a>
          <a aria-current={pathname === "/wecom-sidebar/action-log" ? "page" : undefined} href={hrefWithCustomer("/wecom-sidebar/action-log")}>跟进记录</a>
        </div>
        <p className="workbench-safety-note">客户原话由你粘贴，回复由你确认并发送。</p>
      </nav>
      <header className="workbench-customer-bar">
        <div className="customer-context-identity">
          <div><small>{customer?.id ? "当前客户" : "客户范围"}</small><strong>{customer?.id ? customer.name : state.customers.length ? "请手动选择本次要跟进的客户" : "尚未添加客户"}</strong>{customer?.id ? <span>{customer.stageLabel || stageLabels[customer.stage]}</span> : null}</div>
        </div>
        {!hideIdentity && customer?.id ? <span className="customer-context-summary">{customer.contact} · {customer.coreNeed}</span> : null}
        {allowCustomerSwitch && state.customers.length ? <label className="customer-context-switch"><span>{customer?.id ? "切换客户" : "选择客户"}</span><select aria-label="切换当前客户" value={customer?.id || ""} onChange={event => selectCustomer(event.target.value)}><option value="" disabled>请选择客户</option>{state.customers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label> : null}
      </header>
    </>;
  }

  if (explicitInvalidCustomer) {
    return <main className="shell"><section className="empty-state" data-testid="invalid-customer-context">
      <p className="eyebrow">安全上下文检查</p>
      <h1>这个客户入口无法使用</h1>
      <p>链接中的客户或业务范围不匹配。系统没有加载该链接指向的数据，也不会自动选择其他客户。</p>
      <a className="secondary-action" href={pathname}>返回客户选择</a>
    </section></main>;
  }

  if (!customer && !arsenalFocus) {
    const hasCustomers = state.customers.length > 0;
    return <main className={`shell workbench-shell customer-entry-shell ${channel === "wecom" ? "wecom-workbench" : ""}`} data-channel={channel} data-testid={hasCustomers ? "customer-selection" : "zero-customer-state"}>
      {channel === "wecom" ? <WeComChannelAdapter onCustomer={selectCustomer} /> : null}
      {renderCustomerContextNav(false, false)}
      <section className="customer-entry-main">
        <WorkbenchOperationsOverview enterpriseName={state.enterprise.name} businessPackId={packId} customers={state.customers} records={state.records} todayBattle={initialTodayBattle ?? { generatedAt: new Date().toISOString(), customers: [], suggestions: [], aiCallCount: 0 }} />
      </section>
    </main>;
  }

  if (!customer) return null;

  if (actionLogFocus) {
    return <main className="shell action-log-focus-shell" data-business-pack-id={packId} data-channel={channel}>
      {channel === "wecom" ? <WeComChannelAdapter onCustomer={selectCustomer} /> : null}
      {renderCustomerContextNav(false, true)}

      <section className="action-log-main">
        <CustomerManualFollowupForm customerId={customer.id} onSaved={result => {
          setState(previous => ({
            ...previous,
            customers: previous.customers.map(item => item.id === customer.id ? {
              ...item,
              nextAction: result.customer.nextAction,
              nextFollowUpAt: result.customer.nextFollowUpAt,
              lastFollowUpAt: result.customer.lastFollowUpAt,
              currentStageId: result.customer.currentStage?.id ?? item.currentStageId,
              stageLabel: result.customer.currentStage?.label ?? item.stageLabel
            } : item),
            records: [result.record, ...previous.records]
          }));
        }} />
        <section className="work-section action-log-history-card">
          <div className="section-heading"><h2>跟进记录</h2><small>{customerRecords.length ? `${customerRecords.length} 条` : "暂无记录"}</small></div>
          {customerRecords.length ? <div className="action-log-timeline">
            {customerRecords.map(record => {
              const materials = actionLogMaterials(record, state.arsenal);
              const expanded = expandedRecordId === record.id;
              return <article key={record.id} className="action-log-record-row">
                <time>{recordTimeLabel(record.createdAt)}</time>
                <p><small>客户：</small>{customer.name}</p>
                <p><small>事项摘要：</small>{actionLogItemSummary(record)}</p>
                <p><small>客户关注：</small>{actionLogCustomerConcern(record, customer)}</p>
                <p><small>本次处理：</small>{actionLogDoneAction(record, state.arsenal)}</p>
                <p><small>下一步：</small>{compactSummary(record.nextAction, 120) || "尚未从现有信息确定。"}</p>
                <p><small>跟进状态：</small>{recordReplyStatus(record)}</p>
                <button className="record-detail-toggle" type="button" aria-expanded={expanded} onClick={() => setExpandedRecordId(expanded ? "" : record.id)}>{expanded ? "收起详情" : "查看详情"}</button>
                {expanded ? <div className="record-card-body">
                  <p><small>客户原话</small>{record.originalCommunication || "本条事项未保存客户原话。"}</p>
                  <p><small>最终复制的回复</small>{record.actionTaken.includes("已复制回复") ? record.finalReply : "本次尚未复制回复。"}</p>
                  <p><small>{record.actionTaken.includes("已人工引用武器") ? "使用的武器" : "已复制资料"}</small>{materials.length ? materials.map(item => cleanWeaponTitle(item.title)).join("、") : "本次尚未记录使用资料。"}</p>
                  <div className="record-judgement-evidence">
                    <strong>判断依据</strong>
                    <p><small>核心诉求</small>{record.analysis?.realNeed || "暂无已记录判断。"}</p>
                    <p><small>当前顾虑</small>{record.analysis?.possibility || "暂无已记录顾虑。"}</p>
                    <p><small>回应重点</small>{record.analysis?.strategy || "暂无已记录重点。"}</p>
                    {record.analysis?.risks?.length ? <p><small>风险</small>{record.analysis.risks.join("；")}</p> : null}
                  </div>
                </div> : null}
              </article>;
            })}
          </div> : <p className="empty-hint">还没有跟进记录。完成一次智能回复后会自动记录；生成或复制回复不代表已经发送。</p>}
        </section>
      </section>
    </main>;
  }

  if (customerSandboxFocus) {
    return <main className="shell customer-sandbox-focus-shell" data-business-pack-id={packId} data-channel={channel}>
      {channel === "wecom" ? <WeComChannelAdapter onCustomer={selectCustomer} /> : null}
      {renderCustomerContextNav(false, true)}

      <section className="customer-sandbox-main">
        <CustomerProfileCard customerId={customer.id} onUpdated={profile => {
          setState(previous => ({
            ...previous,
            customers: previous.customers.map(item => item.id === customer.id ? {
              ...item,
              name: profile.name,
              contact: profile.contact,
              coreNeed: profile.coreNeed,
              obstacle: profile.obstacle,
              stakeholderRead: profile.stakeholderRead,
              lastCommunication: profile.lastCommunication,
              risk: profile.risk,
              opportunity: profile.opportunity,
              nextAction: profile.nextAction,
              nextFollowUpAt: profile.nextFollowUpAt,
              lastFollowUpAt: profile.lastFollowUpAt,
              currentStageId: profile.currentStage?.id ?? "",
              stageLabel: profile.currentStage?.label ?? "阶段待确认",
              tags: profile.tags.map(tag => ({ id: tag.id, name: tag.name, enabled: tag.enabled }))
            } : item)
          }));
        }} />
        <section className="work-section advisor-focus-judgement">
          <div className="section-heading"><h2>最新销售判断</h2></div>
          {latestSalesJudgment ? <div className="advisor-judgement-grid">
            <p><small>客户真正担心什么</small>{compactSummary(latestSalesJudgment.realNeed, 110) || "暂无足够信息，请自然补充询问。"}</p>
            <p><small>这次沟通要达到什么目的</small>{compactSummary(latestSalesJudgment.strategy, 110) || "回应客户当前问题，并约定明确的下一步。"}</p>
            <p><small>哪句话不要说</small>{salesDoNotSay(latestSalesJudgment)}</p>
          </div> : <p className="empty-hint">完成一次智能回复后，这里将显示最新销售判断。</p>}
        </section>
        {!sandboxEditing ? <section className="work-section sandbox-summary-card">
          <div className="section-heading"><small>参谋部</small><h2>{customer.name}</h2></div>
          <div className="sandbox-summary-list">
            <article><small>客户现状</small><p>{sandboxDraft.facts.trim() || "暂未记录"}</p></article>
            <article><small>客户关注</small><p>{sandboxDraft.needs.trim() || "暂未记录"}</p></article>
            <article><small>风险提醒</small><p>{sandboxDraft.risk.trim() || "暂未记录"}</p></article>
            <article className="sandbox-summary-next"><small>下一步</small><p>{sandboxDraft.commitments.trim() || "暂未记录"}</p></article>
          </div>
          <button className="secondary-action sandbox-summary-edit" type="button" onClick={() => { setSandboxEditing(true); setSandboxSaveState("idle"); setSandboxSaveMessage(""); }}>编辑客户情况</button>
          {sandboxSaveMessage ? <p role="status" className="state-message success">{sandboxSaveMessage}</p> : null}
        </section> : <form className="work-section sandbox-edit-card" onSubmit={event => { event.preventDefault(); void saveCustomerSandbox(); }}>
          <div className="section-heading"><small>编辑客户情况</small><h2>{customer.name}</h2></div>
          <p className="empty-hint">只保存销售确认过的信息。切换客户时，未保存内容不会带到下一位客户。</p>
          <fieldset className="sandbox-edit-grid" disabled={sandboxSaveState === "saving"}>
            <label>
              <span>客户现状</span>
              <textarea aria-label="客户现状" value={sandboxDraft.facts} onChange={event => updateSandboxDraft("facts", event.target.value)} maxLength={2000} placeholder="记录客户已明确表达或已经发生的事实" />
            </label>
            <label>
              <span>客户关注</span>
              <textarea aria-label="客户关注" value={sandboxDraft.needs} onChange={event => updateSandboxDraft("needs", event.target.value)} maxLength={2000} placeholder="记录客户当前明确需要解决的问题" />
            </label>
            <label>
              <span>风险提醒</span>
              <textarea aria-label="风险提醒" value={sandboxDraft.risk} onChange={event => updateSandboxDraft("risk", event.target.value)} maxLength={2000} placeholder="记录已确认的阻碍、顾虑或延期风险" />
            </label>
            <label>
              <span>下一步</span>
              <textarea aria-label="下一步" value={sandboxDraft.commitments} onChange={event => updateSandboxDraft("commitments", event.target.value)} maxLength={2000} placeholder="记录双方已确认的承诺和下一步行动" />
            </label>
          </fieldset>
          <div className="sandbox-edit-actions">
            <button className="primary-action" type="submit" disabled={sandboxSaveState === "saving"}>{sandboxSaveState === "saving" ? "正在保存…" : "保存客户情况"}</button>
            {sandboxSaveMessage ? <p role={sandboxSaveState === "error" ? "alert" : "status"} className={`state-message ${sandboxSaveState === "error" ? "error" : "success"}`}>{sandboxSaveMessage}</p> : null}
          </div>
        </form>}
      </section>
    </main>;
  }

  if (arsenalFocus) {
    return <main className="shell arsenal-focus-shell" data-business-pack-id={packId} data-channel={channel}>
      <SidebarWorkbenchHeader eyebrow="客户作战" title="武器库" description="按客户问题和销售场景查找资料，确认后人工使用。" />

      {renderCustomerContextNav(false, true)}

      <section className="arsenal-focus-main">
        <ContentSupplyArsenal />
        <section className="work-section arsenal-discovery-section">
          <div className="section-heading"><small>{customer.id ? `当前客户：${customer.name}` : "企业资料库"}</small><h2>{customer.id ? "优先查看与当前客户匹配的资料" : "查找当前企业的有效资料"}</h2></div>
          <input
            value={arsenalQuery}
            onChange={event => setArsenalQuery(event.target.value)}
            placeholder="搜产品、客户问题、异议、场景、关键词，例如：价格贵 / 品质 / 交付 / 急单 / 案例 / 客户不信任"
            aria-label="搜索武器库资料"
          />
          <details className="arsenal-filter-details">
            <summary>常见问题与销售场景 <span>{arsenalScenario}</span></summary>
            <div className="arsenal-filter-group">
              <small>常见客户问题</small>
              <div className="arsenal-quick-searches" aria-label="常见客户问题">
                {["价格贵", "品质", "交付", "急单", "案例", "客户不信任", "补单"].map(item => <button key={item} type="button" onClick={() => setArsenalQuery(item)}>{item}</button>)}
              </div>
            </div>
            <div className="arsenal-filter-group">
              <small>销售场景</small>
              <div className="arsenal-scenario-tabs" aria-label="销售场景分类">
                {arsenalScenarios.map(item => <button key={item} type="button" className={arsenalScenario === item ? "active" : ""} onClick={() => setArsenalScenario(item)}>{item}</button>)}
              </div>
            </div>
          </details>
        </section>

        <section className="work-section arsenal-result-section">
          <div className="section-heading"><small>匹配资料</small><h2>{arsenalWeapons.length ? `${arsenalWeapons.length} 个可用武器` : "没有匹配武器"}</h2></div>
          {arsenalWeapons.length ? <div className="weapon-list">
            {arsenalWeapons.map(({ item, scenario, displayName, useMoment, problemSolved, howToUse, problemKeywords }) => {
              const expanded = expandedArsenalId === item.id;
              const alreadyUsed = usedArsenalIds.has(item.id);
              return <article key={item.id} className={`weapon-card ${expanded ? "expanded" : ""}`}>
                <div className="weapon-card-main">
                  <div className="weapon-card-tags">
                    <small>{scenario}</small>
                    {alreadyUsed ? <small className="record-linked">历史跟进记录已关联</small> : null}
                  </div>
                  <h3>{displayName}</h3>
                  <p>{useMoment}</p>
                  <span>解决：{problemSolved}</span>
                  {problemKeywords.length ? <small className="weapon-keywords">关键词：{problemKeywords.join(" · ")}</small> : null}
                </div>
                {expanded ? <div className="weapon-detail">
                  <strong>这份资料怎么用</strong>
                  <p><b>这是什么：</b>{displayName}</p>
                  <p><b>适用阶段：</b>{item.applicableStage || "不限定阶段"}</p>
                  <p><b>适用客户：</b>{item.audience || "当前企业授权销售可用"}</p>
                  <p><b>使用场景：</b>{useMoment}</p>
                  <p><b>客户资料：</b>{problemSolved}</p>
                  <p><b>配套讲解话术：</b>{howToUse}</p>
                  <p><b>下一步动作：</b>{item.nextAction || "结合客户反馈确认下一步"}</p>
                  {item.knowledgeReference ? <p><b>关联知识库内容：</b>{item.knowledgeReference}</p> : null}
                  <small>原始资料名：{item.title}</small>
                </div> : null}
                <div className="weapon-actions">
                  <button className="secondary-action" type="button" onClick={() => setExpandedArsenalId(expanded ? "" : item.id)}>{expanded ? "收起详情" : "查看资料"}</button>
                  {expanded && item.url ? <a className="secondary-action" href={item.url} target="_blank" rel="noreferrer">打开资料</a> : null}
                  {expanded && !item.sourceAssetId ? <button className="primary-action" type="button" disabled={!item.recommendedScript.trim()} onClick={() => void navigator.clipboard.writeText(item.recommendedScript).then(() => setNotice(`已复制“${displayName}”给客户的话术。系统不会自动发送。`)).catch(() => setError("复制失败，请手动选择话术。"))}>复制给客户</button> : null}
                  {expanded && item.sourceAssetId ? <p>请在“来源资产 · 审核与复制”中实时核对授权并人工确认。</p> : null}
                </div>
                {expanded && !item.sourceAssetId && !item.recommendedScript.trim() ? <p className="weapon-script-empty">该资料尚未配置可直接发送的客户话术</p> : null}
              </article>;
            })}
          </div> : <div className="empty-hint"><strong>企业资料库还是空的</strong><p>管理员添加第一份资料后会显示在这里。资料不依赖客户上下文，也不会被自动发送。</p></div>}
        </section>

        <details className="arsenal-bridge-section">
          <summary>资料使用与记录说明</summary>
          <p>智能回复、参谋部和跟进记录使用同一份企业资料；销售找到匹配资料后，仍需人工确认并复制使用。</p>
        </details>

        {notice ? <div className="state-message success">{notice}</div> : null}
        {error ? <div className="state-message error">{error}</div> : null}
      </section>
    </main>;
  }

  if (advisorFocus || (!actionLogFocus && !customerSandboxFocus && !arsenalFocus)) {
    const intentSummary = analysis?.detectedIntents?.length
      ? analysis.detectedIntents.map(item => advisorIntentLabel(item, analysis)).join(" / ")
      : "待分析";
    const intents = analysis?.detectedIntents ?? [];
    const hesitant = intents.some(item => ["deferral", "browsing", "negative_feedback", "service_complaint", "unresolved_past_issue"].includes(item));
    const comparing = intents.some(item => ["comparison", "price_objection", "self_supply_comparison", "existing_supplier"].includes(item));
    const advancing = intents.some(item => ["meeting_invitation", "sample_request", "pilot_start", "procurement_cooperation", "distribution_cooperation", "strategic_cooperation"].includes(item));
    const salesStage = comparing ? "比较" : advancing && !hesitant ? "推进" : hesitant || !intents.length ? "了解" : "咨询";
    const salesLikelihood = hesitant || analysis?.approvedSourceGap || !intents.length ? "低" : advancing && !comparing ? "高" : "中";
    const concerns = analysis ? Array.from(new Set(intents.map(item => item === "ordinary_inquiry" || item === "quote_request" ? "报价与用量" : item === "price_objection" ? "价格与整单成本" : advisorIntentLabel(item, analysis)))).slice(0, 2) : [];
    if (analysis && !concerns.length) concerns.push(compactSummary(analysis.realNeed, 60) || "先确认客户最关心的问题");
    const advisorGenerationTone = advisorGenerationState === "loading"
      ? "loading"
      : advisorGenerationState === "success"
        ? "success"
        : advisorGenerationState === "error"
          ? "error"
          : advisorGenerationState === "dirty"
            ? "pending"
            : "idle";
    return <main className="shell advisor-focus-shell" data-business-pack-id={packId} data-channel={channel}>
      {channel === "wecom" ? <WeComChannelAdapter onCustomer={selectCustomer} /> : null}
      {renderCustomerContextNav(false, true)}

      <section className="advisor-focus-main">
        <section className="work-section advisor-input-section" data-testid="current-customer-pin" data-current-customer-id={customer.id}>
          <div className="section-heading"><h1>客户一句话</h1><small>{customer.name}</small></div>
          <textarea disabled={!clientReady} className="question-input" value={communication} onChange={event => updateCommunication(event.target.value)} maxLength={4000} placeholder="粘贴客户刚说的话，例如：价格有点高，我们还在比较。" aria-label="粘贴客户原话" />
          <button className="primary-action advisor-analyze-action" disabled={busy || !communication.trim()} onClick={() => void analyze()} type="button">{advisorGenerationState === "loading" ? "正在分析…" : advisorGenerationState === "error" ? "重新分析" : regenerateConfirmed ? "重新分析并覆盖修改" : "生成推荐回复"}</button>
          {advisorGenerationState !== "idle" ? <div className={`state-message advisor-generation-state ${advisorGenerationTone}`} data-testid="advisor-generation-state" data-state={advisorGenerationState} aria-live="polite">{advisorGenerationMessages[advisorGenerationState]}</div> : null}
        </section>

        {analysis ? <>
          <section className="work-section sales-judgment" aria-labelledby="sales-judgment-title">
            <div className="section-heading"><h2 id="sales-judgment-title">客户判断</h2><small>按本轮沟通判断</small></div>
            <dl className="sales-judgment-summary">
              <div><dt>客户阶段</dt><dd>{salesStage}</dd></div>
              <div><dt>成交判断</dt><dd>{salesLikelihood}</dd></div>
            </dl>
            <h3>客户关注</h3>
            <ol>{concerns.map(item => <li key={item}>{item}</li>)}</ol>
            <p className="sales-judgment-next"><span>下一步</span>{analysis.recommendedAction}</p>
          </section>
          <section className="work-section reply-section advisor-focus-reply" data-reply-context-key={replyContextValid ? createReplyContextKey(activeReplyContextBase, replyMode) : ""} data-reply-context-valid={replyContextValid ? "true" : "false"}>
            <div className="section-heading"><h2>推荐回复</h2><small>人工确认后发送</small></div>
            <div className="reply-switcher" aria-label="回复长度">{modes.map(item => <button type="button" key={item.id} className={replyMode === item.id ? "active" : ""} aria-pressed={replyMode === item.id} disabled={!replyContextValid} onClick={() => chooseReplyMode(item.id)}>{item.label}</button>)}</div>
            <label className="advisor-reply-label"><span>编辑回复</span><textarea className="reply-editor advisor-focus-reply-editor" value={manualReply} onChange={event => updateManualReply(event.target.value)} onBlur={() => void updateActiveRecord(manualReply, "已生成建议")} placeholder="选择一档回复后可直接编辑" aria-label="编辑回复" /></label>
            <div className="action-row advisor-reply-actions">
              <button className="primary-action" disabled={!replyContextValid || !manualReply.trim()} onClick={() => void copyReply()} type="button">复制回复</button>
            </div>
          </section>

          {analysis.knowledgeCitations?.length ? <section className="work-section advisor-knowledge-citations" data-testid="knowledge-citations">
            <div className="section-heading"><h2>引用来源</h2><small>企业知识库</small></div>
            <div className="record-list">{analysis.knowledgeCitations.map(citation => <article key={citation.sourceId}>
              <strong>资料：《{citation.name}》</strong>
              <p>位置：{citation.location}</p>
            </article>)}</div>
          </section> : null}

          <section className="work-section advisor-next-step-section">
            <div className="section-heading"><h2>下一步行动</h2></div>
            <p className="advisor-next-action">{analysis.recommendedAction}</p>
          </section>

          <section className="work-section advisor-recommended-materials">
            <div className="section-heading"><h2>最佳推荐资料</h2><small>最适合本次问题</small></div>
            {bestRecommendedMaterial ? <div className="weapon-list"><article key={bestRecommendedMaterial.id} className="weapon-card">
              <div className="weapon-card-main">
                <h3>{cleanWeaponTitle(bestRecommendedMaterial.title)}</h3>
                <p>{compactSummary(bestRecommendedMaterial.description, 90)}</p>
              </div>
              <div className="weapon-actions">
                <button className="secondary-action" type="button" onClick={() => void copyMaterialForCustomer(bestRecommendedMaterial)}>复制给客户</button>
                {bestRecommendedMaterial.url ? <a className="secondary-action" href={bestRecommendedMaterial.url} target="_blank" rel="noreferrer">查看资料</a> : null}
              </div>
            </article></div> : <p className="empty-hint">本次暂无合适资料</p>}
          </section>

          <details className="advisor-more-materials">
            <summary>更多资料推荐{moreRecommendedMaterials.length ? `（${moreRecommendedMaterials.length}）` : ""}</summary>
            {moreRecommendedMaterials.length ? <div className="weapon-list">{moreRecommendedMaterials.map(item => <article key={item.id} className="weapon-card">
              <div className="weapon-card-main">
                <h3>{cleanWeaponTitle(item.title)}</h3>
                <p>{compactSummary(item.description, 90)}</p>
              </div>
              <div className="weapon-actions">
                <button className="secondary-action" type="button" onClick={() => void copyMaterialForCustomer(item)}>复制给客户</button>
                {item.url ? <a className="secondary-action" href={item.url} target="_blank" rel="noreferrer">查看资料</a> : null}
              </div>
            </article>)}</div> : <p className="empty-hint">本次暂无其他合适资料</p>}
          </details>
          <details className="advisor-evidence">
            <summary>查看判断依据</summary>
            <div className="analysis-grid compact-analysis">
              <article><small>客户意图</small><p>{intentSummary}</p></article>
              <article><small>当前状态</small><p>{customerStateLabel(analysis.customerState)}</p></article>
              <article><small>判断说明</small><p>{analysis.possibility}</p></article>
              <article><small>原话摘要</small><p>{compactSummary(analysis.summary, 180) || "暂无原话摘要。"}</p></article>
              <article><small>风险细节</small>{analysis.risks.length ? <ul>{analysis.risks.map(item => <li key={item}>{item}</li>)}</ul> : <p>暂无额外风险。</p>}</article>
            </div>
          </details>
        </> : null}

        {error ? <div className="state-message error">{error}</div> : null}
        {notice ? <div className="state-message success">{notice}</div> : null}
      </section>
    </main>;
  }

  return <main className="shell advisor-focus-shell" data-business-pack-id={packId} data-channel={channel}>
    {renderCustomerContextNav(false, true)}
    <section className="advisor-focus-main">
      <section className="work-section">
        <div className="section-heading"><h2>当前页面不可用</h2></div>
        <p>请从上方选择智能回复、参谋部、武器库或跟进记录。</p>
      </section>
    </section>
  </main>;
}
