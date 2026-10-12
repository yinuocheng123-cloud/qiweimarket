import { NextResponse } from "next/server";
import { requireAdminIdentity, AuthenticationRequiredError, AuthorizationRequiredError } from "@/lib/auth-mode";
import { auditConfiguredProductionLLMProvider } from "@/lib/ai/configured-production-llm-provider";
import { knowledgeMvpEnabled } from "@/lib/knowledge/knowledge-mvp";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const identity = await requireAdminIdentity();
    const audit = auditConfiguredProductionLLMProvider();
    const lastSuccess = await prisma.aiUsageEvent.findFirst({
      where: { enterpriseId: identity.enterpriseId, status: "success" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true }
    });
    return NextResponse.json({
      serviceStatus: audit.configurationComplete ? "available" : "platform_configuration_required",
      provider: audit.selectedProvider === "volcengine-ark" ? "火山引擎 Ark" : "平台统一 AI 服务",
      model: audit.selectedModel === "doubao-seed-2-0-lite-260215" ? "豆包 Seed 2.0 Lite" : audit.selectedModel || "待平台配置",
      runtimeConfigSource: "平台安全服务端配置",
      billingMode: process.env.NODE_ENV === "production" ? "platform_managed" : "internal_acceptance",
      knowledgeEnabled: knowledgeMvpEnabled(),
      lastSuccessAt: lastSuccess?.createdAt ?? null,
      useCases: ["智能回复", "客户判断", "知识问答", "经营建议"]
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return NextResponse.json({ error: "请重新登录" }, { status: 401 });
    if (error instanceof AuthorizationRequiredError) return NextResponse.json({ error: "当前账号无访问权限" }, { status: 403 });
    throw error;
  }
}
