"use client";

import { useCallback, useEffect, useState } from "react";
import type { TodayBattleCustomer, TodayBattleResult } from "@/lib/today-battle";

function readableDate(value: string) {
  if (!value) return "待安排";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "待安排";
  return new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}

function customerHref(path: string, customer: TodayBattleCustomer, anchor = "") {
  const params = new URLSearchParams({ businessPackId: customer.businessPackId, customerId: customer.customerId, context: "manual" });
  return `${path}?${params.toString()}${anchor}`;
}

function BattleCustomerCard({ customer }: { customer: TodayBattleCustomer }) {
  const adviceLabel = customer.adviceState === "adopted" ? "查看已采用建议" : customer.adviceState === "completed" ? "查看下一轮动作" : "查看并采用建议";
  return <article className="today-battle-card" data-priority={customer.priority}>
    <header>
      <div><strong>{customer.name}</strong><span>{customer.stageLabel}</span></div>
      <em>{customer.priority}</em>
    </header>
    <dl>
      <div className="today-battle-reason"><dt>为什么现在要跟</dt><dd>{customer.reason}</dd></div>
      <div><dt>当前主要问题</dt><dd>{customer.currentIssue}</dd></div>
      <div><dt>风险 / 机会</dt><dd>{customer.riskOpportunity}</dd></div>
      <div className="today-battle-action"><dt>今天做什么</dt><dd>{customer.todayAction}</dd></div>
    </dl>
    <footer>
      <span>下一步时间：<time>{readableDate(customer.nextFollowUpAt)}</time></span>
      <div>
        <a className="secondary-action" href={customerHref("/wecom-sidebar/customer-sandbox", customer)}>进入客户</a>
        <a className="primary-action" href={customerHref("/wecom-sidebar/customer-sandbox", customer, "#customer-ai-advice-heading")}>{adviceLabel}</a>
      </div>
    </footer>
  </article>;
}

export function TodayBattleBoard({ initial }: { initial: TodayBattleResult }) {
  const [result, setResult] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true); setMessage("");
    const response = await fetch("/api/sales/today-battle", { cache: "no-store", headers: { "Cache-Control": "no-cache" } }).catch(() => null);
    const next = await response?.json().catch(() => null) as TodayBattleResult | { error?: string } | null;
    if (!response?.ok || !next || !("customers" in next)) setMessage("刷新失败，请稍后重试；当前列表未被修改。");
    else { setResult(next); setMessage("已读取最新客户状态并重新排序。"); }
    setRefreshing(false);
  }, [refreshing]);

  useEffect(() => {
    const onFocus = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  const visible = result.customers.length ? result.customers : result.suggestions;
  return <section className="today-battle" aria-labelledby="today-battle-title" aria-busy={refreshing}>
    <div className="today-battle-heading">
      <div><small>先跟谁 · 为什么 · 干什么</small><h2 id="today-battle-title">今日作战</h2></div>
      <button className="secondary-action" type="button" disabled={refreshing} onClick={() => void refresh()}>{refreshing ? "正在刷新…" : "刷新最新状态"}</button>
    </div>
    {result.customers.length ? <p className="today-battle-summary">已按到期计划、机会、风险与最近推进情况选出 {result.customers.length} 位客户。</p> : <div className="today-battle-empty">
      <strong>今天暂无必须处理的客户。</strong>
      <p>{result.suggestions.length ? "以下客户可作为建议关注，不属于今天必须处理。" : "当前没有需要优先推进的客户，可按既有计划继续工作。"}</p>
    </div>}
    {visible.length ? <div className="today-battle-list">{visible.map(customer => <BattleCustomerCard key={customer.customerId} customer={customer} />)}</div> : null}
    <p className="today-battle-status" role="status" aria-live="polite">{message || "列表只读取现有业务状态，不会批量调用 AI。"}</p>
  </section>;
}
