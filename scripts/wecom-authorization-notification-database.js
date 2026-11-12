const assert = require("node:assert/strict");
const { createHash, randomBytes } = require("node:crypto");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const suiteName = "WECOM_AUTHORIZATION_NOTIFICATION_DATABASE";
let currentCheck = "database_guard";

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function deferred() {
  let resolve;
  const promise = new Promise(accept => { resolve = accept; });
  return { promise, resolve };
}

async function bounded(promise, milliseconds, message) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), milliseconds); })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    return { suite: suiteName, status: "NOT_RUN_NO_DATABASE_URL", databaseTestsExecuted: false };
  }
  const target = new URL(process.env.DATABASE_URL);
  assert.ok(["127.0.0.1", "localhost"].includes(target.hostname)
    && /test|acceptance|_qa|_ci|_gate/.test(target.pathname), "refuse a non-local or non-test database");

  const { PrismaClient } = require("@prisma/client");
  const db = new PrismaClient();
  const peer = new PrismaClient();
  const suffix = randomBytes(12).toString("hex");
  const suiteId = `notification-db-${suffix}`;
  const enterprisePrefix = `Synthetic notification DB ${suffix}`;
  const initialEventSecond = Math.floor(Date.now() / 1000) - 60;
  const checks = {};
  const releases = [];
  const inFlight = new Set();
  const calls = new Map();
  const responses = new Map();
  const originalFetch = globalThis.fetch;
  // This is a separate test process. Never import real provider credentials or .env files.
  Object.assign(process.env, {
    WECOM_SUITE_ID: suiteId,
    WECOM_SUITE_SECRET: randomBytes(32).toString("base64url"),
    WECOM_CREDENTIAL_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    WECOM_APP_ORIGIN: "https://notification-database.invalid",
    MARKETCLAW_SESSION_SECRET: randomBytes(48).toString("base64url")
  });
  globalThis.fetch = async () => { throw new Error("UNEXPECTED_PROVIDER_NETWORK_CALL"); };

  const provider = {
    clearWecomProviderCaches() {},
    async getAuthInfo() { return { agentId: "900001" }; },
    async exchangePermanentCode(code) {
      assert.ok(responses.has(code), "only an explicitly registered synthetic code may be exchanged");
      calls.set(code, (calls.get(code) || 0) + 1);
      const value = responses.get(code);
      return typeof value === "function" ? value() : value;
    }
  };
  function runtime(client) {
    // Independent service/module instances share only PostgreSQL and the provider double.
    const loaderPath = require.resolve("./typescript-module-loader");
    delete require.cache[loaderPath];
    const { loadTypescriptModule } = require(loaderPath);
    const overrides = { "@/lib/prisma": { prisma: client }, "@/lib/wecom/provider-client": provider };
    return {
      service: loadTypescriptModule(path.join(root, "lib/wecom/authorization-service.ts"), overrides),
      notifications: loadTypescriptModule(path.join(root, "lib/wecom/authorization-notifications.ts"), overrides),
      secrets: loadTypescriptModule(path.join(root, "lib/wecom/secret-store.ts"), overrides)
    };
  }
  function track(promise) {
    inFlight.add(promise);
    promise.then(() => inFlight.delete(promise), () => inFlight.delete(promise));
    return promise;
  }
  function details(corpId, label) {
    return {
      corpId, corpName: `${enterprisePrefix} ${label}`,
      permanentCode: randomBytes(32).toString("base64url"),
      agentId: "900001", authUserId: null, rawAuthInfo: {}
    };
  }
  function createMessage(code, second = initialEventSecond) {
    return `<xml><SuiteId>${suiteId}</SuiteId><InfoType>create_auth</InfoType><TimeStamp>${second}</TimeStamp><AuthCode>${code}</AuthCode></xml>`;
  }
  function cancelMessage(corpId, second) {
    return `<xml><SuiteId>${suiteId}</SuiteId><InfoType>cancel_auth</InfoType><TimeStamp>${second}</TimeStamp><AuthCorpId>${corpId}</AuthCorpId></xml>`;
  }
  function holdExchange(code, result) {
    const started = deferred();
    const release = deferred();
    releases.push(release.resolve);
    responses.set(code, async () => { started.resolve(); await release.promise; return result; });
    return { started: started.promise, release: release.resolve };
  }
  async function authorization(corpId) {
    return db.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId, corpId } } });
  }

  let measuredStageMilliseconds;
  try {
    await db.$connect();
    await peer.$connect();
    await db.wecomSuiteCredential.create({
      data: { suiteId, suiteTicketCiphertext: "synthetic-unused-suite-ticket", ticketUpdatedAt: new Date() }
    });
    const first = runtime(db);
    const second = runtime(peer);

    currentCheck = "durable_stage_and_concurrent_redelivery";
    const slowCode = `notification-slow-${suffix}`;
    const slowCorp = `notification-slow-corp-${suffix}`;
    const slowResult = details(slowCorp, "slow provider");
    const slow = holdExchange(slowCode, slowResult);
    const stageStart = performance.now();
    const accepted = await first.service.acceptWecomAuthorizationNotification(createMessage(slowCode));
    measuredStageMilliseconds = Math.round(performance.now() - stageStart);
    assert.equal(calls.get(slowCode) || 0, 0, "receipt acceptance must not call the provider");
    const durable = await peer.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash: hash(slowCode) } });
    const receipt = await peer.wecomAuthorizationNotification.findUnique({ where: { eventKey: accepted.eventKey } });
    assert.equal(durable.status, "pending");
    assert.ok(durable.authCodeCiphertext && durable.authCodeCiphertext !== slowCode, "the durable code must be encrypted");
    assert.equal(first.secrets.decryptWecomCredential(durable.authCodeCiphertext), slowCode);
    assert.equal(receipt.status, "pending", "a second database connection must observe the committed receipt");
    currentCheck = "concurrent_redelivery";
    const redeliveryResults = await Promise.allSettled(Array.from({ length: 6 }, (_, index) =>
      (index % 2 ? first : second).service.acceptWecomAuthorizationNotification(createMessage(slowCode, initialEventSecond + index))));
    // A cold/local connection pool may exceed the deliberately bounded 200 ms
    // transaction wait. That response must fail closed; provider redelivery must
    // converge on the same durable receipt without extending the code lifetime.
    for (const result of redeliveryResults) {
      if (result.status === "rejected") {
        assert.equal(result.reason.code, "WECOM_AUTHORIZATION_STAGE_FAILED");
        assert.equal(result.reason.cause?.code, "P2028");
      }
    }
    const redeliveries = [];
    for (let index = 0; index < redeliveryResults.length; index++) {
      const result = redeliveryResults[index];
      redeliveries.push(result.status === "fulfilled" ? result.value
        : await first.service.acceptWecomAuthorizationNotification(createMessage(slowCode, initialEventSecond + index)));
    }
    assert.ok(redeliveries.every(value => value.eventKey === accepted.eventKey));
    assert.equal(await db.wecomAuthorizationAttempt.count({ where: { suiteId, authCodeHash: hash(slowCode) } }), 1);
    assert.equal(await db.wecomAuthorizationNotification.count({ where: { suiteId, authCodeHash: hash(slowCode) } }), 1);
    const afterRetry = await db.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash: hash(slowCode) } });
    assert.equal(afterRetry.expiresAt.getTime(), durable.expiresAt.getTime(), "redelivery must not extend a one-time code's lifetime");
    checks.DURABLE_STAGE_AND_CONCURRENT_DEDUPLICATION = "PASS";
    checks.BOUNDED_WAIT_FAILURE_REDELIVERY = "PASS";

    currentCheck = "slow_provider_and_atomic_exchange_claim";
    const running = track(first.service.resumeWecomAuthorizationNotification(accepted.eventKey));
    await bounded(slow.started, 5000, "provider fixture did not start");
    const competing = await bounded(second.service.resumeWecomAuthorizationNotification(accepted.eventKey), 5000, "competing claim did not settle");
    assert.equal(competing, "deferred");
    assert.equal(calls.get(slowCode), 1, "independent database clients must share one exchange owner");
    assert.equal(await authorization(slowCorp), null, "a withheld provider response must not activate an enterprise");
    slow.release();
    assert.equal(await bounded(running, 5000, "slow provider fixture did not finish after release"), "completed");
    assert.equal((await authorization(slowCorp)).authorizationStatus, "active");
    assert.equal(calls.get(slowCode), 1);
    checks.STAGE_INDEPENDENT_OF_SLOW_PROVIDER = "PASS";
    checks.DATABASE_EXCHANGE_CLAIM = "PASS";

    currentCheck = "persisted_exchange_recovery";
    const recoveryCode = `notification-recovery-${suffix}`;
    const recoveryCorp = `notification-recovery-corp-${suffix}`;
    const recoveryResult = details(recoveryCorp, "persisted exchange");
    const recoveryReceipt = await first.service.acceptWecomAuthorizationNotification(createMessage(recoveryCode, initialEventSecond + 5));
    // Model the exact durable state after exchange persistence and before provisioning.
    // No provider response is registered: any accidental exchange will fail this test.
    await db.wecomAuthorizationAttempt.update({
      where: { authCodeHash: hash(recoveryCode) },
      data: {
        status: "exchanged", authCodeCiphertext: null,
        permanentCodeCiphertext: first.secrets.encryptWecomCredential(recoveryResult.permanentCode),
        corpId: recoveryCorp, corpName: recoveryResult.corpName,
        agentId: recoveryResult.agentId, authUserId: null, claimToken: null, claimExpiresAt: null
      }
    });
    assert.equal(await second.service.resumeWecomAuthorizationNotification(recoveryReceipt.eventKey), "completed");
    assert.equal(calls.get(recoveryCode) || 0, 0, "recovery must use the stored permanent code, not exchange the old AuthCode");
    const recovered = await db.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash: hash(recoveryCode) } });
    assert.equal(recovered.status, "completed");
    assert.equal(recovered.authCodeCiphertext, null);
    assert.equal(recovered.permanentCodeCiphertext, null);
    assert.equal((await authorization(recoveryCorp)).authorizationStatus, "active");
    checks.EXCHANGED_RECOVERY_WITHOUT_REEXCHANGE = "PASS";

    currentCheck = "cancel_before_first_provision";
    const cancelledCode = `notification-cancelled-${suffix}`;
    const cancelledCorp = `notification-cancelled-corp-${suffix}`;
    const cancelledResult = details(cancelledCorp, "cancelled first installation");
    const cancelled = holdExchange(cancelledCode, cancelledResult);
    const cancelledReceipt = await first.service.acceptWecomAuthorizationNotification(createMessage(cancelledCode, initialEventSecond + 10));
    const cancelledRun = track(first.service.resumeWecomAuthorizationNotification(cancelledReceipt.eventKey));
    await bounded(cancelled.started, 5000, "cancelled provider fixture did not start");
    await second.service.cancelAuthorization(cancelMessage(cancelledCorp, initialEventSecond + 11));
    assert.equal(await authorization(cancelledCorp), null);
    assert.equal(await db.wecomAuthorizationNotification.count({ where: { suiteId, corpId: cancelledCorp, eventType: "cancel_auth" } }), 1,
      "cancellation must survive even before an authorization row exists");
    cancelled.release();
    assert.equal(await bounded(cancelledRun, 5000, "cancelled fixture did not settle"), "superseded");
    assert.equal(await authorization(cancelledCorp), null, "late provisioning must not resurrect the cancelled first installation");
    assert.equal(await db.enterprise.count({ where: { name: cancelledResult.corpName } }), 0, "blocked provisioning must not leave a partial enterprise");
    const stopped = await db.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash: hash(cancelledCode) } });
    assert.equal(stopped.status, "reauthorization_required");
    assert.equal(stopped.authCodeCiphertext, null);
    assert.equal(stopped.permanentCodeCiphertext, null);
    checks.CANCEL_TOMBSTONE_BLOCKS_FIRST_PROVISION = "PASS";

    currentCheck = "later_create_and_stale_cancel";
    const laterCode = `notification-later-${suffix}`;
    const laterResult = details(cancelledCorp, "later legitimate authorization");
    responses.set(laterCode, laterResult);
    await first.service.acceptWecomAuthorizationNotification(createMessage(laterCode, initialEventSecond + 12));
    const drained = await second.notifications.processWecomAuthorizationNotifications({ limit: 5 });
    assert.equal(drained.completed, 1);
    const later = await authorization(cancelledCorp);
    assert.equal(later.authorizationStatus, "active");
    assert.equal(later.lastAuthCodeHash, hash(laterCode));
    await first.service.cancelAuthorization(cancelMessage(cancelledCorp, initialEventSecond + 11));
    await first.service.cancelAuthorization(cancelMessage(cancelledCorp, initialEventSecond + 10));
    const afterOldCancellation = await authorization(cancelledCorp);
    assert.equal(afterOldCancellation.authorizationStatus, "active", "duplicate and first-delivery stale cancellations must preserve newer authorization");
    assert.equal(afterOldCancellation.lastAuthCodeHash, later.lastAuthCodeHash);
    assert.equal(afterOldCancellation.permanentCodeCiphertext, later.permanentCodeCiphertext);
    checks.LATER_CREATE_AND_STALE_CANCEL_ORDERING = "PASS";
  } finally {
    for (const release of releases) release();
    await Promise.allSettled([...inFlight]);
    const checkBeforeCleanup = currentCheck;
    currentCheck = "fixture_cleanup";
    try {
      const ownedAuthorizations = await db.wecomAuthorization.findMany({ where: { suiteId }, select: { enterpriseId: true } });
      const enterpriseIds = [...new Set(ownedAuthorizations.map(value => value.enterpriseId))];
      const ownedEnterprises = await db.enterprise.findMany({
        where: { id: { in: enterpriseIds }, name: { startsWith: enterprisePrefix } }, select: { id: true }
      });
      assert.equal(ownedEnterprises.length, enterpriseIds.length, "cleanup refuses an enterprise outside this fixture's ownership");
      await db.wecomEmployeeBinding.deleteMany({ where: { suiteId } });
      await db.wecomAuthorizationNotification.deleteMany({ where: { suiteId } });
      await db.wecomAuthorizationAttempt.deleteMany({ where: { suiteId } });
      await db.wecomDataZoneRuntime.deleteMany({ where: { suiteId } });
      await db.wecomAuthorization.deleteMany({ where: { suiteId } });
      await db.businessPack.deleteMany({ where: { enterpriseId: { in: enterpriseIds } } });
      // All provider doubles use authUserId=null: this suite must create no identities.
      assert.equal(await db.user.count({ where: { enterpriseId: { in: enterpriseIds } } }), 0);
      await db.enterprise.deleteMany({ where: { id: { in: enterpriseIds } } });
      await db.wecomSuiteCredential.deleteMany({ where: { suiteId } });
      assert.equal(await db.wecomAuthorizationNotification.count({ where: { suiteId } }), 0);
      assert.equal(await db.wecomAuthorizationAttempt.count({ where: { suiteId } }), 0);
      checks.OWN_FIXTURE_CLEANUP = "PASS";
      currentCheck = checkBeforeCleanup;
    } finally {
      globalThis.fetch = originalFetch;
      await Promise.allSettled([db.$disconnect(), peer.$disconnect()]);
    }
  }
  return {
    suite: suiteName, status: "PASS", databaseTestsExecuted: true,
    stageMilliseconds: measuredStageMilliseconds, productionCallbackTimingVerified: false,
    providerTransport: "SYNTHETIC_NO_NETWORK", tests: checks, credentialValuesOutput: false
  };
}

main().then(result => {
  process.stdout.write(`${JSON.stringify(result)}\n`);
}).catch(error => {
  const rawCode = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  const code = /^(?:P\d{4}|WECOM_[A-Z0-9_]+|ERR_ASSERTION)$/.test(rawCode) ? rawCode : "TEST_FAILED";
  // Prisma errors and assertion values can contain connection details or synthetic
  // secrets; report only a fixed check name and allowlisted error code.
  const causeCode = /^(?:P\d{4}|WECOM_[A-Z0-9_]+)$/.test(error.cause?.code || "") ? error.cause.code : undefined;
  const transactionFailure = /Unable to start a transaction/.test(error.cause?.meta?.error || "") ? "POOL_WAIT_TIMEOUT"
    : /expired|timeout/i.test(error.cause?.meta?.error || "") ? "TRANSACTION_TIMEOUT" : undefined;
  process.stderr.write(`${JSON.stringify({ suite: suiteName, status: "FAIL", check: currentCheck, code, causeCode, transactionFailure, credentialValuesOutput: false })}\n`);
  process.exitCode = 1;
});
