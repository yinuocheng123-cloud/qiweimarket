import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { AuthenticationRequiredError, requirePlatformImpersonationIdentity } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";
import { createWecomFormalInstallState, verifiedWecomFormalInstallBinding } from "@/lib/wecom/browser-state";
import { FORMAL_DIAGNOSTIC_ADVANTAGE_TENANT_FINGERPRINT, thirdPartyConfiguration, WecomConfigurationError } from "@/lib/wecom/configuration";
import { getPreAuthCodeWithSuiteToken, getSuiteAccessToken, WecomProviderError, type WecomResponseObserver, type SuiteTokenSource } from "@/lib/wecom/provider-client";

export const dynamic = "force-dynamic";

const STATE_LIMIT = 128;
const FINGERPRINT = /^[a-f0-9]{16}$/;

type DiagnosticStage = "admin_session" | "tenant_allowlist" | "target_binding" | "suite_token" | "pre_auth_code" | "formal_session_config" | "oauth_state" | "stop_before_binding";
type Result = "ok" | "failed" | "skipped";
type StepEvidence = {
  step_name: DiagnosticStage;
  request_id: string;
  tenant_fingerprint: string | null;
  http_status: number | null;
  tencent_errcode: number | null;
  elapsed_ms: number;
  token_cache_hit: boolean | null;
  token_source: SuiteTokenSource | null;
  result: Result;
  sanitized_error_category: string | null;
};

class DiagnosticFailure extends Error {
  constructor(readonly status: number, readonly category: string) {
    super(category);
  }
}

function fingerprint(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex").slice(0, 16);
}

function describeFailure(error: unknown, networkFailure: boolean, httpStatus: number | null) {
  if (error instanceof DiagnosticFailure) return error;
  if (error instanceof AuthenticationRequiredError) return new DiagnosticFailure(401, "PLATFORM_IMPERSONATION_REQUIRED");
  if (error instanceof WecomConfigurationError) return new DiagnosticFailure(503, "LOCAL_CONFIGURATION");
  if (networkFailure) return new DiagnosticFailure(502, "NETWORK_ERROR");
  if (httpStatus !== null && (httpStatus < 200 || httpStatus >= 300)) return new DiagnosticFailure(502, "TENCENT_HTTP_ERROR");
  if (error instanceof WecomProviderError) {
    if (error.code === "SUITE_TICKET_MISSING") return new DiagnosticFailure(503, "SUITE_TICKET_MISSING");
    if (/^HTTP_\d{3}$/.test(error.code)) return new DiagnosticFailure(502, "TENCENT_HTTP_ERROR");
    if (/^WECOM_-?\d{1,10}$/.test(error.code)) return new DiagnosticFailure(502, "TENCENT_ERROR");
    return new DiagnosticFailure(502, "INVALID_PROVIDER_RESPONSE");
  }
  return new DiagnosticFailure(500, "LOCAL_RUNTIME_ERROR");
}

export async function POST(request: NextRequest) {
  const requestId = randomUUID();
  const steps: StepEvidence[] = [];
  let tenantFingerprint: string | null = null;
  let status = 200;
  let stateAudit: { bytes: number; limit: number; alphanumeric_only: boolean; signature_and_binding_verified: boolean } | null = null;

  function publish(evidence: StepEvidence) {
    steps.push(evidence);
    console.info("wecom_formal_diagnostic_step", evidence);
  }

  function stepEvidence(step: DiagnosticStage): StepEvidence {
    return {
      step_name: step,
      request_id: requestId,
      tenant_fingerprint: tenantFingerprint,
      http_status: null,
      tencent_errcode: null,
      elapsed_ms: 0,
      token_cache_hit: null,
      token_source: null,
      result: "ok",
      sanitized_error_category: null
    };
  }

  async function run<T>(name: DiagnosticStage, work: (context: {
    fetcher: typeof fetch; onResponse: WecomResponseObserver; tokenSource: (source: SuiteTokenSource) => void;
  }) => Promise<T>): Promise<T | null> {
    const evidence = stepEvidence(name);
    const started = performance.now();
    let networkFailure = false;
    const fetcher: typeof fetch = async (input, init) => {
      try {
        return await fetch(input, { ...init, redirect: "error", signal: AbortSignal.timeout(10_000) });
      } catch (error) {
        networkFailure = true;
        throw error;
      }
    };
    try {
      return await work({
        fetcher,
        onResponse: (http, errcode) => {
          evidence.http_status = http;
          evidence.tencent_errcode = errcode;
        },
        tokenSource: source => {
          evidence.token_source = source;
          evidence.token_cache_hit = source === "cache";
        }
      });
    } catch (error) {
      const failure = describeFailure(error, networkFailure, evidence.http_status);
      if (status === 200) status = failure.status;
      evidence.result = "failed";
      evidence.sanitized_error_category = failure.category;
      return null;
    } finally {
      evidence.tenant_fingerprint = tenantFingerprint;
      evidence.elapsed_ms = Math.round(performance.now() - started);
      publish(evidence);
    }
  }

  function respond() {
    publish(stepEvidence("stop_before_binding"));
    return NextResponse.json({ request_id: requestId, steps, oauth_state: stateAudit }, {
      status,
      headers: { "Cache-Control": "no-store" }
    });
  }

  const identity = await run("admin_session", async () => {
    const existing = await requirePlatformImpersonationIdentity();
    tenantFingerprint = fingerprint(existing.enterpriseId);
    return existing;
  });
  if (!identity) return respond();

  const allowed = await run("tenant_allowlist", async () => {
    const allowedTenantId = process.env.WECOM_FORMAL_DIAGNOSTIC_TENANT_ID?.trim();
    if (!allowedTenantId || identity.enterpriseId !== allowedTenantId
      || tenantFingerprint !== FORMAL_DIAGNOSTIC_ADVANTAGE_TENANT_FINGERPRINT) {
      throw new DiagnosticFailure(403, "DIAGNOSTIC_TENANT_NOT_ALLOWED");
    }
    return true;
  });
  if (!allowed) return respond();

  const binding = await run("target_binding", async () => {
    const { suiteId, appOrigin } = thirdPartyConfiguration();
    if (request.headers.get("origin") !== appOrigin
      || request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
      throw new DiagnosticFailure(403, "SAME_ORIGIN_JSON_REQUIRED");
    }
    const expected = await request.json().catch(() => null);
    if (!expected || ![expected.tenant_fingerprint, expected.suite_fingerprint, expected.corp_fingerprint]
      .every(value => typeof value === "string" && FINGERPRINT.test(value))) {
      throw new DiagnosticFailure(400, "TARGET_FINGERPRINTS_REQUIRED");
    }
    if (expected.tenant_fingerprint !== tenantFingerprint || expected.suite_fingerprint !== fingerprint(suiteId)) {
      throw new DiagnosticFailure(409, "TARGET_TENANT_OR_SUITE_MISMATCH");
    }
    const authorizations = await prisma.wecomAuthorization.findMany({
      where: {
        suiteId, enterpriseId: identity.enterpriseId, authorizationStatus: { in: ["active", "cancelled"] }
      },
      select: { corpId: true },
      take: 2
    });
    if (authorizations.length !== 1 || fingerprint(authorizations[0].corpId) !== expected.corp_fingerprint) {
      throw new DiagnosticFailure(409, "TARGET_CORP_MISMATCH_OR_AMBIGUOUS");
    }
    return { suiteId, corpId: authorizations[0].corpId };
  });
  if (!binding) return respond();

  const suiteToken = await run("suite_token", ({ fetcher, onResponse, tokenSource }) =>
    getSuiteAccessToken(fetcher, { onResponse, onSource: tokenSource }));
  if (suiteToken !== null) {
    await run("pre_auth_code", async ({ fetcher, onResponse }) => {
      await getPreAuthCodeWithSuiteToken(suiteToken, fetcher, onResponse);
    });
  } else {
    publish({ ...stepEvidence("pre_auth_code"), result: "skipped", sanitized_error_category: "SUITE_TOKEN_UNAVAILABLE" });
  }
  // Tencent's setter mutates the new pre-authorization session. The diagnostic has no path to it.
  publish({ ...stepEvidence("formal_session_config"), result: "skipped", sanitized_error_category: "TENCENT_SETTER_REQUIRES_APPROVAL" });

  await run("oauth_state", async () => {
    const state = createWecomFormalInstallState(binding);
    const verified = verifiedWecomFormalInstallBinding(state);
    const audit = {
      bytes: Buffer.byteLength(state, "utf8"),
      limit: STATE_LIMIT,
      alphanumeric_only: /^[a-zA-Z0-9]+$/.test(state),
      signature_and_binding_verified: verified?.suiteId === binding.suiteId && verified.corpId === binding.corpId
    };
    stateAudit = audit;
    if (!audit.signature_and_binding_verified) throw new DiagnosticFailure(500, "STATE_BINDING_INVALID");
    if (audit.bytes > STATE_LIMIT) throw new DiagnosticFailure(422, "STATE_BYTE_LIMIT_EXCEEDED");
    if (!audit.alphanumeric_only) throw new DiagnosticFailure(422, "STATE_CHARSET_INCOMPATIBLE");
  });
  return respond();
}
