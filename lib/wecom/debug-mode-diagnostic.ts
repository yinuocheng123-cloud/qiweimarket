import { createHash } from "node:crypto";

// Extracted only after verifying readOnly/scopeVerified and the source identity.
// No credentials or full tenant identifiers are packaged in this temporary code.
export const DEBUG_PROGRAM_RECORD = Object.freeze({
  source: "docs/acceptance/marketclaw-platform-audit-20261207/datazone-control-plane-live.json",
  sourceSha256: "a0e59ec10b0183b81353392838b4c604013084829852245b1079b5443069ce44",
  programId: "progtyUslkc0MYBpbkdhRJQm4oA2NEeZkf2x",
  scopeSha256: "286012a7eba22288ce96bfca65d39a04fa4102798d605703fad5322aa394e6c0"
});

const fields = ["enterpriseId", "userId", "suiteId", "corpId", "agentId", "wecomUserId"] as const;
export type DiagnosticPilot = Record<typeof fields[number], string>;
type ProgramRecord = typeof DEBUG_PROGRAM_RECORD;
type Result = {
  DEBUG_MODE_STATUS: "CLOSED" | "OPEN" | "UNVERIFIED";
  DEBUG_MODE_LABEL: string;
  API_ERRCODE: number | null;
  API_ERRMSG_SAFE: string;
  PROGRAM_ID_SOURCE: string;
  QUERY_TIME: string;
};
type Dependencies = {
  authenticate: () => Promise<unknown>;
  sameOrigin: (request: Request) => boolean;
  configuration: () => { pilot: string | undefined; suiteId: string | undefined };
  bindingMatches: (pilot: DiagnosticPilot) => Promise<boolean>;
  getToken: (corpId: string) => Promise<string>;
  fetcher: typeof fetch;
};
export function parseDiagnosticPilot(raw: string | undefined, suiteId: string | undefined, record: ProgramRecord | null) {
  if (!record || !/^prog[A-Za-z0-9_-]+$/.test(record.programId)
    || !/^[a-f0-9]{64}$/.test(record.scopeSha256) || !/^[a-f0-9]{64}$/.test(record.sourceSha256)) return null;
  try {
    const parsed: unknown = JSON.parse(raw || "null");
    const values = Array.isArray(parsed) ? parsed : [parsed];
    if (values.length !== 1) return null;
    const value = values[0];
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== fields.length
      || !fields.every(key => Object.hasOwn(value, key) && typeof value[key] === "string" && /^[^\s]{1,128}$/u.test(value[key]))) return null;
    const pilot = value as DiagnosticPilot;
    if (pilot.suiteId !== suiteId) return null;
    const digest = createHash("sha256").update(JSON.stringify([pilot.suiteId, pilot.corpId, pilot.agentId])).digest("hex");
    return digest === record.scopeSha256 ? pilot : null;
  } catch { return null; }
}

export function createDebugModeCheck(deps: Dependencies, record: ProgramRecord | null = DEBUG_PROGRAM_RECORD) {
  // One attempt in this server process, including failed attempts. No automatic retry.
  // Deployment must have one active application process; no shared state/database writes.
  let attempt: Promise<{ result: Result; status: number }> | undefined;
  function result(reason: string, mode: Result["DEBUG_MODE_STATUS"] = "UNVERIFIED", errcode: number | null = null): Result {
    return {
      DEBUG_MODE_STATUS: mode,
      DEBUG_MODE_LABEL: mode === "OPEN" ? "已开启" : mode === "CLOSED" ? "已关闭" : "未核实",
      API_ERRCODE: errcode, API_ERRMSG_SAFE: reason,
      PROGRAM_ID_SOURCE: record?.source || "UNVERIFIED", QUERY_TIME: new Date().toISOString()
    };
  }
  function response(value: { result: Result; status: number }) {
    return Response.json(value.result, { status: value.status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  }
  async function query(pilot: DiagnosticPilot) {
    let token: string;
    try { token = await deps.getToken(pilot.corpId); }
    catch { return { result: result("TOKEN_ACQUISITION_FAILED"), status: 502 }; }
    if (!token) return { result: result("TOKEN_ACQUISITION_FAILED"), status: 502 };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const reply = await deps.fetcher(
        "https://qyapi.weixin.qq.com/cgi-bin/chatdata/check_debug_mode?access_token=" + encodeURIComponent(token),
        {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ program_id: record!.programId }), cache: "no-store",
          redirect: "error", signal: controller.signal
        }
      );
      if (!reply.ok) return { result: result("TENCENT_HTTP_ERROR"), status: 502 };
      const data: unknown = await reply.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) return { result: result("TENCENT_INVALID_RESPONSE"), status: 502 };
      const value = data as Record<string, unknown>;
      const code = typeof value.errcode === "number" && Number.isSafeInteger(value.errcode) ? value.errcode : null;
      if (code !== 0) return { result: result(code === null ? "TENCENT_INVALID_RESPONSE" : "TENCENT_API_ERROR", "UNVERIFIED", code), status: 502 };
      const mode = value.debug_mode_status === 1 ? "CLOSED" : value.debug_mode_status === 2 ? "OPEN" : "UNVERIFIED";
      // Never forward raw errmsg: it can contain credentials, URLs or tenant identifiers.
      return { result: result(mode === "UNVERIFIED" ? "TENCENT_UNKNOWN_STATUS" : "OK", mode, code), status: 200 };
    } catch {
      return { result: result(controller.signal.aborted ? "TENCENT_TIMEOUT" : "TENCENT_QUERY_FAILED"), status: 502 };
    } finally {
      clearTimeout(timer);
      token = "";
    }
  }
  return async function check(request: Request) {
    if (request.method !== "POST") return response({ result: result("METHOD_NOT_ALLOWED"), status: 405 });
    try { await deps.authenticate(); }
    catch { return response({ result: result("PLATFORM_ADMIN_REQUIRED"), status: 403 }); }
    if (!deps.sameOrigin(request)) return response({ result: result("SAME_ORIGIN_REQUIRED"), status: 403 });
    if (new URL(request.url).search || request.body !== null) return response({ result: result("INPUT_NOT_ALLOWED"), status: 400 });
    if (!record?.programId) return response({ result: result("PROGRAM_RECORD_MISSING"), status: 503 });
    let pilot: DiagnosticPilot | null;
    try {
      const config = deps.configuration();
      pilot = parseDiagnosticPilot(config.pilot, config.suiteId, record);
      if (!pilot || !await deps.bindingMatches(pilot)) return response({ result: result("PILOT_SCOPE_REJECTED"), status: 403 });
    } catch { return response({ result: result("PILOT_SCOPE_UNAVAILABLE"), status: 503 }); }
    attempt ??= query(pilot);
    return response(await attempt);
  };
}
