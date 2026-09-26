"use client";

import { FormEvent, useEffect, useState } from "react";
import { loginTarget } from "@/lib/auth/login-target";

async function choose(identity: "test-sales" | "test-admin") {
  await fetch("/api/auth/test-session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identity })
  });
  window.location.href = "/";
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

  useEffect(() => {
    fetch("/api/auth/test-session", { cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(result => setTestAuthAvailable(result?.testAuthAvailable === true))
      .catch(() => setTestAuthAvailable(false));
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
    window.location.href = redirectTarget(result?.role || "sales");
  }

  return <main className="shell auth-shell">
    <section className="auth-card">
      <p className="eyebrow">MarketClaw</p>
      <h1>登录客户作战台</h1>
      <p>平台管理员进入平台总后台；企业管理员进入本企业后台；员工进入本企业销售助手。</p>
      <form className="auth-actions" onSubmit={event => void login(event)}>
        <label>邮箱<input name="email" type="email" autoComplete="username" required maxLength={320} /></label>
        <label>密码<input name="password" type="password" autoComplete="current-password" required maxLength={512} /></label>
        {error ? <p role="alert">{error}</p> : null}
        <button className="primary-action" type="submit" disabled={submitting}>{submitting ? "正在登录…" : "登录"}</button>
      </form>
      {testAuthAvailable ? <div className="auth-actions">
        <small>以下入口仅在本地测试模式可用。</small>
        <button className="secondary-action" type="button" onClick={() => void choose("test-sales")}>进入销售测试</button>
        <button className="secondary-action" type="button" onClick={() => void choose("test-admin")}>进入管理员测试</button>
        <button className="link-action" type="button" onClick={() => void clearSession()}>清除测试会话</button>
      </div> : null}
    </section>
  </main>;
}
