"use client";
import { useState, type FormEvent } from "react";
import { PageHeading, useAdmin, type Member } from "@/components/admin/admin-shell";
import { TemporaryCredentialFields, type TemporaryCredentialMode } from "@/components/admin/temporary-credential-fields";

function MemberRow({ member, onSaved }: { member: Member; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(member.name);
  const [email, setEmail] = useState(member.email);
  const [role, setRole] = useState(member.role);
  const [enabled, setEnabled] = useState(member.enabled);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [temporaryCredential, setTemporaryCredential] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const [credentialMode, setCredentialMode] = useState<TemporaryCredentialMode>("manual");
  const [manualCredential, setManualCredential] = useState("");
  const [confirmCredential, setConfirmCredential] = useState("");
  async function save() {
    setBusy(true); setMessage("");
    const response = await fetch("/api/admin", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "member", id: member.id, name, email, role, enabled })
    }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    if (!response?.ok) setMessage(result?.error || "成员更新失败，请重试。");
    else { setMessage("已保存"); await onSaved(); }
    setBusy(false);
  }
  async function resetPassword(event: FormEvent) {
    event.preventDefault();
    if (credentialMode === "manual" && manualCredential !== confirmCredential) { setMessage("两次输入的临时密码不一致"); return; }
    if (!window.confirm(`确认重置 ${member.name} 的密码？其旧密码与旧会话将立即失效。`)) return;
    setBusy(true); setMessage(""); setTemporaryCredential("");
    const credentialBody = credentialMode === "manual" ? { temporaryCredential: manualCredential, confirmTemporaryCredential: confirmCredential } : {};
    const response = await fetch("/api/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "member", action: "reset_password", id: member.id, ...credentialBody }) }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    if (!response?.ok) setMessage(result?.error || "密码重置失败，请重试。");
    else {
      setTemporaryCredential(result.temporaryCredential || "");
      setMessage(result.temporaryCredential ? "一次性临时凭据已生成，请立即安全交付。关闭后无法再次查看。" : "临时密码已设置；系统未保存或返回明文。请按既定安全渠道交付。");
      setManualCredential(""); setConfirmCredential(""); setCredentialMode("manual"); setResetOpen(false);
      await onSaved();
    }
    setBusy(false);
  }
  async function remove() {
    if (!member.deletion?.allowed || !window.confirm(`确认删除从未产生业务数据的成员 ${member.name}？`)) return;
    setBusy(true); setMessage("");
    const response = await fetch("/api/admin", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "member", id: member.id }) }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    if (!response?.ok) setMessage(result?.error || "成员删除失败，请重试。");
    else await onSaved();
    setBusy(false);
  }
  const unchanged = name === member.name && email === member.email && role === member.role && enabled === member.enabled;
  return <tr><td><input aria-label={`${member.name}的姓名`} value={name} maxLength={80} onChange={event => setName(event.target.value)} /><small className="admin-user-id">{member.id}</small></td><td><input type="email" aria-label={`${member.name}的账号`} value={email} maxLength={320} onChange={event => setEmail(event.target.value)} /></td>
    <td><select aria-label={`${member.name}的角色`} value={role} onChange={event => setRole(event.target.value as "admin" | "sales")}><option value="admin">管理员</option><option value="sales">销售</option></select></td>
    <td><select aria-label={`${member.name}的状态`} value={enabled ? "enabled" : "disabled"} onChange={event => setEnabled(event.target.value === "enabled")}><option value="enabled">已启用</option><option value="disabled">已停用</option></select></td>
    <td><div className="member-actions"><button type="button" disabled={busy || unchanged || !name.trim() || !email.trim()} onClick={() => void save()}>{busy ? "处理中…" : "保存"}</button><button type="button" disabled={busy} onClick={() => setResetOpen(value => !value)}>重置密码</button><button type="button" disabled={busy || !member.deletion?.allowed} title={member.deletion?.allowed ? "删除未产生业务数据的成员" : "已有业务历史，只能停用"} onClick={() => void remove()}>删除</button></div>
      {resetOpen ? <form className="admin-member-form" onSubmit={event => void resetPassword(event)}><TemporaryCredentialFields labelPrefix={`${member.name} · `} mode={credentialMode} onModeChange={setCredentialMode} password={manualCredential} onPasswordChange={setManualCredential} confirmation={confirmCredential} onConfirmationChange={setConfirmCredential} /><div className="admin-form-footer"><small>有效期 24 小时，首次登录必须改密。</small><button className="primary" disabled={busy}>{busy ? "正在设置…" : "确认重置"}</button><button type="button" disabled={busy} onClick={() => setResetOpen(false)}>取消</button></div></form> : null}
      {message ? <small className={message === "已保存" || message.startsWith("临时密码已设置") || message.startsWith("一次性临时凭据已生成") ? "member-save-ok" : "member-save-error"} role="status">{message}</small> : null}{temporaryCredential ? <output className="temporary-credential" aria-label={`${member.name}的一次性临时凭据`}>{temporaryCredential}</output> : null}</td>
  </tr>;
}
export default function MembersPage() {
  const { data, reload } = useAdmin();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("sales");
  const [temporaryCredential, setTemporaryCredential] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [credentialMode, setCredentialMode] = useState<TemporaryCredentialMode>("manual");
  const [manualCredential, setManualCredential] = useState("");
  const [confirmCredential, setConfirmCredential] = useState("");
  async function addMember(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      if (credentialMode === "manual" && manualCredential !== confirmCredential) throw new Error("两次输入的临时密码不一致");
      const credentialBody = credentialMode === "manual" ? { temporaryCredential: manualCredential, confirmTemporaryCredential: confirmCredential } : {};
      const response = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "member", name, email, role, ...credentialBody }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "成员创建失败，请重试。");
      setName(""); setEmail(""); setManualCredential(""); setConfirmCredential(""); setCredentialMode("manual");
      setTemporaryCredential(result.temporaryCredential || "");
      setMessage(result.temporaryCredential ? "成员已创建。请立即安全交付下方一次性临时凭据，首次登录后必须设置个人密码。" : "成员已创建，手工临时密码已生效；系统未保存或返回明文。首次登录后必须设置个人密码。");
      await reload();
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "成员创建失败，请重试。"); }
    finally { setBusy(false); }
  }
  return <>
    <PageHeading title="成员与角色" description="成员可以新增、修改、停用、恢复和调整系统角色。" />
    <section className="admin-card"><h2>系统角色</h2><p>当前提供“管理员”和“销售”两种系统角色。系统角色不可删除，本版本不支持自定义角色。</p></section>
    <section className="admin-card"><h2 id="new-member">新增成员</h2>
      <form onSubmit={addMember} className="admin-member-form">
        <label>姓名<input value={name} onChange={event => setName(event.target.value)} required maxLength={80} autoComplete="off" /></label>
        <label>邮箱 / 账号<input type="email" value={email} onChange={event => setEmail(event.target.value)} required maxLength={320} autoComplete="off" /></label>
        <label>角色<select value={role} onChange={event => setRole(event.target.value)}><option value="sales">销售（sales）</option><option value="admin">管理员（admin）</option></select></label>
        <TemporaryCredentialFields mode={credentialMode} onModeChange={setCredentialMode} password={manualCredential} onPasswordChange={setManualCredential} confirmation={confirmCredential} onConfirmationChange={setConfirmCredential} />
        <div className="admin-form-footer"><small>临时密码有效 24 小时；数据库只保存哈希，首次登录必须改密。</small><button className="primary" disabled={busy || !name.trim() || !email.trim()}>{busy ? "正在创建…" : "新增成员"}</button></div>
      </form>
      {message ? <p role="status" className={"state-message " + (message.startsWith("成员已创建") ? "success" : "error")}>{message}</p> : null}
      {temporaryCredential ? <output className="temporary-credential" aria-label="新成员一次性临时凭据">{temporaryCredential}</output> : null}
    </section>
    <section className="admin-card"><h2>已有成员 <small>{data.members.length} 人</small></h2>
      <div className="admin-table-wrap"><table><thead><tr><th>姓名</th><th>账号</th><th>角色</th><th>状态</th><th>操作</th></tr></thead><tbody>{data.members.map(member => <MemberRow key={`${member.id}-${member.role}-${member.enabled}`} member={member} onSaved={reload} />)}</tbody></table></div>
      <p className="admin-muted">只有从未产生客户、跟进、作战或其他业务历史的成员才能删除；其余成员只能停用。不能停用、降权或删除最后一名已启用的企业管理员。密码只能重置，不能查看。多企业或平台身份的登录邮箱须由平台管理员统一修改。</p>
      {!data.members.length ? <p className="empty-hint">暂无成员，请在上方添加。</p> : null}
    </section>
  </>;
}
