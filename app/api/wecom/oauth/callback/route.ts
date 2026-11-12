import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createMarketClawSession, MARKETCLAW_SESSION_COOKIE, MARKETCLAW_SESSION_MAX_AGE_SECONDS } from "@/lib/auth/session";
import { thirdPartyConfiguration } from "@/lib/wecom/configuration";
import { getTrustedEmployeeIdentity } from "@/lib/wecom/provider-client";
import { onboardAuthorizedSalesMember } from "@/lib/wecom/employee-onboarding";
import { verifiedWecomOAuthTarget, WECOM_OAUTH_STATE_COOKIE } from "@/lib/wecom/browser-state";
import { logWecomOAuth, wecomOAuthCorrelation } from "@/lib/wecom/oauth-observability";
import { wecomOAuthDestination } from "@/lib/wecom/oauth-entry";
import { ensureWecomMemberIdentity } from "@/lib/wecom/member-identity";

export const dynamic = "force-dynamic";

function statusRedirect(origin: string, code: string) {
  return NextResponse.redirect(`${origin}/wecom/status?code=${code}`, 302);
}

export async function GET(request: NextRequest) {
  const { suiteId, appOrigin } = thirdPartyConfiguration();
  const code = request.nextUrl.searchParams.get("code") || "";
  const state = request.nextUrl.searchParams.get("state") || "";
  const cookieState = request.cookies.get(WECOM_OAUTH_STATE_COOKIE)?.value || "";
  const correlation = await wecomOAuthCorrelation(state);
  const stateMatches = Boolean(state && cookieState && state === cookieState);
  const oauthTarget = stateMatches ? verifiedWecomOAuthTarget(state) : null;
  const stateValid = Boolean(oauthTarget);
  logWecomOAuth("WECOM_OAUTH_CALLBACK_RECEIVED", {
    correlation,
    codePresent: Boolean(code),
    stateCookiePresent: Boolean(cookieState),
    stateMatches,
    stateValid
  });
  if (!code || !stateValid) {
    logWecomOAuth("WECOM_OAUTH_CALLBACK_REJECTED", { correlation, reason: "INVALID_OAUTH" });
    return statusRedirect(appOrigin, "INVALID_OAUTH");
  }
  try {
    logWecomOAuth("WECOM_OAUTH_CODE_RECEIVED", { correlation });
    const trusted = await getTrustedEmployeeIdentity(code);
    logWecomOAuth("WECOM_IDENTITY_RESOLVED", { correlation, corpPresent: Boolean(trusted.corpId), memberPresent: Boolean(trusted.userId) });
    const authorization = await prisma.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId, corpId: trusted.corpId } } });
    if (!authorization || authorization.authorizationStatus !== "active" || authorization.cancelledAt) {
      logWecomOAuth("WECOM_OAUTH_CALLBACK_REJECTED", { correlation, reason: "UNAUTHORIZED_ENTERPRISE" });
      return statusRedirect(appOrigin, "UNAUTHORIZED_ENTERPRISE");
    }
    logWecomOAuth("TENANT_RESOLVED", { correlation });
    const existingBinding = await prisma.wecomEmployeeBinding.findUnique({
      where: { suiteId_corpId_wecomUserId: { suiteId, corpId: trusted.corpId, wecomUserId: trusted.userId } },
      include: { user: true }
    });
    if (oauthTarget === "setup" && existingBinding?.user.role !== "admin") return statusRedirect(appOrigin, "ADMIN_REQUIRED");
    const binding = existingBinding || await onboardAuthorizedSalesMember(suiteId, trusted.corpId, trusted.userId);
    if (!binding || binding.enterpriseId !== authorization.enterpriseId || binding.user.enterpriseId !== authorization.enterpriseId || !binding.user.enabled) {
      logWecomOAuth("WECOM_OAUTH_CALLBACK_REJECTED", { correlation, reason: "UNBOUND_EMPLOYEE" });
      return statusRedirect(appOrigin, "UNBOUND_EMPLOYEE");
    }
    logWecomOAuth("MEMBER_RESOLVED", { correlation, bindingSource: existingBinding ? "existing" : "authorized_onboarding" });
    const finalLogin = await prisma.$transaction(async tx => {
      // Cancellation updates this row before revoking member sessions. Holding
      // the same lock makes the active check and version used for issuance atomic.
      await tx.$queryRaw`SELECT "corpId" FROM "WecomAuthorization" WHERE "suiteId" = ${suiteId} AND "corpId" = ${trusted.corpId} FOR UPDATE`;
      const current = await tx.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId, corpId: trusted.corpId } } });
      if (!current || current.authorizationStatus !== "active" || current.cancelledAt) return { failure: "UNAUTHORIZED_ENTERPRISE" } as const;
      const member = await tx.wecomEmployeeBinding.findUnique({
        where: { suiteId_corpId_wecomUserId: { suiteId, corpId: trusted.corpId, wecomUserId: trusted.userId } },
        include: { user: true }
      });
      if (!member || member.enterpriseId !== current.enterpriseId || member.user.enterpriseId !== current.enterpriseId || !member.user.enabled || !["admin", "sales"].includes(member.user.role)) return { failure: "UNBOUND_EMPLOYEE" } as const;
      if (oauthTarget === "setup" && member.user.role !== "admin") return { failure: "ADMIN_REQUIRED" } as const;
      const account = await ensureWecomMemberIdentity(tx, member.userId, current.enterpriseId);
      if (!account?.identity?.enabled || account.identity.mustChangePassword) return { failure: "SESSION_IDENTITY_REJECTED" } as const;
      logWecomOAuth("WECOM_MEMBER_IDENTITY_READY", { correlation, memberRef: await wecomOAuthCorrelation(account.id), tenantRef: await wecomOAuthCorrelation(account.enterpriseId) });
      return { session: await createMarketClawSession(account.email, "enterprise", Date.now(), account.identity.authVersion, false, {
        suiteId, corpId: trusted.corpId, enterpriseId: current.enterpriseId, memberAuthVersion: account.authVersion, correlation
      }) } as const;
    });
    if (finalLogin.failure) {
      logWecomOAuth("WECOM_OAUTH_CALLBACK_REJECTED", { correlation, reason: finalLogin.failure });
      return statusRedirect(appOrigin, finalLogin.failure);
    }
    const session = finalLogin.session;
    logWecomOAuth("MARKETCLAW_SESSION_CREATED", { correlation });
    const destination = wecomOAuthDestination(oauthTarget!);
    const response = NextResponse.redirect(`${appOrigin}${destination}?wecomOauth=1`, 302);
    response.cookies.set(MARKETCLAW_SESSION_COOKIE, session, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: MARKETCLAW_SESSION_MAX_AGE_SECONDS, path: "/" });
    response.cookies.delete(WECOM_OAUTH_STATE_COOKIE);
    logWecomOAuth("SESSION_COOKIE_ISSUED", { correlation, hostOnly: true, pathRoot: true, secure: process.env.NODE_ENV === "production", sameSiteLax: true });
    logWecomOAuth("WECOM_TOOLBAR_REDIRECTED", { correlation, target: destination });
    if (oauthTarget === "reply") logWecomOAuth("SMART_REPLY_REDIRECTED", { correlation, target: destination });
    return response;
  } catch (error) {
    logWecomOAuth("WECOM_OAUTH_CALLBACK_FAILED", { correlation, errorType: error instanceof Error ? error.name : "UnknownError" });
    return statusRedirect(appOrigin, "OAUTH_FAILED");
  }
}
