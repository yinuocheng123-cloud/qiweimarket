import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { thirdPartyConfiguration } from "@/lib/wecom/configuration";
import { verifyWecomBrowserState, verifiedWecomTestInstallBinding, verifiedWecomFormalInstallBinding, matchesWecomFormalRedirectState, WECOM_INSTALL_STATE_COOKIE } from "@/lib/wecom/browser-state";
import { installAuthorization, logWecomAuthorizationFailure, wecomAuthorizationRequiresReauthorization, wecomTenantBindingFailureCode } from "@/lib/wecom/authorization-service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { appOrigin } = thirdPartyConfiguration();
  const authCode = request.nextUrl.searchParams.get("auth_code") || "";
  const state = request.nextUrl.searchParams.get("state") || "";
  const cookieState = request.cookies.get(WECOM_INSTALL_STATE_COOKIE)?.value || "";
  const testInstall = state.startsWith("test_install.") ? verifiedWecomTestInstallBinding(state) : null;
  const formalInstall = cookieState.startsWith("formal_install.") ? verifiedWecomFormalInstallBinding(cookieState) : null;
  const stateMismatch = formalInstall
    ? request.nextUrl.searchParams.getAll("state").length !== 1 || !matchesWecomFormalRedirectState(state, cookieState)
    : state !== cookieState;
  const tenantInstall = !!testInstall || !!formalInstall || (state.startsWith("tenant_install.") && verifyWecomBrowserState(state, "tenant_install"));
  const legacyInstall = !tenantInstall && verifyWecomBrowserState(state, "install");
  if (!authCode || stateMismatch || (!tenantInstall && !legacyInstall)) {
    return NextResponse.redirect(`${appOrigin}/wecom/status?code=INVALID_INSTALL`, 302);
  }
  let status = tenantInstall ? "AUTHORIZED_EXISTING_TENANT" : "AUTHORIZED";
  try {
    await installAuthorization(authCode, tenantInstall ? { tenantBindingState: cookieState } : undefined);
  } catch (error) {
    const bindingFailure = wecomTenantBindingFailureCode(error);
    status = bindingFailure === "WECOM_CORPID_BOUND_TO_OTHER_ENTERPRISE" ? "CORPID_CONFLICT"
      : bindingFailure === "WECOM_TENANT_BINDING_STATE_EXPIRED" ? "BINDING_STATE_EXPIRED"
        : bindingFailure ? "INVALID_BINDING_STATE"
          : wecomAuthorizationRequiresReauthorization(error) ? "REAUTHORIZE_REQUIRED" : "INSTALL_FAILED";
    logWecomAuthorizationFailure({ correlationId: randomUUID(), route: "install_callback", operation: "install_authorization", instructionType: "browser_install", error });
  }
  const response = NextResponse.redirect(`${appOrigin}/wecom/status?code=${status}`, 302);
  if (testInstall || formalInstall) {
    response.cookies.set(WECOM_INSTALL_STATE_COOKIE, "", {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
      maxAge: 0, path: "/api/wecom/install/callback"
    });
  } else response.cookies.delete(WECOM_INSTALL_STATE_COOKIE);
  return response;
}
