import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { configuredSuiteId } from "@/lib/wecom/configuration";
import { decryptWecomCredential, encryptWecomCredential } from "@/lib/wecom/secret-store";
import { clearWecomProviderCaches, exchangePermanentCode, getAuthInfo, type PermanentCodeExchange } from "@/lib/wecom/provider-client";
import { claimWecomTenantBindingIntent, wecomTenantBindingStateHash } from "@/lib/wecom/tenant-binding-intent";

export type WecomInstructionResult = "suite_ticket" | "create_auth" | "change_auth" | "cancel_auth" | "ignored";
export type WecomAuthorizationFailurePhase = "exchange" | "stage" | "commit";

class WecomAuthorizationOperationError extends Error {
  readonly code: string;
  readonly phase: WecomAuthorizationFailurePhase;

  constructor(code: string, phase: WecomAuthorizationFailurePhase, cause: unknown) {
    super(code, { cause });
    this.name = "WecomAuthorizationOperationError";
    this.code = code;
    this.phase = phase;
  }
}

export function wecomAuthorizationRequiresReauthorization(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : error instanceof Error ? error.message : "";
  return code === "WECOM_REAUTHORIZATION_REQUIRED" || code === "WECOM_AUTH_CODE_EXCHANGE_FAILED" || code === "WECOM_AUTHORIZATION_EXCHANGE_RESULT_UNCERTAIN";
}

const TENANT_BINDING_ERROR_CODES = new Set([
  "WECOM_TENANT_BINDING_STATE_INVALID",
  "WECOM_TENANT_BINDING_STATE_EXPIRED",
  "WECOM_TENANT_BINDING_STATE_USED",
  "WECOM_CORPID_BOUND_TO_OTHER_ENTERPRISE",
  "WECOM_TARGET_ENTERPRISE_UNAVAILABLE"
]);

export function wecomTenantBindingFailureCode(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : error instanceof Error ? error.message : "";
  return TENANT_BINDING_ERROR_CODES.has(code) ? code : null;
}

function xmlValue(xml: string, tag: string) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = xml.match(new RegExp(`<${escaped}>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))\\s*</${escaped}>`, "i"));
  return (match?.[1] || match?.[2] || "").trim();
}

export function wecomInstructionType(message: string): WecomInstructionResult {
  const value = xmlValue(message, "InfoType").toLowerCase();
  return value === "suite_ticket" || value === "create_auth" || value === "change_auth" || value === "cancel_auth" ? value : "ignored";
}

function safeErrorCode(error: unknown) {
  const candidate = error && typeof error === "object" && "code" in error ? String(error.code) : error instanceof Error ? error.message : "UNKNOWN";
  return /^(?:WECOM_[A-Z0-9_]+|P\d{4}|HTTP_\d{3}|INVALID_RESPONSE|SUITE_TICKET_MISSING)$/.test(candidate) ? candidate : "UNCLASSIFIED";
}

export function logWecomAuthorizationFailure(input: { correlationId: string; route: string; operation: string; instructionType: string; error: unknown }) {
  const error = input.error;
  const cause = error instanceof Error && "cause" in error ? error.cause : undefined;
  console.error("wecom_authorization_failure", {
    correlationId: input.correlationId,
    route: input.route,
    operation: input.operation,
    instructionType: input.instructionType,
    phase: error instanceof WecomAuthorizationOperationError ? error.phase : "instruction",
    errorName: error instanceof Error ? error.name : "UnknownError",
    errorCode: safeErrorCode(error),
    causeName: cause instanceof Error ? cause.name : undefined,
    causeCode: cause === undefined ? undefined : safeErrorCode(cause)
  });
}

function assertSuite(message: string) {
  const configured = configuredSuiteId();
  const received = xmlValue(message, "SuiteId");
  if (!configured || !received || received !== configured) throw new Error("WECOM_SUITE_MISMATCH");
  return configured;
}

export async function saveSuiteTicket(message: string) {
  const suiteId = assertSuite(message);
  const ticket = xmlValue(message, "SuiteTicket");
  const timestamp = Number(xmlValue(message, "TimeStamp") || xmlValue(message, "CreateTime"));
  if (!ticket || !Number.isSafeInteger(timestamp) || timestamp <= 0) throw new Error("WECOM_SUITE_TICKET_INVALID");
  const ticketUpdatedAt = new Date(timestamp * 1_000);
  const existing = await prisma.wecomSuiteCredential.findUnique({ where: { suiteId } });
  if (existing) {
    if (existing.ticketUpdatedAt > ticketUpdatedAt) return "suite_ticket" as const;
    if (existing.ticketUpdatedAt.getTime() === ticketUpdatedAt.getTime() && decryptWecomCredential(existing.suiteTicketCiphertext) === ticket) return "suite_ticket" as const;
    await prisma.wecomSuiteCredential.update({ where: { suiteId }, data: { suiteTicketCiphertext: encryptWecomCredential(ticket), ticketUpdatedAt } });
  } else {
    await prisma.wecomSuiteCredential.create({ data: { suiteId, suiteTicketCiphertext: encryptWecomCredential(ticket), ticketUpdatedAt } });
  }
  clearWecomProviderCaches();
  return "suite_ticket" as const;
}

function installerEmail(suiteId: string, corpId: string, userId: string) {
  const digest = createHash("sha256").update(`${suiteId}\0${corpId}\0${userId}`).digest("hex").slice(0, 32);
  return `wecom-${digest}@marketclaw.local`;
}

const AUTH_CODE_TTL_MS = 10 * 60_000;
const EXCHANGE_CLAIM_TTL_MS = 2 * 60_000;
const EXCHANGE_RESULT_WRITE_ATTEMPTS = 3;

async function saveAuthorizationAttempt(authCode: string, authCodeHash: string) {
  const suiteId = configuredSuiteId();
  if (!suiteId) throw new Error("WECOM_SUITE_NOT_CONFIGURED");
  const now = new Date();
  try {
    return await prisma.wecomAuthorizationAttempt.upsert({
      where: { authCodeHash },
      update: {},
      create: {
        authCodeHash,
        suiteId,
        authCodeCiphertext: encryptWecomCredential(authCode),
        status: "pending",
        expiresAt: new Date(now.getTime() + AUTH_CODE_TTL_MS)
      }
    });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (code === "P2002") {
      const concurrent = await prisma.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash } });
      if (concurrent) return concurrent;
    }
    throw new WecomAuthorizationOperationError("WECOM_AUTHORIZATION_STAGE_FAILED", "stage", error);
  }
}

async function requireNewAuthorization(authCodeHash: string, lastErrorCode: string) {
  await prisma.wecomAuthorizationAttempt.updateMany({
    where: { authCodeHash, status: { in: ["pending", "exchanging"] } },
    data: {
      status: "reauthorization_required",
      authCodeCiphertext: null,
      permanentCodeCiphertext: null,
      claimToken: null,
      claimExpiresAt: null,
      lastErrorCode
    }
  });
}

async function persistExchangeResult(authCodeHash: string, claimToken: string, details: PermanentCodeExchange) {
  let lastError: unknown;
  for (let attempt = 0; attempt < EXCHANGE_RESULT_WRITE_ATTEMPTS; attempt += 1) {
    try {
      const result = await prisma.wecomAuthorizationAttempt.updateMany({
        where: { authCodeHash, status: "exchanging", claimToken },
        data: {
          status: "exchanged",
          authCodeCiphertext: null,
          permanentCodeCiphertext: encryptWecomCredential(details.permanentCode),
          corpId: details.corpId,
          corpName: details.corpName,
          agentId: details.agentId,
          authUserId: details.authUserId,
          claimToken: null,
          claimExpiresAt: null,
          lastErrorCode: null
        }
      });
      if (result.count === 1) return;
      throw new Error("WECOM_AUTHORIZATION_CLAIM_LOST");
    } catch (error) {
      lastError = error;
    }
  }
  try {
    await requireNewAuthorization(authCodeHash, "WECOM_EXCHANGE_RESULT_UNKNOWN");
  } catch {
    // If the database is still unavailable, the expired claim is reconciled before any later retry.
  }
  throw new WecomAuthorizationOperationError("WECOM_AUTHORIZATION_EXCHANGE_RESULT_UNCERTAIN", "stage", lastError);
}

async function exchangeClaimedAttempt(authCodeHash: string, claimToken: string) {
  const attempt = await prisma.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash } });
  if (!attempt || attempt.status !== "exchanging" || attempt.claimToken !== claimToken || !attempt.authCodeCiphertext) {
    throw new Error("WECOM_AUTHORIZATION_CLAIM_LOST");
  }
  let details: PermanentCodeExchange;
  try {
    details = await exchangePermanentCode(decryptWecomCredential(attempt.authCodeCiphertext));
  } catch (error) {
    try {
      await requireNewAuthorization(authCodeHash, "WECOM_AUTH_CODE_EXCHANGE_FAILED");
    } catch {
      // An expired claim is conservatively reconciled to reauthorization_required on the next callback.
    }
    throw new WecomAuthorizationOperationError("WECOM_AUTH_CODE_EXCHANGE_FAILED", "exchange", error);
  }
  await persistExchangeResult(authCodeHash, claimToken, details);
}

async function claimExchange(authCodeHash: string) {
  const now = new Date();
  const claimToken = randomUUID();
  const claimed = await prisma.wecomAuthorizationAttempt.updateMany({
    where: { authCodeHash, status: "pending", expiresAt: { gt: now } },
    data: { status: "exchanging", claimToken, claimExpiresAt: new Date(now.getTime() + EXCHANGE_CLAIM_TTL_MS) }
  });
  if (claimed.count === 1) return claimToken;
  const current = await prisma.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash } });
  if (!current) throw new Error("WECOM_AUTHORIZATION_ATTEMPT_MISSING");
  if (current.status === "pending" && current.expiresAt <= now) {
    await requireNewAuthorization(authCodeHash, "WECOM_AUTH_CODE_EXPIRED");
    throw new Error("WECOM_REAUTHORIZATION_REQUIRED");
  }
  if (current.status === "exchanging" && current.claimExpiresAt && current.claimExpiresAt <= now) {
    await requireNewAuthorization(authCodeHash, "WECOM_EXCHANGE_RESULT_UNKNOWN");
    throw new Error("WECOM_REAUTHORIZATION_REQUIRED");
  }
  if (current.status === "exchanging") throw new Error("WECOM_AUTHORIZATION_IN_PROGRESS");
  if (current.status === "reauthorization_required") throw new Error("WECOM_REAUTHORIZATION_REQUIRED");
  return null;
}

async function provisionAuthorization(authCodeHash: string, bindingStateHash?: string) {
  try {
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "authCodeHash" FROM "WecomAuthorizationAttempt" WHERE "authCodeHash" = ${authCodeHash} FOR UPDATE`;
      const attempt = await tx.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash } });
      if (!attempt) throw new Error("WECOM_AUTHORIZATION_ATTEMPT_MISSING");
      const bindingIntent = bindingStateHash
        ? await tx.wecomTenantBindingIntent.findUnique({ where: { stateHash: bindingStateHash } })
        : null;
      if (bindingStateHash && (!bindingIntent || bindingIntent.suiteId !== attempt.suiteId || bindingIntent.claimedAuthCodeHash !== authCodeHash)) {
        throw new Error("WECOM_TENANT_BINDING_STATE_INVALID");
      }
      if (bindingIntent?.consumedAt && !["bound", "idempotent"].includes(bindingIntent.outcome || "")) {
        throw new Error("WECOM_TENANT_BINDING_STATE_USED");
      }
      if (attempt.status === "completed" && attempt.corpId) {
        const completed = await tx.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId: attempt.suiteId, corpId: attempt.corpId } } });
        if (completed?.authorizationStatus === "active" && (!bindingIntent || completed.enterpriseId === bindingIntent.enterpriseId)) return completed;
      }
      if (attempt.status !== "exchanged" || !attempt.corpId || !attempt.corpName || !attempt.permanentCodeCiphertext) {
        throw new Error(attempt.status === "reauthorization_required" ? "WECOM_REAUTHORIZATION_REQUIRED" : "WECOM_AUTHORIZATION_NOT_READY");
      }
      const now = new Date();
      const permanentCodeCiphertext = attempt.permanentCodeCiphertext;
      // Serialize first-time provisioning for the same official SuiteID + CorpID,
      // including the no-row-yet case that a normal row lock cannot protect.
      const authorizationLockKey = createHash("sha256").update(`${attempt.suiteId}\0${attempt.corpId}`).digest("hex");
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${authorizationLockKey}, 0))::text AS "lockResult"`;
      let authorization = await tx.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId: attempt.suiteId, corpId: attempt.corpId } } });
      const existingAuthorization = authorization;
      if (bindingIntent) {
        const targetEnterprise = await tx.enterprise.findUnique({ where: { id: bindingIntent.enterpriseId }, select: { id: true, enterpriseStatus: true } });
        if (!targetEnterprise || targetEnterprise.enterpriseStatus !== "active") {
          await tx.wecomTenantBindingIntent.update({ where: { stateHash: bindingIntent.stateHash }, data: { consumedAt: now, outcome: "target_unavailable" } });
          await tx.wecomAuthorizationAttempt.update({
            where: { authCodeHash },
            data: { status: "reauthorization_required", permanentCodeCiphertext: null, lastErrorCode: "WECOM_TARGET_ENTERPRISE_UNAVAILABLE" }
          });
          return { failure: "WECOM_TARGET_ENTERPRISE_UNAVAILABLE" } as const;
        }
        if (authorization && authorization.enterpriseId !== bindingIntent.enterpriseId) {
          await tx.wecomTenantBindingIntent.update({ where: { stateHash: bindingIntent.stateHash }, data: { consumedAt: now, outcome: "conflict" } });
          await tx.wecomAuthorizationAttempt.update({
            where: { authCodeHash },
            data: { status: "reauthorization_required", permanentCodeCiphertext: null, lastErrorCode: "WECOM_CORPID_BOUND_TO_OTHER_ENTERPRISE" }
          });
          return { failure: "WECOM_CORPID_BOUND_TO_OTHER_ENTERPRISE" } as const;
        }
      }
      if (authorization) {
        authorization = await tx.wecomAuthorization.update({
          where: { suiteId_corpId: { suiteId: attempt.suiteId, corpId: attempt.corpId } },
          data: {
            permanentCodeCiphertext,
            lastAuthCodeHash: authCodeHash,
            agentId: attempt.agentId,
            authorizationStatus: "provisioning",
            authorizedAt: now,
            cancelledAt: null
          }
        });
      } else {
        const enterprise = bindingIntent
          ? { id: bindingIntent.enterpriseId }
          : await tx.enterprise.create({ data: { name: attempt.corpName } });
        authorization = await tx.wecomAuthorization.create({
          data: {
            suiteId: attempt.suiteId,
            corpId: attempt.corpId,
            enterpriseId: enterprise.id,
            permanentCodeCiphertext,
            lastAuthCodeHash: authCodeHash,
            agentId: attempt.agentId,
            authorizationStatus: "provisioning",
            authorizedAt: now
          }
        });
        if (!bindingIntent && attempt.authUserId) {
          const user = await tx.user.create({
            data: {
              enterpriseId: enterprise.id,
              name: "企业管理员",
              email: installerEmail(attempt.suiteId, attempt.corpId, attempt.authUserId),
              role: "admin",
              enabled: true
            }
          });
          await tx.wecomEmployeeBinding.create({
            data: { suiteId: attempt.suiteId, corpId: attempt.corpId, enterpriseId: enterprise.id, wecomUserId: attempt.authUserId, userId: user.id }
          });
        }
      }
      const pack = bindingIntent ? null : await tx.businessPack.findFirst({ where: { enterpriseId: authorization.enterpriseId } });
      if (!bindingIntent && !pack) {
        await tx.businessPack.create({
          data: { id: `bp-wecom-${randomUUID()}`, enterpriseId: authorization.enterpriseId, name: "默认业务包", enabled: true }
        });
      }
      const active = await tx.wecomAuthorization.update({
        where: { suiteId_corpId: { suiteId: authorization.suiteId, corpId: authorization.corpId } },
        data: { authorizationStatus: "active", cancelledAt: null }
      });
      await tx.wecomAuthorizationAttempt.update({
        where: { authCodeHash },
        data: {
          status: "completed",
          authCodeCiphertext: null,
          permanentCodeCiphertext: null,
          claimToken: null,
          claimExpiresAt: null,
          completedAt: now,
          lastErrorCode: null
        }
      });
      if (bindingIntent && !bindingIntent.consumedAt) {
        await tx.wecomTenantBindingIntent.update({
          where: { stateHash: bindingIntent.stateHash },
          data: { consumedAt: now, outcome: existingAuthorization ? "idempotent" : "bound" }
        });
      }
      return active;
    });
    if ("failure" in result) throw new Error(result.failure);
    return result;
  } catch (error) {
    if (wecomTenantBindingFailureCode(error)) throw error;
    throw new WecomAuthorizationOperationError("WECOM_AUTHORIZATION_COMMIT_FAILED", "commit", error);
  }
}

async function persistAuthorization(authCode: string, authCodeHash: string, bindingStateHash?: string) {
  await saveAuthorizationAttempt(authCode, authCodeHash);
  const claimToken = await claimExchange(authCodeHash);
  if (claimToken) await exchangeClaimedAttempt(authCodeHash, claimToken);
  return provisionAuthorization(authCodeHash, bindingStateHash);
}

export async function installAuthorization(authCode: string, options?: { tenantBindingState?: string }) {
  if (!authCode) throw new Error("WECOM_AUTH_CODE_MISSING");
  const authCodeHash = createHash("sha256").update(authCode).digest("hex");
  const bindingStateHash = options?.tenantBindingState
    ? (await claimWecomTenantBindingIntent(options.tenantBindingState, authCodeHash)).stateHash
    : undefined;
  if (bindingStateHash && bindingStateHash !== wecomTenantBindingStateHash(options?.tenantBindingState || "")) {
    throw new Error("WECOM_TENANT_BINDING_STATE_INVALID");
  }
  return persistAuthorization(authCode, authCodeHash, bindingStateHash);
}

export async function refreshAuthorization(message: string) {
  const suiteId = assertSuite(message);
  const corpId = xmlValue(message, "AuthCorpId");
  if (!corpId) throw new Error("WECOM_CORP_MISSING");
  const authorization = await prisma.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId, corpId } } });
  if (!authorization) throw new Error("WECOM_REAUTHORIZATION_REQUIRED");
  if (authorization.authorizationStatus !== "active") throw new Error("WECOM_AUTHORIZATION_NOT_ACTIVE");
  const info = await getAuthInfo(corpId, decryptWecomCredential(authorization.permanentCodeCiphertext));
  const refreshed = await prisma.wecomAuthorization.updateMany({
    where: { suiteId, corpId, authorizationStatus: "active", cancelledAt: null, permanentCodeCiphertext: authorization.permanentCodeCiphertext },
    data: { agentId: info.agentId }
  });
  if (refreshed.count !== 1) throw new Error("WECOM_AUTHORIZATION_NOT_ACTIVE");
  return "change_auth" as const;
}

export async function cancelAuthorization(message: string) {
  const suiteId = assertSuite(message);
  const corpId = xmlValue(message, "AuthCorpId");
  if (!corpId) throw new Error("WECOM_CORP_MISSING");
  await prisma.$transaction(async tx => {
    const changed = await tx.wecomAuthorization.updateMany({
      where: { suiteId, corpId, authorizationStatus: { not: "cancelled" } },
      data: { authorizationStatus: "cancelled", cancelledAt: new Date() }
    });
    // Reuse the existing revocation field; duplicate cancellation must not revoke
    // sessions created later by an independently permitted website login.
    if (changed.count) await tx.user.updateMany({
      where: { wecomBindings: { some: { suiteId, corpId } } },
      data: { authVersion: { increment: 1 } }
    });
  });
  clearWecomProviderCaches();
  return "cancel_auth" as const;
}

export async function handleWecomInstruction(message: string): Promise<WecomInstructionResult> {
  const infoType = wecomInstructionType(message);
  if (infoType === "suite_ticket") return saveSuiteTicket(message);
  if (infoType === "create_auth") {
    assertSuite(message);
    const authCode = xmlValue(message, "AuthCode");
    if (!authCode) throw new Error("WECOM_AUTH_CODE_MISSING");
    await installAuthorization(authCode);
    return "create_auth";
  }
  if (infoType === "change_auth") return refreshAuthorization(message);
  if (infoType === "cancel_auth") return cancelAuthorization(message);
  return "ignored";
}
