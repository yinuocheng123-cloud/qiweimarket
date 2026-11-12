import { readSetupSnapshot } from "@/lib/wecom/setup-status";
import { WecomSetupChecks } from "@/components/admin/wecom-setup-checks";
import { PageHeading } from "@/components/admin/admin-shell";
import { WecomConnectionOverview } from "@/components/admin/wecom-toolbar-configuration";
import { requireAdminIdentity } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";
import { buildWecomToolbarConfiguration } from "@/lib/wecom-toolbar-configuration";
import { configuredSuiteId } from "@/lib/wecom/configuration";

export const dynamic = "force-dynamic";

export default async function WecomConnectionPage() {
  const identity = await requireAdminIdentity();
  const toolbarItems = buildWecomToolbarConfiguration("https://market.zhengmu.cn");
  const localAcceptance = process.env.NODE_ENV !== "production";
  const authorization = await prisma.wecomAuthorization.findFirst({
    where: { suiteId: configuredSuiteId(), enterpriseId: identity.enterpriseId },
    orderBy: { updatedAt: "desc" },
    select: { corpId: true, agentId: true, authorizationStatus: true, authorizedAt: true, updatedAt: true, _count: { select: { employeeBindings: true } } }
  });
  const setup = await readSetupSnapshot(identity.enterpriseId);
  const active = authorization?.authorizationStatus === "active";
  const connection = localAcceptance && !authorization
    ? "local_not_connected" as const
    : active ? "connected" as const
      : authorization ? "permission_incomplete" as const : "authorization_required" as const;
  return <>
    <PageHeading title="企业微信连接" description="查看企业授权、成员范围、功能入口和会话权限状态。技术配置由平台统一管理。" />
    <WecomConnectionOverview items={toolbarItems} status={{
      enterpriseName: identity.enterpriseName,
      connection,
      corpId: authorization?.corpId ?? null,
      memberCount: authorization ? authorization._count.employeeBindings : null,
      permissionStatus: active ? "应用授权有效，会话权限单独核验" : "尚未取得",
      lastSyncAt: authorization?.updatedAt.toISOString() ?? authorization?.authorizedAt.toISOString() ?? null,
      canConnect: true,
      canManageFormalTransition: identity.identitySource === "platform_impersonation"
    }} />
    <WecomSetupChecks initial={setup} />
  </>;
}
