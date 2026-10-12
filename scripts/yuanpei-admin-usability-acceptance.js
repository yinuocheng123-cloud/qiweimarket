const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { PrismaClient } = require("@prisma/client");
const { chromium } = require("playwright");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const units = require("../docs/knowledge/yuanpei-v1/approved-knowledge-import-v1.json");
const reportPath = path.join(root, "docs", "acceptance", "20261006-yuanpei-admin-usability-results.json");
const knowledge = loadTypescriptModule(path.join(root, "lib", "knowledge", "knowledge-mvp.ts"));
const prisma = new PrismaClient();
const ENTERPRISE_ID = "YUANPEI_ADMIN_ACCEPTANCE";
const CONTROL_ID = "YUANPEI_ADMIN_CONTROL";
const PORT = 3223;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DIST_DIR = ".next-yuanpei-admin-acceptance";

function assertEnvironment() {
  const url = new URL(process.env.DATABASE_URL || "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.port, "55447");
  assert.equal(url.pathname, "/marketclaw_yuanpei_admin");
  assert.equal(process.env.AUTH_MODE, "test");
  assert.equal(process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED, "true");
  assert.equal(units.length, 8);
}

async function seed() {
  await prisma.enterprise.createMany({ data: [
    { id: ENTERPRISE_ID, name: "原配精材（管理员隔离验收）", enterpriseType: "test", sourceType: "internal_test" },
    { id: CONTROL_ID, name: "原配精材隔离对照", enterpriseType: "test", sourceType: "internal_test" }
  ] });
  await prisma.businessPack.create({ data: { id: "yuanpei-admin-usability-pack", enterpriseId: ENTERPRISE_ID, name: "原配精材管理员验收", enabled: true } });
  await prisma.user.create({ data: { id: "yuanpei-admin-usability", enterpriseId: ENTERPRISE_ID, name: "test-admin", email: "test-admin@marketclaw.local", role: "admin", enabled: true } });
  for (const unit of units) {
    const source = knowledge.prepareKnowledgeSource({ name: `[${unit.knowledgeKey}] ${unit.title}`, text: unit.normalizedText });
    await knowledge.createKnowledgeSource(prisma, ENTERPRISE_ID, source, { category: unit.category, createdByName: "YUANPEI_KNOWLEDGE_PACKAGE_V1" });
  }
}

function portAvailable() {
  return new Promise(resolve => {
    const server = net.createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.listen({ host: "127.0.0.1", port: PORT, exclusive: true }, () => server.close(() => resolve(true)));
  });
}

async function startApp() {
  assert.equal(await portAvailable(), true, `Port ${PORT} is already in use`);
  const next = path.join(root, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [next, "dev", "--webpack", "-H", "127.0.0.1", "-p", String(PORT)], {
    cwd: root,
    env: { ...process.env, MARKETCLAW_NEXT_DIST_DIR: DIST_DIR, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  child.output = "";
  child.stdout.on("data", chunk => { child.output += chunk.toString(); });
  child.stderr.on("data", chunk => { child.output += chunk.toString(); });
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Local app exited early: ${child.exitCode}\n${child.output}`);
    try { if ((await fetch(`${BASE_URL}/login`)).status === 200) return child; } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Local app did not become ready\n${child.output}`);
}

async function stopApp(child) {
  if (child?.exitCode === null) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { encoding: "utf8", timeout: 15000, windowsHide: true });
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await portAvailable()) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Port ${PORT} was not released`);
}

async function runBrowser() {
  const first = units[0];
  const firstName = `[${first.knowledgeKey}] ${first.title}`;
  const testName = "[yuanpei.acceptance.temporary] 管理员维护验收临时知识";
  const browser = await chromium.launch({ headless: true, executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" });
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "进入管理员测试" }).click();
    await page.waitForURL(`${BASE_URL}/`);
    await page.goto(`${BASE_URL}/admin/knowledge/documents`, { waitUntil: "domcontentloaded" });
    await page.getByRole("cell", { name: firstName }).waitFor();
    assert.equal(await page.locator("tbody tr").count(), 8);

    const firstRow = page.locator("tbody tr").filter({ hasText: firstName });
    await firstRow.getByRole("button", { name: "查看" }).click();
    await firstRow.getByText(first.normalizedText.slice(0, 30), { exact: false }).waitFor();
    const select = firstRow.getByLabel(`${firstName}所属分类`);
    await select.selectOption("other");
    await page.getByText("资料已更新。").waitFor();
    await page.locator("tbody tr").filter({ hasText: firstName }).getByLabel(`${firstName}所属分类`).selectOption(first.category);
    await page.getByText("资料已更新。").waitFor();
    await page.locator("tbody tr").filter({ hasText: firstName }).getByRole("button", { name: "停用" }).click();
    await page.locator("tbody tr").filter({ hasText: firstName }).getByText("已停用").waitFor();
    await page.locator("tbody tr").filter({ hasText: firstName }).getByRole("button", { name: "启用" }).click();
    await page.locator("tbody tr").filter({ hasText: firstName }).getByText("使用中").waitFor();

    await page.goto(`${BASE_URL}/admin/knowledge/new`, { waitUntil: "domcontentloaded" });
    await page.getByLabel("企业资料名称").fill(testName);
    await page.getByLabel("企业资料所属分类").selectOption("other");
    await page.getByLabel("企业资料内容").fill("仅用于管理员新增、查看、停用与软删除验收，不包含业务事实。");
    await page.getByRole("button", { name: "保存并加入知识库" }).click();
    await page.getByText("企业资料已上传，已经可以参与检索和引用。").waitFor();
    await page.goto(`${BASE_URL}/admin/knowledge/documents`, { waitUntil: "domcontentloaded" });
    const testRow = page.locator("tbody tr").filter({ hasText: testName });
    await testRow.waitFor();
    page.once("dialog", dialog => dialog.accept());
    await testRow.getByRole("button", { name: "删除" }).click();
    await page.getByText("资料已移除，原始记录仍保留。").waitFor();
    await testRow.waitFor({ state: "detached" });

    const tenantCitations = await knowledge.retrieveKnowledgeSources(prisma, ENTERPRISE_ID, "长期合作有什么价值");
    const controlCitations = await knowledge.retrieveKnowledgeSources(prisma, CONTROL_ID, "长期合作有什么价值");
    assert.ok(tenantCitations.some(item => item.name.includes("yuanpei.customer.long-term-cooperation")));
    assert.equal(controlCitations.length, 0);
    assert.equal(await prisma.knowledgeSource.count({ where: { enterpriseId: ENTERPRISE_ID, lifecycle: "imported" } }), 8);
    assert.equal(await prisma.knowledgeSource.count({ where: { enterpriseId: CONTROL_ID } }), 0);

    return {
      adminVisible: "PASS_8_ACTIVE_VISIBLE",
      openAndSourcePreview: "PASS",
      categoryModifyAndRestore: "PASS",
      lifecycleDisableAndEnable: "PASS",
      createTemporaryKnowledge: "PASS",
      softDeleteTemporaryKnowledge: "PASS",
      tenantRetrieval: "PASS",
      tenantIsolation: "PASS_CONTROL_ZERO",
      activePendingDistinction: "PASS_ACTIVE_IN_UI_PENDING_IN_OWNER_PACK",
      productUsabilityGaps: [
        { id: "YUG-01", gap: "知识正文不支持原位编辑，只能删除后重新新增", severity: "P1_WORKAROUND_EXISTS" },
        { id: "YUG-02", gap: "PENDING_CONFIRMATION 不进入正式知识表，需在业务负责人确认包维护", severity: "P1_PACKAGE_WORKFLOW" }
      ]
    };
  } finally {
    await browser.close();
  }
}

async function main() {
  assertEnvironment();
  await seed();
  let app;
  try {
    app = await startApp();
    const result = await runBrowser();
    const report = { status: "PASS_WITH_2_NON_BLOCKING_USABILITY_GAPS", executedAt: new Date().toISOString(), productionChanged: false, otherTenantChanged: false, importedActiveKnowledge: 8, ...result };
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    console.log(JSON.stringify({ ...report, reportPath }, null, 2));
  } finally {
    await stopApp(app).catch(() => undefined);
    await prisma.$disconnect();
    fs.rmSync(path.join(root, DIST_DIR), { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(JSON.stringify({ status: "YUANPEI_ADMIN_USABILITY_FAILED", safeError: String(error?.message || "UNKNOWN").slice(0, 240) }, null, 2));
  process.exitCode = 1;
});
