import { NextResponse } from "next/server";
import { assertAuthenticationModeAllowed } from "@/lib/auth-mode";
import { loginClientAddress } from "@/lib/auth/login-attempt-limiter";
import { passwordResetEmailConfiguration } from "@/lib/auth/password-reset-email";
import { productionPasswordResetLimiter } from "@/lib/auth/password-reset-limiter";
import { requestPasswordReset } from "@/lib/auth/password-reset";
import { isSameOriginRequest } from "@/lib/auth/same-origin-request";

export const dynamic = "force-dynamic";

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}

export async function POST(request: Request) {
  if (assertAuthenticationModeAllowed() !== "required") return noStore(NextResponse.json({ error: "密码找回在测试认证模式下不可用" }, { status: 409 }));
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json") || !isSameOriginRequest(request)) {
    return noStore(NextResponse.json({ error: "请求无效" }, { status: 400 }));
  }
  if (!passwordResetEmailConfiguration().configured) return noStore(NextResponse.json({ error: "邮件找回尚未配置，请联系管理员" }, { status: 503 }));
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || email.length > 320 || !email.includes("@")) return noStore(NextResponse.json({ error: "请输入有效的注册邮箱" }, { status: 400 }));
  const attempt = productionPasswordResetLimiter.checkAndRecord(loginClientAddress(request), email);
  if (!attempt.allowed) {
    const response = NextResponse.json({ error: "请求过于频繁，请稍后再试" }, { status: 429 });
    response.headers.set("Retry-After", String(attempt.retryAfterSeconds));
    return noStore(response);
  }
  await requestPasswordReset(email);
  return noStore(NextResponse.json({ accepted: true, message: "如果该邮箱已注册，重置邮件会在几分钟内送达。" }, { status: 202 }));
}
