const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { chromium } = require("playwright");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

assert.notEqual(process.env.NODE_ENV, "production", "Lifecycle browser acceptance is forbidden in production");
if (!process.env.DATABASE_URL?.includes("127.0.0.1")) throw new Error("Lifecycle browser acceptance requires an explicit loopback database");

const baseUrl = process.env.ENTERPRISE_LIFECYCLE_URL || "http://127.0.0.1:34571";
const root = path.resolve(__dirname, "..");
const prisma = new PrismaClient();
const credentials = loadTypescriptModule(path.join(root, "lib/auth/production-credentials.ts"));
const suffix = crypto.randomBytes(5).toString("hex");
const enterpriseName = `生命周期浏览器企业-${suffix}`;
const platformEmail = `lifecycle-platform-${suffix}@example.invalid`;
const adminEmail = `lifecycle-admin-${suffix}@example.invalid`;
const salesEmail = `lifecycle-sales-${suffix}@example.invalid`;
const platformPassword = "Platform-Lifecycle-Only-2026";
const adminPassword = "Enterprise-Admin-Only-2026";
const salesPassword = "Enterprise-Sales-Only-2026";
const platformId = `lifecycle-platform-${suffix}`;
const salesId = `lifecycle-sales-${suffix}`;
const sentinelId = `lifecycle-sentinel-${suffix}`;
let enterpriseId = "";

async function login(page, email, password) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
  await page.getByLabel("邮箱").waitFor();
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
}

async function apiLogin(context, email, password) {
  return context.request.post(`${baseUrl}/api/auth/login`, { data: { email, password } });
}

async function browserStatus(page, pathname) {
  return page.evaluate(async value => (await fetch(value, { cache: "no-store" })).status, pathname);
}

async function acceptNextDialog(page, action) {
  page.once("dialog", dialog => void dialog.accept());
  await action();
}

async function ensureActionsExpanded(row) {
  const more = row.getByRole("button", { name: "更多操作" });
  if (await more.count()) await more.click();
}

async function cleanup() {
  if (!enterpriseId) {
    enterpriseId = (await prisma.enterprise.findFirst({ where: { name: enterpriseName }, select: { id: true } }))?.id || "";
  }
  if (enterpriseId) {
    const sessions = await prisma.platformImpersonationSession.findMany({ where: { enterpriseId }, select: { id: true } });
    await prisma.platformImpersonationAudit.deleteMany({ where: { impersonationId: { in: sessions.map(item => item.id) } } });
    await prisma.platformImpersonationSession.deleteMany({ where: { enterpriseId } });
    await prisma.enterpriseWebsiteProvisioning.deleteMany({ where: { enterpriseId } });
    await prisma.user.deleteMany({ where: { enterpriseId } });
    await prisma.businessPack.deleteMany({ where: { enterpriseId } });
    await prisma.enterprise.deleteMany({ where: { id: enterpriseId } });
  }
  await prisma.enterprise.deleteMany({ where: { id: sentinelId } });
  await prisma.platformAdmin.deleteMany({ where: { id: platformId } });
}

(async () => {
  await cleanup();
  const sentinelActivatedAt = new Date();
  await prisma.platformAdmin.create({ data: { id: platformId, name: "生命周期验收平台管理员", email: platformEmail, passwordHash: await credentials.hashUserPassword(platformPassword) } });
  await prisma.enterprise.create({ data: { id: sentinelId, name: "生命周期租户隔离哨兵", enterpriseType: "internal", sourceType: "internal_test", activatedAt: sentinelActivatedAt, expireAt: new Date(sentinelActivatedAt.getTime() + 365 * 86_400_000) } });

  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const platform = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await platform.newPage();
    await login(page, platformEmail, platformPassword);
    await page.waitForURL(`${baseUrl}/platform`);
    await page.getByRole("heading", { name: "企业管理", exact: true }).waitFor();

    await page.getByLabel("企业名称").fill(enterpriseName);
    await page.getByLabel("首位管理员姓名").fill("生命周期管理员");
    await page.getByLabel("首位管理员邮箱").fill(adminEmail);
    await page.getByLabel("初始化密码").fill(adminPassword);
    await page.getByRole("button", { name: "创建企业并开通管理员" }).click();
    await page.getByText("企业、生命周期信息和首位企业管理员已安全开通。企微授权仍需单独完成。").waitFor();

    const enterprise = await prisma.enterprise.findFirstOrThrow({ where: { name: enterpriseName } });
    enterpriseId = enterprise.id;
    await prisma.user.create({ data: { id: salesId, enterpriseId, name: "生命周期销售", email: salesEmail, role: "sales", passwordHash: await credentials.hashUserPassword(salesPassword), enabled: true } });
    assert.equal(enterprise.enterpriseType, "formal");
    assert.equal(enterprise.enterpriseStatus, "active");
    assert.equal(enterprise.serviceDurationDays, 365);
    assert.equal(enterprise.sourceType, "platform_created");
    assert.equal(enterprise.expireAt.getTime() - enterprise.activatedAt.getTime(), 365 * 86_400_000);

    let row = page.getByRole("row").filter({ hasText: enterpriseName }).first();
    await row.waitFor();
    for (const text of ["正式企业", "正常", `${enterpriseName}基础资料`, "365 天"]) await row.getByText(text, { exact: false }).waitFor();
    await page.screenshot({ path: path.join(root, "docs/acceptance/v124-platform-enterprise-lifecycle.png"), fullPage: true });

    await ensureActionsExpanded(row);
    await page.getByRole("button", { name: "编辑运营信息" }).click();
    const editor = page.locator(".platform-lifecycle-editor");
    await editor.getByLabel("企业类型").selectOption("trial");
    await editor.getByLabel("企业来源").selectOption("sales_entered");
    await editor.getByLabel("服务期限（天）").fill("90");
    await editor.getByRole("button", { name: "保存运营信息" }).click();
    await page.getByText("企业运营信息已更新，到期日期已重新计算。").waitFor();
    const updated = await prisma.enterprise.findUniqueOrThrow({ where: { id: enterpriseId } });
    assert.equal(updated.enterpriseType, "trial");
    assert.equal(updated.sourceType, "sales_entered");
    assert.equal(updated.expireAt.getTime() - updated.activatedAt.getTime(), 90 * 86_400_000);

    const enterContext = await browser.newContext();
    const enterPage = await enterContext.newPage();
    await login(enterPage, platformEmail, platformPassword);
    await enterPage.waitForURL(`${baseUrl}/platform`);
    await enterPage.getByRole("button", { name: /试用企业/ }).click();
    const enterRow = enterPage.getByRole("row").filter({ hasText: enterpriseName }).first();
    await enterRow.getByRole("button", { name: "进入企业" }).click();
    await enterPage.waitForURL(url => url.pathname.startsWith("/admin"));
    await enterPage.getByText("平台代管模式").waitFor();
    await enterContext.close();

    const admin = await browser.newContext();
    const adminPage = await admin.newPage();
    await login(adminPage, adminEmail, adminPassword);
    await adminPage.waitForURL(url => url.pathname.startsWith("/admin"));
    assert.equal(await browserStatus(adminPage, "/api/admin"), 200);
    const sales = await browser.newContext();
    const salesPage = await sales.newPage();
    await login(salesPage, salesEmail, salesPassword);
    await salesPage.waitForURL(url => url.pathname === "/");
    assert.equal(await browserStatus(salesPage, "/api/platform/enterprises"), 401);
    assert.equal(await browserStatus(adminPage, "/api/platform/enterprises"), 401);

    await page.getByRole("button", { name: /试用企业/ }).click();
    row = page.getByRole("row").filter({ hasText: enterpriseName }).first();
    await ensureActionsExpanded(row);
    await acceptNextDialog(page, () => page.getByRole("button", { name: "停用企业", exact: true }).click());
    await page.getByText("企业已停用，企业成员和现有企业会话已停止访问。").waitFor();
    assert.equal(await browserStatus(adminPage, "/api/admin"), 401, "existing enterprise session must stop immediately");
    const disabledLogin = await browser.newContext();
    assert.equal((await apiLogin(disabledLogin, adminEmail, adminPassword)).status(), 401);
    await disabledLogin.close();

    await page.getByRole("button", { name: /停用企业/ }).click();
    row = page.getByRole("row").filter({ hasText: enterpriseName }).first();
    await ensureActionsExpanded(row);
    await acceptNextDialog(page, () => page.getByRole("button", { name: "恢复企业", exact: true }).click());
    await page.getByText("企业已恢复正常状态，可以重新登录和使用。").waitFor();
    assert.equal((await apiLogin(admin, adminEmail, adminPassword)).status(), 200);

    await page.getByRole("button", { name: /试用企业/ }).click();
    row = page.getByRole("row").filter({ hasText: enterpriseName }).first();
    await ensureActionsExpanded(row);
    await acceptNextDialog(page, () => page.getByRole("button", { name: "归档企业", exact: true }).click());
    await page.getByText("企业已归档，可在归档企业筛选中查询。").waitFor();
    assert.equal(await browserStatus(adminPage, "/api/admin"), 401, "archived enterprise session must stop immediately");

    await page.getByRole("button", { name: /归档企业/ }).click();
    row = page.getByRole("row").filter({ hasText: enterpriseName }).first();
    await row.waitFor();
    assert.equal(await row.getByRole("button", { name: "进入企业" }).isDisabled(), true);
    await ensureActionsExpanded(row);
    await page.getByRole("button", { name: "删除保护入口" }).click();
    const deletePanel = page.getByRole("alertdialog");
    await deletePanel.getByText("本版本不会删除数据库、知识库、配置或历史记录。", { exact: false }).waitFor();
    assert.equal(await deletePanel.getByRole("button", { name: "确认进入删除待确认" }).isDisabled(), true);
    await deletePanel.getByLabel("企业全名").fill(enterpriseName);
    await deletePanel.getByRole("button", { name: "确认进入删除待确认" }).click();
    await page.getByText("企业已进入删除待确认状态；本版本未删除任何数据。").waitFor();

    const protectedEnterprise = await prisma.enterprise.findUniqueOrThrow({ where: { id: enterpriseId } });
    assert.ok(protectedEnterprise.deletionRequestedAt);
    assert.equal(await prisma.user.count({ where: { enterpriseId } }), 2);
    assert.equal(await prisma.businessPack.count({ where: { enterpriseId } }), 1);
    assert.equal((await prisma.enterprise.findUniqueOrThrow({ where: { id: sentinelId } })).enterpriseType, "internal");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: /归档企业/ }).click();
    await page.getByText(enterpriseName, { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "390px platform page must not overflow horizontally");
    await page.screenshot({ path: path.join(root, "docs/acceptance/v124-platform-enterprise-lifecycle-mobile.png"), fullPage: true });

    await sales.close();
    await admin.close();
    await platform.close();
    console.log(JSON.stringify({
      status: "ENTERPRISE_LIFECYCLE_BROWSER_PASS",
      createDefaults: "PASS",
      profileAndExpiry: "PASS_90_DAYS",
      disableLoginAndSession: "PASS",
      restoreAccess: "PASS",
      archiveFilter: "PASS",
      deleteProtection: "PASS_NO_PHYSICAL_DELETE",
      platformOnly: "PASS_ADMIN_AND_SALES_DENIED",
      tenantSentinel: "PASS",
      desktopAnd390px: "PASS"
    }));
  } finally {
    await browser.close();
  }
})().finally(async () => { await cleanup(); await prisma.$disconnect(); }).catch(error => { console.error(error); process.exitCode = 1; });
