"use client";

import { useEffect, useRef, type FormEvent } from "react";
import {
  ENTERPRISE_SOURCE_LABELS,
  ENTERPRISE_SOURCE_TYPES,
  ENTERPRISE_TYPE_LABELS,
  ENTERPRISE_TYPES,
  type EnterpriseSourceType,
  type EnterpriseType
} from "@/lib/platform/enterprise-lifecycle-contract";
import type { EnterpriseCreateInput } from "@/components/platform/enterprise-types";

export function EnterpriseCreateForm({
  busy,
  onCreate,
  onCancel
}: {
  busy: boolean;
  onCreate: (input: EnterpriseCreateInput) => Promise<boolean>;
  onCancel: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstFieldRef.current?.focus();
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onCancel();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [busy, onCancel]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const created = await onCreate({
      enterpriseName: String(form.get("enterpriseName") || ""),
      enterpriseType: String(form.get("enterpriseType")) as EnterpriseType,
      sourceType: String(form.get("sourceType")) as EnterpriseSourceType,
      serviceDurationDays: Number(form.get("serviceDurationDays")),
      administratorName: String(form.get("administratorName") || ""),
      administratorEmail: String(form.get("administratorEmail") || "")
    });
    if (created) formRef.current?.reset();
  }

  return <section className="admin-dialog-panel platform-create-dialog" role="dialog" aria-modal="true" aria-labelledby="platform-create-title" aria-describedby="platform-create-description">
    <div className="admin-dialog-heading">
      <div><span className="admin-eyebrow">企业开通</span><h2 id="platform-create-title">创建企业</h2><p id="platform-create-description">录入企业和首位管理员。系统会沿用现有规则生成开通日期、正常状态和到期日期。</p></div>
      <button className="admin-dialog-close" type="button" disabled={busy} onClick={onCancel} aria-label="关闭创建企业窗口">关闭</button>
    </div>
    <form ref={formRef} className="admin-member-form" onSubmit={event => void submit(event)}>
      <label>企业名称<input ref={firstFieldRef} name="enterpriseName" required maxLength={120} autoComplete="organization" /></label>
      <label>企业类型<select name="enterpriseType" defaultValue="formal">{ENTERPRISE_TYPES.map(value => <option key={value} value={value}>{ENTERPRISE_TYPE_LABELS[value]}</option>)}</select></label>
      <label>企业来源<select name="sourceType" defaultValue="platform_created">{ENTERPRISE_SOURCE_TYPES.map(value => <option key={value} value={value}>{ENTERPRISE_SOURCE_LABELS[value]}</option>)}</select></label>
      <label>服务期限<select name="serviceDurationDays" defaultValue="365"><option value="30">30 天</option><option value="90">90 天</option><option value="365">365 天</option></select></label>
      <label>首位管理员姓名<input name="administratorName" required maxLength={80} autoComplete="name" /></label>
      <label>首位管理员邮箱<input name="administratorEmail" type="email" required maxLength={320} autoComplete="off" /></label>
      <div className="admin-form-footer"><small>系统生成 24 小时有效的一次性临时凭据；仅开通网站账号，不会创建或激活企业微信授权。</small><div className="admin-dialog-actions"><button type="button" disabled={busy} onClick={onCancel}>取消</button><button className="primary" disabled={busy}>{busy ? "正在开通…" : "确认创建"}</button></div></div>
    </form>
  </section>;
}
