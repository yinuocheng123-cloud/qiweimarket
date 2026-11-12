import { storedDataZoneConfiguration } from "@/lib/wecom/datazone-runtime";
import { constants, createHash, privateDecrypt } from "node:crypto";
import { getCorpAccessToken, WecomProviderError } from "@/lib/wecom/provider-client";

type Fetcher = typeof fetch;

export const DATAZONE_ABILITIES = {
  knowledge: "marketclaw_knowledge_sync_v1",
  prepare: "marketclaw_current_conversation_prepare_v1",
  start: "marketclaw_smart_reply_start_v1",
  result: "marketclaw_smart_reply_result_v1"
} as const;

export type PreparedMessage = {
  msgid: string;
  send_time: number;
  msgtype: number;
  sender_type: 2;
  encrypted_secret_key: string;
  public_key_ver: number;
};

export type DataZoneAnalysis = {
  intent_label: string;
  judgment: string;
  reply_options: Array<{ level: "稳妥回应" | "价值沟通" | "推进下一步"; text: string; source_refs: Array<{ source_id: string; content_hash: string; excerpt: string }> }>;
  next_action: string;
  risk: string;
};

export class DataZoneError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "DataZoneError";
  }
}

function requiredEnvironment(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new DataZoneError("DATAZONE_NOT_CONFIGURED");
  return value;
}

// No cross-enterprise fallback to a global knowledge set or decryption key.
// This is server-managed configuration, never selected by the browser.
export function dataZoneConfiguration(corpId: string) {
  let records: Record<string, unknown>;
  try { records = JSON.parse(requiredEnvironment("WECOM_DATAZONE_CORPS_JSON")); }
  catch (error) { if (error instanceof DataZoneError) throw error; throw new DataZoneError("DATAZONE_NOT_CONFIGURED"); }
  const item = records?.[corpId] as Record<string, unknown> | undefined;
  if (!item || typeof item !== "object" || ["programId", "modelAbilityId"].some(key => typeof item[key] !== "string" || !(item[key] as string).trim())) {
    throw new DataZoneError("DATAZONE_NOT_CONFIGURED");
  }
  if (!item.privateKeys || typeof item.privateKeys !== "object" || !Object.values(item.privateKeys).some(key => typeof key === "string" && key.trim())) throw new DataZoneError("DATAZONE_PRIVATE_KEY_MISSING");
  return item as { programId: string; modelAbilityId: string; modelId?: string; privateKeys: Record<string, string> };
}

export async function resolveDataZoneConfiguration(corpId: string) {
  let records: Record<string, unknown> = {};
  if (process.env.WECOM_DATAZONE_CORPS_JSON?.trim()) {
    try { records = JSON.parse(process.env.WECOM_DATAZONE_CORPS_JSON); } catch { throw new DataZoneError("DATAZONE_NOT_CONFIGURED"); }
    if (Object.prototype.hasOwnProperty.call(records, corpId)) return dataZoneConfiguration(corpId);
  }
  try { return await storedDataZoneConfiguration(corpId); } catch { throw new DataZoneError("DATAZONE_NOT_CONFIGURED"); }
}

const permissionCache = new Map<string, number>();
export async function assertDataZoneAvailable(corpId: string, fetcher: Fetcher = fetch) {
  await resolveDataZoneConfiguration(corpId);
  if ((permissionCache.get(corpId) || 0) > Date.now()) return;
  const token = await getCorpAccessToken(corpId, fetcher);
  const response = await fetcher(`https://qyapi.weixin.qq.com/cgi-bin/chatdata/get_corp_auth_info?access_token=${encodeURIComponent(token)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", cache: "no-store", signal: AbortSignal.timeout(10_000)
  });
  const payload = await response.json().catch(() => null);
  if (payload?.errcode === 48002) throw new DataZoneError("BLOCKED_DATAZONE_PERMISSION");
  if (!response.ok || payload?.errcode !== 0) throw new DataZoneError("DATAZONE_AUTH_CHECK_FAILED");
  permissionCache.set(corpId, Date.now() + 30_000);
}

function safeReply(value: unknown) {
  if (!value || typeof value !== "object") throw new DataZoneError("DATAZONE_INVALID_RESPONSE");
  const reply = value as Record<string, unknown>;
  if (typeof reply.errcode === "number" && reply.errcode !== 0) {
    if (reply.errcode === 48002) throw new DataZoneError("BLOCKED_DATAZONE_PERMISSION");
    throw new DataZoneError(`DATAZONE_${reply.errcode}`);
  }
  if (typeof reply.response_data !== "string") throw new DataZoneError("DATAZONE_INVALID_RESPONSE");
  let parsed: unknown;
  try { parsed = JSON.parse(reply.response_data); }
  catch { throw new DataZoneError("DATAZONE_INVALID_RESPONSE"); }
  const output = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>).output : null;
  if (!output || typeof output !== "object") throw new DataZoneError("DATAZONE_INVALID_RESPONSE");
  const errorOutput = output as Record<string, unknown>;
  if (errorOutput.status === "ERROR") {
    const allowed = ["KNOWLEDGE_CONTEXT_REQUIRED", "KNOWLEDGE_SOURCE_REQUIRED", "MESSAGE_BATCH_INCOMPLETE", "EVENT_TOKEN_NOT_FOUND_OR_EXPIRED", "MODEL_START_UNKNOWN", "MODEL_START_FAILED", "MODEL_RESULT_FAILED", "INVALID_MESSAGE_CURSOR", "INVALID_MESSAGE_BATCH", "INVALID_MESSAGE_KEYS", "MESSAGE_SCOPE_FORBIDDEN", "STATE_UNAVAILABLE"];
    allowed.push("KNOWLEDGE_SOURCE_INVALID", "KNOWLEDGE_NOT_READY", "KNOWLEDGE_SYNC_FAILED", "KNOWLEDGE_SYNC_UNKNOWN", "KNOWLEDGE_IMPORT_REJECTED", "KNOWLEDGE_REMOVAL_PENDING", "KNOWLEDGE_REVISION_CHANGED", "KNOWLEDGE_SCOPE_FORBIDDEN", "KNOWLEDGE_REVISION_INVALID");
    throw new DataZoneError(typeof errorOutput.error_code === "string" && allowed.includes(errorOutput.error_code)
      ? `DATAZONE_${errorOutput.error_code}` : "DATAZONE_PROGRAM_FAILED");
  }
  return output as Record<string, unknown>;
}

export async function callDataZoneProgram(
  corpId: string,
  abilityId: string,
  input: Record<string, unknown>,
  notifyId = "",
  fetcher: Fetcher = fetch
) {
  const configuration = await resolveDataZoneConfiguration(corpId);
  const token = await getCorpAccessToken(corpId, fetcher);
  const response = await fetcher(`https://qyapi.weixin.qq.com/cgi-bin/chatdata/sync_call_program?access_token=${encodeURIComponent(token)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      program_id: configuration.programId,
      ability_id: abilityId,
      notify_id: notifyId || undefined,
      request_data: JSON.stringify({ input })
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000)
  });
  if (!response.ok) throw new DataZoneError(`DATAZONE_HTTP_${response.status}`);
  const payload = await response.json().catch(() => null);
  return safeReply(payload);
}

export function decryptDataZoneSecretKey(message: PreparedMessage, corpId: string, configuration = dataZoneConfiguration(corpId)) {
  const key = configuration.privateKeys[String(message.public_key_ver)];
  if (!key) throw new DataZoneError("DATAZONE_PRIVATE_KEY_MISSING");
  try {
    return privateDecrypt({ key: key.replace(/\\n/g, "\n"), padding: constants.RSA_PKCS1_PADDING }, Buffer.from(message.encrypted_secret_key, "base64")).toString("utf8");
  } catch { throw new DataZoneError("DATAZONE_SECRET_KEY_DECRYPT_FAILED"); }
}

export function parsePreparedMessages(value: Record<string, unknown>) {
  if (value.has_more === true || value.has_more === 1) throw new DataZoneError("DATAZONE_MESSAGE_BATCH_INCOMPLETE");
  if (value.status === "NO_CURRENT_CONVERSATION_MESSAGES") return [];
  if (value.status !== "KEYS_REQUIRED" || !Array.isArray(value.messages)) throw new DataZoneError("DATAZONE_PREPARE_FAILED");
  const messages = value.messages.filter((item): item is PreparedMessage => {
    if (!item || typeof item !== "object") return false;
    const message = item as Record<string, unknown>;
    return typeof message.msgid === "string" && Boolean(message.msgid)
      && typeof message.encrypted_secret_key === "string" && Boolean(message.encrypted_secret_key)
      && typeof message.send_time === "number" && message.sender_type === 2
      && typeof message.msgtype === "number" && typeof message.public_key_ver === "number";
  });
  if (messages.length !== value.messages.length) throw new DataZoneError("DATAZONE_PREPARE_FAILED");
  return messages.sort((left, right) => left.send_time - right.send_time || left.msgid.localeCompare(right.msgid)).slice(-30);
}

export function parseAnalysis(value: Record<string, unknown>): { status: "pending" } | { status: "ready"; analysis: DataZoneAnalysis } {
  if (value.status === "ANALYSIS_PENDING") return { status: "pending" };
  if (value.status !== "ANALYSIS_READY" || !value.analysis || typeof value.analysis !== "object") throw new DataZoneError("DATAZONE_RESULT_FAILED");
  const analysis = value.analysis as Record<string, unknown>;
  const limits = { intent_label: 40, judgment: 160, next_action: 160, risk: 160 };
  const safe = {} as DataZoneAnalysis;
  for (const key of Object.keys(limits) as Array<keyof typeof limits>) {
    const item = analysis[key];
    if (typeof item !== "string" || !item.trim() || Array.from(item.trim()).length > limits[key]) throw new DataZoneError("DATAZONE_RESULT_FAILED");
    safe[key] = item.trim();
  }
  const levels = ["稳妥回应", "价值沟通", "推进下一步"] as const;
  if (!Array.isArray(analysis.reply_options) || analysis.reply_options.length !== 3) throw new DataZoneError("DATAZONE_RESULT_FAILED");
  safe.reply_options = analysis.reply_options.map((option, index) => {
    if (!option || option.level !== levels[index] || typeof option.text !== "string" || Array.from(option.text.trim()).length < 20 || Array.from(option.text.trim()).length > 300 || !Array.isArray(option.source_refs) || option.source_refs.length > 5) throw new DataZoneError("DATAZONE_RESULT_FAILED");
    const source_refs = option.source_refs.map((ref: Record<string, unknown>) => {
      if (!ref || typeof ref.source_id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(ref.source_id) || typeof ref.content_hash !== "string" || !/^[a-f0-9]{64}$/.test(ref.content_hash) || typeof ref.excerpt !== "string" || Array.from(ref.excerpt.trim()).length < 12 || Array.from(ref.excerpt.trim()).length > 240) throw new DataZoneError("DATAZONE_KNOWLEDGE_SOURCE_INVALID");
      return { source_id: ref.source_id, content_hash: ref.content_hash, excerpt: ref.excerpt.trim() };
    });
    if (!source_refs.length && !/待核实|需核实/.test(option.text)) throw new DataZoneError("DATAZONE_KNOWLEDGE_SOURCE_INVALID");
    return { level: levels[index], text: option.text.trim(), source_refs };
  });
  if (new Set(safe.reply_options.map(item => item.text.replace(/\s|[，。！？、；：,.!?;:]/g, ""))).size !== 3) throw new DataZoneError("DATAZONE_RESULT_FAILED");
  return { status: "ready", analysis: safe };
}

export function safeDataZoneError(error: unknown) {
  if (error instanceof DataZoneError) return error.code;
  if (error instanceof WecomProviderError && error.code === "WECOM_48002") return "BLOCKED_DATAZONE_PERMISSION";
  return "DATAZONE_UNAVAILABLE";
}

export function opaqueHash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
