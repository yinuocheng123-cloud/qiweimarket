"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Item = { id: string; title?: string; label?: string; status?: string; enabled?: boolean };
export type Member = { id: string; name: string; email: string; role: "admin" | "sales"; enabled: boolean; identity: { mustChangePassword: boolean; temporaryCredentialExpiresAt: string | null; lastLoginAt: string | null } | null; deletion: { allowed: boolean; hasBusinessHistory: boolean } | null };
export type AdminData = {
  enterprise: { name: string };
  accessContext: { source: "enterprise" } | {
    source: "platform_impersonation";
    platformAdministrator: { name: string; email: string };
    startedAt: string;
  };
  businessPack: { name: string; enabled: boolean; lifecycle: string | null } | null;
  knowledgeSummary: { count: number; updatedAt: string | null };
  arsenal: Item[]; phrases: Item[]; stages: Item[]; actions: Item[]; members: Member[];
  knowledgeMvpEnabled: boolean;
  aiStatus?: { healthy: boolean; model: string; checkedAt: string };
};
const AdminContext = createContext<{ data: AdminData; reload: () => Promise<void> } | null>(null);
export function useAdmin() {
  const context = useContext(AdminContext);
  if (!context) throw new Error("Admin context unavailable");
  return context;
}
const adminNavigationGroups = [
  { label: "工作台", links: [["/admin", "驾驶舱"], ["/admin/followup-records", "跟进记录"]] },
  { label: "客户经营", links: [["/admin/materials", "企业经营配置"], ["/admin#customer-list", "客户管理"], ["/admin#team-overview", "团队经营"]] },
  { label: "知识与销售能力", links: [["/admin/knowledge", "企业知识库"], ["/admin/knowledge/champion", "销冠实战话术"], ["/admin/knowledge/champion/training", "销冠训练"]] },
  { label: "配置管理", links: [["/admin/members", "企业成员"], ["/admin/ai", "AI 服务与用量"], ["/admin/wecom-toolbar", "企业微信连接"]] }
] as const;
export function packStatus(pack: AdminData["businessPack"]) {
  if (!pack) return "未配置";
  if (!pack.enabled) return "已停用";
  if (pack.lifecycle === "draft") return "草稿";
  if (pack.lifecycle === "test") return "测试中";
  return "正式启用";
}
export function AdminShell({ children, testEnvironment = false }: { children: ReactNode; testEnvironment?: boolean }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [pathname]);
  const [data, setData] = useState<AdminData | null>(null);
  const [error, setError] = useState("");
  const [accessDenied, setAccessDenied] = useState(false);
  const [exiting, setExiting] = useState(false);
  async function reload() {
    const response = await fetch("/api/admin", { cache: "no-store" });
    if (response.status === 403) {
      setAccessDenied(true);
      throw new Error("销售账号可以继续使用销售工作台和智能回复；企业管理后台仅限企业管理员。");
    }
    if (!response.ok) throw new Error(response.status === 401 ? "请重新登录后再访问管理后台。" : "管理后台暂时无法加载，请重试。");
    setData(await response.json()); setError(""); setAccessDenied(false);
  }
  useEffect(() => { void reload().catch(reason => setError(reason instanceof Error ? reason.message : "加载失败，请重试。")); }, [pathname]);
  const impersonationContext = data?.accessContext.source === "platform_impersonation" ? data.accessContext : null;
  const impersonating = Boolean(impersonationContext);
  async function exitImpersonation() {
    if (!impersonating || exiting) return;
    setExiting(true); setError("");
    const response = await fetch("/api/platform/impersonation/exit", { method: "POST" }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    if (!response?.ok) {
      setError(result?.error || "退出代管失败，请重试。");
      setExiting(false);
      return;
    }
    window.location.assign(result.redirectTo || "/platform");
  }
  const batchAssignment = pathname === "/admin/customers/assignment";
  return <div className="admin-console" data-compact={pathname === "/admin" || pathname === "/admin/followup-records" || batchAssignment}>
    <a className="admin-skip" href="#admin-main">跳至页面内容</a>
    <aside className="admin-sidebar" data-menu-open={menuOpen}>
      <Link className="admin-brand" href="/admin">MarketClaw<span>企业管理</span></Link>
      <button className="admin-menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="admin-menu" onClick={() => setMenuOpen(value => !value)}>{menuOpen ? "收起导航" : "管理导航"}</button>
      <nav id="admin-menu" className="admin-navigation" aria-label="管理后台导航">{adminNavigationGroups.map(group => <section className="admin-navigation-group" aria-labelledby={`admin-nav-${group.label}`} key={group.label}>
        <span id={`admin-nav-${group.label}`} className="admin-navigation-label">{group.label}</span>
        <div>{group.links.map(([href, label]) => <Link key={href} href={href} onClick={() => setMenuOpen(false)} aria-current={pathname === href || (href === "/admin#customer-list" && batchAssignment) || (href === "/admin/materials" && pathname.startsWith("/admin/materials/")) || (href === "/admin/knowledge" && pathname.startsWith("/admin/knowledge/") && !pathname.startsWith("/admin/knowledge/champion")) ? "page" : undefined}>{label}</Link>)}</div>
      </section>)}</nav>
      {impersonating
        ? <button className="admin-return admin-return-button" type="button" disabled={exiting} onClick={() => void exitImpersonation()}>{exiting ? "正在退出…" : "退出代管返回平台"}</button>
        : <Link className="admin-return" href="/">← 返回销售助手</Link>}
    </aside>
    <div className="admin-workspace">
      <div className="admin-sticky-header">
        {impersonationContext && data ? <section className="admin-impersonation-banner" aria-label="平台代管状态">
          <div><strong>平台代管模式</strong><span>当前企业：{data.enterprise.name}</span><span>当前操作者：平台管理员 {impersonationContext.platformAdministrator.name}</span></div>
          <button type="button" disabled={exiting} onClick={() => void exitImpersonation()}>{exiting ? "正在退出…" : "退出代管"}</button>
        </section> : null}
        <header className="admin-identity" aria-label="当前企业身份">
          <details className="admin-company-info"><summary><strong>{data?.enterprise.name || (accessDenied ? "当前账号无企业管理权限" : "正在确认企业身份…")}</strong>{testEnvironment && <span className="admin-environment">本地测试</span>}<span className="admin-company-hint">企业信息⌄</span></summary>
            {data ? <div className="admin-pack"><span>经营配置：{data.businessPack?.name || "未配置"}</span><span className="admin-badge">状态：{packStatus(data.businessPack)}</span></div> : null}
          </details>
        </header>
      </div>
      <main id="admin-main" className="admin-main">
        {error ? <section className="admin-card" role="alert"><h1>{accessDenied ? "当前账号无企业管理权限" : "暂时无法打开管理后台"}</h1><p>{error}</p>{accessDenied ? null : <button className="primary" onClick={() => void reload().catch(reason => setError(reason.message))}>重新加载</button>}</section>
          : data ? <AdminContext.Provider value={{ data, reload }}>{children}</AdminContext.Provider>
          : <p role="status">正在加载管理后台…</p>}
      </main>
    </div>
  </div>;
}
export function PageHeading({ title, description }: { title: string; description: string }) {
  return <header className="admin-page-heading"><h1>{title}</h1><p>{description}</p></header>;
}
