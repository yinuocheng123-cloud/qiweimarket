import { PageHeading } from "@/components/admin/admin-shell";
import { WecomToolbarConfiguration } from "@/components/admin/wecom-toolbar-configuration";
import { PlatformShell } from "@/components/platform/platform-shell";
import { requirePlatformAdminIdentity } from "@/lib/auth-mode";
import { buildWecomToolbarConfiguration, currentAppOrigin } from "@/lib/wecom-toolbar-configuration";

export const dynamic = "force-dynamic";

export default async function PlatformWecomToolbarPage() {
  const identity = await requirePlatformAdminIdentity();

  try {
    const items = buildWecomToolbarConfiguration(currentAppOrigin());
    return <PlatformShell administrator={{ name: identity.userName, email: identity.userEmail }}>
      <PageHeading title="企业微信聊天工具栏配置" description="复制当前环境对应的页面名称和完整地址，交由企业管理员一次性配置。" />
      <WecomToolbarConfiguration items={items} />
    </PlatformShell>;
  } catch {
    return <PlatformShell administrator={{ name: identity.userName, email: identity.userEmail }}>
      <PageHeading title="企业微信聊天工具栏配置" description="复制当前环境对应的页面名称和完整地址，交由企业管理员一次性配置。" />
      <section className="admin-card" role="alert">
        <h2>暂时无法生成配置</h2>
        <p>当前运行环境未提供有效的 APP_ORIGIN，请联系部署管理员检查应用地址配置。</p>
      </section>
    </PlatformShell>;
  }
}
