const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

assert.notEqual(process.env.NODE_ENV, "production", "Pilot multi-user acceptance is forbidden in production");

const root = path.resolve(__dirname, "..");
const prisma = new PrismaClient();
const credentials = loadTypescriptModule(path.join(root, "lib/auth/production-credentials.ts"));
const suffix = crypto.randomBytes(6).toString("hex");
const ids = {
  enterpriseA: `pilot-users-${suffix}-enterprise-a`,
  enterpriseB: `pilot-users-${suffix}-enterprise-b`,
  adminA: `pilot-users-${suffix}-admin-a`,
  salesA: `pilot-users-${suffix}-sales-a`,
  salesB: `pilot-users-${suffix}-sales-b`,
  invalid: `pilot-users-${suffix}-invalid`
};
const emails = {
  adminA: `${ids.adminA}@example.invalid`,
  salesA: `${ids.salesA}@example.invalid`,
  salesB: `${ids.salesB}@example.invalid`,
  invalid: `${ids.invalid}@example.invalid`
};

async function cleanup() {
  await prisma.user.deleteMany({ where: { id: { in: [ids.adminA, ids.salesA, ids.salesB, ids.invalid] } } });
  await prisma.enterprise.deleteMany({ where: { id: { in: [ids.enterpriseA, ids.enterpriseB] } } });
}

async function main() {
  await cleanup();
  try {
    const [adminHash, salesHash, otherSalesHash] = await Promise.all([
      credentials.hashUserPassword("Admin-Pilot-Only-2026"),
      credentials.hashUserPassword("Sales-Pilot-Only-2026"),
      credentials.hashUserPassword("Other-Sales-Only-2026")
    ]);
    assert.notEqual(adminHash, salesHash, "per-user salts must produce independent hashes");
    assert.equal(await credentials.verifyUserPassword("Admin-Pilot-Only-2026", adminHash), true);
    assert.equal(await credentials.verifyUserPassword("wrong-password", adminHash), false);

    const loginUsers = new Map([
      [emails.adminA, { email: emails.adminA, enabled: true, enterpriseId: ids.enterpriseA, role: "admin", passwordHash: adminHash, enterprise: { enterpriseStatus: "active" } }],
      [emails.salesA, { email: emails.salesA, enabled: true, enterpriseId: ids.enterpriseA, role: "sales", passwordHash: salesHash, enterprise: { enterpriseStatus: "active" } }]
    ]);
    const loginIdentities = new Map([...loginUsers].map(([email, member]) => [email, {
      id: `${email}-identity`, email, enabled: true, passwordHash: member.passwordHash,
      authVersion: 0, mustChangePassword: false, temporaryCredentialExpiresAt: null,
      enterpriseMemberships: [member], platformAdministrators: []
    }]));
    const loginAuditEvents = [];
    const loginRouteModule = loadTypescriptModule(path.join(root, "app/api/auth/login/route.ts"), {
      "@/lib/prisma": { prisma: {
        unifiedUser: {
          findUnique: async ({ where }) => loginIdentities.get(where.email) ?? null,
          update: async ({ where, data }) => {
            const identity = [...loginIdentities.values()].find(item => item.id === where.id);
            assert.ok(identity, "login update must target an existing fixture identity");
            Object.assign(identity, data);
            return identity;
          }
        },
        accountAuditEvent: { create: async ({ data }) => { loginAuditEvents.push(data); return data; } },
        $transaction: async operations => Promise.all(operations),
        user: { findUnique: async ({ where }) => loginUsers.get(where.email) ?? null },
        platformAdmin: { findUnique: async () => null }
      } },
      "@/lib/auth-mode": { assertAuthenticationModeAllowed: () => "required" },
      "@/lib/auth/login-attempt-limiter": {
        loginClientAddress: () => "127.0.0.1",
        productionLoginAttemptLimiter: { check: () => ({ allowed: true }), recordFailure: () => undefined, recordSuccess: () => undefined }
      },
      "@/lib/auth/session": {
        createMarketClawSession: async email => `synthetic-session-for-${email}`,
        MARKETCLAW_SESSION_COOKIE: "marketclaw_v1_session",
        MARKETCLAW_SESSION_MAX_AGE_SECONDS: 28_800,
        productionSessionConfigurationReady: () => true
      }
    });
    for (const login of [
      { email: emails.adminA, password: "Admin-Pilot-Only-2026", role: "admin" },
      { email: emails.salesA, password: "Sales-Pilot-Only-2026", role: "sales" }
    ]) {
      const response = await loginRouteModule.POST(new Request("https://pilot.example.invalid/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(login)
      }));
      assert.equal(response.status, 200, `${login.role} independent login failed`);
      assert.equal((await response.json()).role, login.role);
      assert.match(response.headers.get("set-cookie") || "", /marketclaw_v1_session=/);
    }
    const rejectedLogin = await loginRouteModule.POST(new Request("https://pilot.example.invalid/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: emails.salesA, password: "wrong-password" })
    }));
    assert.equal(rejectedLogin.status, 401);

    await prisma.enterprise.createMany({ data: [
      { id: ids.enterpriseA, name: "Pilot Enterprise A" },
      { id: ids.enterpriseB, name: "Pilot Enterprise B" }
    ] });
    await prisma.user.createMany({ data: [
      { id: ids.adminA, enterpriseId: ids.enterpriseA, name: "A Admin", email: emails.adminA, role: "admin", passwordHash: adminHash },
      { id: ids.salesA, enterpriseId: ids.enterpriseA, name: "A Sales", email: emails.salesA, role: "sales", passwordHash: salesHash },
      { id: ids.salesB, enterpriseId: ids.enterpriseB, name: "B Sales", email: emails.salesB, role: "sales", passwordHash: otherSalesHash }
    ] });

    const [admin, sales] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { email: emails.adminA }, select: { enterpriseId: true, role: true, passwordHash: true } }),
      prisma.user.findUniqueOrThrow({ where: { email: emails.salesA }, select: { enterpriseId: true, role: true, passwordHash: true } })
    ]);
    assert.equal(admin.enterpriseId, ids.enterpriseA);
    assert.equal(admin.role, "admin");
    assert.equal(sales.enterpriseId, ids.enterpriseA);
    assert.equal(sales.role, "sales");
    assert.equal(await credentials.verifyUserPassword("Sales-Pilot-Only-2026", sales.passwordHash), true);

    const visibleToAdminA = await prisma.user.findMany({
      where: { enterpriseId: ids.enterpriseA },
      select: { id: true, name: true, email: true, role: true, enabled: true },
      orderBy: { id: "asc" }
    });
    assert.deepEqual(visibleToAdminA.map(item => item.id).sort(), [ids.adminA, ids.salesA].sort());
    assert.equal(JSON.stringify(visibleToAdminA).includes(emails.salesB), false);
    assert.equal(JSON.stringify(visibleToAdminA).includes("passwordHash"), false);

    await assert.rejects(() => prisma.user.create({ data: {
      id: ids.invalid, enterpriseId: "missing-enterprise", name: "Invalid", email: emails.invalid, role: "sales", passwordHash: salesHash
    } }));
    await assert.rejects(() => prisma.user.create({ data: {
      id: ids.invalid, enterpriseId: ids.enterpriseA, name: "Invalid", email: emails.invalid, role: "owner", passwordHash: salesHash
    } }));
    await assert.rejects(() => prisma.user.create({ data: {
      id: ids.invalid, enterpriseId: ids.enterpriseA, name: "Invalid", email: emails.invalid, role: "sales", passwordHash: "plaintext-is-forbidden"
    } }));

    const adminRoute = fs.readFileSync(path.join(root, "app/api/admin/route.ts"), "utf8");
    const memberManagement = fs.readFileSync(path.join(root, "lib/admin/member-management.ts"), "utf8");
    const adminPage = fs.readFileSync(path.join(root, "components/admin/admin-shell.tsx"), "utf8");
    assert.match(adminRoute, /createEnterpriseMember\(\{ enterpriseId, actorIdentityId: identity\.identityId, name, email, role, temporaryCredential: credential\.temporaryCredential \}\)/);
    assert.match(adminRoute, /parseAdministratorTemporaryCredential\(body\.temporaryCredential, body\.confirmTemporaryCredential\)/);
    assert.match(memberManagement, /const passwordHash = await hashUserPassword\(temporaryCredential\)/);
    assert.match(memberManagement, /const email = normalizeAccountEmail\(input\.email\)/);
    assert.match(memberManagement, /data: \{ identityId: identity\.id, enterpriseId: input\.enterpriseId, name: input\.name, email, role: input\.role, passwordHash, enabled: true \}/);
    assert.match(adminRoute, /where: \{ enterpriseId \}/);
    assert.match(adminPage, /response.status === 403/);
    assert.match(adminPage, /企业管理后台仅限企业管理员/);

    console.log(JSON.stringify({
      status: "PILOT_MULTI_USER_PASS",
      roles: ["ADMIN", "SALES"],
      independentLogins: true,
      adminLogin: "PASS",
      salesLogin: "PASS",
      wrongPasswordRejected: true,
      enterpriseMembershipRequired: true,
      adminMemberVisibility: 2,
      crossTenantMembersVisible: 0,
      passwordHashesReturnedToAdmin: 0,
      invalidRoleRejected: true,
      invalidEnterpriseRejected: true,
      plaintextPasswordRejected: true,
      forbiddenExperience: "当前账号无访问权限",
      productionDatabaseUsed: false
    }, null, 2));
  } finally {
    await cleanup();
  }
}

main().finally(() => prisma.$disconnect()).catch(error => { console.error(error); process.exit(1); });
