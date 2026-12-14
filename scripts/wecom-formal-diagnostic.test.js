const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { NextRequest } = require("next/server");
const { loadTypescriptModule } = require("./typescript-module-loader");

const origin = "https://marketclaw-diagnostic.invalid";
const suiteId = "s".repeat(18);
const companies = {
  yuanpei: { id: "synthetic-yuanpei", corpId: "y".repeat(32), status: "active" },
  advantage: { id: "synthetic-advantage", corpId: "a".repeat(32), status: "cancelled" }
};
const otherCompany = { id: "synthetic-other-same-suite", corpId: "o".repeat(32), status: "active" };
const sensitive = {
  secret: "synthetic-suite-secret",
  ticket: "synthetic-suite-ticket",
  token: "synthetic-suite-access-token",
  preAuth: "synthetic-pre-authorization-code",
  permanent: "synthetic-permanent-code",
  message: "synthetic-customer-message",
  key: "synthetic-RSA-private-key",
  cookie: "synthetic-session-cookie"
};
const fp = value => createHash("sha256").update(value).digest("hex").slice(0, 16);
const root = path.resolve(__dirname, "..");

process.env.NODE_ENV = "production";
process.env.AUTH_MODE = "required";
process.env.WECOM_APP_ORIGIN = origin;
process.env.WECOM_SUITE_ID = suiteId;
process.env.WECOM_SUITE_SECRET = sensitive.secret;
process.env.MARKETCLAW_SESSION_SECRET = "synthetic-marketclaw-signing-key-only";

let db, baseline, writes, calls, events, replies, session, originalFetch, originalInfo, authorizationReadError;
let trustedTenantFingerprint, previousAllowedTenantId, authorizationReads;
const timestamp = 1_700_000_000_000;

function deniedAccess(scope, allowed) {
  return new Proxy(allowed, {
    get(target, name) {
      if (Object.hasOwn(target, name)) return target[name];
      return (...args) => {
        writes.push([scope, String(name)]);
        throw new Error("DATABASE_WRITE_OR_UNEXPECTED_QUERY_BLOCKED");
      };
    }
  });
}

const prisma = deniedAccess("prisma", {
  platformAdmin: deniedAccess("platformAdmin", {
    findUnique: async ({ where }) => db.admins.find(admin => admin.email === where.email)
  }),
  platformImpersonationSession: deniedAccess("platformImpersonationSession", {
    findFirst: async ({ where }) => db.impersonations.find(row =>
      row.id === where.id && row.platformAdminId === where.platformAdminId
      && row.enterprise.id === where.enterpriseId && row.endedAt === where.endedAt)
  }),
  wecomAuthorization: deniedAccess("wecomAuthorization", {
    findMany: async ({ where, take }) => {
      authorizationReads += 1;
      if (authorizationReadError) throw authorizationReadError;
      return db.authorizations.filter(row => row.enterpriseId === where.enterpriseId && row.suiteId === where.suiteId
        && where.authorizationStatus.in.includes(row.authorizationStatus)).slice(0, take).map(row => ({ corpId: row.corpId }));
    }
  }),
  wecomSuiteCredential: deniedAccess("wecomSuiteCredential", {
    findUnique: async ({ where }) => db.suite.suiteId === where.suiteId ? db.suite : null
  }),
  wecomTenantBindingIntent: deniedAccess("wecomTenantBindingIntent", {}),
  enterprise: deniedAccess("enterprise", {}),
  wecomEmployeeBinding: deniedAccess("wecomEmployeeBinding", {}),
  customer: deniedAccess("customer", {})
});

const actualConfiguration = loadTypescriptModule(path.join(root, "lib/wecom/configuration.ts"));
const overrides = {
  "@/lib/prisma": { prisma },
  "@/lib/wecom/configuration": {
    ...actualConfiguration,
    get FORMAL_DIAGNOSTIC_ADVANTAGE_TENANT_FINGERPRINT() { return trustedTenantFingerprint; }
  },
  "@/lib/wecom/secret-store": { decryptWecomCredential: () => sensitive.ticket },
  "next/headers": { cookies: async () => ({ get: () => ({ value: sensitive.cookie }) }) },
  "@/lib/auth/session": {
    MARKETCLAW_SESSION_COOKIE: "marketclaw_v1_session",
    verifyMarketClawSession: async () => session
  }
};

const load = file => loadTypescriptModule(path.join(root, file), overrides);
const route = load("app/api/admin/wecom/connect/diagnostic/route.ts");
const provider = load("lib/wecom/provider-client.ts");
const stateTools = load("lib/wecom/browser-state.ts");

function useCompany(company) {
  session = {
    subject: "platform_impersonation",
    email: "admin@example.invalid",
    enterpriseId: company.id,
    impersonationId: "synthetic-impersonation-" + company.id,
    impersonationStartedAt: timestamp,
    authVersion: 1
  };
}

function allowSyntheticCompany(company) {
  process.env.WECOM_FORMAL_DIAGNOSTIC_TENANT_ID = company.id;
  trustedTenantFingerprint = fp(company.id);
}

test.beforeEach(() => {
  const all = [...Object.values(companies), otherCompany];
  previousAllowedTenantId = process.env.WECOM_FORMAL_DIAGNOSTIC_TENANT_ID;
  allowSyntheticCompany(companies.advantage);
  db = {
    admins: [{ id: "synthetic-admin", email: "admin@example.invalid", enabled: true,
      identity: { id: "synthetic-identity", enabled: true, authVersion: 1, mustChangePassword: false } }],
    impersonations: all.map(company => ({
      id: "synthetic-impersonation-" + company.id, platformAdminId: "synthetic-admin", endedAt: null,
      startedAt: new Date(timestamp), enterprise: { id: company.id, enterpriseStatus: "active" }
    })),
    enterprises: all.map(company => ({ id: company.id })),
    authorizations: all.map(company => ({
      enterpriseId: company.id, suiteId, corpId: company.corpId, authorizationStatus: company.status,
      permanentCodeCiphertext: sensitive.permanent
    })),
    members: all.map(company => ({ enterpriseId: company.id, count: 2 })),
    customers: all.map(company => ({ enterpriseId: company.id, note: sensitive.message })),
    intents: [{ outcome: "test_retired_test_pending", enterpriseId: companies.advantage.id }],
    suite: { suiteId, suiteTicketCiphertext: "synthetic-ciphertext" }
  };
  baseline = structuredClone(db);
  writes = [];
  calls = [];
  events = [];
  replies = {};
  authorizationReads = 0;
  authorizationReadError = null;
  useCompany(companies.advantage);
  provider.clearWecomProviderCaches();
  originalFetch = global.fetch;
  originalInfo = console.info;
  console.info = (...args) => events.push(args);
  global.fetch = async (address, init) => {
    const url = new URL(address);
    assert.equal(url.origin, "https://qyapi.weixin.qq.com");
    const operation = url.pathname.split("/").at(-1);
    calls.push(operation);
    assert.equal(init.redirect, "error");
    assert.ok(init.signal instanceof AbortSignal);
    if (operation === "get_suite_token") {
      assert.equal(init.method, "POST");
      assert.deepEqual(JSON.parse(init.body), { suite_id: suiteId, suite_secret: sensitive.secret, suite_ticket: sensitive.ticket });
      return replies.suite ? replies.suite() : Response.json({ suite_access_token: sensitive.token, expires_in: 7200 });
    }
    if (operation === "get_pre_auth_code") {
      assert.equal(url.searchParams.get("suite_access_token"), sensitive.token);
      assert.equal(init.body, undefined);
      return replies.preAuth ? replies.preAuth() : Response.json({ errcode: 0, pre_auth_code: sensitive.preAuth });
    }
    assert.fail("diagnostic attempted an unauthorized outbound operation");
  };
});

test.afterEach(() => {
  if (previousAllowedTenantId === undefined) delete process.env.WECOM_FORMAL_DIAGNOSTIC_TENANT_ID;
  else process.env.WECOM_FORMAL_DIAGNOSTIC_TENANT_ID = previousAllowedTenantId;
  global.fetch = originalFetch;
  console.info = originalInfo;
  assert.deepEqual(writes, [], "Database writes and unapproved queries must stay at zero");
  assert.deepEqual(db, baseline, "Tenants, existing members, data and intent history must remain unchanged");
});

async function diagnose(company = companies.advantage, { expected = {}, requestOrigin = origin, query = "", headers = {} } = {}) {
  const response = await route.POST(new NextRequest(origin + "/api/admin/wecom/connect/diagnostic" + query, {
    method: "POST",
    headers: { origin: requestOrigin, "content-type": "application/json", ...headers },
    body: JSON.stringify({
      tenant_fingerprint: fp(company.id), suite_fingerprint: fp(suiteId), corp_fingerprint: fp(company.corpId), ...expected
    })
  }));
  const body = await response.json();
  assert.notEqual(response.status, 302);
  assert.equal(response.headers.get("location"), null);
  assert.equal(response.headers.get("set-cookie"), null);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(body.request_id, /^[a-f0-9-]{36}$/);
  const matchingLogs = events.filter(([, event]) => event.request_id === body.request_id);
  assert.deepEqual(matchingLogs, body.steps.map(step => ["wecom_formal_diagnostic_step", step]));
  assert.equal(body.steps.at(-1).step_name, "stop_before_binding");
  const output = JSON.stringify({ body, matchingLogs });
  for (const value of [...Object.values(sensitive), suiteId, ...[...Object.values(companies), otherCompany].flatMap(c => [c.id, c.corpId])]) {
    assert.equal(output.includes(value), false, "Logs and JSON are limited to anonymized fields");
  }
  for (const step of body.steps) {
    assert.deepEqual(Object.keys(step).sort(), [
      "elapsed_ms", "http_status", "request_id", "result", "sanitized_error_category", "step_name",
      "tenant_fingerprint", "tencent_errcode", "token_cache_hit", "token_source"
    ]);
    assert.equal(step.request_id, body.request_id);
    assert.ok(Number.isInteger(step.elapsed_ms) && step.elapsed_ms >= 0);
  }
  return { status: response.status, body, step: name => body.steps.find(step => step.step_name === name) };
}

test("diagnostic reads a usable suite cache entry without a second token request", async () => {
  await diagnose();
  calls.length = 0;
  const { step } = await diagnose();
  assert.deepEqual(calls, ["get_pre_auth_code"]);
  assert.equal(step("suite_token").result, "ok");
  assert.equal(step("suite_token").token_cache_hit, true);
  assert.equal(step("suite_token").token_source, "cache");
  assert.equal(step("suite_token").http_status, null);
});

test("diagnostic refreshes a cold Suite Token once and records the remote HTTP result", async () => {
  const { step } = await diagnose();
  assert.deepEqual(calls, ["get_suite_token", "get_pre_auth_code"]);
  assert.equal(step("suite_token").token_source, "refresh");
  assert.equal(step("suite_token").token_cache_hit, false);
  assert.equal(step("suite_token").http_status, 200);
  assert.equal(step("suite_token").tencent_errcode, null);
});

test("diagnostic refreshes a cached Suite Token below the existing freshness margin", async () => {
  replies.suite = () => Response.json({ suite_access_token: sensitive.token, expires_in: 60 });
  await diagnose();
  calls.length = 0;
  const { step } = await diagnose();
  assert.deepEqual(calls, ["get_suite_token", "get_pre_auth_code"]);
  assert.equal(step("suite_token").token_source, "refresh");
  assert.equal(step("suite_token").token_cache_hit, false);
});

test("failed Suite Token is distinct from a pre-authorization failure", async () => {
  replies.suite = () => Response.json({ errcode: -1, errmsg: sensitive.ticket });
  const { status, step } = await diagnose();
  assert.equal(status, 502);
  assert.deepEqual(calls, ["get_suite_token"]);
  assert.equal(step("suite_token").tencent_errcode, -1);
  assert.equal(step("suite_token").sanitized_error_category, "TENCENT_ERROR");
  assert.equal(step("pre_auth_code").result, "skipped");
  assert.equal(step("pre_auth_code").sanitized_error_category, "SUITE_TOKEN_UNAVAILABLE");
});

test("successful pre-authorization is separate from the skipped formal session setter", async () => {
  const { step } = await diagnose(companies.advantage, { expected: { allow_setter: true } });
  assert.equal(step("pre_auth_code").result, "ok");
  assert.equal(step("pre_auth_code").http_status, 200);
  assert.equal(step("pre_auth_code").tencent_errcode, 0);
  assert.equal(step("formal_session_config").result, "skipped");
  assert.equal(step("formal_session_config").http_status, null);
  assert.equal(step("formal_session_config").sanitized_error_category, "TENCENT_SETTER_REQUIRES_APPROVAL");
  assert.deepEqual(calls, ["get_suite_token", "get_pre_auth_code"]);
});

test("pre-authorization Tencent failure preserves the original tenant and members", async () => {
  replies.preAuth = () => Response.json({ errcode: 48001, errmsg: sensitive.preAuth });
  const { status, step } = await diagnose();
  assert.equal(status, 502);
  assert.equal(step("suite_token").result, "ok");
  assert.equal(step("pre_auth_code").tencent_errcode, 48001);
  assert.equal(step("pre_auth_code").sanitized_error_category, "TENCENT_ERROR");
});

test("non-2xx Tencent HTTP error records its status and safe numeric errcode", async () => {
  replies.preAuth = () => Response.json({ errcode: 45009, errmsg: sensitive.message }, { status: 429 });
  const { status, step } = await diagnose();
  assert.equal(status, 502);
  assert.equal(step("pre_auth_code").http_status, 429);
  assert.equal(step("pre_auth_code").tencent_errcode, 45009);
  assert.equal(step("pre_auth_code").sanitized_error_category, "TENCENT_HTTP_ERROR");
});

test("network exception has no HTTP status or Tencent code and exposes no error details", async () => {
  replies.preAuth = () => { throw new TypeError(sensitive.token, { cause: new Error(sensitive.preAuth) }); };
  const { status, step } = await diagnose();
  assert.equal(status, 502);
  assert.equal(step("pre_auth_code").sanitized_error_category, "NETWORK_ERROR");
  assert.equal(step("pre_auth_code").http_status, null);
  assert.equal(step("pre_auth_code").tencent_errcode, null);
});

test("local database-read failure is sanitized separately from Tencent and network errors", async () => {
  authorizationReadError = new Error(sensitive.permanent);
  const { status, step } = await diagnose();
  assert.equal(status, 500);
  assert.equal(step("target_binding").sanitized_error_category, "LOCAL_RUNTIME_ERROR");
  assert.equal(step("target_binding").http_status, null);
  assert.deepEqual(calls, []);
});

test("string error codes cannot be copied into evidence", async () => {
  replies.preAuth = () => Response.json({ errcode: sensitive.key, errmsg: sensitive.secret });
  const { step } = await diagnose();
  assert.equal(step("pre_auth_code").tencent_errcode, null);
  assert.equal(step("pre_auth_code").sanitized_error_category, "INVALID_PROVIDER_RESPONSE");
});

test("formal State uses 218 UTF-8 bytes for realistic Suite and Corp sizes and cannot redirect", async () => {
  const { status, body, step } = await diagnose();
  assert.equal(status, 422);
  assert.deepEqual(body.oauth_state, { bytes: 218, limit: 128, alphanumeric_only: false, signature_and_binding_verified: true });
  assert.equal(step("oauth_state").sanitized_error_category, "STATE_BYTE_LIMIT_EXCEEDED");
  const binding = { suiteId, corpId: companies.advantage.corpId };
  const state = stateTools.createWecomFormalInstallState(binding, timestamp);
  assert.deepEqual(stateTools.verifiedWecomFormalInstallBinding(state, timestamp), binding);
  assert.equal(stateTools.verifiedWecomFormalInstallBinding(state + "x", timestamp), null);
  assert.equal(stateTools.verifiedWecomFormalInstallBinding(state, timestamp + 600_001), null);
});

for (const [name, company] of Object.entries(companies)) {
  test("identifies the existing " + name + " tenant without writing an intent or changing members", async () => {
    // Exercise the original diagnostic behavior in a separately approved synthetic scope.
    allowSyntheticCompany(company);
    useCompany(company);
    const { step } = await diagnose(company);
    assert.equal(step("target_binding").tenant_fingerprint, fp(company.id));
    assert.equal(step("target_binding").result, "ok");
    assert.equal(step("stop_before_binding").result, "ok");
    assert.deepEqual(calls, ["get_suite_token", "get_pre_auth_code"]);
    assert.equal(db.intents.some(intent => intent.outcome === "formal_pending"), false);
  });
}

function assertScopeDenied({ status, body, step }, expectedAuthorizationReads = 0) {
  assert.equal(status, 403);
  assert.equal(body.oauth_state, null);
  assert.equal(step("admin_session").result, "ok");
  assert.equal(step("tenant_allowlist").result, "failed");
  assert.equal(step("tenant_allowlist").sanitized_error_category, "DIAGNOSTIC_TENANT_NOT_ALLOWED");
  assert.equal(step("tenant_allowlist").http_status, null);
  assert.equal(step("tenant_allowlist").tencent_errcode, null);
  assert.equal(step("target_binding"), undefined);
  assert.equal(step("suite_token"), undefined);
  assert.equal(step("pre_auth_code"), undefined);
  assert.deepEqual(calls, []);
  assert.equal(authorizationReads, expectedAuthorizationReads);
}

test("the server scope pins the Advantage tenant fingerprint from production reconciliation", () => {
  assert.equal(actualConfiguration.FORMAL_DIAGNOSTIC_ADVANTAGE_TENANT_FINGERPRINT, "c7a58ec8c12b3004");
});

test("the approved synthetic Advantage tenant passes the scope before accessing Tencent", async () => {
  const { body, step } = await diagnose();
  assert.equal(step("tenant_allowlist").result, "ok");
  assert.equal(step("tenant_allowlist").tenant_fingerprint, fp(companies.advantage.id));
  assert.deepEqual(body.steps.slice(0, 5).map(s => s.step_name),
    ["admin_session", "tenant_allowlist", "target_binding", "suite_token", "pre_auth_code"]);
  assert.equal(step("formal_session_config").result, "skipped");
  assert.deepEqual(calls, ["get_suite_token", "get_pre_auth_code"]);
});

test("valid Yuanpei impersonation with correct proofs is rejected before any Tencent call", async () => {
  useCompany(companies.yuanpei);
  assertScopeDenied(await diagnose(companies.yuanpei));
});

test("a same-Suite tenant cannot select Advantage through the URL, body, or headers, including with a warm token", async () => {
  const warm = await diagnose(companies.advantage);
  assert.equal(warm.step("pre_auth_code").result, "ok");
  const initialReads = authorizationReads;
  calls.length = 0;
  useCompany(otherCompany);
  assertScopeDenied(await diagnose(otherCompany), initialReads);
  assertScopeDenied(await diagnose(companies.advantage, {
    query: "?tenantId=" + companies.advantage.id + "&tenant_fingerprint=" + fp(companies.advantage.id),
    expected: { tenantId: companies.advantage.id, enterpriseId: companies.advantage.id, corpId: companies.advantage.corpId },
    headers: { "x-tenant-id": companies.advantage.id, "x-enterprise-id": companies.advantage.id, "x-corp-id": companies.advantage.corpId }
  }), initialReads);
});

test("a missing server allowlist denies even an otherwise valid Advantage session", async () => {
  delete process.env.WECOM_FORMAL_DIAGNOSTIC_TENANT_ID;
  assertScopeDenied(await diagnose());
});

test("misconfiguring the allowance to Yuanpei cannot transfer the fixed Advantage scope", async () => {
  process.env.WECOM_FORMAL_DIAGNOSTIC_TENANT_ID = companies.yuanpei.id;
  useCompany(companies.yuanpei);
  assertScopeDenied(await diagnose(companies.yuanpei));
  useCompany(companies.advantage);
  assertScopeDenied(await diagnose());
});

test("changing a cookie tenant claim cannot transfer an existing impersonation to Advantage", async () => {
  useCompany(otherCompany);
  session = { ...session, enterpriseId: companies.advantage.id };
  const { status, step } = await diagnose();
  assert.equal(status, 401);
  assert.equal(step("admin_session").sanitized_error_category, "PLATFORM_IMPERSONATION_REQUIRED");
  assert.equal(step("tenant_allowlist"), undefined);
  assert.deepEqual(calls, []);
  assert.equal(authorizationReads, 0);
});

test("cross-tenant, wrong Corp, and wrong Suite proofs are rejected before Tencent traffic", async () => {
  const cases = [
    [companies.yuanpei, {}, "TARGET_TENANT_OR_SUITE_MISMATCH"],
    [companies.advantage, { corp_fingerprint: fp(companies.yuanpei.corpId) }, "TARGET_CORP_MISMATCH_OR_AMBIGUOUS"],
    [companies.advantage, { suite_fingerprint: fp("other-suite") }, "TARGET_TENANT_OR_SUITE_MISMATCH"]
  ];
  for (const [company, expected, category] of cases) {
    const { status, step } = await diagnose(company, { expected });
    assert.equal(status, 409);
    assert.equal(step("target_binding").sanitized_error_category, category);
  }
  assert.deepEqual(calls, []);
});

test("platform session without tenant impersonation is refused before target or network access", async () => {
  session = { ...session, subject: "platform_admin" };
  const { status, step } = await diagnose();
  assert.equal(status, 401);
  assert.equal(step("admin_session").sanitized_error_category, "PLATFORM_IMPERSONATION_REQUIRED");
  assert.equal(step("suite_token"), undefined);
  assert.deepEqual(calls, []);
});

test("cross-origin POST is rejected without Tencent traffic", async () => {
  const { status, step } = await diagnose(companies.advantage, { requestOrigin: "https://different.invalid" });
  assert.equal(status, 403);
  assert.equal(step("target_binding").sanitized_error_category, "SAME_ORIGIN_JSON_REQUIRED");
  assert.deepEqual(calls, []);
});

for (const errcode of [0, 48001]) {
  test("existing formal setter handles synthetic Tencent errcode " + errcode + " through a mock transport only", async () => {
    const observed = [];
    const simulated = async (address, init) => {
      const url = new URL(address);
      observed.push(url.pathname.split("/").at(-1));
      if (url.pathname.endsWith("/get_suite_token")) {
        return Response.json({ suite_access_token: sensitive.token, expires_in: 7200 });
      }
      assert.equal(url.pathname, "/cgi-bin/service/set_session_info");
      assert.equal(init.method, "POST");
      assert.deepEqual(JSON.parse(init.body), { pre_auth_code: sensitive.preAuth, session_info: { auth_type: 0 } });
      return Response.json({ errcode });
    };
    const result = provider.setFormalAuthorizationSession(sensitive.preAuth, simulated);
    if (errcode === 0) await assert.doesNotReject(result);
    else await assert.rejects(result, { code: "WECOM_" + errcode });
    assert.deepEqual(observed, ["get_suite_token", "set_session_info"]);
    assert.deepEqual(calls, []);
  });
}
