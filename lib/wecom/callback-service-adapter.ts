import { createDecipheriv, createHash, timingSafeEqual } from "node:crypto";

type WecomVerificationResult =
  | { ok: true; echo: string }
  | { ok: false; status: WecomCallbackError; httpStatus: WecomCallbackErrorHttpStatus };

type WecomCallbackError =
  | "MISSING_PARAMETERS"
  | "INVALID_PARAMETERS"
  | "VERIFICATION_NOT_CONFIGURED"
  | "INVALID_SIGNATURE"
  | "INVALID_CIPHERTEXT"
  | "INVALID_MESSAGE"
  | "INVALID_RECEIVER"
  | "INVALID_CONTENT_TYPE"
  | "METHOD_NOT_ALLOWED"
  | "PAYLOAD_TOO_LARGE";

type WecomCallbackErrorHttpStatus = 400 | 403 | 405 | 413 | 415 | 503;

export type WecomPostVerificationResult =
  | {
      ok: true;
      httpStatus: 200;
      response: "success";
      eventType: string;
      message: string;
      receiverId: string;
      businessWriteAuthorized: false;
      duplicateSafe: true;
    }
  | { ok: false; status: WecomCallbackError; httpStatus: WecomCallbackErrorHttpStatus };

const SIGNATURE_PATTERN = /^[a-f0-9]{40}$/i;
const TIMESTAMP_PATTERN = /^\d{1,20}$/;
const ENCRYPTED_PAYLOAD_PATTERN = /^[A-Za-z0-9+/=]+$/;
const XML_CONTENT_TYPE_PATTERN = /^(application|text)\/xml(?:\s*;|$)/i;
const MAX_CALLBACK_BODY_BYTES = 64 * 1024;

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function decryptPayload(encryptedPayload: string, encodingAesKey: string) {
  if (encodingAesKey.length !== 43 || !/^[A-Za-z0-9+/]{43}$/.test(encodingAesKey)) return null;
  const key = Buffer.from(`${encodingAesKey}=`, "base64");
  if (key.length !== 32) return null;
  try {
    if (!encryptedPayload || !ENCRYPTED_PAYLOAD_PATTERN.test(encryptedPayload)) return null;
    const encrypted = Buffer.from(encryptedPayload, "base64");
    if (!encrypted.length || encrypted.length % 16 !== 0) return null;
    const decipher = createDecipheriv("aes-256-cbc", key, key.subarray(0, 16));
    decipher.setAutoPadding(false);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    const padding = decrypted[decrypted.length - 1];
    if (!padding || padding > 32 || padding > decrypted.length) return null;
    for (let index = decrypted.length - padding; index < decrypted.length; index += 1) {
      if (decrypted[index] !== padding) return null;
    }
    const content = decrypted.subarray(0, decrypted.length - padding);
    if (content.length < 20) return null;
    const messageLength = content.readUInt32BE(16);
    const messageEnd = 20 + messageLength;
    if (messageEnd > content.length) return null;
    return {
      message: content.subarray(20, messageEnd).toString("utf8"),
      receiverId: content.subarray(messageEnd).toString("utf8")
    };
  } catch {
    return null;
  }
}

function callbackConfiguration(urlKind: "instruction" | "data" = "instruction") {
  const token = process.env.WECOM_CALLBACK_TOKEN || "";
  const encodingAesKey = process.env.WECOM_ENCODING_AES_KEY || "";
  // Tencent verifies a third-party data URL with the provider's CorpID, not
  // the SuiteID or an installed customer's CorpID. Never infer it from input.
  // Instruction and POST verification retain their existing identity contract.
  const receiverId = urlKind === "data"
    ? process.env.WECOM_CORP_ID || ""
    : process.env.WECOM_SUITE_ID || process.env.WECOM_CORP_ID || process.env.WECOM_RECEIVE_ID || "";
  if (!token || !encodingAesKey || !receiverId) return null;
  return { token, encodingAesKey, receiverId };
}

function expectedSignature(token: string, timestamp: string, nonce: string, encryptedPayload: string) {
  return createHash("sha1")
    .update([token, timestamp, nonce, encryptedPayload].sort().join(""), "utf8")
    .digest("hex");
}

function validateSignature(signature: string, timestamp: string, nonce: string, encryptedPayload: string, token: string) {
  return safeEqual(signature.toLowerCase(), expectedSignature(token, timestamp, nonce, encryptedPayload));
}

function extractEncryptedEnvelope(body: string) {
  const matches = [...body.matchAll(/<Encrypt>\s*(?:<!\[CDATA\[([A-Za-z0-9+/=]+)\]\]>|([A-Za-z0-9+/=]+))\s*<\/Encrypt>/g)];
  if (matches.length !== 1) return null;
  return matches[0][1] || matches[0][2] || null;
}

function extractEventType(message: string) {
  const event = message.match(/<(?:InfoType|Event)>\s*(?:<!\[CDATA\[([^\]]+)\]\]>|([^<]+))\s*<\/(?:InfoType|Event)>/i);
  return (event?.[1] || event?.[2] || "unknown").trim().slice(0, 128);
}

async function readBodyLimited(request: Request) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_CALLBACK_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

export function verifyWecomCallbackUrl(searchParams: URLSearchParams, urlKind: "instruction" | "data" = "instruction"): WecomVerificationResult {
  const signature = searchParams.get("msg_signature") || "";
  const timestamp = searchParams.get("timestamp") || "";
  const nonce = searchParams.get("nonce") || "";
  const encryptedEcho = searchParams.get("echostr") || "";
  if (!signature || !timestamp || !nonce || !encryptedEcho) {
    return { ok: false, status: "MISSING_PARAMETERS", httpStatus: 400 };
  }
  if (
    !SIGNATURE_PATTERN.test(signature) ||
    !TIMESTAMP_PATTERN.test(timestamp) ||
    nonce.length > 128 ||
    encryptedEcho.length > 4096
  ) {
    return { ok: false, status: "INVALID_PARAMETERS", httpStatus: 400 };
  }
  const configuration = callbackConfiguration(urlKind);
  if (!configuration) {
    return { ok: false, status: "VERIFICATION_NOT_CONFIGURED", httpStatus: 503 };
  }
  if (!validateSignature(signature, timestamp, nonce, encryptedEcho, configuration.token)) {
    return { ok: false, status: "INVALID_SIGNATURE", httpStatus: 403 };
  }
  const decrypted = decryptPayload(encryptedEcho, configuration.encodingAesKey);
  if (decrypted === null) return { ok: false, status: "INVALID_CIPHERTEXT", httpStatus: 400 };
  if (!safeEqual(decrypted.receiverId, configuration.receiverId)) {
    return { ok: false, status: "INVALID_RECEIVER", httpStatus: 403 };
  }
  return { ok: true, echo: decrypted.message };
}

export async function verifyWecomCallbackPost(request: Request, urlKind: "instruction" | "data" = "instruction"): Promise<WecomPostVerificationResult> {
  if (request.method !== "POST") {
    return { ok: false, status: "METHOD_NOT_ALLOWED", httpStatus: 405 };
  }
  const contentType = request.headers.get("content-type") || "";
  if (!XML_CONTENT_TYPE_PATTERN.test(contentType)) {
    return { ok: false, status: "INVALID_CONTENT_TYPE", httpStatus: 415 };
  }
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (!Number.isSafeInteger(length) || length < 0) {
      return { ok: false, status: "INVALID_PARAMETERS", httpStatus: 400 };
    }
    if (length > MAX_CALLBACK_BODY_BYTES) {
      return { ok: false, status: "PAYLOAD_TOO_LARGE", httpStatus: 413 };
    }
  }

  const url = new URL(request.url);
  const signature = url.searchParams.get("msg_signature") || "";
  const timestamp = url.searchParams.get("timestamp") || "";
  const nonce = url.searchParams.get("nonce") || "";
  if (!signature || !timestamp || !nonce) {
    return { ok: false, status: "MISSING_PARAMETERS", httpStatus: 400 };
  }
  if (!SIGNATURE_PATTERN.test(signature) || !TIMESTAMP_PATTERN.test(timestamp) || nonce.length > 128) {
    return { ok: false, status: "INVALID_PARAMETERS", httpStatus: 400 };
  }

  const body = await readBodyLimited(request);
  if (body === null) {
    return { ok: false, status: "PAYLOAD_TOO_LARGE", httpStatus: 413 };
  }
  const encryptedPayload = extractEncryptedEnvelope(body);
  if (!encryptedPayload || encryptedPayload.length > MAX_CALLBACK_BODY_BYTES) {
    return { ok: false, status: "INVALID_MESSAGE", httpStatus: 400 };
  }

  const configuration = callbackConfiguration();
  if (!configuration) {
    return { ok: false, status: "VERIFICATION_NOT_CONFIGURED", httpStatus: 503 };
  }
  if (!validateSignature(signature, timestamp, nonce, encryptedPayload, configuration.token)) {
    return { ok: false, status: "INVALID_SIGNATURE", httpStatus: 403 };
  }
  const decrypted = decryptPayload(encryptedPayload, configuration.encodingAesKey);
  if (!decrypted) return { ok: false, status: "INVALID_CIPHERTEXT", httpStatus: 400 };
  let expectedReceiver = configuration.receiverId;
  if (urlKind === "data" && extractEventType(decrypted.message) === "program_notify") {
    // DataZone notifications target the authorized enterprise, unlike suite
    // instructions. Read identity only from authenticated plaintext, then let
    // the notification handler require the active suite+corp grant before write.
    const tags = [...decrypted.message.matchAll(/<ToUserName\b/gi)];
    const recipients = [...decrypted.message.matchAll(/<ToUserName>\s*(?:<!\[CDATA\[([^\]]+)\]\]>|([^<]+))\s*<\/ToUserName>/gi)];
    expectedReceiver = recipients.length === 1 ? (recipients[0][1] || recipients[0][2] || "").trim() : "";
    if (tags.length !== 1 || !expectedReceiver || Buffer.byteLength(expectedReceiver) > 128 || /<InfoType\b/i.test(decrypted.message)) {
      return { ok: false, status: "INVALID_RECEIVER", httpStatus: 403 };
    }
  }
  if (!safeEqual(decrypted.receiverId, expectedReceiver)) {
    return { ok: false, status: "INVALID_RECEIVER", httpStatus: 403 };
  }
  if (!/^\s*<xml(?:\s|>)[\s\S]*<\/xml>\s*$/i.test(decrypted.message)) {
    return { ok: false, status: "INVALID_MESSAGE", httpStatus: 400 };
  }
  return {
    ok: true,
    httpStatus: 200,
    response: "success",
    eventType: extractEventType(decrypted.message),
    message: decrypted.message,
    receiverId: decrypted.receiverId,
    businessWriteAuthorized: false,
    duplicateSafe: true
  };
}

export function prepareWecomEventCallback() {
  return {
    status: "WECOM_EVENTS_CALLBACK_READY",
    tokenValidation: "RESERVED_NOT_CONFIGURED",
    eventMapping: "RESERVED_NOT_CONFIGURED",
    eventProcessing: "DISABLED",
    customerDataSynchronized: false
  } as const;
}

export function prepareWecomCommandCallback() {
  return {
    status: "WECOM_COMMAND_CALLBACK_READY",
    commandHandling: "RESERVED_NOT_CONFIGURED",
    commandExecuted: false,
    customerDataSynchronized: false
  } as const;
}
