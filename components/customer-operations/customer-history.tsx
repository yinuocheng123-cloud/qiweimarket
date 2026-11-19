"use client";
import { useEffect, useState } from "react";
import styles from "./customer-operations.module.css";
import { FollowupChampionCard } from "./followup-champion-card";
import { ExportButton } from "@/components/customer-reports/report-controls";
import { beijingTime } from "@/lib/customer-report-display";
type RecordRow = { id: string; operator: string; originalCommunication: string; actionTaken: string; nextAction: string; createdAt: string; summary: string; result: string; pendingFacts: string; finalReply: string; followUpAt: string | null; usedWeapons: { id: string; title: string }[] };
export function CustomerHistory({ customerId, revision = 0 }: { customerId: string; revision?: number }) {
  const [page, setPage] = useState(1), [query, setQuery] = useState(""), [search, setSearch] = useState("");
  const [data, setData] = useState<{ records: RecordRow[]; total: number; pageSize: number } | null>(null);
  const [dates, setDates] = useState({ from: "", to: "" });
  const [dateQuery, setDateQuery] = useState({ from: "", to: "" });
  const filters = new URLSearchParams({ q: search, ...dateQuery });
  const [error, setError] = useState("");
  useEffect(() => { setPage(1); setQuery(""); setSearch(""); setDates({ from: "", to: "" }); setDateQuery({ from: "", to: "" }); }, [customerId]);
  useEffect(() => {
    const abort = new AbortController(); setData(null); setError("");
    fetch(`/api/customers/${encodeURIComponent(customerId)}/followups?page=${page}&q=${encodeURIComponent(search)}&from=${dateQuery.from}&to=${dateQuery.to}`, { cache: "no-store", signal: abort.signal })
      .then(async response => { const result = await response.json(); if (!response.ok) throw Error(result.error); if (!abort.signal.aborted) setData(result); })
      .catch(error => { if (!abort.signal.aborted) setError(error.message || "历史加载失败"); });
    return () => abort.abort();
  }, [customerId, page, search, revision, dateQuery]);
  return <section className={`${styles.panel} ${styles.form}`} aria-label="正式沟通历史">
    <h3>正式沟通历史</h3><p className={styles.muted}>按记录时间倒序。当前情况与历史分别保存；更正请新增补充记录并注明原记录，不覆盖原文。交接事件不计入沟通。</p>
    <form onSubmit={event => { event.preventDefault(); setPage(1); setSearch(query); setDateQuery({ ...dates }); }} className={styles.actions}>
      <label>查询原文、记录人或动作<input value={query} maxLength={200} onChange={event => setQuery(event.target.value)} /></label><label>开始日期（北京时间）<input type="date" value={dates.from} onChange={event => setDates({ ...dates, from: event.target.value })} /></label><label>结束日期<input type="date" value={dates.to} onChange={event => setDates({ ...dates, to: event.target.value })} /></label><button className="secondary-action">查询记录</button>
    </form>
    <ExportButton url={`/api/customers/${encodeURIComponent(customerId)}/followups/export?${filters}`} />
    <p className={styles.muted}>导出全部当前筛选记录，单次最多5,000条；销售仅可导出本人负责客户。</p>
    {error ? <p role="alert">{error}</p> : !data ? <p role="status">正在加载历史…</p> : <>
      <p role="status">共 {data.total} 条 · 第 {page} / {Math.max(1, Math.ceil(data.total / data.pageSize))} 页</p>
      {data.records.map(record => <article key={record.id} className={styles.historyEntry}>
        <p><strong>{record.operator}</strong> · <time>{beijingTime(record.createdAt)}</time></p>
        <p className={styles.historyText}>{record.originalCommunication}</p>
        {record.summary && <p>记录摘要：{record.summary}</p>}{record.result && <p>人工确认的实际结果：{record.result}</p>}
        <p>实际动作：{record.actionTaken || "未填写"}</p><p>当时下一步：{record.nextAction || "未填写"}</p>
        {record.followUpAt && <p>当时计划时间：{beijingTime(record.followUpAt)}</p>}
        {record.pendingFacts && <p>待确认内容（不是已确认事实）：{record.pendingFacts}</p>}
        {record.finalReply && <p>保存的回复（不表示已发送）：{record.finalReply}</p>}
        {record.usedWeapons.length > 0 && <p>关联资料：{record.usedWeapons.map(weapon => weapon.title).join("、")}</p>}
        <small>记录编号：{record.id}</small>
        <FollowupChampionCard customerId={customerId} recordId={record.id} />
      </article>)}
      {!data.records.length && <p>暂无匹配的正式记录。</p>}
      <div className={styles.actions}><button type="button" className="secondary-action" disabled={page <= 1} onClick={() => setPage(page - 1)}>上一页</button><button type="button" className="secondary-action" disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>下一页</button></div>
    </>}
  </section>;
}
