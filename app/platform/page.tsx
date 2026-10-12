"use client";

import { useEffect, useRef, useState } from "react";
import { PlatformShell } from "@/components/platform/platform-shell";
import { EnterpriseCreateForm } from "@/components/platform/enterprise-create-form";
import { EnterpriseLifecycleTable } from "@/components/platform/enterprise-lifecycle-table";
import type { EnterpriseCreateInput, EnterpriseLifecycleRequest, EnterpriseSummary } from "@/components/platform/enterprise-types";

const ACTION_MESSAGES: Record<EnterpriseLifecycleRequest["action"], string> = {
  update_profile: "企业运营信息已更新，到期日期已重新计算。",
  disable: "企业已停用，企业成员和现有企业会话已停止访问。",
  restore: "企业已恢复正常状态，可以重新登录和使用。",
  archive: "企业已归档，可在归档企业筛选中查询。",
  request_delete: "企业已进入删除待确认状态；本版本未删除任何数据。"
};

export default function PlatformPage() {
  const [enterprises, setEnterprises] = useState<EnterpriseSummary[]>([]);
  const [administrator, setAdministrator] = useState<{ name: string; email: string } | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingId, setPendingId] = useState("");
  const [temporaryCredential, setTemporaryCredential] = useState("");
  const createButtonRef = useRef<HTMLButtonElement>(null);

  async function reload() {
    const response = await fetch("/api/platform/enterprises", { cache: "no-store" });
    if (!response.ok) throw new Error(response.status === 401 ? "请使用平台管理员账号登录。" : "平台总后台暂时无法加载。");
    const result = await response.json();
    setEnterprises(result.enterprises);
    setAdministrator(result.platformAdministrator);
  }

  useEffect(() => {
    void reload()
      .catch(reason => setError(reason instanceof Error ? reason.message : "加载失败"))
      .finally(() => setLoading(false));
  }, []);

  async function createEnterprise(input: EnterpriseCreateInput) {
    if (busy) return false;
    setBusy(true); setError(""); setMessage("");
    const response = await fetch("/api/platform/enterprises", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    if (!response?.ok) setError(result?.error || "企业开通失败，请重试。");
    else {
      setMessage("企业、生命周期信息和首位企业管理员已安全开通。企微授权仍需单独完成。");
      setTemporaryCredential(result.temporaryCredential || "");
      await reload();
      setCreateOpen(false);
      window.setTimeout(() => createButtonRef.current?.focus(), 0);
    }
    setBusy(false);
    return Boolean(response?.ok);
  }

  async function updateLifecycle(request: EnterpriseLifecycleRequest) {
    if (pendingId) return false;
    setPendingId(request.enterpriseId); setError(""); setMessage("");
    const response = await fetch("/api/platform/enterprises", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request)
    }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    if (!response?.ok) setError(result?.error || "企业状态更新失败，请重试。");
    else {
      setMessage(ACTION_MESSAGES[request.action]);
      await reload();
    }
    setPendingId("");
    return Boolean(response?.ok);
  }

  async function enterEnterprise(enterprise: EnterpriseSummary) {
    if (pendingId) return;
    setPendingId(enterprise.id); setError(""); setMessage("");
    const response = await fetch("/api/platform/impersonation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enterpriseId: enterprise.id })
    }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    if (!response?.ok) {
      setError(result?.error || "暂时无法进入该企业，请重试。");
      setPendingId("");
      return;
    }
    window.location.assign(result.redirectTo || "/admin");
  }

  const counts = {
    active: enterprises.filter(item => item.enterpriseStatus === "active").length,
    trial: enterprises.filter(item => item.enterpriseStatus === "active" && item.enterpriseType === "trial").length,
    attention: enterprises.filter(item => item.enterpriseStatus !== "active" || item.remainingDays <= 30).length
  };

  function closeCreateDialog() {
    if (busy) return;
    setCreateOpen(false);
    window.setTimeout(() => createButtonRef.current?.focus(), 0);
  }

  return <PlatformShell administrator={administrator}>
    <header className="admin-page-heading admin-page-heading-with-action">
      <div><span className="admin-eyebrow">平台运营</span><h1>企业运营管理中心</h1><p>查看企业运营状态、服务期限和成员概况，再进入企业处理具体管理事项。</p></div>
      <button ref={createButtonRef} className="primary admin-page-primary-action" type="button" onClick={() => setCreateOpen(true)}>创建企业</button>
    </header>
    {error ? <p className="state-message error" role="alert">{error}</p> : null}
    {message ? <p className="state-message success" role="status">{message}</p> : null}
    {temporaryCredential ? <output className="temporary-credential" aria-label="首位企业管理员一次性临时凭据">{temporaryCredential}</output> : null}
    <section className="platform-operations-summary" aria-label="企业运营摘要">
      <div><span>企业总数</span><strong>{enterprises.length}</strong><small>含保留的停用与归档企业</small></div>
      <div><span>正常运营</span><strong>{counts.active}</strong><small>当前允许企业成员使用</small></div>
      <div><span>试用企业</span><strong>{counts.trial}</strong><small>仍在正常状态的试用企业</small></div>
      <div><span>需要关注</span><strong>{counts.attention}</strong><small>停用、归档或 30 天内到期</small></div>
    </section>
    {loading ? <section className="admin-loading-state" role="status" aria-live="polite"><strong>正在加载企业运营信息</strong><span>正在核对企业状态与服务期限…</span></section>
      : <EnterpriseLifecycleTable enterprises={enterprises} pendingId={pendingId} onEnter={enterEnterprise} onAction={updateLifecycle} />}
    {createOpen ? <div className="admin-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) closeCreateDialog(); }}>
      <EnterpriseCreateForm busy={busy} onCreate={createEnterprise} onCancel={closeCreateDialog} />
    </div> : null}
  </PlatformShell>;
}
