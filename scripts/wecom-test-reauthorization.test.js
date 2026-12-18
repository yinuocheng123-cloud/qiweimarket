const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const { randomBytes, createHash } = require("node:crypto");
const { NextRequest } = require("next/server");
const { loadTypescriptModule } = require("./typescript-module-loader");

process.env.NODE_ENV = "production";
process.env.MARKETCLAW_SESSION_SECRET = randomBytes(48).toString("base64url");
const root = path.resolve(__dirname, "..");
const suiteId = "suite-synthetic";
const corpId = "corp-synthetic".padEnd(35, "x"); // Reproduce the 218-byte signed formal state with synthetic IDs.
const appOrigin = "https://test.marketclaw.invalid";
let configuredOrigin = appOrigin, identityTenant = "tenant-a";
let db, calls, sessionReply, exchangeCorp, failCommit, failExchange, authorized, redeemed;
const match = (row, where) => Object.entries(where).every(([key, expected]) => {
  if (expected && typeof expected === "object" && !(expected instanceof Date)) {
    return (!expected.in || expected.in.includes(row[key])) && (!expected.gt || row[key] > expected.gt)
      && (!Object.hasOwn(expected, "not") || !match(row, { [key]: expected.not }))
      && (!expected.startsWith || (typeof row[key] === "string" && row[key].startsWith(expected.startsWith)));
  }
  return row[key] === expected;
});
function store(table, key) {
  return {
    findMany: async ({ where }) => db[table].filter(row => match(row, where)),
    findFirst: async ({ where }) => db[table].find(row => match(row, where)) || null,
    findUnique: async ({ where }) => db[table].find(row => match(row, where)) || null,
    findUniqueOrThrow: async ({ where }) => { const row = db[table].find(row => match(row, where)); assert.ok(row); return row; },
    create: async ({ data }) => {
      const row = { createdAt: new Date(), claimedAuthCodeHash: null, claimedAt: null, consumedAt: null, outcome: null, ...data };
      db[table].push(row); return row;
    },
    upsert: async ({ where, create }) => {
      let row = db[table].find(row => match(row, where));
      if (!row) { row = { createdAt: new Date(), ...create }; db[table].push(row); } return row;
    },
    update: async ({ where, data }) => {
      if (failCommit && data.status === "completed") throw new Error("SYNTHETIC_COMMIT_FAILURE");
      const row = db[table].find(row => match(row, where)); assert.ok(row); Object.assign(row, data); return row;
    },
    updateMany: async ({ where, data }) => {
      const rows = db[table].filter(row => match(row, where)); rows.forEach(row => Object.assign(row, data)); return { count: rows.length };
    }
  };
}
const forbiddenWrite = async () => { throw new Error("UNEXPECTED_BUSINESS_DATA_WRITE"); };
const authorizationStore = {
  findUnique: async ({ where }) => db.authorizations.find(row => match(row, where.suiteId_corpId)) || null,
  findMany: async ({ where, take }) => db.authorizations.filter(row => match(row, where)).slice(0, take),
  update: async ({ where, data }) => {
    const row = db.authorizations.find(row => match(row, where.suiteId_corpId)); assert.ok(row); Object.assign(row, data); return row;
  },
  updateMany: async ({ where, data }) => {
    const rows = db.authorizations.filter(row => match(row, where)); rows.forEach(row => Object.assign(row, data)); return { count: rows.length };
  },
  create: forbiddenWrite
};
const prisma = {
  wecomSuiteCredential: { findUnique: async () => ({ suiteTicketCiphertext: "encrypted-ticket" }) },
  wecomAuthorization: authorizationStore,
  wecomAuthorizationAttempt: store("attempts"),
  wecomAuthorizationNotification: store("notifications"),
  wecomTenantBindingIntent: store("intents"),
  enterprise: { findUnique: async ({ where }) => db.enterprises.find(row => row.id === where.id), create: forbiddenWrite },
  user: { create: forbiddenWrite }, wecomEmployeeBinding: { create: forbiddenWrite },
  businessPack: { create: forbiddenWrite, findFirst: async () => ({ id: "existing-pack" }) },
  $queryRaw: async () => [],
  $transaction: async callback => {
    const before = structuredClone(db);
    try { return await callback(prisma); } catch (error) { db = before; throw error; }
  }
};
class AuthenticationRequiredError extends Error {}
const overrides = {
  "@/lib/prisma": { prisma },
  "@/lib/wecom/configuration": { configuredSuiteId: () => suiteId, thirdPartyConfiguration: () => ({ suiteId, suiteSecret: "synthetic", appOrigin: configuredOrigin }) },
  "@/lib/wecom/secret-store": { encryptWecomCredential: value => `encrypted:${value}`, decryptWecomCredential: value => value.replace(/^encrypted:/, "") },
  "@/lib/auth-mode": { AuthenticationRequiredError, requirePlatformImpersonationIdentity: async () => {
    if (!authorized) throw new AuthenticationRequiredError();
    return { identitySource: "platform_impersonation", enterpriseId: identityTenant, platformAdminId: "admin-a", impersonationId: "impersonation-a" };
  } }
};
const load = file => loadTypescriptModule(path.join(root, file), overrides);
const provider = load("lib/wecom/provider-client.ts");
const states = load("lib/wecom/browser-state.ts");
const service = load("lib/wecom/authorization-service.ts");
const entry = load("app/api/admin/wecom/connect/route.ts");
const publicEntry = load("app/api/wecom/install/route.ts");
const callback = load("app/api/wecom/install/callback/route.ts");
global.fetch = async (url, options = {}) => {
  const pathname = new URL(url).pathname;
  const body = options.body ? JSON.parse(options.body) : null;
  calls.push({ pathname, body });
  if (pathname.endsWith("get_suite_token")) return Response.json({ suite_access_token: "synthetic-token", expires_in: 7200 });
  if (pathname.endsWith("get_pre_auth_code")) return Response.json({ errcode: 0, pre_auth_code: "synthetic-preauth" });
  if (pathname.endsWith("set_session_info")) return Response.json(sessionReply);
  if (pathname.endsWith("get_permanent_code")) {
    if (redeemed.has(body.auth_code)) return Response.json({ errcode: 40029 });
    if (failExchange) return Response.json({ errcode: 40029 });
    redeemed.add(body.auth_code);
    return Response.json({ errcode: 0, permanent_code: "synthetic-new-code", auth_corp_info: { corpid: exchangeCorp, corp_name: "Synthetic" }, auth_info: { agent: [{ agentid: 1 }] } });
  }
  if (pathname.endsWith("get_auth_info")) return Response.json({ errcode: 0, auth_info: { agent: [{ agentid: 2 }] } });
  throw new Error("UNEXPECTED_PROVIDER_CALL");
};
test.beforeEach(() => {
  db = {
    authorizations: [{ suiteId, corpId, enterpriseId: "tenant-a", permanentCodeCiphertext: "encrypted:old", authorizationStatus: "active", cancelledAt: null }],
    enterprises: [{ id: "tenant-a", enterpriseStatus: "active" }], attempts: [], notifications: [], intents: [],
    customers: Array.from({ length: 3 }, (_, id) => ({ id, enterpriseId: "tenant-a" })),
    knowledge: Array.from({ length: 30 }, (_, id) => ({ id, enterpriseId: "tenant-a" })),
    users: Array.from({ length: 4 }, (_, id) => ({ id, enterpriseId: "tenant-a" })),
    bindings: Array.from({ length: 2 }, (_, id) => ({ id, enterpriseId: "tenant-a" }))
  };
  calls = []; redeemed = new Set(); sessionReply = { errcode: 0 }; exchangeCorp = corpId; failCommit = false; failExchange = false; authorized = true;
  configuredOrigin = appOrigin; identityTenant = "tenant-a";
  provider.clearWecomProviderCaches();
});
const request = suffix => new NextRequest(`${appOrigin}${suffix}`);
async function begin() {
  const response = await entry.GET(request("/api/admin/wecom/connect?auth_type=1"));
  assert.equal(response.status, 302);
  const state = new URL(response.headers.get("location")).searchParams.get("state");
  return { response, state };
}
function callbackRequest(state, cookie = state, code = "synthetic-code") {
  return new NextRequest(`${appOrigin}/api/wecom/install/callback?auth_code=${code}&state=${encodeURIComponent(state)}`, {
    headers: { cookie: `${states.WECOM_INSTALL_STATE_COOKIE}=${cookie}` }
  });
}
const businessData = () => JSON.stringify([db.enterprises, db.customers, db.knowledge, db.users, db.bindings]);

async function beginFormal() {
  const response = await entry.GET(request("/api/admin/wecom/connect?transition=formal&enterpriseId=tenant-b&corpId=forged"));
  assert.equal(response.status, 302);
  const redirectState = new URL(response.headers.get("location")).searchParams.get("state");
  const state = response.cookies.get(states.WECOM_INSTALL_STATE_COOKIE).value;
  return { response, state, redirectState };
}
function historicalTestInstallation() {
  const old = new Date(Date.now() - 86400000);
  Object.assign(db.authorizations[0], { authorizationStatus: "cancelled", cancelledAt: old, authorizedAt: new Date(old.getTime() - 10000) });
  db.enterprises[0].name = "Same synthetic name";
  db.enterprises.push({ id: "empty-tenant", name: "Same synthetic name", enterpriseStatus: "active" });
  db.customers = Array.from({ length: 5 }, (_, id) => ({ id, enterpriseId: "tenant-a" }));
  for (let i = 0; i < 2; i++) db.intents.push({
    stateHash: `historical-${i}`, suiteId, enterpriseId: "tenant-a", outcome: "test_pending",
    createdAt: old, expiresAt: old, consumedAt: null, claimedAuthCodeHash: null, claimedAt: null,
    platformAdminId: "historical-admin", impersonationId: `historical-session-${i}`
  });
  for (let i = 0; i < 4; i++) db.attempts.push({
    authCodeHash: createHash("sha256").update(`historical-code-${i}`).digest("hex"), suiteId, corpId,
    corpName: "Same synthetic name", status: "exchanged", createdAt: new Date(old.getTime() - 1000),
    expiresAt: old, permanentCodeCiphertext: "encrypted:historical", authCodeCiphertext: null
  });
}

test("formal transition revives the original cancelled tenant and retires only its historical test guards atomically", async () => {
  historicalTestInstallation(); addIndependentEnterprise();
  db.intents.push({ stateHash: "other-tenant-guard", suiteId, enterpriseId: "tenant-b", outcome: "test_pending" });
  const before = businessData(), originalGuards = structuredClone(db.intents.slice(0, 2));
  const { state, redirectState, response } = await beginFormal();
  assert.equal(Buffer.byteLength(state), 218);
  assert.ok(/^[A-Za-z0-9]{1,128}$/.test(redirectState) && Buffer.byteLength(redirectState) === 64);
  assert.ok(!response.headers.get("location").includes(state));
  assert.equal(db.intents.at(-1).stateHash, createHash("sha256").update(state).digest("hex"));
  assert.deepEqual(states.verifiedWecomFormalInstallBinding(state), { suiteId, corpId });
  assert.deepEqual(calls.at(-1).body.session_info, { auth_type: 0 });
  assert.match(response.headers.get("set-cookie"), /HttpOnly/);
  assert.equal(db.intents.at(-1).enterpriseId, "tenant-a");
  const result = await callback.GET(callbackRequest(redirectState, state, "fresh-formal"));
  assert.match(result.headers.get("location"), /AUTHORIZED_EXISTING_TENANT/);
  assert.match(result.headers.get("set-cookie"), /Path=\/api\/wecom\/install\/callback/);
  assert.equal(db.authorizations[0].authorizationStatus, "active");
  assert.equal(db.authorizations[0].enterpriseId, "tenant-a");
  assert.equal(db.authorizations[0].cancelledAt, null);
  assert.equal(businessData(), before);
  assert.equal(db.intents[2].outcome, "test_pending");
  for (let i = 0; i < 2; i++) {
    assert.ok(db.intents[i].consumedAt instanceof Date);
    assert.deepEqual(db.intents[i], { ...originalGuards[i], outcome: "test_retired_test_pending", consumedAt: db.intents[i].consumedAt });
  }
  const audit = db.intents.at(-1);
  assert.equal(audit.outcome, "formal_completed"); assert.ok(audit.consumedAt);
  assert.equal(audit.platformAdminId, "admin-a"); assert.equal(audit.impersonationId, "impersonation-a");
  assert.ok(audit.claimedAuthCodeHash);
  const active = structuredClone(db.authorizations);
  for (let i = 0; i < 4; i++) await assert.rejects(notify(`historical-code-${i}`), /SUPERSEDED/);
  assert.deepEqual(db.authorizations, active);
  assert.equal(calls.filter(call => call.pathname.endsWith("get_permanent_code")).length, 1);
  await assert.rejects(service.installAuthorization("fresh-formal", { tenantBindingState: state }), /STATE_USED/);
  const replay = await callback.GET(callbackRequest(redirectState, state, "replayed-formal"));
  assert.match(replay.headers.get("location"), /INVALID_BINDING_STATE/);
  assert.equal(calls.filter(call => call.pathname.endsWith("get_permanent_code")).length, 1);
  exchangeCorp = "corp-b";
  await assert.rejects(notify("other-tenant-code"), /BROWSER_AUTHORIZATION_REQUIRED/);
});

test("formal entry rejects unauthorized, ambiguous, missing and cross-tenant targets before any provider call", async () => {
  authorized = false;
  assert.equal((await entry.GET(request("/api/admin/wecom/connect?transition=formal"))).status, 401);
  authorized = true; identityTenant = "unknown";
  assert.equal((await entry.GET(request("/api/admin/wecom/connect?transition=formal&enterpriseId=tenant-a"))).status, 503);
  identityTenant = "tenant-a";
  db.authorizations.push({ ...db.authorizations[0], corpId: "ambiguous" });
  assert.equal((await entry.GET(request("/api/admin/wecom/connect?transition=formal"))).status, 503);
  assert.equal((await entry.GET(request("/api/admin/wecom/connect?transition=formal&auth_type=1"))).status, 503);
  assert.equal(calls.length, 0); assert.equal(db.intents.length, 0);
});

test("formal session requires explicit Tencent success before saving an intent", async () => {
  for (const reply of [{ errcode: 48002 }, {}, { errcode: "0" }]) {
    sessionReply = reply;
    const response = await entry.GET(request("/api/admin/wecom/connect?transition=formal"));
    assert.equal(response.status, 503); assert.equal(response.headers.get("location"), null);
    assert.equal(response.headers.get("set-cookie"), null); assert.equal(db.intents.length, 0);
  }
});

test("formal state requires correct cookie/signature, lifetime and Suite; wrong Corp cannot change the original binding", async () => {
  historicalTestInstallation();
  const { state, redirectState } = await beginFormal(), before = structuredClone(db.authorizations);
  const expired = states.createWecomFormalInstallState({ suiteId, corpId }, Date.now() - 601000);
  const forged = state.slice(0, -1) + (state.endsWith("a") ? "b" : "a");
  const changed = (redirectState[0] === "a" ? "b" : "a") + redirectState.slice(1);
  const duplicate = callbackRequest(redirectState, state);
  duplicate.nextUrl.searchParams.append("state", "second");
  for (const req of [
    callbackRequest(redirectState, ""), callbackRequest("", state), callbackRequest(state, state),
    callbackRequest(redirectState, redirectState), callbackRequest(changed, state), duplicate,
    callbackRequest(redirectState + "_", state), callbackRequest("a".repeat(129), state),
    callbackRequest(states.wecomFormalRedirectState(expired), expired),
    callbackRequest(states.wecomFormalRedirectState(forged), forged)
  ]) {
    assert.match((await callback.GET(req)).headers.get("location"), /INVALID_INSTALL/);
  }
  assert.equal(db.intents.at(-1).claimedAuthCodeHash, null);
  const wrongSuite = states.createWecomFormalInstallState({ suiteId: "other", corpId });
  await assert.rejects(service.installAuthorization("wrong-suite-formal", { tenantBindingState: wrongSuite }), /STATE_INVALID/);
  assert.equal(calls.filter(call => call.pathname.endsWith("get_permanent_code")).length, 0);
  exchangeCorp = "wrong-corp";
  await assert.rejects(service.installAuthorization("wrong-corp-formal", { tenantBindingState: state }), /TARGET_MISMATCH/);
  assert.deepEqual(db.authorizations, before); assert.equal(db.intents[0].outcome, "test_pending");
});

test("formal redirects cannot be paired with a different session or another tenant's cookie", async () => {
  historicalTestInstallation(); addIndependentEnterprise();
  const first = await beginFormal(), next = await beginFormal();
  identityTenant = "tenant-b";
  const other = await beginFormal();
  const before = structuredClone(db);
  assert.ok(first.redirectState !== next.redirectState);
  for (const [source, session] of [[first, next], [first, other], [other, first]]) {
    const result = await callback.GET(callbackRequest(source.redirectState, session.state));
    assert.match(result.headers.get("location"), /INVALID_INSTALL/);
  }
  assert.equal(calls.filter(call => call.pathname.endsWith("get_permanent_code")).length, 0);
  assert.deepEqual(db, before);
});

test("formal conversion refuses old staged codes even with a newly signed browser state", async () => {
  historicalTestInstallation(); const before = structuredClone(db.authorizations);
  const { state } = await beginFormal();
  await assert.rejects(service.installAuthorization("historical-code-0", { tenantBindingState: state }), /SUPERSEDED/);
  assert.deepEqual(db.authorizations, before); assert.equal(db.intents[0].outcome, "test_pending");
  assert.equal(calls.filter(call => call.pathname.endsWith("get_permanent_code")).length, 0);
});

test("a repeated cancellation receipt blocks formal completion even when cancelledAt is historical", async () => {
  historicalTestInstallation(); const before = structuredClone(db.authorizations), old = structuredClone(db.intents);
  const { state } = await beginFormal();
  db.notifications.push({ suiteId, corpId, eventType: "cancel_auth", providerEventAt: new Date(Math.floor(Date.now() / 1000) * 1000) });
  await assert.rejects(service.installAuthorization("cancelled-again-formal", { tenantBindingState: state }), /AUTHORIZATION_CANCELLED/);
  assert.deepEqual(db.authorizations, before); assert.deepEqual(db.intents.slice(0, 2), old);
});

test("formal exchange or commit failure preserves original protections and business data; retry needs a fresh session/code", async () => {
  historicalTestInstallation(); const before = structuredClone(db.authorizations), business = businessData();
  const first = await beginFormal(); failExchange = true;
  await assert.rejects(service.installAuthorization("formal-exchange-failed", { tenantBindingState: first.state }), /EXCHANGE_FAILED/);
  assert.deepEqual(db.authorizations, before);
  failExchange = false; failCommit = true; const second = await beginFormal();
  await assert.rejects(service.installAuthorization("formal-commit-failed", { tenantBindingState: second.state }), /COMMIT_FAILED/);
  assert.deepEqual(db.authorizations, before); assert.equal(businessData(), business);
  assert.equal(db.intents[0].outcome, "test_pending"); assert.equal(db.intents[1].outcome, "test_pending");
  failCommit = false;
  await assert.rejects(notify("formal-commit-failed"), /BROWSER_AUTHORIZATION_REQUIRED/);
  await assert.rejects(service.installAuthorization("formal-commit-failed", { tenantBindingState: second.state }), /STATE_USED/);
  const third = await beginFormal();
  await service.installAuthorization("formal-new-attempt", { tenantBindingState: third.state });
  assert.equal(db.intents[0].outcome, "test_retired_test_pending"); assert.equal(businessData(), business);
});

test("formal callback finishing after intent expiry cannot retire guards", async () => {
  historicalTestInstallation(); const { state } = await beginFormal();
  const fetcher = global.fetch;
  global.fetch = async (...args) => {
    const response = await fetcher(...args);
    if (new URL(args[0]).pathname.endsWith("get_permanent_code")) db.intents.at(-1).expiresAt = new Date(Date.now() - 1);
    return response;
  };
  try { await assert.rejects(service.installAuthorization("formal-slow", { tenantBindingState: state }), /STATE_EXPIRED/); }
  finally { global.fetch = fetcher; }
  assert.equal(db.intents[0].outcome, "test_pending"); assert.equal(db.authorizations[0].authorizationStatus, "cancelled");
});

test("retired test state and a newer test intent cannot silently replace formal authorization", async () => {
  const oldTest = await begin(); const formal = await beginFormal();
  await service.installAuthorization("formal-replaces-test", { tenantBindingState: formal.state });
  await assert.rejects(service.installAuthorization("retired-test-code", { tenantBindingState: oldTest.state }), /STATE_USED/);
  const next = await beginFormal(); await begin();
  db.intents.at(-1).createdAt = new Date(db.intents.at(-2).createdAt.getTime() + 1);
  const before = structuredClone(db.authorizations);
  await assert.rejects(service.installAuthorization("stale-formal", { tenantBindingState: next.state }), /STATE_USED/);
  assert.deepEqual(db.authorizations, before); assert.equal(db.intents.at(-1).outcome, "test_pending");
});

test("formal conversion does not allow a later plain tenant-install to bypass remaining test protection", async () => {
  historicalTestInstallation();
  const response = await entry.GET(request("/api/admin/wecom/connect"));
  const state = new URL(response.headers.get("location")).searchParams.get("state");
  await assert.rejects(service.installAuthorization("plain-tenant-code", { tenantBindingState: state }), /BROWSER_AUTHORIZATION_REQUIRED/);
  assert.equal(db.authorizations[0].authorizationStatus, "cancelled");
});

test("an old pending code is rejected before redemption and a changed authorization mapping cannot retire guards", async () => {
  historicalTestInstallation(); const first = await beginFormal();
  db.attempts[0].status = "pending"; db.attempts[0].expiresAt = new Date(Date.now() + 100000);
  await assert.rejects(service.installAuthorization("historical-code-0", { tenantBindingState: first.state }), /SUPERSEDED/);
  assert.equal(calls.filter(call => call.pathname.endsWith("get_permanent_code")).length, 0);
  const second = await beginFormal();
  db.authorizations.push({ ...db.authorizations[0], corpId: "parallel-corp" });
  await assert.rejects(service.installAuthorization("ambiguous-at-commit", { tenantBindingState: second.state }), /TARGET_MISMATCH/);
  assert.equal(db.intents[0].outcome, "test_pending"); assert.equal(db.authorizations[0].authorizationStatus, "cancelled");
});

test("notification-first formal conversion shares one exchange and a subsequent fresh authorization remains possible", async () => {
  historicalTestInstallation(); const { state } = await beginFormal();
  await assert.rejects(notify("notification-first-formal"), /BROWSER_AUTHORIZATION_REQUIRED/);
  await service.installAuthorization("notification-first-formal", { tenantBindingState: state });
  await notify("notification-first-formal");
  assert.equal(calls.filter(call => call.pathname.endsWith("get_permanent_code")).length, 1);
  await new Promise(resolve => setTimeout(resolve, 5));
  await notify("later-formal-reauthorization");
  const latest = db.authorizations[0].lastAuthCodeHash;
  await assert.rejects(notify("notification-first-formal"), /SUPERSEDED/);
  assert.equal(db.authorizations[0].lastAuthCodeHash, latest);
  assert.equal(db.authorizations[0].authorizationStatus, "active");
});

test("expiry and claim races cannot restore a concurrently retired test marker", async () => {
  const intents = load("lib/wecom/tenant-binding-intent.ts");
  const updateMany = prisma.wecomTenantBindingIntent.updateMany;
  for (const expired of [true, false]) {
    const { state } = await begin(); const row = db.intents.at(-1);
    if (expired) row.expiresAt = new Date(Date.now() - 1);
    prisma.wecomTenantBindingIntent.updateMany = async input => {
      row.outcome = "test_retired_test_pending";
      return updateMany(input);
    };
    try { await assert.rejects(intents.claimWecomTenantBindingIntent(state, "synthetic-hash"), /STATE_EXPIRED|STATE_USED/); }
    finally { prisma.wecomTenantBindingIntent.updateMany = updateMany; }
    assert.equal(row.outcome, "test_retired_test_pending"); assert.equal(row.claimedAuthCodeHash, null);
  }
});

test("a waiting test callback re-reads retirement after acquiring the corporate lock", async () => {
  const { state } = await begin(); const query = prisma.$queryRaw;
  prisma.$queryRaw = async strings => {
    if (strings.join("").includes("pg_advisory_xact_lock")) db.intents[0].outcome = "test_retired_test_pending";
    return [];
  };
  try { await assert.rejects(service.installAuthorization("waiting-test", { tenantBindingState: state }), /STATE_USED/); }
  finally { prisma.$queryRaw = query; }
  assert.equal(db.authorizations[0].permanentCodeCiphertext, "encrypted:old");
});

test("repeated formal renewal preserves original audit outcomes and old-version test-prefix protection", async () => {
  historicalTestInstallation();
  const first = await beginFormal();
  await service.installAuthorization("first-formal", { tenantBindingState: first.state });
  const guards = structuredClone(db.intents.slice(0, 2));
  await new Promise(resolve => setTimeout(resolve, 5));
  const second = await beginFormal();
  await service.installAuthorization("second-formal", { tenantBindingState: second.state });
  assert.deepEqual(db.intents.slice(0, 2), guards);
  assert.ok(guards.every(row => row.consumedAt)); // Old test-state claim logic also rejects these states.
  // This is the previous release's exact guard predicate, not a live rollback rehearsal.
  assert.ok(await prisma.wecomTenantBindingIntent.findFirst({ where: {
    suiteId, enterpriseId: "tenant-a", outcome: { startsWith: "test_" }
  } }));
  assert.equal(db.authorizations[0].authorizationStatus, "active");
});

test("test browser entry sets official session mode before redirect and pairs host-only secure cookie", async () => {
  const redirect = await publicEntry.GET(request("/api/wecom/install?auth_type=1"));
  assert.equal(redirect.headers.get("location"), `${appOrigin}/api/admin/wecom/connect?auth_type=1`);
  assert.equal(calls.length, 0);
  const { response, state } = await begin();
  assert.deepEqual(calls.at(-1).body, { pre_auth_code: "synthetic-preauth", session_info: { auth_type: 1 } });
  const cookie = response.headers.get("set-cookie");
  for (const part of [state, "Path=/api/wecom/install/callback", "Max-Age=600", "Secure", "HttpOnly", "SameSite=lax"]) assert.ok(cookie.includes(part));
  assert.doesNotMatch(cookie, /Domain=/i);
  assert.deepEqual(states.verifiedWecomTestInstallBinding(state), { suiteId, corpId });
});
test("nonzero or missing session acknowledgement stops before intent, cookie and redirect", async () => {
  for (const reply of [{ errcode: 48002 }, {}, { errcode: "0" }]) {
    sessionReply = reply;
    const result = await entry.GET(request("/api/admin/wecom/connect?auth_type=1"));
    assert.equal(result.status, 503); assert.equal(result.headers.get("location"), null);
    assert.equal(result.headers.get("set-cookie"), null); assert.equal(db.intents.length, 0);
  }
});
test("formal entries retain their existing mode, while unsupported modes and unauthorized test entry stop", async () => {
  assert.equal((await entry.GET(request("/api/admin/wecom/connect"))).status, 302);
  assert.equal((await publicEntry.GET(request("/api/wecom/install"))).status, 302);
  assert.equal((await entry.GET(request("/api/admin/wecom/connect?auth_type=0"))).status, 302);
  assert.equal((await publicEntry.GET(request("/api/wecom/install?auth_type=0"))).status, 302);
  assert.ok(!calls.some(call => call.pathname.endsWith("set_session_info")));
  assert.equal((await entry.GET(request("/api/admin/wecom/connect?auth_type=2"))).status, 503);
  authorized = false;
  assert.equal((await entry.GET(request("/api/admin/wecom/connect?auth_type=1"))).status, 401);
});
test("absent/ambiguous active installation cannot start test reauthorization", async () => {
  db.authorizations.push({ ...db.authorizations[0], corpId: "another" });
  assert.equal((await entry.GET(request("/api/admin/wecom/connect?auth_type=1"))).status, 503);
  db.authorizations = [];
  assert.equal((await entry.GET(request("/api/admin/wecom/connect?auth_type=1"))).status, 503);
  assert.equal(calls.length, 0);
});

test("internal proxy origin and forged headers cannot select callback or enterprise", async () => {
  for (const base of [appOrigin, "http://localhost:3000", "https://localhost:3000", "https://attacker.invalid"]) {
    const response = await entry.GET(new NextRequest(`${base}/api/admin/wecom/connect?auth_type=1&enterpriseId=tenant-b&corpId=corp-b`, {
      headers: { host: "attacker.invalid", "x-forwarded-host": "attacker.invalid", "x-forwarded-proto": "http", origin: "https://attacker.invalid" }
    }));
    assert.equal(response.status, 302);
    const url = new URL(response.headers.get("location"));
    assert.equal(url.origin, "https://open.work.weixin.qq.com");
    assert.equal(url.searchParams.get("redirect_uri"), `${appOrigin}/api/wecom/install/callback`);
    const state = url.searchParams.get("state");
    assert.ok(state.startsWith("test_install."));
    assert.deepEqual(states.verifiedWecomTestInstallBinding(state), { suiteId, corpId });
    assert.equal(db.intents.at(-1).outcome, "test_pending");
    assert.equal(db.intents.at(-1).enterpriseId, "tenant-a");
    // A cookie from a direct/other host is not available at the configured callback.
    assert.match((await callback.GET(callbackRequest(state, ""))).headers.get("location"), /INVALID_INSTALL/);
  }
  assert.equal(db.attempts.length, 0);
});

test("forged headers cannot grant platform identity or access another enterprise installation", async () => {
  const req = new NextRequest("http://localhost:3000/api/admin/wecom/connect?auth_type=1&enterpriseId=tenant-a", {
    headers: { host: "test.marketclaw.invalid", "x-forwarded-host": "test.marketclaw.invalid", "x-forwarded-proto": "https" }
  });
  authorized = false;
  assert.equal((await entry.GET(req)).status, 401);
  authorized = true; identityTenant = "tenant-b";
  assert.equal((await entry.GET(req)).status, 503);
  assert.equal(calls.length, 0); assert.equal(db.intents.length, 0);
});

test("production callback configuration rejects HTTP, local/IP hosts and URL decorations before provider calls", async () => {
  for (const origin of ["http://test.marketclaw.invalid", "https://localhost", "https://127.0.0.1", "https://[::1]", "https://app.local", "https://app.internal", "https://u:p@test.marketclaw.invalid", `${appOrigin}/path`, `${appOrigin}?x=1`]) {
    configuredOrigin = origin;
    assert.equal((await entry.GET(request("/api/admin/wecom/connect?auth_type=1"))).status, 503);
  }
  assert.equal(calls.length, 0); assert.equal(db.intents.length, 0);
});

test("entry diagnostics expose only phase, safe code and completion booleans", async () => {
  const previous = console.error, logs = []; console.error = (...args) => logs.push(args);
  try {
    sessionReply = { errcode: 48002, errmsg: "synthetic-secret-must-not-be-logged" };
    assert.equal((await entry.GET(request("/api/admin/wecom/connect?auth_type=1"))).status, 503);
    assert.deepEqual(logs, [["wecom_connect_failure", { stage: "test_session", errorCode: "WECOM_48002", originValidated: true, testSessionConfigured: false, bindingIntentCreated: false }]]);
    assert.doesNotMatch(JSON.stringify(logs), /synthetic|pre_auth_code|state|cookie|token|secret/i);
  } finally { console.error = previous; }
});
test("wrong, tampered, expired and missing cookie states fail before exchange", async () => {
  const { state } = await begin();
  const expired = states.createWecomTestInstallState({ suiteId, corpId }, Date.now() - 601000);
  for (const req of [callbackRequest(state, "wrong"), callbackRequest(`${state}x`), callbackRequest(expired), callbackRequest(state, "")]) {
    assert.match((await callback.GET(req)).headers.get("location"), /INVALID_INSTALL/);
  }
  assert.equal(db.attempts.length, 0);
  assert.ok(!calls.some(call => call.pathname.endsWith("get_permanent_code")));
});
test("same suite/corp updates in place, clears the exact cookie path, preserves business data and rejects replay", async () => {
  const before = businessData();
  const { state } = await begin();
  const result = await callback.GET(callbackRequest(state));
  assert.match(result.headers.get("location"), /AUTHORIZED_EXISTING_TENANT/);
  assert.match(result.headers.get("set-cookie"), /Path=\/api\/wecom\/install\/callback/);
  assert.match(result.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal(db.authorizations.length, 1);
  assert.equal(db.authorizations[0].permanentCodeCiphertext, "encrypted:synthetic-new-code");
  assert.equal(db.authorizations[0].enterpriseId, "tenant-a"); assert.equal(businessData(), before);
  await assert.rejects(service.installAuthorization("synthetic-code", { tenantBindingState: state }), /STATE_USED/);
  assert.equal(calls.filter(call => call.pathname.endsWith("get_permanent_code")).length, 1);
});
test("wrong corp, wrong suite and changed tenant binding cannot overwrite or create authorization", async () => {
  const { state } = await begin(); const before = structuredClone(db.authorizations);
  exchangeCorp = "other-corp";
  await assert.rejects(service.installAuthorization("wrong-corp", { tenantBindingState: state }), /TARGET_MISMATCH/);
  assert.deepEqual(db.authorizations, before); assert.equal(db.enterprises.length, 1);
  const wrongSuite = states.createWecomTestInstallState({ suiteId: "other-suite", corpId });
  await assert.rejects(service.installAuthorization("wrong-suite", { tenantBindingState: wrongSuite }), /STATE_INVALID/);
  const next = await begin(); exchangeCorp = corpId;
  db.authorizations[0].enterpriseId = "other-tenant";
  await assert.rejects(service.installAuthorization("changed-binding", { tenantBindingState: next.state }), /TARGET_MISMATCH/);
  assert.equal(db.authorizations[0].permanentCodeCiphertext, "encrypted:old");
});
test("exchange failure and transaction failure preserve the valid old authorization", async () => {
  const before = structuredClone(db.authorizations); const businessBefore = businessData();
  const first = await begin(); failExchange = true;
  await assert.rejects(service.installAuthorization("exchange-failure", { tenantBindingState: first.state }), /EXCHANGE_FAILED/);
  assert.deepEqual(db.authorizations, before);
  const second = await begin(); failExchange = false; failCommit = true;
  await assert.rejects(service.installAuthorization("commit-failure", { tenantBindingState: second.state }), /COMMIT_FAILED/);
  assert.deepEqual(db.authorizations, before); assert.equal(businessData(), businessBefore);
  failCommit = false;
  await assert.rejects(notify("commit-failure"), /BROWSER_AUTHORIZATION_REQUIRED/);
  assert.deepEqual(db.authorizations, before);
});

test("expired server intent and concurrent state claims cannot exchange twice", async () => {
  const expired = await begin();
  db.intents[0].expiresAt = new Date(Date.now() - 1);
  await assert.rejects(service.installAuthorization("expired-intent", { tenantBindingState: expired.state }), /STATE_EXPIRED/);
  const next = await begin();
  const results = await Promise.allSettled([
    service.installAuthorization("concurrent", { tenantBindingState: next.state }),
    service.installAuthorization("concurrent", { tenantBindingState: next.state })
  ]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(results.filter(result => result.status === "rejected" && /STATE_USED/.test(result.reason.message)).length, 1);
  assert.equal(calls.filter(call => call.pathname.endsWith("get_permanent_code")).length, 1);
});

const notify = code => service.handleWecomInstruction(`<xml><SuiteId>${suiteId}</SuiteId><InfoType>create_auth</InfoType><AuthCode>${code}</AuthCode></xml>`);
function addIndependentEnterprise() {
  db.enterprises.push({ id: "tenant-b", enterpriseStatus: "active" });
  db.authorizations.push({ suiteId, corpId: "corp-b", enterpriseId: "tenant-b", permanentCodeCiphertext: "encrypted:b-old", authorizationStatus: "active", cancelledAt: null });
}
test("independent market authorization for another enterprise remains legitimate", async () => {
  await begin(); addIndependentEnterprise(); exchangeCorp = "corp-b";
  await notify("independent-market-code");
  assert.equal(db.authorizations[1].permanentCodeCiphertext, "encrypted:synthetic-new-code");
  assert.equal(db.authorizations[0].permanentCodeCiphertext, "encrypted:old");
  await notify("independent-market-code");
  assert.equal(calls.filter(call => call.pathname.endsWith("get_permanent_code")).length, 1);
});
test("unrelated notification cannot renew the protected installation; verified browser still can", async () => {
  const { state } = await begin();
  await assert.rejects(notify("unrelated-code"), /BROWSER_AUTHORIZATION_REQUIRED/);
  assert.equal(db.authorizations[0].permanentCodeCiphertext, "encrypted:old");
  const result = await callback.GET(callbackRequest(state, state, "website-code"));
  assert.match(result.headers.get("location"), /AUTHORIZED_EXISTING_TENANT/);
  db.authorizations[0].permanentCodeCiphertext = "encrypted:newer-valid-code";
  await assert.rejects(notify("unrelated-code"), /BROWSER_AUTHORIZATION_REQUIRED/);
  assert.equal(db.authorizations[0].permanentCodeCiphertext, "encrypted:newer-valid-code");
  assert.equal(calls.filter(call => call.pathname.endsWith("get_permanent_code")).length, 2);
});
test("rejected browser result cannot commit through another entry (fault injection, not claimed Tencent delivery)", async () => {
  const { state } = await begin(); addIndependentEnterprise(); exchangeCorp = "corp-b";
  await assert.rejects(service.installAuthorization("rejected-code", { tenantBindingState: state }), /TARGET_MISMATCH/);
  await assert.rejects(notify("rejected-code"), /BROWSER_AUTHORIZATION_REQUIRED/);
  assert.equal(db.authorizations[1].permanentCodeCiphertext, "encrypted:b-old");
  assert.equal(calls.filter(call => call.pathname.endsWith("get_permanent_code")).length, 1);
});
test("notification-first cannot write protected credentials; later verified browser commits staged result once", async () => {
  const { state } = await begin(); const before = businessData();
  await assert.rejects(notify("same-code"), /BROWSER_AUTHORIZATION_REQUIRED/);
  assert.equal(db.authorizations[0].permanentCodeCiphertext, "encrypted:old");
  await service.installAuthorization("same-code", { tenantBindingState: state });
  await notify("same-code");
  await assert.rejects(service.installAuthorization("same-code", { tenantBindingState: state }), /STATE_USED/);
  assert.equal(calls.filter(call => call.pathname.endsWith("get_permanent_code")).length, 1);
  assert.equal(businessData(), before);
});
test("expired/completed browser session does not lift notification protection", async () => {
  const { state } = await begin(); db.intents[0].expiresAt = new Date(Date.now() - 1);
  await assert.rejects(service.installAuthorization("expired", { tenantBindingState: state }), /STATE_EXPIRED/);
  await assert.rejects(notify("delayed"), /BROWSER_AUTHORIZATION_REQUIRED/);
  assert.equal(db.authorizations[0].permanentCodeCiphertext, "encrypted:old");
});
test("exchange finishing after session expiry cannot commit", async () => {
  const { state } = await begin();
  const fetcher = global.fetch;
  global.fetch = async (...args) => {
    const response = await fetcher(...args);
    if (new URL(args[0]).pathname.endsWith("get_permanent_code")) db.intents[0].expiresAt = new Date(Date.now() - 1);
    return response;
  };
  try { await assert.rejects(service.installAuthorization("slow-exchange", { tenantBindingState: state }), /STATE_EXPIRED/); }
  finally { global.fetch = fetcher; }
  assert.equal(db.authorizations[0].permanentCodeCiphertext, "encrypted:old");
});
test("provider rejects a second redemption and wrong suite cannot reach exchange; change_auth remains independent", async () => {
  await provider.exchangePermanentCode("one-use");
  await assert.rejects(provider.exchangePermanentCode("one-use"), error => error.code === "WECOM_40029");
  const before = calls.length;
  await assert.rejects(service.handleWecomInstruction("<xml><SuiteId>wrong</SuiteId><InfoType>create_auth</InfoType><AuthCode>other</AuthCode></xml>"), /SUITE_MISMATCH/);
  assert.equal(calls.length, before);
  await begin();
  await service.handleWecomInstruction(`<xml><SuiteId>${suiteId}</SuiteId><InfoType>change_auth</InfoType><AuthCorpId>${corpId}</AuthCorpId></xml>`);
  assert.equal(db.authorizations[0].agentId, "2");
  assert.equal(db.authorizations[0].permanentCodeCiphertext, "encrypted:old");
});

