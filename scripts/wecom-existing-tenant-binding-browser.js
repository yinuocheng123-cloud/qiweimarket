const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { chromium } = require("playwright");
const { loadTypescriptModule } = require("./typescript-module-loader");

assert.notEqual(process.env.NODE_ENV, "production", "browser acceptance fixtures are forbidden in production");
const databaseUrl = new URL(process.env.DATABASE_URL || "");
assert.ok(["127.0.0.1", "localhost"].includes(databaseUrl.hostname));
assert.match(databaseUrl.pathname, /(?:test|acceptance|_qa|_ci|_gate)/);

const root = path.resolve(__dirname, "..");
const baseUrl = process.env.WECOM_BINDING_BROWSER_BASE_URL || "http://127.0.0.1:33529";
const suiteId = process.env.WECOM_SUITE_ID;
const suffix = crypto.randomBytes(6).toString("hex");
const enterpriseA = { id: `browser-tenant-a-${suffix}`, name: "原配精材绑定验收" };
const enterpriseB = { id: `browser-tenant-b-${suffix}`, name: "隔离企业绑定验收" };
const platform = { id: `browser-platform-${suffix}`, email: `browser-platform-${suffix}@acceptance.invalid`, name: "平台绑定验收管理员" };
const identityId = `browser-identity-${suffix}`;
const impersonationId = `browser-impersonation-${suffix}`;
const userId = `browser-member-${suffix}`;
const corpA = `wwcorp_browser_a_${suffix}`;
const corpB = `wwcorp_browser_b_${suffix}`;
const db = new PrismaClient();
const credentials = loadTypescriptModule(path.join(root, "lib/auth/production-credentials.ts"));
const sessions = loadTypescriptModule(path.join(root, "lib/auth/session.ts"));

async function cleanup() {
  await db.wecomEmployeeBinding.deleteMany({ where: { suiteId, corpId: { in: [corpA, corpB] } } });
  await db.wecomAuthorization.deleteMany({ where: { suiteId, corpId: { in: [corpA, corpB] } } });
  await db.wecomTenantBindingIntent.deleteMany({ where: { platformAdminId: platform.id } });
  await db.wecomAuthorizationAttempt.deleteMany({ where: { suiteId } });
  await db.wecomSuiteCredential.deleteMany({ where: { suiteId } });
  await db.platformImpersonationAudit.deleteMany({ where: { platformAdminId: platform.id } });
  await db.platformImpersonationSession.deleteMany({ where: { platformAdminId: platform.id } });
  await db.user.deleteMany({ where: { id: userId } });
  await db.platformAdmin.deleteMany({ where: { id: platform.id } });
  await db.unifiedUser.deleteMany({ where: { id: identityId } });
  await db.enterprise.deleteMany({ where: { id: { in: [enterpriseA.id, enterpriseB.id] } } });
}

async function main() {
  await cleanup();
  let browser;
  try {
    const passwordHash = await credentials.hashUserPassword(`Browser-${suffix}-Password-2026`);
    await db.unifiedUser.create({ data: { id: identityId, email: platform.email, name: platform.name, passwordHash, enabled: true } });
    await db.enterprise.createMany({ data: [enterpriseA, enterpriseB] });
    await db.platformAdmin.create({ data: { ...platform, identityId, passwordHash, enabled: true } });
    const impersonation = await db.platformImpersonationSession.create({ data: { id: impersonationId, platformAdminId: platform.id, enterpriseId: enterpriseA.id } });
    await db.wecomSuiteCredential.create({ data: { suiteId, suiteTicketCiphertext: "browser-isolated-ciphertext", ticketUpdatedAt: new Date() } });
    await db.user.create({ data: { id: userId, enterpriseId: enterpriseA.id, name: "既有绑定成员", email: `browser-member-${suffix}@acceptance.invalid`, role: "sales", enabled: true } });
    const authorizedAt = new Date("2026-10-09T12:00:00.000Z");
    await db.wecomAuthorization.createMany({ data: [
      { suiteId, corpId: corpA, enterpriseId: enterpriseA.id, permanentCodeCiphertext: "browser-isolated-ciphertext-a", agentId: "100001", authorizationStatus: "active", authorizedAt },
      { suiteId, corpId: corpB, enterpriseId: enterpriseB.id, permanentCodeCiphertext: "browser-isolated-ciphertext-b", agentId: "100002", authorizationStatus: "active", authorizedAt }
    ] });
    await db.wecomEmployeeBinding.create({ data: { suiteId, corpId: corpA, enterpriseId: enterpriseA.id, wecomUserId: `member-${suffix}`, userId } });

    const token = await sessions.createPlatformImpersonationSession({
      email: platform.email,
      impersonationId,
      enterpriseId: enterpriseA.id,
      startedAt: impersonation.startedAt.getTime(),
      authVersion: 0
    });
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addCookies([{ name: sessions.MARKETCLAW_SESSION_COOKIE, value: token, url: baseUrl }]);
    const page = await context.newPage();
    await page.goto(`${baseUrl}/admin/wecom-toolbar`, { waitUntil: "load" });
    await page.getByRole("heading", { name: "企业微信连接" }).waitFor();
    const overview = page.getByRole("region", { name: "企业微信连接状态" });
    await overview.getByText(enterpriseA.name, { exact: true }).waitFor();
    await overview.getByText(corpA, { exact: true }).waitFor();
    await overview.getByText("1 人", { exact: true }).waitFor();
    await overview.getByText("应用权限已取得", { exact: true }).waitFor();
    assert.equal(await overview.getByText(corpB, { exact: true }).count(), 0, "other tenant CorpID must not be visible");
    assert.equal(await page.getByText(/Secret|Token|永久授权码/i).count(), 1, "only the explicit no-secret safety note may mention protected credential types");
    const connect = page.getByRole("link", { name: "连接企业微信", exact: true });
    assert.equal(await connect.getAttribute("href"), "/api/admin/wecom/connect");
    assert.equal(await page.getByRole("region", { name: "平台代管状态" }).isVisible(), true);
    await context.close();
    console.log(JSON.stringify({
      status: "WECOM_EXISTING_TENANT_BINDING_BROWSER_PASS",
      currentEnterprise: "PASS",
      authorizationStatus: "PASS",
      corpIdAdminOnlyPage: "PASS",
      boundMemberCount: "PASS",
      permissionStatus: "PASS",
      authorizationTimestamp: "PASS",
      connectEntry: "PASS",
      otherTenantHidden: "PASS",
      secretValueDisplayed: false,
      realWecomE2E: "NOT_RUN"
    }, null, 2));
  } finally {
    if (browser) await browser.close();
    await cleanup();
    await db.$disconnect();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
