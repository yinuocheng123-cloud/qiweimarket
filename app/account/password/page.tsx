"use client";

import { FormEvent, useEffect, useState } from "react";

type Account = { email: string; name: string; role: string; enterprise: string | null; mustChangePassword: boolean };

export default function AccountPasswordPage() {
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetch("/api/account", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error("请重新登录");
      setAccount(await response.json());
    }).catch(() => { window.location.href = "/login"; });
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: form.get("currentPassword"), newPassword: form.get("newPassword"), confirmPassword: form.get("confirmPassword") })
    }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    if (!response?.ok) { setError(result?.error || "密码修改失败，请重试。"); setBusy(false); return; }
    setMessage("密码已更新，旧会话已失效。正在返回登录页…");
    window.setTimeout(() => { window.location.href = "/login"; }, 700);
  }

  return <main className="shell auth-shell"><section className="auth-card account-card">
    <p className="eyebrow">MarketClaw · 我的账号</p>
    <h1>{account?.mustChangePassword ? "首次登录，请设置个人密码" : "账号与密码"}</h1>
    <p>{account?.mustChangePassword ? "完成设置前不能进入业务页面。新密码设置后，临时凭据和其他旧会话立即失效。" : "修改密码后需要重新登录，其他旧会话同时失效。"}</p>
    {account ? <dl className="account-summary"><div><dt>账号</dt><dd>{account.email}</dd></div><div><dt>角色</dt><dd>{account.role}</dd></div><div><dt>企业</dt><dd>{account.enterprise || "平台"}</dd></div></dl> : <p role="status">正在读取账号…</p>}
    <form className="auth-actions" onSubmit={event => void submit(event)}>
      <label>{account?.mustChangePassword ? "临时凭据" : "当前密码"}<input name="currentPassword" type="password" autoComplete="current-password" required maxLength={512} /></label>
      <label>新密码<input name="newPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={512} /></label>
      <label>确认新密码<input name="confirmPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={512} /></label>
      {error ? <p role="alert">{error}</p> : null}{message ? <p role="status">{message}</p> : null}
      <button className="primary-action" type="submit" disabled={busy || !account}>{busy ? "正在保存…" : "保存新密码"}</button>
    </form>
  </section></main>;
}
