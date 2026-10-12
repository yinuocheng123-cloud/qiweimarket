import { NextResponse } from "next/server";
import { AuthenticationRequiredError, requirePlatformImpersonationIdentity } from "@/lib/auth-mode";
import {
  createMarketClawSession,
  MARKETCLAW_SESSION_COOKIE,
  MARKETCLAW_SESSION_MAX_AGE_SECONDS
} from "@/lib/auth/session";
import { endPlatformImpersonation } from "@/lib/platform/impersonation";

export async function POST() {
  let identity;
  try {
    identity = await requirePlatformImpersonationIdentity();
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      return NextResponse.json({ error: "代管会话已失效，请重新登录" }, { status: 401 });
    }
    throw error;
  }
  const endedAt = await endPlatformImpersonation(identity);
  if (!endedAt) return NextResponse.json({ error: "代管会话已结束" }, { status: 409 });
  const response = NextResponse.json({ impersonating: false, redirectTo: "/platform" });
  response.cookies.set(MARKETCLAW_SESSION_COOKIE, await createMarketClawSession(identity.userEmail, "platform"), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MARKETCLAW_SESSION_MAX_AGE_SECONDS
  });
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}
