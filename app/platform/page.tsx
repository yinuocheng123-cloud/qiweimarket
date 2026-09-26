"use client";

import { useEffect, useState, type FormEvent } from "react";
import { PlatformShell } from "@/components/platform/platform-shell";

type EnterpriseSummary = {
  id: string;
  name: string;
  createdAt: string;
  memberCount: number;
  activeAdministratorCount: number;
  wecomAuthorizationCount: number;
  websiteProvisionedAt: string | null;
};

export default function PlatformPage() {
  const [enterprises, setEnterprises] = useState<EnterpriseSummary[]>([]);
  const [administrator, setAdministrator] = useState<{ name: string; email: string } | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [enteringEnterpriseId, setEnteringEnterpriseId] = useState("");

  async function reload() {
    const response = await fetch("/api/platform/enterprises", { cache: "no-store" });
    if (!response.ok) throw new Error(response.status === 401 ? "请使用平台管理员账号登录。" : "平台总后台暂时无法加载。");
    const result = await response.json();
    setEnterprises(result.enterprises);
    setAdministrator(result.platformAdministrator);
  }

  useEffect(() => { void reload().catch(reason => setError(reason instanceof Error ? reason.message : "加载失败")); }, []);

  async function createEnterprise(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    setBusy(true); setError(""); setMessage("");
    const form = new FormData(formElement);
    const response = await fetch("/api/platform/enterprises", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enterpriseName: form.get("enterpriseName"),
        administratorName: form.get("administratorName"),
        administratorEmail: form.get("administratorEmail"),
        administratorPassword: form.get("administratorPassword")
      })
    }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    if (!response?.ok) setError(result?.error || "企业开通失败，请重试。");
    else {
      formElement.reset();
      setMessage("企业和首位企业管理员已安全开通。企微授权仍需单独完成。");
      await reload();
    }
    setBusy(false);
  }

  async function enterEnterprise(enterprise: EnterpriseSummary) {
    if (enteringEnterpriseId) return;
    setEnteringEnterpriseId(enterprise.id); setError(""); setMessage("");
    const response = await fetch("/api/platform/impersonation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enterpriseId: enterprise.id })
    }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    if (!response?.ok) {
      setError(result?.error || "暂时无法进入该企业，请重试。");
      setEnteringEnterpriseId("");
      return;
    }
    window.location.assign(result.redirectTo || "/admin");
  }

  return <PlatformShell administrator={administrator}>
    <div className="admin-page-heading"><h1>企业管理</h1><p>正常状态只查看企业元信息；“进入企业”会建立有明确企业范围和审计记录的平台代管会话。</p></div>
    {error ? <p className="state-message error" role="alert">{error}</p> : null}
    {message ? <p className="state-message success" role="status">{message}</p> : null}
    <section className="admin-card"><h2>开通企业</h2>
      <form className="admin-member-form" onSubmit={event => void createEnterprise(event)}>
        <label>企业名称<input name="enterpriseName" required maxLength={120} autoComplete="organization" /></label>
        <label>首位管理员姓名<input name="administratorName" required maxLength={80} autoComplete="name" /></label>
        <label>首位管理员邮箱<input name="administratorEmail" type="email" required maxLength={320} autoComplete="off" /></label>
        <label>初始化密码<input name="administratorPassword" type="password" required minLength={12} maxLength={512} autoComplete="new-password" /></label>
        <div className="admin-form-footer"><small>网站账号开通不会创建或激活企业微信授权。</small><button className="primary" disabled={busy}>{busy ? "正在开通…" : "创建企业并开通管理员"}</button></div>
      </form>
    </section>
    <section className="admin-card"><h2>企业列表 <small>{enterprises.length} 家</small></h2>
      <div className="admin-table-wrap"><table><thead><tr><th>企业</th><th>成员</th><th>有效管理员</th><th>网站开通</th><th>企微授权记录</th><th>代管</th></tr></thead>
        <tbody>{enterprises.map(enterprise => <tr key={enterprise.id}><td><strong>{enterprise.name}</strong><small className="admin-user-id">{enterprise.id}</small></td><td>{enterprise.memberCount}</td><td>{enterprise.activeAdministratorCount}</td><td>{enterprise.websiteProvisionedAt ? "已记录" : "历史/企微来源"}</td><td>{enterprise.wecomAuthorizationCount}</td><td><button type="button" className="admin-enter-enterprise" disabled={Boolean(enteringEnterpriseId)} onClick={() => void enterEnterprise(enterprise)}>{enteringEnterpriseId === enterprise.id ? "正在进入…" : "进入企业"}</button></td></tr>)}</tbody>
      </table></div>
      {!enterprises.length ? <p className="empty-hint">尚未开通企业。</p> : null}
    </section>
  </PlatformShell>;
}
