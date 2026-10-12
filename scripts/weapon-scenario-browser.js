const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { chromium } = require("playwright");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

assert.notEqual(process.env.NODE_ENV, "production", "Weapon scenario browser acceptance is forbidden in production");
if (!process.env.DATABASE_URL?.includes("127.0.0.1")) throw new Error("Weapon scenario browser acceptance requires an explicit loopback database");

const baseUrl = process.env.WEAPON_SCENARIO_URL || "http://127.0.0.1:3214";
const root = path.resolve(__dirname, "..");
const prisma = new PrismaClient();
const credentials = loadTypescriptModule(path.join(root, "lib/auth/production-credentials.ts"));
const suffix = crypto.randomBytes(5).toString("hex");
const ids = Object.fromEntries(["enterprise", "foreignEnterprise", "pack", "foreignPack", "sales", "stage", "foreignStage", "customer", "weapon", "foreignWeapon"].map(key => [key, `weapon-browser-${key}-${suffix}`]));
const email = `${ids.sales}@example.invalid`;
const password = "Weapon-Scenario-2026";

async function cleanup() {
  await prisma.battleRecord.deleteMany({ where: { customerId: ids.customer } });
  await prisma.arsenalItem.deleteMany({ where: { id: { in: [ids.weapon, ids.foreignWeapon] } } });
  await prisma.customer.deleteMany({ where: { id: ids.customer } });
  await prisma.user.deleteMany({ where: { id: ids.sales } });
  await prisma.stageOption.deleteMany({ where: { id: { in: [ids.stage, ids.foreignStage] } } });
  await prisma.businessPack.deleteMany({ where: { id: { in: [ids.pack, ids.foreignPack] } } });
  await prisma.enterprise.deleteMany({ where: { id: { in: [ids.enterprise, ids.foreignEnterprise] } } });
}

async function main() {
  await cleanup();
  const passwordHash = await credentials.hashUserPassword(password);
  await prisma.enterprise.createMany({ data: [{ id: ids.enterprise, name: "武器浏览器企业" }, { id: ids.foreignEnterprise, name: "隔离企业" }] });
  await prisma.businessPack.createMany({ data: [
    { id: ids.pack, enterpriseId: ids.enterprise, name: "整木行业 BusinessPack 1.0", enabled: true },
    { id: ids.foreignPack, enterpriseId: ids.foreignEnterprise, name: "隔离 BusinessPack", enabled: true }
  ] });
  await prisma.user.create({ data: { id: ids.sales, enterpriseId: ids.enterprise, name: "场景验收销售", email, role: "sales", passwordHash } });
  await prisma.stageOption.createMany({ data: [
    { id: ids.stage, enterpriseId: ids.enterprise, value: `value_${suffix}`, label: "认可价值", sortOrder: 30 },
    { id: ids.foreignStage, enterpriseId: ids.foreignEnterprise, value: `foreign_${suffix}`, label: "隔离阶段", sortOrder: 10 }
  ] });
  await prisma.customer.create({ data: { id: ids.customer, enterpriseId: ids.enterprise, businessPackId: ids.pack, currentStageId: ids.stage, name: "场景化武器客户", contact: "采购负责人", stage: `value_${suffix}`, coreNeed: "理解原木精配价值", obstacle: "认为供应商差异不大", stakeholderRead: "", lastCommunication: "", risk: "", opportunity: "", nextAction: "发送价值说明" } });
  const contentJson = JSON.stringify({ operationConfig: { audience: "品质导向客户", useScenario: "客户认为供应商差异不大", nextAction: "邀请客户看样品", knowledgeReference: "企业知识库：原木精配工艺" } });
  await prisma.arsenalItem.createMany({ data: [
    { id: ids.weapon, enterpriseId: ids.enterprise, businessPackId: ids.pack, relatedStageId: ids.stage, title: "为什么原木需要精配", category: "product_weapon", description: "原木精配价值说明", script: "先解释精配如何影响最终效果。", contentJson },
    { id: ids.foreignWeapon, enterpriseId: ids.foreignEnterprise, businessPackId: ids.foreignPack, relatedStageId: ids.foreignStage, title: "隔离企业武器", category: "case_weapon", description: "不可见", script: "不可见" }
  ] });

  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const login = await page.context().request.post(`${baseUrl}/api/auth/login`, { data: { email, password } });
    assert.equal(login.status(), 200);
    await page.goto(`${baseUrl}/wecom-sidebar/customer-sandbox?customerId=${encodeURIComponent(ids.customer)}&context=manual`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "当前最适合使用的武器", exact: true }).waitFor();
    await page.getByText("1 项推荐", { exact: true }).waitFor();
    assert.equal(await page.getByText("隔离企业武器", { exact: true }).count(), 0);
    await page.getByText("为什么原木需要精配", { exact: true }).click();
    await page.getByText("客户认为供应商差异不大", { exact: false }).waitFor();

    await page.getByRole("button", { name: "跟进记录", exact: true }).click();
    await page.getByRole("heading", { name: "新增跟进记录", exact: true }).waitFor();
    await page.getByLabel("本次跟进内容").fill("客户认可精配价值并同意看样。");
    await page.getByLabel("实际动作").fill("引用精配价值说明");
    await page.getByLabel("下一步动作").fill("邀请客户看样品");
    await page.getByLabel(/为什么原木需要精配/).check();
    await page.getByRole("button", { name: "保存跟进记录" }).click();
    await page.getByText("跟进记录已保存，客户下一步已同步更新。", { exact: true }).waitFor();
    await page.getByText("使用武器：为什么原木需要精配", { exact: true }).waitFor();
    const record = await prisma.battleRecord.findFirstOrThrow({ where: { customerId: ids.customer }, orderBy: { createdAt: "desc" } });
    assert.deepEqual(JSON.parse(record.arsenalIdsJson), [ids.weapon]);
    assert.equal(await prisma.salesFollowupDraft.count({ where: { customerId: ids.customer } }), 0);

    await page.screenshot({ path: path.join(root, "docs/acceptance/v126-weapon-scenario-desktop.png"), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseUrl}/wecom-sidebar/action-log?customerId=${encodeURIComponent(ids.customer)}&context=manual`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "新增跟进记录", exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "390px weapon selector must not overflow horizontally");
    await page.screenshot({ path: path.join(root, "docs/acceptance/v126-weapon-scenario-mobile.png"), fullPage: true });

    console.log(JSON.stringify({ status: "WEAPON_SCENARIO_BROWSER_PASS", customerWeaponEntry: "PASS", materialSelection: "PASS", battleRecordAssociation: "PASS", tenantIsolation: "PASS", manualOnly: "PASS", desktopAnd390px: "PASS", aiCalls: 0 }));
  } finally {
    await browser.close();
  }
}

main().finally(async () => { await cleanup(); await prisma.$disconnect(); }).catch(error => { console.error(error); process.exitCode = 1; });
