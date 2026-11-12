import { selfServiceInstallTarget } from "@/lib/wecom/self-service-install";
import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { configuredSuiteId } from "@/lib/wecom/configuration";
import { decryptWecomCredential, encryptWecomCredential } from "@/lib/wecom/secret-store";
import { clearWecomProviderCaches, exchangePermanentCode, getAuthInfo, type PermanentCodeExchange } from "@/lib/wecom/provider-client";
import { claimWecomTenantBindingIntent, wecomTenantBindingStateHash } from "@/lib/wecom/tenant-binding-intent";
import { verifiedWecomTestInstallBinding, verifiedWecomFormalInstallBinding } from "@/lib/wecom/browser-state";
import { ensureWecomMemberIdentity } from "@/lib/wecom/member-identity";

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
  return code === "WECOM_REAUTHORIZATION_REQUIRED" || code === "WECOM_AUTH_CODE_EXCHANGE_FAILED" || code === "WECOM_AUTHORIZATION_EXCHANGE_RESULT_UNCERTAIN"
    || code === "WECOM_AUTHORIZATION_CANCELLED" || code === "WECOM_AUTHORIZATION_SUPERSEDED";
}

const TENANT_BINDING_ERROR_CODES = new Set([
  "WECOM_TENANT_BINDING_STATE_INVALID",
  "WECOM_TENANT_BINDING_STATE_EXPIRED",
  "WECOM_TENANT_BINDING_STATE_USED",
  "WECOM_CORPID_BOUND_TO_OTHER_ENTERPRISE",
  "WECOM_TARGET_ENTERPRISE_UNAVAILABLE",
  "WECOM_TEST_REAUTH_TARGET_MISMATCH",
  "WECOM_BROWSER_AUTHORIZATION_REQUIRED"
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
const NOTIFICATION_RETRY_MS = 10_000;

function notificationTime(message: string) {
  const timestamp = Number(xmlValue(message, "TimeStamp") || xmlValue(message, "CreateTime"));
  const date = new Date(timestamp * 1_000);
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0 || !Number.isFinite(date.getTime())) {
    throw new Error("WECOM_NOTIFICATION_TIMESTAMP_INVALID");
  }
  return date;
}

function notificationKey(suiteId: string, eventType: string, identity: string) {
  return createHash("sha256").update(`${suiteId}\0${eventType}\0${identity}`).digest("hex");
}

/** Invoke only after the transport envelope's signature, AES and receiver checks. */
export async function acceptWecomAuthorizationNotification(message: string) {
  const suiteId = assertSuite(message);
  if (wecomInstructionType(message) !== "create_auth") throw new Error("WECOM_NOTIFICATION_TYPE_INVALID");
  const authCode = xmlValue(message, "AuthCode");
  if (!authCode) throw new Error("WECOM_AUTH_CODE_MISSING");
  const providerEventAt = notificationTime(message);
  const authCodeHash = createHash("sha256").update(authCode).digest("hex");
  // AuthCode identifies one delivery even if a retry carries a different timestamp.
  const eventKey = notificationKey(suiteId, "create_auth", authCodeHash);
  const now = new Date();
  try {
    return await prisma.$transaction(async tx => {
      // ON CONFLICT DO NOTHING is safe inside this transaction, including concurrent deliveries.
      await tx.wecomAuthorizationAttempt.createMany({
        data: [{
          authCodeHash, suiteId, authCodeCiphertext: encryptWecomCredential(authCode), status: "pending",
          expiresAt: new Date(Math.min(now.getTime(), providerEventAt.getTime()) + AUTH_CODE_TTL_MS)
        }],
        skipDuplicates: true
      });
      const attempt = await tx.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash } });
      if (!attempt || attempt.suiteId !== suiteId) throw new Error("WECOM_SUITE_MISMATCH");
      await tx.wecomAuthorizationNotification.createMany({
        data: [{ eventKey, suiteId, eventType: "create_auth", providerEventAt, authCodeHash }],
        skipDuplicates: true
      });
      const notification = await tx.wecomAuthorizationNotification.findUnique({ where: { eventKey } });
      if (!notification || notification.authCodeHash !== authCodeHash || notification.suiteId !== suiteId) {
        throw new Error("WECOM_NOTIFICATION_CONFLICT");
      }
      return { eventKey: notification.eventKey, status: notification.status };
    }, { maxWait: 200, timeout: 650 });
  } catch (error) {
    throw new WecomAuthorizationOperationError("WECOM_AUTHORIZATION_STAGE_FAILED", "stage", error);
  }
}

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

async function exchangeAuthorizationCode(authCode: string, bounded: boolean) {
  if (!bounded) return exchangePermanentCode(authCode);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error("WECOM_AUTH_CODE_EXCHANGE_TIMEOUT"));
      }, 15_000);
    });
    // Also bound a wait on a shared in-flight Suite token, not just the final fetch.
    return await Promise.race([
      exchangePermanentCode(authCode, (url, init) => fetch(url, { ...init, signal: controller.signal })),
      timeout
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function exchangeClaimedAttempt(authCodeHash: string, claimToken: string, bounded = false) {
  const attempt = await prisma.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash } });
  if (!attempt || attempt.status !== "exchanging" || attempt.claimToken !== claimToken || !attempt.authCodeCiphertext) {
    throw new Error("WECOM_AUTHORIZATION_CLAIM_LOST");
  }
  let details: PermanentCodeExchange;
  try {
    details = await exchangeAuthorizationCode(decryptWecomCredential(attempt.authCodeCiphertext), bounded);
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

async function provisionAuthorization(authCodeHash: string, bindingStateHash?: string, testBinding?: { suiteId: string; corpId: string }, formalBinding?: { suiteId: string; corpId: string }) {
  try {
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "authCodeHash" FROM "WecomAuthorizationAttempt" WHERE "authCodeHash" = ${authCodeHash} FOR UPDATE`;
      const attempt = await tx.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash } });
      if (!attempt) throw new Error("WECOM_AUTHORIZATION_ATTEMPT_MISSING");
      let bindingIntent = bindingStateHash
        ? await tx.wecomTenantBindingIntent.findUnique({ where: { stateHash: bindingStateHash } })
        : null;
      if (bindingStateHash && (!bindingIntent || bindingIntent.suiteId !== attempt.suiteId || bindingIntent.claimedAuthCodeHash !== authCodeHash)) {
        throw new Error("WECOM_TENANT_BINDING_STATE_INVALID");
      }
      const selfTarget = await selfServiceInstallTarget(tx, authCodeHash);
      const targetEnterpriseId = bindingIntent?.enterpriseId || selfTarget;
      if (bindingIntent && selfTarget) throw new Error("WECOM_TENANT_BINDING_STATE_INVALID");
      const boundInstallation = formalBinding || testBinding;
      if (boundInstallation) {
        const lockKey = createHash("sha256").update(`${boundInstallation.suiteId}\0${boundInstallation.corpId}`).digest("hex");
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))::text AS "lockResult"`;
        // Re-read after the corporate lock: another formal completion may have
        // retired a test intent while this callback was waiting for that lock.
        bindingIntent = await tx.wecomTenantBindingIntent.findUnique({ where: { stateHash: bindingStateHash! } });
        if (!bindingIntent || bindingIntent.claimedAuthCodeHash !== authCodeHash
          || bindingIntent.outcome !== (formalBinding ? "formal_pending" : "test_pending")) {
          throw new Error("WECOM_TENANT_BINDING_STATE_USED");
        }
        await tx.$queryRaw`SELECT "corpId" FROM "WecomAuthorization" WHERE "suiteId" = ${boundInstallation.suiteId} AND "corpId" = ${boundInstallation.corpId} FOR UPDATE`;
        const existing = await tx.wecomAuthorization.findUnique({
          where: { suiteId_corpId: boundInstallation }
        });
        if (bindingIntent && bindingIntent.expiresAt <= new Date()) throw new Error("WECOM_TENANT_BINDING_STATE_EXPIRED");
        if (!bindingIntent || attempt.suiteId !== boundInstallation.suiteId || attempt.corpId !== boundInstallation.corpId
          || !existing || existing.enterpriseId !== bindingIntent.enterpriseId
          || (formalBinding ? !["active", "cancelled"].includes(existing.authorizationStatus)
            : existing.authorizationStatus !== "active" || existing.cancelledAt)) {
          throw new Error("WECOM_TEST_REAUTH_TARGET_MISMATCH");
        }
        if (formalBinding && (attempt.createdAt < bindingIntent.createdAt
          || (existing.authorizedAt > bindingIntent.createdAt && existing.lastAuthCodeHash !== authCodeHash))) {
          throw new Error("WECOM_AUTHORIZATION_SUPERSEDED");
        }
        if (formalBinding) {
          const targets = await tx.wecomAuthorization.findMany({
            where: { suiteId: boundInstallation.suiteId, enterpriseId: bindingIntent.enterpriseId },
            select: { corpId: true }, take: 2
          });
          if (targets.length !== 1 || targets[0].corpId !== boundInstallation.corpId) {
            throw new Error("WECOM_TEST_REAUTH_TARGET_MISMATCH");
          }
        }
      }
      if (bindingIntent?.consumedAt && !["bound", "idempotent"].includes(bindingIntent.outcome || "")) {
        throw new Error("WECOM_TENANT_BINDING_STATE_USED");
      }
      if (attempt.status === "completed" && attempt.corpId) {
        const completed = await tx.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId: attempt.suiteId, corpId: attempt.corpId } } });
        const completedNotification = await tx.wecomAuthorizationNotification.findUnique({ where: { authCodeHash } });
        if (completedNotification && (!completed || completed.authorizationStatus !== "active" || completed.cancelledAt || completed.lastAuthCodeHash !== authCodeHash)) {
          const failure = completed?.cancelledAt ? "WECOM_AUTHORIZATION_CANCELLED" : "WECOM_AUTHORIZATION_SUPERSEDED";
          await tx.wecomAuthorizationNotification.update({
            where: { eventKey: completedNotification.eventKey },
            data: { status: "superseded", completedAt: new Date(), lastErrorCode: failure }
          });
          return { failure } as const;
        }
        if (completed?.authorizationStatus === "active" && !completed.cancelledAt
          && completed.lastAuthCodeHash === authCodeHash && (!targetEnterpriseId || completed.enterpriseId === targetEnterpriseId)) return completed;
        throw new Error("WECOM_AUTHORIZATION_SUPERSEDED");
      }
      if (attempt.status !== "exchanged" || !attempt.corpId || !attempt.corpName || !attempt.permanentCodeCiphertext) {
        throw new Error(attempt.status === "reauthorization_required" ? "WECOM_REAUTHORIZATION_REQUIRED" : "WECOM_AUTHORIZATION_NOT_READY");
      }
      if (!bindingStateHash) {
        const claimedIntent = await tx.wecomTenantBindingIntent.findUnique({ where: { claimedAuthCodeHash: authCodeHash } });
        if (claimedIntent) throw new Error("WECOM_BROWSER_AUTHORIZATION_REQUIRED");
      }
      const now = new Date();
      const permanentCodeCiphertext = attempt.permanentCodeCiphertext;
      // Serialize first-time provisioning for the same official SuiteID + CorpID,
      // including the no-row-yet case that a normal row lock cannot protect.
      const authorizationLockKey = createHash("sha256").update(`${attempt.suiteId}\0${attempt.corpId}`).digest("hex");
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${authorizationLockKey}, 0))::text AS "lockResult"`;
      let authorization = await tx.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId: attempt.suiteId, corpId: attempt.corpId } } });
      const existingAuthorization = authorization;
      const notification = await tx.wecomAuthorizationNotification.findUnique({ where: { authCodeHash } });
      if (notification) {
        if (notification.suiteId !== attempt.suiteId || notification.eventType !== "create_auth") {
          throw new Error("WECOM_NOTIFICATION_CONFLICT");
        }
        // Resolve CorpID only from the persisted official exchange response. The same
        // corporation lock is held by cancelAuthorization, including first installation.
        await tx.wecomAuthorizationNotification.update({ where: { eventKey: notification.eventKey }, data: { corpId: attempt.corpId } });
        const cancellation = await tx.wecomAuthorizationNotification.findFirst({
          where: {
            suiteId: attempt.suiteId, corpId: attempt.corpId, eventType: "cancel_auth"
          },
          orderBy: { providerEventAt: "desc" }
        });
        const previousNotification = authorization?.lastAuthCodeHash && authorization.lastAuthCodeHash !== authCodeHash
          ? await tx.wecomAuthorizationNotification.findUnique({ where: { authCodeHash: authorization.lastAuthCodeHash } })
          : null;
        const previousAttempt = authorization?.lastAuthCodeHash && authorization.lastAuthCodeHash !== authCodeHash && !previousNotification
          ? await tx.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash: authorization.lastAuthCodeHash } })
          : null;
        // Browser installations have no provider receipt. Compare the start of the
        // trusted exchange, never this old notification's late delivery time. Provider
        // timestamps have one-second precision; ties retain the existing installation.
        // This fallback assumes the application host's UTC clock is synchronized.
        const previousStartedAt = previousAttempt?.suiteId === attempt.suiteId && previousAttempt.corpId === attempt.corpId
          ? previousAttempt.createdAt : authorization?.authorizedAt;
        const previousStartedSecond = previousStartedAt ? Math.floor(previousStartedAt.getTime() / 1_000) * 1_000 : null;
        const cancelled = cancellation
          ? cancellation.providerEventAt >= notification.providerEventAt
          : !!(authorization?.cancelledAt && authorization.cancelledAt >= notification.providerEventAt);
        const superseded = !!(authorization && authorization.lastAuthCodeHash !== authCodeHash && (
          (previousNotification && previousNotification.providerEventAt >= notification.providerEventAt)
          || (!previousNotification && previousStartedSecond !== null && previousStartedSecond >= notification.providerEventAt.getTime())
        ));
        if (cancelled || superseded) {
          const failure = cancelled ? "WECOM_AUTHORIZATION_CANCELLED" : "WECOM_AUTHORIZATION_SUPERSEDED";
          // A committed recovery retains the exchanged evidence it reviewed. A late
          // historical create receipt is terminal, but must not erase that evidence.
          const recovered = authorization?.authorizationStatus === "active" && authorization.agentId
            && authorization.lastAuthCodeHash === null && attempt.createdAt < authorization.authorizedAt
            ? await tx.accountAuditEvent.findFirst({ where: {
              enterpriseId: authorization.enterpriseId, action: "wecom_installed_recovery", outcome: "success",
              AND: [
                { metadata: { path: ["suiteId"], equals: attempt.suiteId } },
                { metadata: { path: ["corpId"], equals: attempt.corpId } },
                { metadata: { path: ["agentId"], equals: authorization.agentId } },
                { metadata: { path: ["confirmedAt"], equals: authorization.authorizedAt.toISOString() } }
              ]
            } }) : null;
          if (!recovered) await tx.wecomAuthorizationAttempt.update({
            where: { authCodeHash },
            data: {
              status: "reauthorization_required", authCodeCiphertext: null, permanentCodeCiphertext: null,
              claimToken: null, claimExpiresAt: null, lastErrorCode: failure
            }
          });
          await tx.wecomAuthorizationNotification.update({
            where: { eventKey: notification.eventKey },
            data: { status: "superseded", completedAt: now, lastErrorCode: failure }
          });
          return { failure } as const;
        }
      }
      if (authorization && !testBinding && !formalBinding) {
        const protectedInstallation = await tx.wecomTenantBindingIntent.findFirst({
          where: { suiteId: attempt.suiteId, enterpriseId: authorization.enterpriseId, outcome: { startsWith: "test_", not: { startsWith: "test_retired_" } } },
          select: { stateHash: true }
        });
        if (protectedInstallation) throw new Error("WECOM_BROWSER_AUTHORIZATION_REQUIRED");
      }
      if (authorization && !notification && authorization.lastAuthCodeHash !== authCodeHash) {
        // Repeated cancellation can leave cancelledAt unchanged when already cancelled.
        // Browser grants must also respect the durable provider receipt under this lock.
        // At Tencent's one-second precision, a cancellation tie wins conservatively.
        const cancellation = await tx.wecomAuthorizationNotification.findFirst({
          where: { suiteId: attempt.suiteId, corpId: attempt.corpId, eventType: "cancel_auth" },
          orderBy: { providerEventAt: "desc" }
        });
        if (cancellation && cancellation.providerEventAt.getTime() >= Math.floor(attempt.createdAt.getTime() / 1_000) * 1_000) {
          throw new Error("WECOM_AUTHORIZATION_CANCELLED");
        }
        const previous = authorization.lastAuthCodeHash
          ? await tx.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash: authorization.lastAuthCodeHash } }) : null;
        const previousStartedAt = previous?.createdAt || authorization.authorizedAt;
        if ((authorization.cancelledAt && attempt.createdAt <= authorization.cancelledAt)
          || (previousStartedAt && attempt.createdAt <= previousStartedAt)) {
          throw new Error("WECOM_AUTHORIZATION_SUPERSEDED");
        }
      }
      const retiringTestIntents = formalBinding && bindingIntent
        ? await tx.wecomTenantBindingIntent.findMany({
          where: { suiteId: attempt.suiteId, enterpriseId: bindingIntent.enterpriseId, outcome: { startsWith: "test_", not: { startsWith: "test_retired_" } } }
        }) : [];
      if (bindingIntent && retiringTestIntents.some(intent => intent.createdAt > bindingIntent!.createdAt)) {
        throw new Error("WECOM_TENANT_BINDING_STATE_USED");
      }
      if (bindingIntent) {
        const targetEnterprise = await tx.enterprise.findUnique({ where: { id: bindingIntent.enterpriseId }, select: { id: true, enterpriseStatus: true } });
        if (!targetEnterprise || targetEnterprise.enterpriseStatus !== "active") {
          await tx.wecomTenantBindingIntent.update({ where: { stateHash: bindingIntent.stateHash }, data: { consumedAt: now, outcome: testBinding ? "test_target_unavailable" : "target_unavailable" } });
          await tx.wecomAuthorizationAttempt.update({
            where: { authCodeHash },
            data: { status: "reauthorization_required", permanentCodeCiphertext: null, lastErrorCode: "WECOM_TARGET_ENTERPRISE_UNAVAILABLE" }
          });
          return { failure: "WECOM_TARGET_ENTERPRISE_UNAVAILABLE" } as const;
        }
        if (authorization && authorization.enterpriseId !== bindingIntent.enterpriseId) {
          await tx.wecomTenantBindingIntent.update({ where: { stateHash: bindingIntent.stateHash }, data: { consumedAt: now, outcome: testBinding ? "test_conflict" : "conflict" } });
          await tx.wecomAuthorizationAttempt.update({
            where: { authCodeHash },
            data: { status: "reauthorization_required", permanentCodeCiphertext: null, lastErrorCode: "WECOM_CORPID_BOUND_TO_OTHER_ENTERPRISE" }
          });
          return { failure: "WECOM_CORPID_BOUND_TO_OTHER_ENTERPRISE" } as const;
        }
      }
      if (selfTarget) {
        // Serialize two CorpIDs attempting to bind the same local enterprise.
        await tx.$queryRaw`SELECT "id" FROM "Enterprise" WHERE "id" = ${selfTarget} FOR UPDATE`;
        const other = await tx.wecomAuthorization.findFirst({ where: { suiteId: attempt.suiteId, enterpriseId: selfTarget, corpId: { not: attempt.corpId } } });
        if (other || (authorization && authorization.enterpriseId !== selfTarget)) throw new Error("WECOM_CORPID_BOUND_TO_OTHER_ENTERPRISE");
        await selfServiceInstallTarget(tx, authCodeHash);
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
        const enterprise = targetEnterpriseId
          ? { id: targetEnterpriseId }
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
        await tx.wecomDataZoneRuntime.create({ data: { suiteId: attempt.suiteId, corpId: attempt.corpId, enterpriseId: enterprise.id, agentId: attempt.agentId!, initialKeyAllowed: true } });
        if (!targetEnterpriseId && attempt.authUserId) {
          const user = await tx.user.create({
            data: {
              enterpriseId: enterprise.id,
              name: "企业管理员",
              email: installerEmail(attempt.suiteId, attempt.corpId, attempt.authUserId),
              role: "admin",
              enabled: true
            }
          });
          if (!await ensureWecomMemberIdentity(tx, user.id, enterprise.id)) throw new Error("WECOM_MEMBER_IDENTITY_UNAVAILABLE");
          await tx.wecomEmployeeBinding.create({
            data: { suiteId: attempt.suiteId, corpId: attempt.corpId, enterpriseId: enterprise.id, wecomUserId: attempt.authUserId, userId: user.id }
          });
        }
      }
      const pack = targetEnterpriseId ? null : await tx.businessPack.findFirst({ where: { enterpriseId: authorization.enterpriseId } });
      if (!targetEnterpriseId && !pack) {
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
        // Preserve the original outcome suffix, creation/expiry and actor fields. Keep
        // test_ first so an older application rollback retains conservative protection.
        // Retirement and activation commit together; failed transactions keep protection.
        for (const intent of retiringTestIntents) {
          await tx.wecomTenantBindingIntent.update({
            where: { stateHash: intent.stateHash },
            data: { outcome: `test_retired_${intent.outcome}`, consumedAt: intent.consumedAt || now }
          });
        }
        await tx.wecomTenantBindingIntent.update({
          where: { stateHash: bindingIntent.stateHash },
          data: { consumedAt: now, outcome: formalBinding ? "formal_completed" : testBinding ? "test_completed" : existingAuthorization ? "idempotent" : "bound" }
        });
      }
      return active;
    });
    if ("failure" in result) throw new Error(result.failure);
    return result;
  } catch (error) {
    if (wecomTenantBindingFailureCode(error)) throw error;
    const code = safeErrorCode(error);
    if (code === "WECOM_AUTHORIZATION_CANCELLED" || code === "WECOM_AUTHORIZATION_SUPERSEDED") throw error;
    throw new WecomAuthorizationOperationError("WECOM_AUTHORIZATION_COMMIT_FAILED", "commit", error);
  }
}

async function claimInstallationExchange(authCodeHash: string) {
  try {
    return await claimExchange(authCodeHash);
  } catch (error) {
    if (safeErrorCode(error) !== "WECOM_AUTHORIZATION_IN_PROGRESS") throw error;
    const notification = await prisma.wecomAuthorizationNotification.findUnique({ where: { authCodeHash } });
    if (!notification || notification.eventType !== "create_auth" || notification.suiteId !== configuredSuiteId()) throw error;
    // Only a provider-notification race gets this grace period. Ordinary browser and
    // historical cross-process callers retain their existing IN_PROGRESS contract.
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 100));
      const current = await prisma.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash } });
      if (current?.status === "exchanging" && current.claimExpiresAt && current.claimExpiresAt > new Date()) continue;
      try {
        return await claimExchange(authCodeHash);
      } catch (nextError) {
        if (safeErrorCode(nextError) !== "WECOM_AUTHORIZATION_IN_PROGRESS") throw nextError;
      }
    }
    throw error;
  }
}

async function persistAuthorization(authCode: string, authCodeHash: string, bindingStateHash?: string, testBinding?: { suiteId: string; corpId: string }, formalBinding?: { suiteId: string; corpId: string }) {
  const attempt = await saveAuthorizationAttempt(authCode, authCodeHash);
  if (attempt.suiteId !== configuredSuiteId()) throw new Error("WECOM_SUITE_MISMATCH");
  if (formalBinding) {
    const intent = await prisma.wecomTenantBindingIntent.findUnique({ where: { stateHash: bindingStateHash! } });
    if (!intent || attempt.createdAt < intent.createdAt) throw new Error("WECOM_AUTHORIZATION_SUPERSEDED");
  }
  const claimToken = await claimInstallationExchange(authCodeHash);
  if (claimToken) await exchangeClaimedAttempt(authCodeHash, claimToken);
  return provisionAuthorization(authCodeHash, bindingStateHash, testBinding, formalBinding);
}

export async function installAuthorization(authCode: string, options?: { tenantBindingState?: string }) {
  if (!authCode) throw new Error("WECOM_AUTH_CODE_MISSING");
  const authCodeHash = createHash("sha256").update(authCode).digest("hex");
  const testInstall = options?.tenantBindingState?.startsWith("test_install.");
  const testBinding = testInstall ? verifiedWecomTestInstallBinding(options!.tenantBindingState!) : null;
  const formalInstall = options?.tenantBindingState?.startsWith("formal_install.");
  const formalBinding = formalInstall ? verifiedWecomFormalInstallBinding(options!.tenantBindingState!) : null;
  if ((testInstall && (!testBinding || testBinding.suiteId !== configuredSuiteId()))
    || (formalInstall && (!formalBinding || formalBinding.suiteId !== configuredSuiteId()))) {
    throw new Error("WECOM_TENANT_BINDING_STATE_INVALID");
  }
  const bindingStateHash = options?.tenantBindingState
    ? (await claimWecomTenantBindingIntent(options.tenantBindingState, authCodeHash)).stateHash
    : undefined;
  if (bindingStateHash && bindingStateHash !== wecomTenantBindingStateHash(options?.tenantBindingState || "")) {
    throw new Error("WECOM_TENANT_BINDING_STATE_INVALID");
  }
  return persistAuthorization(authCode, authCodeHash, bindingStateHash, testBinding || undefined, formalBinding || undefined);
}

export type WecomNotificationProcessingResult = "completed" | "deferred" | "failed" | "superseded";

/** Resume only a durably accepted provider notification, never arbitrary browser attempts. */
export async function resumeWecomAuthorizationNotification(eventKey: string): Promise<WecomNotificationProcessingResult> {
  const notification = await prisma.wecomAuthorizationNotification.findUnique({ where: { eventKey } });
  if (!notification || notification.suiteId !== configuredSuiteId() || notification.eventType !== "create_auth" || !notification.authCodeHash) {
    throw new Error("WECOM_NOTIFICATION_INVALID");
  }
  if (notification.status !== "pending") {
    return notification.status === "completed" ? "completed" : notification.status === "superseded" ? "superseded" : "failed";
  }
  const authCodeHash = notification.authCodeHash;
  try {
    const attempt = await prisma.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash } });
    if (!attempt || attempt.suiteId !== notification.suiteId) throw new Error("WECOM_NOTIFICATION_CONFLICT");
    if (attempt.status === "completed") {
      const authorization = attempt.corpId
        ? await prisma.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId: attempt.suiteId, corpId: attempt.corpId } } })
        : null;
      if (!authorization || authorization.authorizationStatus !== "active" || authorization.cancelledAt || authorization.lastAuthCodeHash !== authCodeHash) {
        await prisma.wecomAuthorizationNotification.updateMany({
          where: { eventKey, status: "pending" },
          data: { status: "superseded", completedAt: new Date(), lastErrorCode: authorization?.cancelledAt ? "WECOM_AUTHORIZATION_CANCELLED" : "WECOM_AUTHORIZATION_SUPERSEDED" }
        });
        return "superseded";
      }
    } else {
      // The signed browser state is not transferable to a webhook worker. Check before
      // claiming the one-time code, in addition to the existing provisioning guard.
      const browserIntent = await prisma.wecomTenantBindingIntent.findUnique({ where: { claimedAuthCodeHash: authCodeHash } });
      if (browserIntent) throw new Error("WECOM_BROWSER_AUTHORIZATION_REQUIRED");
      const claimToken = await claimExchange(authCodeHash);
      if (claimToken) await exchangeClaimedAttempt(authCodeHash, claimToken, true);
      // An exchanged attempt has already cleared AuthCode: resume by hash, not by
      // calling installAuthorization with the old one-time secret again.
      await provisionAuthorization(authCodeHash);
    }
    await prisma.wecomAuthorizationNotification.updateMany({
      where: { eventKey, status: "pending" },
      data: { status: "completed", completedAt: new Date(), lastErrorCode: null }
    });
    return "completed";
  } catch (error) {
    const code = safeErrorCode(error);
    if (code === "WECOM_AUTHORIZATION_CANCELLED" || code === "WECOM_AUTHORIZATION_SUPERSEDED") return "superseded";
    const requiresReauthorization = wecomAuthorizationRequiresReauthorization(error);
    const terminal = requiresReauthorization || !!wecomTenantBindingFailureCode(error) || code === "WECOM_NOTIFICATION_CONFLICT";
    if (requiresReauthorization) await requireNewAuthorization(authCodeHash, code);
    await prisma.wecomAuthorizationNotification.updateMany({
      where: { eventKey, status: "pending" },
      data: terminal
        ? { status: requiresReauthorization ? "reauthorization_required" : "blocked", completedAt: new Date(), lastErrorCode: code }
        : { nextAttemptAt: new Date(Date.now() + NOTIFICATION_RETRY_MS), lastErrorCode: code === "WECOM_AUTHORIZATION_IN_PROGRESS" ? null : code }
    });
    if (code !== "WECOM_AUTHORIZATION_IN_PROGRESS") {
      logWecomAuthorizationFailure({ correlationId: randomUUID(), route: "notification", operation: "resume_authorization", instructionType: "create_auth", error });
    }
    return terminal ? "failed" : "deferred";
  }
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
  const providerEventAt = notificationTime(message);
  const eventKey = notificationKey(suiteId, "cancel_auth", `${corpId}\0${providerEventAt.getTime()}`);
  await prisma.$transaction(async tx => {
    const authorizationLockKey = createHash("sha256").update(`${suiteId}\0${corpId}`).digest("hex");
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${authorizationLockKey}, 0))::text AS "lockResult"`;
    const saved = await tx.wecomAuthorizationNotification.createMany({
      data: [{ eventKey, suiteId, corpId, eventType: "cancel_auth", providerEventAt, status: "completed", completedAt: new Date() }],
      skipDuplicates: true
    });
    // A redelivery of an old cancellation must not revoke a later installation.
    if (saved.count === 0) return;
    const authorization = await tx.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId, corpId } } });
    if (authorization?.authorizationStatus === "active" && authorization.agentId && !authorization.lastAuthCodeHash) {
      // A recovery is a separate, explicitly confirmed transaction, not a new
      // create_auth. Only its committed audit may prove an old cancellation stale.
      const recovery = await tx.accountAuditEvent.findFirst({ where: {
        enterpriseId: authorization.enterpriseId, action: "wecom_installed_recovery", outcome: "success",
        AND: [
          { metadata: { path: ["suiteId"], equals: suiteId } },
          { metadata: { path: ["corpId"], equals: corpId } },
          { metadata: { path: ["agentId"], equals: authorization.agentId } },
          { metadata: { path: ["confirmedAt"], equals: authorization.authorizedAt.toISOString() } }
        ]
      } });
      if (recovery && Math.floor(authorization.authorizedAt.getTime() / 1_000) * 1_000 > providerEventAt.getTime()) return;
    }
    const currentNotification = authorization?.lastAuthCodeHash
      ? await tx.wecomAuthorizationNotification.findUnique({ where: { authCodeHash: authorization.lastAuthCodeHash } })
      : null;
    if (currentNotification && currentNotification.providerEventAt > providerEventAt) return;
    if (!currentNotification && authorization?.lastAuthCodeHash) {
      const currentAttempt = await tx.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash: authorization.lastAuthCodeHash } });
      // Preserve a demonstrably later browser installation. At one-second ties we
      // still apply cancellation; a missing historical attempt is not proof of order.
      if (currentAttempt?.suiteId === suiteId && currentAttempt.corpId === corpId
        && Math.floor(currentAttempt.createdAt.getTime() / 1_000) * 1_000 > providerEventAt.getTime()) return;
    }
    // The receipt remains even when this is a first install with no authorization row.
    // A deferred create then sees it under this same lock before becoming active.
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

