import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { thirdPartyConfiguration } from "@/lib/wecom/configuration";
import { decryptWecomCredential } from "@/lib/wecom/secret-store";

type Fetcher = typeof fetch;
type CachedValue = { value: string; expiresAt: number };
type WecomReply = Record<string, unknown> & { errcode?: number; errmsg?: string };

const API_ORIGIN = "https://qyapi.weixin.qq.com";
const tokenCache = new Map<string, CachedValue>();
const pending = new Map<string, Promise<string>>();

type OAuthProviderOperation = "suite_access_token" | "oauth_employee_identity";

type ProviderResponseEvidence = {
  httpStatus: number;
  providerErrorCode: number | null;
  requestStartedAt: string;
  responseReceivedAt: string;
};
const responseEvidence = new WeakMap<object, ProviderResponseEvidence>();

export class WecomProviderError extends Error {
  readonly code: string;
  readonly operation?: OAuthProviderOperation;
  readonly request?: ProviderResponseEvidence;
  constructor(code: string, operation?: OAuthProviderOperation, request?: ProviderResponseEvidence, cause?: unknown) {
    super("WeCom provider request failed", cause === undefined ? undefined : { cause });
    this.name = "WecomProviderError";
    this.code = code;
    this.operation = operation;
    this.request = request;
  }
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function numberValue(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

async function parseReply(response: Response, requestStartedAt: string): Promise<WecomReply> {
  const evidence: ProviderResponseEvidence = { httpStatus: response.status, providerErrorCode: null, requestStartedAt, responseReceivedAt: new Date().toISOString() };
  if (!response.ok) throw new WecomProviderError(`HTTP_${response.status}`, undefined, evidence);
  const reply = await response.json().catch(() => null) as WecomReply | null;
  if (!reply || typeof reply !== "object") throw new WecomProviderError("INVALID_RESPONSE", undefined, evidence);
  if (typeof reply.errcode === "number" && Number.isSafeInteger(reply.errcode) && Math.abs(reply.errcode) <= 9_999_999) evidence.providerErrorCode = reply.errcode;
  if (reply.errcode && reply.errcode !== 0) throw new WecomProviderError(`WECOM_${reply.errcode}`, undefined, evidence);
  responseEvidence.set(reply, evidence);
  return reply;
}

async function post(path: string, body: unknown, fetcher: Fetcher) {
  const requestStartedAt = new Date().toISOString();
  return parseReply(await fetcher(`${API_ORIGIN}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store"
  }), requestStartedAt);
}

async function get(path: string, fetcher: Fetcher) {
  const requestStartedAt = new Date().toISOString();
  return parseReply(await fetcher(`${API_ORIGIN}${path}`, { cache: "no-store" }), requestStartedAt);
}

async function cached(key: string, loader: () => Promise<{ value: string; expiresIn: number }>) {
  const now = Date.now();
  const current = tokenCache.get(key);
  if (current && current.expiresAt - now > 120_000) return current.value;
  const existing = pending.get(key);
  if (existing) return existing;
  const operation = loader().then(result => {
    tokenCache.set(key, { value: result.value, expiresAt: Date.now() + Math.max(60, result.expiresIn) * 1_000 });
    return result.value;
  }).finally(() => pending.delete(key));
  pending.set(key, operation);
  return operation;
}

export async function getSuiteAccessToken(fetcher: Fetcher = fetch, options?: { requireFreshTicket: boolean }) {
  const { suiteId, suiteSecret } = thirdPartyConfiguration();
  return cached(`suite:${suiteId}`, async () => {
    const credential = await prisma.wecomSuiteCredential.findUnique({ where: { suiteId } });
    if (!credential) throw new WecomProviderError("SUITE_TICKET_MISSING");
    if (options?.requireFreshTicket && (!credential.ticketUpdatedAt
      || Date.now() - credential.ticketUpdatedAt.getTime() >= 30 * 60_000
      || credential.ticketUpdatedAt.getTime() > Date.now() + 60_000)) {
      throw new WecomProviderError("SUITE_TICKET_EXPIRED");
    }
    const reply = await post("/cgi-bin/service/get_suite_token", {
      suite_id: suiteId,
      suite_secret: suiteSecret,
      suite_ticket: decryptWecomCredential(credential.suiteTicketCiphertext)
    }, fetcher);
    const value = stringValue(reply.suite_access_token);
    if (!value) throw new WecomProviderError("SUITE_TOKEN_MISSING", undefined, responseEvidence.get(reply));
    return { value, expiresIn: numberValue(reply.expires_in, 7_200) };
  });
}

export async function getPreAuthCode(fetcher: Fetcher = fetch) {
  const token = await getSuiteAccessToken(fetcher);
  const reply = await get(`/cgi-bin/service/get_pre_auth_code?suite_access_token=${encodeURIComponent(token)}`, fetcher);
  const preAuthCode = stringValue(reply.pre_auth_code);
  if (!preAuthCode) throw new WecomProviderError("PRE_AUTH_CODE_MISSING");
  return preAuthCode;
}

export async function setTestAuthorizationSession(preAuthCode: string, fetcher: Fetcher = fetch) {
  if (!preAuthCode) throw new WecomProviderError("PRE_AUTH_CODE_MISSING");
  const token = await getSuiteAccessToken(fetcher);
  const reply = await post(`/cgi-bin/service/set_session_info?suite_access_token=${encodeURIComponent(token)}`, {
    pre_auth_code: preAuthCode,
    session_info: { auth_type: 1 }
  }, fetcher);
  if (reply.errcode !== 0) throw new WecomProviderError("TEST_AUTH_SESSION_NOT_CONFIRMED");
}

export type PermanentCodeExchange = {
  corpId: string;
  corpName: string;
  permanentCode: string;
  agentId: string | null;
  authUserId: string | null;
  rawAuthInfo: Record<string, unknown>;
};

export async function setFormalAuthorizationSession(preAuthCode: string, fetcher: Fetcher = fetch) {
  if (!preAuthCode) throw new WecomProviderError("PRE_AUTH_CODE_MISSING");
  const token = await getSuiteAccessToken(fetcher);
  const reply = await post(`/cgi-bin/service/set_session_info?suite_access_token=${encodeURIComponent(token)}`, {
    pre_auth_code: preAuthCode,
    session_info: { auth_type: 0 }
  }, fetcher);
  if (reply.errcode !== 0) throw new WecomProviderError("WECOM_FORMAL_SESSION_NOT_CONFIRMED");
}

function authorizationDetails(reply: WecomReply): PermanentCodeExchange {
  const corp = reply.auth_corp_info && typeof reply.auth_corp_info === "object" ? reply.auth_corp_info as Record<string, unknown> : {};
  const authInfo = reply.auth_info && typeof reply.auth_info === "object" ? reply.auth_info as Record<string, unknown> : {};
  const agents = Array.isArray(authInfo.agent) ? authInfo.agent : [];
  const agent = agents[0] && typeof agents[0] === "object" ? agents[0] as Record<string, unknown> : {};
  const authUser = reply.auth_user_info && typeof reply.auth_user_info === "object" ? reply.auth_user_info as Record<string, unknown> : {};
  const corpId = stringValue(corp.corpid);
  const permanentCode = stringValue(reply.permanent_code);
  if (!corpId || !permanentCode) throw new WecomProviderError("AUTHORIZATION_RESPONSE_INCOMPLETE");
  const agentValue = agent.agentid;
  return {
    corpId,
    corpName: stringValue(corp.corp_name) || "企微授权企业",
    permanentCode,
    agentId: typeof agentValue === "number" || typeof agentValue === "string" ? String(agentValue) : null,
    authUserId: stringValue(authUser.userid) || null,
    rawAuthInfo: authInfo
  };
}

export async function exchangePermanentCode(authCode: string, fetcher: Fetcher = fetch) {
  if (!authCode) throw new WecomProviderError("AUTH_CODE_MISSING");
  const token = await getSuiteAccessToken(fetcher);
  return authorizationDetails(await post(`/cgi-bin/service/v2/get_permanent_code?suite_access_token=${encodeURIComponent(token)}`, { auth_code: authCode }, fetcher));
}

export async function getAuthInfo(corpId: string, permanentCode: string, fetcher: Fetcher = fetch) {
  const token = await getSuiteAccessToken(fetcher);
  const reply = await post(`/cgi-bin/service/v2/get_auth_info?suite_access_token=${encodeURIComponent(token)}`, {
    auth_corpid: corpId,
    permanent_code: permanentCode
  }, fetcher);
  const authInfo = reply.auth_info && typeof reply.auth_info === "object" ? reply.auth_info as Record<string, unknown> : {};
  const agents = Array.isArray(authInfo.agent) ? authInfo.agent : [];
  if (agents.length !== 1) throw new WecomProviderError("AGENT_ID_MISSING");
  const agent = agents[0] && typeof agents[0] === "object" ? agents[0] as Record<string, unknown> : {};
  const id = agent.agentid;
  return { agentId: (typeof id === "number" || typeof id === "string") && /^[1-9]\d*$/.test(String(id)) ? String(id) : null };
}

export async function getTrustedEmployeeIdentity(code: string, fetcher: Fetcher = fetch) {
  if (!code) throw new WecomProviderError("OAUTH_CODE_MISSING", "oauth_employee_identity");
  let operation: OAuthProviderOperation = "suite_access_token";
  try {
    const token = await getSuiteAccessToken(fetcher);
    operation = "oauth_employee_identity";
    const reply = await get(`/cgi-bin/service/auth/getuserinfo3rd?suite_access_token=${encodeURIComponent(token)}&code=${encodeURIComponent(code)}`, fetcher);
    const corpId = stringValue(reply.CorpId || reply.corpid);
    const userId = stringValue(reply.UserId || reply.userid);
    if (!corpId || !userId) throw new WecomProviderError("EMPLOYEE_IDENTITY_INCOMPLETE", undefined, responseEvidence.get(reply));
    return { corpId, userId };
  } catch (error) {
    // A cached in-flight token failure can be shared. Never mutate that error.
    if (error instanceof WecomProviderError) throw new WecomProviderError(error.code, operation, error.request, error);
    throw error;
  }
}

async function activeAuthorization(corpId: string) {
  const { suiteId } = thirdPartyConfiguration();
  const authorization = await prisma.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId, corpId } } });
  if (!authorization || authorization.authorizationStatus !== "active" || authorization.cancelledAt) {
    throw new WecomProviderError("AUTHORIZATION_INACTIVE");
  }
  return authorization;
}

export async function getCorpAccessToken(corpId: string, fetcher: Fetcher = fetch) {
  const { suiteId } = thirdPartyConfiguration();
  const authorization = await activeAuthorization(corpId);
  return cached(`corp:${suiteId}:${corpId}`, async () => {
    const suiteToken = await getSuiteAccessToken(fetcher);
    const reply = await post(`/cgi-bin/service/get_corp_token?suite_access_token=${encodeURIComponent(suiteToken)}`, {
      auth_corpid: corpId,
      permanent_code: decryptWecomCredential(authorization.permanentCodeCiphertext)
    }, fetcher);
    const value = stringValue(reply.access_token);
    if (!value) throw new WecomProviderError("CORP_TOKEN_MISSING");
    return { value, expiresIn: numberValue(reply.expires_in, 7_200) };
  });
}

// Older valid installations may lack agentId locally. Read the authoritative
// application metadata through the existing authorization; never infer an ID
// from another enterprise or change employee bindings to repair SDK setup.
export async function getAuthorizedAgentId(corpId: string, fetcher: Fetcher = fetch) {
  const authorization = await activeAuthorization(corpId);
  if (authorization.agentId) return authorization.agentId;
  const info = await getAuthInfo(corpId, decryptWecomCredential(authorization.permanentCodeCiphertext), fetcher);
  const current = await activeAuthorization(corpId);
  if (current.permanentCodeCiphertext !== authorization.permanentCodeCiphertext) throw new WecomProviderError("AUTHORIZATION_INACTIVE");
  if (!info.agentId) throw new WecomProviderError("AGENT_ID_MISSING");
  return info.agentId;
}

async function getJsTicket(corpId: string, type: "config" | "agent", fetcher: Fetcher) {
  const token = await getCorpAccessToken(corpId, fetcher);
  const cacheKey = `ticket:${type}:${corpId}`;
  return cached(cacheKey, async () => {
    const path = type === "agent"
      ? `/cgi-bin/ticket/get?access_token=${encodeURIComponent(token)}&type=agent_config`
      : `/cgi-bin/get_jsapi_ticket?access_token=${encodeURIComponent(token)}`;
    const reply = await get(path, fetcher);
    const value = stringValue(reply.ticket);
    if (!value) throw new WecomProviderError("JSAPI_TICKET_MISSING");
    return { value, expiresIn: numberValue(reply.expires_in, 7_200) };
  });
}

export async function createJsSdkSignature(corpId: string, url: string, type: "config" | "agent", fetcher: Fetcher = fetch) {
  const nonceStr = randomBytes(16).toString("hex");
  const timestamp = Math.floor(Date.now() / 1_000);
  const ticket = await getJsTicket(corpId, type, fetcher);
  const signature = createHash("sha1").update(`jsapi_ticket=${ticket}&noncestr=${nonceStr}&timestamp=${timestamp}&url=${url}`).digest("hex");
  return { nonceStr, timestamp, signature };
}

export function clearWecomProviderCaches() {
  tokenCache.clear();
  pending.clear();
}

// Only enable automatic sales access for members explicitly returned by the
// application's official customer-contact scope. An OAuth identity alone is not scope proof.
export async function isAuthorizedSalesMember(corpId: string, userId: string, fetcher: Fetcher = fetch) {
  const boundedFetch: Fetcher = (url, init) => fetcher(url, { ...init, signal: AbortSignal.timeout(10_000) });
  const token = await getCorpAccessToken(corpId, boundedFetch);
  const reply = await get(`/cgi-bin/externalcontact/get_follow_user_list?access_token=${encodeURIComponent(token)}`, boundedFetch);
  return Array.isArray(reply.follow_user) && reply.follow_user.some(id => typeof id === "string" && id === userId);
}

// Read only the name and verify that this bound member follows the contact. Never return provider credentials.
export async function getVerifiedExternalContact(corpId: string, memberId: string, externalId: string, fetcher: Fetcher = fetch) {
  const boundedFetch: Fetcher = (url, init) => fetcher(url, { ...init, signal: AbortSignal.timeout(10_000) });
  const token = await getCorpAccessToken(corpId, boundedFetch);
  let cursor = "";
  const seen = new Set<string>();
  for (let page = 0; page < 20; page++) {
    const reply = await get(`/cgi-bin/externalcontact/get?access_token=${encodeURIComponent(token)}&external_userid=${encodeURIComponent(externalId)}&cursor=${encodeURIComponent(cursor)}`, boundedFetch);
    const contact = reply.external_contact as Record<string, unknown> | undefined;
    if (!contact || contact.external_userid !== externalId) throw new WecomProviderError("CONTACT_INVALID");
    const followers = Array.isArray(reply.follow_user) ? reply.follow_user : [];
    if (followers.some(member => member && typeof member === "object" && (member as Record<string, unknown>).userid === memberId)) return { name: typeof contact.name === "string" ? contact.name.trim().slice(0, 120) : "" };
    cursor = stringValue(reply.next_cursor);
    if (!cursor || seen.has(cursor)) break;
    seen.add(cursor);
  }
  throw new WecomProviderError("CONTACT_MEMBER_FORBIDDEN");
}
