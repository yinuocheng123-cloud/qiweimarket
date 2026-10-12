const SESSION_COOKIE = "marketclaw_v1_session";
const SESSION_VERSION = 2;
const IMPERSONATION_SESSION_VERSION = 3;
const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;
const MAXIMUM_TOKEN_LENGTH = 2048;

export const MARKETCLAW_SESSION_COOKIE = SESSION_COOKIE;
export const MARKETCLAW_SESSION_MAX_AGE_SECONDS = SESSION_MAX_AGE_SECONDS;

export type MarketClawSessionSubject = "enterprise" | "platform" | "platform_impersonation";

export type MarketClawSessionClaims = {
  version: 1 | 2 | 3;
  email: string;
  subject: MarketClawSessionSubject;
  issuedAt: number;
  expiresAt: number;
  authVersion?: number;
  mustChangePassword?: boolean;
  impersonationId?: string;
  enterpriseId?: string;
  impersonationStartedAt?: number;
};

function encodeBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64Url(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
    return Uint8Array.from(binary, character => character.charCodeAt(0));
  } catch {
    return null;
  }
}

function sessionSecret() {
  const secret = process.env.MARKETCLAW_SESSION_SECRET?.trim() ?? "";
  return secret.length >= 32 ? secret : null;
}

async function signingKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

function validClaims(value: unknown, now: number): value is MarketClawSessionClaims {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const claims = value as Partial<MarketClawSessionClaims>;
  const standardSubject = claims.version === 1
    || (claims.version === SESSION_VERSION && (claims.subject === "enterprise" || claims.subject === "platform"));
  const impersonationSubject = claims.version === IMPERSONATION_SESSION_VERSION
    && claims.subject === "platform_impersonation"
    && typeof claims.impersonationId === "string"
    && /^[A-Za-z0-9_-]{1,128}$/.test(claims.impersonationId)
    && typeof claims.enterpriseId === "string"
    && /^[A-Za-z0-9_-]{1,128}$/.test(claims.enterpriseId)
    && typeof claims.impersonationStartedAt === "number"
    && Number.isSafeInteger(claims.impersonationStartedAt)
    && claims.impersonationStartedAt <= now + 60_000;
  return (standardSubject || impersonationSubject)
    && typeof claims.email === "string"
    && claims.email.length > 2
    && claims.email.length <= 320
    && (claims.authVersion === undefined || (Number.isSafeInteger(claims.authVersion) && claims.authVersion! >= 0))
    && (claims.mustChangePassword === undefined || typeof claims.mustChangePassword === "boolean")
    && typeof claims.issuedAt === "number"
    && Number.isSafeInteger(claims.issuedAt)
    && typeof claims.expiresAt === "number"
    && Number.isSafeInteger(claims.expiresAt)
    && claims.issuedAt <= now + 60_000
    && claims.expiresAt > now
    && claims.expiresAt - claims.issuedAt <= SESSION_MAX_AGE_SECONDS * 1000;
}

export function productionSessionConfigurationReady() {
  return Boolean(sessionSecret());
}

export async function createMarketClawSession(
  email: string,
  subjectOrNow: Exclude<MarketClawSessionSubject, "platform_impersonation"> | number = "enterprise",
  requestedNow = Date.now(),
  authVersion = 0,
  mustChangePassword = false
) {
  const subject = typeof subjectOrNow === "number" ? "enterprise" : subjectOrNow;
  const now = typeof subjectOrNow === "number" ? subjectOrNow : requestedNow;
  const secret = sessionSecret();
  if (!secret) throw new Error("Production session configuration is unavailable");
  const claims: MarketClawSessionClaims = {
    version: SESSION_VERSION,
    email: email.trim().toLowerCase(),
    subject,
    authVersion,
    mustChangePassword,
    issuedAt: now,
    expiresAt: now + SESSION_MAX_AGE_SECONDS * 1000
  };
  const payload = encodeBase64Url(new TextEncoder().encode(JSON.stringify(claims)));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await signingKey(secret), new TextEncoder().encode(payload)));
  return `${payload}.${encodeBase64Url(signature)}`;
}

export async function createPlatformImpersonationSession(input: {
  email: string;
  impersonationId: string;
  enterpriseId: string;
  startedAt: number;
  authVersion: number;
  now?: number;
}) {
  const now = input.now ?? Date.now();
  const secret = sessionSecret();
  if (!secret) throw new Error("Production session configuration is unavailable");
  const claims: MarketClawSessionClaims = {
    version: IMPERSONATION_SESSION_VERSION,
    email: input.email.trim().toLowerCase(),
    subject: "platform_impersonation",
    impersonationId: input.impersonationId,
    enterpriseId: input.enterpriseId,
    impersonationStartedAt: input.startedAt,
    authVersion: input.authVersion,
    issuedAt: now,
    expiresAt: now + SESSION_MAX_AGE_SECONDS * 1000
  };
  const payload = encodeBase64Url(new TextEncoder().encode(JSON.stringify(claims)));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await signingKey(secret), new TextEncoder().encode(payload)));
  return `${payload}.${encodeBase64Url(signature)}`;
}

export async function verifyMarketClawSession(token: string | undefined, now = Date.now()) {
  if (!token || token.length > MAXIMUM_TOKEN_LENGTH) return null;
  const secret = sessionSecret();
  if (!secret) return null;
  const [payload, signatureValue, extra] = token.split(".");
  if (!payload || !signatureValue || extra) return null;
  const signature = decodeBase64Url(signatureValue);
  const payloadBytes = decodeBase64Url(payload);
  if (!signature || !payloadBytes) return null;
  const valid = await crypto.subtle.verify(
    "HMAC",
    await signingKey(secret),
    signature,
    new TextEncoder().encode(payload)
  );
  if (!valid) return null;
  try {
    const claims = JSON.parse(new TextDecoder().decode(payloadBytes));
    if (!validClaims(claims, now)) return null;
    return claims.version === 1 ? { ...claims, subject: "enterprise" as const } : claims;
  } catch {
    return null;
  }
}
