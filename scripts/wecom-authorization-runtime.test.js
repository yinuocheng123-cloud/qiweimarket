const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const runtimeEnvironment = {
  NEXT_RUNTIME: "nodejs",
  MARKETCLAW_WECOM_NOTIFICATION_WORKER: "true",
  WECOM_SUITE_ID: "wwsynthetic_runtime_suite"
};

function loadIsolatedTypescript(relativePath, globals) {
  const filename = path.join(root, relativePath);
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename
  }).outputText;
  const context = vm.createContext({ exports: {}, Error, ...globals });
  vm.runInContext(output, context, { filename });
  return context;
}

function runtimeFixture(environment, scan = async () => undefined) {
  const imports = [];
  const scans = [];
  const logs = [];
  const timers = [];
  const serviceDependencies = new Set([
    "@/lib/wecom/self-service-install", "@/lib/prisma", "@/lib/wecom/configuration", "@/lib/wecom/secret-store",
    "@/lib/wecom/provider-client", "@/lib/wecom/tenant-binding-intent",
    "@/lib/wecom/browser-state", "@/lib/wecom/member-identity"
  ]);
  let service;
  // Use the real sanitizing logger without constructing Prisma or provider clients.
  const loadService = () => service ??= loadIsolatedTypescript("lib/wecom/authorization-service.ts", {
    console: { error: (...args) => logs.push(args) },
    require(name) {
      if (name === "node:crypto") return crypto;
      if (serviceDependencies.has(name)) return {};
      throw new Error(`Unexpected authorization logger dependency: ${name}`);
    }
  }).exports;
  const context = loadIsolatedTypescript("instrumentation.ts", {
    process: { env: { ...environment } },
    setInterval(callback, milliseconds) {
      const timer = { callback, milliseconds, unrefs: 0, unref() { this.unrefs += 1; } };
      timers.push(timer);
      return timer;
    },
    require(name) {
      imports.push(name);
      if (name === "node:crypto") return crypto;
      if (name === "@/lib/wecom/authorization-service") return loadService();
      if (name === "@/lib/wecom/authorization-notifications") return {
        processWecomAuthorizationNotifications: async options => { scans.push(options); return scan(); }
      };
      throw new Error(`Unexpected instrumentation dependency: ${name}`);
    }
  });
  return {
    register: context.exports.register, imports, scans, logs, timers,
    dispose() {
      delete context.__marketclawWecomNotificationTimer;
      timers.length = 0;
    }
  };
}

const flushAsyncWork = () => new Promise(resolve => setImmediate(resolve));

test("instrumentation skips all worker imports without a runtime flag, on edge, or without a suite", async t => {
  for (const overrides of [
    { MARKETCLAW_WECOM_NOTIFICATION_WORKER: undefined },
    { NEXT_RUNTIME: "edge" },
    { WECOM_SUITE_ID: "   " }
  ]) {
    const app = runtimeFixture({ ...runtimeEnvironment, ...overrides });
    t.after(() => app.dispose());
    await app.register();
    assert.equal(app.imports.length, 0);
    assert.equal(app.scans.length, 0);
    assert.equal(app.timers.length, 0);
  }
});

test("the supported start entrypoint enables recovery only in the server child", () => {
  const calls = [];
  const environment = { AUTH_MODE: "required", NODE_ENV: "development" };
  const filename = path.join(root, "scripts/start.js");
  vm.runInNewContext(fs.readFileSync(filename, "utf8"), {
    __dirname: path.dirname(filename),
    process: { env: environment, execPath: process.execPath, argv: [process.execPath, filename] },
    require(name) {
      if (name === "path") return path;
      if (name === "fs") return { existsSync: () => false };
      if (name === "child_process") return { spawn: (...args) => { calls.push(args); return { on() {} }; } };
      throw new Error(`Unexpected start dependency: ${name}`);
    }
  }, { filename });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1][1], "start");
  assert.equal(calls[0][2].env.MARKETCLAW_WECOM_NOTIFICATION_WORKER, "true");
  assert.equal(environment.MARKETCLAW_WECOM_NOTIFICATION_WORKER, undefined);
});

test("runtime registration starts one recovery pass and reuses one unref timer", async t => {
  const app = runtimeFixture(runtimeEnvironment);
  t.after(() => app.dispose());
  await Promise.all([app.register(), app.register()]);
  assert.equal(app.scans.length, 1);
  assert.equal(app.scans[0].limit, 5);
  assert.equal(app.timers.length, 1);
  assert.equal(app.timers[0].milliseconds, 10_000);
  assert.equal(app.timers[0].unrefs, 1);
  await app.register();
  assert.equal(app.scans.length, 1);
  assert.equal(app.timers.length, 1);
});

test("an asynchronous recovery failure is safely logged and the next interval retries", async t => {
  const privateMessage = "synthetic-private-provider-response";
  const privateCause = "synthetic-private-credential-value";
  let remainingFailures = 1;
  const app = runtimeFixture(runtimeEnvironment, async () => {
    await Promise.resolve();
    if (remainingFailures-- > 0) throw new Error(privateMessage, { cause: new Error(privateCause) });
  });
  t.after(() => app.dispose());
  await app.register();
  await flushAsyncWork();
  assert.equal(app.scans.length, 1);
  assert.equal(app.logs.length, 1);
  const [event, record] = app.logs[0];
  assert.equal(event, "wecom_authorization_failure");
  assert.equal(record.route, "notification");
  assert.equal(record.operation, "recover_notifications");
  assert.equal(record.instructionType, "create_auth");
  assert.equal(record.errorCode, "UNCLASSIFIED");
  assert.equal(record.causeCode, "UNCLASSIFIED");
  const output = JSON.stringify(app.logs);
  assert.equal(output.includes(privateMessage), false, "Recovery diagnostics must omit raw provider responses");
  assert.equal(output.includes(privateCause), false, "Recovery diagnostics must omit credential values");
  app.timers[0].callback();
  await flushAsyncWork();
  assert.equal(app.scans.length, 2);
  assert.equal(app.logs.length, 1);
});

// These execute the real register and logger in isolated VM globals. No real
// timers, environment mutation, database connections, or provider calls occur.
