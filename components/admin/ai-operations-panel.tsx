"use client";

import { useEffect, useRef, useState } from "react";
import { PageHeading } from "@/components/admin/admin-shell";

type Period = "today" | "7d" | "month";
type Totals = { calls: number; inputTokens: number | null; outputTokens: number | null; totalTokens: number | null; estimatedCost: number | null; currency: string | null; unavailableTokenCalls: number; lastSuccessAt?: string | null };
type Breakdown = Totals & { id: string; label: string; enabled?: boolean | null };
type MemberOption = { id: string; label: string; role: string; enabled: boolean };
type Usage = { notice: string; memberId: string | null; summary: Totals; memberOptions: MemberOption[]; members: Breakdown[]; features: Breakdown[]; recent: Array<{ id: string; createdAt: string; memberName: string | null; feature: string; totalTokens: number | null; tokenStatus: string; status: string }> };
type Status = { serviceStatus: "available" | "platform_configuration_required"; provider: string; model: string; runtimeConfigSource: string; billingMode: "internal_acceptance" | "platform_managed"; knowledgeEnabled: boolean; lastSuccessAt: string | null; useCases: string[] };

const featureLabels: Record<string, string> = { smart_reply: "智能回复", followup_draft: "跟进整理", knowledge_query: "知识问答", business_pack: "经营建议", other: "其他" };
function number(value: number | null) { return value === null ? "暂无可靠数据" : new Intl.NumberFormat("zh-CN").format(value); }
function time(value: string | null, empty = "暂无成功调用") { return value ? new Date(value).toLocaleString("zh-CN") : empty; }

export function AiOperationsPanel() {
  const [status, setStatus] = useState<Status | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [period, setPeriod] = useState<Period>("month");
  const [memberId, setMemberId] = useState("all");
  const [usageLoading, setUsageLoading] = useState(true);
  const [error, setError] = useState("");
  const usageRequestId = useRef(0);
  useEffect(() => {
    void fetch("/api/admin/ai/status", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error("AI 服务状态暂时无法加载");
      setStatus(await response.json());
    }).catch(reason => setError(reason instanceof Error ? reason.message : "AI 服务与用量暂时无法加载"));
  }, []);
  useEffect(() => {
    const requestId = ++usageRequestId.current;
    const controller = new AbortController();
    setUsageLoading(true); setUsage(null); setError("");
    const selected = memberId === "all" ? "" : `&memberId=${encodeURIComponent(memberId)}`;
    void fetch(`/api/admin/ai/usage?period=${period}${selected}`, { cache: "no-store", signal: controller.signal }).then(async response => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "AI 用量暂时无法加载");
      if (usageRequestId.current === requestId) setUsage(result);
    }).catch(reason => {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      if (usageRequestId.current === requestId) setError(reason instanceof Error ? reason.message : "AI 用量暂时无法加载");
    }).finally(() => { if (usageRequestId.current === requestId) setUsageLoading(false); });
    return () => controller.abort();
  }, [period, memberId]);
  const periodLabel = period === "today" ? "今日" : period === "7d" ? "最近7天" : "本月";
  return <>
    <PageHeading title="AI服务与用量" description="查看 AI 是否可用、当前模型、主要用途和真实用量。服务凭证由平台安全管理。" />
    {error ? <section className="admin-card" role="alert"><h2>加载失败</h2><p>{error}</p></section> : null}
    {!status || !usage ? <p role="status">正在加载 AI 服务与用量…</p> : <>
      <div className="admin-ai-service-grid" aria-label="AI服务状态">
        <section className="admin-card"><span>AI服务状态</span><strong>{status.serviceStatus === "available" ? "已启用" : "待平台配置"}</strong><small>{status.serviceStatus === "available" ? "当前企业可以使用平台 AI 服务" : "平台完成安全配置后即可使用，企业无需填写技术参数"}</small></section>
        <section className="admin-card"><span>当前模型</span><strong>{status.model}</strong><small>服务商：{status.provider}</small></section>
        <section className="admin-card"><span>主要用途</span><strong>{status.useCases.join("、")}</strong><small>企业知识库：{status.knowledgeEnabled ? "已启用" : "未启用"}</small></section>
        <section className="admin-card"><span>当前收费方式</span><strong>{status.billingMode === "internal_acceptance" ? "内部验收环境，不产生企业账单" : "正式收费方案由平台统一配置"}</strong><small>上游模型成本不等同于企业实际费用</small></section>
      </div>
      <section className="admin-card" aria-labelledby="ai-usage-heading" aria-busy={usageLoading}>
        <div className="admin-ai-heading"><div><span className="admin-eyebrow">AI用量</span><h2 id="ai-usage-heading">{periodLabel}真实调用统计</h2></div><div className="admin-ai-filters"><label>成员<select aria-label="成员" value={memberId} disabled={usageLoading} onChange={event => setMemberId(event.target.value)}><option value="all">全部成员</option>{usage.memberOptions.map(member => <option key={member.id} value={member.id}>{member.label}{member.enabled ? "" : "（已停用）"}</option>)}</select></label><div className="admin-ai-periods" role="group" aria-label="AI用量统计周期">{([['today', '今日'], ['7d', '7天'], ['month', '本月']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={period === value} disabled={usageLoading && period === value} onClick={() => setPeriod(value)}>{label}</button>)}</div></div></div>
        <div className="admin-ai-summary">
          <div><span>AI调用次数</span><strong>{number(usage.summary.calls)}</strong></div>
          <div><span>输入Token</span><strong>{number(usage.summary.inputTokens)}</strong><small>{usage.summary.inputTokens === null ? "服务商未返回时不估算" : "Token"}</small></div>
          <div><span>输出Token</span><strong>{number(usage.summary.outputTokens)}</strong><small>{usage.summary.outputTokens === null ? "服务商未返回时不估算" : "Token"}</small></div>
          <div><span>最近一次成功调用</span><strong className="admin-ai-timestamp">{time(usage.summary.lastSuccessAt ?? null, "本周期暂无")}</strong></div>
        </div><p className="admin-muted">{period === "7d" ? "最近7个自然日（含今日）" : period === "today" ? "按本地日期从今日0:00开始" : "按本地日期从本月1日开始"}。{usage.notice} 统计仅使用服务商真实返回值；不可用时不按字符数估算。</p>
      </section>
      <details className="admin-card"><summary>查看成员和功能用量明细</summary>
        <div className="admin-table-wrap"><table><thead><tr><th>成员</th><th>调用次数</th><th>输入量</th><th>输出量</th></tr></thead><tbody>{usage.members.length ? usage.members.map(row => <tr key={row.id}><td>{row.label}{row.enabled === false ? "（已停用）" : ""}</td><td>{row.calls}</td><td>{number(row.inputTokens)}</td><td>{number(row.outputTokens)}</td></tr>) : <tr><td colSpan={4}>本周期暂无成员调用</td></tr>}</tbody></table></div>
        <div className="admin-table-wrap"><table><thead><tr><th>功能</th><th>调用次数</th><th>总 Token</th></tr></thead><tbody>{usage.features.length ? usage.features.map(row => <tr key={row.id}><td>{featureLabels[row.label] ?? "其他"}</td><td>{row.calls}</td><td>{number(row.totalTokens)}</td></tr>) : <tr><td colSpan={3}>{periodLabel}暂无功能调用</td></tr>}</tbody></table></div>
      </details>
      <details className="admin-card"><summary>查看最近 AI 调用</summary><div className="admin-table-wrap"><table><thead><tr><th>时间</th><th>成员</th><th>功能</th><th>Token</th><th>状态</th></tr></thead><tbody>{usage.recent.length ? usage.recent.map(row => <tr key={row.id}><td className="admin-ai-timestamp">{time(row.createdAt)}</td><td>{row.memberName ?? "未知成员"}</td><td>{featureLabels[row.feature] ?? "其他"}</td><td>{row.tokenStatus === "AVAILABLE" ? number(row.totalTokens) : "暂无可靠数据"}</td><td>{row.status === "success" ? "成功" : "未成功"}</td></tr>) : <tr><td colSpan={5}>本周期暂无调用明细</td></tr>}</tbody></table></div></details>
    </>}
  </>;
}
