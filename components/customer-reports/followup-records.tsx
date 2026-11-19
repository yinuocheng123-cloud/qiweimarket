"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAdmin } from "@/components/admin/admin-shell";
import { FollowupChampionCard } from "@/components/customer-operations/followup-champion-card";
import type { FollowupReportData } from "@/lib/followup-report";
import { beijingTime, EXPORT_LIMIT } from "@/lib/customer-report-display";
import { ExportButton, ReportPagination, useReportData, useReportQuery } from "./report-controls";
import styles from "./reports.module.css";

export function FollowupRecords() {
  const admin = useAdmin();
  const state = useReportQuery("/api/admin/followup-records");
  const { data, error } = useReportData<FollowupReportData>(state.url, state.revision);
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 701px)");
    const sync = () => setFiltersOpen(media.matches);
    sync(); media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const activeFilters = [
    ["客户", state.query.get("q")], ["负责人", state.query.get("owner") === "unassigned" ? "未分配" : admin.data.members.find(member => member.id === state.query.get("owner"))?.name],
    ["阶段", admin.data.stages.find(stage => stage.id === state.query.get("stage"))?.label], ["跟进人员", state.query.get("operator")],
    ["开始", state.query.get("from")], ["结束", state.query.get("to")]
  ].filter(([, value]) => Boolean(value));
  return <section className={`${styles.report} ${styles.compact}`} aria-label="企业正式跟进记录">
    <header className={styles.heading}><div><h1>跟进记录</h1><p><Link href="/admin">返回驾驶舱</Link> · 北京时间</p></div><div className={styles.recordHeadingActions}><ExportButton url={`/api/admin/followup-records/export?${state.query}`} /></div></header>
    <details className={`${styles.filterPanel} ${styles.recordFilters}`} open={filtersOpen} onToggle={event => setFiltersOpen(event.currentTarget.open)}><summary>筛选记录{["q", "owner", "stage", "from", "to", "operator"].some(key => state.query.get(key)) ? " · 已筛选" : ""}</summary>
    <form className={styles.filters} key={state.query.toString()} onSubmit={event => {
      event.preventDefault(); const form = new FormData(event.currentTarget);
      state.change(Object.fromEntries(["q", "owner", "stage", "from", "to", "operator"].map(key => [key, String(form.get(key) || "")])));
    }}>
      <label>跟进开始日期<input name="from" type="date" defaultValue={state.query.get("from") || ""} /></label><label>跟进结束日期<input name="to" type="date" defaultValue={state.query.get("to") || ""} /></label>
      <label>客户名称<input name="q" maxLength={200} defaultValue={state.query.get("q") || ""} /></label>
      <label>当前负责人<select name="owner" defaultValue={state.query.get("owner") || ""}><option value="">全部负责人</option><option value="unassigned">未分配</option>{admin.data.members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
      <label>跟进人员<input name="operator" maxLength={200} placeholder="记录当时姓名" defaultValue={state.query.get("operator") || ""} /></label>
      <label>客户阶段<select name="stage" defaultValue={state.query.get("stage") || ""}><option value="">全部阶段</option>{admin.data.stages.map(stage => <option key={stage.id} value={stage.id}>{stage.label}</option>)}</select></label>
      <div className={styles.actions}><button type="submit">查询记录</button><button type="button" onClick={() => state.change({ q: "", owner: "", stage: "", from: "", to: "", operator: "" })}>重置</button><button type="button" onClick={state.refresh}>刷新</button></div>
    </form></details>
    {activeFilters.length > 0 && <div className={styles.filterChips} aria-label="当前筛选条件">{activeFilters.map(([label, value]) => <span key={label}>{label}：{value}</span>)}</div>}
    <div className={styles.exportToolbar}><details className={styles.exportHelp}><summary>导出全部筛选结果 ⓘ</summary><p className={styles.note}>不受分页限制。单次最多 {EXPORT_LIMIT.toLocaleString()} 条、16MB 正文；超限请按日期或客户分批。</p></details></div>
    {error ? <p role="alert">{error} <button onClick={state.refresh}>重试</button></p> : !data ? <p role="status">正在读取正式记录…</p> : <>
      <ReportPagination {...data} onPage={page => state.change({ page: String(page) })} />
      {!data.records.length && <div className={styles.empty}>暂无匹配的正式跟进记录。未确认建议和复制动作不会出现在这里。</div>}
      <div className={styles.recordList}>{data.records.map(record => <details key={record.id} className={styles.record}>
        <summary className={styles.rowSummary}>
          <span className={styles.customerTitle}><Link href={`/wecom-sidebar/customer-sandbox?customerId=${encodeURIComponent(record.customer.id)}&context=manual`}>{record.customer.name}</Link><span>{record.customer.currentStage?.label || record.customer.stage}</span></span>
          <span className={styles.rowMeta}><span><time>{beijingTime(record.createdAt)}</time> · 跟进：{record.operator}</span><span>当前负责人：{record.customer.owner?.name || "未分配"}</span></span>
          <span className={styles.rowPreview}>{record.result ? `实际结果：${record.result}` : record.summary ? `沟通摘要：${record.summary}` : record.originalCommunication || "未填写沟通原文"}</span><span className={styles.disclosure}>完整记录</span>
        </summary>
        <div className={styles.detailsBody}>
          <h3>沟通原文</h3><p className={styles.original}>{record.originalCommunication}</p>
          <dl><div><dt>沟通摘要</dt><dd>{record.summary || "未填写"}</dd></div><div><dt>实际结果</dt><dd>{record.result || "未填写"}</dd></div><div><dt>实际动作</dt><dd>{record.actionTaken || "未填写"}</dd></div><div><dt>下一步动作</dt><dd>{record.nextAction || "未填写"}</dd></div><div><dt>当时计划时间</dt><dd>{beijingTime(record.followUpAt) || "未安排"}</dd></div></dl>
          {record.pendingFacts && <p>待确认事项：{record.pendingFacts}</p>}{record.usedWeapons.length > 0 && <p>使用资料：{record.usedWeapons.map(item => item.title).join("、")}</p>}{record.finalReply && <p>保存的回复（未证实已发送）：{record.finalReply}</p>}<p className={styles.note}>记录编号：{record.id}</p>
          <FollowupChampionCard customerId={record.customer.id} recordId={record.id} />
        </div>
      </details>)}</div>
    </>}
  </section>;
}
