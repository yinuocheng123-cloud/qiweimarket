import { NextResponse } from "next/server";
import { AuthenticationRequiredError, AuthorizationRequiredError, requireApplicationIdentity } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ sourceId: string }> }) {
  try {
    const identity = await requireApplicationIdentity();
    const { sourceId } = await context.params;
    if (!sourceId || sourceId.length > 128) {
      return NextResponse.json({ error: "引用资料不存在或已停用" }, { status: 404 });
    }
    const expectedHash = new URL(request.url).searchParams.get("contentHash")?.trim() || "";
    const source = await prisma.knowledgeSource.findFirst({
      where: { id: sourceId, enterpriseId: identity.enterpriseId, lifecycle: "imported" },
      select: { id: true, name: true, type: true, contentHash: true, normalizedText: true, updatedAt: true }
    });
    if (!source) {
      return NextResponse.json({ error: "引用资料不存在或已停用" }, { status: 404 });
    }
    return NextResponse.json({
      ...source,
      sourceUpdated: Boolean(expectedHash && expectedHash !== source.contentHash)
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return NextResponse.json({ error: "请重新登录" }, { status: 401 });
    if (error instanceof AuthorizationRequiredError) return NextResponse.json({ error: "当前成员无访问权限" }, { status: 403 });
    return NextResponse.json({ error: "引用资料暂时无法读取" }, { status: 503 });
  }
}
