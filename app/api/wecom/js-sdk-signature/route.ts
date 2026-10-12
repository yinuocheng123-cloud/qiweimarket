import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";
import { configuredSuiteId, thirdPartyConfiguration } from "@/lib/wecom/configuration";
import { createJsSdkSignature } from "@/lib/wecom/provider-client";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
  const identity = await requireApplicationIdentity();
  const body = await request.json().catch(() => null) as { url?: unknown; type?: unknown } | null;
  const type = body?.type === "agent" ? "agent" : body?.type === "config" ? "config" : null;
  if (!type || typeof body?.url !== "string") return NextResponse.json({ error: "签名请求无效" }, { status: 400 });
  let pageUrl: URL;
  try { pageUrl = new URL(body.url); } catch { return NextResponse.json({ error: "页面地址无效" }, { status: 400 }); }
  const { appOrigin } = thirdPartyConfiguration();
  if (pageUrl.origin !== appOrigin || (!pageUrl.pathname.startsWith("/wecom-sidebar/") && pageUrl.pathname !== "/customers/new")) {
    return NextResponse.json({ error: "页面地址不在企微入口范围" }, { status: 403 });
  }
  pageUrl.hash = "";
  const suiteId = configuredSuiteId();
  const bindings = await prisma.wecomEmployeeBinding.findMany({
    where: {
      suiteId,
      userId: identity.userId,
      enterpriseId: identity.enterpriseId
    },
    include: { authorization: true }, take: 2
  });
  if (bindings.length !== 1) throw new SalesFlowError("MEMBER_FORBIDDEN", 403, "当前员工未绑定唯一的企微身份");
  const binding = bindings[0];
  if (binding.authorization.authorizationStatus !== "active" || binding.authorization.cancelledAt) throw new SalesFlowError("AUTH_INVALID", 403, "企业授权失效");
  if (!binding.authorization.agentId) throw new SalesFlowError("MEMBER_FORBIDDEN", 403, "当前员工未绑定可用的企微应用");
    const signature = await createJsSdkSignature(binding.corpId, pageUrl.toString(), type);
    return NextResponse.json({ corpId: binding.corpId, suiteId, agentId: binding.authorization.agentId, ...signature }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return salesError(error);
  }
}
