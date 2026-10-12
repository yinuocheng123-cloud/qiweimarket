"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const platformLinks = [
  ["/platform", "企业运营"],
  ["/platform/accounts", "企业账号"],
  ["/platform/wecom-toolbar", "企微入口配置"]
] as const;

export function PlatformShell({
  administrator,
  children
}: {
  administrator?: { name: string; email: string } | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return <div className="admin-console platform-console">
    <a className="admin-skip" href="#platform-main">跳至页面内容</a>
    <aside className="admin-sidebar">
      <Link className="admin-brand" href="/platform">MarketClaw<span>平台运营中心</span></Link>
      <nav className="admin-navigation" aria-label="平台后台导航">
        <section className="admin-navigation-group" aria-labelledby="platform-nav-operations">
          <span id="platform-nav-operations" className="admin-navigation-label">平台运营</span>
          <div>{platformLinks.map(([href, label]) => <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{label}</Link>)}</div>
        </section>
      </nav>
      <Link className="admin-return" href="/">返回登录身份首页</Link>
    </aside>
    <div className="admin-workspace">
      <header className="admin-identity" aria-label="当前平台身份">
        <div><span>当前身份</span><strong>平台管理员</strong></div>
        {administrator ? <div className="admin-pack"><span>{administrator.name}</span><span>{administrator.email}</span></div> : null}
      </header>
      <main id="platform-main" className="admin-main">{children}</main>
    </div>
  </div>;
}
