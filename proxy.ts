import { NextResponse, type NextRequest } from "next/server";
import { MARKETCLAW_SESSION_COOKIE, verifyMarketClawSession } from "@/lib/auth/session";
import { logWecomOAuth } from "@/lib/wecom/oauth-observability";
import { wecomOAuthTargetForDestination } from "@/lib/wecom/oauth-entry";

const EXACT_PUBLIC_PATHS = new Set([
  "/api/integrations/content-supply/v1/assets", // Dedicated server signature authentication; never session auth.
  "/login",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/password-reset/request",
  "/api/auth/password-reset/confirm",
  "/account/reset-password",
  "/api/health",
  "/api/wecom/events",
  "/api/wecom/command",
  "/api/wecom/install",
  "/api/wecom/install/callback",
  "/api/wecom/oauth/start",
  "/api/wecom/oauth/callback",
  "/api/wecom/admin-identity/mobile/start",
  "/api/wecom/admin-identity/mobile/callback",
  "/wecom/admin-identity",
  "/wecom",
  "/wecom/status",
  "/wecom/connect",
  "/WW_verify_7VkMZloyPsZ6hAPH.txt"
]);

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}

function safeRedirectPath(value: string) {
  return value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? value : "/";
}

function testModeAvailable() {
  return process.env.NODE_ENV !== "production" && ["test", "disabled"].includes(process.env.AUTH_MODE ?? "");
}

function isWecomClient(request: NextRequest) {
  const userAgent = request.headers.get("user-agent") || "";
  return /\bwxwork\b/i.test(userAgent);
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const wecomTarget = wecomOAuthTargetForDestination(pathname);
  const oauthReturn = request.nextUrl.searchParams.get("wecomOauth") === "1";
  if (wecomTarget) logWecomOAuth("WECOM_TOOLBAR_REQUEST", {
    target: wecomTarget, oauthReturn, wecomClient: isWecomClient(request),
    cookiePresent: Boolean(request.cookies.get(MARKETCLAW_SESSION_COOKIE)?.value)
  });
  if (pathname === "/login") {
    const returnTo = request.nextUrl.searchParams.get("redirect") || "";
    const target = wecomOAuthTargetForDestination(returnTo.split("?")[0]);
    logWecomOAuth("AUTH_LOGIN_PAGE_REACHED", { target, wecomClient: isWecomClient(request), cookiePresent: Boolean(request.cookies.get(MARKETCLAW_SESSION_COOKIE)?.value) });
  }
  if (pathname.startsWith("/_next/") || pathname === "/favicon.ico" || EXACT_PUBLIC_PATHS.has(pathname)) {
    return NextResponse.next();
  }
  if (testModeAvailable()) return NextResponse.next();
  if (process.env.NODE_ENV === "production" && process.env.AUTH_MODE !== "required") {
    return noStore(NextResponse.json({ error: "Authentication configuration is unavailable" }, { status: 503 }));
  }
  const session = await verifyMarketClawSession(request.cookies.get(MARKETCLAW_SESSION_COOKIE)?.value);
  if (!session && pathname === "/admin/wecom-identity") {
    const mobile = request.nextUrl.clone(); mobile.pathname = "/wecom/admin-identity"; mobile.search = "";
    return noStore(NextResponse.redirect(mobile, 307));
  }
  // Toolbar URLs are OAuth entries even when the embedded browser omits wxwork.
  // A WeCom client must refresh its identity instead of trusting a stale signed cookie.
  if (wecomTarget && !oauthReturn && (!session || isWecomClient(request))) {
    logWecomOAuth("WECOM_TOOLBAR_OAUTH_FALLBACK", {
      cookiePresent: Boolean(request.cookies.get(MARKETCLAW_SESSION_COOKIE)?.value),
      signedSessionPresent: Boolean(session), target: wecomTarget
    });
    if (wecomTarget === "reply") logWecomOAuth("SMART_REPLY_OAUTH_FALLBACK", { cookiePresent: Boolean(request.cookies.get(MARKETCLAW_SESSION_COOKIE)?.value) });
    const entry = request.nextUrl.clone();
    entry.pathname = "/wecom";
    entry.search = "";
    entry.searchParams.set("target", wecomTarget);
    return noStore(NextResponse.redirect(entry, 307));
  }
  if (session) {
    const accountPath = pathname.startsWith("/account") || pathname === "/api/account";
    if (session.mustChangePassword && !accountPath && pathname !== "/api/auth/logout") {
      if (pathname.startsWith("/api/")) return noStore(NextResponse.json({ error: "Password change required", code: "PASSWORD_CHANGE_REQUIRED" }, { status: 428 }));
      const account = request.nextUrl.clone();
      account.pathname = "/account/password";
      account.search = "";
      return noStore(NextResponse.redirect(account, 307));
    }
    if (wecomTarget && request.nextUrl.searchParams.get("wecomOauth") === "1") {
      logWecomOAuth("SESSION_COOKIE_RETURNED", { subjectEnterprise: session.subject === "enterprise" });
      logWecomOAuth("WECOM_TOOLBAR_SESSION_ACCEPTED", { subjectEnterprise: session.subject === "enterprise", target: wecomTarget });
      if (wecomTarget === "reply") logWecomOAuth("SMART_REPLY_SESSION_ACCEPTED", { subjectEnterprise: session.subject === "enterprise" });
    }
    return noStore(NextResponse.next());
  }
  if (pathname.startsWith("/api/")) {
    return noStore(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  if (wecomTarget && request.nextUrl.searchParams.get("wecomOauth") === "1") {
    logWecomOAuth("SESSION_COOKIE_MISSING", { cookiePresent: Boolean(request.cookies.get(MARKETCLAW_SESSION_COOKIE)?.value) });
    const status = request.nextUrl.clone();
    status.pathname = "/wecom/status";
    status.search = "";
    status.searchParams.set("code", "SESSION_COOKIE_MISSING");
    return noStore(NextResponse.redirect(status, 307));
  }
  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = "";
  login.searchParams.set("redirect", safeRedirectPath(`${pathname}${search}`));
  return noStore(NextResponse.redirect(login, 307));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
