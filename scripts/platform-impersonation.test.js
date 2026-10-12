const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");

test("signs a distinct platform impersonation context without converting it into an enterprise user", async () => {
  const previousSecret = process.env.MARKETCLAW_SESSION_SECRET;
  process.env.MARKETCLAW_SESSION_SECRET = "platform-impersonation-test-secret-with-32-bytes";
  try {
    const sessions = loadTypescriptModule(path.join(root, "lib/auth/session.ts"));
    const startedAt = Date.now();
    const token = await sessions.createPlatformImpersonationSession({
      email: "owner@example.invalid",
      impersonationId: "impersonation_test_1",
      enterpriseId: "tenant_a",
      startedAt,
      now: startedAt
    });
    const claims = await sessions.verifyMarketClawSession(token, startedAt + 1);
    assert.deepEqual({
      version: claims.version,
      email: claims.email,
      subject: claims.subject,
      impersonationId: claims.impersonationId,
      enterpriseId: claims.enterpriseId,
      impersonationStartedAt: claims.impersonationStartedAt
    }, {
      version: 3,
      email: "owner@example.invalid",
      subject: "platform_impersonation",
      impersonationId: "impersonation_test_1",
      enterpriseId: "tenant_a",
      impersonationStartedAt: startedAt
    });
    const [payload, signature] = token.split(".");
    assert.equal(await sessions.verifyMarketClawSession(`${payload}x.${signature}`, startedAt + 1), null);
  } finally {
    if (previousSecret === undefined) delete process.env.MARKETCLAW_SESSION_SECRET;
    else process.env.MARKETCLAW_SESSION_SECRET = previousSecret;
  }
});

test("keeps platform, enterprise and impersonation identities server-derived and mutually exclusive", async () => {
  const previousMode = process.env.AUTH_MODE;
  process.env.AUTH_MODE = "required";
  let session = { version: 2, email: "owner@example.invalid", subject: "platform", issuedAt: 1, expiresAt: 2 };
  let impersonationEnded = false;
  let enterpriseStatus = "active";
  const users = {
    "admin-a@example.invalid": { id: "admin-a", name: "A管理员", email: "admin-a@example.invalid", enabled: true, role: "admin", enterpriseId: "tenant-a", enterprise: { name: "企业A", enterpriseStatus: "active" }, identity: { id: "identity-admin-a", enabled: true, authVersion: 0, mustChangePassword: false } },
    "sales-a@example.invalid": { id: "sales-a", name: "A销售", email: "sales-a@example.invalid", enabled: true, role: "sales", enterpriseId: "tenant-a", enterprise: { name: "企业A", enterpriseStatus: "active" }, identity: { id: "identity-sales-a", enabled: true, authVersion: 0, mustChangePassword: false } }
  };
  const prisma = {
    user: { findUnique: async ({ where }) => users[where.email] || null },
    platformAdmin: { findUnique: async ({ where }) => where.email === "owner@example.invalid" ? {
      id: "platform-1",
      name: "平台管理员",
      email: where.email,
      enabled: true,
      identity: { id: "identity-platform-1", enabled: true, authVersion: 0, mustChangePassword: false }
    } : null },
    platformImpersonationSession: { findFirst: async ({ where }) => {
      if (impersonationEnded || where.id !== "imp-1" || where.platformAdminId !== "platform-1" || where.enterpriseId !== "tenant-a" || where.endedAt !== null) return null;
      return { id: "imp-1", startedAt: new Date(1_700_000_000_000), enterprise: { id: "tenant-a", name: "企业A", enterpriseStatus } };
    } }
  };
  try {
    const auth = loadTypescriptModule(path.join(root, "lib/auth-mode.ts"), {
      "@/lib/prisma": { prisma },
      "next/headers": { cookies: async () => ({ get: () => ({ value: "signed" }) }) },
      "@/lib/auth/session": {
        MARKETCLAW_SESSION_COOKIE: "marketclaw_v1_session",
        verifyMarketClawSession: async () => session
      }
    });
    assert.equal((await auth.requirePlatformAdminIdentity()).role, "platform_admin");
    await assert.rejects(auth.requireAdminIdentity(), auth.AuthenticationRequiredError);

    session = { version: 3, email: "owner@example.invalid", subject: "platform_impersonation", impersonationId: "imp-1", enterpriseId: "tenant-a", impersonationStartedAt: 1_700_000_000_000, issuedAt: 1_700_000_000_000, expiresAt: 1_700_000_100_000 };
    const impersonated = await auth.requireAdminIdentity();
    assert.equal(impersonated.identitySource, "platform_impersonation");
    assert.equal(impersonated.enterpriseId, "tenant-a");
    assert.equal(impersonated.userId, null);
    await assert.rejects(auth.requireApplicationIdentity(), auth.AuthenticationRequiredError);
    await assert.rejects(auth.requirePlatformAdminIdentity(), auth.AuthenticationRequiredError);

    impersonationEnded = true;
    await assert.rejects(auth.requireAdminIdentity(), auth.AuthenticationRequiredError);
    impersonationEnded = false;

    session = { version: 2, email: "admin-a@example.invalid", subject: "enterprise", authVersion: 0, issuedAt: 1, expiresAt: 2 };
    const enterpriseAdmin = await auth.requireAdminIdentity();
    assert.equal(enterpriseAdmin.identitySource, "enterprise");
    assert.equal(enterpriseAdmin.enterpriseId, "tenant-a");
    users["admin-a@example.invalid"].enterprise.enterpriseStatus = "disabled";
    await assert.rejects(auth.requireApplicationIdentity(), auth.AuthenticationRequiredError);
    users["admin-a@example.invalid"].enterprise.enterpriseStatus = "active";

    session = { version: 3, email: "owner@example.invalid", subject: "platform_impersonation", impersonationId: "imp-1", enterpriseId: "tenant-a", impersonationStartedAt: 1_700_000_000_000, issuedAt: 1_700_000_000_000, expiresAt: 1_700_000_100_000 };
    enterpriseStatus = "archived";
    await assert.rejects(auth.requirePlatformImpersonationIdentity(), auth.AuthenticationRequiredError);
    enterpriseStatus = "active";

    session = { version: 2, email: "sales-a@example.invalid", subject: "enterprise", authVersion: 0, issuedAt: 1, expiresAt: 2 };
    await assert.rejects(auth.requireAdminIdentity(), auth.AuthorizationRequiredError);
  } finally {
    if (previousMode === undefined) delete process.env.AUTH_MODE;
    else process.env.AUTH_MODE = previousMode;
  }
});

test("binds entry, exit, UI and admin writes to the explicit impersonation contract", () => {
  const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
  const platformPage = read("app/platform/page.tsx");
  const enterpriseTable = read("components/platform/enterprise-lifecycle-table.tsx");
  const adminShell = read("components/admin/admin-shell.tsx");
  const enterRoute = read("app/api/platform/impersonation/route.ts");
  const exitRoute = read("app/api/platform/impersonation/exit/route.ts");
  const adminRoute = read("app/api/admin/route.ts");
  const knowledgeRoute = read("app/api/admin/knowledge/route.ts");
  const schema = read("prisma/schema.prisma");
  const migration = read("prisma/migrations/20260926150000_platform_enterprise_impersonation/migration.sql");

  assert.match(platformPage + enterpriseTable, /进入企业/);
  assert.match(platformPage, /POST[\s\S]*\/api\/platform\/impersonation/);
  assert.match(adminShell, /平台代管模式/);
  assert.match(adminShell, /当前企业/);
  assert.match(adminShell, /当前操作者：平台管理员/);
  assert.match(adminShell, /退出代管/);
  assert.match(enterRoute, /requirePlatformAdminIdentity\(\)/);
  assert.match(enterRoute, /beginPlatformImpersonation/);
  assert.match(exitRoute, /requirePlatformImpersonationIdentity\(\)/);
  assert.match(exitRoute, /endPlatformImpersonation/);
  assert.match(exitRoute, /createMarketClawSession\(identity\.userEmail, "platform"\)/);
  assert.match(adminRoute + knowledgeRoute, /recordPlatformImpersonationOperation/);
  assert.match(schema, /model PlatformImpersonationSession/);
  assert.match(schema, /model PlatformImpersonationAudit/);
  assert.doesNotMatch(migration, /\bDROP\b|TRUNCATE|DELETE FROM|UPDATE\s+"(?:User|Enterprise)"/i);
});
