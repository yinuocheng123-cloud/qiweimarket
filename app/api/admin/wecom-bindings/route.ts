import { NextResponse } from "next/server";
import { AuthorizationRequiredError, requireAdminIdentity } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";
import { configuredSuiteId } from "@/lib/wecom/configuration";
import { PLATFORM_IMPERSONATION_ACTIONS, recordPlatformImpersonationOperation } from "@/lib/platform/impersonation";

export async function POST(request: Request) {
  let identity;
  try { identity = await requireAdminIdentity(); } catch (error) {
    if (error instanceof AuthorizationRequiredError) return NextResponse.json({ error: "当前账号无访问权限" }, { status: 403 });
    throw error;
  }
  const body = await request.json().catch(() => null) as { memberEmail?: unknown; wecomUserId?: unknown } | null;
  const memberEmail = typeof body?.memberEmail === "string" ? body.memberEmail.trim().toLowerCase() : "";
  const wecomUserId = typeof body?.wecomUserId === "string" ? body.wecomUserId.trim() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(memberEmail) || !/^[A-Za-z0-9_@.-]{1,128}$/.test(wecomUserId)) {
    return NextResponse.json({ error: "成员邮箱或企微 UserID 无效" }, { status: 400 });
  }
  const suiteId = configuredSuiteId();
  const authorization = identity.identitySource === "platform_impersonation"
    ? await prisma.wecomAuthorization.findFirst({
        where: { suiteId, enterpriseId: identity.enterpriseId, authorizationStatus: "active", cancelledAt: null }
      })
    : (await prisma.wecomEmployeeBinding.findFirst({
        where: { suiteId, userId: identity.userId, enterpriseId: identity.enterpriseId, authorization: { authorizationStatus: "active", cancelledAt: null } },
        include: { authorization: true }
      }))?.authorization;
  if (!authorization) return NextResponse.json({ error: "当前企业没有可用的企微企业授权" }, { status: 403 });
  const member = await prisma.user.findFirst({ where: { email: memberEmail, enterpriseId: identity.enterpriseId, enabled: true } });
  if (!member) return NextResponse.json({ error: "成员不存在或不属于当前企业" }, { status: 404 });
  const [byWecomId, byMember] = await Promise.all([
    prisma.wecomEmployeeBinding.findUnique({ where: { suiteId_corpId_wecomUserId: { suiteId, corpId: authorization.corpId, wecomUserId } } }),
    prisma.wecomEmployeeBinding.findUnique({ where: { suiteId_corpId_userId: { suiteId, corpId: authorization.corpId, userId: member.id } } })
  ]);
  if (byWecomId && byWecomId.userId !== member.id) return NextResponse.json({ error: "该企微员工已绑定其他成员" }, { status: 409 });
  if (byMember && byMember.wecomUserId !== wecomUserId) return NextResponse.json({ error: "该成员已绑定其他企微 UserID" }, { status: 409 });
  const existingBinding = byWecomId || byMember;
  const binding = existingBinding || await prisma.wecomEmployeeBinding.create({
    data: {
      suiteId,
      corpId: authorization.corpId,
      enterpriseId: identity.enterpriseId,
      wecomUserId,
      userId: member.id
    }
  });
  if (!existingBinding) {
    await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.wecomBindingCreate, { type: "WecomEmployeeBinding", id: member.id });
  }
  return NextResponse.json({ binding: { memberId: binding.userId, configured: true } });
}
