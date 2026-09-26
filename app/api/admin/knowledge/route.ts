import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AuthorizationRequiredError, AuthenticationRequiredError, requireAdminIdentity } from "@/lib/auth-mode";
import {
  createKnowledgeSource,
  DuplicateKnowledgeSourceError,
  KnowledgeInputError,
  KNOWLEDGE_MVP_MAXIMUM_BYTES,
  knowledgeMvpEnabled,
  listKnowledgeSources,
  prepareKnowledgeSource,
  type KnowledgeStore
} from "@/lib/knowledge/knowledge-mvp";
import { PLATFORM_IMPERSONATION_ACTIONS, recordPlatformImpersonationOperation } from "@/lib/platform/impersonation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function unavailable() {
  return NextResponse.json({ error: "企业知识库尚未启用" }, { status: 404 });
}

function accessError(error: unknown) {
  return error instanceof AuthorizationRequiredError || error instanceof AuthenticationRequiredError;
}

export async function GET() {
  if (!knowledgeMvpEnabled()) return unavailable();
  try {
    const identity = await requireAdminIdentity();
    const items = await listKnowledgeSources(prisma as unknown as KnowledgeStore, identity.enterpriseId);
    return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (accessError(error)) return NextResponse.json({ error: "当前账号无访问权限" }, { status: 403 });
    return NextResponse.json({ error: "企业知识库资料读取失败" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!knowledgeMvpEnabled()) return unavailable();
  try {
    const identity = await requireAdminIdentity();
    const contentLength = Number(request.headers.get("content-length") || "0");
    if (contentLength > KNOWLEDGE_MVP_MAXIMUM_BYTES + 32 * 1024) throw new KnowledgeInputError("单份资料不能超过 256KB");
    const form = await request.formData();
    if (form.has("enterpriseId")) throw new KnowledgeInputError("企业身份只能由服务端登录身份确定");
    const rawName = form.get("name");
    const rawText = form.get("text");
    if (rawName !== null && typeof rawName !== "string") throw new KnowledgeInputError("资料名称格式无效");
    if (rawText !== null && typeof rawText !== "string") throw new KnowledgeInputError("资料内容格式无效");
    const name = rawName || "";
    const pastedText = rawText || "";
    const candidate = form.get("file");
    const file = candidate instanceof File && candidate.name && candidate.size > 0 ? candidate : null;
    const source = prepareKnowledgeSource(file
      ? { name, bytes: new Uint8Array(await file.arrayBuffer()), fileName: file.name }
      : { name, text: pastedText });
    const item = await createKnowledgeSource(prisma as unknown as KnowledgeStore, identity.enterpriseId, source);
    await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.knowledgeCreate, { type: "KnowledgeSource", id: item.id });
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    if (accessError(error)) return NextResponse.json({ error: "当前账号无访问权限" }, { status: 403 });
    if (error instanceof DuplicateKnowledgeSourceError) return NextResponse.json({ error: error.message }, { status: 409 });
    if (error instanceof KnowledgeInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ error: "企业知识库资料上传失败" }, { status: 500 });
  }
}
