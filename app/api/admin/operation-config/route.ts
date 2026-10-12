import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  AuthenticationRequiredError,
  AuthorizationRequiredError,
  requireAdminIdentity
} from "@/lib/auth-mode";
import {
  arsenalSolutionContent,
  initializeEnterpriseOperationTemplate,
  readEnterpriseOperationConfig,
  SALES_ASSET_CATEGORIES,
  SALES_RULE_TYPES
} from "@/lib/enterprise-operation-config";
import { PLATFORM_IMPERSONATION_ACTIONS, recordPlatformImpersonationOperation } from "@/lib/platform/impersonation";

export const dynamic = "force-dynamic";

async function identityOrResponse() {
  try {
    return await requireAdminIdentity();
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return NextResponse.json({ error: "请重新登录" }, { status: 401 });
    if (error instanceof AuthorizationRequiredError) return NextResponse.json({ error: "当前账号无访问权限" }, { status: 403 });
    throw error;
  }
}

function text(value: unknown, maximum: number, required = false) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if ((required && !normalized) || normalized.length > maximum) return null;
  return normalized;
}

function enabled(value: unknown, fallback = true) {
  return typeof value === "boolean" ? value : fallback;
}

function stageCode(value: unknown) {
  const normalized = text(value, 80);
  return normalized && /^[a-z][a-z0-9_]*$/.test(normalized) ? normalized : null;
}

function conflict(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

async function validStage(enterpriseId: string, stageId: unknown) {
  const id = text(stageId, 128);
  if (!id) return null;
  return prisma.stageOption.findFirst({ where: { id, enterpriseId }, select: { id: true } });
}

export async function GET() {
  const identity = await identityOrResponse();
  if (identity instanceof NextResponse) return identity;
  return NextResponse.json(await readEnterpriseOperationConfig(identity.enterpriseId), {
    headers: { "Cache-Control": "no-store" }
  });
}

export async function POST(request: Request) {
  const identity = await identityOrResponse();
  if (identity instanceof NextResponse) return identity;
  const enterpriseId = identity.enterpriseId;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || "enterpriseId" in body || "tenantId" in body) {
    return NextResponse.json({ error: "请求内容无效" }, { status: 400 });
  }

  try {
    if (body.kind === "industry_template") {
      const templateId = text(body.templateId, 80, true);
      if (!templateId) return NextResponse.json({ error: "请选择行业模板" }, { status: 400 });
      const result = await initializeEnterpriseOperationTemplate(enterpriseId, templateId).catch(error => {
        if (error instanceof Error && error.message === "OPERATION_TEMPLATE_NOT_SUPPORTED") return null;
        throw error;
      });
      if (!result) return NextResponse.json({ error: "所选行业模板不存在" }, { status: 400 });
      if (result.status === "business_pack_missing") return NextResponse.json({ error: "业务包不存在或不可访问" }, { status: 400 });
      if (result.status === "configuration_not_empty") return NextResponse.json({ error: "当前企业已有经营配置，行业模板不会覆盖或混入现有数据" }, { status: 409 });
      if (result.status === "already_initialized") return NextResponse.json({ status: result.status });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.arsenalCreate, { type: "EnterpriseOperationTemplate", id: templateId });
      return NextResponse.json(result, { status: 201 });
    }
    if (body.kind === "customer_category") {
      const name = text(body.name, 80, true);
      const description = text(body.description, 500);
      const focusPoints = text(body.focusPoints, 1200);
      if (!name || description === null || focusPoints === null) return NextResponse.json({ error: "请检查客户分类内容" }, { status: 400 });
      const item = await prisma.customerCategory.create({ data: { enterpriseId, name, description, focusPoints } });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.customerCategoryCreate, { type: "CustomerCategory", id: item.id });
      return NextResponse.json({ item }, { status: 201 });
    }
    if (body.kind === "customer_tag") {
      const name = text(body.name, 80, true);
      const description = text(body.description, 500);
      if (!name || description === null) return NextResponse.json({ error: "请检查客户标签内容" }, { status: 400 });
      const item = await prisma.customerTag.create({ data: { enterpriseId, name, description } });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.customerTagCreate, { type: "CustomerTag", id: item.id });
      return NextResponse.json({ item }, { status: 201 });
    }
    if (body.kind === "stage") {
      const label = text(body.name, 80, true);
      const code = stageCode(body.code);
      const description = text(body.customerStatusDescription ?? body.description, 500);
      const goal = text(body.stageGoal ?? body.goal, 1000);
      const recommendedActions = text(body.keyActions ?? body.recommendedActions, 1200);
      const aiRules = text(body.completionCriteria ?? body.aiRules, 1200);
      if (!label || ("code" in body && !code) || [description, goal, recommendedActions, aiRules].some(value => value === null)) {
        return NextResponse.json({ error: "请检查客户推进阶段内容" }, { status: 400 });
      }
      const maximum = await prisma.stageOption.aggregate({ where: { enterpriseId }, _max: { sortOrder: true } });
      const item = await prisma.stageOption.create({ data: {
        enterpriseId, value: code ?? `stage_${randomUUID().replaceAll("-", "")}`, label, description: description!, goal: goal!,
        recommendedActions: recommendedActions!, aiRules: aiRules!, sortOrder: (maximum._max.sortOrder ?? -10) + 10
      } });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.stageCreate, { type: "StageOption", id: item.id });
      return NextResponse.json({ item }, { status: 201 });
    }
    if (body.kind === "rule") {
      const ruleType = text(body.ruleType, 40, true);
      const content = text(body.content, 2000, true);
      const priority = Number(body.priority ?? 100);
      if (!ruleType || !SALES_RULE_TYPES.some(item => item.value === ruleType) || !content || !Number.isInteger(priority) || priority < 1 || priority > 999) {
        return NextResponse.json({ error: "请检查沟通规则内容" }, { status: 400 });
      }
      const item = await prisma.salesRule.create({ data: { enterpriseId, ruleType, content, priority } });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.salesRuleCreate, { type: "SalesRule", id: item.id });
      return NextResponse.json({ item }, { status: 201 });
    }
    if (body.kind === "arsenal") {
      const title = text(body.name, 120, true);
      const category = text(body.category, 40, true);
      const description = text(body.description, 2000);
      const talkTrack = text(body.talkTrack, 2000);
      const audience = text(body.audience, 500);
      const useScenario = text(body.useScenario, 1000);
      const nextAction = text(body.nextAction, 1000);
      const knowledgeReference = text(body.knowledgeReference, 1000);
      if (!title || !category || !SALES_ASSET_CATEGORIES.some(item => item.value === category) || [description, talkTrack, audience, useScenario, nextAction, knowledgeReference].some(value => value === null)) {
        return NextResponse.json({ error: "请检查销售武器内容" }, { status: 400 });
      }
      const businessPack = await prisma.businessPack.findFirst({ where: { enterpriseId, enabled: true }, orderBy: { id: "asc" }, select: { id: true } });
      if (!businessPack) return NextResponse.json({ error: "业务包不存在或不可访问" }, { status: 400 });
      const stage = body.relatedStageId ? await validStage(enterpriseId, body.relatedStageId) : null;
      if (body.relatedStageId && !stage) return NextResponse.json({ error: "关联阶段不存在或不可访问" }, { status: 400 });
      const item = await prisma.arsenalItem.create({ data: {
        enterpriseId, businessPackId: businessPack.id, title, category, description: description!,
        script: talkTrack || "", contentJson: arsenalSolutionContent("{}", {
          audience: audience!, useScenario: useScenario!, nextAction: nextAction!, knowledgeReference: knowledgeReference!
        }), relatedStageId: stage?.id, status: "published"
      } });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.arsenalCreate, { type: "ArsenalItem", id: item.id });
      return NextResponse.json({ item }, { status: 201 });
    }
  } catch (error) {
    if (conflict(error)) return NextResponse.json({ error: "同名配置已存在" }, { status: 409 });
    throw error;
  }
  return NextResponse.json({ error: "不支持的配置类型" }, { status: 400 });
}

export async function PATCH(request: Request) {
  const identity = await identityOrResponse();
  if (identity instanceof NextResponse) return identity;
  const enterpriseId = identity.enterpriseId;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || "enterpriseId" in body || "tenantId" in body) {
    return NextResponse.json({ error: "请求内容无效" }, { status: 400 });
  }
  const id = text(body.id, 128, true);
  if (!id) return NextResponse.json({ error: "配置标识无效" }, { status: 400 });

  try {
    if (body.kind === "customer_category") {
      const owned = await prisma.customerCategory.findFirst({ where: { id, enterpriseId }, select: { id: true } });
      if (!owned) return NextResponse.json({ error: "客户分类不存在或不可访问" }, { status: 404 });
      const name = text(body.name, 80, true); const description = text(body.description, 500); const focusPoints = text(body.focusPoints, 1200);
      if (!name || description === null || focusPoints === null) return NextResponse.json({ error: "请检查客户分类内容" }, { status: 400 });
      const item = await prisma.customerCategory.update({ where: { id: owned.id }, data: { name, description, focusPoints, enabled: enabled(body.enabled) } });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.customerCategoryUpdate, { type: "CustomerCategory", id: item.id });
      return NextResponse.json({ item });
    }
    if (body.kind === "customer_tag") {
      const owned = await prisma.customerTag.findFirst({ where: { id, enterpriseId }, select: { id: true } });
      if (!owned) return NextResponse.json({ error: "客户标签不存在或不可访问" }, { status: 404 });
      const name = text(body.name, 80, true); const description = text(body.description, 500);
      if (!name || description === null) return NextResponse.json({ error: "请检查客户标签内容" }, { status: 400 });
      const item = await prisma.customerTag.update({ where: { id: owned.id }, data: { name, description, enabled: enabled(body.enabled) } });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.customerTagUpdate, { type: "CustomerTag", id: item.id });
      return NextResponse.json({ item });
    }
    if (body.kind === "stage") {
      const owned = await prisma.stageOption.findFirst({ where: { id, enterpriseId } });
      if (!owned) return NextResponse.json({ error: "客户推进阶段不存在或不可访问" }, { status: 404 });
      if (body.operation === "move" && (body.direction === "up" || body.direction === "down")) {
        const rows = await prisma.stageOption.findMany({ where: { enterpriseId }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }], select: { id: true } });
        const current = rows.findIndex(row => row.id === owned.id);
        const destination = body.direction === "up" ? current - 1 : current + 1;
        if (current >= 0 && destination >= 0 && destination < rows.length) {
          [rows[current], rows[destination]] = [rows[destination], rows[current]];
          await prisma.$transaction(rows.map((row, index) => prisma.stageOption.update({ where: { id: row.id }, data: { sortOrder: index * 10 } })));
        }
        await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.stageUpdate, { type: "StageOption", id: owned.id });
        return NextResponse.json({ moved: true });
      }
      const label = text(body.name, 80, true); const description = text(body.customerStatusDescription ?? body.description, 500);
      const goal = text(body.stageGoal ?? body.goal, 1000); const recommendedActions = text(body.keyActions ?? body.recommendedActions, 1200); const aiRules = text(body.completionCriteria ?? body.aiRules, 1200);
      if (!label || [description, goal, recommendedActions, aiRules].some(value => value === null)) return NextResponse.json({ error: "请检查客户推进阶段内容" }, { status: 400 });
      const item = await prisma.stageOption.update({ where: { id: owned.id }, data: { label, description: description!, goal: goal!, recommendedActions: recommendedActions!, aiRules: aiRules!, enabled: enabled(body.enabled) } });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.stageUpdate, { type: "StageOption", id: item.id });
      return NextResponse.json({ item });
    }
    if (body.kind === "rule") {
      const owned = await prisma.salesRule.findFirst({ where: { id, enterpriseId }, select: { id: true } });
      if (!owned) return NextResponse.json({ error: "沟通规则不存在或不可访问" }, { status: 404 });
      const ruleType = text(body.ruleType, 40, true); const content = text(body.content, 2000, true); const priority = Number(body.priority ?? 100);
      if (!ruleType || !SALES_RULE_TYPES.some(item => item.value === ruleType) || !content || !Number.isInteger(priority) || priority < 1 || priority > 999) return NextResponse.json({ error: "请检查沟通规则内容" }, { status: 400 });
      const item = await prisma.salesRule.update({ where: { id: owned.id }, data: { ruleType, content, priority, enabled: enabled(body.enabled) } });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.salesRuleUpdate, { type: "SalesRule", id: item.id });
      return NextResponse.json({ item });
    }
    if (body.kind === "arsenal") {
      const owned = await prisma.arsenalItem.findFirst({ where: { id, enterpriseId }, select: { id: true, sourceAssetId: true, contentJson: true } });
      if (!owned) return NextResponse.json({ error: "销售武器不存在或不可访问" }, { status: 404 });
      if (owned.sourceAssetId) return NextResponse.json({ error: "来源资产必须通过武器库的人工审核操作处理" }, { status: 403 });
      const title = text(body.name, 120, true); const category = text(body.category, 40, true); const description = text(body.description, 2000);
      const talkTrack = text(body.talkTrack, 2000); const audience = text(body.audience, 500); const useScenario = text(body.useScenario, 1000);
      const nextAction = text(body.nextAction, 1000); const knowledgeReference = text(body.knowledgeReference, 1000);
      if (!title || !category || !SALES_ASSET_CATEGORIES.some(item => item.value === category) || [description, talkTrack, audience, useScenario, nextAction, knowledgeReference].some(value => value === null)) return NextResponse.json({ error: "请检查销售武器内容" }, { status: 400 });
      const stage = body.relatedStageId ? await validStage(enterpriseId, body.relatedStageId) : null;
      if (body.relatedStageId && !stage) return NextResponse.json({ error: "关联阶段不存在或不可访问" }, { status: 400 });
      const item = await prisma.arsenalItem.update({ where: { id: owned.id }, data: {
        title, category, description: description!, script: talkTrack!, relatedStageId: stage?.id ?? null,
        contentJson: arsenalSolutionContent(owned.contentJson, { audience: audience!, useScenario: useScenario!, nextAction: nextAction!, knowledgeReference: knowledgeReference! }),
        status: enabled(body.enabled) ? "published" : "disabled"
      } });
      await recordPlatformImpersonationOperation(identity, PLATFORM_IMPERSONATION_ACTIONS.arsenalUpdate, { type: "ArsenalItem", id: item.id });
      return NextResponse.json({ item });
    }
  } catch (error) {
    if (conflict(error)) return NextResponse.json({ error: "同名配置已存在" }, { status: 409 });
    throw error;
  }
  return NextResponse.json({ error: "不支持的配置类型" }, { status: 400 });
}
