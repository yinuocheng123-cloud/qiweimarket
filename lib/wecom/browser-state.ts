import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { normalizeWecomOAuthTarget, type WecomOAuthTarget } from "@/lib/wecom/oauth-entry";

export const WECOM_INSTALL_STATE_COOKIE = "marketclaw_wecom_install_state";
export const WECOM_OAUTH_STATE_COOKIE = "marketclaw_wecom_oauth_state";

function secret() {
  const value = process.env.MARKETCLAW_SESSION_SECRET?.trim() ?? "";
  if (value.length < 32) throw new Error("Session signing is unavailable");
  return value;
}

export type WecomBrowserStatePurpose = "install" | "tenant_install" | "test_install" | "formal_install" | "oauth";

export function createWecomFormalInstallState(binding: { suiteId: string; corpId: string }, now = Date.now()) {
  const nonce = Buffer.from(JSON.stringify({ ...binding, nonce: randomBytes(18).toString("base64url") })).toString("base64url");
  const payload = `formal_install.${Math.floor(now / 1_000)}.${nonce}`;
  return `${payload}.${createHmac("sha256", secret()).update(payload).digest("base64url")}`;
}

// Keep the full signed binding in the HttpOnly cookie. Only this domain-separated
// MAC goes to WeCom, independent of the length or alphabet of either identifier.
export function wecomFormalRedirectState(signedState: string) {
  return createHmac("sha256", secret()).update("formal_install:redirect:").update(signedState).digest("hex");
}

export function matchesWecomFormalRedirectState(value: string, signedState: string) {
  return /^[0-9a-f]{64}$/.test(value)
    && timingSafeEqual(Buffer.from(value), Buffer.from(wecomFormalRedirectState(signedState)));
}

export function verifiedWecomFormalInstallBinding(state: string, now = Date.now()): { suiteId: string; corpId: string } | null {
  if (!verifyWecomBrowserState(state, "formal_install", now)) return null;
  try {
    const binding = JSON.parse(Buffer.from(state.split(".")[2], "base64url").toString("utf8"));
    return typeof binding.suiteId === "string" && binding.suiteId && typeof binding.corpId === "string" && binding.corpId
      ? { suiteId: binding.suiteId, corpId: binding.corpId } : null;
  } catch { return null; }
}

export function createWecomTestInstallState(binding: { suiteId: string; corpId: string }, now = Date.now()) {
  const nonce = Buffer.from(JSON.stringify({ ...binding, nonce: randomBytes(18).toString("base64url") })).toString("base64url");
  const payload = `test_install.${Math.floor(now / 1_000)}.${nonce}`;
  return `${payload}.${createHmac("sha256", secret()).update(payload).digest("base64url")}`;
}

export function verifiedWecomTestInstallBinding(state: string, now = Date.now()): { suiteId: string; corpId: string } | null {
  if (!verifyWecomBrowserState(state, "test_install", now)) return null;
  try {
    const binding = JSON.parse(Buffer.from(state.split(".")[2], "base64url").toString("utf8"));
    return typeof binding.suiteId === "string" && binding.suiteId && typeof binding.corpId === "string" && binding.corpId
      ? { suiteId: binding.suiteId, corpId: binding.corpId } : null;
  } catch { return null; }
}

export function createWecomBrowserState(purpose: WecomBrowserStatePurpose, now = Date.now()) {
  const payload = `${purpose}.${Math.floor(now / 1_000)}.${randomBytes(18).toString("base64url")}`;
  const signature = createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyWecomBrowserState(value: string, purpose: WecomBrowserStatePurpose, now = Date.now()) {
  const [actualPurpose, timestampValue, nonce, signature, extra] = value.split(".");
  if (extra || actualPurpose !== purpose || !/^\d{10}$/.test(timestampValue || "") || !/^[A-Za-z0-9_-]{20,}$/.test(nonce || "") || !signature) return false;
  const timestamp = Number(timestampValue) * 1_000;
  if (!Number.isSafeInteger(timestamp) || timestamp > now + 60_000 || now - timestamp > 10 * 60_000) return false;
  const payload = `${actualPurpose}.${timestampValue}.${nonce}`;
  const expected = createHmac("sha256", secret()).update(payload).digest("base64url");
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function createWecomOAuthBrowserState(target: WecomOAuthTarget, now = Date.now()) {
  const payload = `oauth.${Math.floor(now / 1_000)}.${randomBytes(18).toString("base64url")}.${target}`;
  const signature = createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifiedWecomOAuthTarget(value: string, now = Date.now()): WecomOAuthTarget | null {
  const [purpose, timestampValue, nonce, targetValue, signature, extra] = value.split(".");
  if (extra || purpose !== "oauth" || !/^\d{10}$/.test(timestampValue || "") || !/^[A-Za-z0-9_-]{20,}$/.test(nonce || "") || !signature) return null;
  const target = normalizeWecomOAuthTarget(targetValue);
  if (target !== targetValue) return null;
  const timestamp = Number(timestampValue) * 1_000;
  if (!Number.isSafeInteger(timestamp) || timestamp > now + 60_000 || now - timestamp > 10 * 60_000) return null;
  const payload = `${purpose}.${timestampValue}.${nonce}.${target}`;
  const expected = createHmac("sha256", secret()).update(payload).digest("base64url");
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right) ? target : null;
}
