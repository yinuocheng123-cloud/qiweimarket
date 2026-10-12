import { NextResponse } from "next/server";
import { AuthenticationRequiredError, requirePlatformImpersonationIdentity } from "@/lib/auth-mode";
import { getPreAuthCode } from "@/lib/wecom/provider-client";
import { thirdPartyConfiguration } from "@/lib/wecom/configuration";
import { createWecomBrowserState, WECOM_INSTALL_STATE_COOKIE } from "@/lib/wecom/browser-state";
import { createWecomTenantBindingIntent } from "@/lib/wecom/tenant-binding-intent";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const identity = await requirePlatformImpersonationIdentity();
    const { suiteId, appOrigin } = thirdPartyConfiguration();
    const preAuthCode = await getPreAuthCode();
    const state = createWecomBrowserState("tenant_install");
    await createWecomTenantBindingIntent({ state, ...identity });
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
    if (error instanceof AuthenticationRequiredError) {
      return NextResponse.json({ error: "请由平台管理员进入目标企业后发起连接" }, { status: 401 });
    }
    return NextResponse.json({ error: "企业微信连接暂时不可用" }, { status: 503 });
  }
}
