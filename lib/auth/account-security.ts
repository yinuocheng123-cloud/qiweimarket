import { randomBytes } from "node:crypto";

export const TEMPORARY_CREDENTIAL_LIFETIME_MS = 24 * 60 * 60 * 1000;

export function normalizeAccountEmail(value: string) {
  return value.trim().toLowerCase();
}

export function generateTemporaryCredential() {
  return `Mc!${randomBytes(15).toString("base64url")}`;
}

export function temporaryCredentialExpiry(now = new Date()) {
  return new Date(now.getTime() + TEMPORARY_CREDENTIAL_LIFETIME_MS);
}

export function safeAccountAuditMetadata(value: Record<string, string | number | boolean | null>) {
  return value;
}
