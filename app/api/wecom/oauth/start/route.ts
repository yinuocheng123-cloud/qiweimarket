import { NextRequest, NextResponse } from "next/server";
import { thirdPartyConfiguration } from "@/lib/wecom/configuration";
import { createWecomOAuthBrowserState, WECOM_OAUTH_STATE_COOKIE } from "@/lib/wecom/browser-state";
import { logWecomOAuth, wecomOAuthCorrelation } from "@/lib/wecom/oauth-observability";
import { normalizeWecomOAuthTarget } from "@/lib/wecom/oauth-entry";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { suiteId, appOrigin } = thirdPartyConfiguration();
    const targetName = normalizeWecomOAuthTarget(request.nextUrl.searchParams.get("target"));
    const state = createWecomOAuthBrowserState(targetName);
    const target = new URL("https://open.weixin.qq.com/connect/oauth2/authorize");
    target.searchParams.set("appid", suiteId);
    target.searchParams.set("redirect_uri", `${appOrigin}/api/wecom/oauth/callback`);
    target.searchParams.set("response_type", "code");
    target.searchParams.set("scope", "snsapi_base");
    target.searchParams.set("state", state);
    target.hash = "wechat_redirect";
    logWecomOAuth("WECOM_OAUTH_STARTED", {
      correlation: await wecomOAuthCorrelation(state),
      callbackOriginMatches: target.searchParams.get("redirect_uri") === `${appOrigin}/api/wecom/oauth/callback`,
      oauthScope: "snsapi_base",
      target: targetName
    });
    const response = NextResponse.redirect(target, 302);
    response.cookies.set(WECOM_OAUTH_STATE_COOKIE, state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 600, path: "/api/wecom/oauth/callback" });
    return response;
  } catch {
    logWecomOAuth("WECOM_OAUTH_START_FAILED");
    return NextResponse.json({ status: "WECOM_OAUTH_UNAVAILABLE" }, { status: 503 });
  }
}
