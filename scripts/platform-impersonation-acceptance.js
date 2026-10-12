const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { chromium } = require("playwright");
const { loadTypescriptModule } = require("./typescript-module-loader");

assert.notEqual(process.env.NODE_ENV, "production", "Acceptance fixtures are forbidden in production");
const databaseUrl = new URL(process.env.DATABASE_URL || "");
assert.equal(databaseUrl.hostname, "127.0.0.1");
assert.equal(databaseUrl.port, "55441");
assert.equal(databaseUrl.pathname, "/platform_impersonation_qa");

const baseUrl = `http://127.0.0.1:${process.env.PLATFORM_IMPERSONATION_PORT || "33526"}`;
const prisma = new PrismaClient();
const credentials = loadTypescriptModule(path.join(__dirname, "../lib/auth/production-credentials.ts"));
const suffix = crypto.randomBytes(5).toString("hex");
const password = `Impersonation-${suffix}-Pass-2026`;
const platform = { id: `platform-${suffix}`, name: "平台代管验收管理员", email: `platform-${suffix}@acceptance.test` };
const enterpriseA = { id: `tenant-a-${suffix}`, name: `代管验收企业A-${suffix}` };
const enterpriseB = { id: `tenant-b-${suffix}`, name: `代管验收企业B-${suffix}` };
const adminA = { id: `admin-a-${suffix}`, name: "A企业管理员", email: `admin-a-${suffix}@acceptance.test` };
const adminB = { id: `admin-b-${suffix}`, name: "B企业管理员", email: `admin-b-${suffix}@acceptance.test` };
const salesA = { id: `sales-a-${suffix}`, name: "A企业销售", email: `sales-a-${suffix}@acceptance.test` };

async function jsonFetch(page, url, options = {}) {
  return page.evaluate(async ({ url, options }) => {
    const response = await fetch(url, options);
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { url, options });
}

async function login(page, email, expectedPath) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "load" });
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码").fill(password);
  await Promise.all([
    page.waitForURL(url => url.pathname === expectedPath),
    page.getByRole("button", { name: "登录", exact: true }).click()
  ]);
}

async function enterEnterprise(page, enterprise) {
  const row = page.locator("tbody tr", { hasText: enterprise.name });
  await row.waitFor();
  await Promise.all([
    page.waitForURL(url => url.pathname === "/admin"),
    row.getByRole("button", { name: "进入企业" }).click()
  ]);
  await page.getByRole("region", { name: "平台代管状态" }).waitFor();
  await page.getByText(`当前企业：${enterprise.name}`, { exact: true }).waitFor();
}

async function createMember(page, enterpriseId, label) {
  return jsonFetch(page, "/api/admin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind: "member",
      enterpriseId,
      name: `${label}代管新增成员`,
      email: `${label.toLowerCase()}-managed-${suffix}@acceptance.test`,
      role: "sales",
      password
    })
  });
}

async function uploadKnowledge(page, name, text, enterpriseId) {
  return page.evaluate(async ({ name, text, enterpriseId }) => {
    const form = new FormData();
    form.set("name", name);
    form.set("text", text);
    if (enterpriseId) form.set("enterpriseId", enterpriseId);
    const response = await fetch("/api/admin/knowledge", { method: "POST", body: form });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { name, text, enterpriseId });
}

async function seed() {
  const passwordHash = await credentials.hashUserPassword(password);
  await prisma.platformAdmin.create({ data: { ...platform, passwordHash, enabled: true } });
  for (const enterprise of [enterpriseA, enterpriseB]) {
    await prisma.enterprise.create({ data: enterprise });
    await prisma.businessPack.create({ data: {
      id: `pack-${enterprise.id}`,
      enterpriseId: enterprise.id,
      name: `${enterprise.name} BusinessPack`,
      enabled: true
    } });
  }
  await prisma.user.createMany({ data: [
    { ...adminA, enterpriseId: enterpriseA.id, role: "admin", passwordHash, enabled: true },
    { ...adminB, enterpriseId: enterpriseB.id, role: "admin", passwordHash, enabled: true },
    { ...salesA, enterpriseId: enterpriseA.id, role: "sales", passwordHash, enabled: true }
  ] });
}

async function cleanup() {
  const enterpriseIds = [enterpriseA.id, enterpriseB.id];
  await prisma.platformImpersonationAudit.deleteMany({ where: { platformAdminId: platform.id } });
  await prisma.platformImpersonationSession.deleteMany({ where: { platformAdminId: platform.id } });
  await prisma.knowledgeSource.deleteMany({ where: { enterpriseId: { in: enterpriseIds } } });
  await prisma.project.deleteMany({ where: { enterpriseId: { in: enterpriseIds } } });
  await prisma.user.deleteMany({ where: { enterpriseId: { in: enterpriseIds } } });
  await prisma.businessPack.deleteMany({ where: { enterpriseId: { in: enterpriseIds } } });
  await prisma.enterprise.deleteMany({ where: { id: { in: enterpriseIds } } });
  await prisma.platformAdmin.deleteMany({ where: { id: platform.id } });
}

async function main() {
  await cleanup();
  let browser;
  try {
    await seed();
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const platformContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const platformPage = await platformContext.newPage();
    await login(platformPage, platform.email, "/platform");
    assert.equal((await jsonFetch(platformPage, "/api/admin")).status, 401, "platform mode must not access tenant admin APIs");

    await enterEnterprise(platformPage, enterpriseA);
    const tenantA = await jsonFetch(platformPage, "/api/admin");
    assert.equal(tenantA.status, 200);
    assert.equal(tenantA.body.enterprise.name, enterpriseA.name);
    assert.equal(tenantA.body.accessContext.source, "platform_impersonation");
    assert.equal(tenantA.body.members.some(member => member.id === adminB.id), false);
    assert.equal((await jsonFetch(platformPage, "/api/platform/enterprises")).status, 401, "impersonation must not retain platform API access");
    assert.equal((await jsonFetch(platformPage, "/api/state")).status, 401, "impersonation must not become a sales identity");

    const createdA = await createMember(platformPage, enterpriseB.id, "A");
    assert.equal(createdA.status, 201);
    assert.equal((await prisma.user.findUnique({ where: { id: createdA.body.member.id } })).enterpriseId, enterpriseA.id, "body tenant id must be ignored");
    assert.equal((await jsonFetch(platformPage, "/api/admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "member", id: adminB.id, role: "sales", enabled: true })
    })).status, 404, "tenant A may not modify tenant B members");
    assert.equal((await uploadKnowledge(platformPage, "A企业代管资料", "仅属于A企业的代管资料。", "")).status, 201);
    assert.equal((await uploadKnowledge(platformPage, "伪造B企业资料", "不得写入。", enterpriseB.id)).status, 400);

    for (const route of ["/admin/members", "/admin/knowledge", "/admin/materials", "/admin/wecom-toolbar"]) {
      await platformPage.goto(`${baseUrl}${route}`, { waitUntil: "load" });
      await platformPage.getByRole("region", { name: "平台代管状态" }).waitFor();
      assert.equal(await platformPage.getByText(`当前企业：${enterpriseA.name}`, { exact: true }).isVisible(), true);
    }
    await platformPage.setViewportSize({ width: 320, height: 800 });
    assert.equal(await platformPage.getByRole("region", { name: "平台代管状态" }).isVisible(), true);
    assert.equal(await platformPage.getByRole("button", { name: "退出代管", exact: true }).isVisible(), true);

    const browserCookies = await platformContext.cookies();
    const impersonationCookie = browserCookies.find(cookie => cookie.name === "marketclaw_v1_session");
    assert.ok(impersonationCookie, `impersonation cookie must exist; observed names: ${browserCookies.map(cookie => cookie.name).join(",")}`);
    await Promise.all([
      platformPage.waitForURL(url => url.pathname === "/platform"),
      platformPage.getByRole("button", { name: "退出代管", exact: true }).click()
    ]);
    assert.equal((await jsonFetch(platformPage, "/api/platform/enterprises")).status, 200);
    assert.equal((await jsonFetch(platformPage, "/api/admin")).status, 401);

    const replayContext = await browser.newContext();
    await replayContext.addCookies([{ ...impersonationCookie, url: baseUrl, domain: undefined, path: undefined }]);
    const replayPage = await replayContext.newPage();
    await replayPage.goto(baseUrl, { waitUntil: "load" });
    assert.equal((await jsonFetch(replayPage, "/api/admin")).status, 401, "ended impersonation token must be revoked server-side");
    await replayContext.close();

    await enterEnterprise(platformPage, enterpriseB);
    const tenantB = await jsonFetch(platformPage, "/api/admin");
    assert.equal(tenantB.status, 200);
    assert.equal(tenantB.body.enterprise.name, enterpriseB.name);
    assert.equal(tenantB.body.members.some(member => member.id === createdA.body.member.id), false, "tenant A data must not remain after switching to B");
    const createdB = await createMember(platformPage, enterpriseA.id, "B");
    assert.equal(createdB.status, 201);
    assert.equal((await prisma.user.findUnique({ where: { id: createdB.body.member.id } })).enterpriseId, enterpriseB.id);

    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    await login(adminPage, adminA.email, "/admin");
    assert.equal((await jsonFetch(adminPage, "/api/admin")).status, 200);
    assert.equal((await jsonFetch(adminPage, "/api/platform/enterprises")).status, 401);
    assert.equal((await jsonFetch(adminPage, "/api/admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "member", id: adminB.id, role: "sales", enabled: true })
    })).status, 404);

    const salesContext = await browser.newContext();
    const salesPage = await salesContext.newPage();
    await login(salesPage, salesA.email, "/");
    assert.equal((await jsonFetch(salesPage, "/api/admin")).status, 403);
    assert.equal((await jsonFetch(salesPage, "/api/platform/enterprises")).status, 401);

    const sessions = await prisma.platformImpersonationSession.findMany({ where: { platformAdminId: platform.id }, orderBy: { startedAt: "asc" } });
    assert.equal(sessions.length, 2);
    assert.ok(sessions[0].endedAt, "explicit exit must close the first session");
    assert.equal(sessions[1].enterpriseId, enterpriseB.id);
    const audits = await prisma.platformImpersonationAudit.findMany({ where: { platformAdminId: platform.id }, orderBy: { occurredAt: "asc" } });
    assert.equal(audits.some(item => item.enterpriseId === enterpriseA.id && item.action === "IMPERSONATION_ENTER"), true);
    assert.equal(audits.some(item => item.enterpriseId === enterpriseA.id && item.action === "IMPERSONATION_EXIT"), true);
    assert.equal(audits.some(item => item.enterpriseId === enterpriseA.id && item.action === "ADMIN_MEMBER_CREATE" && item.targetId === createdA.body.member.id), true);
    assert.equal(audits.some(item => item.enterpriseId === enterpriseA.id && item.action === "ADMIN_KNOWLEDGE_CREATE"), true);
    assert.equal(audits.some(item => item.enterpriseId === enterpriseB.id && item.action === "ADMIN_MEMBER_CREATE" && item.targetId === createdB.body.member.id), true);

    console.log(JSON.stringify({
      status: "PLATFORM_IMPERSONATION_ACCEPTANCE_PASS",
      platformEnterpriseEntry: "PASS",
      impersonationMode: "PASS",
      enterpriseAdminReuse: "PASS",
      tenantAReadWrite: "PASS",
      tenantBReadWrite: "PASS",
      crossTenantReadWrite: "DENY",
      endedSessionReplay: "DENY",
      platformWithoutContextTenantApi: "DENY",
      enterpriseAdminPlatformApi: "DENY",
      salesAdminApi: "DENY",
      auditSource: "PASS",
      desktopAnd320pxBanner: "PASS",
      productionDataUsed: false
    }, null, 2));
    await Promise.all([platformContext.close(), adminContext.close(), salesContext.close()]);
  } finally {
    if (browser) await browser.close();
    await cleanup();
    assert.equal(await prisma.platformAdmin.count({ where: { id: platform.id } }), 0);
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
