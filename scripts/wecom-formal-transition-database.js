const assert = require("node:assert/strict");
const { randomBytes, createHash } = require("node:crypto");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

// Dedicated, disposable PostgreSQL only. Never load .env or provider credentials.
assert.notEqual(process.env.NODE_ENV, "production");
const target = new URL(process.env.DATABASE_URL || "");
assert.ok(target.hostname === "127.0.0.1" && /^\/marketclaw_formal_test(?:_[a-z0-9]+)?$/.test(target.pathname));
const { PrismaClient } = process.env.MARKETCLAW_PRISMA_CLIENT_PATH
  ? require(path.resolve(process.env.MARKETCLAW_PRISMA_CLIENT_PATH)) : require("@prisma/client");
const root = path.resolve(__dirname, "..");
const hash = value => createHash("sha256").update(value).digest("hex");
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const safeCode = error => /^(P\d{4}|WECOM_[A-Z0-9_]+|ERR_ASSERTION)$/.test(error.code || error.message)
  ? error.code || error.message : error.name || "TEST_FAILED";
async function until(read, predicate, label) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) { const value = await read(); if (predicate(value)) return value; await pause(25); }
  throw new Error(label);
}
async function bounded(promise, ms = 15000) {
  let timer; try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("TEST_TIMEOUT")), ms); })]); }
  finally { clearTimeout(timer); }
}
function runtime(db, provider, identity) {
  delete require.cache[require.resolve("./typescript-module-loader")];
  const { loadTypescriptModule } = require("./typescript-module-loader");
  const overrides = { "@/lib/prisma": { prisma: db }, "@/lib/wecom/provider-client": provider };
  if (identity) overrides["@/lib/auth-mode"] = { requirePlatformImpersonationIdentity: async () => identity };
  const load = file => loadTypescriptModule(path.join(root, file), overrides);
  return { load, service: load("lib/wecom/authorization-service.ts"), intents: load("lib/wecom/tenant-binding-intent.ts"),
    states: load("lib/wecom/browser-state.ts"), secrets: load("lib/wecom/secret-store.ts"),
    notifications: load("lib/wecom/authorization-notifications.ts") };
}
globalThis.fetch = async () => { throw new Error("PROVIDER_NETWORK_FORBIDDEN"); };
function message(suiteId, type, value, seconds) {
  return `<xml><SuiteId>${suiteId}</SuiteId><InfoType>${type}</InfoType><TimeStamp>${seconds}</TimeStamp>`
    + (type === "create_auth" ? `<AuthCode>${value}</AuthCode>` : `<AuthCorpId>${value}</AuthCorpId>`) + "</xml>";
}

async function worker() {
  const input = JSON.parse(process.env.MARKETCLAW_FORMAL_WORKER);
  const db = new PrismaClient();
  const provider = { clearWecomProviderCaches() {}, async exchangePermanentCode(code) {
    assert.equal(code, input.code);
    fs.appendFileSync(input.counterFile, "exchange\n");
    return { corpId: input.corpId, corpName: "Same synthetic company", permanentCode: `synthetic-${hash(code)}`, agentId: "1", authUserId: null };
  } };
  try {
    const app = runtime(db, provider);
    const result = input.mode === "accept"
      ? await app.service.acceptWecomAuthorizationNotification(message(process.env.WECOM_SUITE_ID, "create_auth", input.code, input.second))
      : await app.notifications.processWecomAuthorizationNotifications({ limit: 20 });
    process.send?.({ ok: true, result });
  } finally { await db.$disconnect(); }
}

async function main() {
  const runId = randomBytes(8).toString("hex"), suiteId = `formal-db-${runId}`;
  Object.assign(process.env, { WECOM_SUITE_ID: suiteId, WECOM_SUITE_SECRET: randomBytes(32).toString("base64url"),
    WECOM_CREDENTIAL_ENCRYPTION_KEY: randomBytes(32).toString("base64"), MARKETCLAW_SESSION_SECRET: randomBytes(48).toString("base64url"),
    WECOM_APP_ORIGIN: "https://formal-database.invalid" });
  const db = new PrismaClient(), peer = new PrismaClient();
  const calls = new Map(), responses = new Map(), checks = {}, failures = [], children = new Set();
  const provider = { clearWecomProviderCaches() {}, async exchangePermanentCode(code) {
    assert.ok(responses.has(code)); calls.set(code, (calls.get(code) || 0) + 1);
    assert.equal(calls.get(code), 1, "one provider exchange per synthetic code");
    const result = responses.get(code); return typeof result === "function" ? result() : result;
  } };
  const first = runtime(db, provider), second = runtime(peer, provider);
  const adminId = `formal-admin-${runId}`;
  const create = (code, second = Math.floor(Date.now() / 1000)) => message(suiteId, "create_auth", code, second);
  const cancel = (corp, second = Math.floor(Date.now() / 1000)) => message(suiteId, "cancel_auth", corp, second);
  const auth = corpId => db.wecomAuthorization.findUniqueOrThrow({ where: { suiteId_corpId: { suiteId, corpId } } });
  const guards = enterpriseId => db.wecomTenantBindingIntent.findMany({ where: { suiteId, enterpriseId, stateHash: { startsWith: "history-" } }, orderBy: { stateHash: "asc" } });
  async function business(fixture) {
    const { enterpriseId } = fixture;
    return { enterprise: await db.enterprise.findUnique({ where: { id: enterpriseId } }),
      users: await db.user.findMany({ where: { enterpriseId }, orderBy: { id: "asc" } }),
      bindings: await db.wecomEmployeeBinding.findMany({ where: { enterpriseId }, orderBy: { userId: "asc" } }),
      customers: await db.customer.findMany({ where: { enterpriseId }, orderBy: { id: "asc" } }) };
  }
  async function fixture(label, status = "cancelled") {
    const enterpriseId = `formal-${runId}-${label}`, corpId = `corp-${runId}-${label}`, impersonationId = `imp-${runId}-${label}`;
    await db.enterprise.create({ data: { id: enterpriseId, name: "Same synthetic company" } });
    await db.platformImpersonationSession.create({ data: { id: impersonationId, enterpriseId, platformAdminId: adminId } });
    await db.wecomAuthorization.create({ data: { suiteId, corpId, enterpriseId, authorizationStatus: status,
      authorizedAt: new Date(Date.now() - 120000), cancelledAt: status === "cancelled" ? new Date(Date.now() - 60000) : null,
      permanentCodeCiphertext: first.secrets.encryptWecomCredential("synthetic-old"), agentId: "1" } });
    for (let i = 0; i < 2; i++) {
      const userId = `user-${runId}-${label}-${i}`;
      await db.user.create({ data: { id: userId, enterpriseId, name: `Synthetic ${i}`, email: `${userId}@test.invalid`, role: i ? "sales" : "admin" } });
      await db.wecomEmployeeBinding.create({ data: { suiteId, corpId, enterpriseId, userId, wecomUserId: `member-${i}` } });
      await db.wecomTenantBindingIntent.create({ data: { stateHash: `history-${runId}-${label}-${i}`, suiteId, enterpriseId,
        platformAdminId: adminId, impersonationId, outcome: "test_pending", createdAt: new Date(Date.now() - 120000), expiresAt: new Date(Date.now() - 60000) } });
    }
    const pack = await db.businessPack.create({ data: { id: `pack-${runId}-${label}`, enterpriseId, name: "Synthetic pack", enabled: true } });
    await db.customer.create({ data: { enterpriseId, businessPackId: pack.id, name: "Synthetic customer", contact: "Synthetic", stage: "follow-up", coreNeed: "retain", obstacle: "retain",
      stakeholderRead: "retain", lastCommunication: "retain", risk: "retain", opportunity: "retain", nextAction: "retain" } });
    return { enterpriseId, corpId, impersonationId };
  }
  async function begin(f, app = first) {
    const state = app.states.createWecomFormalInstallState({ suiteId, corpId: f.corpId });
    await app.intents.createWecomTenantBindingIntent({ state, identitySource: "platform_impersonation", enterpriseId: f.enterpriseId,
      platformAdminId: adminId, impersonationId: f.impersonationId });
    return state;
  }
  function register(code, corpId, hold = false) {
    const details = { corpId, corpName: "Same synthetic company", permanentCode: `synthetic-${hash(code)}`, agentId: "1", authUserId: null };
    const entered = deferred(), released = deferred();
    responses.set(code, hold ? async () => { entered.resolve(); await released.promise; return details; } : details);
    return { entered: entered.promise, release: released.resolve };
  }
  const install = (app, code, state) => app.service.installAuthorization(code, { tenantBindingState: state });
  async function check(name, action) {
    try { await action(); checks[name] = "PASS"; }
    catch (error) { checks[name] = "FAIL"; failures.push({ check: name, code: safeCode(error) }); }
    process.stdout.write(`${JSON.stringify({ check: name, status: checks[name] })}\n`);
  }
  function child(input) {
    const proc = spawn(process.execPath, [__filename, "--worker"], { cwd: root,
      env: { ...process.env, MARKETCLAW_FORMAL_WORKER: JSON.stringify(input) }, stdio: ["ignore", "ignore", "pipe", "ipc"], windowsHide: true });
    children.add(proc); let result;
    proc.on("message", value => { result = value; }); proc.stderr.resume();
    const done = new Promise(resolve => proc.on("exit", (code, signal) => { children.delete(proc); resolve({ code, signal, result }); }));
    return { proc, done };
  }
  try {
    const identity = await db.$queryRaw`SELECT version(), current_database() AS database, host(inet_server_addr()) AS host, inet_server_port() AS port`;
    assert.equal(identity[0].database, target.pathname.slice(1)); assert.equal(identity[0].host, "127.0.0.1");
    assert.equal(await db.wecomSuiteCredential.count(), 0, "ISOLATED_TEST_DATABASE_MUST_BE_EMPTY");
    await db.wecomSuiteCredential.create({ data: { suiteId, suiteTicketCiphertext: "synthetic-unused", ticketUpdatedAt: new Date() } });
    await db.platformAdmin.create({ data: { id: adminId, name: "Synthetic admin", email: `${adminId}@test.invalid`, passwordHash: "synthetic-unused", enabled: true } });
    const isolated = await fixture("unrelated", "active"), isolatedBefore = await business(isolated), isolatedAuth = await auth(isolated.corpId), isolatedGuards = await guards(isolated.enterpriseId);

    await check("NORMAL_FORMAL_TRANSITION_AND_SAME_NAME_ISOLATION", async () => {
      const { NextRequest } = require("next/server");
      const f = await fixture("normal"), before = await business(f), old = await guards(f.enterpriseId);
      const browser = runtime(db, {
        ...provider, getPreAuthCode: async () => "synthetic-preauth",
        setFormalAuthorizationSession: async code => assert.equal(code, "synthetic-preauth")
      }, { identitySource: "platform_impersonation", enterpriseId: f.enterpriseId, platformAdminId: adminId, impersonationId: f.impersonationId });
      const entry = browser.load("app/api/admin/wecom/connect/route.ts");
      const callback = browser.load("app/api/wecom/install/callback/route.ts");
      const start = await entry.GET(new NextRequest(process.env.WECOM_APP_ORIGIN + "/api/admin/wecom/connect?transition=formal"));
      assert.equal(start.status, 302);
      const params = new URL(start.headers.get("location")).searchParams;
      const state = params.get("state"), cookie = start.cookies.get(browser.states.WECOM_INSTALL_STATE_COOKIE);
      assert.ok(/^[a-z0-9]{64}$/.test(state));
      const redirect = new URL(params.get("redirect_uri"));
      assert.equal(redirect.href, process.env.WECOM_APP_ORIGIN + "/api/wecom/install/callback");
      register("normal", f.corpId);
      redirect.search = new URLSearchParams({ state, auth_code: "normal" }).toString();
      const result = await callback.GET(new NextRequest(redirect, { headers: { cookie: cookie.name + "=" + cookie.value } }));
      assert.equal(new URL(result.headers.get("location")).searchParams.get("code"), "AUTHORIZED_EXISTING_TENANT");
      const saved = await auth(f.corpId);
      assert.equal(saved.enterpriseId, f.enterpriseId); assert.equal(saved.authorizationStatus, "active");
      assert.equal(saved.cancelledAt, null); assert.equal(calls.get("normal"), 1);
      assert.ok(saved.permanentCodeCiphertext.startsWith("v1."));
      assert.ok(first.secrets.decryptWecomCredential(saved.permanentCodeCiphertext) === "synthetic-" + hash("normal"));
      const intent = await db.wecomTenantBindingIntent.findUniqueOrThrow({ where: { stateHash: hash(cookie.value) } });
      assert.equal(intent.outcome, "formal_completed"); assert.ok(intent.consumedAt);
      assert.equal(intent.claimedAuthCodeHash, saved.lastAuthCodeHash);
      assert.equal((await db.wecomAuthorizationAttempt.findUniqueOrThrow({ where: { authCodeHash: hash("normal") } })).status, "completed");
      assert.equal(before.bindings.length, 2);
      assert.equal(await db.enterprise.count(), 2);
      assert.deepEqual(await business(f), before);
      const after = await guards(f.enterpriseId);
      assert.equal(after.length, 2);
      for (let i = 0; i < 2; i++) {
        assert.equal(after[i].outcome, "test_retired_test_pending"); assert.ok(after[i].consumedAt);
        assert.equal(after[i].createdAt.getTime(), old[i].createdAt.getTime()); assert.equal(after[i].platformAdminId, old[i].platformAdminId);
      }
      assert.deepEqual(await business(isolated), isolatedBefore); assert.deepEqual(await auth(isolated.corpId), isolatedAuth);
    });

    await check("DATABASE_EXCEPTION_ROLLS_BACK_ALL_CONVERSION_WRITES", async () => {
      const f = await fixture("rollback"), before = await business(f), beforeAuth = await auth(f.corpId), old = await guards(f.enterpriseId), state = await begin(f);
      await db.$executeRawUnsafe(`CREATE FUNCTION formal_test_abort() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.outcome = 'formal_completed' THEN RAISE EXCEPTION 'synthetic commit fault'; END IF; RETURN NEW; END $$`);
      await db.$executeRawUnsafe(`CREATE TRIGGER formal_test_abort BEFORE UPDATE ON "WecomTenantBindingIntent" FOR EACH ROW EXECUTE FUNCTION formal_test_abort()`);
      try { register("rollback", f.corpId); await assert.rejects(install(first, "rollback", state), /COMMIT_FAILED/); }
      finally { await db.$executeRawUnsafe(`DROP TRIGGER formal_test_abort ON "WecomTenantBindingIntent"`); await db.$executeRawUnsafe(`DROP FUNCTION formal_test_abort()`); }
      assert.deepEqual(await auth(f.corpId), beforeAuth); assert.deepEqual(await guards(f.enterpriseId), old); assert.deepEqual(await business(f), before);
      assert.equal((await db.wecomAuthorizationAttempt.findUniqueOrThrow({ where: { authCodeHash: hash("rollback") } })).status, "exchanged");
      await assert.rejects(install(second, "rollback", state), /STATE_USED/);
      const fresh = await begin(f); register("rollback-fresh", f.corpId); await install(second, "rollback-fresh", fresh);
      assert.deepEqual(await business(f), before);
    });

    await check("BACKEND_TERMINATION_ROLLS_BACK_REAL_TRANSACTION", async () => {
      const f = await fixture("termination"), old = await guards(f.enterpriseId), before = await business(f), beforeAuth = await auth(f.corpId), state = await begin(f);
      await db.$executeRawUnsafe(`CREATE FUNCTION formal_test_pause() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.outcome = 'formal_completed' THEN PERFORM pg_sleep(30); END IF; RETURN NEW; END $$`);
      await db.$executeRawUnsafe(`CREATE TRIGGER formal_test_pause BEFORE UPDATE ON "WecomTenantBindingIntent" FOR EACH ROW EXECUTE FUNCTION formal_test_pause()`);
      register("termination", f.corpId);
      const running = install(first, "termination", state).then(() => ({ ok: true }), error => ({ error }));
      try {
        const rows = await until(() => peer.$queryRaw`SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND wait_event = 'PgSleep' AND query LIKE '%WecomTenantBindingIntent%'`, rows => rows.length === 1, "PAUSED_BACKEND_NOT_FOUND");
        const killed = await peer.$queryRaw`SELECT pg_terminate_backend(${rows[0].pid}::integer) AS terminated`;
        assert.equal(killed[0].terminated, true); assert.ok((await bounded(running)).error);
      } finally { await peer.$executeRawUnsafe(`DROP TRIGGER formal_test_pause ON "WecomTenantBindingIntent"`); await peer.$executeRawUnsafe(`DROP FUNCTION formal_test_pause()`); }
      assert.deepEqual(await auth(f.corpId), beforeAuth); assert.deepEqual(await guards(f.enterpriseId), old); assert.deepEqual(await business(f), before);
    });

    await check("CONCURRENT_SAME_STATE_ONE_EXCHANGE_ONE_COMPLETION", async () => {
      const f = await fixture("same-state"), state = await begin(f), hold = register("same-state", f.corpId, true);
      const running = install(first, "same-state", state); await bounded(hold.entered);
      try { await assert.rejects(install(second, "same-state", state), /STATE_USED/); } finally { hold.release(); }
      await running; assert.equal(calls.get("same-state"), 1);
      assert.equal(await db.wecomTenantBindingIntent.count({ where: { enterpriseId: f.enterpriseId, outcome: "formal_completed" } }), 1);
    });

    await check("CONCURRENT_DISTINCT_FORMAL_STATES_ONLY_ONE_CONVERSION", async () => {
      const f = await fixture("two-states"), a = await begin(f), b = await begin(f, second);
      const holdA = register("two-a", f.corpId, true), holdB = register("two-b", f.corpId, true);
      const aRun = install(first, "two-a", a), bRun = install(second, "two-b", b);
      const results = Promise.allSettled([aRun, bRun]);
      await bounded(Promise.all([holdA.entered, holdB.entered])); holdA.release(); holdB.release();
      const settled = await bounded(results);
      assert.equal(settled.filter(row => row.status === "fulfilled").length, 1);
      assert.equal(await db.wecomTenantBindingIntent.count({ where: { enterpriseId: f.enterpriseId, outcome: "formal_completed" } }), 1);
      assert.equal(await db.wecomAuthorization.count({ where: { suiteId, corpId: f.corpId } }), 1);
    });

    await check("OLD_EXCHANGED_RESULT_CANNOT_OVERWRITE_NEW_FORMAL", async () => {
      const f = await fixture("stale"), state = await begin(f);
      register("stale-old", f.corpId);
      await assert.rejects(first.service.installAuthorization("stale-old"), /BROWSER_AUTHORIZATION_REQUIRED/);
      register("stale-new", f.corpId); await install(first, "stale-new", state);
      const current = await auth(f.corpId);
      await assert.rejects(second.service.installAuthorization("stale-old"), /SUPERSEDED/);
      assert.deepEqual(await auth(f.corpId), current); assert.equal(calls.get("stale-old"), 1);
    });

    for (const status of ["active", "cancelled"]) await check(`CANCEL_DURING_FORMAL_EXCHANGE_FROM_${status.toUpperCase()}`, async () => {
      const f = await fixture(`cancel-${status}`, status), old = await guards(f.enterpriseId), bindings = (await business(f)).bindings, state = await begin(f);
      const code = `cancel-${status}`, hold = register(code, f.corpId, true);
      const running = install(first, code, state).then(() => ({ ok: true }), error => ({ error }));
      await bounded(hold.entered); await second.service.cancelAuthorization(cancel(f.corpId)); hold.release();
      assert.ok((await bounded(running)).error, "new cancellation must win over in-flight formal grant");
      assert.equal((await auth(f.corpId)).authorizationStatus, "cancelled");
      assert.deepEqual(await guards(f.enterpriseId), old); assert.deepEqual((await business(f)).bindings, bindings);
    });

    await check("LATER_CANCEL_AFTER_FORMAL_COMPLETION_REVOKES_ONCE", async () => {
      const f = await fixture("cancel-after"), state = await begin(f); register("cancel-after", f.corpId); await install(first, "cancel-after", state);
      await second.service.cancelAuthorization(cancel(f.corpId)); const once = await business(f);
      assert.equal((await auth(f.corpId)).authorizationStatus, "cancelled");
      await second.service.cancelAuthorization(cancel(f.corpId)); assert.deepEqual(await business(f), once);
    });

    await check("STALE_CANCEL_DOES_NOT_REVOKE_NEW_FORMAL", async () => {
      const f = await fixture("stale-cancel"), state = await begin(f); register("stale-cancel", f.corpId); await install(first, "stale-cancel", state);
      const current = await auth(f.corpId); await second.service.cancelAuthorization(cancel(f.corpId, Math.floor(Date.now() / 1000) - 30));
      assert.deepEqual(await auth(f.corpId), current);
    });

    await check("NEW_PROCESS_RECOVERS_PENDING_AND_EXCHANGED_NOTIFICATION", async () => {
      const f = await fixture("restart"), state = await begin(f); register("restart-formal", f.corpId); await install(first, "restart-formal", state);
      // Move past Tencent's one-second event precision before a later market grant.
      await pause(1100);
      const code = `restart-${runId}`, counterFile = path.join(process.env.MARKETCLAW_DATABASE_TEST_TEMP, `counter-${runId}.txt`);
      const input = { code, corpId: f.corpId, counterFile, second: Math.floor(Date.now() / 1000) };
      const accepted = await bounded(child({ ...input, mode: "accept" }).done);
      assert.equal(accepted.code, 0); assert.equal(accepted.result.result.status, "pending");
      const acquired = deferred(), release = deferred();
      const key = hash(`${suiteId}\0${f.corpId}`);
      const lock = db.$transaction(async tx => { await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text`; acquired.resolve(); await release.promise; }, { timeout: 20000 });
      await acquired.promise;
      const crashing = child({ ...input, mode: "resume" });
      try {
        await until(() => peer.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash: hash(code) } }), row => row?.status === "exchanged", "EXCHANGE_NOT_STAGED");
        assert.equal(crashing.proc.kill("SIGKILL"), true); await bounded(crashing.done);
      } finally { release.resolve(); await lock; }
      const recovered = await bounded(child({ ...input, mode: "resume" }).done);
      assert.equal(recovered.code, 0); assert.equal(recovered.result.result.completed, 1);
      assert.equal((await auth(f.corpId)).lastAuthCodeHash, hash(code));
      assert.equal(fs.readFileSync(counterFile, "utf8").trim().split("\n").length, 1);
    });

    await check("WRONG_CORP_SAME_NAME_CANNOT_MOVE_OR_MERGE_TENANTS", async () => {
      const f = await fixture("wrong-corp"), before = await business(f), beforeAuth = await auth(f.corpId), old = await guards(f.enterpriseId), state = await begin(f);
      register("wrong-corp", isolated.corpId);
      await assert.rejects(install(first, "wrong-corp", state), /TARGET_MISMATCH/);
      assert.deepEqual(await business(f), before); assert.deepEqual(await auth(f.corpId), beforeAuth); assert.deepEqual(await guards(f.enterpriseId), old);
      assert.deepEqual(await business(isolated), isolatedBefore); assert.deepEqual(await auth(isolated.corpId), isolatedAuth);
    });

    await check("FRESH_FORMAL_AFTER_REPEATED_CANCEL_REMAINS_POSSIBLE", async () => {
      const f = await fixture("fresh-after-cancel"), before = await business(f);
      await second.service.cancelAuthorization(cancel(f.corpId)); await pause(1100);
      const state = await begin(f); register("fresh-after-cancel", f.corpId); await install(first, "fresh-after-cancel", state);
      assert.equal((await auth(f.corpId)).authorizationStatus, "active"); assert.deepEqual(await business(f), before);
    });

    await check("OTHER_CORP_TENANT_AND_BINDINGS_UNCHANGED", async () => {
      assert.deepEqual(await business(isolated), isolatedBefore); assert.deepEqual(await auth(isolated.corpId), isolatedAuth);
      assert.deepEqual(await guards(isolated.enterpriseId), isolatedGuards);
    });
    return { suite: "WECOM_FORMAL_TRANSITION_DATABASE", status: failures.length ? "FAIL" : "PASS", database: identity[0],
      provider: "SYNTHETIC_NO_NETWORK", realPostgresTransactions: true, checks, failures, productionAccess: false };
  } finally {
    for (const proc of children) proc.kill("SIGKILL");
    await Promise.allSettled([db.$disconnect(), peer.$disconnect()]);
  }
}

(process.argv.includes("--worker") ? worker() : main()).then(result => {
  if (result) { process.stdout.write(`${JSON.stringify(result)}\n`); if (result.status !== "PASS") process.exitCode = 1; }
}).catch(error => { process.stderr.write(`${JSON.stringify({ status: "FAIL", code: safeCode(error) })}\n`); process.exitCode = 1; });
