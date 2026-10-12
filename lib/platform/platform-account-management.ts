import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { generateTemporaryCredential, temporaryCredentialExpiry } from "@/lib/auth/account-security";
import { hashUserPassword } from "@/lib/auth/production-credentials";
import { normalizeAccountEmail } from "@/lib/auth/account-security";
import { LastActiveEnterpriseAdministratorError } from "@/lib/admin/member-management";

export class LastActivePlatformAdministratorError extends Error {
  constructor() { super("必须保留至少一名已启用的平台管理员"); this.name = "LastActivePlatformAdministratorError"; }
}

export class AccountHasBoundBusinessHistoryError extends Error {
  constructor() { super("该成员已绑定业务历史或企微身份，不能直接移动企业归属；请保留原归属并新建正确账号"); this.name = "AccountHasBoundBusinessHistoryError"; }
}

export async function updateAccountProfile(input: { actorIdentityId: string; targetIdentityId: string; name: string; email: string }) {
  const email = normalizeAccountEmail(input.email);
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(hashtextextended(${`marketclaw:account-email:${email}`}, 0))`;
    const identity = await tx.unifiedUser.findUnique({ where: { id: input.targetIdentityId }, select: { id: true, email: true } });
    if (!identity) return null;
    const collision = await tx.unifiedUser.findUnique({ where: { email }, select: { id: true } });
    if (collision && collision.id !== identity.id) throw new Error("ACCOUNT_EMAIL_ALREADY_EXISTS");
    await tx.unifiedUser.update({ where: { id: identity.id }, data: { name: input.name, email, authVersion: { increment: 1 } } });
    await tx.user.updateMany({ where: { identityId: identity.id }, data: { name: input.name, email, authVersion: { increment: 1 } } });
    await tx.platformAdmin.updateMany({ where: { identityId: identity.id }, data: { name: input.name, email } });
    await tx.accountAuditEvent.create({ data: { actorIdentityId: input.actorIdentityId, targetIdentityId: identity.id, action: "ACCOUNT_PROFILE_CORRECTED", outcome: "SUCCESS", metadata: { emailChanged: identity.email !== email } } });
    return { id: identity.id, name: input.name, email };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function correctEnterpriseMembership(input: { actorIdentityId: string; memberId: string; currentEnterpriseId: string; targetEnterpriseId: string; role: "admin" | "sales" }) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(hashtextextended(${`marketclaw:membership:${input.currentEnterpriseId}`}, 0))`;
    await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(hashtextextended(${`marketclaw:membership:${input.targetEnterpriseId}`}, 0))`;
    const [member, targetEnterprise] = await Promise.all([
      tx.user.findFirst({ where: { id: input.memberId, enterpriseId: input.currentEnterpriseId }, select: {
        id: true, identityId: true, enterpriseId: true, role: true, enabled: true,
        _count: { select: { wecomBindings: true, followupDrafts: true, createdCustomers: true, reviewedSourceAssets: true, contentSupplyAudits: true } }
      } }),
      tx.enterprise.findUnique({ where: { id: input.targetEnterpriseId }, select: { id: true, enterpriseType: true } })
    ]);
    if (!member?.identityId || !targetEnterprise || targetEnterprise.enterpriseType === "system") return null;
    const enterpriseChanges = member.enterpriseId !== targetEnterprise.id;
    if (enterpriseChanges && Object.values(member._count).some(count => count > 0)) throw new AccountHasBoundBusinessHistoryError();
    const removesActiveAdministrator = member.role === "admin" && member.enabled && (input.role !== "admin" || enterpriseChanges);
    if (removesActiveAdministrator) {
      const activeCount = await tx.user.count({ where: { enterpriseId: member.enterpriseId, role: "admin", enabled: true } });
      if (activeCount <= 1) throw new LastActiveEnterpriseAdministratorError();
    }
    const updated = await tx.user.update({ where: { id: member.id }, data: { enterpriseId: targetEnterprise.id, role: input.role, authVersion: { increment: 1 } }, select: { id: true, enterpriseId: true, role: true } });
    await tx.unifiedUser.update({ where: { id: member.identityId }, data: { authVersion: { increment: 1 } } });
    await tx.accountAuditEvent.create({ data: { actorIdentityId: input.actorIdentityId, targetIdentityId: member.identityId, enterpriseId: targetEnterprise.id, action: enterpriseChanges ? "ENTERPRISE_MEMBERSHIP_CORRECTED" : "ROLE_CHANGED", outcome: "SUCCESS", metadata: { previousEnterpriseId: member.enterpriseId, previousRole: member.role, role: input.role } } });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function invalidateAccountSessions(input: { actorIdentityId: string; targetIdentityId: string }) {
  return prisma.$transaction(async tx => {
    const identity = await tx.unifiedUser.findUnique({ where: { id: input.targetIdentityId }, select: { id: true, platformAdministrators: { select: { id: true } } } });
    if (!identity) return null;
    await tx.unifiedUser.update({ where: { id: identity.id }, data: { authVersion: { increment: 1 } } });
    await tx.user.updateMany({ where: { identityId: identity.id }, data: { authVersion: { increment: 1 } } });
    const platformIds = identity.platformAdministrators.map(item => item.id);
    if (platformIds.length) await tx.platformImpersonationSession.updateMany({ where: { platformAdminId: { in: platformIds }, endedAt: null }, data: { endedAt: new Date() } });
    await tx.accountAuditEvent.create({ data: { actorIdentityId: input.actorIdentityId, targetIdentityId: identity.id, action: "SESSIONS_INVALIDATED_BY_ADMIN", outcome: "SUCCESS" } });
    return { id: identity.id };
  });
}

export async function setPlatformAdministratorEnabled(input: { actorIdentityId: string; platformAdminId: string; enabled: boolean }) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(hashtextextended('marketclaw:platform-administrators', 0))`;
    const administrator = await tx.platformAdmin.findUnique({ where: { id: input.platformAdminId }, select: { id: true, identityId: true, enabled: true } });
    if (!administrator?.identityId) return null;
    if (administrator.enabled && !input.enabled) {
      const activeCount = await tx.platformAdmin.count({ where: { enabled: true } });
      if (activeCount <= 1) throw new LastActivePlatformAdministratorError();
    }
    await tx.platformAdmin.update({ where: { id: administrator.id }, data: { enabled: input.enabled } });
    await tx.unifiedUser.update({ where: { id: administrator.identityId }, data: { enabled: input.enabled, authVersion: { increment: 1 } } });
    await tx.accountAuditEvent.create({ data: { actorIdentityId: input.actorIdentityId, targetIdentityId: administrator.identityId, action: input.enabled ? "ACCOUNT_RESTORED" : "ACCOUNT_DISABLED", outcome: "SUCCESS", metadata: { scope: "platform" } } });
    return { id: administrator.id, enabled: input.enabled };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function resetPlatformAdministratorPassword(input: { actorIdentityId: string; platformAdminId: string; temporaryCredential?: string }) {
  const generatedCredential = input.temporaryCredential === undefined;
  const temporaryCredential = input.temporaryCredential ?? generateTemporaryCredential();
  const passwordHash = await hashUserPassword(temporaryCredential);
  const temporaryCredentialExpiresAt = temporaryCredentialExpiry();
  const result = await prisma.$transaction(async tx => {
    const administrator = await tx.platformAdmin.findUnique({ where: { id: input.platformAdminId }, select: { id: true, identityId: true } });
    if (!administrator?.identityId) return null;
    await tx.platformAdmin.update({ where: { id: administrator.id }, data: { passwordHash } });
    await tx.unifiedUser.update({ where: { id: administrator.identityId }, data: { passwordHash, mustChangePassword: true, temporaryCredentialExpiresAt, authVersion: { increment: 1 } } });
    await tx.accountAuditEvent.create({ data: { actorIdentityId: input.actorIdentityId, targetIdentityId: administrator.identityId, action: "PASSWORD_RESET_BY_ADMIN", outcome: "SUCCESS", metadata: { scope: "platform" } } });
    return true;
  });
  return result ? { temporaryCredential: generatedCredential ? temporaryCredential : null, temporaryCredentialExpiresAt } : null;
}
