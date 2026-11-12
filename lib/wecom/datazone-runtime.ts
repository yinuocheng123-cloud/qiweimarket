import { createHash, generateKeyPairSync } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { configuredSuiteId } from "@/lib/wecom/configuration";
import { encryptWecomCredential, decryptWecomCredential } from "@/lib/wecom/secret-store";
import { getCorpAccessToken } from "@/lib/wecom/provider-client";

export type RuntimeConfiguration = { programId: string; modelAbilityId: string; modelId?: string; privateKeys: Record<string, string> };
type ProviderBinding = { programId: string; modelAbilityId: string; modelId: string; programVersion: string; applicationVersion: string; contractVersion: "three-strategy-v1" };
export function providerDataZoneBinding(): ProviderBinding | null {
  const raw = process.env.WECOM_DATAZONE_PROVIDER_JSON?.trim();
  if (!raw) return null;
  let value: ProviderBinding;
  try { value = JSON.parse(raw); } catch { throw new Error("DATAZONE_PROVIDER_CONFIG_INVALID"); }
  if (!value || value.contractVersion !== "three-strategy-v1" || [value.programId, value.modelAbilityId, value.modelId, value.programVersion, value.applicationVersion].some(item => typeof item !== "string" || !/^[A-Za-z0-9_.-]{1,128}$/.test(item))) throw new Error("DATAZONE_PROVIDER_CONFIG_INVALID");
  return value;
}
const providerHash = (value: ProviderBinding) => createHash("sha256").update(JSON.stringify([value.programId, value.modelAbilityId, value.modelId, value.programVersion, value.applicationVersion, value.contractVersion])).digest("hex");

// Official agent/get_permissions extension entries override a name's validity.
export function effectivePermissionNames(payload: { app_permissions?: unknown; app_permissions_ext?: unknown }, now = Math.floor(Date.now() / 1000)): string[] {
  const names = new Set<string>(Array.isArray(payload.app_permissions) ? payload.app_permissions.filter((value): value is string => typeof value === "string") : []);
  if (Array.isArray(payload.app_permissions_ext)) for (const entry of payload.app_permissions_ext) {
    if (!entry || typeof entry.permission_name !== "string") continue;
    if (Number.isSafeInteger(entry.expire_time) && (entry.expire_time === 0 || entry.expire_time > now)) names.add(entry.permission_name);
    else names.delete(entry.permission_name);
  }
  return [...names];
}

export async function storedDataZoneConfiguration(corpId: string): Promise<RuntimeConfiguration> {
  const suiteId = configuredSuiteId();
  const row = await prisma.wecomDataZoneRuntime.findUnique({ where: { suiteId_corpId: { suiteId, corpId } }, include: { authorization: true } });
  const provider = providerDataZoneBinding();
  if (!row || !provider || row.providerConfigHash !== providerHash(provider) || row.status !== "ready" || !row.configCiphertext || row.authorization.authorizationStatus !== "active" || row.authorization.cancelledAt || row.authorization.enterpriseId !== row.enterpriseId || row.authorization.agentId !== row.agentId) throw new Error("DATAZONE_NOT_CONFIGURED");
  const value = JSON.parse(decryptWecomCredential(row.configCiphertext));
  if (value.suiteId !== suiteId || value.corpId !== corpId || value.enterpriseId !== row.enterpriseId || value.agentId !== row.agentId || value.programId !== provider.programId || value.modelAbilityId !== provider.modelAbilityId || value.modelId !== provider.modelId || !value.privateKeys?.["1"]) throw new Error("DATAZONE_RUNTIME_SCOPE_INVALID");
  return { programId: value.programId, modelAbilityId: value.modelAbilityId, modelId: value.modelId, privateKeys: value.privateKeys };
}

async function officialPost(token: string, endpoint: "set_public_key" | "set_receive_callback", body: Record<string, unknown>) {
  const response = await fetch(`https://qyapi.weixin.qq.com/cgi-bin/chatdata/${endpoint}?access_token=${encodeURIComponent(token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(10000) });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.errcode !== 0) throw new Error("DATAZONE_CONFIGURATION_NOT_ACKNOWLEDGED");
}

// Runs only for a first-install receipt created inside the authorization transaction.
// Existing installed corporations have no such receipt: their keys are never replaced.
export async function configureNewDataZoneTenant(enterpriseId: string) {
  const suiteId = configuredSuiteId(), provider = providerDataZoneBinding();
  if (!provider) return { status: "provider_required" };
  const authorizations = await prisma.wecomAuthorization.findMany({ where: { suiteId, enterpriseId, authorizationStatus: "active", cancelledAt: null }, take: 2 });
  if (authorizations.length !== 1 || !authorizations[0].agentId) return { status: "authorization_required" };
  const auth = authorizations[0], where = { suiteId_corpId: { suiteId, corpId: auth.corpId } };
  let row = await prisma.wecomDataZoneRuntime.findUnique({ where });
  if (!row || !row.initialKeyAllowed) return { status: "existing_configuration_required" };
  if (row.enterpriseId !== enterpriseId || row.agentId !== auth.agentId) return { status: "identity_changed" };
  if (row.providerConfigHash && row.providerConfigHash !== providerHash(provider)) return { status: "provider_version_changed" };
  if (["ready", "key_outcome_unknown", "callback_outcome_unknown", "registering_key", "registering_callback"].includes(row.status)) return { status: row.status };
  const token = await getCorpAccessToken(auth.corpId);
  // Configuration never grants permission or changes member scope. Both are prerequisites.
  const permissionResponse = await fetch(`https://qyapi.weixin.qq.com/cgi-bin/agent/get_permissions?access_token=${encodeURIComponent(token)}&agentid=${encodeURIComponent(auth.agentId!)}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  const permissions = await permissionResponse.json().catch(() => null);
  const permissionNames = effectivePermissionNames(permissions || {});
  if (!permissionResponse.ok || permissions?.errcode !== 0 || !permissionNames.includes('datazone:data:chat') || !permissionNames.includes('datazone:data:knowledge_base')) return { status: "permission_required" };
  const scopeResponse = await fetch(`https://qyapi.weixin.qq.com/cgi-bin/chatdata/get_corp_auth_info?access_token=${encodeURIComponent(token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", cache: "no-store", signal: AbortSignal.timeout(10000) });
  const scope = await scopeResponse.json().catch(() => null), now = Math.floor(Date.now() / 1000);
  if (!scopeResponse.ok || scope?.errcode !== 0 || !Array.isArray(scope.auth_edition_list) || !scope.auth_edition_list.some((edition: { edition: number; status: number; end_time: number; auth_user_count: number }) => [2, 3].includes(edition.edition) && [1, 3, 5].includes(edition.status) && edition.end_time > now && edition.auth_user_count > 0)) return { status: "member_scope_required" };
  if (!row.configCiphertext) {
    const keys = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
    const configCiphertext = encryptWecomCredential(JSON.stringify({ suiteId, corpId: auth.corpId, enterpriseId, agentId: auth.agentId, ...provider, publicKey: keys.publicKey, privateKeys: { "1": keys.privateKey } }));
    await prisma.wecomDataZoneRuntime.updateMany({ where: { suiteId, corpId: auth.corpId, enterpriseId, status: "awaiting_provider", configCiphertext: null }, data: { configCiphertext, providerConfigHash: providerHash(provider), status: "prepared" } });
    row = await prisma.wecomDataZoneRuntime.findUniqueOrThrow({ where });
  }
  const stillAuthorized = async () => {
    const current = await prisma.wecomAuthorization.findUnique({ where });
    if (!current || current.enterpriseId !== enterpriseId || current.authorizationStatus !== "active" || current.cancelledAt || current.agentId !== auth.agentId || current.authorizedAt.getTime() !== auth.authorizedAt.getTime()) throw new Error("DATAZONE_AUTHORIZATION_CHANGED");
  };
  const transition = async (from: string, to: string) => (await prisma.wecomDataZoneRuntime.updateMany({ where: { suiteId, corpId: auth.corpId, enterpriseId, status: from, providerConfigHash: providerHash(provider) }, data: { status: to } })).count === 1;
  if (row.status === "prepared") {
    await stillAuthorized();
    if (!await transition("prepared", "registering_key")) return { status: "configuration_in_progress" };
    try {
      const value = JSON.parse(decryptWecomCredential(row.configCiphertext!));
      if (value.corpId !== auth.corpId || value.enterpriseId !== enterpriseId || value.suiteId !== suiteId || value.agentId !== auth.agentId) throw new Error("DATAZONE_RUNTIME_SCOPE_INVALID");
      await officialPost(token, "set_public_key", { public_key: value.publicKey, public_key_ver: 1 });
      await transition("registering_key", "key_registered");
    } catch {
      await transition("registering_key", "key_outcome_unknown");
      return { status: "key_outcome_unknown" }; // no blind retry or key rotation
    }
  }
  row = await prisma.wecomDataZoneRuntime.findUniqueOrThrow({ where });
  if (row.status === "key_registered") {
    await stillAuthorized();
    if (!await transition("key_registered", "registering_callback")) return { status: "configuration_in_progress" };
    try {
      await officialPost(token, "set_receive_callback", { program_id: provider.programId });
      await stillAuthorized();
      await transition("registering_callback", "ready");
    } catch {
      await transition("registering_callback", "callback_outcome_unknown");
      return { status: "callback_outcome_unknown" };
    }
  }
  return { status: (await prisma.wecomDataZoneRuntime.findUniqueOrThrow({ where })).status };
}
