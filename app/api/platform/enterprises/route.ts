import { NextResponse } from "next/server";
import { AuthenticationRequiredError, requirePlatformAdminIdentity } from "@/lib/auth-mode";
import { listPlatformEnterprises, provisionWebsiteEnterprise } from "@/lib/platform/enterprise-provisioning";
import {
  isEnterpriseSourceType,
  isEnterpriseType,
  isServiceDurationDays
} from "@/lib/platform/enterprise-lifecycle-contract";
import {
  EnterpriseLifecycleError,
  updateEnterpriseLifecycle,
  type EnterpriseLifecycleAction
} from "@/lib/platform/enterprise-lifecycle";

async function platformIdentityOrResponse() {
  try {
    return await requirePlatformAdminIdentity();
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return NextResponse.json({ error: "请使用平台管理员账号登录" }, { status: 401 });
    throw error;
  }
}

export async function GET() {
  const identity = await platformIdentityOrResponse();
  if (identity instanceof NextResponse) return identity;
  const enterprises = await listPlatformEnterprises();
  return NextResponse.json({
    platformAdministrator: { name: identity.userName, email: identity.userEmail },
    enterprises: enterprises.map(enterprise => ({
      id: enterprise.id,
      name: enterprise.name,
      createdAt: enterprise.createdAt,
      enterpriseType: enterprise.enterpriseType,
      enterpriseStatus: enterprise.enterpriseStatus,
      activatedAt: enterprise.activatedAt,
      serviceDurationDays: enterprise.serviceDurationDays,
      expireAt: enterprise.expireAt,
      sourceType: enterprise.sourceType,
      deletionRequestedAt: enterprise.deletionRequestedAt,
      businessPackName: enterprise.businessPackName,
      lastActiveAt: enterprise.lastActiveAt,
      remainingDays: Math.ceil((enterprise.expireAt.getTime() - Date.now()) / 86_400_000),
      memberCount: enterprise._count.users,
      activeAdministratorCount: enterprise.users.length,
      wecomAuthorizationCount: enterprise._count.wecomAuthorizations,
      websiteProvisionedAt: enterprise.websiteProvisioning?.createdAt ?? null
    }))
  });
}

export async function POST(request: Request) {
  const identity = await platformIdentityOrResponse();
  if (identity instanceof NextResponse) return identity;
  const body = await request.json().catch(() => null);
  const enterpriseName = typeof body?.enterpriseName === "string" ? body.enterpriseName.trim() : "";
  const administratorName = typeof body?.administratorName === "string" ? body.administratorName.trim() : "";
  const administratorEmail = typeof body?.administratorEmail === "string" ? body.administratorEmail.trim().toLowerCase() : "";
  const enterpriseType = body?.enterpriseType;
  const sourceType = body?.sourceType;
  const serviceDurationDays = Number(body?.serviceDurationDays);
  if (!enterpriseName || enterpriseName.length > 120) return NextResponse.json({ error: "企业名称不能为空且不能超过 120 个字符" }, { status: 400 });
  if (!administratorName || administratorName.length > 80) return NextResponse.json({ error: "管理员姓名不能为空且不能超过 80 个字符" }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(administratorEmail) || administratorEmail.length > 320) return NextResponse.json({ error: "管理员邮箱格式无效" }, { status: 400 });
  if (!isEnterpriseType(enterpriseType)) return NextResponse.json({ error: "企业类型无效" }, { status: 400 });
  if (!isEnterpriseSourceType(sourceType)) return NextResponse.json({ error: "企业来源无效" }, { status: 400 });
  if (!isServiceDurationDays(serviceDurationDays)) return NextResponse.json({ error: "服务期限必须为 1-3650 天" }, { status: 400 });
  try {
    const result = await provisionWebsiteEnterprise({
      platformAdminId: identity.platformAdminId,
      enterpriseName,
      administratorName,
      administratorEmail,
      enterpriseType,
      sourceType,
      serviceDurationDays
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "ACCOUNT_EMAIL_ALREADY_EXISTS") {
      return NextResponse.json({ error: "该邮箱已用于其他账号" }, { status: 409 });
    }
    throw error;
  }
}

const LIFECYCLE_ACTIONS = new Set<EnterpriseLifecycleAction>(["update_profile", "disable", "restore", "archive", "request_delete"]);

export async function PATCH(request: Request) {
  const identity = await platformIdentityOrResponse();
  if (identity instanceof NextResponse) return identity;
  const body = await request.json().catch(() => null);
  const enterpriseId = typeof body?.enterpriseId === "string" ? body.enterpriseId.trim() : "";
  const action = typeof body?.action === "string" && LIFECYCLE_ACTIONS.has(body.action as EnterpriseLifecycleAction)
    ? body.action as EnterpriseLifecycleAction
    : null;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(enterpriseId) || !action) {
    return NextResponse.json({ error: "企业或操作标识无效" }, { status: 400 });
  }

  const serviceDurationDays = Number(body?.serviceDurationDays);
  const enterpriseName = typeof body?.enterpriseName === "string" ? body.enterpriseName.trim() : "";
  if (action === "update_profile" && (
    !enterpriseName
    || enterpriseName.length > 120
    || !isEnterpriseType(body?.enterpriseType)
    || !isEnterpriseSourceType(body?.sourceType)
    || !isServiceDurationDays(serviceDurationDays)
  )) {
    return NextResponse.json({ error: "企业名称、类型、来源或服务期限无效" }, { status: 400 });
  }

  try {
    const enterprise = await updateEnterpriseLifecycle({
      enterpriseId,
      action,
      enterpriseName: action === "update_profile" ? enterpriseName : undefined,
      enterpriseType: action === "update_profile" ? body.enterpriseType : undefined,
      sourceType: action === "update_profile" ? body.sourceType : undefined,
      serviceDurationDays: action === "update_profile" ? serviceDurationDays : undefined
    });
    return NextResponse.json({ updated: true, enterprise });
  } catch (error) {
    if (error instanceof EnterpriseLifecycleError && error.code === "ENTERPRISE_NOT_FOUND") {
      return NextResponse.json({ error: "企业不存在" }, { status: 404 });
    }
    if (error instanceof EnterpriseLifecycleError && error.code === "INVALID_TRANSITION") {
      return NextResponse.json({ error: "当前企业状态不允许此操作，请刷新后重试" }, { status: 409 });
    }
    throw error;
  }
}
