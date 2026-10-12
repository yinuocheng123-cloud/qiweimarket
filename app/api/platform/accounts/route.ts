import { NextResponse } from "next/server";
import { AuthenticationRequiredError, requirePlatformAdminIdentity } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";
import { createEnterpriseMember, LastActiveEnterpriseAdministratorError, resetEnterpriseMemberPassword, updateEnterpriseMember } from "@/lib/admin/member-management";
import { AccountHasBoundBusinessHistoryError, correctEnterpriseMembership, invalidateAccountSessions, LastActivePlatformAdministratorError, resetPlatformAdministratorPassword, setPlatformAdministratorEnabled, updateAccountProfile } from "@/lib/platform/platform-account-management";
import { parseAdministratorTemporaryCredential } from "@/lib/auth/production-credentials";

async function identityOrResponse() {
  try { return await requirePlatformAdminIdentity(); }
  catch (error) {
    if (error instanceof AuthenticationRequiredError) return NextResponse.json({ error: "请使用平台管理员账号登录" }, { status: 401 });
    throw error;
  }
}

export async function GET() {
  const identity = await identityOrResponse();
  if (identity instanceof NextResponse) return identity;
  const [enterprises, platformAdministrators] = await Promise.all([prisma.enterprise.findMany({
    where: { enterpriseType: { not: "system" } },
    orderBy: { name: "asc" },
    select: { id: true, name: true, users: { orderBy: [{ role: "asc" }, { name: "asc" }], select: { id: true, name: true, email: true, role: true, enabled: true, identity: { select: { id: true, mustChangePassword: true, lastLoginAt: true } } } } }
  }), prisma.platformAdmin.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, email: true, enabled: true, identity: { select: { id: true, mustChangePassword: true, lastLoginAt: true } } } })]);
  return NextResponse.json({ enterprises, platformAdministrators }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

export async function POST(request: Request) {
  const identity = await identityOrResponse();
  if (identity instanceof NextResponse) return identity;
  const body = await request.json().catch(() => null);
  const enterpriseId = typeof body?.enterpriseId === "string" ? body.enterpriseId : "";
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!enterpriseId || !name || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "企业、姓名或邮箱无效" }, { status: 400 });
  if (!await prisma.enterprise.findUnique({ where: { id: enterpriseId }, select: { id: true } })) return NextResponse.json({ error: "企业不存在" }, { status: 404 });
  const credential = parseAdministratorTemporaryCredential(body.temporaryCredential, body.confirmTemporaryCredential);
  if (credential.error) return NextResponse.json({ error: credential.error }, { status: 400 });
  try {
    return NextResponse.json(await createEnterpriseMember({ enterpriseId, actorIdentityId: identity.identityId, name, email, role: "admin", temporaryCredential: credential.temporaryCredential }), { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "ACCOUNT_EMAIL_ALREADY_EXISTS") return NextResponse.json({ error: "该邮箱已存在，不能重复创建" }, { status: 409 });
    throw error;
  }
}

export async function PATCH(request: Request) {
  const identity = await identityOrResponse();
  if (identity instanceof NextResponse) return identity;
  const body = await request.json().catch(() => null);
  if (body?.action === "update_profile") {
    const targetIdentityId = typeof body.targetIdentityId === "string" ? body.targetIdentityId : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!targetIdentityId || !name || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) return NextResponse.json({ error: "账号资料无效" }, { status: 400 });
    try {
      const updated = await updateAccountProfile({ actorIdentityId: identity.identityId, targetIdentityId, name, email });
      return updated ? NextResponse.json({ account: updated }) : NextResponse.json({ error: "账号不存在" }, { status: 404 });
    } catch (error) {
      if (error instanceof Error && error.message === "ACCOUNT_EMAIL_ALREADY_EXISTS") return NextResponse.json({ error: "该邮箱已存在，不能重复使用" }, { status: 409 });
      throw error;
    }
  }
  if (body?.action === "invalidate_sessions") {
    const targetIdentityId = typeof body.targetIdentityId === "string" ? body.targetIdentityId : "";
    const invalidated = targetIdentityId ? await invalidateAccountSessions({ actorIdentityId: identity.identityId, targetIdentityId }) : null;
    return invalidated ? NextResponse.json({ invalidated: true }) : NextResponse.json({ error: "账号不存在" }, { status: 404 });
  }
  if (body?.action === "correct_membership") {
    const role = body.role === "admin" ? "admin" : body.role === "sales" ? "sales" : null;
    if (!role) return NextResponse.json({ error: "角色无效" }, { status: 400 });
    try {
      const updated = await correctEnterpriseMembership({ actorIdentityId: identity.identityId, memberId: String(body.memberId || ""), currentEnterpriseId: String(body.currentEnterpriseId || ""), targetEnterpriseId: String(body.targetEnterpriseId || ""), role });
      return updated ? NextResponse.json({ member: updated }) : NextResponse.json({ error: "账号或目标企业不存在" }, { status: 404 });
    } catch (error) {
      if (error instanceof AccountHasBoundBusinessHistoryError || error instanceof LastActiveEnterpriseAdministratorError || error instanceof LastActivePlatformAdministratorError) return NextResponse.json({ error: error.message }, { status: 409 });
      throw error;
    }
  }
  if (body?.scope === "platform") {
    const platformAdminId = typeof body.platformAdminId === "string" ? body.platformAdminId : "";
    if (!platformAdminId) return NextResponse.json({ error: "平台账号标识无效" }, { status: 400 });
    if (body.action === "reset_password") {
      const credential = parseAdministratorTemporaryCredential(body.temporaryCredential, body.confirmTemporaryCredential);
      if (credential.error) return NextResponse.json({ error: credential.error }, { status: 400 });
      const reset = await resetPlatformAdministratorPassword({ actorIdentityId: identity.identityId, platformAdminId, temporaryCredential: credential.temporaryCredential });
      return reset ? NextResponse.json(reset) : NextResponse.json({ error: "平台账号不存在" }, { status: 404 });
    }
    if (body.action !== "set_enabled" || typeof body.enabled !== "boolean") return NextResponse.json({ error: "操作无效" }, { status: 400 });
    try {
      const updated = await setPlatformAdministratorEnabled({ actorIdentityId: identity.identityId, platformAdminId, enabled: body.enabled });
      return updated ? NextResponse.json({ platformAdministrator: updated }) : NextResponse.json({ error: "平台账号不存在" }, { status: 404 });
    } catch (error) {
      if (error instanceof LastActivePlatformAdministratorError) return NextResponse.json({ error: error.message }, { status: 409 });
      throw error;
    }
  }
  const enterpriseId = typeof body?.enterpriseId === "string" ? body.enterpriseId : "";
  const memberId = typeof body?.memberId === "string" ? body.memberId : "";
  if (!enterpriseId || !memberId) return NextResponse.json({ error: "账号标识无效" }, { status: 400 });
  if (body?.action === "reset_password") {
    const credential = parseAdministratorTemporaryCredential(body.temporaryCredential, body.confirmTemporaryCredential);
    if (credential.error) return NextResponse.json({ error: credential.error }, { status: 400 });
    const reset = await resetEnterpriseMemberPassword({ enterpriseId, actorIdentityId: identity.identityId, memberId, temporaryCredential: credential.temporaryCredential });
    return reset ? NextResponse.json(reset) : NextResponse.json({ error: "账号不存在" }, { status: 404 });
  }
  if (body?.action !== "set_enabled" || typeof body.enabled !== "boolean") return NextResponse.json({ error: "操作无效" }, { status: 400 });
  const member = await prisma.user.findFirst({ where: { id: memberId, enterpriseId }, select: { role: true } });
  if (!member) return NextResponse.json({ error: "账号不存在" }, { status: 404 });
  try {
    const updated = await updateEnterpriseMember({ enterpriseId, actorIdentityId: identity.identityId, memberId, role: member.role === "admin" ? "admin" : "sales", enabled: body.enabled });
    return NextResponse.json({ member: updated });
  } catch (error) {
    if (error instanceof LastActiveEnterpriseAdministratorError) return NextResponse.json({ error: error.message }, { status: 409 });
    throw error;
  }
}
