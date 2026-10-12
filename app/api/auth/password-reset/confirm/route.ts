import { NextResponse } from "next/server";
import { confirmPasswordReset, validateResetPassword } from "@/lib/auth/password-reset";
import { MARKETCLAW_SESSION_COOKIE } from "@/lib/auth/session";
import { isSameOriginRequest } from "@/lib/auth/same-origin-request";

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json") || !isSameOriginRequest(request)) {
    return noStore(NextResponse.json({ error: "请求无效" }, { status: 400 }));
  }
  const body = await request.json().catch(() => null);
  const token = typeof body?.token === "string" ? body.token : "";
  const validated = validateResetPassword(body?.newPassword, body?.confirmPassword);
  if ("error" in validated) return noStore(NextResponse.json({ error: validated.error }, { status: 400 }));
  const result = await confirmPasswordReset({ token, password: validated.password });
  if (!result.changed) return noStore(NextResponse.json({ error: result.error }, { status: 400 }));
  const response = NextResponse.json({ changed: true, reloginRequired: true });
  response.cookies.set(MARKETCLAW_SESSION_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
  return noStore(response);
}
