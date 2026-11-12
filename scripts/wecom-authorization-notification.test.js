const assert = require("node:assert/strict");
const { createCipheriv, createHash, randomBytes } = require("node:crypto");
const path = require("node:path");
const { test, before, after } = require("node:test");

const root = path.resolve(__dirname, "..");
const suiteId = "wwsynthetic_notification_suite";
const environment = {
  WECOM_SUITE_ID: suiteId,
  WECOM_SUITE_SECRET: randomBytes(32).toString("base64url"),
  WECOM_CREDENTIAL_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  WECOM_CALLBACK_TOKEN: randomBytes(24).toString("hex"),
  WECOM_ENCODING_AES_KEY: randomBytes(32).toString("base64").replace(/=$/, ""),
  WECOM_APP_ORIGIN: "https://notification-acceptance.invalid"
};
const previousEnvironment = Object.fromEntries(Object.keys(environment).map(name => [name, process.env[name]]));
before(() => Object.assign(process.env, environment));
after(() => {
  for (const [name, value] of Object.entries(previousEnvironment)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

const hash = value => createHash("sha256").update(value).digest("hex");
const clone = value => structuredClone(value);
const authKey = (corpId, configuredSuite = suiteId) => `${configuredSuite}\0${corpId}`;
const eventTime = () => Math.floor(Date.now() / 1000) - 60;

function createMessage(code, timestamp = eventTime(), configuredSuite = suiteId) {
  return `<xml><SuiteId><![CDATA[${configuredSuite}]]></SuiteId><InfoType>create_auth</InfoType><TimeStamp>${timestamp}</TimeStamp><AuthCode><![CDATA[${code}]]></AuthCode></xml>`;
}

function cancelMessage(corpId, timestamp) {
  return `<xml><SuiteId><![CDATA[${suiteId}]]></SuiteId><InfoType>cancel_auth</InfoType><TimeStamp>${timestamp}</TimeStamp><AuthCorpId><![CDATA[${corpId}]]></AuthCorpId></xml>`;
}

function details(corpId, suffix) {
  return {
    corpId,
    corpName: `Synthetic notification acceptance ${suffix}`,
    permanentCode: `synthetic-permanent-${suffix}`,
    agentId: "1000001",
    authUserId: `synthetic-admin-${corpId}`,
    rawAuthInfo: {}
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((accept, fail) => { resolve = accept; reject = fail; });
  return { promise, resolve, reject };
}

async function settlesWithoutProvider(promise, description) {
  // One event-loop turn is sufficient for the in-memory database. This checks
  // dependency ordering, not a production network latency benchmark.
  const pending = Symbol("pending");
  const result = await Promise.race([promise, new Promise(resolve => setImmediate(() => resolve(pending)))]);
  assert.notEqual(result, pending, description);
  return result;
}

async function providerStarted(provider, code) {
  for (let turn = 0; turn < 20 && !provider.calls.includes(code); turn += 1) {
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.ok(provider.calls.includes(code), "the explicitly started worker should claim the staged code");
}

function createProvider() {
  const responses = new Map();
  const calls = [];
  return {
    calls,
    responses,
    clearWecomProviderCaches() {},
    async exchangePermanentCode(code) {
      calls.push(code);
      assert.ok(responses.has(code), "only a configured synthetic AuthCode may reach the provider double");
      const response = responses.get(code);
      return typeof response === "function" ? response() : response;
    },
    async getAuthInfo() { return { agentId: "1000001" }; }
  };
}

function matchesScalar(actual, expected) {
  if (!expected || typeof expected !== "object" || expected instanceof Date) {
    return actual instanceof Date && expected instanceof Date ? +actual === +expected : actual === expected;
  }
  return Object.entries(expected).every(([operator, operand]) => {
    switch (operator) {
      case "equals": return matchesScalar(actual, operand);
      case "in": return operand.includes(actual);
      case "notIn": return !operand.includes(actual);
      case "not": return !matchesScalar(actual, operand);
      case "gt": return actual > operand;
      case "gte": return actual >= operand;
      case "lt": return actual < operand;
      case "lte": return actual <= operand;
      case "startsWith": return typeof actual === "string" && actual.startsWith(operand);
      default: throw new Error(`Unsupported fixture predicate: ${operator}`);
    }
  });
}

function createDatabase() {
  const definitions = {
    accountAuditEvent: row => row.id,
    wecomDataZoneRuntime: row => authKey(row.corpId, row.suiteId),
    wecomAuthorizationAttempt: row => row.authCodeHash,
    wecomAuthorizationNotification: row => row.eventKey,
    wecomAuthorization: row => authKey(row.corpId, row.suiteId),
    wecomTenantBindingIntent: row => row.stateHash,
    wecomSuiteCredential: row => row.suiteId,
    enterprise: row => row.id,
    businessPack: row => row.id,
    user: row => row.id,
    wecomEmployeeBinding: row => `${row.suiteId}\0${row.corpId}\0${row.wecomUserId}`
  };
  const tables = Object.fromEntries(Object.keys(definitions).map(name => [name, new Map()]));
  const failures = [];
  const queries = [];
  const prisma = {};
  let transactionTail = Promise.resolve();

  function matches(row, where = {}) {
    return Object.entries(where).every(([field, expected]) => {
      if (field === "AND") return (Array.isArray(expected) ? expected : [expected]).every(item => matches(row, item));
      if (field === "OR") return expected.some(item => matches(row, item));
      if (field === "NOT") return (Array.isArray(expected) ? expected : [expected]).every(item => !matches(row, item));
      if (field === "suiteId_corpId") return matches(row, expected);
      if (field === "wecomBindings") {
        return [...tables.wecomEmployeeBinding.values()].some(binding => binding.userId === row.id && matches(binding, expected.some));
      }
      return matchesScalar(row[field], expected);
    });
  }

  function project(row, select) {
    if (!row) return null;
    return clone(select ? Object.fromEntries(Object.keys(select).filter(field => select[field]).map(field => [field, row[field]])) : row);
  }

  function failIfRequested(table, operation, args) {
    const failure = failures.find(item => item.table === table && item.operation === operation && item.remaining && item.when(args));
    if (failure) {
      failure.remaining -= 1;
      throw Object.assign(new Error("Synthetic database failure: must never appear in callback response"), { code: "P1001" });
    }
  }

  function updated(row, data) {
    return {
      ...row,
      ...Object.fromEntries(Object.entries(data).map(([field, value]) => [field,
        value && typeof value === "object" && "increment" in value ? (row[field] || 0) + value.increment : value])),
      updatedAt: new Date()
    };
  }

  function initial(table, data) {
    const now = new Date();
    const common = { id: `${table}-${tables[table].size + 1}`, createdAt: now, updatedAt: now };
    const defaults = {
      wecomAuthorizationAttempt: { authCodeCiphertext: null, permanentCodeCiphertext: null, corpId: null, corpName: null, agentId: null, authUserId: null, claimToken: null, claimExpiresAt: null, lastErrorCode: null, completedAt: null },
      wecomAuthorizationNotification: { authCodeHash: null, corpId: null, status: "pending", receivedAt: now, nextAttemptAt: now, completedAt: null, lastErrorCode: null },
      wecomAuthorization: { cancelledAt: null, lastAuthCodeHash: null },
      user: { authVersion: 0 },
      enterprise: { enterpriseStatus: "active" }
    };
    return clone({ ...common, ...defaults[table], ...data });
  }

  for (const [table, primaryKey] of Object.entries(definitions)) {
    const rows = tables[table];
    const find = args => [...rows.values()].filter(row => matches(row, args?.where));
    const insert = data => {
      const row = initial(table, data);
      const duplicate = rows.has(primaryKey(row)) || (table === "wecomAuthorizationNotification" && row.authCodeHash && [...rows.values()].some(existing => existing.authCodeHash === row.authCodeHash));
      if (duplicate) throw Object.assign(new Error("Synthetic uniqueness violation"), { code: "P2002" });
      rows.set(primaryKey(row), row);
      return row;
    };
    prisma[table] = {
      async findUnique(args) { return project(find(args)[0], args.select); },
      async findFirst(args = {}) { return (await this.findMany({ ...args, take: 1 }))[0] || null; },
      async findMany(args = {}) {
        const result = find(args);
        const order = args.orderBy ? (Array.isArray(args.orderBy) ? args.orderBy : [args.orderBy]) : [];
        result.sort((left, right) => {
          for (const rule of order) {
            for (const [field, direction] of Object.entries(rule)) {
              const compared = left[field] < right[field] ? -1 : left[field] > right[field] ? 1 : 0;
              if (compared) return direction === "desc" ? -compared : compared;
            }
          }
          return 0;
        });
        return result.slice(args.skip || 0, args.take === undefined ? undefined : (args.skip || 0) + args.take).map(row => project(row, args.select));
      },
      async create(args) { failIfRequested(table, "create", args); return project(insert(args.data), args.select); },
      async createMany(args) {
        failIfRequested(table, "createMany", args);
        let count = 0;
        for (const data of Array.isArray(args.data) ? args.data : [args.data]) {
          try { insert(data); count += 1; } catch (error) { if (!args.skipDuplicates || error.code !== "P2002") throw error; }
        }
        return { count };
      },
      async upsert(args) {
        failIfRequested(table, "upsert", args);
        const existing = find(args)[0];
        if (!existing) return project(insert(args.create), args.select);
        const row = updated(existing, args.update);
        rows.set(primaryKey(row), row);
        return project(row, args.select);
      },
      async update(args) {
        failIfRequested(table, "update", args);
        const existing = find(args)[0];
        assert.ok(existing, `fixture update requires an existing ${table} row`);
        const row = updated(existing, args.data);
        rows.set(primaryKey(row), row);
        return project(row, args.select);
      },
      async updateMany(args) {
        failIfRequested(table, "updateMany", args);
        const matching = find(args);
        for (const row of matching) rows.set(primaryKey(row), updated(row, args.data));
        return { count: matching.length };
      },
      async count(args = {}) { return find(args).length; }
    };
  }

  prisma.$queryRaw = async (strings, ...values) => { queries.push({ sql: strings.join("?"), values }); return []; };
  prisma.$transaction = async callback => {
    const predecessor = transactionTail;
    let release;
    transactionTail = new Promise(resolve => { release = resolve; });
    await predecessor;
    const snapshot = clone(tables);
    try {
      return await callback(prisma);
    } catch (error) {
      for (const [table, rows] of Object.entries(tables)) {
        rows.clear();
        for (const [key, row] of snapshot[table]) rows.set(key, row);
      }
      throw error;
    } finally {
      release();
    }
  };

  return {
    prisma, tables, queries,
    failOnce(table, operation, when = () => true) { failures.push({ table, operation, when, remaining: 1 }); }
  };
}

function loadApplication(db = createDatabase(), provider = createProvider(), options = {}) {
  // The repository loader owns a private module cache. A fresh loader represents
  // a process restart while the durable fixture database remains the same.
  delete require.cache[require.resolve("./typescript-module-loader")];
  const { loadTypescriptModule } = require("./typescript-module-loader");
  const afterCallbacks = [];
  const failures = [];
  const dataZoneMessages = [];
  const overrides = {
    "@/lib/prisma": { prisma: db.prisma },
    "@/lib/wecom/provider-client": provider,
    "@/lib/wecom/tenant-binding-intent": options.tenantBindingIntent || {
      async claimWecomTenantBindingIntent() { throw new Error("Unexpected browser binding in notification fixture"); },
      wecomTenantBindingStateHash: hash
    },
    "@/lib/wecom/browser-state": { verifiedWecomTestInstallBinding() { return null; } },
    "@/lib/wecom/member-identity": { async ensureWecomMemberIdentity() { return true; } },
    "next/server": { NextResponse: Response, after(callback) {
      if (options.afterError) throw options.afterError;
      afterCallbacks.push(callback);
    } }
  };
  const service = loadTypescriptModule(path.join(root, "lib/wecom/authorization-service.ts"), overrides);
  const notifications = loadTypescriptModule(path.join(root, "lib/wecom/authorization-notifications.ts"), {
    ...overrides,
    "@/lib/wecom/authorization-service": { ...service, logWecomAuthorizationFailure: input => failures.push(input) }
  });
  const routeOverrides = {
    ...overrides,
    "@/lib/wecom/authorization-service": { ...service, logWecomAuthorizationFailure: input => failures.push(input) },
    "@/lib/wecom/authorization-notifications": notifications,
    "@/lib/wecom/datazone-notification": { async captureDataZoneNotification(message) { dataZoneMessages.push(message); return false; } }
  };
  const route = loadTypescriptModule(path.join(root, "app/api/wecom/command/route.ts"), routeOverrides);
  const eventsRoute = loadTypescriptModule(path.join(root, "app/api/wecom/events/route.ts"), routeOverrides);
  const secrets = loadTypescriptModule(path.join(root, "lib/wecom/secret-store.ts"), overrides);
  return { db, provider, service, notifications, route, eventsRoute, secrets, afterCallbacks, failures, dataZoneMessages };
}

function signedRequest(message, invalidSignature = false, routeName = "command") {
  const key = Buffer.from(`${environment.WECOM_ENCODING_AES_KEY}=`, "base64");
  const messageBytes = Buffer.from(message);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(messageBytes.length);
  let plain = Buffer.concat([randomBytes(16), length, messageBytes, Buffer.from(suiteId)]);
  const padding = 32 - plain.length % 32;
  plain = Buffer.concat([plain, Buffer.alloc(padding, padding)]);
  const cipher = createCipheriv("aes-256-cbc", key, key.subarray(0, 16));
  cipher.setAutoPadding(false);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]).toString("base64");
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = "synthetic-notification-nonce";
  const signature = createHash("sha1").update([environment.WECOM_CALLBACK_TOKEN, timestamp, nonce, encrypted].sort().join("")).digest("hex");
  const url = new URL(`https://notification-acceptance.invalid/api/wecom/${routeName}`);
  url.searchParams.set("timestamp", timestamp);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("msg_signature", invalidSignature ? "0".repeat(40) : signature);
  const body = `<xml><Encrypt><![CDATA[${encrypted}]]></Encrypt></xml>`;
  return new Request(url, { method: "POST", headers: { "content-type": "application/xml", "content-length": String(Buffer.byteLength(body)) }, body });
}

function notificationFor(app, code) {
  return [...app.db.tables.wecomAuthorizationNotification.values()].find(row => row.authCodeHash === hash(code));
}

async function drain(app) {
  return app.notifications.processWecomAuthorizationNotifications({ now: new Date(Date.now() + 5 * 60_000) });
}

for (const routeName of ["command", "events"]) test(`${routeName}: verified create_auth is durably ACKed while the provider is still blocked`, async () => {
  const app = loadApplication();
  const route = routeName === "command" ? app.route : app.eventsRoute;
  const code = "synthetic-fast-ack";
  const gate = deferred();
  app.provider.responses.set(code, gate.promise);
  let running;
  let posting;
  try {
    posting = route.POST(signedRequest(createMessage(code), false, routeName));
    const response = await settlesWithoutProvider(posting, "POST must not await the external exchange");
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "success");
    assert.equal(app.db.tables.wecomAuthorizationAttempt.size, 1);
    assert.equal(app.db.tables.wecomAuthorizationNotification.size, 1);
    assert.equal(app.provider.calls.length, 0);
    assert.equal(app.dataZoneMessages.length, 0, "authorization receipts must not wait for an unrelated event handler");
    assert.equal(app.afterCallbacks.length, 1, "post-response work is scheduled only after durable acceptance");
    running = Promise.resolve(app.afterCallbacks.shift()());
    await providerStarted(app.provider, code);
    const duplicate = await settlesWithoutProvider(route.POST(signedRequest(createMessage(code), false, routeName)), "a retried notification must ACK while its first worker exchanges");
    assert.equal(duplicate.status, 200);
    assert.equal(await duplicate.text(), "success");
    assert.equal(app.db.tables.wecomAuthorization.size, 0);
    gate.resolve(details("wwfast_ack", "fast-ack"));
    await running;
    assert.equal(app.db.tables.wecomAuthorization.get(authKey("wwfast_ack")).authorizationStatus, "active");
    assert.equal(app.provider.calls.length, 1);
  } finally {
    gate.resolve(details("wwfast_ack", "fast-ack"));
    if (running) await running;
    if (posting) await posting;
  }
});

for (const routeName of ["command", "events"]) test(`${routeName}: a failed durable notification insert rolls back its attempt and cannot ACK success`, async () => {
  const app = loadApplication();
  const route = routeName === "command" ? app.route : app.eventsRoute;
  const code = "synthetic-stage-write-failure";
  app.db.failOnce("wecomAuthorizationNotification", "createMany");
  const failed = await route.POST(signedRequest(createMessage(code), false, routeName));
  assert.equal(failed.status, 503);
  assert.equal((await failed.json()).status, "WECOM_INSTRUCTION_FAILED");
  assert.equal(app.db.tables.wecomAuthorizationAttempt.size, 0, "attempt and notification must commit together");
  assert.equal(app.db.tables.wecomAuthorizationNotification.size, 0);
  assert.equal(app.provider.calls.length, 0);
  assert.equal(app.afterCallbacks.length, 0);
  const retried = await route.POST(signedRequest(createMessage(code), false, routeName));
  assert.equal(retried.status, 200);
  assert.equal(await retried.text(), "success");
  assert.equal(app.db.tables.wecomAuthorizationAttempt.size, 1);
  assert.equal(app.db.tables.wecomAuthorizationNotification.size, 1);
});

for (const routeName of ["command", "events"]) test(`${routeName}: a failed post-response wake-up leaves an ACKed receipt recoverable`, async () => {
  const app = loadApplication(undefined, undefined, { afterError: new Error("Synthetic unavailable request after hook") });
  const route = routeName === "command" ? app.route : app.eventsRoute;
  const code = `synthetic-unavailable-after-${routeName}`;
  app.provider.responses.set(code, details(`wwafter_${routeName}`, "unavailable-after"));
  const response = await route.POST(signedRequest(createMessage(code), false, routeName));
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "success");
  assert.equal(notificationFor(app, code).status, "pending");
  assert.equal(app.afterCallbacks.length, 0);
  assert.equal(app.provider.calls.length, 0);
  assert.ok(app.failures.some(failure => failure.operation === "schedule_notification"));
  await drain(loadApplication(app.db, app.provider));
  assert.equal(app.db.tables.wecomAuthorization.get(authKey(`wwafter_${routeName}`)).authorizationStatus, "active");
  assert.equal(notificationFor(app, code).status, "completed");
  assert.equal(app.provider.calls.length, 1);
});

test("an invalid callback signature never reaches persistence or post-response processing", async () => {
  const app = loadApplication();
  const response = await app.route.POST(signedRequest(createMessage("synthetic-invalid-signature"), true));
  assert.equal(response.status, 403);
  assert.equal(app.db.tables.wecomAuthorizationAttempt.size, 0);
  assert.equal(app.db.tables.wecomAuthorizationNotification.size, 0);
  assert.equal(app.provider.calls.length, 0);
  assert.equal(app.afterCallbacks.length, 0);
});

test("duplicate notifications preserve the first event time and code expiry", async () => {
  const app = loadApplication();
  const code = "synthetic-duplicate-notification";
  const timestamp = eventTime();
  const first = await app.service.acceptWecomAuthorizationNotification(createMessage(code, timestamp));
  const attempt = clone(app.db.tables.wecomAuthorizationAttempt.get(hash(code)));
  const receipt = clone(notificationFor(app, code));
  const duplicate = await app.service.acceptWecomAuthorizationNotification(createMessage(code, timestamp + 20));
  assert.equal(duplicate.eventKey, first.eventKey);
  assert.equal(app.db.tables.wecomAuthorizationAttempt.size, 1);
  assert.equal(app.db.tables.wecomAuthorizationNotification.size, 1);
  assert.equal(+notificationFor(app, code).providerEventAt, +receipt.providerEventAt);
  assert.equal(+app.db.tables.wecomAuthorizationAttempt.get(hash(code)).expiresAt, +attempt.expiresAt);
  assert.equal(app.secrets.decryptWecomCredential(attempt.authCodeCiphertext), code);
  assert.ok(!attempt.authCodeCiphertext.includes(code));
  assert.ok(!JSON.stringify(receipt).includes(code), "notification metadata must not retain plaintext AuthCode");
  assert.equal(app.provider.calls.length, 0);
});

test("a fresh process recovers an accepted pending notification without another callback", async () => {
  const original = loadApplication();
  const code = "synthetic-restart-pending";
  original.provider.responses.set(code, details("wwrestart_pending", "restart-pending"));
  await original.service.acceptWecomAuthorizationNotification(createMessage(code));
  const restarted = loadApplication(original.db, original.provider);
  await drain(restarted);
  const authorization = restarted.db.tables.wecomAuthorization.get(authKey("wwrestart_pending"));
  assert.equal(authorization.authorizationStatus, "active");
  assert.equal(restarted.db.tables.wecomAuthorizationAttempt.get(hash(code)).status, "completed");
  assert.equal(notificationFor(restarted, code).status, "completed");
  assert.equal(restarted.provider.calls.length, 1);
  await restarted.service.acceptWecomAuthorizationNotification(createMessage(code));
  await drain(restarted);
  assert.equal(restarted.provider.calls.length, 1);
  assert.equal(restarted.db.tables.enterprise.size, 1);
  assert.equal(restarted.db.tables.businessPack.size, 1);
});

test("an exchanged code survives a failed provisioning transaction and restart without re-exchange", async () => {
  const original = loadApplication();
  const code = "synthetic-restart-exchanged";
  original.provider.responses.set(code, details("wwrestart_exchanged", "restart-exchanged"));
  original.db.failOnce("businessPack", "create");
  await original.service.acceptWecomAuthorizationNotification(createMessage(code));
  await drain(original);
  const attempt = original.db.tables.wecomAuthorizationAttempt.get(hash(code));
  assert.equal(attempt.status, "exchanged");
  assert.equal(attempt.authCodeCiphertext, null);
  assert.ok(attempt.permanentCodeCiphertext);
  assert.equal(original.db.tables.enterprise.size, 0, "failed provisioning must roll back the tenant and authorization");
  assert.equal(original.db.tables.wecomAuthorization.size, 0);
  assert.equal(original.provider.calls.length, 1);
  const restarted = loadApplication(original.db, original.provider);
  await drain(restarted);
  assert.equal(restarted.db.tables.wecomAuthorization.get(authKey("wwrestart_exchanged")).authorizationStatus, "active");
  assert.equal(notificationFor(restarted, code).status, "completed");
  assert.equal(restarted.db.tables.wecomAuthorizationAttempt.get(hash(code)).permanentCodeCiphertext, null);
  assert.equal(restarted.provider.calls.length, 1, "persisted exchange results must be provisioned without using the one-time code again");
});

test("independent workers share one exchange claim", async () => {
  const first = loadApplication();
  const code = "synthetic-concurrent-workers";
  const gate = deferred();
  first.provider.responses.set(code, gate.promise);
  const accepted = await first.service.acceptWecomAuthorizationNotification(createMessage(code));
  const second = loadApplication(first.db, first.provider);
  const running = first.service.resumeWecomAuthorizationNotification(accepted.eventKey);
  try {
    await providerStarted(first.provider, code);
    await settlesWithoutProvider(second.service.resumeWecomAuthorizationNotification(accepted.eventKey), "another worker must defer instead of issuing a duplicate exchange");
    assert.equal(first.provider.calls.length, 1);
    gate.resolve(details("wwconcurrent_notification", "concurrent"));
    await running;
    await drain(second);
    assert.equal(second.db.tables.wecomAuthorization.get(authKey("wwconcurrent_notification")).authorizationStatus, "active");
    assert.equal(second.db.tables.enterprise.size, 1);
    assert.equal(second.provider.calls.length, 1);
  } finally {
    gate.resolve(details("wwconcurrent_notification", "concurrent"));
    await running;
  }
});

test("a verified browser binding can finish an exchange already claimed by the notification worker", async () => {
  const worker = loadApplication();
  const code = "synthetic-worker-browser-race";
  const corpId = "wwworker_browser_race";
  const state = "tenant_install.synthetic-worker-browser-state";
  const stateHash = hash(state);
  const gate = deferred();
  const browserClaimed = deferred();
  worker.provider.responses.set(code, gate.promise);
  await worker.db.prisma.enterprise.create({ data: { id: "existing-browser-target", name: "Synthetic existing tenant" } });
  await worker.db.prisma.wecomTenantBindingIntent.create({ data: {
    stateHash, suiteId, enterpriseId: "existing-browser-target", claimedAuthCodeHash: null,
    consumedAt: null, outcome: null, expiresAt: new Date(Date.now() + 60_000)
  } });
  const accepted = await worker.service.acceptWecomAuthorizationNotification(createMessage(code));
  const running = worker.service.resumeWecomAuthorizationNotification(accepted.eventKey);
  let browserResult;
  try {
    await providerStarted(worker.provider, code);
    const browser = loadApplication(worker.db, worker.provider, { tenantBindingIntent: {
      wecomTenantBindingStateHash: hash,
      async claimWecomTenantBindingIntent(receivedState, authCodeHash) {
        assert.equal(receivedState, state);
        const intent = await worker.db.prisma.wecomTenantBindingIntent.update({ where: { stateHash }, data: { claimedAuthCodeHash: authCodeHash } });
        browserClaimed.resolve();
        return intent;
      }
    } });
    browserResult = browser.service.installAuthorization(code, { tenantBindingState: state });
    // Attach rejection handling before releasing the exchange so a regression is
    // reported as an assertion, rather than as an unhandled promise rejection.
    const observed = browserResult.then(value => ({ value }), error => ({ error }));
    await browserClaimed.promise;
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(worker.provider.calls.length, 1);
    assert.equal(worker.db.tables.wecomAuthorization.size, 0);
    gate.resolve(details(corpId, "worker-browser-race"));
    await running;
    const result = await observed;
    assert.equal(result.error, undefined, "the browser must wait for the durable exchange result instead of returning INSTALL_FAILED");
    assert.equal(result.value.authorizationStatus, "active");
    assert.equal(result.value.enterpriseId, "existing-browser-target");
    assert.equal(worker.db.tables.wecomAuthorization.get(authKey(corpId)).enterpriseId, "existing-browser-target");
    assert.equal(worker.db.tables.enterprise.size, 1, "the worker must not create a second tenant after the browser claims the binding");
    assert.equal(worker.db.tables.user.size, 0);
    assert.equal(worker.provider.calls.length, 1);
    assert.equal(worker.db.tables.wecomTenantBindingIntent.get(stateHash).outcome, "bound");
  } finally {
    gate.resolve(details(corpId, "worker-browser-race"));
    await running;
    if (browserResult) await browserResult.catch(() => undefined);
  }
});

test("an expired in-flight exchange is never reclaimed with the same one-time code", async () => {
  const app = loadApplication();
  const code = "synthetic-unknown-exchange";
  await app.service.acceptWecomAuthorizationNotification(createMessage(code));
  const attempt = app.db.tables.wecomAuthorizationAttempt.get(hash(code));
  Object.assign(attempt, { status: "exchanging", claimToken: "synthetic-abandoned-claim", claimExpiresAt: new Date(Date.now() - 1000) });
  const restarted = loadApplication(app.db, app.provider);
  await drain(restarted);
  assert.equal(restarted.db.tables.wecomAuthorizationAttempt.get(hash(code)).status, "reauthorization_required");
  assert.equal(restarted.db.tables.wecomAuthorizationAttempt.get(hash(code)).authCodeCiphertext, null);
  assert.equal(restarted.provider.calls.length, 0);
  assert.notEqual(notificationFor(restarted, code).status, "pending");
  await drain(restarted);
  assert.equal(restarted.provider.calls.length, 0);
});

test("cancel_auth received before first provisioning prevents a delayed create from activating", async () => {
  const app = loadApplication();
  const code = "synthetic-first-cancel-race";
  const corpId = "wwfirst_cancel_race";
  const timestamp = eventTime();
  const gate = deferred();
  app.provider.responses.set(code, gate.promise);
  const accepted = await app.service.acceptWecomAuthorizationNotification(createMessage(code, timestamp));
  const running = app.service.resumeWecomAuthorizationNotification(accepted.eventKey);
  try {
    await providerStarted(app.provider, code);
    await app.service.cancelAuthorization(cancelMessage(corpId, timestamp + 1));
    assert.equal(app.db.tables.wecomAuthorization.size, 0);
    assert.ok([...app.db.tables.wecomAuthorizationNotification.values()].some(row => row.eventType === "cancel_auth" && row.corpId === corpId), "cancellation must survive even when no authorization row exists yet");
    gate.resolve(details(corpId, "first-cancel-race"));
    await running;
    assert.notEqual(app.db.tables.wecomAuthorization.get(authKey(corpId))?.authorizationStatus, "active");
    assert.equal(app.db.tables.enterprise.size, 0);
    await app.service.acceptWecomAuthorizationNotification(createMessage(code, timestamp + 10));
    await drain(loadApplication(app.db, app.provider));
    assert.notEqual(app.db.tables.wecomAuthorization.get(authKey(corpId))?.authorizationStatus, "active");
    assert.equal(app.provider.calls.length, 1);
  } finally {
    gate.resolve(details(corpId, "first-cancel-race"));
    await running;
  }
});

test("cancellation of an existing tenant cannot be undone by delayed provisioning", async () => {
  const app = loadApplication();
  const corpId = "wwexisting_cancel_race";
  const initialCode = "synthetic-before-cancel";
  const delayedCode = "synthetic-delayed-before-cancel";
  const timestamp = eventTime();
  app.provider.responses.set(initialCode, details(corpId, "before-cancel"));
  await app.service.acceptWecomAuthorizationNotification(createMessage(initialCode, timestamp));
  await drain(app);
  const oldAuthorization = clone(app.db.tables.wecomAuthorization.get(authKey(corpId)));
  const gate = deferred();
  app.provider.responses.set(delayedCode, gate.promise);
  const accepted = await app.service.acceptWecomAuthorizationNotification(createMessage(delayedCode, timestamp + 1));
  const running = app.service.resumeWecomAuthorizationNotification(accepted.eventKey);
  try {
    await providerStarted(app.provider, delayedCode);
    await app.service.cancelAuthorization(cancelMessage(corpId, timestamp + 2));
    gate.resolve(details(corpId, "delayed-before-cancel"));
    await running;
    const authorization = app.db.tables.wecomAuthorization.get(authKey(corpId));
    assert.equal(authorization.authorizationStatus, "cancelled");
    assert.equal(authorization.enterpriseId, oldAuthorization.enterpriseId);
    assert.equal(authorization.permanentCodeCiphertext, oldAuthorization.permanentCodeCiphertext);
    assert.equal(app.db.tables.enterprise.size, 1);
    const membership = [...app.db.tables.user.values()][0];
    assert.equal(membership.authVersion, 1);
    await app.service.cancelAuthorization(cancelMessage(corpId, timestamp + 2));
    assert.equal(app.db.tables.user.get(membership.id).authVersion, 1, "a duplicate cancellation must not repeatedly revoke the member");
  } finally {
    gate.resolve(details(corpId, "delayed-before-cancel"));
    await running;
  }
});

test("a genuinely newer create can reauthorize and a replayed cancellation cannot undo it", async () => {
  const app = loadApplication();
  const corpId = "wwnew_create_after_cancel";
  const timestamp = eventTime();
  const initialCode = "synthetic-original-authorization";
  const newCode = "synthetic-new-reauthorization";
  app.provider.responses.set(initialCode, details(corpId, "original-authorization"));
  app.provider.responses.set(newCode, details(corpId, "new-reauthorization"));
  await app.service.acceptWecomAuthorizationNotification(createMessage(initialCode, timestamp));
  await drain(app);
  const enterpriseId = app.db.tables.wecomAuthorization.get(authKey(corpId)).enterpriseId;
  await app.service.cancelAuthorization(cancelMessage(corpId, timestamp + 1));
  await app.service.acceptWecomAuthorizationNotification(createMessage(newCode, timestamp + 2));
  await drain(loadApplication(app.db, app.provider));
  let authorization = app.db.tables.wecomAuthorization.get(authKey(corpId));
  assert.equal(authorization.authorizationStatus, "active");
  assert.equal(authorization.enterpriseId, enterpriseId);
  assert.equal(authorization.lastAuthCodeHash, hash(newCode));
  assert.equal(app.secrets.decryptWecomCredential(authorization.permanentCodeCiphertext), details(corpId, "new-reauthorization").permanentCode);
  await app.service.cancelAuthorization(cancelMessage(corpId, timestamp + 1));
  authorization = app.db.tables.wecomAuthorization.get(authKey(corpId));
  assert.equal(authorization.authorizationStatus, "active");
  assert.equal(authorization.lastAuthCodeHash, hash(newCode));
  assert.equal(app.db.tables.enterprise.size, 1);
  assert.equal(app.provider.calls.length, 2);
});

test("an older create finishing last cannot overwrite the newer active authorization", async () => {
  const app = loadApplication();
  const corpId = "wwout_of_order_create";
  const timestamp = eventTime();
  const oldCode = "synthetic-older-delayed-create";
  const newCode = "synthetic-newer-create";
  const gate = deferred();
  app.provider.responses.set(oldCode, gate.promise);
  app.provider.responses.set(newCode, details(corpId, "newer-create"));
  const oldAccepted = await app.service.acceptWecomAuthorizationNotification(createMessage(oldCode, timestamp));
  const oldRunning = app.service.resumeWecomAuthorizationNotification(oldAccepted.eventKey);
  try {
    await providerStarted(app.provider, oldCode);
    const freshProcess = loadApplication(app.db, app.provider);
    const newAccepted = await freshProcess.service.acceptWecomAuthorizationNotification(createMessage(newCode, timestamp + 1));
    await freshProcess.service.resumeWecomAuthorizationNotification(newAccepted.eventKey);
    const newest = clone(app.db.tables.wecomAuthorization.get(authKey(corpId)));
    gate.resolve(details(corpId, "older-delayed-create"));
    await oldRunning;
    const afterOld = app.db.tables.wecomAuthorization.get(authKey(corpId));
    assert.equal(afterOld.authorizationStatus, "active");
    assert.equal(afterOld.lastAuthCodeHash, hash(newCode));
    assert.equal(afterOld.permanentCodeCiphertext, newest.permanentCodeCiphertext);
    assert.equal(afterOld.enterpriseId, newest.enterpriseId);
    assert.equal(app.db.tables.enterprise.size, 1);
    assert.equal(app.provider.calls.length, 2);
  } finally {
    gate.resolve(details(corpId, "older-delayed-create"));
    await oldRunning;
  }
});

for (const delayedEvent of ["create_auth", "cancel_auth"]) test(`a first delivery of an older ${delayedEvent} cannot change a newer browser authorization`, async () => {
  const app = loadApplication();
  const corpId = `wwlate_${delayedEvent}`;
  const browserCode = `synthetic-browser-before-late-${delayedEvent}`;
  const oldTimestamp = eventTime();
  app.provider.responses.set(browserCode, details(corpId, `browser-before-late-${delayedEvent}`));
  await app.service.installAuthorization(browserCode);
  const newest = clone(app.db.tables.wecomAuthorization.get(authKey(corpId)));
  assert.equal(app.db.tables.wecomAuthorizationNotification.size, 0, "website installation does not require a provider notification");
  // Keep delivery later than browser completion even on a millisecond-resolution
  // clock, so comparing receivedAt instead of the provider's event time cannot pass.
  await new Promise(resolve => setTimeout(resolve, 5));
  if (delayedEvent === "create_auth") {
    const oldCode = "synthetic-late-create-before-browser";
    app.provider.responses.set(oldCode, details(corpId, "late-create-before-browser"));
    const accepted = await app.service.acceptWecomAuthorizationNotification(createMessage(oldCode, oldTimestamp));
    await app.service.resumeWecomAuthorizationNotification(accepted.eventKey);
    assert.equal(notificationFor(app, oldCode).status, "superseded");
  } else {
    await app.service.cancelAuthorization(cancelMessage(corpId, oldTimestamp));
    assert.equal([...app.db.tables.user.values()][0].authVersion, 0, "an older revocation must not invalidate the later installation's member");
  }
  assert.deepEqual(app.db.tables.wecomAuthorization.get(authKey(corpId)), newest);
  assert.equal(app.db.tables.enterprise.size, 1);
});

for (const changedState of ["cancelled", "replaced"]) test(`a completed attempt with an unfinished receipt detects its ${changedState} canonical authorization`, async () => {
  const app = loadApplication();
  const code = `synthetic-completed-before-${changedState}`;
  const corpId = `wwcompleted_${changedState}`;
  const timestamp = eventTime();
  app.provider.responses.set(code, details(corpId, `completed-before-${changedState}`));
  const accepted = await app.service.acceptWecomAuthorizationNotification(createMessage(code, timestamp));
  await app.service.resumeWecomAuthorizationNotification(accepted.eventKey);
  assert.equal(app.db.tables.wecomAuthorizationAttempt.get(hash(code)).status, "completed");
  // Reproduce the recovery boundary after provisioning committed but before the
  // notification's completion update reached the database.
  Object.assign(notificationFor(app, code), { status: "pending", completedAt: null });
  if (changedState === "cancelled") {
    await app.service.cancelAuthorization(cancelMessage(corpId, timestamp + 1));
  } else {
    const newCode = "synthetic-completed-replacement";
    app.provider.responses.set(newCode, details(corpId, "completed-replacement"));
    const newer = await app.service.acceptWecomAuthorizationNotification(createMessage(newCode, timestamp + 1));
    await app.service.resumeWecomAuthorizationNotification(newer.eventKey);
  }
  const canonical = clone(app.db.tables.wecomAuthorization.get(authKey(corpId)));
  const exchanges = app.provider.calls.length;
  const restarted = loadApplication(app.db, app.provider);
  const result = await restarted.service.resumeWecomAuthorizationNotification(accepted.eventKey);
  assert.equal(result, "superseded");
  assert.equal(notificationFor(restarted, code).status, "superseded");
  assert.deepEqual(restarted.db.tables.wecomAuthorization.get(authKey(corpId)), canonical);
  assert.equal(restarted.provider.calls.length, exchanges);
});

test("invalid suite, missing code and invalid event timestamp cannot create durable work", async () => {
  const app = loadApplication();
  await assert.rejects(app.service.acceptWecomAuthorizationNotification(createMessage("synthetic-wrong-suite", eventTime(), "wwunconfigured_suite")));
  await assert.rejects(app.service.acceptWecomAuthorizationNotification(createMessage("")));
  await assert.rejects(app.service.acceptWecomAuthorizationNotification(createMessage("synthetic-invalid-time", "not-a-timestamp")));
  assert.equal(app.db.tables.wecomAuthorizationAttempt.size, 0);
  assert.equal(app.db.tables.wecomAuthorizationNotification.size, 0);
  assert.equal(app.provider.calls.length, 0);
});

// These are isolated behavioral tests of the real TypeScript handlers with
// transactional persistence/provider doubles. They do not assert PostgreSQL
// advisory-lock correctness, real process crashes, or Tencent end-to-end timing.
// Those require separate PostgreSQL/process and provider acceptance evidence.
