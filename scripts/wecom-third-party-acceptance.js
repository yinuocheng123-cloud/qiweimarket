const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { createHash, randomBytes } = require("node:crypto");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const source = file => fs.readFileSync(path.join(root, file), "utf8");
const workerPath = path.join(root, "scripts", "wecom-authorization-process-worker.js");

function runAuthorizationWorker(environment) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [workerPath], { cwd: root, env: { ...process.env, ...environment }, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("close", code => resolve({ code, stdout, stderr }));
  });
}
process.env.WECOM_SUITE_ID = "wwsynthetic_suite_acceptance";
process.env.WECOM_SUITE_SECRET = randomBytes(32).toString("base64url");
process.env.WECOM_CREDENTIAL_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.WECOM_APP_ORIGIN = "https://market.zhengmu.cn";
process.env.MARKETCLAW_SESSION_SECRET = randomBytes(48).toString("base64url");

const credentials = new Map();
const authorizations = new Map();
const attempts = new Map();
const notifications = new Map();
const enterprises = [];
const packs = [];
const users = [];
const identities = [];
const bindings = [];
const runtimeRows = new Map();
let credentialUpdates = 0;
let failNextBusinessPackCreate = false;
let failExchangeResultWrites = 0;
let databaseProcessAcceptance = "NOT_RUN_NO_DATABASE_URL";
const key = (suiteId, corpId) => `${suiteId}:${corpId}`;

function matches(value, where) {
  return Object.entries(where).every(([field, expected]) => {
    const actual = value[field];
    if (expected && typeof expected === "object" && !Array.isArray(expected) && !(expected instanceof Date)) {
      if ("in" in expected && !expected.in.includes(actual)) return false;
      if ("gt" in expected && !(actual > expected.gt)) return false;
      if ("gte" in expected && !(actual >= expected.gte)) return false;
      if ("lt" in expected && !(actual < expected.lt)) return false;
      if ("lte" in expected && !(actual <= expected.lte)) return false;
      if ("not" in expected && actual === expected.not) return false;
      return true;
    }
    return actual === expected;
  });
}

const attemptStore = {
  upsert: async ({ where, create }) => {
    const existing = attempts.get(where.authCodeHash);
    if (existing) return existing;
    const value = { ...create, corpId: null, corpName: null, permanentCodeCiphertext: null, agentId: null, authUserId: null, claimToken: null, claimExpiresAt: null, lastErrorCode: null, completedAt: null, createdAt: new Date(), updatedAt: new Date() };
    attempts.set(where.authCodeHash, value);
    return value;
  },
  findUnique: async ({ where }) => attempts.get(where.authCodeHash) || null,
  updateMany: async ({ where, data }) => {
    const current = attempts.get(where.authCodeHash);
    if (!current || !matches(current, where)) return { count: 0 };
    if (data.status === "exchanged" && failExchangeResultWrites > 0) {
      failExchangeResultWrites -= 1;
      const error = new Error("synthetic exchange persistence detail that must not be logged");
      error.code = "P1001";
      throw error;
    }
    attempts.set(where.authCodeHash, { ...current, ...data, updatedAt: new Date() });
    return { count: 1 };
  },
  update: async ({ where, data }) => {
    const current = attempts.get(where.authCodeHash);
    if (!current) throw new Error("attempt missing");
    const value = { ...current, ...data, updatedAt: new Date() };
    attempts.set(where.authCodeHash, value);
    return value;
  }
};

const notificationStore = {
  findUnique: async ({ where }) => [...notifications.values()].find(value => matches(value, where)) || null,
  findFirst: async ({ where }) => [...notifications.values()].filter(value => matches(value, where)).sort((left, right) => right.providerEventAt - left.providerEventAt)[0] || null,
  createMany: async ({ data, skipDuplicates }) => {
    let count = 0;
    for (const item of Array.isArray(data) ? data : [data]) {
      if (notifications.has(item.eventKey)) {
        if (skipDuplicates) continue;
        throw Object.assign(new Error("synthetic notification uniqueness violation"), { code: "P2002" });
      }
      notifications.set(item.eventKey, { authCodeHash: null, corpId: null, status: "pending", receivedAt: new Date(), nextAttemptAt: new Date(), completedAt: null, lastErrorCode: null, updatedAt: new Date(), ...item });
      count += 1;
    }
    return { count };
  },
  update: async ({ where, data }) => {
    const current = await notificationStore.findUnique({ where });
    assert.ok(current, "notification update requires a durable receipt");
    const value = { ...current, ...data, updatedAt: new Date() };
    notifications.set(current.eventKey, value);
    return value;
  },
  updateMany: async ({ where, data }) => {
    const matching = [...notifications.values()].filter(value => matches(value, where));
    for (const current of matching) notifications.set(current.eventKey, { ...current, ...data, updatedAt: new Date() });
    return { count: matching.length };
  }
};

const tx = {
  wecomTenantBindingIntent: { findUnique: async () => null, findFirst: async () => null },
  $queryRaw: async () => [],
  accountAuditEvent: { findUnique: async () => null },
  wecomDataZoneRuntime: { create: async ({data}) => { runtimeRows.set(key(data.suiteId,data.corpId),data); return data; } },
  wecomAuthorizationAttempt: attemptStore,
  wecomAuthorizationNotification: notificationStore,
  wecomAuthorization: {
    findFirst: async ({ where }) => [...authorizations.values()].find(item => item.lastAuthCodeHash === where.lastAuthCodeHash) || null,
    findUnique: async ({ where }) => authorizations.get(key(where.suiteId_corpId.suiteId, where.suiteId_corpId.corpId)) || null,
    create: async ({ data }) => { const value = { ...data, updatedAt: new Date(), cancelledAt: null }; authorizations.set(key(data.suiteId, data.corpId), value); return value; },
    update: async ({ where, data }) => { const k = key(where.suiteId_corpId.suiteId, where.suiteId_corpId.corpId); const value = { ...authorizations.get(k), ...data, updatedAt: new Date() }; authorizations.set(k, value); return value; },
    updateMany: async ({ where, data }) => { const k = key(where.suiteId, where.corpId); const current = authorizations.get(k); if (!current || current.authorizationStatus === "cancelled") return { count: 0 }; authorizations.set(k, { ...current, ...data }); return { count: 1 }; }
  },
  enterprise: { create: async ({ data }) => { const value = { id: `enterprise-${enterprises.length + 1}`, enterpriseStatus: "active", ...data }; enterprises.push(value); return value; } },
  businessPack: {
    findFirst: async ({ where }) => packs.find(item => item.enterpriseId === where.enterpriseId) || null,
    create: async ({ data }) => {
      if (failNextBusinessPackCreate) {
        failNextBusinessPackCreate = false;
        const error = new Error("synthetic database detail that must not be logged");
        error.name = "PrismaClientKnownRequestError";
        error.code = "P2002";
        throw error;
      }
      packs.push(data);
      return data;
    }
  },
  user: {
    findUnique: async ({ where }) => {
      const user = users.find(item => item.id === where.id);
      return user ? { ...user, identity: identities.find(item => item.id === user.identityId) || null, enterprise: enterprises.find(item => item.id === user.enterpriseId) } : null;
    },
    update: async ({ where, data }) => { Object.assign(users.find(item => item.id === where.id), data); return tx.user.findUnique({ where }); },
    create: async ({ data }) => { const value = { id: `user-${users.length + 1}`, authVersion: 0, ...data }; users.push(value); return value; },
    updateMany: async ({ where, data }) => {
      const target = where.wecomBindings.some;
      const ids = bindings.filter(b => b.suiteId === target.suiteId && b.corpId === target.corpId).map(b => b.userId);
      for (const user of users.filter(u => ids.includes(u.id))) user.authVersion += data.authVersion.increment;
      return { count: ids.length };
    }
  },
  unifiedUser: {
    findUnique: async ({ where }) => identities.find(item => item.email === where.email) || null,
    create: async ({ data }) => { const identity = { id: `identity-${identities.length + 1}`, mustChangePassword: false, ...data }; identities.push(identity); return identity; }
  },
  wecomEmployeeBinding: { create: async ({ data }) => { bindings.push(data); return data; } }
};

const prisma = {
  wecomSuiteCredential: {
    findUnique: async ({ where }) => credentials.get(where.suiteId) || null,
    create: async ({ data }) => { const value = { ...data, createdAt: new Date(), updatedAt: new Date() }; credentials.set(data.suiteId, value); return value; },
    update: async ({ where, data }) => { credentialUpdates += 1; const value = { ...credentials.get(where.suiteId), ...data, updatedAt: new Date() }; credentials.set(where.suiteId, value); return value; }
  },
  wecomAuthorizationAttempt: attemptStore,
  wecomAuthorizationNotification: notificationStore,
  wecomAuthorization: tx.wecomAuthorization,
  $transaction: async callback => {
    const authorizationSnapshot = new Map([...authorizations].map(([k, v]) => [k, { ...v }]));
    const attemptSnapshot = new Map([...attempts].map(([k, v]) => [k, { ...v }]));
    const notificationSnapshot = new Map([...notifications].map(([k, v]) => [k, { ...v }]));
    const runtimeSnapshot = new Map(runtimeRows);
    const lengths = [enterprises.length, packs.length, users.length, bindings.length, identities.length];
    try {
      return await callback(tx);
    } catch (error) {
      runtimeRows.clear(); for (const [k,v] of runtimeSnapshot) runtimeRows.set(k,v);
      authorizations.clear(); for (const [k, v] of authorizationSnapshot) authorizations.set(k, v);
      attempts.clear(); for (const [k, v] of attemptSnapshot) attempts.set(k, v);
      notifications.clear(); for (const [k, v] of notificationSnapshot) notifications.set(k, v);
      enterprises.length = lengths[0]; packs.length = lengths[1]; users.length = lengths[2]; bindings.length = lengths[3]; identities.length = lengths[4];
      throw error;
    }
  }
};

let exchangeInvocations = 0;
let exchangeFailure = null;
let exchange = {
  corpId: "wwcorp_yuanpei_synthetic",
  corpName: "原配精材（合成验收）",
  permanentCode: "synthetic-permanent-code-one",
  agentId: "1000002",
  authUserId: "synthetic-admin-user",
  rawAuthInfo: {}
};
const providerStub = {
  clearWecomProviderCaches() {},
  exchangePermanentCode: async () => {
    exchangeInvocations += 1;
    if (exchangeFailure) throw exchangeFailure;
    return exchange;
  },
  getAuthInfo: async () => ({ agentId: "1000003" })
};
const service = loadTypescriptModule(path.join(root, "lib/wecom/authorization-service.ts"), {
  "@/lib/prisma": { prisma },
  "@/lib/wecom/provider-client": providerStub
});
const secretStore = loadTypescriptModule(path.join(root, "lib/wecom/secret-store.ts"));

(async () => {
  const message = `<xml><SuiteId><![CDATA[${process.env.WECOM_SUITE_ID}]]></SuiteId><InfoType><![CDATA[suite_ticket]]></InfoType><TimeStamp>1789347600</TimeStamp><SuiteTicket><![CDATA[synthetic-suite-ticket-one]]></SuiteTicket></xml>`;
  await service.handleWecomInstruction(message);
  const storedTicket = credentials.get(process.env.WECOM_SUITE_ID);
  assert.ok(storedTicket && !storedTicket.suiteTicketCiphertext.includes("synthetic-suite-ticket-one"));
  assert.equal(secretStore.decryptWecomCredential(storedTicket.suiteTicketCiphertext), "synthetic-suite-ticket-one");
  await service.handleWecomInstruction(message);
  assert.equal(credentialUpdates, 0, "duplicate SuiteTicket must not rewrite encrypted state");
  await assert.rejects(service.handleWecomInstruction(message.replace(process.env.WECOM_SUITE_ID, "wrong-suite")), /WECOM_SUITE_MISMATCH/);

  const concurrentInstall = await Promise.allSettled([service.installAuthorization("synthetic-auth-code"), service.installAuthorization("synthetic-auth-code")]);
  assert.ok(concurrentInstall.some(result => result.status === "fulfilled"));
  await service.installAuthorization("synthetic-auth-code");
  assert.equal(runtimeRows.size, 1);
  assert.equal(enterprises.length, 1);
  assert.equal(packs.length, 1);
  assert.equal(users.length, 1);
  assert.equal(bindings.length, 1);
  let authorization = authorizations.get(key(process.env.WECOM_SUITE_ID, exchange.corpId));
  assert.equal(secretStore.decryptWecomCredential(authorization.permanentCodeCiphertext), exchange.permanentCode);
  assert.equal(authorization.enterpriseId, enterprises[0].id);
  assert.equal(exchangeInvocations, 1, "a retried create_auth must not exchange the same auth_code twice");
  const firstAttempt = attempts.get(createHash("sha256").update("synthetic-auth-code").digest("hex"));
  assert.equal(firstAttempt.status, "completed");
  assert.equal(firstAttempt.authCodeCiphertext, null);
  assert.equal(firstAttempt.permanentCodeCiphertext, null);

  exchange = {
    corpId: "wwcorp_recovery_synthetic",
    corpName: "优势文化（合成恢复验收）",
    permanentCode: "synthetic-permanent-code-recovery",
    agentId: "1000005",
    authUserId: "synthetic-recovery-admin",
    rawAuthInfo: {}
  };
  failNextBusinessPackCreate = true;
  let commitFailure;
  try {
    await service.installAuthorization("synthetic-recovery-auth-code");
  } catch (error) {
    commitFailure = error;
  }
  assert.equal(commitFailure?.code, "WECOM_AUTHORIZATION_COMMIT_FAILED");
  assert.equal(commitFailure?.phase, "commit");
  const exchangeCountAfterCommitFailure = exchangeInvocations;
  let recoveryAuthorization = authorizations.get(key(process.env.WECOM_SUITE_ID, exchange.corpId));
  assert.equal(recoveryAuthorization, undefined, "a failed provisioning transaction must roll back tenant creation");
  const recoveryAttempt = attempts.get(createHash("sha256").update("synthetic-recovery-auth-code").digest("hex"));
  assert.equal(recoveryAttempt.status, "exchanged");
  assert.equal(recoveryAttempt.authCodeCiphertext, null);
  assert.ok(recoveryAttempt.permanentCodeCiphertext);
  await service.installAuthorization("synthetic-recovery-auth-code");
  recoveryAuthorization = authorizations.get(key(process.env.WECOM_SUITE_ID, exchange.corpId));
  assert.equal(recoveryAuthorization.authorizationStatus, "active");
  assert.equal(exchangeInvocations, exchangeCountAfterCommitFailure, "recovery must not exchange the one-time auth_code again");

  exchange = {
    corpId: "wwcorp_exchange_write_retry",
    corpName: "换码落库重试企业（合成验收）",
    permanentCode: "synthetic-permanent-code-write-retry",
    agentId: "1000006",
    authUserId: "synthetic-write-retry-admin",
    rawAuthInfo: {}
  };
  failExchangeResultWrites = 1;
  await service.installAuthorization("synthetic-write-retry-auth-code");
  assert.equal(authorizations.get(key(process.env.WECOM_SUITE_ID, exchange.corpId)).authorizationStatus, "active");

  exchange = {
    corpId: "wwcorp_unknown_exchange",
    corpName: "结果不明企业（合成验收）",
    permanentCode: "synthetic-permanent-code-unknown",
    agentId: "1000007",
    authUserId: "synthetic-unknown-admin",
    rawAuthInfo: {}
  };
  failExchangeResultWrites = 3;
  let uncertainFailure;
  try {
    await service.installAuthorization("synthetic-unknown-auth-code");
  } catch (error) {
    uncertainFailure = error;
  }
  assert.equal(uncertainFailure?.code, "WECOM_AUTHORIZATION_EXCHANGE_RESULT_UNCERTAIN");
  const unknownHash = createHash("sha256").update("synthetic-unknown-auth-code").digest("hex");
  const unknownAttempt = attempts.get(unknownHash);
  assert.equal(unknownAttempt.status, "reauthorization_required");
  assert.equal(unknownAttempt.authCodeCiphertext, null);
  assert.equal(unknownAttempt.permanentCodeCiphertext, null);
  const exchangeCountAfterUnknownResult = exchangeInvocations;
  await assert.rejects(service.installAuthorization("synthetic-unknown-auth-code"), /WECOM_REAUTHORIZATION_REQUIRED/);
  assert.equal(exchangeInvocations, exchangeCountAfterUnknownResult, "an unknown exchange result must never retry the old one-time code");

  exchange = { ...exchange, permanentCode: "synthetic-permanent-code-new-authorization" };
  await service.installAuthorization("synthetic-new-authorization-code");
  assert.equal(authorizations.get(key(process.env.WECOM_SUITE_ID, exchange.corpId)).authorizationStatus, "active");

  const providerError = new Error("provider response included secret-token-that-must-not-be-logged");
  providerError.code = "WECOM_40014";
  exchangeFailure = providerError;
  let exchangeError;
  try {
    await service.installAuthorization("synthetic-provider-failure-code");
  } catch (error) {
    exchangeError = error;
  }
  exchangeFailure = null;
  assert.equal(exchangeError?.code, "WECOM_AUTH_CODE_EXCHANGE_FAILED");
  assert.equal(exchangeError?.phase, "exchange");

  const structuredLogs = [];
  const originalConsoleError = console.error;
  console.error = (...args) => structuredLogs.push(args);
  try {
    service.logWecomAuthorizationFailure({ correlationId: "log-exchange", route: "events", operation: "handle_instruction", instructionType: "create_auth", error: exchangeError });
    service.logWecomAuthorizationFailure({ correlationId: "log-stage", route: "events", operation: "handle_instruction", instructionType: "create_auth", error: uncertainFailure });
    service.logWecomAuthorizationFailure({ correlationId: "log-commit", route: "install_callback", operation: "install_authorization", instructionType: "browser_install", error: commitFailure });
    let changeError;
    try {
      await service.handleWecomInstruction(`<xml><SuiteId><![CDATA[${process.env.WECOM_SUITE_ID}]]></SuiteId><InfoType><![CDATA[change_auth]]></InfoType><AuthCorpId><![CDATA[missing-corp-secret]]></AuthCorpId></xml>`);
    } catch (error) {
      changeError = error;
    }
    service.logWecomAuthorizationFailure({ correlationId: "log-change", route: "command", operation: "handle_instruction", instructionType: "change_auth", error: changeError });
  } finally {
    console.error = originalConsoleError;
  }
  const serializedLogs = JSON.stringify(structuredLogs);
  assert.match(serializedLogs, /WECOM_AUTH_CODE_EXCHANGE_FAILED/);
  assert.match(serializedLogs, /WECOM_AUTHORIZATION_COMMIT_FAILED/);
  assert.match(serializedLogs, /WECOM_AUTHORIZATION_EXCHANGE_RESULT_UNCERTAIN/);
  assert.match(serializedLogs, /WECOM_REAUTHORIZATION_REQUIRED/);
  assert.match(serializedLogs, /P2002/);
  assert.doesNotMatch(serializedLogs, /secret-token|database detail|transaction detail|exchange persistence detail|missing-corp|synthetic-provider-failure-code|synthetic-recovery-auth-code|synthetic-unknown-auth-code/);

  exchange = {
    corpId: "wwcorp_yuanpei_synthetic",
    corpName: "原配精材（合成验收）",
    permanentCode: "synthetic-permanent-code-two",
    agentId: "1000004",
    authUserId: "synthetic-admin-user",
    rawAuthInfo: {}
  };
  await service.installAuthorization("synthetic-reauth-code");
  authorization = authorizations.get(key(process.env.WECOM_SUITE_ID, exchange.corpId));
  assert.equal(enterprises.length, 4, "reauthorization must reuse the existing Enterprise");
  assert.equal(secretStore.decryptWecomCredential(authorization.permanentCodeCiphertext), exchange.permanentCode);

  const changeMessage = `<xml><SuiteId><![CDATA[${process.env.WECOM_SUITE_ID}]]></SuiteId><InfoType><![CDATA[change_auth]]></InfoType><TimeStamp>${Math.floor(Date.now() / 1000)}</TimeStamp><AuthCorpId><![CDATA[${exchange.corpId}]]></AuthCorpId></xml>`;
  await service.handleWecomInstruction(changeMessage);
  assert.equal(authorizations.get(key(process.env.WECOM_SUITE_ID, exchange.corpId)).agentId, "1000003");
  const cancelMessage = changeMessage.replace("change_auth", "cancel_auth");
  await service.handleWecomInstruction(cancelMessage);
  authorization = authorizations.get(key(process.env.WECOM_SUITE_ID, exchange.corpId));
  assert.equal(authorization.authorizationStatus, "cancelled");
  assert.ok(authorization.cancelledAt instanceof Date);
  const cancelledUserIds = bindings.filter(b => b.corpId === exchange.corpId).map(b => b.userId);
  const versions = users.filter(u => cancelledUserIds.includes(u.id)).map(u => u.authVersion);
  assert.ok(versions.every(v => v === 1));
  await service.handleWecomInstruction(cancelMessage);
  assert.deepEqual(users.filter(u => cancelledUserIds.includes(u.id)).map(u => u.authVersion), versions);
  assert.equal(enterprises.length, 4);

  let callbackInstalls = 0;
  let callbackError = null;
  const callbackLogs = [];
  const installCallback = loadTypescriptModule(path.join(root, "app/api/wecom/install/callback/route.ts"), {
    "@/lib/wecom/configuration": { thirdPartyConfiguration: () => ({ appOrigin: process.env.WECOM_APP_ORIGIN }) },
    "@/lib/wecom/browser-state": { verifyWecomBrowserState: value => value === "valid-state", WECOM_INSTALL_STATE_COOKIE: "marketclaw_wecom_install_state" },
    "@/lib/wecom/authorization-service": {
      installAuthorization: async () => { callbackInstalls += 1; if (callbackError) throw callbackError; },
      logWecomAuthorizationFailure: value => callbackLogs.push(value),
      wecomAuthorizationRequiresReauthorization: error => error?.message === "WECOM_REAUTHORIZATION_REQUIRED",
      wecomTenantBindingFailureCode: () => null
    }
  });
  const installRequest = (state, cookie = state) => ({
    nextUrl: new URL(`https://market.zhengmu.cn/api/wecom/install/callback?auth_code=browser-auth-code&state=${state}`),
    cookies: { get: () => cookie ? { value: cookie } : undefined }
  });
  const installSuccess = await installCallback.GET(installRequest("valid-state"));
  assert.equal(installSuccess.status, 302);
  assert.equal(installSuccess.headers.get("location"), "https://market.zhengmu.cn/wecom/status?code=AUTHORIZED");
  assert.match(installSuccess.headers.get("set-cookie") || "", /marketclaw_wecom_install_state=/);
  callbackError = new Error("WECOM_AUTHORIZATION_COMMIT_FAILED");
  const installFailure = await installCallback.GET(installRequest("valid-state"));
  assert.equal(installFailure.headers.get("location"), "https://market.zhengmu.cn/wecom/status?code=INSTALL_FAILED");
  assert.equal(callbackLogs[0].instructionType, "browser_install");
  callbackError = new Error("WECOM_REAUTHORIZATION_REQUIRED");
  const reauthorizationRequired = await installCallback.GET(installRequest("valid-state"));
  assert.equal(reauthorizationRequired.headers.get("location"), "https://market.zhengmu.cn/wecom/status?code=REAUTHORIZE_REQUIRED");
  const installsBeforeInvalidState = callbackInstalls;
  const invalidInstall = await installCallback.GET(installRequest("invalid-state", "different-state"));
  assert.match(invalidInstall.headers.get("location"), /code=INVALID_INSTALL/);
  assert.equal(callbackInstalls, installsBeforeInvalidState, "invalid state must not reach authorization exchange");

  const instructionLogs = [];
  const eventRoute = loadTypescriptModule(path.join(root, "app/api/wecom/events/route.ts"), {
    "@/lib/wecom/callback-service-adapter": {
      verifyWecomCallbackPost: async () => ({ ok: true, message: "<xml><InfoType>create_auth</InfoType></xml>", response: "success", httpStatus: 200 }),
      verifyWecomCallbackUrl: () => ({ ok: false, status: "unused", httpStatus: 400 })
    },
    "@/lib/wecom/authorization-service": {
      handleWecomInstruction: async () => { throw new Error("WECOM_AUTH_CODE_EXCHANGE_FAILED"); },
      wecomInstructionType: () => "create_auth",
      logWecomAuthorizationFailure: value => instructionLogs.push(value)
    },
    "@/lib/wecom/authorization-notifications": {
      acceptWecomAuthorizationNotification: async () => { throw new Error("WECOM_AUTHORIZATION_STAGE_FAILED"); },
      processWecomAuthorizationNotifications: async () => { assert.fail("failed durable acceptance must not schedule processing"); }
    },
    "@/lib/wecom/datazone-notification": { captureDataZoneNotification: async () => false }
  });
  const failedInstruction = await eventRoute.POST(new Request("https://market.zhengmu.cn/api/wecom/events", { method: "POST" }));
  assert.equal(failedInstruction.status, 503);
  assert.equal((await failedInstruction.json()).status, "WECOM_INSTRUCTION_FAILED");
  assert.equal(instructionLogs[0].instructionType, "create_auth");
  assert.equal(instructionLogs[0].error.message, "WECOM_AUTHORIZATION_STAGE_FAILED");

  let oauthAuthorization = { enterpriseId: "oauth-enterprise", authorizationStatus: "active", cancelledAt: null };
  let oauthBinding = { userId: "oauth-member", enterpriseId: "oauth-enterprise", user: { id: "oauth-member", identityId: "oauth-identity", identity: { enabled: true, mustChangePassword: false, authVersion: 3 }, enterprise: { enterpriseStatus: "active" }, enterpriseId: "oauth-enterprise", enabled: true, role: "admin", email: "oauth-user@example.invalid", authVersion: 7 } };
  let cancelledBeforeIssuance = false;
  let issuedSessions = 0;
  let resolvedOAuthTarget = "reply";
  const oauthEvents = [];
  const oauthRoute = loadTypescriptModule(path.join(root, "app/api/wecom/oauth/callback/route.ts"), {
    "@/lib/prisma": { prisma: {
      wecomAuthorization: { findUnique: async () => oauthAuthorization },
      wecomEmployeeBinding: { findUnique: async () => oauthBinding },
      $transaction: async callback => callback({
        $queryRaw: async () => [],
        wecomAuthorization: { findUnique: async () => cancelledBeforeIssuance ? { ...oauthAuthorization, authorizationStatus: "cancelled" } : oauthAuthorization },
        wecomEmployeeBinding: { findUnique: async () => oauthBinding },
        user: { findUnique: async () => oauthBinding.user }
      })
    } },
    "@/lib/auth/session": { createMarketClawSession: async (_email, subject, _now, version, mustChange, wecom) => { issuedSessions++; assert.equal(subject, "enterprise"); assert.equal(version, 3); assert.equal(mustChange, false); assert.equal(wecom.memberAuthVersion, 7); assert.equal(wecom.enterpriseId, "oauth-enterprise"); return "synthetic-signed-session"; }, MARKETCLAW_SESSION_COOKIE: "marketclaw_v1_session", MARKETCLAW_SESSION_MAX_AGE_SECONDS: 28_800 },
    "@/lib/wecom/employee-onboarding": { onboardAuthorizedSalesMember: async () => null },
    "@/lib/wecom/configuration": { thirdPartyConfiguration: () => ({ suiteId: process.env.WECOM_SUITE_ID, appOrigin: process.env.WECOM_APP_ORIGIN }) },
    "@/lib/wecom/provider-client": { getTrustedEmployeeIdentity: async () => ({ corpId: "oauth-corp", userId: "oauth-user" }) },
    "@/lib/wecom/browser-state": { verifiedWecomOAuthTarget: () => resolvedOAuthTarget, WECOM_OAUTH_STATE_COOKIE: "marketclaw_wecom_oauth_state" },
    "@/lib/wecom/oauth-entry": { wecomOAuthDestination: target => ({ reply: "/wecom-sidebar/reply", advisor: "/wecom-sidebar/advisor", arsenal: "/wecom-sidebar/arsenal", "action-log": "/wecom-sidebar/action-log" })[target] },
    "@/lib/wecom/oauth-observability": { wecomOAuthCorrelation: async () => "synthetic-correlation", logWecomOAuth: (event, details) => oauthEvents.push({ event, details }) }
  });
  const oauthRequest = cookie => ({ nextUrl: new URL("https://market.zhengmu.cn/api/wecom/oauth/callback?code=trusted-code&state=trusted-state"), cookies: { get: () => cookie ? { value: cookie } : undefined } });
  for (const [target, destination] of Object.entries({ reply: "/wecom-sidebar/reply", advisor: "/wecom-sidebar/advisor", arsenal: "/wecom-sidebar/arsenal", "action-log": "/wecom-sidebar/action-log" })) {
    resolvedOAuthTarget = target;
    const oauthSuccess = await oauthRoute.GET(oauthRequest("trusted-state"));
    assert.equal(oauthSuccess.status, 302);
    assert.equal(oauthSuccess.headers.get("location"), `https://market.zhengmu.cn${destination}?wecomOauth=1`);
    assert.doesNotMatch(oauthSuccess.headers.get("location"), /\/login(?:[/?#]|$)/);
    assert.match(oauthSuccess.headers.get("set-cookie") || "", /marketclaw_v1_session=synthetic-signed-session/);
  }
  for (const event of ["WECOM_OAUTH_CODE_RECEIVED", "TENANT_RESOLVED", "MEMBER_RESOLVED", "MARKETCLAW_SESSION_CREATED", "SESSION_COOKIE_ISSUED", "SMART_REPLY_REDIRECTED", "WECOM_TOOLBAR_REDIRECTED"]) {
    assert.ok(oauthEvents.some(item => item.event === event), `missing redacted OAuth event ${event}`);
  }
  resolvedOAuthTarget = "reply";
  cancelledBeforeIssuance = true;
  const raceDenied = await oauthRoute.GET(oauthRequest("trusted-state"));
  assert.match(raceDenied.headers.get("location"), /code=UNAUTHORIZED_ENTERPRISE/);
  assert.equal(issuedSessions, 4, "cancellation between initial identity lookup and issuance must prevent a session");
  cancelledBeforeIssuance = false;
  oauthBinding = null;
  const unbound = await oauthRoute.GET(oauthRequest("trusted-state"));
  assert.match(unbound.headers.get("location"), /code=UNBOUND_EMPLOYEE/);
  oauthBinding = { enterpriseId: "other-enterprise", user: { enterpriseId: "other-enterprise", enabled: true, email: "other@example.invalid" } };
  const crossTenant = await oauthRoute.GET(oauthRequest("trusted-state"));
  assert.match(crossTenant.headers.get("location"), /code=UNBOUND_EMPLOYEE/);
  oauthAuthorization = { enterpriseId: "oauth-enterprise", authorizationStatus: "cancelled", cancelledAt: new Date() };
  const cancelledOauth = await oauthRoute.GET(oauthRequest("trusted-state"));
  assert.match(cancelledOauth.headers.get("location"), /code=UNAUTHORIZED_ENTERPRISE/);

  const providerCredential = { suiteTicketCiphertext: secretStore.encryptWecomCredential("provider-ticket") };
  const providerPrisma = { wecomSuiteCredential: { findUnique: async () => providerCredential } };
  const provider = loadTypescriptModule(path.join(root, "lib/wecom/provider-client.ts"), { "@/lib/prisma": { prisma: providerPrisma } });
  let suiteCalls = 0;
  let exchangeCalls = 0;
  const fetcher = async (url, init) => {
    if (String(url).includes("get_suite_token")) {
      suiteCalls += 1;
      const body = JSON.parse(init.body);
      assert.equal(body.suite_ticket, "provider-ticket");
      assert.equal(body.suite_secret, process.env.WECOM_SUITE_SECRET);
      return new Response(JSON.stringify({ errcode: 0, suite_access_token: "synthetic-suite-access-token", expires_in: 7200 }), { status: 200 });
    }
    if (String(url).includes("get_permanent_code")) {
      exchangeCalls += 1;
      assert.match(String(url), /\/cgi-bin\/service\/v2\/get_permanent_code\?/);
      assert.equal(JSON.parse(init.body).auth_code, "auth-code-provider-test");
      return new Response(JSON.stringify({ errcode: 0, permanent_code: "provider-permanent", auth_corp_info: { corpid: "provider-corp", corp_name: "Provider Corp" }, auth_info: { agent: [{ agentid: 77 }] }, auth_user_info: { userid: "provider-user" } }), { status: 200 });
    }
    throw new Error("unexpected provider URL");
  };
  provider.clearWecomProviderCaches();
  const concurrentTokens = await Promise.all([provider.getSuiteAccessToken(fetcher), provider.getSuiteAccessToken(fetcher)]);
  assert.deepEqual(concurrentTokens, ["synthetic-suite-access-token", "synthetic-suite-access-token"]);
  assert.equal(suiteCalls, 1, "concurrent refresh must collapse to one provider request");
  const providerExchange = await provider.exchangePermanentCode("auth-code-provider-test", fetcher);
  assert.equal(providerExchange.corpId, "provider-corp");
  assert.equal(providerExchange.agentId, "77");
  assert.equal(exchangeCalls, 1);
  assert.match(source("lib/wecom/provider-client.ts"), /\/cgi-bin\/service\/v2\/get_auth_info/);
  assert.match(source("lib/wecom/provider-client.ts"), /\/cgi-bin\/service\/auth\/getuserinfo3rd/);

  const schema = source("prisma/schema.prisma");
  const oauth = source("app/api/wecom/oauth/callback/route.ts");
  const context = source("app/api/channel/wecom-context/route.ts");
  const sdk = source("components/wecom-channel-adapter.tsx");
  const customerCreate = source("app/api/customers/route.ts");
  const adminBinding = source("app/api/admin/wecom-bindings/route.ts");
  const combined = [source("lib/wecom/provider-client.ts"), source("lib/wecom/authorization-service.ts"), oauth, context, sdk].join("\n");
  const installStart = source("app/api/wecom/install/route.ts");
  const installComplete = source("app/api/wecom/install/callback/route.ts");
  const attemptMigration = source("prisma/migrations/20260920143000_wecom_authorization_attempt/migration.sql");
  assert.match(schema, /@@id\(\[suiteId, corpId\]\)/);
  assert.match(schema, /@@unique\(\[enterpriseId, wecomExternalUserId\]\)/);
  assert.match(schema, /model WecomAuthorizationAttempt/);
  assert.match(schema, /authCodeHash\s+String\s+@id/);
  assert.match(attemptMigration, /CREATE TABLE "WecomAuthorizationAttempt"/);
  assert.doesNotMatch(attemptMigration, /DROP TABLE|ALTER TABLE "(?:Enterprise|User|BusinessPack|WecomAuthorization|WecomEmployeeBinding)"/);
  assert.match(oauth, /getTrustedEmployeeIdentity\(code\)/);
  assert.match(oauth, /authorizationStatus !== "active"/);
  assert.match(oauth, /binding\.enterpriseId !== authorization\.enterpriseId/);
  assert.match(adminBinding, /enterpriseId: identity\.enterpriseId/);
  assert.match(context, /await externalCustomerContext\(identity, body\.externalUserId\)/);
  assert.match(customerCreate, /enterpriseId: identity\.enterpriseId/);
  assert.match(sdk, /ww\.register/);
  assert.match(sdk, /ww\.getCurExternalContact/);
  assert.doesNotMatch(sdk, /getCurExternalChat|group_chat_tools/);
  assert.doesNotMatch(combined, /console\.(?:log|info|warn|error)\([^)]*(?:ticket|secret|token|permanent)/i);
  assert.match(sdk, /不会读取聊天原文/);
  assert.match(sdk, /人工发送/);
  assert.match(installStart, /createSelfServiceInstallState\(\)/);
  assert.match(installStart, /WECOM_INSTALL_STATE_COOKIE/);
  assert.match(installStart, /redirect_uri/);
  assert.match(installComplete, /state !== cookieState/);
  assert.match(installComplete, /verifyWecomBrowserState\(state, "install"\)/);
  assert.match(installComplete, /await installAuthorization\(authCode,/);
  assert.match(installComplete, /code=\$\{status\}/);
  assert.match(source("app/wecom/status/page.tsx"), /REAUTHORIZE_REQUIRED/);
  assert.doesNotMatch(source("lib/wecom/authorization-service.ts"), /pendingInstalls|exchangeCache/);
  assert.doesNotMatch(source("lib/wecom/authorization-service.ts"), /enterprise\.find(?:First|Unique)[\s\S]{0,160}name/);

  if (process.env.DATABASE_URL) {
    const parsed = new URL(process.env.DATABASE_URL);
    assert.ok(["127.0.0.1", "localhost"].includes(parsed.hostname) && /test|acceptance|_qa|_ci|_gate/.test(parsed.pathname), "refuse non-test database");
    const { PrismaClient } = require("@prisma/client");
    const db = new PrismaClient();
    const suffix = randomBytes(8).toString("hex");
    const suiteId = `suite-db-${suffix}`;
    const corpId = `corp-db-${suffix}`;
    const enterpriseA = `enterprise-a-${suffix}`;
    const enterpriseB = `enterprise-b-${suffix}`;
    const userA = `user-a-${suffix}`;
    const userB = `user-b-${suffix}`;
    try {
      await db.enterprise.createMany({ data: [{ id: enterpriseA, name: "QA A" }, { id: enterpriseB, name: "QA B" }] });
      await db.user.createMany({ data: [
        { id: userA, enterpriseId: enterpriseA, name: "QA A", email: `${userA}@example.invalid`, role: "admin" },
        { id: userB, enterpriseId: enterpriseB, name: "QA B", email: `${userB}@example.invalid`, role: "sales" }
      ] });
      await db.wecomSuiteCredential.create({ data: { suiteId, suiteTicketCiphertext: "qa-ciphertext", ticketUpdatedAt: new Date() } });
      await db.wecomAuthorization.create({ data: { suiteId, corpId, enterpriseId: enterpriseA, permanentCodeCiphertext: "qa-ciphertext", authorizationStatus: "active", authorizedAt: new Date() } });
      await assert.rejects(db.wecomAuthorization.create({ data: { suiteId, corpId, enterpriseId: enterpriseB, permanentCodeCiphertext: "qa-ciphertext", authorizationStatus: "active", authorizedAt: new Date() } }));
      await assert.rejects(db.wecomEmployeeBinding.create({ data: { suiteId, corpId, enterpriseId: enterpriseA, wecomUserId: `cross-${suffix}`, userId: userB } }));
      await db.wecomEmployeeBinding.create({ data: { suiteId, corpId, enterpriseId: enterpriseA, wecomUserId: `valid-${suffix}`, userId: userA } });

      const processSuiteId = `suite-process-${suffix}`;
      const processDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "marketclaw-wecom-process-"));
      const exchangeCounter = path.join(processDirectory, "exchange-count.txt");
      fs.writeFileSync(exchangeCounter, "", "utf8");
      await db.wecomSuiteCredential.create({ data: { suiteId: processSuiteId, suiteTicketCiphertext: "qa-process-ciphertext", ticketUpdatedAt: new Date() } });
      const counterValue = () => fs.readFileSync(exchangeCounter, "utf8").trim().split(/\r?\n/).filter(Boolean).length;
      const commonWorkerEnvironment = {
        WECOM_SUITE_ID: processSuiteId,
        WECOM_PROCESS_COUNTER_FILE: exchangeCounter,
        WECOM_PROCESS_AGENT_ID: "900001",
        WECOM_PROCESS_AUTH_USER_ID: `process-admin-${suffix}`
      };
      const conflictingEnterpriseId = `process-conflict-enterprise-${suffix}`;
      const conflictingUserId = `process-conflict-user-${suffix}`;
      try {
        const concurrentAuthCode = `process-concurrent-auth-${suffix}`;
        const concurrentEnvironment = {
          ...commonWorkerEnvironment,
          WECOM_PROCESS_AUTH_CODE: concurrentAuthCode,
          WECOM_PROCESS_CORP_ID: `process-concurrent-corp-${suffix}`,
          WECOM_PROCESS_CORP_NAME: "跨进程并发验收企业",
          WECOM_PROCESS_PERMANENT_CODE: `process-concurrent-permanent-${suffix}`
        };
        const concurrentResults = await Promise.all([runAuthorizationWorker(concurrentEnvironment), runAuthorizationWorker(concurrentEnvironment)]);
        assert.deepEqual(concurrentResults.map(result => result.code), [0, 0], `cross-process workers failed: ${concurrentResults.map(result => result.stderr).join(" | ")}`);
        assert.equal(counterValue(), 1, "database claim must allow only one cross-process authorization-code exchange");
        const concurrentHash = createHash("sha256").update(concurrentAuthCode).digest("hex");
        const concurrentAttempt = await db.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash: concurrentHash } });
        assert.equal(concurrentAttempt.status, "completed");
        assert.equal(concurrentAttempt.authCodeCiphertext, null);
        assert.equal(concurrentAttempt.permanentCodeCiphertext, null);

        const crashedAuthCode = `process-crash-auth-${suffix}`;
        const crashedEnvironment = {
          ...commonWorkerEnvironment,
          WECOM_PROCESS_AUTH_CODE: crashedAuthCode,
          WECOM_PROCESS_CORP_ID: `process-crash-corp-${suffix}`,
          WECOM_PROCESS_CORP_NAME: "换码结果不明验收企业",
          WECOM_PROCESS_PERMANENT_CODE: `process-crash-permanent-${suffix}`,
          WECOM_PROCESS_MODE: "crash_after_exchange"
        };
        const crashed = await runAuthorizationWorker(crashedEnvironment);
        assert.equal(crashed.code, 77, "fixture must terminate after provider exchange and before local result persistence");
        const crashedHash = createHash("sha256").update(crashedAuthCode).digest("hex");
        await db.wecomAuthorizationAttempt.update({ where: { authCodeHash: crashedHash }, data: { claimExpiresAt: new Date(Date.now() - 1_000) } });
        const exchangesBeforeOldRetry = counterValue();
        const oldRetry = await runAuthorizationWorker({ ...crashedEnvironment, WECOM_PROCESS_MODE: "success" });
        assert.notEqual(oldRetry.code, 0);
        assert.match(oldRetry.stderr, /WECOM_REAUTHORIZATION_REQUIRED/);
        assert.equal(counterValue(), exchangesBeforeOldRetry, "expired or unknown claim must never re-exchange the old one-time code");
        const crashedAttempt = await db.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash: crashedHash } });
        assert.equal(crashedAttempt.status, "reauthorization_required");
        assert.equal(crashedAttempt.authCodeCiphertext, null);
        assert.equal(crashedAttempt.permanentCodeCiphertext, null);

        const newAuthorization = await runAuthorizationWorker({
          ...commonWorkerEnvironment,
          WECOM_PROCESS_AUTH_CODE: `process-new-auth-${suffix}`,
          WECOM_PROCESS_CORP_ID: `process-crash-corp-${suffix}`,
          WECOM_PROCESS_CORP_NAME: "换码结果不明验收企业",
          WECOM_PROCESS_PERMANENT_CODE: `process-new-permanent-${suffix}`
        });
        assert.equal(newAuthorization.code, 0, newAuthorization.stderr);
        assert.equal(counterValue(), exchangesBeforeOldRetry + 1, "a new administrator authorization must provide the replacement code");

        const failedCorpId = `process-db-failure-corp-${suffix}`;
        const failedUserId = `process-db-failure-admin-${suffix}`;
        const conflictingEmail = `wecom-${createHash("sha256").update(`${processSuiteId}\0${failedCorpId}\0${failedUserId}`).digest("hex").slice(0, 32)}@marketclaw.local`;
        await db.enterprise.create({ data: { id: conflictingEnterpriseId, name: "事务失败夹具企业" } });
        await db.user.create({ data: { id: conflictingUserId, enterpriseId: conflictingEnterpriseId, name: "冲突用户", email: conflictingEmail, role: "admin" } });
        const failedAuthCode = `process-db-failure-auth-${suffix}`;
        const failedEnvironment = {
          ...commonWorkerEnvironment,
          WECOM_PROCESS_AUTH_CODE: failedAuthCode,
          WECOM_PROCESS_CORP_ID: failedCorpId,
          WECOM_PROCESS_CORP_NAME: "数据库失败恢复企业",
          WECOM_PROCESS_PERMANENT_CODE: `process-db-failure-permanent-${suffix}`,
          WECOM_PROCESS_AUTH_USER_ID: failedUserId
        };
        const exchangesBeforeDatabaseFailure = counterValue();
        const failedProvision = await runAuthorizationWorker(failedEnvironment);
        assert.notEqual(failedProvision.code, 0);
        assert.match(failedProvision.stderr, /WECOM_AUTHORIZATION_COMMIT_FAILED/);
        const failedHash = createHash("sha256").update(failedAuthCode).digest("hex");
        const persistedExchange = await db.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash: failedHash } });
        assert.equal(persistedExchange.status, "exchanged");
        assert.equal(persistedExchange.authCodeCiphertext, null);
        assert.ok(persistedExchange.permanentCodeCiphertext);
        await db.user.delete({ where: { id: conflictingUserId } });
        await db.enterprise.delete({ where: { id: conflictingEnterpriseId } });
        const recoveredProvision = await runAuthorizationWorker(failedEnvironment);
        assert.equal(recoveredProvision.code, 0, recoveredProvision.stderr);
        assert.equal(counterValue(), exchangesBeforeDatabaseFailure + 1, "database retry must use the persisted permanent code without exchanging again");

        const authorizationCountBeforeRollbackProbe = await db.wecomAuthorization.count();
        await assert.rejects(db.$transaction(async txClient => {
          await txClient.$executeRawUnsafe('DROP TABLE "WecomAuthorizationAttempt"');
          assert.equal(await txClient.wecomAuthorization.count(), authorizationCountBeforeRollbackProbe, "additive table rollback must leave existing authorizations intact");
          throw new Error("ROLLBACK_MIGRATION_PROBE");
        }), /ROLLBACK_MIGRATION_PROBE/);
        assert.ok(await db.wecomAuthorizationAttempt.count() > 0, "rollback probe must restore the attempt table");
        databaseProcessAcceptance = "PASS";
      } finally {
        await db.user.deleteMany({ where: { id: conflictingUserId } });
        await db.enterprise.deleteMany({ where: { id: conflictingEnterpriseId } });
        const processAuthorizations = await db.wecomAuthorization.findMany({ where: { suiteId: processSuiteId }, select: { enterpriseId: true } });
        const processEnterpriseIds = [...new Set(processAuthorizations.map(item => item.enterpriseId))];
        await db.wecomEmployeeBinding.deleteMany({ where: { suiteId: processSuiteId } });
        await db.wecomAuthorizationAttempt.deleteMany({ where: { suiteId: processSuiteId } });
        await db.wecomDataZoneRuntime.deleteMany({ where: { suiteId: processSuiteId } });
        await db.wecomAuthorization.deleteMany({ where: { suiteId: processSuiteId } });
        await db.businessPack.deleteMany({ where: { enterpriseId: { in: processEnterpriseIds } } });
        await db.user.deleteMany({ where: { enterpriseId: { in: processEnterpriseIds } } });
        await db.enterprise.deleteMany({ where: { id: { in: processEnterpriseIds } } });
        await db.wecomSuiteCredential.delete({ where: { suiteId: processSuiteId } });
        fs.rmSync(processDirectory, { recursive: true, force: true });
      }
    } finally {
      await db.wecomEmployeeBinding.deleteMany({ where: { suiteId } });
      await db.wecomDataZoneRuntime.deleteMany({ where: { suiteId } });
      await db.wecomAuthorization.deleteMany({ where: { suiteId } });
      await db.wecomAuthorizationAttempt.deleteMany({ where: { suiteId } });
      await db.wecomSuiteCredential.deleteMany({ where: { suiteId } });
      await db.user.deleteMany({ where: { id: { in: [userA, userB] } } });
      await db.enterprise.deleteMany({ where: { id: { in: [enterpriseA, enterpriseB] } } });
      await db.$disconnect();
    }
  }

  console.log(JSON.stringify({
    suite: "WECOM_THIRD_PARTY_ACCEPTANCE",
    status: "PASS",
    tests: {
      SUITE_TICKET_RECEIVE: "PASS",
      SUITE_ACCESS_TOKEN: "PASS",
      AUTH_CODE_EXCHANGE: "PASS",
      PERMANENT_CODE_STORAGE: "PASS",
      CORP_ENTERPRISE_BINDING: "PASS",
      REAUTH_IDEMPOTENCY: "PASS",
      INSTALL_CALLBACK_PERSISTENCE: "PASS",
      CONCURRENT_CALLBACK_DEDUPLICATION: "PASS",
      CROSS_PROCESS_DATABASE_CLAIM: databaseProcessAcceptance,
      CRASH_RESTART_REAUTHORIZATION: databaseProcessAcceptance,
      MIGRATION_ROLLBACK_COMPATIBILITY: databaseProcessAcceptance,
      POST_EXCHANGE_COMMIT_RECOVERY: "PASS",
      STRUCTURED_REDACTED_LOGGING: "PASS",
      CANCEL_AUTH: "PASS",
      EMPLOYEE_AUTH: "PASS",
      TENANT_ISOLATION: "PASS",
      EXTERNAL_CONTACT_SCOPE: "PASS"
    }
  }, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });

