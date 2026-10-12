import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { isAuthorizedSalesMember } from "@/lib/wecom/provider-client";

// Called only with the official OAuth response, never browser-supplied tenant/member IDs.
export async function onboardAuthorizedSalesMember(suiteId: string, corpId: string, wecomUserId: string) {
  if (!await isAuthorizedSalesMember(corpId, wecomUserId)) return null;
  return prisma.$transaction(async tx => {
    // Serialize provisioning against other processes and authorization cancellation.
    await tx.$queryRaw`SELECT "corpId" FROM "WecomAuthorization" WHERE "suiteId" = ${suiteId} AND "corpId" = ${corpId} FOR UPDATE`;
    const authorization = await tx.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId, corpId } } });
    if (!authorization || authorization.authorizationStatus !== "active" || authorization.cancelledAt) return null;
    const where = { suiteId_corpId_wecomUserId: { suiteId, corpId, wecomUserId } };
    const existing = await tx.wecomEmployeeBinding.findUnique({ where, include: { user: true } });
    if (existing) return existing; // Never re-enable, promote, rename or rebind an existing user.
    const emailId = createHash("sha256").update(`${suiteId}\0${corpId}\0${wecomUserId}`).digest("hex").slice(0, 32);
    const user = await tx.user.create({ data: { enterpriseId: authorization.enterpriseId, email: `wecom-${emailId}@marketclaw.local`, name: "企业成员", role: "sales", enabled: true } });
    return tx.wecomEmployeeBinding.create({ data: { suiteId, corpId, wecomUserId, enterpriseId: authorization.enterpriseId, userId: user.id }, include: { user: true } });
  });
}
