const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { chromium } = require("playwright");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

assert.notEqual(process.env.NODE_ENV, "production", "Customer operations browser acceptance is forbidden in production");
if (!process.env.DATABASE_URL?.includes("127.0.0.1")) throw new Error("Customer operations browser acceptance requires an explicit loopback database");

const baseUrl = process.env.CUSTOMER_OPERATIONS_URL || "http://127.0.0.1:3214";
const root = path.resolve(__dirname, "..");
const prisma = new PrismaClient();
const credentials = loadTypescriptModule(path.join(root, "lib/auth/production-credentials.ts"));
const suffix = crypto.randomBytes(5).toString("hex");
const ids = {
  enterprise: `customer-browser-${suffix}`,
  foreignEnterprise: `customer-browser-foreign-${suffix}`,
  pack: `customer-browser-pack-${suffix}`,
  foreignPack: `customer-browser-foreign-pack-${suffix}`,
  sales: `customer-browser-sales-${suffix}`,
  admin: `customer-browser-admin-${suffix}`,
  stage1: `customer-browser-stage-1-${suffix}`,
  stage2: `customer-browser-stage-2-${suffix}`,
  foreignStage: `customer-browser-foreign-stage-${suffix}`,
  tag: `customer-browser-tag-${suffix}`,
  customer: `customer-browser-customer-${suffix}`,
  foreignCustomer: `customer-browser-foreign-customer-${suffix}`
};
const salesEmail = `${ids.sales}@example.invalid`;
const adminEmail = `${ids.admin}@example.invalid`;
const password = "Customer-Loop-Only-2026";

async function login(page, email) {
  const response = await page.context().request.post(`${baseUrl}/api/auth/login`, { data: { email, password } });
  assert.equal(response.status(), 200, `fixture login failed for ${email}`);
  const result = await response.json();
  await page.goto(result.role === "admin" ? `${baseUrl}/admin` : baseUrl, { waitUntil: "domcontentloaded" });
}

async function cleanup() {
  const customerIds = [ids.customer, ids.foreignCustomer];
  await prisma.salesFollowupDraft.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.battleRecord.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.customerTagAssignment.deleteMany({ where: { enterpriseId: ids.enterprise } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.user.deleteMany({ where: { id: { in: [ids.sales, ids.admin] } } });
  await prisma.customerTag.deleteMany({ where: { id: ids.tag } });
  await prisma.stageOption.deleteMany({ where: { id: { in: [ids.stage1, ids.stage2, ids.foreignStage] } } });
  await prisma.businessPack.deleteMany({ where: { id: { in: [ids.pack, ids.foreignPack] } } });
  await prisma.enterprise.deleteMany({ where: { id: { in: [ids.enterprise, ids.foreignEnterprise] } } });
}

async function main() {
  await cleanup();
  const passwordHash = await credentials.hashUserPassword(password);
  await prisma.enterprise.createMany({ data: [
    { id: ids.enterprise, name: "客户经营闭环浏览器企业" },
    { id: ids.foreignEnterprise, name: "客户经营闭环隔离企业" }
  ] });
  await prisma.businessPack.createMany({ data: [
    { id: ids.pack, enterpriseId: ids.enterprise, name: "整木行业 BusinessPack 1.0", enabled: true },
    { id: ids.foreignPack, enterpriseId: ids.foreignEnterprise, name: "隔离 BusinessPack", enabled: true }
  ] });
  await prisma.user.createMany({ data: [
    { id: ids.sales, enterpriseId: ids.enterprise, name: "闭环验收销售", email: salesEmail, role: "sales", passwordHash },
    { id: ids.admin, enterpriseId: ids.enterprise, name: "闭环验收管理员", email: adminEmail, role: "admin", passwordHash }
  ] });
  await prisma.stageOption.createMany({ data: [
    { id: ids.stage1, enterpriseId: ids.enterprise, value: `recognize_${suffix}`, label: "认识客户", sortOrder: 10 },
    { id: ids.stage2, enterpriseId: ids.enterprise, value: `understand_${suffix}`, label: "了解需求", sortOrder: 20 },
    { id: ids.foreignStage, enterpriseId: ids.foreignEnterprise, value: `foreign_${suffix}`, label: "隔离企业阶段", sortOrder: 10 }
  ] });
  await prisma.customerTag.create({ data: { id: ids.tag, enterpriseId: ids.enterprise, name: "品质导向", description: "关注产品稳定性" } });
  await prisma.customer.createMany({ data: [
    {
      id: ids.customer,
      enterpriseId: ids.enterprise,
      businessPackId: ids.pack,
      currentStageId: ids.stage1,
      name: "浏览器闭环客户",
      contact: "采购负责人",
      stage: `recognize_${suffix}`,
      coreNeed: "确认样品标准",
      obstacle: "",
      stakeholderRead: "",
      lastCommunication: "首次建立联系",
      risk: "",
      opportunity: "",
      nextAction: "确认需求清单"
    },
    {
      id: ids.foreignCustomer,
      enterpriseId: ids.foreignEnterprise,
      businessPackId: ids.foreignPack,
      currentStageId: ids.foreignStage,
      name: "隔离企业客户",
      contact: "隔离联系人",
      stage: `foreign_${suffix}`,
      coreNeed: "",
      obstacle: "",
      stakeholderRead: "",
      lastCommunication: "",
      risk: "",
      opportunity: "",
      nextAction: ""
    }
  ] });

  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const sales = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await sales.newPage();
    await login(page, salesEmail);
    await page.waitForURL(url => url.pathname === "/");
    await page.goto(`${baseUrl}/wecom-sidebar/customer-sandbox?customerId=${encodeURIComponent(ids.customer)}&context=manual`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "浏览器闭环客户", exact: true }).waitFor();
    await page.getByRole("button", { name: "编辑档案" }).click();
    await page.getByLabel("客户推进阶段").selectOption(ids.stage2);
    await page.getByLabel("品质导向").check();
    await page.getByLabel("下一步动作").fill("安排技术确认会");
    await page.getByRole("button", { name: "保存客户档案" }).click();
    await page.getByText("客户档案已保存。", { exact: true }).waitFor();

    const afterProfile = await prisma.customer.findUniqueOrThrow({ where: { id: ids.customer } });
    assert.equal(afterProfile.currentStageId, ids.stage2);
    assert.equal(afterProfile.nextAction, "安排技术确认会");
    assert.equal(await prisma.customerTagAssignment.count({ where: { enterpriseId: ids.enterprise, customerId: ids.customer, tagId: ids.tag } }), 1);

    const salesAdminStatus = await page.evaluate(async () => (await fetch("/api/admin/operation-config", { cache: "no-store" })).status);
    assert.equal(salesAdminStatus, 403, "sales must not modify stage definitions");
    const foreignReadStatus = await page.evaluate(async id => (await fetch(`/api/customers/${encodeURIComponent(id)}`, { cache: "no-store" })).status, ids.foreignCustomer);
    assert.equal(foreignReadStatus, 404, "sales must not read another tenant's customer");
    const foreignStageStatus = await page.evaluate(async ({ customerId, stageId }) => (await fetch(`/api/customers/${encodeURIComponent(customerId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_profile",
        profile: {
          name: "浏览器闭环客户",
          contact: "采购负责人",
          coreNeed: "确认样品标准",
          obstacle: "",
          stakeholderRead: "",
          lastCommunication: "首次建立联系",
          risk: "",
          opportunity: "",
          nextAction: "不得跨租户更新",
          nextFollowUpAt: "",
          currentStageId: stageId,
          tagIds: []
        }
      })
    })).status, { customerId: ids.customer, stageId: ids.foreignStage });
    assert.equal(foreignStageStatus, 400);
    assert.equal((await prisma.customer.findUniqueOrThrow({ where: { id: ids.customer } })).currentStageId, ids.stage2);

    await page.getByRole("button", { name: "跟进记录", exact: true }).click();
    await page.getByRole("heading", { name: "新增跟进记录", exact: true }).waitFor();
    await page.getByLabel("本次跟进内容").fill("客户确认先用两套样品验证色差与含水率。");
    await page.getByLabel("实际动作").fill("发送样品标准确认单");
    await page.getByLabel("下一步动作").fill("周五确认样品验收结论");
    await page.getByLabel("客户推进阶段").selectOption(ids.stage2);
    await page.getByRole("button", { name: "保存跟进记录" }).click();
    await page.getByText("跟进记录已保存，客户下一步已同步更新。", { exact: true }).waitFor();

    const afterFollowup = await prisma.customer.findUniqueOrThrow({ where: { id: ids.customer } });
    assert.equal(afterFollowup.nextAction, "周五确认样品验收结论");
    assert.equal(afterFollowup.currentStageId, ids.stage2);
    assert.ok(afterFollowup.lastFollowUpAt);
    assert.equal(await prisma.battleRecord.count({ where: { customerId: ids.customer } }), 1);
    assert.equal(await prisma.salesFollowupDraft.count({ where: { customerId: ids.customer } }), 0);

    await page.screenshot({ path: path.join(root, "docs/acceptance/v125-customer-operations-desktop.png"), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseUrl}/wecom-sidebar/action-log?customerId=${encodeURIComponent(ids.customer)}&context=manual`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "新增跟进记录", exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "390px customer operations page must not overflow horizontally");
    await page.screenshot({ path: path.join(root, "docs/acceptance/v125-customer-operations-mobile.png"), fullPage: true });

    const admin = await browser.newContext();
    const adminPage = await admin.newPage();
    await login(adminPage, adminEmail);
    await adminPage.waitForURL(url => url.pathname.startsWith("/admin"));
    assert.equal(await adminPage.evaluate(async () => (await fetch("/api/admin/operation-config", { cache: "no-store" })).status), 200);
    await admin.close();
    await sales.close();

    console.log(JSON.stringify({
      status: "CUSTOMER_OPERATIONS_BROWSER_PASS",
      salesProfileEdit: "PASS",
      salesStageChange: "PASS",
      salesStageDefinitionDenied: "PASS",
      customerTagAssociation: "PASS",
      manualBattleRecord: "PASS",
      aiDraftSeparation: "PASS",
      tenantIsolation: "PASS",
      adminDefinitionAccess: "PASS",
      desktopAnd390px: "PASS"
    }));
  } finally {
    await browser.close();
  }
}

main().finally(async () => { await cleanup(); await prisma.$disconnect(); }).catch(error => { console.error(error); process.exitCode = 1; });
