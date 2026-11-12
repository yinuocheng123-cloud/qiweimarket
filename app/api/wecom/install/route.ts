import { NextRequest, NextResponse } from "next/server";
import { getPreAuthCode } from "@/lib/wecom/provider-client";
import { thirdPartyConfiguration } from "@/lib/wecom/configuration";
import { WECOM_INSTALL_STATE_COOKIE } from "@/lib/wecom/browser-state";

import { createSelfServiceInstallState } from "@/lib/wecom/self-service-install";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { suiteId, appOrigin } = thirdPartyConfiguration();
    const authType = request.nextUrl.searchParams.get("auth_type");
    if (authType !== null && authType !== "0") {
      if (authType !== "1") throw new Error("WECOM_AUTH_TYPE_INVALID");
      return NextResponse.redirect(`${appOrigin}/api/admin/wecom/connect?auth_type=1`, 302);
    }
    const state = createSelfServiceInstallState();
    const preAuthCode = await getPreAuthCode();
    const redirectUri = `${appOrigin}/api/wecom/install/callback`;
    const target = new URL("https://open.work.weixin.qq.com/3rdapp/install");
    target.searchParams.set("suite_id", suiteId);
    target.searchParams.set("pre_auth_code", preAuthCode);
    target.searchParams.set("redirect_uri", redirectUri);
    target.searchParams.set("state", state);
    const response = NextResponse.redirect(target, 302);
    response.cookies.set(WECOM_INSTALL_STATE_COOKIE, state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 600, path: "/api/wecom/install/callback" });
    return response;
  } catch {
    return NextResponse.json({ status: "WECOM_INSTALL_UNAVAILABLE" }, { status: 503 });
  }
}
