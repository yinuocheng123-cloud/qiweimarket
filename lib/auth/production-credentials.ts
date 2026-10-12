const PASSWORD_HASH_PATTERN = /^pbkdf2-sha256\$(\d{6,7})\$([A-Za-z0-9_-]{22,})\$([A-Za-z0-9_-]{43})$/;
const MINIMUM_ITERATIONS = 210_000;
const MAXIMUM_ITERATIONS = 2_000_000;
const USER_PASSWORD_ITERATIONS = 310_000;
export const MINIMUM_USER_PASSWORD_LENGTH = 12;
export const MAXIMUM_USER_PASSWORD_LENGTH = 512;

export function parseAdministratorTemporaryCredential(value: unknown, confirmation: unknown) {
  if (value === undefined && confirmation === undefined) return { temporaryCredential: undefined };
  if (typeof value !== "string" || typeof confirmation !== "string") {
    return { error: "临时密码输入无效" };
  }
  if (value !== confirmation) return { error: "两次输入的临时密码不一致" };
  if (value.length < MINIMUM_USER_PASSWORD_LENGTH || value.length > MAXIMUM_USER_PASSWORD_LENGTH) {
    return { error: `临时密码长度必须为 ${MINIMUM_USER_PASSWORD_LENGTH}-${MAXIMUM_USER_PASSWORD_LENGTH} 个字符` };
  }
  return { temporaryCredential: value };
}

function encodeBase64Url(value: Uint8Array) {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64Url(value: string) {
  try {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
    return Uint8Array.from(binary, character => character.charCodeAt(0));
  } catch {
    return null;
  }
}

function configuredEmail() {
  return process.env.MARKETCLAW_LOGIN_EMAIL?.trim().toLowerCase() ?? "";
}

function configuredHash() {
  return process.env.MARKETCLAW_LOGIN_PASSWORD_HASH?.trim() ?? "";
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

function parsePasswordHash(value: string) {
  const match = value.match(PASSWORD_HASH_PATTERN);
  const iterations = match ? Number(match[1]) : 0;
  const salt = match ? decodeBase64Url(match[2]) : null;
  const expected = match ? decodeBase64Url(match[3]) : null;
  if (!match || iterations < MINIMUM_ITERATIONS || iterations > MAXIMUM_ITERATIONS) return null;
  if (!salt || salt.length < 16 || !expected || expected.length !== 32) return null;
  return { iterations, salt, expected };
}

async function derivePassword(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const stableSalt = Uint8Array.from(salt);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: stableSalt, iterations }, key, 256));
}

export async function hashUserPassword(password: string) {
  if (password.length < MINIMUM_USER_PASSWORD_LENGTH || password.length > MAXIMUM_USER_PASSWORD_LENGTH) {
    throw new Error(`Password must be ${MINIMUM_USER_PASSWORD_LENGTH}-${MAXIMUM_USER_PASSWORD_LENGTH} characters`);
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derivePassword(password, salt, USER_PASSWORD_ITERATIONS);
  return `pbkdf2-sha256$${USER_PASSWORD_ITERATIONS}$${encodeBase64Url(salt)}$${encodeBase64Url(derived)}`;
}

export async function verifyUserPassword(password: string, encodedHash: string) {
  if (!password || password.length > MAXIMUM_USER_PASSWORD_LENGTH) return false;
  const parsed = parsePasswordHash(encodedHash);
  if (!parsed) return false;
  return constantTimeEqual(await derivePassword(password, parsed.salt, parsed.iterations), parsed.expected);
}

export function productionCredentialConfigurationStatus() {
  const email = configuredEmail();
  const parsed = parsePasswordHash(configuredHash());
  return {
    emailConfigured: Boolean(email && email.includes("@") && email.length <= 320),
    passwordHashConfigured: Boolean(parsed),
    secretValueEmitted: false as const
  };
}

export async function verifyProductionCredentials(emailInput: string, password: string) {
  if (!emailInput || emailInput.length > 320 || !password || password.length > 512) return null;
  const status = productionCredentialConfigurationStatus();
  if (!status.emailConfigured || !status.passwordHashConfigured) return null;
  const normalizedEmail = emailInput.trim().toLowerCase();
  if (normalizedEmail !== configuredEmail()) return null;
  return await verifyUserPassword(password, configuredHash()) ? normalizedEmail : null;
}

export function legacyProductionCredentialHash(emailInput: string) {
  const normalizedEmail = emailInput.trim().toLowerCase();
  const hash = configuredHash();
  return normalizedEmail === configuredEmail() && parsePasswordHash(hash) ? hash : null;
}
