import { prisma } from "@/lib/prisma";
import { hashUserPassword, MAXIMUM_USER_PASSWORD_LENGTH, MINIMUM_USER_PASSWORD_LENGTH } from "@/lib/auth/production-credentials";
import { sendPasswordResetEmail } from "@/lib/auth/password-reset-email";

const RESET_TOKEN_BYTES = 32;
const RESET_LIFETIME_MS = 30 * 60 * 1000;

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export async function hashPasswordResetToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return base64Url(new Uint8Array(digest));
}

export function validateResetPassword(password: unknown, confirmation: unknown) {
  if (typeof password !== "string" || typeof confirmation !== "string") return { error: "新密码输入无效" };
  if (password !== confirmation) return { error: "两次输入的新密码不一致" };
  if (password.length < MINIMUM_USER_PASSWORD_LENGTH || password.length > MAXIMUM_USER_PASSWORD_LENGTH) {
    return { error: `新密码长度必须为 ${MINIMUM_USER_PASSWORD_LENGTH}-${MAXIMUM_USER_PASSWORD_LENGTH} 个字符` };
  }
  return { password };
}

export async function requestPasswordReset(emailInput: string, now = new Date()) {
  const email = emailInput.trim().toLowerCase();
  const identity = await prisma.unifiedUser.findUnique({ where: { email }, select: { id: true, email: true, enabled: true } });
  if (!identity?.enabled) return { accepted: true as const, deliveryAttempted: false as const };
  const bytes = crypto.getRandomValues(new Uint8Array(RESET_TOKEN_BYTES));
  const token = base64Url(bytes);
  const tokenHash = await hashPasswordResetToken(token);
  const expiresAt = new Date(now.getTime() + RESET_LIFETIME_MS);
  const request = await prisma.$transaction(async tx => {
    await tx.passwordResetRequest.updateMany({ where: { identityId: identity.id, usedAt: null }, data: { usedAt: now } });
    return tx.passwordResetRequest.create({ data: { identityId: identity.id, tokenHash, expiresAt }, select: { id: true } });
  });
  try {
    await sendPasswordResetEmail({ recipient: identity.email, token });
    await prisma.accountAuditEvent.create({ data: { targetIdentityId: identity.id, action: "PASSWORD_RESET_EMAIL_REQUESTED", outcome: "SUCCESS", metadata: { provider: "resend" } } });
  } catch {
    await prisma.$transaction([
      prisma.passwordResetRequest.updateMany({ where: { id: request.id, usedAt: null }, data: { usedAt: new Date() } }),
      prisma.accountAuditEvent.create({ data: { targetIdentityId: identity.id, action: "PASSWORD_RESET_EMAIL_REQUESTED", outcome: "FAILED", metadata: { reason: "DELIVERY_UNAVAILABLE" } } })
    ]).catch(() => undefined);
  }
  return { accepted: true as const, deliveryAttempted: true as const };
}

export async function confirmPasswordReset(input: { token: string; password: string }, now = new Date()) {
  if (input.token.length < 32 || input.token.length > 512) return { changed: false as const, error: "重置链接无效或已过期" };
  const tokenHash = await hashPasswordResetToken(input.token);
  return prisma.$transaction(async tx => {
    const request = await tx.passwordResetRequest.findUnique({ where: { tokenHash }, select: { id: true, identityId: true, usedAt: true, expiresAt: true } });
    if (!request || request.usedAt || request.expiresAt.getTime() <= now.getTime()) return { changed: false as const, error: "重置链接无效或已过期" };
    const claimed = await tx.passwordResetRequest.updateMany({ where: { id: request.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
    if (claimed.count !== 1) return { changed: false as const, error: "重置链接无效或已过期" };
    const passwordHash = await hashUserPassword(input.password);
    await tx.unifiedUser.update({ where: { id: request.identityId }, data: { passwordHash, mustChangePassword: false, temporaryCredentialExpiresAt: null, authVersion: { increment: 1 } } });
    await tx.user.updateMany({ where: { identityId: request.identityId }, data: { passwordHash, authVersion: { increment: 1 } } });
    await tx.platformAdmin.updateMany({ where: { identityId: request.identityId }, data: { passwordHash } });
    await tx.passwordResetRequest.updateMany({ where: { identityId: request.identityId, usedAt: null }, data: { usedAt: now } });
    await tx.accountAuditEvent.create({ data: { targetIdentityId: request.identityId, action: "PASSWORD_RESET_BY_EMAIL", outcome: "SUCCESS" } });
    return { changed: true as const };
  });
}
