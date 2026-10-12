import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashUserPassword } from "@/lib/auth/production-credentials";
import { generateTemporaryCredential, normalizeAccountEmail, temporaryCredentialExpiry } from "@/lib/auth/account-security";

export class LastActiveEnterpriseAdministratorError extends Error {
  constructor() {
    super("必须保留至少一名已启用的企业管理员");
    this.name = "LastActiveEnterpriseAdministratorError";
  }
}

export class GlobalAccountProfileRequiredError extends Error {
  constructor() {
    super("该登录身份属于多个企业或同时具有平台身份，请由平台管理员在企业账号管理中修改全局登录邮箱");
    this.name = "GlobalAccountProfileRequiredError";
  }
}

export async function createEnterpriseMember(input: {
  enterpriseId: string;
  actorIdentityId: string | null;
  name: string;
  email: string;
  role: "admin" | "sales";
  temporaryCredential?: string;
}) {
  const email = normalizeAccountEmail(input.email);
  const generatedCredential = input.temporaryCredential === undefined;
  const temporaryCredential = input.temporaryCredential ?? generateTemporaryCredential();
  const passwordHash = await hashUserPassword(temporaryCredential);
  const expiresAt = temporaryCredentialExpiry();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(hashtextextended(${`marketclaw:account-email:${email}`}, 0))`;
        const existingIdentity = await tx.unifiedUser.findUnique({ where: { email }, select: { id: true } });
        if (existingIdentity) throw new Error("ACCOUNT_EMAIL_ALREADY_EXISTS");
        const identity = await tx.unifiedUser.create({
          data: { email, name: input.name, passwordHash, enabled: true, mustChangePassword: true, temporaryCredentialExpiresAt: expiresAt }
        });
        const member = await tx.user.create({
          data: { identityId: identity.id, enterpriseId: input.enterpriseId, name: input.name, email, role: input.role, passwordHash, enabled: true },
          select: { id: true, name: true, email: true, role: true, enabled: true }
        });
        await tx.accountAuditEvent.create({ data: { actorIdentityId: input.actorIdentityId, targetIdentityId: identity.id, enterpriseId: input.enterpriseId, action: "ACCOUNT_CREATED", outcome: "SUCCESS", metadata: { role: input.role } } });
        return { member, temporaryCredential: generatedCredential ? temporaryCredential : null, temporaryCredentialExpiresAt: expiresAt };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034" && attempt < 2) continue;
      throw error;
    }
  }
  throw new Error("MEMBER_CREATE_RETRY_EXHAUSTED");
}

export async function updateEnterpriseMember(input: {
  enterpriseId: string;
  actorIdentityId: string | null;
  memberId: string;
  name?: string;
  email?: string;
  role: "admin" | "sales";
  enabled: boolean;
}) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(hashtextextended(${input.enterpriseId}, 0))`;
        const member = await tx.user.findFirst({
          where: { id: input.memberId, enterpriseId: input.enterpriseId },
          select: { id: true, identityId: true, name: true, email: true, role: true, enabled: true }
        });
        if (!member) return null;
        const removesActiveAdministrator = member.role === "admin" && member.enabled && (input.role !== "admin" || !input.enabled);
        if (removesActiveAdministrator) {
          const activeAdministratorCount = await tx.user.count({
            where: { enterpriseId: input.enterpriseId, role: "admin", enabled: true }
          });
          if (activeAdministratorCount <= 1) throw new LastActiveEnterpriseAdministratorError();
        }
        const name = input.name?.trim() || member.name;
        const email = normalizeAccountEmail(input.email ?? member.email);
        if (email !== member.email) {
          if (member.identityId) {
            const identityScope = await tx.unifiedUser.findUnique({
              where: { id: member.identityId },
              select: { _count: { select: { enterpriseMemberships: true, platformAdministrators: true } } }
            });
            if (!identityScope || identityScope._count.enterpriseMemberships !== 1 || identityScope._count.platformAdministrators !== 0) {
              throw new GlobalAccountProfileRequiredError();
            }
          }
          await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(hashtextextended(${`marketclaw:account-email:${email}`}, 0))`;
          const [existingMember, existingIdentity] = await Promise.all([
            tx.user.findUnique({ where: { email }, select: { id: true } }),
            tx.unifiedUser.findUnique({ where: { email }, select: { id: true } })
          ]);
          if ((existingMember && existingMember.id !== member.id) || (existingIdentity && existingIdentity.id !== member.identityId)) {
            throw new Error("ACCOUNT_EMAIL_ALREADY_EXISTS");
          }
        }
        const updated = await tx.user.update({
          where: { id: member.id },
          data: { name, email, role: input.role, enabled: input.enabled, ...(email !== member.email ? { authVersion: { increment: 1 } } : {}) },
          select: { id: true, name: true, email: true, role: true, enabled: true }
        });
        if (member.identityId) {
          await tx.unifiedUser.update({ where: { id: member.identityId }, data: { name, email, enabled: input.enabled, authVersion: { increment: 1 } } });
          await tx.accountAuditEvent.create({ data: {
            actorIdentityId: input.actorIdentityId,
            targetIdentityId: member.identityId,
            enterpriseId: input.enterpriseId,
            action: member.enabled !== input.enabled ? (input.enabled ? "ACCOUNT_RESTORED" : "ACCOUNT_DISABLED") : member.role !== input.role ? "ROLE_CHANGED" : "PROFILE_CHANGED",
            outcome: "SUCCESS",
            metadata: { previousRole: member.role, role: input.role, emailChanged: member.email !== email, nameChanged: member.name !== name }
          } });
        }
        return updated;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034" && attempt < 2) continue;
      throw error;
    }
  }
  throw new Error("MEMBER_UPDATE_RETRY_EXHAUSTED");
}

export async function deleteUnusedEnterpriseMember(input: {
  enterpriseId: string;
  actorIdentityId: string | null;
  memberId: string;
}) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(hashtextextended(${input.enterpriseId}, 0))`;
    const member = await tx.user.findFirst({
      where: { id: input.memberId, enterpriseId: input.enterpriseId },
      select: { id: true, identityId: true, role: true, enabled: true }
    });
    if (!member) return null;
    if (member.role === "admin" && member.enabled) {
      const activeAdministratorCount = await tx.user.count({ where: { enterpriseId: input.enterpriseId, role: "admin", enabled: true } });
      if (activeAdministratorCount <= 1) throw new LastActiveEnterpriseAdministratorError();
    }
    const counts = await memberHistoryCounts(tx, input.enterpriseId, member.id);
    if (!counts || hasBusinessHistory(counts)) throw new EnterpriseMemberHasBusinessHistoryError();
    await tx.user.delete({ where: { id: member.id } });
    if (member.identityId) {
      await tx.unifiedUser.update({ where: { id: member.identityId }, data: {
        enabled: false,
        authVersion: { increment: 1 },
        accountPurpose: "deleted_enterprise_member"
      } });
      await tx.accountAuditEvent.create({ data: {
        actorIdentityId: input.actorIdentityId,
        targetIdentityId: member.identityId,
        enterpriseId: input.enterpriseId,
        action: "ENTERPRISE_MEMBERSHIP_DELETED",
        outcome: "SUCCESS",
        metadata: { role: member.role }
      } });
    }
    return { id: member.id };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export class EnterpriseMemberHasBusinessHistoryError extends Error {
  constructor() {
    super("该成员已有业务历史，只能停用，不能删除");
    this.name = "EnterpriseMemberHasBusinessHistoryError";
  }
}

type MemberHistoryCounts = {
  wecomBindings: number;
  followupDrafts: number;
  createdCustomers: number;
  ownedConversations: number;
  reviewedKnowledgeCandidates: number;
  contentSupplyAudits: number;
  reviewedSourceAssets: number;
  aiUsageEvents: number;
};

function hasBusinessHistory(counts: MemberHistoryCounts) {
  return Object.values(counts).some(count => count > 0);
}

async function memberHistoryCounts(tx: Prisma.TransactionClient | typeof prisma, enterpriseId: string, memberId: string) {
  const [member, aiUsageEvents] = await Promise.all([
    tx.user.findFirst({
      where: { id: memberId, enterpriseId },
      select: { id: true, _count: { select: {
        wecomBindings: true,
        followupDrafts: true,
        createdCustomers: true,
        ownedConversations: true,
        reviewedKnowledgeCandidates: true,
        contentSupplyAudits: true,
        reviewedSourceAssets: true
      } } }
    }),
    tx.aiUsageEvent.count({ where: { enterpriseId, memberId } })
  ]);
  if (!member) return null;
  return { ...member._count, aiUsageEvents } satisfies MemberHistoryCounts;
}

export async function enterpriseMemberDeletionEligibility(enterpriseId: string, memberId: string) {
  const counts = await memberHistoryCounts(prisma, enterpriseId, memberId);
  if (!counts) return null;
  return { allowed: !hasBusinessHistory(counts), hasBusinessHistory: hasBusinessHistory(counts) };
}

export async function resetEnterpriseMemberPassword(input: {
  enterpriseId: string;
  actorIdentityId: string | null;
  memberId: string;
  temporaryCredential?: string;
}) {
  const generatedCredential = input.temporaryCredential === undefined;
  const temporaryCredential = input.temporaryCredential ?? generateTemporaryCredential();
  const passwordHash = await hashUserPassword(temporaryCredential);
  const expiresAt = temporaryCredentialExpiry();
  const result = await prisma.$transaction(async tx => {
    const member = await tx.user.findFirst({
      where: { id: input.memberId, enterpriseId: input.enterpriseId },
      select: { id: true, identityId: true }
    });
    if (!member?.identityId) return null;
    await tx.unifiedUser.update({ where: { id: member.identityId }, data: {
      passwordHash,
      mustChangePassword: true,
      temporaryCredentialExpiresAt: expiresAt,
      authVersion: { increment: 1 }
    } });
    await tx.user.update({ where: { id: member.id }, data: { passwordHash, authVersion: { increment: 1 } } });
    await tx.accountAuditEvent.create({ data: {
      actorIdentityId: input.actorIdentityId,
      targetIdentityId: member.identityId,
      enterpriseId: input.enterpriseId,
      action: "PASSWORD_RESET_BY_ADMIN",
      outcome: "SUCCESS"
    } });
    return { temporaryCredentialExpiresAt: expiresAt };
  });
  return result ? { ...result, temporaryCredential: generatedCredential ? temporaryCredential : null } : null;
}
