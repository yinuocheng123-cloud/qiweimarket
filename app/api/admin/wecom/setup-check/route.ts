import { configureNewDataZoneTenant } from "@/lib/wecom/datazone-runtime";
import { NextResponse } from "next/server";
import { requireAdminIdentity, AuthenticationRequiredError, AuthorizationRequiredError } from "@/lib/auth-mode";
import { readSetupSnapshot } from "@/lib/wecom/setup-status";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && new URL(origin).host !== (request.headers.get("host") || new URL(request.url).host))) return NextResponse.json({ error: "请求来源无效。" }, { status: 403 });
    const identity = await requireAdminIdentity();
    await configureNewDataZoneTenant(identity.enterpriseId);
    return NextResponse.json(await readSetupSnapshot(identity.enterpriseId, true), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = error instanceof AuthenticationRequiredError ? 401 : error instanceof AuthorizationRequiredError ? 403 : 503;
    return NextResponse.json({ error: status === 503 ? "检查暂时不可用，请稍后重试。" : "请由本企业管理员查看配置。" }, { status });
  }
}
