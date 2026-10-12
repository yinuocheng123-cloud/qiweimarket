import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertAuthenticationModeAllowed } from "@/lib/auth-mode";
import { legacyProductionCredentialHash, verifyProductionCredentials, verifyUserPassword } from "@/lib/auth/production-credentials";
import { loginClientAddress, productionLoginAttemptLimiter } from "@/lib/auth/login-attempt-limiter";
import {
  createMarketClawSession,
  MARKETCLAW_SESSION_COOKIE,
  MARKETCLAW_SESSION_MAX_AGE_SECONDS,
  productionSessionConfigurationReady
} from "@/lib/auth/session";

export const dynamic = "force-dynamic";
const MAXIMUM_LOGIN_BODY_BYTES = 8_192;

const identityInclude = {
  enterpriseMemberships: { include: { enterprise: { select: { enterpriseStatus: true } } } },
  platformAdministrators: true
} as const;

async function loadUnifiedIdentity(email: string) {
  const existing = await prisma.unifiedUser.findUnique({ where: { email }, include: identityInclude });
  if (existing) return existing;
  const [legacyUser, legacyPlatform] = await Promise.all([
    prisma.user.findUnique({ where: { email }, select: { id: true, name: true, passwordHash: true, enabled: true, authVersion: true } }),
    prisma.platformAdmin.findUnique({ where: { email }, select: { id: true, name: true, passwordHash: true, enabled: true } })
  ]);
  const legacy = legacyPlatform?.passwordHash ? legacyPlatform : legacyUser?.passwordHash ? legacyUser : null;
  if (!legacy?.passwordHash) return null;
  const legacyPasswordHash = legacy.passwordHash;
  await prisma.$transaction(async tx => {
    const identity = await tx.unifiedUser.upsert({
      where: { email },
      update: {},
      create: { email, name: legacy.name, passwordHash: legacyPasswordHash, enabled: legacy.enabled, authVersion: legacyUser?.authVersion ?? 0, accountPurpose: email.endsWith("@marketclaw.local") ? "test" : "formal" }
    });
    if (legacyUser) await tx.user.update({ where: { id: legacyUser.id }, data: { identityId: identity.id } });
    if (legacyPlatform) await tx.platformAdmin.update({ where: { id: legacyPlatform.id }, data: { identityId: identity.id } });
    await tx.accountAuditEvent.create({ data: { targetIdentityId: identity.id, action: "IDENTITY_COMPATIBILITY_LINKED", outcome: "SUCCESS" } });
  });
  return prisma.unifiedUser.findUnique({ where: { email }, include: identityInclude });
}

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}

async function readLoginBody(request: Request) {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return null;
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (!Number.isFinite(declaredLength) || declaredLength > MAXIMUM_LOGIN_BODY_BYTES) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAXIMUM_LOGIN_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  if (assertAuthenticationModeAllowed() !== "required") {
    return noStore(NextResponse.json({ error: "Production login is unavailable in test mode" }, { status: 409 }));
  }
  if (!productionSessionConfigurationReady()) {
    return noStore(NextResponse.json({ error: "Authentication configuration is unavailable" }, { status: 503 }));
  }
  const body = await readLoginBody(request);
  if (!body) return noStore(NextResponse.json({ error: "Invalid credentials" }, { status: 400 }));
  const email = typeof body?.email === "string" ? body.email : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const address = loginClientAddress(request);
  const attempt = productionLoginAttemptLimiter.check(address, email);
  if (!attempt.allowed) {
    const response = NextResponse.json({ error: "Authentication temporarily unavailable" }, { status: 429 });
    response.headers.set("Retry-After", String(attempt.retryAfterSeconds));
    return noStore(response);
  }
  const normalizedEmail = email.trim().toLowerCase();
  const identity = await loadUnifiedIdentity(normalizedEmail);
  let passwordValid = identity ? await verifyUserPassword(password, identity.passwordHash) : false;
  if (identity && !passwordValid && identity.enterpriseMemberships.some(member => !member.passwordHash) && await verifyProductionCredentials(email, password)) {
    const adoptedHash = legacyProductionCredentialHash(email);
    if (adoptedHash) {
      await prisma.$transaction([
        prisma.unifiedUser.update({ where: { id: identity.id }, data: { passwordHash: adoptedHash } }),
        prisma.user.updateMany({ where: { identityId: identity.id }, data: { passwordHash: adoptedHash } }),
        prisma.accountAuditEvent.create({ data: { targetIdentityId: identity.id, action: "IDENTITY_LEGACY_CREDENTIAL_ADOPTED", outcome: "SUCCESS" } })
      ]);
      passwordValid = true;
    }
  }
  if (!identity || !passwordValid) {
    productionLoginAttemptLimiter.recordFailure(address, email);
    await prisma.accountAuditEvent.create({ data: { targetIdentityId: identity?.id, action: "LOGIN_FAILED", outcome: "DENIED", metadata: { reason: "INVALID_CREDENTIALS" } } }).catch(() => undefined);
    return noStore(NextResponse.json({ error: "Invalid credentials" }, { status: 401 }));
  }
  const platformAdministrator = identity.platformAdministrators.find(item => item.enabled);
  const user = identity.enterpriseMemberships.find(user => user.enabled && user.enterprise.enterpriseStatus === "active" && ["sales", "admin"].includes(user.role));
  const validPlatformAdministrator = Boolean(platformAdministrator && identity.enabled);
  const validEnterpriseUser = Boolean(user && identity.enabled);
  if (!validEnterpriseUser && !validPlatformAdministrator) {
    productionLoginAttemptLimiter.recordFailure(address, email);
    await prisma.accountAuditEvent.create({ data: { targetIdentityId: identity.id, enterpriseId: user?.enterpriseId, action: "LOGIN_FAILED", outcome: "DENIED", metadata: { reason: "ACCOUNT_DISABLED" } } }).catch(() => undefined);
    return noStore(NextResponse.json({ error: "Invalid credentials" }, { status: 401 }));
  }
  if (identity.mustChangePassword && (!identity.temporaryCredentialExpiresAt || identity.temporaryCredentialExpiresAt.getTime() <= Date.now())) {
    await prisma.accountAuditEvent.create({ data: { targetIdentityId: identity.id, enterpriseId: user?.enterpriseId, action: "LOGIN_FAILED", outcome: "DENIED", metadata: { reason: "TEMPORARY_CREDENTIAL_EXPIRED" } } }).catch(() => undefined);
    return noStore(NextResponse.json({ error: "Temporary credential expired", code: "TEMPORARY_CREDENTIAL_EXPIRED" }, { status: 403 }));
  }
  productionLoginAttemptLimiter.recordSuccess(address, email);
  const subject = validPlatformAdministrator ? "platform" : "enterprise";
  const authenticatedEmail = identity.email;
  const role = validPlatformAdministrator ? "platform_admin" : user!.role === "admin" ? "admin" : "sales";
  await prisma.$transaction([
    prisma.unifiedUser.update({ where: { id: identity.id }, data: { lastLoginAt: new Date() } }),
    prisma.accountAuditEvent.create({ data: { targetIdentityId: identity.id, enterpriseId: user?.enterpriseId, action: "LOGIN_SUCCEEDED", outcome: "SUCCESS" } })
  ]);
  const response = NextResponse.json({ authenticated: true, role, mustChangePassword: identity.mustChangePassword });
  response.cookies.set(MARKETCLAW_SESSION_COOKIE, await createMarketClawSession(authenticatedEmail, subject, Date.now(), identity.authVersion, identity.mustChangePassword), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MARKETCLAW_SESSION_MAX_AGE_SECONDS
  });
  return noStore(response);
}
