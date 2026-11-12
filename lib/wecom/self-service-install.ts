import type { Prisma } from "@prisma/client";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { configuredSuiteId } from "@/lib/wecom/configuration";

function signingKey() {
  const key = process.env.MARKETCLAW_SESSION_SECRET?.trim() || "";
  if (key.length < 32 || !configuredSuiteId()) throw new Error("WECOM_INSTALL_UNAVAILABLE");
  return key;
}
function signature(payload: string) {
  return createHmac("sha256", signingKey()).update(configuredSuiteId() + ":" + payload).digest("hex");
}
// Official website state accepts at most 128 alphanumeric characters.
export function createSelfServiceInstallState(now = Date.now(), tenant = false) {
  const payload = (tenant ? "T" : "S") + Math.floor(now / 1000) + randomBytes(16).toString("hex");
  return payload + signature(payload);
}
export function verifySelfServiceInstallState(state: string, now = Date.now()) {
  if (!/^[ST][0-9]{10}[a-f0-9]{96}$/.test(state)) return false;
  const at = Number(state.slice(1, 11)) * 1000;
  if (at > now + 60000 || now - at >= 600000) return false;
  return timingSafeEqual(Buffer.from(state.slice(43)), Buffer.from(signature(state.slice(0, 43))));
}
// Append-only nonce claim in the existing audit store: no new database or migration.
// Only the callback that has verified both signature and HttpOnly cookie may call this.
export async function claimSelfServiceInstall(state: string, authCode: string, now = Date.now()) {
  if (!authCode || !verifySelfServiceInstallState(state, now)) throw new Error("WECOM_SELF_INSTALL_INVALID");
  const hash = (value: string) => createHash("sha256").update(value).digest("hex");
  const id = "wecom-self-install:" + hash(state);
  const authCodeHash = hash(authCode);
  await prisma.$transaction(async tx => {
    const target = state.startsWith("T") ? await tx.accountAuditEvent.findUnique({ where: { id: "wecom-self-start:" + hash(state) } }) : null;
    if (state.startsWith("T") && (!target || target.action !== "wecom_self_install_start" || !target.enterpriseId || !target.actorIdentityId)) throw new Error("WECOM_SELF_INSTALL_INVALID");
    await tx.accountAuditEvent.createMany({ data: [{ id, action: "wecom_self_install_claim", outcome: "claimed",
      metadata: { suiteId: configuredSuiteId(), authCodeHash } }], skipDuplicates: true });
    const receipt = await tx.accountAuditEvent.findUnique({ where: { id } });
    const metadata = receipt?.metadata as { suiteId?: string; authCodeHash?: string } | null;
    if (receipt?.action !== "wecom_self_install_claim" || metadata?.suiteId !== configuredSuiteId() || metadata.authCodeHash !== authCodeHash) throw new Error("WECOM_SELF_INSTALL_ALREADY_USED");
    if (target) {
      const targetMetadata = target.metadata as Prisma.JsonObject;
      const codeId = "wecom-self-code:" + authCodeHash;
      await tx.accountAuditEvent.createMany({ data: [{ id: codeId, enterpriseId: target.enterpriseId,
        actorIdentityId: target.actorIdentityId, action: "wecom_self_install_target", outcome: "claimed",
        metadata: { suiteId: configuredSuiteId(), stateHash: hash(state), userId: targetMetadata.userId, authVersion: targetMetadata.authVersion } }], skipDuplicates: true });
      const claimedTarget = await tx.accountAuditEvent.findUnique({ where: { id: codeId } });
      if ((claimedTarget?.metadata as Prisma.JsonObject)?.stateHash !== hash(state)) throw new Error("WECOM_SELF_INSTALL_ALREADY_USED");
      await selfServiceInstallTarget(tx, authCodeHash);
    }
  });
}

// The enterprise comes exclusively from the authenticated server-side admin identity.
export async function createSelfServiceTenantInstallState(identity: { userId: string; identityId: string | null; enterpriseId: string }) {
  const user = await prisma.user.findFirst({ where: { id: identity.userId, enterpriseId: identity.enterpriseId, identityId: identity.identityId, role: "admin", enabled: true }, include: { identity: true, enterprise: true } });
  if (!identity.identityId || !user?.identity?.enabled || user.enterprise.enterpriseStatus !== "active") throw new Error("WECOM_SELF_INSTALL_ADMIN_REQUIRED");
  const state = createSelfServiceInstallState(Date.now(), true);
  await prisma.accountAuditEvent.create({ data: { id: "wecom-self-start:" + createHash("sha256").update(state).digest("hex"), enterpriseId: identity.enterpriseId,
    actorIdentityId: identity.identityId, action: "wecom_self_install_start", outcome: "pending",
    metadata: { suiteId: configuredSuiteId(), userId: user.id, authVersion: user.identity.authVersion } } });
  return state;
}

export async function selfServiceInstallTarget(tx: Prisma.TransactionClient, authCodeHash: string): Promise<string | null> {
  const receipt = await tx.accountAuditEvent.findUnique({ where: { id: "wecom-self-code:" + authCodeHash } });
  if (!receipt) return null;
  const meta = receipt.metadata as Prisma.JsonObject | null;
  if (receipt.action !== "wecom_self_install_target" || !receipt.enterpriseId || !receipt.actorIdentityId || meta?.suiteId !== configuredSuiteId() || typeof meta.userId !== "string") throw new Error("WECOM_SELF_INSTALL_INVALID");
  const user = await tx.user.findFirst({ where: { id: meta.userId, enterpriseId: receipt.enterpriseId, identityId: receipt.actorIdentityId, role: "admin", enabled: true }, include: { identity: true, enterprise: true } });
  if (!user?.identity?.enabled || user.identity.authVersion !== meta.authVersion || user.enterprise.enterpriseStatus !== "active") throw new Error("WECOM_SELF_INSTALL_ADMIN_REQUIRED");
  return receipt.enterpriseId;
}
