"use client";

import { FormEvent, useEffect, useState } from "react";
import { loginTarget } from "@/lib/auth/login-target";
import { PasswordInput } from "@/components/password-input";

async function choose(identity: "test-sales" | "test-admin") {
  const response = await fetch("/api/auth/test-session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identity })
  });
  if (response.ok) window.location.href = identity === "test-admin" ? "/admin" : "/";
}

async function clearSession() {
  await fetch("/api/auth/test-session", { method: "DELETE" });
  window.location.reload();
}

function redirectTarget(role: string) {
  const requested = new URLSearchParams(window.location.search).get("redirect");
  return loginTarget(role, requested);
}

export default function LoginPage() {
  const [testAuthAvailable, setTestAuthAvailable] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loginReady, setLoginReady] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetMessage, setResetMessage] = useState("");
  const [resetError, setResetError] = useState("");
  const [resetSubmitting, setResetSubmitting] = useState(false);

  useEffect(() => {
    setLoginReady(true);
    fetch("/api/auth/test-session", { cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(result => setTestAuthAvailable(result?.testAuthAvailable === true))
      .catch(() => setTestAuthAvailable(false));
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loginReady || submitting) return;
    setError("");
    setSubmitting(true);
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: form.get("email"), password: form.get("password") })
    }).catch(() => null);
    setSubmitting(false);
    if (!response?.ok) {
      setError(response?.status === 503 ? "认证配置尚未完成，请联系管理员。" : "邮箱或密码不正确。" );
      return;
    }
    const result = await response.json().catch(() => null);
    if (result?.mustChangePassword) {
      window.location.href = "/account/password";
      return;
    }
    window.location.href = redirectTarget(result?.role || "sales");
  }

  async function requestReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (resetSubmitting) return;
    setResetSubmitting(true); setResetMessage(""); setResetError("");
    const response = await fetch("/api/auth/password-reset/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: resetEmail })
    }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    setResetSubmitting(false);
    if (!response?.ok) { setResetError(result?.error || "暂时无法发送重置邮件，请稍后再试。"); return; }
    setResetMessage(result?.message || "如果该邮箱已注册，重置邮件会在几分钟内送达。");
  }

  return <main className="shell auth-shell">
    <section className="auth-card">
      <p className="eyebrow">MarketClaw</p>
      <h1>登录客户作战台</h1>
      <p>平台管理员进入平台总后台；企业管理员进入本企业后台；员工进入本企业销售助手。</p>
      {!testAuthAvailable ? <>
      <form className="auth-actions" method="post" action="/api/auth/login" onSubmit={event => void login(event)}>
        <label>邮箱<input name="email" type="email" autoComplete="username" required maxLength={320} /></label>
        <PasswordInput label="密码" name="password" autoComplete="current-password" required maxLength={512} />
        {error ? <p role="alert">{error}</p> : null}
        <button className="primary-action" type="submit" disabled={!loginReady || submitting}>{submitting ? "正在登录…" : "登录"}</button>
      </form>
      <details className="forgot-password"><summary>忘记密码</summary><form className="auth-actions" onSubmit={event => void requestReset(event)}><p>输入注册邮箱，系统会发送一次性、30 分钟有效的重置链接。</p><label>注册邮箱<input type="email" autoComplete="email" required maxLength={320} value={resetEmail} onChange={event => setResetEmail(event.target.value)} /></label>{resetError ? <p role="alert">{resetError}</p> : null}{resetMessage ? <p role="status">{resetMessage}</p> : null}<button className="secondary-action" type="submit" disabled={resetSubmitting}>{resetSubmitting ? "正在发送…" : "发送重置邮件"}</button></form></details>
      </> : null}
      {testAuthAvailable ? <div className="auth-actions">
        <small>以下入口仅在本地测试模式可用。</small>
        <button className="secondary-action" type="button" onClick={() => void choose("test-sales")}>一键进入销售测试</button>
        <button className="secondary-action" type="button" onClick={() => void choose("test-admin")}>一键进入管理员测试</button>
        <button className="link-action" type="button" onClick={() => void clearSession()}>清除测试会话</button>
      </div> : null}
    </section>
  </main>;
}
