"use client";

import { FormEvent, useEffect, useState } from "react";

export default function ResetPasswordPage() {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
    setToken(value);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || busy) return;
    setBusy(true); setError(""); setMessage("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/auth/password-reset/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, newPassword: form.get("newPassword"), confirmPassword: form.get("confirmPassword") })
    }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    if (!response?.ok) { setError(result?.error || "密码重设失败，请重新申请链接。"); setBusy(false); return; }
    setMessage("密码已重设，旧密码、旧会话和其他重置链接均已失效。正在返回登录页…");
    window.setTimeout(() => { window.location.href = "/login"; }, 900);
  }

  return <main className="shell auth-shell"><section className="auth-card account-card">
    <p className="eyebrow">MarketClaw · 密码找回</p>
    <h1>设置新密码</h1>
    <p>重置链接一次有效，申请后 30 分钟内使用。设置成功后需要重新登录。</p>
    {!token ? <p role="alert">重置链接无效，请返回登录页重新申请。</p> : <form className="auth-actions" onSubmit={event => void submit(event)}>
      <label>新密码<input name="newPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={512} /></label>
      <label>确认新密码<input name="confirmPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={512} /></label>
      {error ? <p role="alert">{error}</p> : null}{message ? <p role="status">{message}</p> : null}
      <button className="primary-action" type="submit" disabled={busy}>{busy ? "正在重设…" : "重设密码"}</button>
    </form>}
    <a className="link-action" href="/login">返回登录</a>
  </section></main>;
}
