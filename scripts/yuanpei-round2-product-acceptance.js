const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { chromium } = require("playwright");

const baseUrl = process.env.ACCEPTANCE_URL || "http://127.0.0.1:3224";
const adminEmail = "yuanpei-acceptance-admin@marketclaw.local";
const salesEmail = "yuanpei-acceptance-sales@marketclaw.local";
const adminPassword = process.env.YUANPEI_ACCEPTANCE_ADMIN_PASSWORD;
const salesPassword = process.env.YUANPEI_ACCEPTANCE_SALES_PASSWORD;
const enterpriseId = "YUANPEI_MANUAL_ACCEPTANCE";
const businessPackId = "yuanpei-manual-acceptance-pack";
const customerId = "yuanpei-manual-acceptance-customer";
const knowledgeQuestion = "二次烘干具体多少度、多久？";
const manualQuestion = "我现在有个急单，能不能三天交？";
const prisma = new PrismaClient();

async function login(page, email, password, pathPrefix) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "load" });
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await page.waitForURL(url => pathPrefix === "/" ? url.pathname !== "/login" : url.pathname.startsWith(pathPrefix));
}

async function logout(page) {
  await page.evaluate(async () => { await fetch("/api/auth/logout", { method: "POST" }); });
}

async function analyze(page, question) {
  return page.evaluate(async ({ customerId, question }) => {
    const response = await fetch("/api/sales/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customerId, communication: question })
    });
    return { status: response.status, payload: await response.json() };
  }, { customerId, question });
}

async function formalCounts() {
  return {
    followup: await prisma.salesFollowupDraft.count({ where: { enterpriseId, customerId } }),
    battleRecord: await prisma.battleRecord.count({ where: { customerId } })
  };
}

async function main() {
  assert.match(process.env.DATABASE_URL || "", /127\.0\.0\.1:55451\/marketclaw_yuanpei_manual/);
  assert.ok(adminPassword && salesPassword, "fixed local acceptance passwords must be supplied through the process environment");
  const [databaseRows, knowledgeOriginal, testCustomer] = await Promise.all([
    prisma.$queryRawUnsafe("SELECT current_database() AS name"),
    prisma.knowledgeSource.findFirstOrThrow({ where: { enterpriseId, name: { contains: "二次烘干" } } }),
    prisma.customer.findUniqueOrThrow({ where: { id: customerId }, select: { source: true } })
  ]);
  assert.equal(databaseRows[0]?.name, "marketclaw_yuanpei_manual");
  assert.ok(testCustomer.source?.startsWith("internal_acceptance"), "internal acceptance customer is not marked");
  const oldFalseRecords = await prisma.battleRecord.count({
    where: { customerId, actionTaken: { startsWith: "已生成建议|analysis-session:" } }
  });
  assert.equal(oldFalseRecords, 0, "historical false BattleRecord cleanup is incomplete");

  let browser;
  let createdCustomerId = "";
  const result = { status: "RUNNING" };
  try {
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ["clipboard-read", "clipboard-write"] });
    const page = await context.newPage();
    const browserEvents = [];
    page.on("console", message => { if (message.type() === "error") browserEvents.push(`console:${message.text()}`); });
    page.on("pageerror", error => browserEvents.push(`pageerror:${error.message}`));
    page.on("requestfailed", request => browserEvents.push(`requestfailed:${request.method()}:${request.url()}:${request.failure()?.errorText || ""}`));
    page.setDefaultTimeout(60_000);

    const health = await page.request.get(`${baseUrl}/login`);
    assert.equal(health.status(), 200);
    await login(page, adminEmail, adminPassword, "/admin");

    await page.goto(`${baseUrl}/admin/knowledge/documents`, { waitUntil: "load" });
    await page.waitForURL(url => url.pathname === "/admin/knowledge");
    await page.getByRole("heading", { name: "企业知识库", exact: true }).waitFor();
    await page.getByRole("heading", { name: "全部知识", exact: true }).waitFor();
    assert.equal(await page.locator('a[href="/admin/knowledge/new"]').count(), 1);
    assert.equal(await page.getByRole("link", { name: "资料管理", exact: true }).count(), 0);
    assert.equal(await page.locator("tbody tr").count(), 29);
    const knowledgeSummary = page.locator(".admin-knowledge-summary");
    for (const label of ["知识总量", "已生效", "待确认", "已停用"]) {
      assert.equal(await knowledgeSummary.getByText(label, { exact: true }).count(), 1);
    }

    let row = page.getByRole("row").filter({ hasText: "[YF-06]" });
    for (const action of ["查看", "编辑", "停用", "删除"]) {
      assert.equal(await row.getByRole("button", { name: action, exact: true }).count(), 1, `missing inline action ${action}`);
    }
    await row.scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await row.getByRole("button", { name: "查看", exact: true }).click();
    let dialog = page.getByRole("dialog");
    await dialog.waitFor();
    const preview = await dialog.innerText();
    for (const label of ["来源", "确认人", "确认时间", "更新时间", "状态", "已生效"]) assert.match(preview, new RegExp(label));
    for (const forbiddenLabel of ["SOURCE", "CONFIRMED_BY", "CONFIRMED_AT", "UPDATED_AT", "STATUS", "ACTIVE"]) assert.doesNotMatch(preview, new RegExp(`\\b${forbiddenLabel}\\b`));
    const readingGeometry = await page.evaluate(() => {
      const modal = document.querySelector(".admin-knowledge-editor");
      const content = document.querySelector(".admin-knowledge-reading");
      return { modalWidth: modal?.getBoundingClientRect().width || 0, contentHeight: content?.getBoundingClientRect().height || 0, viewportWidth: innerWidth, viewportHeight: innerHeight };
    });
    assert.ok(readingGeometry.modalWidth >= readingGeometry.viewportWidth * 0.7, JSON.stringify(readingGeometry));
    assert.ok(readingGeometry.contentHeight >= readingGeometry.viewportHeight * 0.45, JSON.stringify(readingGeometry));

    await dialog.getByRole("button", { name: "编辑", exact: true }).click();
    dialog = page.locator('[role="dialog"]');
    await dialog.waitFor();
    const geometry = await page.evaluate(() => {
      const modal = document.querySelector(".admin-knowledge-editor");
      const textarea = document.querySelector(".admin-knowledge-editor-content textarea");
      const modalRect = modal?.getBoundingClientRect();
      const textRect = textarea?.getBoundingClientRect();
      return { modalWidth: modalRect?.width || 0, textareaHeight: textRect?.height || 0, viewportWidth: innerWidth, viewportHeight: innerHeight };
    });
    assert.ok(geometry.modalWidth >= geometry.viewportWidth * 0.7, JSON.stringify(geometry));
    assert.ok(geometry.textareaHeight >= geometry.viewportHeight * 0.45, JSON.stringify(geometry));
    for (const label of ["标题", "分类", "状态", "正文", "来源", "确认人", "确认时间", "更新时间"]) {
      assert.match(await dialog.innerText(), new RegExp(label));
    }

    const title = dialog.getByLabel("标题", { exact: true });
    const content = dialog.locator(".admin-knowledge-editor-content textarea");
    const marker = `内部验收编辑保存验证-${Date.now()}`;
    await title.fill(knowledgeOriginal.name);
    await content.fill(`${knowledgeOriginal.normalizedText}\n\n${marker}`);
    await dialog.getByRole("button", { name: "保存并查看", exact: true }).click();
    await page.getByText("知识已更新。", { exact: true }).waitFor();
    await page.getByRole("dialog").getByRole("button", { name: "编辑", exact: true }).click();
    const scrollAfter = await page.evaluate(() => window.scrollY);
    assert.ok(Math.abs(scrollAfter - scrollBefore) < 80, `scroll was not preserved: ${scrollBefore} -> ${scrollAfter}`);
    assert.match(await page.locator('[role="dialog"]').locator(".admin-knowledge-editor-content textarea").inputValue(), new RegExp(marker));
    await page.locator('[role="dialog"]').locator(".admin-knowledge-editor-content textarea").fill(knowledgeOriginal.normalizedText);
    await page.locator('[role="dialog"]').getByRole("button", { name: "保存并查看", exact: true }).click();
    await page.getByText("知识已更新。", { exact: true }).waitFor();
    await page.getByRole("dialog").getByRole("button", { name: "返回列表", exact: true }).click();

    row = page.getByRole("row").filter({ hasText: "[YF-06]" });
    await row.getByRole("button", { name: "停用", exact: true }).click();
    await page.getByText("知识已更新。", { exact: true }).waitFor();
    assert.equal((await prisma.knowledgeSource.findUniqueOrThrow({ where: { id: knowledgeOriginal.id }, select: { lifecycle: true } })).lifecycle, "disabled");

    await logout(page);
    await login(page, salesEmail, salesPassword, "/");
    const disabledSearch = await analyze(page, knowledgeQuestion);
    assert.equal(disabledSearch.status, 200, JSON.stringify(disabledSearch.payload));
    assert.ok(!(disabledSearch.payload.analysis.knowledgeCitations || []).some(item => item.sourceId === knowledgeOriginal.id));

    await logout(page);
    await login(page, adminEmail, adminPassword, "/admin");
    await page.goto(`${baseUrl}/admin/knowledge`, { waitUntil: "load" });
    row = page.getByRole("row").filter({ hasText: "[YF-06]" });
    await row.getByRole("button", { name: "恢复", exact: true }).click();
    await page.getByText("知识已更新。", { exact: true }).waitFor();

    await logout(page);
    await login(page, salesEmail, salesPassword, "/");
    const restoredSearch = await analyze(page, knowledgeQuestion);
    assert.equal(restoredSearch.status, 200, JSON.stringify(restoredSearch.payload));
    assert.ok((restoredSearch.payload.analysis.knowledgeCitations || []).some(item => item.sourceId === knowledgeOriginal.id));

    await page.goto(`${baseUrl}/wecom-sidebar/advisor?businessPackId=${businessPackId}&customerId=${customerId}&context=manual`, { waitUntil: "load" });
    await page.getByRole("heading", { name: "当前判断", exact: true }).waitFor();
    for (const heading of ["当前判断", "现在最应该干什么", "为什么", "怎么做"]) {
      assert.equal(await page.getByRole("heading", { name: heading, exact: true }).count(), 1, `参谋部缺少“${heading}”`);
    }
    const fullCustomerDetails = page.locator("details").filter({ hasText: "查看完整客户情况" });
    assert.equal(await fullCustomerDetails.count(), 1);
    assert.equal(await fullCustomerDetails.getAttribute("open"), null, "完整客户情况默认未折叠");

    const arsenalResponsePromise = page.waitForResponse(response => response.url().endsWith("/api/sales/arsenal") && response.request().method() === "GET");
    await page.goto(`${baseUrl}/wecom-sidebar/arsenal?businessPackId=${businessPackId}&customerId=${customerId}&context=manual`, { waitUntil: "load" });
    const arsenalResponse = await arsenalResponsePromise;
    assert.equal(arsenalResponse.status(), 200);
    const realWeaponCount = await prisma.arsenalItem.count({ where: { enterpriseId, status: "published" } });
    const caseWeaponCount = await prisma.arsenalItem.count({ where: { enterpriseId, status: "published", category: "case_weapon" } });
    assert.equal(realWeaponCount, 0);
    assert.equal(caseWeaponCount, 0);
    await page.getByRole("heading", { name: "销售资料", exact: true }).waitFor();
    await page.getByText("本次暂无合适资料", { exact: true }).waitFor();
    await page.getByText("当前暂无可用销售资料。", { exact: true }).waitFor();
    assert.equal(await page.getByText("0 个可用武器", { exact: true }).count(), 1);
    assert.equal(await page.getByText("本次暂无合适资料", { exact: true }).count(), 1);
    assert.equal(await page.getByText("当前暂无可用销售资料。", { exact: true }).count(), 1);

    await page.goto(`${baseUrl}/`, { waitUntil: "load" });
    assert.equal(await page.getByRole("link", { name: "手工录入客户", exact: true }).count() >= 1, true);
    const todayResponse = await page.evaluate(async () => {
      const response = await fetch("/api/sales/today-battle", { cache: "no-store" });
      return { status: response.status, payload: await response.json() };
    });
    assert.equal(todayResponse.status, 200, JSON.stringify(todayResponse.payload));
    assert.ok(!todayResponse.payload.customers.some(item => item.customerId === customerId));
    assert.ok(!todayResponse.payload.suggestions.some(item => item.customerId === customerId));

    await page.getByRole("link", { name: "手工录入客户", exact: true }).first().click();
    await page.getByRole("heading", { name: "手工录入客户", exact: true }).waitFor();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1_000);
    const customerName = `内部验收临时客户-${Date.now()}`;
    await page.getByLabel("客户名称", { exact: true }).fill(customerName);
    const customerForm = page.locator("form.tenant-entry-form");
    assert.equal(await customerForm.count(), 1, `customer form missing at ${page.url()}`);
    assert.equal(await page.getByRole("button", { name: "保存客户", exact: true }).isEnabled(), true);
    const createResponsePromise = page.waitForResponse(response => response.url().endsWith("/api/customers") && response.request().method() === "POST");
    await page.getByRole("button", { name: "保存客户", exact: true }).click();
    const createResponse = await Promise.race([
      createResponsePromise,
      page.waitForTimeout(5_000).then(async () => {
        throw new Error(JSON.stringify({ url: page.url(), events: browserEvents, body: (await page.locator("body").innerText()).slice(0, 1200) }));
      })
    ]);
    assert.equal(createResponse.status(), 201);
    await page.waitForURL(url => url.pathname === "/wecom-sidebar/customer-sandbox" && Boolean(url.searchParams.get("customerId")));
    createdCustomerId = new URL(page.url()).searchParams.get("customerId") || "";
    assert.ok(createdCustomerId);
    const createdCustomer = await prisma.customer.findUniqueOrThrow({
      where: { id: createdCustomerId },
      include: { currentStage: { select: { label: true } } }
    });
    assert.equal(createdCustomer.enterpriseId, enterpriseId);
    assert.equal(createdCustomer.currentStage?.label, "建立连接");
    for (const field of ["contact", "coreNeed", "obstacle", "stakeholderRead", "risk", "opportunity", "nextAction"]) assert.equal(createdCustomer[field], "", `${field} was fabricated`);

    const before = await formalCounts();
    await page.goto(`${baseUrl}/wecom-sidebar/reply?businessPackId=${businessPackId}&customerId=${customerId}&context=manual`, { waitUntil: "load" });
    await page.getByRole("heading", { name: "客户消息", exact: true }).waitFor();
    const manualInput = page.getByLabel("请输入或粘贴客户刚刚说的话", { exact: true });
    await manualInput.fill(manualQuestion);
    let lastManualPayload;
    for (let index = 0; index < 3; index += 1) {
      const responsePromise = page.waitForResponse(response => response.url().endsWith("/api/sales/analyze") && response.request().method() === "POST");
      await page.getByRole("button", { name: "生成推荐回复", exact: true }).click();
      const response = await responsePromise;
      assert.equal(response.status(), 200);
      lastManualPayload = await response.json();
      assert.equal(lastManualPayload.smartReply?.generationMode, "STANDARD");
      assert.notEqual(lastManualPayload.warning, "AI_FALLBACK");
      await page.getByRole("textbox", { name: "可编辑的推荐回复", exact: true }).waitFor();
    }
    const forbidden = /YF-|YAI-|风险边界|不得由\s*AI|系统判断|脱敏测试|\b(?:prompt|context|internal rule|citation id)\b/i;
    for (const mode of ["简短", "标准", "详细"]) {
      await page.getByRole("button", { name: new RegExp(`^${mode}`) }).click();
      const reply = await page.getByRole("textbox", { name: "可编辑的推荐回复", exact: true }).inputValue();
      assert.ok(reply.trim().length > 0, `${mode}回复为空`);
      assert.equal((reply.match(new RegExp(forbidden.source, "gi")) || []).length, 0, `${mode}回复包含内部信息：${reply}`);
    }
    assert.ok((lastManualPayload.analysis.knowledgeCitations || []).length > 0, "manual reply did not retrieve enterprise knowledge");
    assert.equal(await page.getByRole("button", { name: "复制回复", exact: true }).count(), 1);
    const bestAssetSection = page.locator('section[aria-labelledby="best-material-heading"]');
    const bestAssetCount = await bestAssetSection.locator("article").count();
    assert.ok(bestAssetCount <= 3, `最佳推荐资料超过3条：${bestAssetCount}`);
    if (bestAssetCount === 0) assert.equal(await bestAssetSection.getByText("本次暂无合适资料", { exact: true }).count(), 1);
    const nextActionText = await page.locator('section[aria-labelledby="next-action-heading"] p').innerText();
    assert.doesNotMatch(nextActionText, /持续跟进|加强沟通|确认影响|确认经营陈述适用范围/, `下一步行动过于空泛：${nextActionText}`);
    const replyOrder = await page.evaluate(() => {
      const nodes = ["customer-message-heading", "recommended-reply-heading", "best-material-heading", "customer-judgment-heading", "next-action-heading"]
        .map(id => document.getElementById(id));
      nodes.push(document.querySelector("details summary"));
      return nodes.every(Boolean) && nodes.every((node, index) => index === 0 || Boolean(nodes[index - 1]?.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    assert.equal(replyOrder, true, "智能回复六层 DOM 顺序错误");
    await page.getByText(/查看判断依据与知识引用/, { exact: true }).click();
    assert.match(await page.locator("main").innerText(), /知识引用/);
    assert.match(await page.locator("main").innerText(), /复制后由销售在客户会话中确认发送/);
    assert.doesNotMatch(await page.locator("main").innerText(), /正在分析客户最新消息/);
    const after = await formalCounts();
    assert.deepEqual(after, before, "generating three suggestions changed formal follow-up records");

    assert.equal(await prisma.knowledgeSource.count({ where: { enterpriseId, lifecycle: "imported" } }), 29);
    assert.equal(await prisma.knowledgeSource.count({ where: { enterpriseId: { not: enterpriseId } } }), 0);
    result.status = "PASS";
    result.httpStatus = health.status();
    result.knowledgeSinglePage = "PASS";
    result.knowledgeInlineActions = "PASS";
    result.knowledgeLargeEditor = "PASS";
    result.knowledgeDisableRestore = "PASS";
    result.advisorStructure = "PASS_4_BLOCKS";
    result.advisorInformationOverload = "PASS_DETAILS_COLLAPSED";
    result.realWeaponCount = realWeaponCount;
    result.fakeCaseCount = caseWeaponCount;
    result.weaponHonestEmptyState = "PASS";
    result.manualCustomer = "PASS";
    result.customerDestination = "PASS";
    result.testCustomerTodayBattle = "PASS";
    result.smartReplyManual = "PASS";
    result.smartReplyGenerationMode = lastManualPayload.smartReply.generationMode;
    result.suggestionGenerations = 3;
    result.shortReplyCustomerOnly = "PASS";
    result.standardReplyCustomerOnly = "PASS";
    result.detailedReplyCustomerOnly = "PASS";
    result.customerReplyInternalLeakCount = 0;
    result.bestAssetCount = bestAssetCount;
    result.nextActionSpecificity = "PASS";
    result.formalBefore = before;
    result.formalAfter = after;
    result.oldFalseRecords = oldFalseRecords;
    result.activeKnowledge = 29;
    result.tenantIsolation = "PASS";
  } finally {
    const currentKnowledge = await prisma.knowledgeSource.findUnique({ where: { id: knowledgeOriginal.id } });
    if (currentKnowledge && (
      currentKnowledge.name !== knowledgeOriginal.name ||
      currentKnowledge.normalizedText !== knowledgeOriginal.normalizedText ||
      currentKnowledge.lifecycle !== knowledgeOriginal.lifecycle ||
      currentKnowledge.category !== knowledgeOriginal.category
    )) {
      await prisma.knowledgeSource.update({
        where: { id: knowledgeOriginal.id },
        data: {
          name: knowledgeOriginal.name,
          category: knowledgeOriginal.category,
          lifecycle: knowledgeOriginal.lifecycle,
          normalizedText: knowledgeOriginal.normalizedText,
          contentHash: createHash("sha256").update(knowledgeOriginal.normalizedText, "utf8").digest("hex"),
          fileSizeBytes: Buffer.byteLength(knowledgeOriginal.normalizedText, "utf8"),
          storageRef: knowledgeOriginal.storageRef
        }
      });
    }
    if (createdCustomerId) {
      await prisma.customer.deleteMany({ where: { id: createdCustomerId, enterpriseId, source: { startsWith: "manual" } } });
    }
    if (browser) await browser.close();
    await prisma.$disconnect();
  }
  console.log(JSON.stringify(result, null, 2));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
