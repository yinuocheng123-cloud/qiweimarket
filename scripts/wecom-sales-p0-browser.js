const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { PrismaClient } = require("@prisma/client");
const { chromium } = require("playwright");
const { loadTypescriptModule } = require("./typescript-module-loader");
const target = new URL(process.env.DATABASE_URL || "");
assert.equal(target.hostname, "127.0.0.1"); assert.equal(target.port, "55441"); assert.equal(target.pathname, "/sales_p0");
const root = path.join(__dirname, "..");
const db = new PrismaClient();
const { hashUserPassword } = loadTypescriptModule(path.join(root, "lib/auth/production-credentials.ts"));
const prefix = `browser-${crypto.randomBytes(5).toString("hex")}`;
const password = crypto.randomBytes(24).toString("base64url");
const port = 33447; const base = `http://127.0.0.1:${port}`;
let server, browser, page; let checks = 0;
const pass = name => { checks++; console.log(`PASS ${name}`); };
async function request(cookie, endpoint, body, method = "POST") {
  const response = await fetch(base + endpoint, { method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), redirect: "manual" });
  return { status: response.status, body: await response.json().catch(() => null), response };
}
async function login(email) {
  const result = await request("", "/api/auth/login", { email, password }); assert.equal(result.status, 200);
  return result.response.headers.get("set-cookie").split(";")[0];
}
async function main() {
  const hash = await hashUserPassword(password); const users = {};
  for (const tenant of ["a", "b"]) {
    const enterpriseId = `${prefix}-${tenant}`;
    await db.enterprise.create({ data: { id: enterpriseId, name: `本地验收企业${tenant.toUpperCase()}` } });
    await db.businessPack.create({ data: { id: `${enterpriseId}-pack`, enterpriseId, name: "企业验收基础资料" } });
    for (const role of ["admin", "sales"]) users[`${tenant}-${role}`] = await db.user.create({ data: { enterpriseId, name: `本地${role}`, email: `${enterpriseId}-${role}@example.invalid`, role, passwordHash: hash } });
  }
  const customers = [];
  for (const [index, tenant] of ["a", "a", "b"].entries()) customers.push(await db.customer.create({ data: { enterpriseId: `${prefix}-${tenant}`, businessPackId: `${prefix}-${tenant}-pack`, name: `测试客户${index + 1}`, contact: "本地测试", stage: "new", coreNeed: "木门项目", obstacle: "待确认", stakeholderRead: "待确认", lastCommunication: "", risk: "", opportunity: "", nextAction: "了解需求" } }));
  server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "dev", "--webpack", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: root, env: { ...process.env, AUTH_MODE: "required", MARKETCLAW_SESSION_SECRET: crypto.randomBytes(48).toString("base64url"), MARKETCLAW_REASONING_ARCHITECTURE: "v2", MARKETCLAW_KNOWLEDGE_V1_ENABLED: "true", NEXT_TELEMETRY_DISABLED: "1", MARKETCLAW_NEXT_DIST_DIR: ".next-sales-p0-test" }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"]
  });
  let serverOutput = ""; server.stdout.on("data", data => { serverOutput = (serverOutput + data).slice(-12000); }); server.stderr.on("data", data => { serverOutput = (serverOutput + data).slice(-12000); });
  for (let i = 0; i < 90; i++) { try { if ((await fetch(base + "/api/health")).ok) break; } catch {} if (i === 89) throw new Error("Local server unavailable: " + serverOutput); await new Promise(r => setTimeout(r, 1000)); }
  const salesCookie = await login(users["a-sales"].email); const adminCookie = await login(users["a-admin"].email); const foreignCookie = await login(users["b-admin"].email); pass("real password HTTP login for both enterprise roles and second tenant");
  if (process.argv.includes("--context-only")) {
    for (const [index, item] of customers.slice(0, 2).entries()) await db.battleRecord.create({ data: {
      customerId: item.id, businessPackId: item.businessPackId, operator: "本地测试员工",
      originalCommunication: `LOCAL_HISTORY_${index === 0 ? "A" : "B"}`, analysisJson: "{}", finalReply: "", arsenalIdsJson: "[]", actionTaken: "历史跟进", nextAction: "待确认"
    } });
    browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
    await require("./wecom-sales-context-browser").checkContextBrowser({ browser, base, email: users["a-sales"].email, password, customers, root });
    return;
  }
  assert.equal((await request("", "/api/sales/followups?customerId=" + customers[0].id, undefined, "GET")).status, 401);
  assert.equal((await request(salesCookie, "/api/admin", undefined, "GET")).status, 403);
  assert.equal((await request(salesCookie, "/api/sales/followups?customerId=" + customers[2].id, undefined, "GET")).status, 404);
  assert.equal((await request(foreignCookie, "/api/sales/followups", { action: "stage", customerId: customers[0].id, sourceText: "不能越权" })).status, 404); pass("unauthenticated, wrong role and foreign customer API boundaries");
  for (const [cookie, marker] of [[adminCookie, "本企业专属知识A"], [foreignCookie, "异企业秘密B"]]) {
    const form = new FormData(); form.set("name", marker); form.set("text", `木门项目预算、色差、工艺和交期的说明：${marker}，具体承诺需要按订单核实。`);
    assert.equal((await fetch(base + "/api/admin/knowledge", { method: "POST", headers: { cookie }, body: form })).status, 201);
  }
  if (process.argv.includes("--legacy-only")) {
    const response = await request(salesCookie, "/api/battle/analyze", { customerId: customers[1].id, businessPackId: customers[1].businessPackId, communication: "木门项目工艺和交期如何确认？", analysisSessionId: crypto.randomUUID() });
    assert.equal(response.status, 200); assert.equal(response.body.record.customerId, customers[1].id); assert.ok(response.body.analysis.replies.standard);
    assert.equal(await db.battleRecord.count({ where: { customerId: customers[1].id } }), 1);
    assert.equal(await db.salesFollowupDraft.count({ where: { customerId: customers[1].id } }), 0);
    pass("existing Sales analysis and record flow unchanged by opt-in workspace path"); console.log("LEGACY_SALES_HTTP=PASS_LOCAL"); return;
  }
  const advice = await request(salesCookie, "/api/sales/analyze", { customerId: customers[0].id, communication: "木门项目预算和交期如何确认？", enterpriseId: `${prefix}-b` });
  assert.equal(advice.status, 200); assert.ok(advice.body.analysis.knowledgeCitations.some(item => item.name === "本企业专属知识A")); assert.ok(!JSON.stringify(advice.body).includes("异企业秘密B"));
  assert.equal(await db.battleRecord.count({ where: { customerId: customers[0].id } }), 0); pass("knowledge upload/retrieval isolated; advice never auto-records");
  browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" }); const context = await browser.newContext({ viewport: { width: 1280, height: 900 } }); page = await context.newPage(); page.setDefaultTimeout(30000);
  if (process.argv.includes("--admin-only")) {
    await page.goto(base + "/login?redirect=/admin"); await page.getByLabel("邮箱", { exact: true }).fill(users["a-admin"].email); await page.getByLabel("密码", { exact: true }).fill(password);
    await page.getByRole("button", { name: "登录", exact: true }).click(); await page.getByRole("heading", { name: "企业概览", exact: true }).waitFor();
    for (const [url, label] of [["/admin", "企业概览"], ["/admin/members", "企业成员"], ["/admin/knowledge", "企业知识库"], ["/admin/materials", "企业经营配置"]]) {
      if (new URL(page.url()).pathname !== url) await page.goto(base + url);
      await page.getByRole("heading", { name: label, exact: true }).waitFor(); await page.getByText("本地验收企业A", { exact: true }).first().waitFor();
    }
    pass("existing admin four pages and enterprise identity remain usable"); console.log("ADMIN_BROWSER_REGRESSION=PASS_LOCAL"); return;
  }
  await page.goto(base + "/login?redirect=/wecom-sidebar/reply"); await page.getByLabel("邮箱", { exact: true }).fill(users["a-sales"].email); await page.getByLabel("密码", { exact: true }).fill(password);
  await Promise.all([page.waitForURL("**/wecom-sidebar/reply"), page.getByRole("button", { name: "登录", exact: true }).click()]);
  await page.getByRole("button", { name: "手动选择客户", exact: true }).click(); await page.getByRole("combobox", { name: "手动选择客户" }).selectOption(customers[0].id);
  await page.getByText("当前客户：测试客户1", { exact: true }).waitFor();
  for (const label of ["智能回复", "参谋部", "武器库", "跟进记录"]) assert.equal(await page.getByRole("navigation", { name: "销售功能" }).getByRole("button", { name: label, exact: true }).count(), 1);
  if (process.argv.includes("--extended")) {
    let release, started;
    const startedPromise = new Promise(resolve => { started = resolve; });
    const releasePromise = new Promise(resolve => { release = resolve; });
    await page.route("**/api/sales/analyze", async route => {
      const response = await route.fetch(); const data = await response.json(); data.analysis.replies.standard = "STALE_A_RESULT_MUST_NOT_RETURN";
      started(); await releasePromise; await route.fulfill({ status: 200, json: data });
    });
    await page.getByLabel("本次沟通", { exact: true }).fill("延迟响应测试，客户需要木门"); await page.getByRole("button", { name: "生成建议与待确认信息", exact: true }).click(); await startedPromise;
    await page.getByRole("combobox", { name: "手动选择客户" }).selectOption(customers[1].id);
    await page.getByRole("combobox", { name: "手动选择客户" }).selectOption(customers[0].id);
    const completed = page.waitForResponse("**/api/sales/analyze"); release(); await completed;
    assert.equal(await page.getByLabel("本次沟通", { exact: true }).inputValue(), "");
    assert.equal(await page.getByText("STALE_A_RESULT_MUST_NOT_RETURN", { exact: true }).count(), 0);
    assert.equal(await page.getByLabel("编辑回复", { exact: true }).count(), 0); pass("delayed A response cannot reappear after A → B → A");
    await page.unroute("**/api/sales/analyze");
    await page.getByRole("button", { name: /^跟进记录/ }).click(); await page.getByRole("button", { name: "忽略", exact: true }).first().click(); await page.getByRole("status").filter({ hasText: "已忽略" }).waitFor();
    assert.equal((await request(salesCookie, "/api/sales/followups", { action: "stage", customerId: customers[0].id, sourceText: "延迟响应测试，客户需要木门" })).body.status, "ignored"); pass("browser ignore remains ignored when identical source returns");
    await page.route("**/api/sales/analyze", route => route.fulfill({ status: 503, json: { code: "AI_UNAVAILABLE" } }));
    await page.getByRole("button", { name: "智能回复", exact: true }).click(); await page.getByLabel("本次沟通", { exact: true }).fill("AI故障时项目170户仍可整理"); await page.getByRole("button", { name: "生成建议与待确认信息", exact: true }).click(); await page.getByRole("alert").filter({ hasText: "AI建议暂时无法生成" }).waitFor();
    await page.getByRole("button", { name: /^跟进记录 ·/ }).click(); await page.getByLabel("沟通摘要", { exact: true }).waitFor(); pass("AI failure leaves followup proposals and customer accessible");
    await page.unroute("**/api/sales/analyze");
    assert.equal((await context.request.get(base + "/wecom-sidebar/advisor?customerId=" + customers[2].id)).status(), 404);
    assert.equal((await context.request.get(base + "/wecom-sidebar/advisor?businessPackId=" + `${prefix}-b-pack`)).status(), 404);
    await page.goto(base + "/wecom-sidebar/customer-sandbox?customerId=" + customers[0].id); await page.getByText("当前客户：测试客户1", { exact: true }).waitFor(); pass("legacy deep link retains own customer and rejects foreign IDs");
    await page.goto(base + "/login?redirect=/admin"); await page.getByLabel("邮箱", { exact: true }).fill(users["a-admin"].email); await page.getByLabel("密码", { exact: true }).fill(password); await Promise.all([page.waitForURL("**/admin"), page.getByRole("button", { name: "登录", exact: true }).click()]);
    await page.getByRole("heading", { name: "企业概览", exact: true }).waitFor();
    for (const [url, label] of [["/admin", "企业概览"], ["/admin/members", "企业成员"], ["/admin/knowledge", "企业知识库"], ["/admin/materials", "企业经营配置"]]) {
      if (new URL(page.url()).pathname !== url) await page.goto(base + url); await page.getByRole("heading", { name: label, exact: true }).waitFor(); assert.ok((await page.locator("body").innerText()).includes("本地验收企业A"));
    }
    pass("existing admin four pages and enterprise identity remain usable");
    console.log(`EXTENDED_BROWSER_HTTP_TEST_COUNT=${checks}`); return;
  }
  await page.getByLabel("本次沟通", { exact: true }).fill("武汉项目需要木门，规模170户。预算50万元。采购经理担心色差。明天报价。");
  await page.getByRole("button", { name: "生成建议与待确认信息", exact: true }).click();
  await page.getByLabel("编辑回复", { exact: true }).waitFor(); assert.equal(await db.battleRecord.count({ where: { customerId: customers[0].id } }), 0); pass("browser four-entry → input → three editable reply suggestions → draft only");
  await page.getByRole("button", { name: /^跟进记录 ·/ }).click(); await page.getByLabel("沟通摘要", { exact: true }).fill("已核实：武汉项目180户，待正式报价"); await page.getByLabel("数量 / 规模", { exact: true }).fill("180户");
  await page.getByRole("button", { name: "记入本次跟进", exact: true }).click(); await page.getByRole("status").filter({ hasText: "已记入本次跟进" }).waitFor(); await page.getByText("已核实：武汉项目180户，待正式报价", { exact: true }).waitFor();
  assert.equal(await db.battleRecord.count({ where: { customerId: customers[0].id } }), 1); pass("edit and confirm creates exactly one durable record");
  await page.getByRole("button", { name: "参谋部", exact: true }).click(); await page.getByText("已核实：武汉项目180户，待正式报价", { exact: true }).waitFor(); pass("advisor immediately displays confirmed fact");
  await page.reload(); await page.getByRole("button", { name: "手动选择客户", exact: true }).click(); await page.getByRole("combobox", { name: "手动选择客户" }).selectOption(customers[0].id); await page.getByRole("button", { name: "跟进记录", exact: true }).click(); await page.getByText("已核实：武汉项目180户，待正式报价", { exact: true }).waitFor(); pass("refresh preserves confirmed record");
  await page.getByRole("combobox", { name: "手动选择客户" }).selectOption(customers[1].id); assert.equal(await page.getByText("已核实：武汉项目180户，待正式报价", { exact: true }).count(), 0);
  await page.getByRole("combobox", { name: "手动选择客户" }).selectOption(customers[0].id); await page.getByText("已核实：武汉项目180户，待正式报价", { exact: true }).waitFor(); pass("A → B → A manual fallback has no stale customer record");
  const evidence = path.join(root, "docs/acceptance"); fs.mkdirSync(evidence, { recursive: true });
  await page.screenshot({ path: path.join(evidence, "20260923-sales-p0-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 }); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: path.join(evidence, "20260923-sales-p0-mobile.png"), fullPage: true }); pass("mobile viewport no horizontal overflow (not real WeCom acceptance)");
  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  await page.goto(base + "/wecom-sidebar/reply"); assert.equal(new URL(page.url()).pathname, "/login"); pass("logout protects workspace");
  await page.getByLabel("邮箱", { exact: true }).fill(users["a-sales"].email); await page.getByLabel("密码", { exact: true }).fill(password);
  await Promise.all([page.waitForURL("**/wecom-sidebar/reply"), page.getByRole("button", { name: "登录", exact: true }).click()]);
  await page.getByRole("button", { name: "手动选择客户", exact: true }).click(); await page.getByRole("combobox", { name: "手动选择客户" }).selectOption(customers[0].id); await page.getByRole("button", { name: "跟进记录", exact: true }).click(); await page.getByText("已核实：武汉项目180户，待正式报价", { exact: true }).waitFor(); pass("real logout and password re-login preserve followup");
  await db.user.update({ where: { id: users["a-sales"].id }, data: { enabled: false } }); assert.equal((await request(salesCookie, "/api/sales/context", undefined, "GET")).status, 401); pass("disabled member cannot use previously valid session");
  console.log(`BROWSER_HTTP_TEST_COUNT=${checks}`);
}
main().catch(async error => { console.error(error.stack); if (page) console.error((await page.locator("body").innerText()).slice(0, 5000)); process.exitCode = 1; }).finally(async () => { await browser?.close(); if (server) server.kill(); await db.$disconnect(); });
