"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export function SessionActions() {
  const pathname = usePathname();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [canAccessAdmin, setCanAccessAdmin] = useState(false);

  useEffect(() => {
    if (pathname === "/login" || pathname === "/wecom/admin-identity" || pathname === "/wecom/connect") return;
    const controller = new AbortController();
    fetch("/api/admin", { cache: "no-store", signal: controller.signal })
      .then(response => setCanAccessAdmin(response.ok))
      .catch(() => setCanAccessAdmin(false));
    return () => controller.abort();
  }, [pathname]);

  if (pathname === "/login" || pathname === "/wecom/admin-identity" || pathname === "/wecom/connect") return null;

  async function logout() {
    setSubmitting(true);
    setError("");
    const response = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    if (!response?.ok) {
      setSubmitting(false);
      setError("退出失败，请重试。");
      return;
    }
    window.location.href = "/login";
  }

  const actions = <>
    <a href="/">工作台</a>
    <a href="/account/password">我的账号</a>
    {canAccessAdmin ? <a href="/admin">管理</a> : null}
    <button type="button" onClick={() => void logout()} disabled={submitting}>{submitting ? "正在退出…" : "退出登录"}</button>
    {error ? <span role="alert">{error}</span> : null}
  </>;
  const adminPage = pathname === "/admin" || pathname.startsWith("/admin/");
  return <nav className={`session-actions${pathname === "/wecom-sidebar" || pathname.startsWith("/wecom-sidebar/") ? " sales-session-actions" : ""}${pathname === "/admin" || pathname.startsWith("/admin/") ? " admin-session-actions" : ""}`} aria-label="当前会话">
    {adminPage ? <details key={pathname} className="admin-account-menu" onKeyDown={event => {
      if (event.key === "Escape") { event.currentTarget.open = false; event.currentTarget.querySelector("summary")?.focus(); }
    }}><summary>账户</summary><div className="admin-account-items">{actions}</div></details> : actions}
  </nav>;
}
