import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AuthorizationRequiredError, AuthenticationRequiredError, requireAdminIdentity } from "@/lib/auth-mode";
import {
  createKnowledgeSource,
  DuplicateKnowledgeSourceError,
  KnowledgeInputError,
  KNOWLEDGE_CATEGORIES,
  KNOWLEDGE_MVP_MAXIMUM_BYTES,
  knowledgeMvpEnabled,
  normalizeKnowledgeCategory,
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
    const [rows, total, active, categoryCounts, updated] = await Promise.all([
      prisma.knowledgeSource.findMany({
        where: { enterpriseId: identity.enterpriseId, lifecycle: { not: "deleted" } },
        orderBy: { updatedAt: "desc" },
        take: 200,
        select: {
          id: true,
          name: true,
          category: true,
          type: true,
          lifecycle: true,
          fileSizeBytes: true,
          createdByName: true,
          createdAt: true,
          updatedAt: true,
          normalizedText: true
        }
      }),
      prisma.knowledgeSource.count({ where: { enterpriseId: identity.enterpriseId, lifecycle: { not: "deleted" } } }),
      prisma.knowledgeSource.count({ where: { enterpriseId: identity.enterpriseId, lifecycle: "imported" } }),
      prisma.knowledgeSource.groupBy({
        by: ["category"],
        where: { enterpriseId: identity.enterpriseId, lifecycle: { not: "deleted" } },
        _count: { _all: true }
      }),
      prisma.knowledgeSource.aggregate({
        where: { enterpriseId: identity.enterpriseId, lifecycle: { not: "deleted" } },
        _max: { updatedAt: true }
      })
    ]);
    const counts = Object.fromEntries(KNOWLEDGE_CATEGORIES.map(category => [category.value, 0]));
    for (const row of categoryCounts) counts[normalizeKnowledgeCategory(row.category)] = row._count._all;
    const items = rows.map(({ normalizedText, ...row }) => ({
      ...row,
      content: normalizedText,
      preview: normalizedText.slice(0, 600),
      source: row.createdByName || "企业知识库录入",
      confirmedBy: row.createdByName || "企业管理员",
      confirmedAt: row.createdAt,
      status: row.lifecycle === "imported"
        ? "ACTIVE"
        : row.lifecycle === "disabled"
          ? "DISABLED"
          : row.lifecycle === "pending_confirmation"
            ? "PENDING_CONFIRMATION"
            : row.lifecycle.toUpperCase()
    }));
    return NextResponse.json({
      items,
      summary: { knowledgeCount: active, sourceCount: total, updatedAt: updated._max.updatedAt },
      categoryCounts: counts
    }, { headers: { "Cache-Control": "no-store" } });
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
    const rawCategory = form.get("category");
    if (rawName !== null && typeof rawName !== "string") throw new KnowledgeInputError("资料名称格式无效");
    if (rawText !== null && typeof rawText !== "string") throw new KnowledgeInputError("资料内容格式无效");
    const name = rawName || "";
    const pastedText = rawText || "";
    const candidate = form.get("file");
    const file = candidate instanceof File && candidate.name && candidate.size > 0 ? candidate : null;
    const source = prepareKnowledgeSource(file
      ? { name, bytes: new Uint8Array(await file.arrayBuffer()), fileName: file.name }
      : { name, text: pastedText });
    const item = await createKnowledgeSource(prisma as unknown as KnowledgeStore, identity.enterpriseId, source, {
      category: rawCategory,
      createdByName: identity.userName
    });
    await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.knowledgeCreate, { type: "KnowledgeSource", id: item.id });
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    if (accessError(error)) return NextResponse.json({ error: "当前账号无访问权限" }, { status: 403 });
    if (error instanceof DuplicateKnowledgeSourceError) return NextResponse.json({ error: error.message }, { status: 409 });
    if (error instanceof KnowledgeInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ error: "企业知识库资料上传失败" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!knowledgeMvpEnabled()) return unavailable();
  try {
    const identity = await requireAdminIdentity();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || "enterpriseId" in body) {
      throw new KnowledgeInputError("请求内容无效");
    }
    const id = String(body.id || "");
    if (!id) throw new KnowledgeInputError("资料标识不能为空");
    const owned = await prisma.knowledgeSource.findFirst({
      where: { id, enterpriseId: identity.enterpriseId, lifecycle: { not: "deleted" } },
      select: { id: true, name: true, normalizedText: true }
    });
    if (!owned) return NextResponse.json({ error: "资料不存在或不可访问" }, { status: 404 });
    const lifecycle = body.lifecycle === "disabled"
      ? "disabled"
      : body.lifecycle === "imported"
        ? "imported"
        : body.lifecycle === "pending_confirmation"
          ? "pending_confirmation"
          : undefined;
    const name = body.name !== undefined ? String(body.name).trim() : owned.name;
    const prepared = body.content !== undefined || body.name !== undefined
      ? prepareKnowledgeSource({ name, text: body.content !== undefined ? String(body.content) : owned.normalizedText })
      : null;
    if (prepared) {
      const duplicate = await prisma.knowledgeSource.findFirst({
        where: { enterpriseId: identity.enterpriseId, contentHash: prepared.contentHash, id: { not: owned.id } },
        select: { id: true }
      });
      if (duplicate) throw new DuplicateKnowledgeSourceError("同一企业已存在内容相同的资料");
    }
    const item = await prisma.knowledgeSource.update({
      where: { id: owned.id },
      data: {
        ...(body.category !== undefined ? { category: normalizeKnowledgeCategory(body.category) } : {}),
        ...(lifecycle ? { lifecycle } : {}),
        ...(prepared ? {
          name: prepared.name,
          normalizedText: prepared.normalizedText,
          contentHash: prepared.contentHash,
          fileSizeBytes: prepared.fileSizeBytes,
          storageRef: prepared.storageRef
        } : {})
      },
      select: { id: true, category: true, lifecycle: true, updatedAt: true }
    });
    await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.knowledgeUpdate, { type: "KnowledgeSource", id: item.id });
    return NextResponse.json({ item });
  } catch (error) {
    if (accessError(error)) return NextResponse.json({ error: "当前账号无访问权限" }, { status: 403 });
    if (error instanceof DuplicateKnowledgeSourceError) return NextResponse.json({ error: error.message }, { status: 409 });
    if (error instanceof KnowledgeInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ error: "企业知识库资料更新失败" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!knowledgeMvpEnabled()) return unavailable();
  try {
    const identity = await requireAdminIdentity();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || "enterpriseId" in body) {
      throw new KnowledgeInputError("请求内容无效");
    }
    const id = String(body.id || "");
    const owned = await prisma.knowledgeSource.findFirst({
      where: { id, enterpriseId: identity.enterpriseId, lifecycle: { not: "deleted" } },
      select: { id: true }
    });
    if (!owned) return NextResponse.json({ error: "资料不存在或不可访问" }, { status: 404 });
    await prisma.knowledgeSource.update({ where: { id: owned.id }, data: { lifecycle: "deleted" } });
    await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.knowledgeDelete, { type: "KnowledgeSource", id: owned.id });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (accessError(error)) return NextResponse.json({ error: "当前账号无访问权限" }, { status: 403 });
    if (error instanceof KnowledgeInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ error: "企业知识库资料删除失败" }, { status: 500 });
  }
}
