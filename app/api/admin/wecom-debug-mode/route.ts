import { requirePlatformAdminIdentity } from "@/lib/auth-mode";
import { isSameOriginRequest } from "@/lib/auth/same-origin-request";
import { prisma } from "@/lib/prisma";
import { getCorpAccessToken } from "@/lib/wecom/provider-client";
import { createDebugModeCheck } from "@/lib/wecom/debug-mode-diagnostic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = createDebugModeCheck({
  authenticate: requirePlatformAdminIdentity,
  sameOrigin: isSameOriginRequest,
  configuration: () => ({
    pilot: process.env.WECOM_DATAZONE_PILOT_JSON,
    suiteId: process.env.WECOM_SUITE_ID
  }),
  bindingMatches: async pilot => {
    const bindings = await prisma.wecomEmployeeBinding.findMany({
      where: { suiteId: pilot.suiteId, enterpriseId: pilot.enterpriseId, userId: pilot.userId },
      select: {
        corpId: true, wecomUserId: true,
        user: { select: { enabled: true, role: true, identity: { select: { enabled: true } } } },
        authorization: { select: {
          suiteId: true, corpId: true, enterpriseId: true, agentId: true,
          authorizationStatus: true, cancelledAt: true,
          enterprise: { select: { enterpriseStatus: true } }
        } }
      },
      take: 2
    });
    if (bindings.length !== 1) return false;
    const binding = bindings[0], authorization = binding.authorization;
    return binding.corpId === pilot.corpId && binding.wecomUserId === pilot.wecomUserId
      && binding.user.enabled && binding.user.identity?.enabled === true && binding.user.role === "sales"
      && authorization.suiteId === pilot.suiteId && authorization.corpId === pilot.corpId
      && authorization.enterpriseId === pilot.enterpriseId && authorization.agentId === pilot.agentId
      && authorization.authorizationStatus === "active" && authorization.cancelledAt === null
      && authorization.enterprise.enterpriseStatus === "active";
  },
  getToken: getCorpAccessToken,
  fetcher: (input, init) => fetch(input, init)
});
