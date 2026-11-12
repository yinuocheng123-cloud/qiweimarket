import { createSelfServiceTenantInstallState } from "@/lib/wecom/self-service-install";
import { NextRequest, NextResponse } from "next/server";
import { isIP } from "node:net";
import { AuthenticationRequiredError, AuthorizationRequiredError, requireAdminIdentity } from "@/lib/auth-mode";
import { getPreAuthCode, setTestAuthorizationSession, setFormalAuthorizationSession } from "@/lib/wecom/provider-client";
import { prisma } from "@/lib/prisma";
import { thirdPartyConfiguration } from "@/lib/wecom/configuration";
import { createWecomBrowserState, createWecomTestInstallState, createWecomFormalInstallState, WECOM_INSTALL_STATE_COOKIE } from "@/lib/wecom/browser-state";
import { createWecomTenantBindingIntent } from "@/lib/wecom/tenant-binding-intent";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  let stage = "identity";
  let originValidated = false;
  let testSessionConfigured = false;
  let bindingIntentCreated = false;
  try {
    const identity = await requireAdminIdentity();
    stage = "configuration";
    const { suiteId, appOrigin } = thirdPartyConfiguration();
    const authType = request.nextUrl.searchParams.get("auth_type");
    if (authType !== null && authType !== "0" && authType !== "1") throw new Error("WECOM_AUTH_TYPE_INVALID");
    const testInstall = authType === "1";
    const transition = request.nextUrl.searchParams.get("transition");
    if (transition !== null && transition !== "formal") throw new Error("WECOM_AUTH_TYPE_INVALID");
    const formalInstall = transition === "formal";
    if (formalInstall && testInstall) throw new Error("WECOM_AUTH_TYPE_INVALID");
    const enterpriseAdmin = identity.identitySource === "enterprise";
    if (enterpriseAdmin && (testInstall || formalInstall)) throw new AuthorizationRequiredError();
    if (enterpriseAdmin) {
      const existing = await prisma.wecomAuthorization.findFirst({ where: { suiteId, enterpriseId: identity.enterpriseId } });
      // Installed corporations go directly to checks; never prompt a duplicate install.
      if (existing) return NextResponse.redirect(new URL("/admin/wecom-toolbar", appOrigin), 302);
    }
    let state: string;
    if (testInstall || formalInstall) {
      stage = "configured_origin";
      // Next.js may expose its internal origin behind a reverse proxy. Only the
      // server configuration selects the callback; no request/forwarded host is trusted.
      const origin = new URL(appOrigin);
      if (process.env.NODE_ENV === "production" && (origin.protocol !== "https:"
        || origin.username || origin.password || origin.origin !== appOrigin
        || !origin.hostname.includes(".") || isIP(origin.hostname.replace(/^\[|\]$/g, ""))
        || /\.(localhost|local|internal)$/.test(origin.hostname))) {
        throw new Error("WECOM_INSTALL_ORIGIN_INVALID");
      }
      originValidated = true;
      stage = "target_authorization";
      const authorizations = await prisma.wecomAuthorization.findMany({
        where: { suiteId, enterpriseId: identity.enterpriseId,
          ...(formalInstall ? { authorizationStatus: { in: ["active", "cancelled"] } } : { authorizationStatus: "active", cancelledAt: null }) },
        select: { corpId: true }, take: 2
      });
      if (authorizations.length !== 1) throw new Error("WECOM_TEST_REAUTH_TARGET_REQUIRED");
      state = formalInstall
        ? createWecomFormalInstallState({ suiteId, corpId: authorizations[0].corpId })
        : createWecomTestInstallState({ suiteId, corpId: authorizations[0].corpId });
    } else {
      state = enterpriseAdmin ? await createSelfServiceTenantInstallState(identity) : createWecomBrowserState("tenant_install");
    }
    stage = "pre_auth_code";
    const preAuthCode = await getPreAuthCode();
    if (testInstall) {
      stage = "test_session";
      await setTestAuthorizationSession(preAuthCode);
      testSessionConfigured = true;
    }
    if (formalInstall) {
      stage = "formal_session";
      await setFormalAuthorizationSession(preAuthCode);
    }
    stage = "binding_intent";
    if (!enterpriseAdmin) await createWecomTenantBindingIntent({ state, ...identity });
    bindingIntentCreated = true;
    stage = "redirect";
    const target = new URL("https://open.work.weixin.qq.com/3rdapp/install");
    target.searchParams.set("suite_id", suiteId);
    target.searchParams.set("pre_auth_code", preAuthCode);
    target.searchParams.set("redirect_uri", `${appOrigin}/api/wecom/install/callback`);
    target.searchParams.set("state", state);
    const response = NextResponse.redirect(target, 302);
    response.cookies.set(WECOM_INSTALL_STATE_COOKIE, state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 600,
      path: "/api/wecom/install/callback"
    });
    return response;
  } catch (error) {
    if (error instanceof AuthenticationRequiredError || error instanceof AuthorizationRequiredError) {
      return NextResponse.json({ error: "请由本企业管理员登录后发起连接" }, { status: 401 });
    }
    const candidate = error && typeof error === "object" && "code" in error
      ? String(error.code) : error instanceof Error ? error.message : "";
    const errorCode = /^(WECOM_[A-Z0-9_]{1,64}|P\d{4}|HTTP_\d{3}|TEST_AUTH_SESSION_NOT_CONFIRMED|INVALID_RESPONSE|SUITE_TICKET_MISSING)$/.test(candidate)
      ? candidate : "UNCLASSIFIED";
    console.error("wecom_connect_failure", { stage, errorCode, originValidated, testSessionConfigured, bindingIntentCreated });
    return NextResponse.json({ error: "企业微信连接暂时不可用" }, { status: 503 });
  }
}
