import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { configuredSuiteId } from "@/lib/wecom/configuration";

const BINDING_INTENT_TTL_MS = 10 * 60_000;

export function wecomTenantBindingStateHash(state: string) {
  return createHash("sha256").update(state).digest("hex");
}

export async function createWecomTenantBindingIntent(input: {
  state: string;
  identitySource: string;
  enterpriseId: string;
  platformAdminId?: string;
  impersonationId?: string;
}, now = new Date()) {
  if (input.identitySource !== "platform_impersonation" || !input.platformAdminId || !input.impersonationId) {
    throw new Error("WECOM_TENANT_BINDING_PLATFORM_CONTEXT_REQUIRED");
  }
  return prisma.wecomTenantBindingIntent.create({
    data: {
      stateHash: wecomTenantBindingStateHash(input.state),
      suiteId: configuredSuiteId(),
      enterpriseId: input.enterpriseId,
      platformAdminId: input.platformAdminId,
      impersonationId: input.impersonationId,
      expiresAt: new Date(now.getTime() + BINDING_INTENT_TTL_MS)
    }
  });
}

export async function claimWecomTenantBindingIntent(state: string, authCodeHash: string, now = new Date()) {
  const stateHash = wecomTenantBindingStateHash(state);
  const intent = await prisma.wecomTenantBindingIntent.findUnique({ where: { stateHash } });
  if (!intent || intent.suiteId !== configuredSuiteId()) throw new Error("WECOM_TENANT_BINDING_STATE_INVALID");
  if (intent.consumedAt) {
    if (intent.claimedAuthCodeHash === authCodeHash && ["bound", "idempotent"].includes(intent.outcome || "")) return intent;
    throw new Error("WECOM_TENANT_BINDING_STATE_USED");
  }
  if (intent.claimedAuthCodeHash) {
    if (intent.claimedAuthCodeHash === authCodeHash && intent.claimedAt && intent.claimedAt <= intent.expiresAt) return intent;
    throw new Error("WECOM_TENANT_BINDING_STATE_USED");
  }
  if (intent.expiresAt <= now) {
    await prisma.wecomTenantBindingIntent.updateMany({
      where: { stateHash, consumedAt: null, claimedAuthCodeHash: null },
      data: { consumedAt: now, outcome: "expired" }
    });
    throw new Error("WECOM_TENANT_BINDING_STATE_EXPIRED");
  }
  const claimed = await prisma.wecomTenantBindingIntent.updateMany({
    where: {
      stateHash,
      suiteId: intent.suiteId,
      expiresAt: { gt: now },
      consumedAt: null,
      claimedAuthCodeHash: null
    },
    data: { claimedAuthCodeHash: authCodeHash, claimedAt: now }
  });
  if (claimed.count !== 1) throw new Error("WECOM_TENANT_BINDING_STATE_USED");
  return prisma.wecomTenantBindingIntent.findUniqueOrThrow({ where: { stateHash } });
}
