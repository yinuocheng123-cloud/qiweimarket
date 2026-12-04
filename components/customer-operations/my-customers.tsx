"use client";
import { useEffect, useState } from "react";
import { beijingTime } from "@/lib/customer-report-display";
type Customer = { id: string; name: string; nextAction: string; nextFollowUpAt: string };
// reselect：固定重选页专用，改走服务端强制“只看本人客户”的只读接口，并默认展开列表。
export function MyCustomers({ reselect = false }: { reselect?: boolean }) {
  const [page, setPage] = useState(1), [revision, setRevision] = useState(0);
  const [data, setData] = useState<{ customers: Customer[]; hasMore: boolean } | null>(null), [error, setError] = useState("");
  useEffect(() => {
    const abort = new AbortController(); setData(null); setError("");
    fetch(reselect ? `/api/sales/my-customers?page=${page}` : `/api/customers?scope=mine&page=${page}`, { cache: "no-store", signal: abort.signal }).then(async response => {
      const result = await response.json(); if (!response.ok) throw Error(result.error); if (!abort.signal.aborted) setData(result);
    }).catch(error => { if (!abort.signal.aborted) setError(error.message); });
    return () => abort.abort();
  }, [page, revision, reselect]);
  useEffect(() => { const refresh = () => setRevision(value => value + 1); window.addEventListener("focus", refresh); return () => window.removeEventListener("focus", refresh); }, []);
  return <details open={reselect || undefined}><summary>我的客户 · 按当前负责人</summary><button className="secondary-action" onClick={() => setRevision(value => value + 1)}>刷新我的客户</button>
    {error ? <p role="alert">{error}</p> : !data ? <p role="status">正在加载…</p> : <>
      {data.customers.map(customer => {
        const planned = beijingTime(customer.nextFollowUpAt);
        const today = beijingTime(new Date()).slice(0, 10);
        const status = planned.slice(0, 10) < today ? "已逾期" : planned.slice(0, 10) === today ? "今日应跟进" : "待跟进";
        return <p key={customer.id}><a href={`/wecom-sidebar/customer-sandbox?customerId=${encodeURIComponent(customer.id)}&context=manual`}>{customer.name}</a> · {customer.nextAction || "下一步待安排"} · {planned ? `${status} ${planned}（北京时间）` : "时间待安排"}</p>;
      })}
      {!data.customers.length && <p>暂无由你负责的客户。</p>}
      <button className="secondary-action" disabled={page === 1} onClick={() => setPage(page - 1)}>上一页客户</button><span>第 {page} 页</span><button className="secondary-action" disabled={!data.hasMore} onClick={() => setPage(page + 1)}>下一页客户</button>
    </>}
  </details>;
}
