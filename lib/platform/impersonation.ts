import { prisma } from "@/lib/prisma";
import { enterpriseIsUsable } from "@/lib/platform/enterprise-lifecycle-contract";

export const PLATFORM_IMPERSONATION_ACTIONS = {
  enter: "IMPERSONATION_ENTER",
  exit: "IMPERSONATION_EXIT",
  memberCreate: "ADMIN_MEMBER_CREATE",
  memberUpdate: "ADMIN_MEMBER_UPDATE",
  arsenalCreate: "ADMIN_ARSENAL_CREATE",
  arsenalUpdate: "ADMIN_ARSENAL_UPDATE",
  phraseCreate: "ADMIN_PHRASE_CREATE",
  phraseUpdate: "ADMIN_PHRASE_UPDATE",
  stageCreate: "ADMIN_STAGE_CREATE",
  stageUpdate: "ADMIN_STAGE_UPDATE",
  actionCreate: "ADMIN_ACTION_CREATE",
  actionUpdate: "ADMIN_ACTION_UPDATE",
  customerCategoryCreate: "ADMIN_CUSTOMER_CATEGORY_CREATE",
  customerCategoryUpdate: "ADMIN_CUSTOMER_CATEGORY_UPDATE",
  customerTagCreate: "ADMIN_CUSTOMER_TAG_CREATE",
  customerTagUpdate: "ADMIN_CUSTOMER_TAG_UPDATE",
  salesRuleCreate: "ADMIN_SALES_RULE_CREATE",
  salesRuleUpdate: "ADMIN_SALES_RULE_UPDATE",
  knowledgeCreate: "ADMIN_KNOWLEDGE_CREATE",
  knowledgeUpdate: "ADMIN_KNOWLEDGE_UPDATE",
  knowledgeDelete: "ADMIN_KNOWLEDGE_DELETE",
  wecomBindingCreate: "ADMIN_WECOM_BINDING_CREATE"
} as const;

export type PlatformImpersonationIdentity = {
  identitySource: "platform_impersonation";
  platformAdminId: string;
  enterpriseId: string;
  impersonationId: string;
};

export async function beginPlatformImpersonation(input: { platformAdminId: string; enterpriseId: string }) {
  return prisma.$transaction(async tx => {
    const enterprise = await tx.enterprise.findUnique({
      where: { id: input.enterpriseId },
      select: { id: true, name: true, enterpriseStatus: true }
    });
    if (!enterprise) return null;
    if (!enterpriseIsUsable(enterprise.enterpriseStatus)) throw new Error("ENTERPRISE_UNAVAILABLE");
    const session = await tx.platformImpersonationSession.create({
      data: { platformAdminId: input.platformAdminId, enterpriseId: enterprise.id }
    });
    await tx.platformImpersonationAudit.create({
      data: {
        impersonationId: session.id,
        platformAdminId: input.platformAdminId,
        enterpriseId: enterprise.id,
        action: PLATFORM_IMPERSONATION_ACTIONS.enter
      }
    });
    return { id: session.id, startedAt: session.startedAt, enterprise: { id: enterprise.id, name: enterprise.name } };
  });
}

export async function endPlatformImpersonation(identity: PlatformImpersonationIdentity) {
  return prisma.$transaction(async tx => {
    const endedAt = new Date();
    const result = await tx.platformImpersonationSession.updateMany({
      where: {
        id: identity.impersonationId,
        platformAdminId: identity.platformAdminId,
        enterpriseId: identity.enterpriseId,
        endedAt: null
      },
      data: { endedAt }
    });
    if (result.count !== 1) return null;
    await tx.platformImpersonationAudit.create({
      data: {
        impersonationId: identity.impersonationId,
        platformAdminId: identity.platformAdminId,
        enterpriseId: identity.enterpriseId,
        action: PLATFORM_IMPERSONATION_ACTIONS.exit,
        occurredAt: endedAt
      }
    });
    return endedAt;
  });
}

export async function recordPlatformImpersonationOperation(
  identity: {
    identitySource: string;
    platformAdminId?: string;
    enterpriseId: string;
    impersonationId?: string;
  },
  action: Exclude<(typeof PLATFORM_IMPERSONATION_ACTIONS)[keyof typeof PLATFORM_IMPERSONATION_ACTIONS], "IMPERSONATION_ENTER" | "IMPERSONATION_EXIT">,
  target?: { type: string; id?: string | null }
) {
  if (identity.identitySource !== "platform_impersonation") return;
  if (!identity.platformAdminId || !identity.enterpriseId || !identity.impersonationId) {
    throw new Error("PLATFORM_IMPERSONATION_AUDIT_CONTEXT_MISSING");
  }
  await prisma.platformImpersonationAudit.create({
    data: {
      impersonationId: identity.impersonationId,
      platformAdminId: identity.platformAdminId,
      enterpriseId: identity.enterpriseId,
      action,
      targetType: target?.type,
      targetId: target?.id || undefined
    }
  });
}
