import { NextResponse } from "next/server";
import { AuthenticationRequiredError, AuthorizationRequiredError } from "@/lib/auth-mode";
import { WecomProviderError } from "@/lib/wecom/provider-client";

export class SalesFlowError extends Error {
  constructor(public readonly code: string, public readonly status: number, message: string) { super(message); }
}
export function salesError(error: unknown) {
  if (error instanceof AuthenticationRequiredError) return NextResponse.json({ code: "AUTH_INVALID", error: "请重新登录" }, { status: 401 });
  if (error instanceof AuthorizationRequiredError) return NextResponse.json({ code: "MEMBER_FORBIDDEN", error: "当前成员无访问权限" }, { status: 403 });
  if (error instanceof SalesFlowError) return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
  if (error instanceof WecomProviderError) {
    if (error.code === "AUTHORIZATION_INACTIVE") return NextResponse.json({ code: "AUTH_INVALID", error: "企业授权失效，请联系管理员" }, { status: 403 });
    if (error.code === "CONTACT_MEMBER_FORBIDDEN") return NextResponse.json({ code: "MEMBER_FORBIDDEN", error: "当前成员不在该客户的可访问范围" }, { status: 403 });
    const license = /^WECOM_701\d+$/.test(error.code);
    return NextResponse.json({ code: license ? "LICENSE_INVALID" : "CUSTOMER_CONTEXT_FAILED", error: license ? "接口许可不可用，请联系管理员核对" : "当前客户识别失败，请稍后重试或手动选择" }, { status: 503 });
  }
  return NextResponse.json({ code: "NETWORK_ERROR", error: "服务暂时不可用，已有客户和跟进记录不会被修改" }, { status: 503 });
}
