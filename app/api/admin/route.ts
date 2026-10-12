import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AuthenticationRequiredError, AuthorizationRequiredError, requireAdminIdentity } from "@/lib/auth-mode";
import { v1RuntimeDiagnostic } from "@/lib/ai/v1-runtime-diagnostic";
import { knowledgeMvpEnabled } from "@/lib/knowledge/knowledge-mvp";
import { createEnterpriseMember, deleteUnusedEnterpriseMember, EnterpriseMemberHasBusinessHistoryError, enterpriseMemberDeletionEligibility, GlobalAccountProfileRequiredError, LastActiveEnterpriseAdministratorError, resetEnterpriseMemberPassword, updateEnterpriseMember } from "@/lib/admin/member-management";
import { parseAdministratorTemporaryCredential } from "@/lib/auth/production-credentials";
import { PLATFORM_IMPERSONATION_ACTIONS, recordPlatformImpersonationOperation } from "@/lib/platform/impersonation";

async function requireAdminOrForbidden() {
  try {
    return await requireAdminIdentity();
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      return NextResponse.json({ error: "请重新登录" }, { status: 401 });
    }
    if (error instanceof AuthorizationRequiredError) {
      return NextResponse.json({ error: "当前账号无访问权限" }, { status: 403 });
    }
    throw error;
  }
}

export async function GET() {
  const identity = await requireAdminOrForbidden();
  if (identity instanceof NextResponse) return identity;
  const enterpriseId = identity.enterpriseId;
  const [arsenal, phrases, stages, actions, rawMembers, businessPack, knowledgeSummary] = await Promise.all([
    prisma.arsenalItem.findMany({ where: { enterpriseId }, orderBy: { title: "asc" } }),
    prisma.replyPhrase.findMany({ where: { enterpriseId }, orderBy: { title: "asc" } }),
    prisma.stageOption.findMany({ where: { enterpriseId }, orderBy: { label: "asc" } }),
    prisma.actionOption.findMany({ where: { enterpriseId }, orderBy: { label: "asc" } }),
    prisma.user.findMany({
      where: { enterpriseId },
      orderBy: [{ role: "asc" }, { name: "asc" }],
      select: { id: true, name: true, email: true, role: true, enabled: true, identity: { select: { mustChangePassword: true, temporaryCredentialExpiresAt: true, lastLoginAt: true } } }
    }),
    prisma.businessPack.findFirst({ where: { enterpriseId, enabled: true }, orderBy: { id: "asc" }, select: { name: true, enabled: true, lifecycle: true } }),
    knowledgeMvpEnabled()
      ? prisma.knowledgeSource.aggregate({ where: { enterpriseId, lifecycle: "imported" }, _count: { id: true }, _max: { updatedAt: true } })
      : Promise.resolve(null)
  ]);
  const members = await Promise.all(rawMembers.map(async member => ({
    ...member,
    deletion: await enterpriseMemberDeletionEligibility(enterpriseId, member.id)
  })));
  const runtime = v1RuntimeDiagnostic();
  const placeholder = /TEST_ONLY|Bootstrap|Acceptance|example\.invalid/i;
  return NextResponse.json({
    enterprise: { name: identity.enterpriseName },
    accessContext: identity.identitySource === "platform_impersonation"
      ? {
          source: identity.identitySource,
          platformAdministrator: { name: identity.userName, email: identity.userEmail },
          startedAt: identity.impersonationStartedAt
        }
      : { source: "enterprise" },
    businessPack,
    knowledgeSummary: { count: knowledgeSummary?._count.id ?? 0, updatedAt: knowledgeSummary?._max.updatedAt ?? null },
    arsenal: arsenal.filter(item => !placeholder.test(`${item.title} ${item.description}`)),
    phrases: phrases.filter(item => !placeholder.test(`${item.title} ${item.content}`)),
    stages: stages.filter(item => !placeholder.test(`${item.label} ${item.value}`)),
    actions: actions.filter(item => !placeholder.test(`${item.label} ${item.value}`)),
    members,
    knowledgeMvpEnabled: knowledgeMvpEnabled(),
    aiStatus: {
      healthy: runtime.ready,
      model: runtime.model || "平台统一模型",
      checkedAt: new Date().toISOString()
    }
  });
}

export async function POST(request: Request) {
  const identity = await requireAdminOrForbidden();
  if (identity instanceof NextResponse) return identity;
  const enterpriseId = identity.enterpriseId;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "请求内容无效" }, { status: 400 });
  if (body.kind === "member") {
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const role = body.role === "admin" ? "admin" : body.role === "sales" ? "sales" : null;
    if (!name || name.length > 80) return NextResponse.json({ error: "成员姓名不能为空且不能超过 80 个字符" }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) return NextResponse.json({ error: "成员邮箱格式无效" }, { status: 400 });
    if (!role) return NextResponse.json({ error: "成员角色只允许 ADMIN 或 SALES" }, { status: 400 });
    const credential = parseAdministratorTemporaryCredential(body.temporaryCredential, body.confirmTemporaryCredential);
    if (credential.error) return NextResponse.json({ error: credential.error }, { status: 400 });
    try {
      const created = await createEnterpriseMember({ enterpriseId, actorIdentityId: identity.identityId, name, email, role, temporaryCredential: credential.temporaryCredential });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.memberCreate, { type: "User", id: created.member.id });
      return NextResponse.json(created, { status: 201 });
    } catch (error) {
      if (error instanceof Error && error.message === "ACCOUNT_EMAIL_ALREADY_EXISTS") {
        return NextResponse.json({ error: "该邮箱已存在，不能重复创建" }, { status: 409 });
      }
      throw error;
    }
  }
  const title = String(body.title || "新条目");
  if (body.kind === "arsenal" || body.kind === "phrase") {
    const requestedBusinessPackId = String(body.businessPackId || "");
    const businessPack = await prisma.businessPack.findFirst({
      where: requestedBusinessPackId
        ? { id: requestedBusinessPackId, enterpriseId, enabled: true }
        : { enterpriseId, enabled: true },
      orderBy: { id: "asc" },
      select: { id: true }
    });
    if (!businessPack) return NextResponse.json({ error: "业务包不存在或不可访问" }, { status: 400 });
    if (body.kind === "arsenal") {
      const item = await prisma.arsenalItem.create({ data: { enterpriseId, businessPackId: businessPack.id, title, category: String(body.category || "new"), description: String(body.description || ""), script: String(body.script || ""), status: "published" } });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.arsenalCreate, { type: "ArsenalItem", id: item.id });
      return NextResponse.json(item);
    }
    const phrase = await prisma.replyPhrase.create({ data: { enterpriseId, businessPackId: businessPack.id, title, content: String(body.content || "") } });
    await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.phraseCreate, { type: "ReplyPhrase", id: phrase.id });
    return NextResponse.json(phrase);
  }
  if (body.kind === "stage") {
    const stage = await prisma.stageOption.create({ data: { enterpriseId, value: String(body.value || `stage-${Date.now()}`), label: title } });
    await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.stageCreate, { type: "StageOption", id: stage.id });
    return NextResponse.json(stage);
  }
  if (body.kind === "action") {
    const action = await prisma.actionOption.create({ data: { enterpriseId, value: String(body.value || `action-${Date.now()}`), label: title } });
    await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.actionCreate, { type: "ActionOption", id: action.id });
    return NextResponse.json(action);
  }
  return NextResponse.json({ error: "不支持的维护类型" }, { status: 400 });
}

export async function PATCH(request: Request) {
  const identity = await requireAdminOrForbidden();
  if (identity instanceof NextResponse) return identity;
  const enterpriseId = identity.enterpriseId;
  const body = await request.json();
  const enabled = Boolean(body.enabled);
  const id = String(body.id || "");
  if (body.kind === "member") {
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    if (body.action === "reset_password") {
      const credential = parseAdministratorTemporaryCredential(body.temporaryCredential, body.confirmTemporaryCredential);
      if (credential.error) return NextResponse.json({ error: credential.error }, { status: 400 });
      const reset = await resetEnterpriseMemberPassword({ enterpriseId, actorIdentityId: identity.identityId, memberId: id, temporaryCredential: credential.temporaryCredential });
      if (!reset) return NextResponse.json({ error: "成员不存在或不可访问" }, { status: 404 });
      return NextResponse.json(reset);
    }
    if (!name || name.length > 80) return NextResponse.json({ error: "成员姓名不能为空且不能超过 80 个字符" }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) return NextResponse.json({ error: "成员账号格式无效" }, { status: 400 });
    const role = body.role === "admin" ? "admin" : body.role === "sales" ? "sales" : null;
    if (!role) return NextResponse.json({ error: "成员角色只允许 ADMIN 或 SALES" }, { status: 400 });
    try {
      const member = await updateEnterpriseMember({ enterpriseId, actorIdentityId: identity.identityId, memberId: id, name, email, role, enabled });
      if (!member) return NextResponse.json({ error: "成员不存在或不可访问" }, { status: 404 });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.memberUpdate, { type: "User", id: member.id });
      return NextResponse.json({ member });
    } catch (error) {
      if (error instanceof LastActiveEnterpriseAdministratorError || error instanceof GlobalAccountProfileRequiredError) {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
      if (error instanceof Error && error.message === "ACCOUNT_EMAIL_ALREADY_EXISTS") return NextResponse.json({ error: "该账号已存在，不能重复使用" }, { status: 409 });
      throw error;
    }
  }
  if (body.kind === "arsenal") {
    const owned = await prisma.arsenalItem.findFirst({ where: { id, enterpriseId }, select: { id: true, sourceAssetId: true } });
    if (!owned) return NextResponse.json({ error: "条目不存在或不可访问" }, { status: 404 });
    if (owned.sourceAssetId) {
      await prisma.contentSupplyAudit.create({data:{enterpriseId,actorId:identity.identitySource === "enterprise" ? identity.userId : null,arsenalId:owned.id,action:"GENERIC_ADMIN_MUTATION_DENIED"}});
      return NextResponse.json({error:"来源资产必须通过武器库的人工审核操作处理"},{status:403});
    }
    const item = await prisma.arsenalItem.update({ where: { id: owned.id }, data: { title: String(body.title), status: enabled ? "published" : "disabled" } });
    await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.arsenalUpdate, { type: "ArsenalItem", id: item.id });
    return NextResponse.json(item);
  }
  if (body.kind === "phrase") {
    const owned = await prisma.replyPhrase.findFirst({ where: { id, enterpriseId }, select: { id: true } });
    if (!owned) return NextResponse.json({ error: "条目不存在或不可访问" }, { status: 404 });
    const phrase = await prisma.replyPhrase.update({ where: { id: owned.id }, data: { title: String(body.title), enabled } });
    await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.phraseUpdate, { type: "ReplyPhrase", id: phrase.id });
    return NextResponse.json(phrase);
  }
  if (body.kind === "stage") {
    const owned = await prisma.stageOption.findFirst({ where: { id, enterpriseId }, select: { id: true } });
    if (!owned) return NextResponse.json({ error: "条目不存在或不可访问" }, { status: 404 });
    const stage = await prisma.stageOption.update({ where: { id: owned.id }, data: { label: String(body.title), enabled } });
    await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.stageUpdate, { type: "StageOption", id: stage.id });
    return NextResponse.json(stage);
  }
  if (body.kind === "action") {
    const owned = await prisma.actionOption.findFirst({ where: { id, enterpriseId }, select: { id: true } });
    if (!owned) return NextResponse.json({ error: "条目不存在或不可访问" }, { status: 404 });
    const action = await prisma.actionOption.update({ where: { id: owned.id }, data: { label: String(body.title), enabled } });
    await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.actionUpdate, { type: "ActionOption", id: action.id });
    return NextResponse.json(action);
  }
  return NextResponse.json({ error: "不支持的维护类型" }, { status: 400 });
}

export async function DELETE(request: Request) {
  const identity = await requireAdminOrForbidden();
  if (identity instanceof NextResponse) return identity;
  const body = await request.json().catch(() => null);
  if (!body || body.kind !== "member" || typeof body.id !== "string") return NextResponse.json({ error: "删除请求无效" }, { status: 400 });
  try {
    const deleted = await deleteUnusedEnterpriseMember({ enterpriseId: identity.enterpriseId, actorIdentityId: identity.identityId, memberId: body.id });
    if (!deleted) return NextResponse.json({ error: "成员不存在或不可访问" }, { status: 404 });
    await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.memberUpdate, { type: "User", id: deleted.id });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (error instanceof LastActiveEnterpriseAdministratorError || error instanceof EnterpriseMemberHasBusinessHistoryError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    throw error;
  }
}
