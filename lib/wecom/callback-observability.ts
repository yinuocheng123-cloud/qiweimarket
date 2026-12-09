import { createHash, randomUUID } from "node:crypto";
import { constants, openSync, fstatSync, closeSync, writeSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const SAFE_CALLBACK_STATUSES = new Set([
  "MISSING_PARAMETERS",
  "INVALID_PARAMETERS",
  "VERIFICATION_NOT_CONFIGURED",
  "INVALID_SIGNATURE",
  "INVALID_CIPHERTEXT",
  "INVALID_MESSAGE",
  "INVALID_RECEIVER",
  "INVALID_CONTENT_TYPE",
  "METHOD_NOT_ALLOWED",
  "PAYLOAD_TOO_LARGE"
]);

const SAFE_HTTP_STATUSES = new Set([400, 403, 405, 413, 415, 503]);

// Reopen per record: no stale descriptor across rotation. This is the existing
// bounded diagnostic file, not a queue, durable database, or Docker log file.
function appendDiagnosticLine(line: string): string | null {
  let fd: number | undefined;
  let failure: string | null = null;
  try {
    fd = openSync(join(tmpdir(), "marketclaw-program-notify-diagnostic.jsonl"),
      constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | (constants.O_NOFOLLOW || 0), 0o600);
    const stat = fstatSync(fd), bytes = Buffer.from(line);
    if (!stat.isFile() || (stat.mode & 0o077) !== 0) failure = "FILE_UNSAFE";
    else if (stat.size + bytes.length > 8 * 1024 * 1024) failure = "FILE_CAP_REACHED";
    else {
      // Finish a short write without a background buffer. Zero progress fails
      // open; partial/failed records are detected by the independent stdout copy.
      let offset = 0;
      while (offset < bytes.length) {
        const written = writeSync(fd, bytes.subarray(offset));
        if (written <= 0 || written > bytes.length - offset) { failure = "FILE_SHORT_WRITE"; break; }
        offset += written;
      }
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    failure = code === "ENOSPC" || code === "EDQUOT" ? "FILE_NO_SPACE"
      : code === "EACCES" || code === "EPERM" ? "FILE_ACCESS_DENIED" : "FILE_WRITE_FAILED";
  } finally {
    if (fd !== undefined) try { closeSync(fd); } catch { failure ??= "FILE_CLOSE_FAILED"; }
  }
  return failure;
}

let pendingSinkFailures = 0;
function diagnosticJsonl(record: Record<string, unknown>) {
  // Always project fields before reaching here. No Error/request objects.
  const line = JSON.stringify(record) + "\n";
  const fileFailure = appendDiagnosticLine(line);
  let stdoutFailure = false;
  try { console.info(line.slice(0, -1)); } catch { stdoutFailure = true; }
  if (fileFailure || stdoutFailure) {
    pendingSinkFailures++;
    const marker = JSON.stringify({...record, event_name: "DIAGNOSTIC_SINK_UNAVAILABLE", status: "ERROR",
      error_code: fileFailure ?? "STDOUT_WRITE_FAILED", stdout_failed: stdoutFailure,
      failed_event_name: record.event_name, pending_sink_failures: pendingSinkFailures}) + "\n";
    if (!fileFailure) appendDiagnosticLine(marker);
    try { console.error(marker.slice(0, -1)); } catch { /* Count survives until a sink recovers. */ }
  } else if (pendingSinkFailures) {
    const marker = JSON.stringify({...record, event_name: "DIAGNOSTIC_SINK_RECOVERED", status: "PASS",
      error_code: null, pending_sink_failures: pendingSinkFailures}) + "\n";
    if (appendDiagnosticLine(marker) === null) {
      try { console.info(marker.slice(0, -1)); pendingSinkFailures = 0; } catch { /* Retry on next record. */ }
    }
  }
}

type CallbackRoute = "command" | "events";

function logVerification(route: CallbackRoute, status: string, httpStatus: number, elapsedMs: number, success: boolean) {
  const correlationId = randomUUID();
  const safeRoute = route === "command" || route === "events" ? route : "unclassified";
  const phase = status === "URL_VERIFIED" ? "complete"
    : status === "INVALID_SIGNATURE" ? "signature"
      : status === "INVALID_CIPHERTEXT" ? "decryption"
        : status === "INVALID_RECEIVER" ? "receiver"
          : status === "VERIFICATION_NOT_CONFIGURED" ? "configuration"
            : status === "MISSING_PARAMETERS" || status === "INVALID_PARAMETERS" ? "parameters" : "unclassified";
  const record = {
    timestamp: new Date().toISOString(),
    correlationId,
    route: safeRoute,
    path: safeRoute === "unclassified" ? "unclassified" : `/api/wecom/${safeRoute}`,
    method: "GET",
    phase,
    status,
    httpStatus,
    elapsedMs: Number.isFinite(elapsedMs) ? Math.max(0, Math.round(elapsedMs)) : null
  };
  if (success) console.info("wecom_callback_verification_success", record);
  else console.warn("wecom_callback_verification_failure", record);
  return correlationId;
}

export function logWecomCallbackVerificationFailure(input: {
  route?: CallbackRoute;
  status: string;
  httpStatus: number;
  elapsedMs: number;
}) {
  // Keep this record deliberately separate from the request and callback payload.
  // Neither raw parameters nor decrypted values are safe diagnostic context.
  return logVerification(input.route ?? "command",
    SAFE_CALLBACK_STATUSES.has(input.status) ? input.status : "UNCLASSIFIED",
    SAFE_HTTP_STATUSES.has(input.httpStatus) ? input.httpStatus : 500,
    input.elapsedMs, false);
}

export function logWecomCallbackVerificationSuccess(route: CallbackRoute, elapsedMs: number) {
  return logVerification(route, "URL_VERIFIED", 200, elapsedMs, true);
}


// GATE 2: bounded opt-in metadata only; never pass payloads or exception messages.
export function gate2Enabled(now = Date.now()) {
  if (!process.env.WECOM_POST_DIAGNOSTIC_CORP_ID?.trim()) return false;
  if (![process.env.WECOM_POST_DIAGNOSTIC_START, process.env.WECOM_POST_DIAGNOSTIC_END]
    .every(value => value && /(?:Z|[+-]\d{2}:\d{2})$/.test(value))) return false;
  const start = Date.parse(process.env.WECOM_POST_DIAGNOSTIC_START || "");
  const end = Date.parse(process.env.WECOM_POST_DIAGNOSTIC_END || "");
  return Number.isFinite(start) && Number.isFinite(end) && end > start
    && end - start <= 30 * 60_000 && now >= start && now < end;
}
export function notificationCorrelation(corpId: string, notifyId: string) {
  return createHash("sha256").update(`${corpId}:${notifyId}`).digest("hex").slice(0, 32);
}
type Gate2Stage = "WEBHOOK_RECEIVED" | "WEBHOOK_HTTP_RESPONSE" | "CALLBACK_PARSE_RESULT"
  | "CALLBACK_SIGNATURE_RESULT" | "CALLBACK_AES_RESULT" | "ENTERPRISE_MAPPING_RESULT"
  | "EMPLOYEE_MAPPING_RESULT" | "RSA_VERSION_DETECTED" | "RSA_DECRYPT_RESULT"
  | "DATABASE_INSERT_RESULT" | "ANALYSIS_JOB_CREATED" | "ANALYSIS_JOB_OBSERVED" | "READ_FLOW_RESULT" | "DIAGNOSTIC_SINK_UNAVAILABLE";
type Gate2Status = "RECEIVED" | "UNVERIFIED" | "PASS" | "FAIL" | "ERROR" | "INSERTED"
  | "DUPLICATE" | "CREATED" | "RETURNED" | "NOT_REACHED";
export function beginGate2Trace() {
  const started = Date.now(), requestId = randomUUID();
  const correlationId = `app-${requestId}`;
  let notificationRef: string | null = null, taskIdHash: string | null = null;
  // Only bind identities established by signature or server-side authorization checks.
  // Unverified ingress must never reach either diagnostic sink.
  let verifiedCorpId: string | null = null;
  function emit(stage: Gate2Stage, status: Gate2Status, detail: {
    httpStatus?: number; tencentCode?: number; version?: number; jobId?: string; at?: number; failureNode?: string;
    errorCode?: string; versionMatch?: "MATCH" | "MISMATCH" | "UNVERIFIED"; operation?: "notification_insert" | "analysis_record" | "job_id_persistence";
  } = {}) {
    if (!gate2Enabled() || !verifiedCorpId || verifiedCorpId !== process.env.WECOM_POST_DIAGNOSTIC_CORP_ID) return;
    const at = detail.at ?? Date.now();
    try {
      if (typeof detail.jobId === "string") taskIdHash = createHash("sha256").update(detail.jobId).digest("hex");
      const failure = status === "FAIL" || status === "ERROR";
      const safeCodes = new Set([...SAFE_CALLBACK_STATUSES, "WECOM_INSTRUCTION_FAILED", "CALLBACK_VERIFICATION_FAILED",
        "DATABASE_WRITE_FAILED", "DATAZONE_PRIVATE_KEY_MISSING", "DATAZONE_PUBLIC_KEY_REGISTRATION_MISSING",
        "DATAZONE_PUBLIC_KEY_MISMATCH", "DATAZONE_SECRET_KEY_DECRYPT_FAILED", "DATAZONE_START_FAILED",
        "DATAZONE_CONVERSATION_CLOSED", "NOTIFICATION_BIND_FAILED", "CALLBACK_REJECTED", "STDOUT_WRITE_FAILED"]);
      diagnosticJsonl({event: "marketclaw_gate2", event_name: stage, source: "marketclaw-app", instrumentation: "gate2-ch-v2",
        timestamp_utc: new Date(at).toISOString(), timestamp_bjt: new Date(at + 8 * 3600_000).toISOString().replace("Z", "+08:00"),
        utc_time: new Date(at).toISOString(), beijing_time: new Date(at + 8 * 3600_000).toISOString().replace("Z", "+08:00"),
        correlation_id: correlationId, request_id: requestId, stage, status,
        correlation_origin: "LOCAL_REQUEST", external_correlation_id: null,
        notification_ref: notificationRef, notification_ref_kind: notificationRef ? "SHA256_CORP_NOTIFY_PREFIX32" : null,
        error_code: safeCodes.has(detail.errorCode || "") ? detail.errorCode : failure ? "STAGE_FAILED" : null,
        http_status: Number.isInteger(detail.httpStatus) ? detail.httpStatus : null,
        tencent_error_code: Number.isSafeInteger(detail.tencentCode) ? detail.tencentCode : null,
        task_id_hash: taskIdHash,
        rsa_version: Number.isSafeInteger(detail.version) && detail.version! >= 0 ? detail.version : null,
        public_key_ver: Number.isSafeInteger(detail.version) && detail.version! >= 0 ? detail.version : null,
        version_match: ["MATCH", "MISMATCH", "UNVERIFIED"].includes(detail.versionMatch || "") ? detail.versionMatch : null,
        operation: ["notification_insert", "analysis_record", "job_id_persistence"].includes(detail.operation || "") ? detail.operation : null,
        failure_node: ["pilot_binding", "runtime_configuration", "customer_binding", "official_customer_permission",
          "message_observation", "datazone_authorization", "knowledge_sync", "model_result", "conversation_prepare",
          "rsa_decryption", "analysis_record_persistence", "model_start", "model_job_persistence"].includes(detail.failureNode || "") ? detail.failureNode : null,
        duration_ms: Math.max(0, at - started), elapsed_ms: Math.max(0, at - started)});
    } catch { pendingSinkFailures++; /* Bounded, safe recovery marker on the next successful record. */ }
  }
  return {emit, started, scope(corpId: string) {
    verifiedCorpId = corpId;
  }, bind(corpId: string, notifyId: string) {
    verifiedCorpId = corpId;
    notificationRef = notificationCorrelation(corpId, notifyId);
  }};
}
