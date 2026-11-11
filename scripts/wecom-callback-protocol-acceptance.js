const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const adapterPath = path.join(root, "lib/wecom/callback-service-adapter.ts");
const adapterSource = fs.readFileSync(adapterPath, "utf8");
const commandRouteSource = fs.readFileSync(path.join(root, "app/api/wecom/command/route.ts"), "utf8");
const eventRouteSource = fs.readFileSync(path.join(root, "app/api/wecom/events/route.ts"), "utf8");
const { verifyWecomCallbackPost, verifyWecomCallbackUrl } = loadTypescriptModule(adapterPath);
const { logWecomCallbackVerificationFailure } = loadTypescriptModule(path.join(root, "lib/wecom/callback-observability.ts"));
const routeInstructions = [];
const deferredTasks = [];
// This suite exercises the real protocol adapter and route response contract.
// Installation persistence and background execution have their own acceptance tests.
const commandRoute = loadTypescriptModule(path.join(root, "app/api/wecom/command/route.ts"), {
  "next/server": {
    NextResponse: Response,
    after: task => deferredTasks.push(task)
  },
  "@/lib/wecom/authorization-service": {
    handleWecomInstruction: async message => { routeInstructions.push(message); return "ignored"; },
    wecomInstructionType: () => "ignored",
    logWecomAuthorizationFailure: () => { throw new Error("Unexpected authorization failure in protocol acceptance"); }
  },
  "@/lib/wecom/authorization-notifications": {
    acceptWecomAuthorizationNotification: async () => { throw new Error("Unexpected installation notification in protocol acceptance"); },
    processWecomAuthorizationNotifications: async () => { throw new Error("Unexpected background processing in protocol acceptance"); }
  }
});
const eventsRoute = loadTypescriptModule(path.join(root, "app/api/wecom/events/route.ts"), {
  "next/server": { NextResponse: Response },
  "@/lib/wecom/authorization-service": {},
  "@/lib/wecom/authorization-notifications": {},
  "@/lib/wecom/datazone-notification": {}
});

function alphanumeric(length) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let output = "";
  while (output.length < length) output += alphabet[crypto.randomInt(0, alphabet.length)];
  return output;
}

function encryptMessage(message, key, receiverId) {
  const messageBytes = Buffer.from(message, "utf8");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(messageBytes.length);
  let plain = Buffer.concat([crypto.randomBytes(16), length, messageBytes, Buffer.from(receiverId, "utf8")]);
  const padding = 32 - (plain.length % 32);
  plain = Buffer.concat([plain, Buffer.alloc(padding, padding)]);
  const cipher = crypto.createCipheriv("aes-256-cbc", key, key.subarray(0, 16));
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(plain), cipher.final()]).toString("base64");
}

function signature(token, timestamp, nonce, encrypted) {
  return crypto.createHash("sha1").update([token, timestamp, nonce, encrypted].sort().join(""), "utf8").digest("hex");
}

function postRequest({ token, encrypted, timestamp, nonce, signatureOverride, contentType = "application/xml", bodyOverride, contentLength, omitContentLength = false }) {
  const msgSignature = signatureOverride ?? signature(token, timestamp, nonce, encrypted);
  const url = new URL("https://market.zhengmu.cn/api/wecom/command");
  url.searchParams.set("msg_signature", msgSignature);
  url.searchParams.set("timestamp", timestamp);
  url.searchParams.set("nonce", nonce);
  const body = bodyOverride ?? `<xml><ToUserName><![CDATA[rc9-acceptance.invalid]]></ToUserName><Encrypt><![CDATA[${encrypted}]]></Encrypt></xml>`;
  const headers = { "content-type": contentType };
  if (!omitContentLength) headers["content-length"] = String(contentLength ?? Buffer.byteLength(body, "utf8"));
  return new Request(url, {
    method: "POST",
    headers,
    body
  });
}

const previous = {
  token: process.env.WECOM_CALLBACK_TOKEN,
  aes: process.env.WECOM_ENCODING_AES_KEY,
  suite: process.env.WECOM_SUITE_ID,
  corp: process.env.WECOM_CORP_ID,
  receive: process.env.WECOM_RECEIVE_ID
};

(async () => {
  const token = alphanumeric(48);
  const encodingAesKey = alphanumeric(43);
  const key = Buffer.from(`${encodingAesKey}=`, "base64");
  const receiverId = "ww-rc9-synthetic-receiver";
  const timestamp = "1700000000";
  const nonce = "rc9-synthetic-nonce";
  const eventXml = `<xml><ToUserName><![CDATA[rc9-acceptance.invalid]]></ToUserName><CreateTime>${timestamp}</CreateTime><Event><![CDATA[change_external_contact]]></Event><ChangeType><![CDATA[rc9_acceptance_probe]]></ChangeType><EventID><![CDATA[rc9-idempotency-probe]]></EventID></xml>`;

  process.env.WECOM_CALLBACK_TOKEN = token;
  process.env.WECOM_ENCODING_AES_KEY = encodingAesKey;
  process.env.WECOM_SUITE_ID = receiverId;
  process.env.WECOM_CORP_ID = "ww-rc9-provider-corp";
  delete process.env.WECOM_RECEIVE_ID;

  const encryptedEcho = encryptMessage("synthetic-verification-echo", key, receiverId);
  const validGet = new URLSearchParams({ msg_signature: signature(token, timestamp, nonce, encryptedEcho), timestamp, nonce, echostr: encryptedEcho });
  assert.deepEqual(verifyWecomCallbackUrl(validGet), { ok: true, echo: "synthetic-verification-echo" });

  const providerCorpId = process.env.WECOM_CORP_ID;
  const dataEcho = encryptMessage("synthetic-verification-echo", key, providerCorpId);
  const dataGet = new URLSearchParams({ msg_signature: signature(token, timestamp, nonce, dataEcho), timestamp, nonce, echostr: dataEcho });
  assert.deepEqual(verifyWecomCallbackUrl(dataGet, "data"), { ok: true, echo: "synthetic-verification-echo" });
  assert.deepEqual(verifyWecomCallbackUrl(validGet, "data"), { ok: false, status: "INVALID_RECEIVER", httpStatus: 403 });
  assert.deepEqual(verifyWecomCallbackUrl(dataGet), { ok: false, status: "INVALID_RECEIVER", httpStatus: 403 });
  const forgedDataIdentity = new URLSearchParams(validGet);
  forgedDataIdentity.set("corpid", providerCorpId);
  forgedDataIdentity.set("receiveid", receiverId);
  assert.deepEqual(verifyWecomCallbackUrl(forgedDataIdentity, "data"), { ok: false, status: "INVALID_RECEIVER", httpStatus: 403 });
  delete process.env.WECOM_CORP_ID;
  process.env.WECOM_RECEIVE_ID = providerCorpId;
  assert.deepEqual(verifyWecomCallbackUrl(dataGet, "data"), { ok: false, status: "VERIFICATION_NOT_CONFIGURED", httpStatus: 503 });
  assert.deepEqual(verifyWecomCallbackUrl(validGet), { ok: true, echo: "synthetic-verification-echo" });
  process.env.WECOM_CORP_ID = providerCorpId;
  delete process.env.WECOM_RECEIVE_ID;

  const invalidGet = new URLSearchParams(validGet);
  invalidGet.set("msg_signature", "0".repeat(40));
  assert.deepEqual(verifyWecomCallbackUrl(invalidGet), { ok: false, status: "INVALID_SIGNATURE", httpStatus: 403 });

  const validGetUrl = new URL("https://market.zhengmu.cn/api/wecom/command");
  for (const [keyName, value] of validGet.entries()) validGetUrl.searchParams.set(keyName, value);
  const validGetResponse = await commandRoute.GET(new Request(validGetUrl));
  assert.equal(validGetResponse.status, 200);
  assert.equal(await validGetResponse.text(), "synthetic-verification-echo");
  const invalidGetUrl = new URL(validGetUrl);
  invalidGetUrl.searchParams.set("msg_signature", "0".repeat(40));
  const invalidGetResponse = await commandRoute.GET(new Request(invalidGetUrl));
  assert.equal(invalidGetResponse.status, 403);
  assert.match(invalidGetResponse.headers.get("x-correlation-id") || "", /^[a-f0-9-]{36}$/);
  assert.equal(invalidGetResponse.headers.get("cache-control"), "no-store");

  // A correctly signed challenge for a different receiver must still be rejected.
  const wrongReceiverEcho = encryptMessage("untrusted-receiver-echo", key, "ww-unconfigured-receiver");
  const wrongReceiverGet = new URLSearchParams({
    msg_signature: signature(token, timestamp, nonce, wrongReceiverEcho),
    timestamp,
    nonce,
    echostr: wrongReceiverEcho
  });
  assert.deepEqual(verifyWecomCallbackUrl(wrongReceiverGet), { ok: false, status: "INVALID_RECEIVER", httpStatus: 403 });
  const wrongReceiverGetUrl = new URL("https://market.zhengmu.cn/api/wecom/command");
  wrongReceiverGetUrl.search = wrongReceiverGet.toString();
  const wrongReceiverGetResponse = await commandRoute.GET(new Request(wrongReceiverGetUrl));
  assert.equal(wrongReceiverGetResponse.status, 403);
  assert.equal((await wrongReceiverGetResponse.json()).status, "INVALID_RECEIVER");

  const encryptedPost = encryptMessage(eventXml, key, receiverId);
  const validPost = await verifyWecomCallbackPost(postRequest({ token, encrypted: encryptedPost, timestamp, nonce }));
  assert.equal(validPost.ok, true);
  assert.equal(validPost.httpStatus, 200);
  assert.equal(validPost.response, "success");
  assert.equal(validPost.businessWriteAuthorized, false);

  const invalidPost = await verifyWecomCallbackPost(postRequest({ token, encrypted: encryptedPost, timestamp, nonce, signatureOverride: "0".repeat(40) }));
  assert.deepEqual(invalidPost, { ok: false, status: "INVALID_SIGNATURE", httpStatus: 403 });
  assert.notEqual(validPost.httpStatus, invalidPost.httpStatus);

  const validRouteResponse = await commandRoute.POST(postRequest({ token, encrypted: encryptedPost, timestamp, nonce }));
  const invalidRouteResponse = await commandRoute.POST(postRequest({ token, encrypted: encryptedPost, timestamp, nonce, signatureOverride: "0".repeat(40) }));
  assert.equal(validRouteResponse.status, 200);
  assert.equal(await validRouteResponse.text(), "success");
  assert.equal(invalidRouteResponse.status, 403);
  assert.deepEqual(routeInstructions, [eventXml]);
  assert.equal(deferredTasks.length, 0, "An ignored synthetic event must not schedule installation processing");

  const wrongAesKey = Buffer.from(`${alphanumeric(43)}=`, "base64");
  const wrongAesPayload = encryptMessage(eventXml, wrongAesKey, receiverId);
  const wrongAes = await verifyWecomCallbackPost(postRequest({ token, encrypted: wrongAesPayload, timestamp, nonce }));
  assert.equal(wrongAes.ok, false);
  assert.ok(wrongAes.httpStatus === 400 || wrongAes.httpStatus === 403);

  const wrongReceiverPayload = encryptMessage(eventXml, key, "ww-wrong-receiver");
  const wrongReceiver = await verifyWecomCallbackPost(postRequest({ token, encrypted: wrongReceiverPayload, timestamp, nonce }));
  assert.deepEqual(wrongReceiver, { ok: false, status: "INVALID_RECEIVER", httpStatus: 403 });

  const malformed = await verifyWecomCallbackPost(postRequest({ token, encrypted: encryptedPost, timestamp, nonce, bodyOverride: "<xml><Encrypt>malformed</xml>" }));
  assert.deepEqual(malformed, { ok: false, status: "INVALID_MESSAGE", httpStatus: 400 });

  const oversize = await verifyWecomCallbackPost(postRequest({ token, encrypted: encryptedPost, timestamp, nonce, contentLength: 65537 }));
  assert.deepEqual(oversize, { ok: false, status: "PAYLOAD_TOO_LARGE", httpStatus: 413 });

  const streamedOversize = await verifyWecomCallbackPost(postRequest({
    token,
    encrypted: encryptedPost,
    timestamp,
    nonce,
    bodyOverride: `<xml>${"A".repeat(65537)}</xml>`,
    omitContentLength: true
  }));
  assert.deepEqual(streamedOversize, { ok: false, status: "PAYLOAD_TOO_LARGE", httpStatus: 413 });

  const wrongContentType = await verifyWecomCallbackPost(postRequest({ token, encrypted: encryptedPost, timestamp, nonce, contentType: "application/json" }));
  assert.deepEqual(wrongContentType, { ok: false, status: "INVALID_CONTENT_TYPE", httpStatus: 415 });

  const wrongMethod = new Request("https://market.zhengmu.cn/api/wecom/command", { method: "PUT" });
  assert.deepEqual(await verifyWecomCallbackPost(wrongMethod), { ok: false, status: "METHOD_NOT_ALLOWED", httpStatus: 405 });

  const duplicateFirst = await verifyWecomCallbackPost(postRequest({ token, encrypted: encryptedPost, timestamp, nonce }));
  const duplicateRetry = await verifyWecomCallbackPost(postRequest({ token, encrypted: encryptedPost, timestamp, nonce }));
  assert.deepEqual(duplicateRetry, duplicateFirst);
  assert.equal(duplicateRetry.duplicateSafe, true);
  assert.equal(duplicateRetry.businessWriteAuthorized, false);

  assert.doesNotMatch(adapterSource, /@prisma|PrismaClient|battle-store|BattleRecord|console\.(?:log|info|warn|error)/);
  assert.match(commandRouteSource, /verifyWecomCallbackPost\(request\)/);
  assert.match(eventRouteSource, /verifyWecomCallbackPost\(request, "data"\)/);
  assert.doesNotMatch(adapterSource + commandRouteSource + eventRouteSource, new RegExp(token, "g"));
  assert.doesNotMatch(adapterSource + commandRouteSource + eventRouteSource, new RegExp(encodingAesKey, "g"));

  const diagnosticRecords = [];
  const previousWarn = console.warn;
  try {
    console.warn = (...args) => diagnosticRecords.push(args);
    const correlationId = logWecomCallbackVerificationFailure({ status: "INVALID_RECEIVER", httpStatus: 403, elapsedMs: 12.6 });
    assert.equal(diagnosticRecords[0][1].correlationId, correlationId);
    logWecomCallbackVerificationFailure({
      status: token,
      httpStatus: 999,
      elapsedMs: Number.NaN,
      token,
      encodingAesKey,
      nonce,
      echostr: encryptedEcho,
      message: eventXml
    });
  } finally {
    console.warn = previousWarn;
  }
  assert.equal(diagnosticRecords.length, 2);
  const diagnosticText = JSON.stringify(diagnosticRecords);
  for (const privateValue of [token, encodingAesKey, nonce, encryptedEcho, eventXml]) {
    assert.equal(diagnosticText.includes(privateValue), false, "Callback diagnostics must omit credentials and callback payloads");
  }
  for (const [eventName, record] of diagnosticRecords) {
    assert.equal(eventName, "wecom_callback_verification_failure");
    assert.deepEqual(Object.keys(record).sort(), ["correlationId", "elapsedMs", "httpStatus", "method", "path", "phase", "route", "status", "timestamp"]);
    assert.equal(record.path, "/api/wecom/command");
    assert.equal(Number.isNaN(Date.parse(record.timestamp)), false);
    assert.match(record.correlationId, /^[a-f0-9-]{36}$/);
    assert.equal(record.route, "command");
    assert.equal(record.method, "GET");
  }
  assert.equal(diagnosticRecords[0][1].status, "INVALID_RECEIVER");
  assert.equal(diagnosticRecords[0][1].httpStatus, 403);
  assert.equal(diagnosticRecords[0][1].elapsedMs, 13);
  assert.equal(diagnosticRecords[1][1].status, "UNCLASSIFIED");
  assert.equal(diagnosticRecords[1][1].httpStatus, 500);
  assert.equal(diagnosticRecords[1][1].elapsedMs, null);

  // Both real GET handlers must preserve their protocol body while emitting only
  // the fixed diagnostic fields. These are synthetic challenges, not Tencent evidence.
  const invalidCipher = Buffer.alloc(16).toString("base64");
  const invalidCipherParams = new URLSearchParams({ msg_signature: signature(token, timestamp, nonce, invalidCipher), timestamp, nonce, echostr: invalidCipher });
  const invalidParameterParams = new URLSearchParams(validGet);
  invalidParameterParams.set("timestamp", "invalid");
  const getCases = [
    ["success", validGet, 200, "synthetic-verification-echo", "complete"],
    ["signature", invalidGet, 403, "INVALID_SIGNATURE", "signature"],
    ["receiver", wrongReceiverGet, 403, "INVALID_RECEIVER", "receiver"],
    ["decryption", invalidCipherParams, 400, "INVALID_CIPHERTEXT", "decryption"],
    ["missing", new URLSearchParams(), 400, "MISSING_PARAMETERS", "parameters"],
    ["invalid", invalidParameterParams, 400, "INVALID_PARAMETERS", "parameters"],
    ["configuration", validGet, 503, "VERIFICATION_NOT_CONFIGURED", "configuration"],
    ["repeat-success", validGet, 200, "synthetic-verification-echo", "complete"]
  ];
  const correlationIds = new Set();
  let getDiagnosticChecks = 0;
  for (const [routeName, route] of [["command", commandRoute], ["events", eventsRoute]]) {
    for (const [name, params, expectedStatus, expectedBody, expectedPhase] of getCases) {
      const records = [];
      const previousInfo = console.info;
      const originalWarn = console.warn;
      const url = new URL(`https://market.zhengmu.cn/api/wecom/${routeName}`);
      url.search = params.toString();
      if (routeName === "events" && ["success", "repeat-success", "configuration", "signature", "invalid"].includes(name)) {
        url.search = dataGet.toString();
        if (name === "signature") url.searchParams.set("msg_signature", "0".repeat(40));
        if (name === "invalid") url.searchParams.set("timestamp", "invalid");
      }
      url.searchParams.set("auth_code", "synthetic-private-auth-code");
      let response;
      try {
        console.info = (...args) => records.push(args);
        console.warn = (...args) => records.push(args);
        if (name === "configuration") delete process.env.WECOM_CALLBACK_TOKEN;
        response = await route.GET(new Request(url, { headers: { Cookie: "synthetic-private-cookie", Authorization: "synthetic-private-bearer" } }));
      } finally {
        process.env.WECOM_CALLBACK_TOKEN = token;
        console.info = previousInfo;
        console.warn = originalWarn;
      }
      assert.equal(response.status, expectedStatus);
      assert.equal(await response.text(), expectedStatus === 200 ? expectedBody : JSON.stringify({ status: expectedBody }));
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(records.length, 1);
      const [event, record] = records[0];
      assert.equal(event, expectedStatus === 200 ? "wecom_callback_verification_success" : "wecom_callback_verification_failure");
      assert.deepEqual(Object.keys(record).sort(), ["correlationId", "elapsedMs", "httpStatus", "method", "path", "phase", "route", "status", "timestamp"]);
      assert.equal(record.correlationId, response.headers.get("x-correlation-id"));
      assert.match(record.correlationId, /^[a-f0-9-]{36}$/);
      assert.equal(correlationIds.has(record.correlationId), false);
      correlationIds.add(record.correlationId);
      assert.equal(record.route, routeName);
      assert.equal(record.path, `/api/wecom/${routeName}`);
      assert.equal(record.phase, expectedPhase);
      assert.equal(record.method, "GET");
      assert.equal(record.httpStatus, expectedStatus);
      assert.equal(record.status, expectedStatus === 200 ? "URL_VERIFIED" : expectedBody);
      assert.equal(Number.isNaN(Date.parse(record.timestamp)), false);
      assert.ok(Number.isFinite(record.elapsedMs) && record.elapsedMs >= 0);
      const serialized = JSON.stringify(records);
      for (const secret of [token, encodingAesKey, nonce, encryptedEcho, dataEcho, receiverId, providerCorpId, "synthetic-verification-echo", "synthetic-private-auth-code", "synthetic-private-cookie", "synthetic-private-bearer"]) {
        assert.equal(serialized.includes(secret), false, "GET diagnostics must not contain request or decrypted fields");
      }
      getDiagnosticChecks++;
    }
  }
  // Real route calls: a valid signature must not allow a SuiteID, customer ID,
  // or query-selected identity to replace the configured provider identity.
  let dataIdentityRouteChecks = 0;
  for (const untrustedReceiver of [receiverId, "ww-synthetic-customer", "ww-unconfigured-receiver"]) {
    const encrypted = encryptMessage("synthetic-private-echo", key, untrustedReceiver);
    const url = new URL("https://market.zhengmu.cn/api/wecom/events");
    url.search = new URLSearchParams({ msg_signature: signature(token, timestamp, nonce, encrypted), timestamp, nonce, echostr: encrypted, corpid: untrustedReceiver }).toString();
    const response = await eventsRoute.GET(new Request(url));
    assert.equal(response.status, 403);
    assert.equal((await response.json()).status, "INVALID_RECEIVER");
    dataIdentityRouteChecks++;
  }
  const missingCorpUrl = new URL("https://market.zhengmu.cn/api/wecom/events");
  missingCorpUrl.search = dataGet.toString();
  delete process.env.WECOM_CORP_ID;
  try {
    const response = await eventsRoute.GET(new Request(missingCorpUrl));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).status, "VERIFICATION_NOT_CONFIGURED");
    dataIdentityRouteChecks++;
  } finally { process.env.WECOM_CORP_ID = providerCorpId; }
  assert.deepEqual(routeInstructions, [eventXml], "GET verification must not enter authorization handling");
  assert.equal(deferredTasks.length, 0);

  console.log(JSON.stringify({
    suite: "WECOM_CALLBACK_PROTOCOL_ACCEPTANCE",
    status: "PASS",
    tests: {
      validGetSignatureAndDecrypt: "PASS",
      invalidGetSignatureRejected: "PASS",
      getRouteIntegration: "PASS",
      wrongGetReceiverRejected: "PASS",
      validEncryptedPost: "PASS",
      invalidPostSignatureRejected: "PASS",
      postRouteIntegration: "PASS",
      validInvalidPostDiffer: "PASS",
      wrongAesRejected: "PASS",
      wrongReceiverRejected: "PASS",
      malformedBodyRejected: "PASS",
      oversizeBodyRejected: "PASS",
      streamedOversizeBodyRejected: "PASS",
      invalidContentTypeRejected: "PASS",
      invalidMethodRejected: "PASS",
      duplicateNoDoubleWrite: "PASS",
      syntheticBusinessWriteAuthorized: false,
      credentialAndLogRedaction: "PASS",
      callbackVerificationDiagnosticsRedaction: "PASS"
    },
    credentialValueOutput: false,
    getDiagnosticChecks,
    dataIdentityAdapterChecks: 6,
    dataIdentityRouteChecks
  }));
})().finally(() => {
  if (previous.token === undefined) delete process.env.WECOM_CALLBACK_TOKEN; else process.env.WECOM_CALLBACK_TOKEN = previous.token;
  if (previous.aes === undefined) delete process.env.WECOM_ENCODING_AES_KEY; else process.env.WECOM_ENCODING_AES_KEY = previous.aes;
  if (previous.suite === undefined) delete process.env.WECOM_SUITE_ID; else process.env.WECOM_SUITE_ID = previous.suite;
  if (previous.corp === undefined) delete process.env.WECOM_CORP_ID; else process.env.WECOM_CORP_ID = previous.corp;
  if (previous.receive === undefined) delete process.env.WECOM_RECEIVE_ID; else process.env.WECOM_RECEIVE_ID = previous.receive;
});

