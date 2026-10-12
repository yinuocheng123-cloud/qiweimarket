"use client";

import { useMemo, useState } from "react";
import {
  ENTERPRISE_SOURCE_LABELS,
  ENTERPRISE_SOURCE_TYPES,
  ENTERPRISE_STATUS_LABELS,
  ENTERPRISE_TYPE_LABELS,
  ENTERPRISE_TYPES,
  type EnterpriseSourceType,
  type EnterpriseType
} from "@/lib/platform/enterprise-lifecycle-contract";
import type { EnterpriseLifecycleRequest, EnterpriseSummary } from "@/components/platform/enterprise-types";

type Filter = "active" | "trial" | "disabled" | "archived";
type ConfirmableAction = "disable" | "restore" | "archive";
const FILTERS: Array<[Filter, string]> = [["active", "正常企业"], ["trial", "试用企业"], ["disabled", "停用企业"], ["archived", "归档企业"]];

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

function remainingLabel(days: number) {
  if (days < 0) return `已到期 ${Math.abs(days)} 天`;
  if (days === 0) return "今天到期";
  return `${days} 天`;
}

export function EnterpriseLifecycleTable({
  enterprises,
  pendingId,
  onEnter,
  onAction
}: {
  enterprises: EnterpriseSummary[];
  pendingId: string;
  onEnter: (enterprise: EnterpriseSummary) => Promise<void>;
  onAction: (request: EnterpriseLifecycleRequest) => Promise<boolean>;
}) {
  const [filter, setFilter] = useState<Filter>("active");
  const [expandedId, setExpandedId] = useState("");
  const [editId, setEditId] = useState("");
  const [deleteId, setDeleteId] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [confirmation, setConfirmation] = useState<{ enterprise: EnterpriseSummary; action: ConfirmableAction } | null>(null);
  const filtered = useMemo(() => enterprises.filter(enterprise => {
    if (filter === "trial") return enterprise.enterpriseType === "trial" && enterprise.enterpriseStatus === "active";
    if (filter === "active") return enterprise.enterpriseType !== "trial" && enterprise.enterpriseStatus === "active";
    return enterprise.enterpriseStatus === filter;
  }), [enterprises, filter]);

  async function confirmLifecycleAction() {
    if (!confirmation) return;
    const saved = await onAction({ enterpriseId: confirmation.enterprise.id, action: confirmation.action });
    if (saved) setConfirmation(null);
  }

  function confirmationCopy(action: ConfirmableAction) {
    if (action === "disable") return { title: "确认停用企业", detail: "企业成员将立即无法登录或使用业务功能，已有数据和配置会完整保留。", button: "确认停用" };
    if (action === "archive") return { title: "确认归档企业", detail: "企业将退出默认列表并停止日常使用，历史数据仍可查询。", button: "确认归档" };
    return { title: "确认恢复企业", detail: "企业将恢复正常状态，成员可以重新登录和继续使用。", button: "确认恢复" };
  }

  async function saveProfile(enterprise: EnterpriseSummary, form: HTMLFormElement) {
    const values = new FormData(form);
    const saved = await onAction({
      enterpriseId: enterprise.id,
      action: "update_profile",
      enterpriseName: String(values.get("enterpriseName") || "").trim(),
      enterpriseType: String(values.get("enterpriseType")) as EnterpriseType,
      sourceType: String(values.get("sourceType")) as EnterpriseSourceType,
      serviceDurationDays: Number(values.get("serviceDurationDays"))
    });
    if (saved) setEditId("");
  }

  async function requestDeletion(enterprise: EnterpriseSummary) {
    if (deleteConfirmation !== enterprise.name) return;
    const saved = await onAction({ enterpriseId: enterprise.id, action: "request_delete" });
    if (saved) { setDeleteId(""); setDeleteConfirmation(""); }
  }

  return <section className="admin-card platform-enterprise-list" aria-labelledby="enterprise-list-title">
    <div className="platform-section-heading">
      <div><span className="admin-eyebrow">企业运营</span><h2 id="enterprise-list-title">企业列表 <small>{filtered.length} 家</small></h2><p>进入企业是主要操作；状态维护收纳在“更多操作”中。到期日期仅用于运营管理，不会自动停用或计费。</p></div>
      <div className="platform-filters" aria-label="企业列表筛选">{FILTERS.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}<span>{enterprises.filter(enterprise => value === "trial" ? enterprise.enterpriseType === "trial" && enterprise.enterpriseStatus === "active" : value === "active" ? enterprise.enterpriseType !== "trial" && enterprise.enterpriseStatus === "active" : enterprise.enterpriseStatus === value).length}</span></button>)}</div>
    </div>
    <div className="admin-table-wrap"><table><caption className="admin-visually-hidden">企业运营状态与管理操作</caption><thead><tr><th>企业名称</th><th>类型 / 状态</th><th>BusinessPack</th><th>服务期限</th><th>操作</th></tr></thead>
      {filtered.map(enterprise => {
        const expanded = expandedId === enterprise.id;
        return <tbody key={enterprise.id} className="platform-enterprise-row-group">
          <tr><td data-label="企业"><strong className="platform-enterprise-name" title={enterprise.name}>{enterprise.name}</strong><small className="admin-user-id">{enterprise.memberCount} 位成员 · {enterprise.activeAdministratorCount} 位有效管理员</small></td><td data-label="类型 / 状态"><div className="platform-enterprise-state"><span className="platform-table-text" title={ENTERPRISE_TYPE_LABELS[enterprise.enterpriseType]}>{ENTERPRISE_TYPE_LABELS[enterprise.enterpriseType]}</span><span className={`platform-status platform-status-${enterprise.enterpriseStatus}`}>{ENTERPRISE_STATUS_LABELS[enterprise.enterpriseStatus]}</span></div>{enterprise.deletionRequestedAt ? <small className="platform-delete-pending">删除待确认</small> : null}</td><td data-label="BusinessPack"><span className="platform-table-text" title={enterprise.businessPackName ?? "未配置"}>{enterprise.businessPackName ?? "未配置"}</span></td><td data-label="服务期限" className={enterprise.remainingDays < 0 ? "platform-expired" : undefined}><div className="platform-service-window"><strong>{remainingLabel(enterprise.remainingDays)}</strong><small>至 {formatDate(enterprise.expireAt)}</small></div></td><td data-label="操作"><div className="platform-primary-actions"><button type="button" className="admin-enter-enterprise" disabled={Boolean(pendingId) || enterprise.enterpriseStatus !== "active"} onClick={() => void onEnter(enterprise)}>{pendingId === enterprise.id ? "正在进入…" : "进入企业"}</button><button className="admin-secondary-button" type="button" aria-expanded={expanded} aria-controls={`enterprise-actions-${enterprise.id}`} onClick={() => { setExpandedId(expanded ? "" : enterprise.id); setEditId(""); setDeleteId(""); setConfirmation(null); }}>{expanded ? "收起" : "更多操作"}</button></div></td></tr>
          {expanded ? <tr className="platform-enterprise-details-row"><td colSpan={5}><div id={`enterprise-actions-${enterprise.id}`} className="platform-lifecycle-panel">
            <dl className="platform-enterprise-facts">
              <div><dt>tenant ID</dt><dd><code>{enterprise.id}</code></dd></div>
              <div><dt>开通日期</dt><dd>{formatDate(enterprise.activatedAt)}</dd></div>
              <div><dt>到期日期</dt><dd>{formatDate(enterprise.expireAt)}</dd></div>
              <div><dt>剩余天数</dt><dd>{remainingLabel(enterprise.remainingDays)}</dd></div>
              <div><dt>最后活跃</dt><dd>{formatDate(enterprise.lastActiveAt)}</dd></div>
            </dl>
            <div className="platform-lifecycle-actions">
              <button type="button" onClick={() => setEditId(editId === enterprise.id ? "" : enterprise.id)}>编辑运营信息</button>
              {enterprise.enterpriseStatus === "active" ? <button type="button" onClick={() => setConfirmation({ enterprise, action: "disable" })}>停用企业</button> : <button type="button" onClick={() => setConfirmation({ enterprise, action: "restore" })}>恢复企业</button>}
              {enterprise.enterpriseStatus !== "archived" ? <button type="button" onClick={() => setConfirmation({ enterprise, action: "archive" })}>归档企业</button> : null}
              {enterprise.enterpriseStatus === "archived" && !enterprise.deletionRequestedAt ? <button type="button" className="admin-danger-action" onClick={() => { setDeleteId(enterprise.id); setDeleteConfirmation(""); }}>删除保护入口</button> : null}
            </div>
            {confirmation?.enterprise.id === enterprise.id ? <div className="admin-inline-dialog" role="alertdialog" aria-labelledby={`lifecycle-confirm-${enterprise.id}`}>
              <div><strong id={`lifecycle-confirm-${enterprise.id}`}>{confirmationCopy(confirmation.action).title}</strong><p><b>{enterprise.name}</b>：{confirmationCopy(confirmation.action).detail}</p></div>
              <div><button type="button" onClick={() => setConfirmation(null)}>取消</button><button type="button" className={confirmation.action === "restore" ? "primary" : "admin-danger-action"} disabled={pendingId === enterprise.id} onClick={() => void confirmLifecycleAction()}>{pendingId === enterprise.id ? "处理中…" : confirmationCopy(confirmation.action).button}</button></div>
            </div> : null}
            {editId === enterprise.id ? <form className="platform-lifecycle-editor" onSubmit={event => { event.preventDefault(); void saveProfile(enterprise, event.currentTarget); }}>
              <label>企业名称<input name="enterpriseName" defaultValue={enterprise.name} required maxLength={120} /></label>
              <label>企业类型<select name="enterpriseType" defaultValue={enterprise.enterpriseType}>{ENTERPRISE_TYPES.map(value => <option key={value} value={value}>{ENTERPRISE_TYPE_LABELS[value]}</option>)}</select></label>
              <label>企业来源<select name="sourceType" defaultValue={enterprise.sourceType}>{ENTERPRISE_SOURCE_TYPES.map(value => <option key={value} value={value}>{ENTERPRISE_SOURCE_LABELS[value]}</option>)}</select></label>
              <label>服务期限（天）<input name="serviceDurationDays" type="number" min="1" max="3650" defaultValue={enterprise.serviceDurationDays} required /></label>
              <div><small>企业名称只修改当前 tenant 的展示，不合并企业、成员或业务数据；到期日期按“开通日期 + 服务期限”重新计算。</small><button className="primary" disabled={pendingId === enterprise.id}>{pendingId === enterprise.id ? "保存中…" : "保存运营信息"}</button></div>
            </form> : null}
            {deleteId === enterprise.id ? <div className="platform-delete-confirm" role="alertdialog" aria-labelledby={`delete-title-${enterprise.id}`}>
              <strong id={`delete-title-${enterprise.id}`}>二次确认：仅进入删除待确认状态</strong>
              <p>本版本不会删除数据库、知识库、配置或历史记录。请输入企业全名 <b>{enterprise.name}</b> 以确认。</p>
              <label>企业全名<input value={deleteConfirmation} onChange={event => setDeleteConfirmation(event.target.value)} autoFocus /></label>
              <div><button type="button" onClick={() => { setDeleteId(""); setDeleteConfirmation(""); }}>取消</button><button type="button" className="admin-danger-action" disabled={deleteConfirmation !== enterprise.name || pendingId === enterprise.id} onClick={() => void requestDeletion(enterprise)}>确认进入删除待确认</button></div>
            </div> : null}
          </div></td></tr> : null}
        </tbody>;
      })}
    </table></div>
    {!filtered.length ? <div className="admin-empty-state" role="status"><h3>当前筛选没有企业</h3><p>可切换其他状态筛选查看保留的企业记录。</p></div> : null}
  </section>;
}
