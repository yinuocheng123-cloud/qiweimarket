import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { normalizeWecomOAuthTarget, type WecomOAuthTarget } from "@/lib/wecom/oauth-entry";

export const WECOM_INSTALL_STATE_COOKIE = "marketclaw_wecom_install_state";
export const WECOM_OAUTH_STATE_COOKIE = "marketclaw_wecom_oauth_state";

function secret() {
  const value = process.env.MARKETCLAW_SESSION_SECRET?.trim() ?? "";
  if (value.length < 32) throw new Error("Session signing is unavailable");
  return value;
}

export type WecomBrowserStatePurpose = "install" | "tenant_install" | "oauth";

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
