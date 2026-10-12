import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { hashUserPassword, MAXIMUM_USER_PASSWORD_LENGTH, MINIMUM_USER_PASSWORD_LENGTH, verifyUserPassword } from "@/lib/auth/production-credentials";
import { MARKETCLAW_SESSION_COOKIE, verifyMarketClawSession } from "@/lib/auth/session";

async function currentAccount() {
  const session = await verifyMarketClawSession((await cookies()).get(MARKETCLAW_SESSION_COOKIE)?.value);
  if (!session) return null;
  const identity = await prisma.unifiedUser.findUnique({
    where: { email: session.email },
    include: {
      enterpriseMemberships: { include: { enterprise: { select: { name: true } } } },
      platformAdministrators: true
    }
  });
  if (!identity?.enabled || identity.authVersion !== (session.authVersion ?? 0)) return null;
  return { session, identity };
}

function clearSession(response: NextResponse) {
  response.cookies.set(MARKETCLAW_SESSION_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}

export async function GET() {
  const account = await currentAccount();
  if (!account) return NextResponse.json({ error: "请重新登录" }, { status: 401 });
  const membership = account.identity.enterpriseMemberships[0];
  const platform = account.identity.platformAdministrators[0];
  return NextResponse.json({
    email: account.identity.email,
    name: account.identity.name,
    role: platform?.enabled ? "platform_admin" : membership?.role ?? "unknown",
    enterprise: membership?.enterprise.name ?? null,
    enabled: account.identity.enabled,
    mustChangePassword: account.identity.mustChangePassword,
    temporaryCredentialExpiresAt: account.identity.temporaryCredentialExpiresAt
  }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

export async function POST(request: Request) {
  const account = await currentAccount();
  if (!account) return NextResponse.json({ error: "请重新登录" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
  const confirmPassword = typeof body?.confirmPassword === "string" ? body.confirmPassword : "";
  if (!await verifyUserPassword(currentPassword, account.identity.passwordHash)) {
    await prisma.accountAuditEvent.create({ data: { actorIdentityId: account.identity.id, targetIdentityId: account.identity.id, action: "PASSWORD_CHANGE_FAILED", outcome: "DENIED", metadata: { reason: "CURRENT_PASSWORD_INVALID" } } });
    return NextResponse.json({ error: "当前密码不正确" }, { status: 400 });
  }
  if (newPassword !== confirmPassword) return NextResponse.json({ error: "两次输入的新密码不一致" }, { status: 400 });
  if (newPassword.length < MINIMUM_USER_PASSWORD_LENGTH || newPassword.length > MAXIMUM_USER_PASSWORD_LENGTH) {
    return NextResponse.json({ error: `新密码长度必须为 ${MINIMUM_USER_PASSWORD_LENGTH}-${MAXIMUM_USER_PASSWORD_LENGTH} 个字符` }, { status: 400 });
  }
  if (await verifyUserPassword(newPassword, account.identity.passwordHash)) return NextResponse.json({ error: "新密码不能与当前密码相同" }, { status: 400 });
  const passwordHash = await hashUserPassword(newPassword);
  await prisma.$transaction(async tx => {
    await tx.unifiedUser.update({ where: { id: account.identity.id }, data: {
      passwordHash,
      mustChangePassword: false,
      temporaryCredentialExpiresAt: null,
      authVersion: { increment: 1 }
    } });
    await tx.user.updateMany({ where: { identityId: account.identity.id }, data: { passwordHash, authVersion: { increment: 1 } } });
    await tx.platformAdmin.updateMany({ where: { identityId: account.identity.id }, data: { passwordHash } });
    await tx.accountAuditEvent.create({ data: { actorIdentityId: account.identity.id, targetIdentityId: account.identity.id, enterpriseId: account.identity.enterpriseMemberships[0]?.enterpriseId, action: "PASSWORD_CHANGED", outcome: "SUCCESS" } });
  });
  return clearSession(NextResponse.json({ changed: true, reloginRequired: true }));
}
