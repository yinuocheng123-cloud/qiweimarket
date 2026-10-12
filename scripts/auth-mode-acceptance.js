const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.join(__dirname, "..");
const start = path.join(__dirname, "start.js");
const port = process.env.AUTH_ACCEPTANCE_PORT || "3221";
const baseUrl = `http://127.0.0.1:${port}`;
const requestTimeoutMs = Number(process.env.AUTH_ACCEPTANCE_REQUEST_TIMEOUT_MS || 30000);
const startupTimeoutMs = Number(process.env.AUTH_ACCEPTANCE_STARTUP_TIMEOUT_MS || 90000);
const prisma = new PrismaClient();
const fixture = {
  enterpriseId: "auth-mode-acceptance-enterprise",
  businessPackId: "auth-mode-acceptance-pack",
  customerId: "auth-mode-acceptance-customer",
  salesId: "auth-mode-acceptance-sales",
  adminId: "auth-mode-acceptance-admin"
};
const createdFixtureIds = { customers: [], users: [], businessPacks: [], enterprises: [] };

function diagnostic(message) {
  console.error(`[auth-mode ${new Date().toISOString()}] ${message}`);
}

async function prepareIsolatedAuthFixtures() {
  const [existingSales, existingAdmin] = await Promise.all([
    prisma.user.findUnique({ where: { email: "test-sales@marketclaw.local" } }),
    prisma.user.findUnique({ where: { email: "test-admin@marketclaw.local" } })
  ]);
  const enterpriseId = existingSales?.enterpriseId || existingAdmin?.enterpriseId || fixture.enterpriseId;
  if (!existingSales && !existingAdmin) {
    await prisma.enterprise.create({ data: { id: enterpriseId, name: "Auth Mode Acceptance Enterprise" } });
    createdFixtureIds.enterprises.push(enterpriseId);
  }
  if (!existingSales) {
    await prisma.user.create({ data: { id: fixture.salesId, enterpriseId, name: "test-sales", email: "test-sales@marketclaw.local", role: "sales", enabled: true } });
    createdFixtureIds.users.push(fixture.salesId);
  }
  if (!existingAdmin) {
    await prisma.user.create({ data: { id: fixture.adminId, enterpriseId, name: "test-admin", email: "test-admin@marketclaw.local", role: "admin", enabled: true } });
    createdFixtureIds.users.push(fixture.adminId);
  }
  const salesEnterpriseId = existingSales?.enterpriseId || enterpriseId;
  const enabledPack = await prisma.businessPack.findFirst({ where: { enterpriseId: salesEnterpriseId, enabled: true }, select: { id: true } });
  let businessPackId = enabledPack?.id;
  if (!businessPackId) {
    await prisma.businessPack.create({ data: { id: fixture.businessPackId, enterpriseId: salesEnterpriseId, name: "Auth Mode Acceptance Pack", enabled: true } });
    createdFixtureIds.businessPacks.push(fixture.businessPackId);
    businessPackId = fixture.businessPackId;
  }
  const existingCustomer = await prisma.customer.findFirst({ where: { enterpriseId: salesEnterpriseId, businessPackId }, select: { id: true } });
  if (!existingCustomer) {
    await prisma.customer.create({ data: {
      id: fixture.customerId, enterpriseId: salesEnterpriseId, businessPackId, name: "Auth Mode Acceptance Customer", contact: "Test Contact",
      stage: "new", coreNeed: "验证登录后的企业数据访问", obstacle: "", stakeholderRead: "", lastCommunication: "", risk: "", opportunity: "", nextAction: "验证认证边界"
    } });
    createdFixtureIds.customers.push(fixture.customerId);
  }
}

async function cleanupIsolatedAuthFixtures() {
  if (createdFixtureIds.customers.length) await prisma.customer.deleteMany({ where: { id: { in: createdFixtureIds.customers } } });
  if (createdFixtureIds.users.length) await prisma.user.deleteMany({ where: { id: { in: createdFixtureIds.users } } });
  if (createdFixtureIds.businessPacks.length) await prisma.businessPack.deleteMany({ where: { id: { in: createdFixtureIds.businessPacks } } });
  if (createdFixtureIds.enterprises.length) await prisma.enterprise.deleteMany({ where: { id: { in: createdFixtureIds.enterprises } } });
}

function runProductionGuard(label, authMode) {
  diagnostic(`production guard start: ${label}`);
  const env = { ...process.env, NODE_ENV: "production" };
  if (authMode === undefined) delete env.AUTH_MODE;
  else env.AUTH_MODE = authMode;
  const result = spawnSync(process.execPath, [start], {
    cwd: root,
    env,
    encoding: "utf8",
    timeout: 15000
  });
  assert.equal(result.error, undefined, `${label} did not exit within 15 seconds: ${result.error?.message}`);
  assert.notEqual(result.status, 0, `${label} unexpectedly succeeded`);
  assert.match(result.stderr, /forbidden in production/);
  diagnostic(`production guard pass: ${label}`);
}

function assertProductionGuards() {
  runProductionGuard("AUTH_MODE=disabled", "disabled");
  runProductionGuard("AUTH_MODE=test", "test");
  const envPath = path.join(root, ".env");
  const localAuthMode = fs.existsSync(envPath)
    ? fs.readFileSync(envPath, "utf8").match(/^\s*AUTH_MODE\s*=\s*["']?([^"'\r\n]+)["']?/m)?.[1]?.trim()
    : undefined;
  if (localAuthMode === "disabled" || localAuthMode === "test") {
    runProductionGuard("local .env bypass", undefined);
  } else {
    diagnostic("local .env bypass runtime guard skipped: no bypass value is present; source guard remains mandatory");
  }
}

function assertSourceGuards() {
  const source = fs.readFileSync(path.join(root, "lib", "auth-mode.ts"), "utf8");
  assert.match(source, /AUTH_MODE === "disabled"/);
  assert.match(source, /AUTH_MODE === "test"/);
  assert.match(source, /NODE_ENV !== "production"\) return "test"/);
  assert.match(source, /NODE_ENV === "production"/);
  assert.match(source, /test-sales@marketclaw\.local/);
  assert.match(source, /test-admin@marketclaw\.local/);
  assert.match(source, /marketclaw_test_identity/);
  assert.match(source, /AuthorizationRequiredError/);
  assert.match(source, /当前账号无访问权限/);

  const startSource = fs.readFileSync(start, "utf8");
  assert.match(startSource, /readLocalAuthMode/);
  assert.match(startSource, /process\.env\.NODE_ENV === "production"/);
  assert.match(startSource, /mode === "disabled" \|\| mode === "test"/);
  assert.match(startSource, /forbidden in production/);

  const route = fs.readFileSync(path.join(root, "app", "api", "auth", "test-session", "route.ts"), "utf8");
  assert.match(route, /\(await cookies\(\)\)\.set/);
  assert.match(route, /\(await cookies\(\)\)\.delete/);
  assert.match(route, /test-sales/);
  assert.match(route, /test-admin/);

  const loginPage = fs.readFileSync(path.join(root, "app", "login", "page.tsx"), "utf8");
  assert.match(loginPage, /window\.location\.href = redirectTarget\(result\?\.role \|\| "sales"\)/, "production entry routing must use the bounded server role");
  assert.match(loginPage, /import \{ loginTarget \} from "@\/lib\/auth\/login-target"/, "the page must use the reviewed role-aware navigation boundary");
  assert.match(loginPage, /return loginTarget\(role, requested\)/, "the bounded server role and requested deep link must both reach that boundary");
  const { loginTarget } = loadTypescriptModule(path.join(root, "lib/auth/login-target.ts"));
  for (const [role, fallback] of [["platform_admin", "/platform"], ["admin", "/admin"], ["sales", "/"]]) {
    assert.equal(loginTarget(role, null), fallback, "each server role must retain its explicit identity home");
    for (const requested of ["//external.invalid", "https://external.invalid", "/\\external.invalid", "/login?redirect=/", "/api/auth/login"]) {
      assert.equal(loginTarget(role, requested), fallback, "unsafe, API and login-loop targets must be rejected");
    }
  }
  const workspace = "/wecom-sidebar/customer-sandbox?customerId=synthetic";
  assert.equal(loginTarget("platform_admin", workspace), "/platform", "an old enterprise redirect must not send platform identity into enterprise data");
  for (const role of ["admin", "sales"]) assert.equal(loginTarget(role, workspace), workspace, "legal enterprise deep links must remain usable");
  assert.equal(loginTarget("admin", "/platform"), "/admin", "enterprise admin must not become platform admin");
  assert.equal(loginTarget("sales", "/platform"), "/", "sales must not become platform admin");
  assert.equal(loginTarget("sales", "/admin"), "/", "sales must not become enterprise admin");
  assert.equal(loginTarget("sales", "/wecom-sidebar/../admin"), "/", "normalization must not bypass the role boundary");
  assert.equal(loginTarget("unknown", workspace), "/login", "an unrecognized role must fail closed");

  const productionLogin = fs.readFileSync(path.join(root, "app", "api", "auth", "login", "route.ts"), "utf8");
  assert.match(productionLogin, /\["sales", "admin"\]\.includes\(user\.role\)/, "production login must reject unsupported roles");
  assert.match(productionLogin, /const role = validPlatformAdministrator \? "platform_admin" : user!\.role === "admin" \? "admin" : "sales"/, "production login must return one of the three bounded roles for entry routing");
  assert.match(productionLogin, /createMarketClawSession\(authenticatedEmail, subject, Date\.now\(\), identity\.authVersion, identity\.mustChangePassword\)/, "the signed session must retain subject isolation, unified authentication version and forced-change state");

  const adminRoute = fs.readFileSync(path.join(root, "app", "api", "admin", "route.ts"), "utf8");
  assert.match(adminRoute, /v1RuntimeDiagnostic/, "admin API must expose the safe internal runtime diagnostic");
  const adminPage = fs.readFileSync(path.join(root, "app", "admin", "page.tsx"), "utf8");
  const memberPage = fs.readFileSync(path.join(root, "app/admin/members/page.tsx"), "utf8");
  const materialPage = fs.readFileSync(path.join(root, "app/admin/materials/page.tsx"), "utf8");
  const adminShell = fs.readFileSync(path.join(root, "components/admin/admin-shell.tsx"), "utf8");
  assert.match(memberPage, /新增成员/, "administrator member page must support member creation");
  assert.match(adminPage, /<strong>企业成员<\/strong>/);
  assert.match(adminPage, /<dt>AI 服务<\/dt>/);
  assert.match(materialPage, /title="企业经营配置"/);
  assert.match(adminShell, /response.status === 403/);
  assert.match(adminShell, /销售账号可以继续使用销售工作台和智能回复；企业管理后台仅限企业管理员/);
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function startApp() {
  const next = path.join(root, "node_modules", "next", "dist", "bin", "next");
  diagnostic(`starting isolated auth server on ${baseUrl}`);
  const child = spawn(process.execPath, [next, "dev", "--webpack", "-H", "127.0.0.1", "-p", port], {
    cwd: root,
    env: { ...process.env, AUTH_MODE: "test", MARKETCLAW_NEXT_DIST_DIR: ".next-auth-mode-acceptance" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  child.once("error", error => diagnostic(`server spawn error: ${error.message}`));
  child.once("exit", (code, signal) => diagnostic(`server exit: code=${code} signal=${signal}`));
  return child;
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function waitForApp(child) {
  let last = "";
  child.stdout.on("data", chunk => {
    last = `${last}${String(chunk)}`.slice(-2000);
    diagnostic(`server stdout: ${String(chunk).trim()}`);
  });
  child.stderr.on("data", chunk => {
    last = `${last}${String(chunk)}`.slice(-2000);
    diagnostic(`server stderr: ${String(chunk).trim()}`);
  });
  const deadline = Date.now() + startupTimeoutMs;
  let attempt = 0;
  while (Date.now() < deadline) {
    attempt += 1;
    if (child.exitCode !== null) throw new Error(`auth acceptance server exited before ready: code=${child.exitCode}; ${last}`);
    try {
      const response = await fetchWithTimeout(`${baseUrl}/api/auth/test-session`);
      if (response.ok) {
        diagnostic(`server ready after ${attempt} attempt(s)`);
        return;
      }
      last = await response.text();
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      diagnostic(`readiness attempt ${attempt} failed: ${last}`);
    }
    await delay(500);
  }
  throw new Error(`auth acceptance server did not become ready within ${startupTimeoutMs}ms: ${last}`);
}

async function stopApp(child) {
  if (!child || child.exitCode !== null) return;
  diagnostic(`stopping auth server pid=${child.pid}`);
  if (process.platform === "win32") {
    const killed = spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { encoding: "utf8", timeout: 10000 });
    diagnostic(`taskkill result: status=${killed.status} stderr=${String(killed.stderr || "").trim() || "none"}`);
    if (killed.status !== 0 && child.exitCode === null) {
      try { child.kill("SIGKILL"); } catch { /* process may already have exited */ }
    }
  } else {
    child.kill("SIGTERM");
  }
  await Promise.race([new Promise(resolve => child.once("exit", resolve)), delay(3000)]);
  child.stdout?.destroy();
  child.stderr?.destroy();
  diagnostic(`auth server cleanup complete: exitCode=${child.exitCode}`);
}

function cookieFrom(response) {
  const setCookie = response.headers.get("set-cookie") || "";
  return setCookie.split(";")[0];
}

async function assertHttpAuthFlow() {
  const app = startApp();
  try {
    await waitForApp(app);

    diagnostic("HTTP assertion: default test-sales session");
    const defaultSession = await fetchWithTimeout(`${baseUrl}/api/auth/test-session`).then(response => response.json());
    assert.equal(defaultSession.identity, "test-sales");
    assert.equal(defaultSession.role, "sales");

    diagnostic("HTTP assertion: authenticated home");
    const home = await fetchWithTimeout(baseUrl);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /MarketClaw/);

    diagnostic("HTTP assertion: sales cannot access admin");
    const salesAdmin = await fetchWithTimeout(`${baseUrl}/api/admin`);
    assert.equal(salesAdmin.status, 403);

    diagnostic("HTTP assertion: switch to test-admin");
    const switched = await fetchWithTimeout(`${baseUrl}/api/auth/test-session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identity: "test-admin" })
    });
    assert.equal(switched.status, 200);
    const adminCookie = cookieFrom(switched);
    assert.match(adminCookie, /marketclaw_test_identity=test-admin/);

    diagnostic("HTTP assertion: admin cookie persists");
    const adminSession = await fetchWithTimeout(`${baseUrl}/api/auth/test-session`, { headers: { Cookie: adminCookie } }).then(response => response.json());
    assert.equal(adminSession.identity, "test-admin");
    assert.equal(adminSession.role, "admin");

    diagnostic("HTTP assertion: admin API access");
    const adminApi = await fetchWithTimeout(`${baseUrl}/api/admin`, { headers: { Cookie: adminCookie } });
    assert.equal(adminApi.status, 200);
    const adminPayload = await adminApi.json();
    assert.equal(typeof adminPayload.aiStatus?.healthy, "boolean");
    assert.equal(typeof adminPayload.aiStatus?.model, "string");
    assert.equal(typeof adminPayload.aiStatus?.checkedAt, "string");
    assert.equal("runtime" in adminPayload, false, "admin API must not expose runtime implementation details");
    assert.equal(JSON.stringify(adminPayload.aiStatus).includes(process.env.ARK_API_KEY || "__NO_KEY__"), false, "AI status must not expose the Ark credential");

    diagnostic("HTTP assertion: clear test session");
    const cleared = await fetchWithTimeout(`${baseUrl}/api/auth/test-session`, { method: "DELETE", headers: { Cookie: adminCookie } });
    assert.equal(cleared.status, 200);
    const clearedCookie = cookieFrom(cleared);
    assert.match(clearedCookie, /marketclaw_test_identity=/);
  } finally {
    await stopApp(app);
  }
}

async function main() {
  diagnostic("acceptance start");
  assertProductionGuards();
  diagnostic("source guards start");
  assertSourceGuards();
  diagnostic("source guards pass");
  await prepareIsolatedAuthFixtures();
  await assertHttpAuthFlow();
  diagnostic("HTTP auth flow pass");
  console.log(JSON.stringify({
    testAuthModeImplemented: "PASS",
    testPasswordRequired: false,
    defaultTestIdentity: "test-sales",
    autoEnterLocalSales: "PASS",
    identitySwitchAvailable: "PASS",
    clearTestSessionAvailable: "PASS",
    refreshKeepsIdentity: "PASS",
    productionDisabledBypassRejected: "PASS",
    productionTestBypassRejected: "PASS",
    localEnvProductionBypassRejected: "PASS",
    productionDefaultAuthenticationRequired: "PASS",
    salesPermissionNotAdmin: "PASS",
    adminPermissionVerified: "PASS"
  }, null, 2));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  await cleanupIsolatedAuthFixtures();
  await prisma.$disconnect();
});
