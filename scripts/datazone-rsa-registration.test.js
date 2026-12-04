const assert = require("node:assert/strict");
const { constants, createHash, generateKeyPairSync, publicEncrypt } = require("node:crypto");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");

const modules = process.env.DATAZONE_RSA_TEST_MODULES;
const baseline = process.env.DATAZONE_RSA_TEST_BASELINE === "1";
const root = path.resolve(__dirname, "..");

function load(file, overrides) {
  if (!modules) {
    return require("./typescript-module-loader").loadTypescriptModule(path.join(root, file + ".ts"), overrides);
  }
  const requireModule = Module.prototype.require;
  Module.prototype.require = function (name) {
    return Object.hasOwn(overrides, name) ? overrides[name] : requireModule.call(this, name);
  };
  try {
    return require(path.join(modules, file + ".js"));
  } finally {
    Module.prototype.require = requireModule;
  }
}

test("RSA registration is verified before analysis creation", async () => {
  const scope = { enterpriseId: "isolated-enterprise", corpId: "isolated-corp", userId: "sales", wecomUserId: "wecom-sales", suiteId: "suite", agentId: "agent" };
  const registered = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const wrong = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const fingerprint = createHash("sha256").update(registered.publicKey.export({ type: "spki", format: "der" })).digest("hex");
  const pem = pair => pair.privateKey.export({ type: "pkcs8", format: "pem" });
  const secret = "synthetic-message-secret";
  const ciphertext = publicEncrypt({ key: registered.publicKey, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(secret)).toString("base64");
  const provider = {
    getVerifiedExternalContact: async () => ({}),
    getCorpAccessToken: async () => { throw new Error("Network forbidden"); },
    WecomProviderError: class extends Error {}
  };
  const client = load("lib/wecom/datazone-client", { "@/lib/wecom/provider-client": provider });
  let prepared;
  const modelCalls = [];
  const rows = [];
  const prisma = {
    wecomEmployeeBinding: { findMany: async () => [scope] },
    customer: { findFirst: async () => ({ id: "synthetic-customer" }) },
    wecomDataZoneNotification: {
      findFirst: async () => ({ id: "synthetic-notification", notifyIdHash:prepared.map(m=>m.msgid).join(':'), notifyIdCiphertext: "synthetic-notification" }),
      updateMany: async () => ({ count: 1 })
    },
    wecomSmartReplyResult: {
      findFirst: async () => null,
      upsert: async ({ create }) => {
        const row = { ...create, id: "synthetic-result-" + rows.length };
        rows.push(row);
        return row;
      },
      updateMany: async ({ where, data }) => {
        const row = rows.find(item => item.id === where.id && (!where.status || item.status === where.status));
        if (row) Object.assign(row, data);
        return { count: Number(Boolean(row)) };
      }
    }
  };
  require('./prepare-receipt-fixture').withPrepareReceipts(prisma);
  class SalesFlowError extends Error {
    constructor(code, status) { super(code); this.code = code; this.status = status; }
  }
  const service = load("lib/sales/current-conversation-reply", {
    "@/lib/prisma": { prisma },
    "@/lib/sales/api-error": { SalesFlowError },
    "@/lib/wecom/configuration": { configuredSuiteId: () => scope.suiteId },
    "@/lib/wecom/provider-client": provider,
    "@/lib/wecom/secret-store": { decryptWecomCredential: value => value },
    "@/lib/wecom/datazone-knowledge": {
      ensureDataZoneKnowledge: async () => ({ revision: "synthetic-revision", kbId: "synthetic-kb", sources: [] })
    },
    "@/lib/wecom/datazone-client": {
      ...client,
      assertDataZoneAvailable: async () => {},
      callDataZoneProgram: async (corp, ability, input) => {
        assert.equal(corp, scope.corpId);
        if (ability === client.DATAZONE_ABILITIES.prepare) return { status: "KEYS_REQUIRED", messages: prepared };
        assert.equal(ability, client.DATAZONE_ABILITIES.start);
        modelCalls.push(input.messages.every(message => message.secret_key === secret));
        return { status: "ANALYSIS_STARTED", jobid: "synthetic-job-" + modelCalls.length };
      }
    }
  });

  const fingerprintEnv = "WECOM_DATAZONE_CORPS_JSON";
  const pilotEnv = "WECOM_DATAZONE_PILOT_JSON";
  const previous = [process.env[fingerprintEnv], process.env[pilotEnv]];
  process.env[pilotEnv] = JSON.stringify(scope);
  const config = (privateKeys, registeredPublicKeyFingerprints) => ({ privateKeys, registeredPublicKeyFingerprints, programId: "program", modelAbilityId: "model" });
  const message = (id, version = 23) => ({ msgid: id, public_key_ver: version, encrypted_secret_key: ciphertext, msgtype: 1, sender_type: 2, send_time: 1 });

  async function run(name, records, messages, code, correctPlaintext = true) {
    process.env[fingerprintEnv] = JSON.stringify(records);
    prepared = messages;
    const beforeCalls = modelCalls.length;
    const beforeRows = rows.length;
    const invoke = service.currentConversationReply({ enterpriseId: scope.enterpriseId, userId: scope.userId, role: "sales" },
      { customerId: "synthetic-customer", externalUserId: "synthetic-external" });
    if (code) {
      await assert.rejects(invoke, { code, status: 503 });
    } else {
      assert.equal((await invoke).status, "ANALYZING");
      assert.deepEqual(modelCalls.slice(beforeCalls), [correctPlaintext]);
      assert.match(rows.at(-1).jobId, /^synthetic-job-/);
    }
    const newModelTasks = modelCalls.length - beforeCalls;
    const newTaskRows = rows.length - beforeRows;
    assert.equal(newModelTasks, code ? 0 : 1);
    assert.equal(newTaskRows, code ? 0 : 1);
    console.log(JSON.stringify({ name, status: code || "ANALYZING", newModelTasks, newTaskRows }));
  }

  try {
    const corp = scope.corpId;
    const trusted = config({ 23: pem(registered) }, { 23: fingerprint });
    if (baseline) {
      // Original wrong-version pair and the same-version misconfiguration.
      await run("original-wrong-version-key", { [corp]: config({ 23: pem(registered), 24: pem(wrong) }) }, [message("original", 24)], null, false);
      await run("original-same-version-wrong-key", { [corp]: config({ 23: pem(wrong) }) }, [message("same")], null, false);
      return;
    }
    await run("matching-registration", { [corp]: trusted }, [message("correct")], null);
    await run("same-version-wrong-key", { [corp]: config({ 23: pem(wrong) }, { 23: fingerprint }) }, [message("wrong")], "DATAZONE_PUBLIC_KEY_MISMATCH");
    await run("missing-registration", { [corp]: config({ 23: pem(registered) }) }, [message("missing")], "DATAZONE_PUBLIC_KEY_REGISTRATION_MISSING");
    await run("other-corp-registration", { [corp]: config({ 23: pem(registered) }), "another-corp": trusted }, [message("other-corp")], "DATAZONE_PUBLIC_KEY_REGISTRATION_MISSING");
    await run("other-version-registration", { [corp]: config({ 23: pem(registered) }, { 24: fingerprint }) }, [message("other-version")], "DATAZONE_PUBLIC_KEY_REGISTRATION_MISSING");
    await run("original-wrong-version-key", { [corp]: config({ 23: pem(registered), 24: pem(wrong) }, { 23: fingerprint }) }, [message("wrong-version", 24)], "DATAZONE_PUBLIC_KEY_REGISTRATION_MISSING");
    await run("mixed-batch", { [corp]: config({ 23: pem(registered), 24: pem(wrong) }, { 23: fingerprint, 24: fingerprint }) },
      [message("wrong-batch", 24), message("valid-batch")], "DATAZONE_PUBLIC_KEY_MISMATCH");
  } finally {
    for (const [index, name] of [fingerprintEnv, pilotEnv].entries()) {
      if (previous[index] === undefined) delete process.env[name];
      else process.env[name] = previous[index];
    }
  }
});
