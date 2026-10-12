import { NextResponse } from "next/server";
import { AuthenticationRequiredError, requirePlatformAdminIdentity } from "@/lib/auth-mode";
import {
  createPlatformImpersonationSession,
  MARKETCLAW_SESSION_COOKIE,
  MARKETCLAW_SESSION_MAX_AGE_SECONDS
} from "@/lib/auth/session";
import { beginPlatformImpersonation } from "@/lib/platform/impersonation";

export async function POST(request: Request) {
  let identity;
  try {
    identity = await requirePlatformAdminIdentity();
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      return NextResponse.json({ error: "请使用平台管理员账号登录" }, { status: 401 });
    }
    throw error;
  }
  const body = await request.json().catch(() => null);
  const enterpriseId = typeof body?.enterpriseId === "string" ? body.enterpriseId.trim() : "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(enterpriseId)) {
    return NextResponse.json({ error: "企业标识无效" }, { status: 400 });
  }
  const impersonation = await beginPlatformImpersonation({
    platformAdminId: identity.platformAdminId,
    enterpriseId
  }).catch(error => {
    if (error instanceof Error && error.message === "ENTERPRISE_UNAVAILABLE") return "unavailable" as const;
    throw error;
  });
  if (impersonation === "unavailable") return NextResponse.json({ error: "停用或归档企业不可进入日常管理" }, { status: 409 });
  if (!impersonation) return NextResponse.json({ error: "企业不存在" }, { status: 404 });
  const response = NextResponse.json({
    impersonating: true,
    enterprise: impersonation.enterprise,
    redirectTo: "/admin"
  });
  response.cookies.set(MARKETCLAW_SESSION_COOKIE, await createPlatformImpersonationSession({
    email: identity.userEmail,
    impersonationId: impersonation.id,
    enterpriseId: impersonation.enterprise.id,
    startedAt: impersonation.startedAt.getTime(),
    authVersion: identity.authVersion
  }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MARKETCLAW_SESSION_MAX_AGE_SECONDS
  });
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}
