const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { chromium } = require("playwright");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

assert.notEqual(process.env.NODE_ENV, "production", "Customer operations browser acceptance is forbidden in production");
if (!process.env.DATABASE_URL?.includes("127.0.0.1")) throw new Error("Customer operations browser acceptance requires an explicit loopback database");

const baseUrl = process.env.CUSTOMER_OPERATIONS_URL || "http://127.0.0.1:3214";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(baseUrl).hostname), "Browser acceptance requires a loopback app");
const fixedImageBusiness = process.argv.includes("--fixed-image-business");
const expectedReleaseTag = process.env.CUSTOMER_OPERATIONS_EXPECTED_RELEASE_TAG || "v1.4.38-pr115-staging-test";
if (fixedImageBusiness) {
  assert.equal(baseUrl, "http://localhost:3000");
  const db = new URL(process.env.DATABASE_URL);
  assert.deepEqual([db.hostname, db.port, db.pathname], ["127.0.0.1", "5432", "/release_verify"]);
  assert.match(process.env.CUSTOMER_OPERATIONS_EXPECTED_COMMIT || "", /^[a-f0-9]{40}$/);
  assert.ok(["v1.4.38-pr115-staging-test", "v1.4.38"].includes(expectedReleaseTag));
}
const evidenceDir = process.env.CUSTOMER_OPERATIONS_EVIDENCE_DIR;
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
  teammate: `customer-browser-teammate-${suffix}`,
  foreignSales: `customer-browser-foreign-sales-${suffix}`,
  admin: `customer-browser-admin-${suffix}`,
  stage1: `customer-browser-stage-1-${suffix}`,
  stage2: `customer-browser-stage-2-${suffix}`,
  foreignStage: `customer-browser-foreign-stage-${suffix}`,
  tag: `customer-browser-tag-${suffix}`,
  customer: `customer-browser-customer-${suffix}`,
  sibling: `customer-browser-sibling-${suffix}`,
  legacy: `customer-browser-legacy-${suffix}`,
  weapon: `customer-browser-weapon-${suffix}`,
  foreignCustomer: `customer-browser-foreign-customer-${suffix}`
};
const salesEmail = `${ids.sales}@example.invalid`;
const adminEmail = `${ids.admin}@example.invalid`;
const password = "Customer-Loop-Only-2026";
const modelCapture = { calls: 0, input: null };

async function login(page, email) {
  if (fixedImageBusiness) {
    await page.goto(`${baseUrl}/api/health`, { waitUntil: "domcontentloaded" });
    const result = await page.evaluate(async credentials => {
      const response = await fetch("/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(credentials)
      });
      return { status: response.status, role: (await response.json()).role };
    }, { email, password });
    const admin = email === adminEmail;
    assert.deepEqual(result, { status: 200, role: admin ? "admin" : "sales" });
    await page.goto(`${baseUrl}${admin ? "/admin" : "/"}`, { waitUntil: "domcontentloaded" });
    return;
  }
  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
  await page.getByLabel("邮箱", { exact: true }).fill(email);
  await page.getByLabel("密码", { exact: true }).fill(password);
  const authenticated = page.waitForResponse(response => response.url().endsWith("/api/auth/login") && response.request().method() === "POST");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  const response = await authenticated;
  assert.equal(response.status(), 200, `fixture login failed for ${email}`);
  await page.waitForURL(url => url.pathname === (email === adminEmail ? "/admin" : "/"));
}

async function verifyRetry(client, url, submitted, id, customerId, count, changes, responseId) {
  const repeat = await Promise.all([1, 2].map(() => client.post(url, { data: submitted })));
  for (const response of repeat) {
    assert.ok(response.ok());
    assert.equal(responseId(await response.json()), id);
  }
  for (const change of changes) {
    const response = await client.post(url, { data: { ...submitted, ...change } });
    assert.equal(response.status(), 409);
    assert.deepEqual(await response.json(), {
      code: "FOLLOWUP_REQUEST_CONFLICT", error: "原跟进记录已保存，本次修改未保存。请查看原记录。"
    });
  }
  assert.equal(await prisma.battleRecord.count({ where: { customerId } }), count);
}

function hideSavedResponse(page, url) {
  let saved;
  return page.route(url, async route => {
    const response = await route.fetch();
    saved = { status: response.status(), body: await response.json() };
    await route.fulfill({ status: 503, json: { code: "TEMPORARY_TEST_RESPONSE" } });
  }, { times: 1 }).then(() => () => saved);
}

async function verifyModelHistory(customerId, feedback, actualResult) {
  const vars = {
    MARKETCLAW_REASONING_ARCHITECTURE: "v3", MARKETCLAW_V3_CANDIDATE_VALIDATED: "true",
    MARKETCLAW_SALES_RESPONSE_MODE: "fast"
  };
  const original = Object.fromEntries(Object.keys(vars).map(key => [key, process.env[key]]));
  Object.assign(process.env, vars);
  try {
    const previousCalls = modelCapture.calls;
    modelCapture.input = null;
    const provider = {
      providerName: "synthetic", modelId: "offline-only", capabilities: () => ({ structuredOutput: true }),
      invokeStructured: async request => {
        modelCapture.calls++;
        modelCapture.input = request.input;
        return { status: "provider_unavailable" };
      }
    };
    const route = loadTypescriptModule(path.join(root, "app/api/sales/analyze/route.ts"), {
      "@/lib/prisma": { prisma },
      "@/lib/auth-mode": { requireApplicationIdentity: async () => ({ enterpriseId: ids.enterprise, userId: ids.sales, userName: "合成销售", role: "sales" }) },
      "@/lib/ai/usage-ledger": { runWithAiUsageContext: async (_context, operation) => operation(), markAiUsageKnowledge: () => {} },
      "@/lib/ai/configured-production-llm-provider": { configuredProductionLLMProvider: () => provider }
    });
    await route.POST(new Request(`${baseUrl}/api/sales/analyze`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customerId, communication: "那之前的进展怎么样？", confirmedHistory: "客户端伪造的历史事实" })
    }));
    assert.equal(modelCapture.calls, previousCalls + 1);
    const modelInput = modelCapture.input;
    assert.ok(modelInput.customer_history.includes(`客户反馈：${feedback}`));
    assert.ok(modelInput.customer_history.includes(`实际结果：${actualResult}`));
    assert.match(modelInput.customer_history, /实际动作：/);
    assert.doesNotMatch(JSON.stringify(modelInput), /旧建议不得作为事实|档案混写建议|历史下一步未经执行|客户端伪造的历史事实/);
    const profile = loadTypescriptModule(path.join(root, "lib/customer-operations.ts"), { "@/lib/prisma": { prisma } });
    assert.equal((await profile.readCustomerProfile(ids.enterprise, customerId)).confirmedHistory, modelInput.customer_history);
  } finally {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

async function cleanup() {
  const customerIds = [ids.customer, ids.sibling, ids.legacy, ids.foreignCustomer];
  await prisma.customerHandover.deleteMany({ where: { enterpriseId: ids.enterprise, customerId: { in: customerIds } } });
  await prisma.salesFollowupDraft.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.battleRecord.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.customerTagAssignment.deleteMany({ where: { enterpriseId: ids.enterprise } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.user.deleteMany({ where: { id: { in: [ids.sales, ids.admin, ids.teammate, ids.foreignSales] } } });
  await prisma.customerTag.deleteMany({ where: { id: ids.tag } });
  await prisma.arsenalItem.deleteMany({ where: { id: ids.weapon } });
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
    { id: ids.teammate, enterpriseId: ids.enterprise, name: "同企业另一销售", email: `${ids.teammate}@example.invalid`, role: "sales", passwordHash },
    { id: ids.foreignSales, enterpriseId: ids.foreignEnterprise, name: "另一企业销售", email: `${ids.foreignSales}@example.invalid`, role: "sales", passwordHash },
    { id: ids.admin, enterpriseId: ids.enterprise, name: "闭环验收管理员", email: adminEmail, role: "admin", passwordHash }
  ] });
  await prisma.stageOption.createMany({ data: [
    { id: ids.stage1, enterpriseId: ids.enterprise, value: "whole_wood_connect", label: "认识客户", sortOrder: 10 },
    { id: ids.stage2, enterpriseId: ids.enterprise, value: "whole_wood_discovery", label: "核对需求（本企业）", sortOrder: 20 },
    { id: ids.foreignStage, enterpriseId: ids.foreignEnterprise, value: "whole_wood_discovery", label: "隔离企业阶段", sortOrder: 10 }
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
      stage: "whole_wood_connect",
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
      stage: "whole_wood_discovery",
      coreNeed: "",
      obstacle: "",
      stakeholderRead: "",
      lastCommunication: "",
      risk: "",
      opportunity: "",
      nextAction: ""
    }
  ] });
  const extraCustomer = { enterpriseId: ids.enterprise, businessPackId: ids.pack, ownerUserId: ids.teammate, contact: "合成联系人", coreNeed: "", obstacle: "",
    stakeholderRead: "", lastCommunication: "", risk: "", opportunity: "", nextAction: "" };
  await prisma.customer.createMany({ data: [
    { ...extraCustomer, id: ids.sibling, name: "同企业另一客户", stage: "historical-unmapped" },
    { ...extraCustomer, id: ids.legacy, name: "使用历史名称客户", stage: "需求洞察" }
  ] });
  await prisma.arsenalItem.create({ data: { id: ids.weapon, enterpriseId: ids.enterprise, businessPackId: ids.pack, relatedStageId: ids.stage2,
    title: "合成样品核对表", category: "product_weapon", description: "样品核对项目：颜色、表面效果、规格。", script: "您方便时可以先看看样品，我们再核对颜色和规格。" } });
  await prisma.battleRecord.create({ data: { customerId: ids.legacy, businessPackId: ids.pack, operator: "历史合成销售",
    originalCommunication: "客户提问。AI判断：待核实。建议回复：先核对样品。", actionTaken: "手工记录客户跟进",
    analysisJson: "{}", finalReply: "", arsenalIdsJson: "[]", nextAction: "" } });

  const browser = await chromium.launch({ ...(process.platform === "win32" ? { channel: "msedge" } : {}), headless: true });
  try {
    const admin = await browser.newContext();
    const adminPage = await admin.newPage();
    await login(adminPage, adminEmail);
    if (fixedImageBusiness) {
      const identity = await admin.request.get(`${baseUrl}/api/build-info`);
      assert.equal(identity.status(), 200);
      const build = await identity.json();
      assert.equal(build.commit, process.env.CUSTOMER_OPERATIONS_EXPECTED_COMMIT);
      assert.equal(build.releaseTag, expectedReleaseTag);
    }
    assert.equal((await admin.request.get(`${baseUrl}/api/admin/operation-config`)).status(), 200);
    await adminPage.getByRole("link", { name: "处理待分配客户" }).click();
    await adminPage.getByRole("list", { name: "可分配客户" }).getByRole("checkbox", { name: /浏览器闭环客户/ }).check();
    await adminPage.getByLabel("接收负责人").selectOption(ids.sales);
    await adminPage.getByRole("button", { name: "预览交接" }).click();
    await adminPage.getByRole("button", { name: "确认分配 1 位客户" }).click();
    await adminPage.getByText("已完成 1 位客户的分配。", { exact: true }).waitFor();
    assert.equal((await prisma.customer.findUniqueOrThrow({ where: { id: ids.customer } })).ownerUserId, ids.sales);
    assert.equal(await prisma.customerHandover.count({ where: { customerId: ids.customer, toUserId: ids.sales } }), 1);
    if (evidenceDir) await adminPage.screenshot({ path: path.join(evidenceDir, "01-admin-assigned.png"), fullPage: true });

    const sales = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: "Asia/Shanghai" });
    await sales.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
    const page = await sales.newPage();
    await login(page, salesEmail);
    await page.waitForURL(url => url.pathname === "/");
    const tasks = page.getByRole("region", { name: "我的客户待办" });
    await tasks.getByRole("link", { name: "浏览器闭环客户", exact: true }).click();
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

    const scout = await browser.newContext();
    const scoutPage = await scout.newPage();
    await login(scoutPage, `${ids.teammate}@example.invalid`);
    const own = await (await scout.request.get(`${baseUrl}/api/sales/customer-dashboard?status=all`)).json();
    assert.ok(!own.customers.some(customer => customer.id === ids.customer), "Shared customers must not appear in another sales member’s personal tasks");
    assert.equal((await scout.request.get(`${baseUrl}/api/customers/${ids.customer}`)).status(), 200, "Existing same-enterprise shared profile access is preserved");
    assert.equal((await scout.request.get(`${baseUrl}/api/admin/customer-assignments/batch`)).status(), 403);
    const foreign = await browser.newContext();
    await login(await foreign.newPage(), `${ids.foreignSales}@example.invalid`);
    assert.equal((await foreign.request.get(`${baseUrl}/api/customers/${ids.customer}`)).status(), 404);
    const foreignCatalog = await (await foreign.request.get(`${baseUrl}/api/sales/arsenal`)).json();
    assert.deepEqual(foreignCatalog.customerStages.map(stage => stage.name), ["隔离企业阶段"]);
    assert.ok(!foreignCatalog.items.some(item => item.id === ids.weapon));

    const catalog = await (await sales.request.get(`${baseUrl}/api/sales/arsenal`)).json();
    assert.deepEqual(catalog.customerStages.map(stage => stage.name), ["认识客户", "核对需求（本企业）"]);
    assert.equal(catalog.items.find(item => item.id === ids.weapon)?.applicableStage, "核对需求（本企业）");
    const legacy = (await (await sales.request.get(`${baseUrl}/api/customers/${ids.legacy}`)).json()).customer;
    assert.equal(legacy.currentStage.id, ids.stage2);
    assert.equal((await prisma.customer.findUniqueOrThrow({ where: { id: ids.legacy } })).stage, "需求洞察");
    const unknown = (await (await sales.request.get(`${baseUrl}/api/customers/${ids.sibling}`)).json()).customer;
    assert.equal(unknown.currentStage, null);
    assert.match(unknown.stageLabel, /阶段待核对.*historical-unmapped/);
    const filtered = await (await admin.request.get(`${baseUrl}/api/admin/customer-dashboard?status=all&stage=${ids.stage2}`)).json();
    assert.deepEqual(new Set(filtered.customers.map(item => item.id)), new Set([ids.customer, ids.legacy]));
    const stagePreview = await admin.request.post(`${baseUrl}/api/admin/customer-assignments/batch`, { data: {
      action: "preview", ownerUserId: ids.sales, selection: { customerIds: [ids.legacy] }
    } });
    assert.equal(stagePreview.status(), 200);
    assert.equal((await stagePreview.json()).rows[0].currentStage.label, "核对需求（本企业）");
    const review = await (await admin.request.get(`${baseUrl}/api/admin/followup-records?review=1`)).json();
    assert.equal(review.total, 1);
    assert.match(review.records[0].originalCommunication, /AI判断/);
    assert.equal((await (await admin.request.get(`${baseUrl}/api/admin/followup-records`)).json()).total, 0);

    await page.getByRole("button", { name: "武器库", exact: true }).click();
    const material = page.locator("details").filter({ has: page.getByRole("heading", { name: "合成样品核对表" }) }).first();
    await material.locator("summary").click();
    await material.getByText("样品核对项目：颜色、表面效果、规格。", { exact: true }).waitFor();
    await material.getByRole("button", { name: "复制建议说法" }).click();
    if (!fixedImageBusiness) {
      await page.getByRole("button", { name: "智能回复", exact: true }).click();
      await page.getByLabel("输入或粘贴客户原话").fill("请问 A 型可以先看样品吗？");
      const analysisReady = page.waitForResponse(response => response.url().endsWith("/api/sales/analyze") && response.request().method() === "POST");
      await page.getByRole("button", { name: "生成推荐回复" }).click();
      const analyzed = await analysisReady;
      assert.equal(analyzed.status(), 200);
      assert.equal((await analyzed.json()).smartReply.customerJudgment.stage, "核对需求（本企业）");
      await page.getByRole("button", { name: "复制回复", exact: true }).click();
      assert.ok((await page.evaluate(() => navigator.clipboard.readText())).length > 0);
    }
    assert.equal(await prisma.battleRecord.count({ where: { customerId: ids.customer } }), 0);

    await page.getByRole("button", { name: "跟进记录", exact: true }).click();
    await page.getByRole("heading", { name: "记录本次跟进", exact: true }).waitFor();
    if (fixedImageBusiness) {
      await page.getByLabel("已发生的沟通内容").fill("已致电合成客户并核对样品范围。");
      await page.getByRole("button", { name: "直接人工记录" }).click();
    }
    await page.getByLabel(/实际动作/).fill("电话核对了样品范围");
    await page.getByLabel("本次实际结果").fill("客户确认先看样品");
    await page.getByLabel(/客户反馈/).fill("请先确认哑光样品规格");
    await page.getByLabel("下次跟进计划").selectOption("update");
    await page.getByLabel(/下一步动作/).fill("联系客户确认样品规格");
    const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    await page.getByLabel("下次跟进时间").fill(`${today}T16:30`);
    await page.getByRole("button", { name: "更换客户" }).click();
    await page.getByLabel("手动选择客户").selectOption(ids.sibling);
    await page.getByText("同企业另一客户", { exact: true }).first().waitFor();
    assert.equal(await page.getByLabel(/实际动作/).count(), 0, "The next customer cannot inherit the active draft");
    await page.getByLabel("手动选择客户").selectOption(ids.customer);
    await page.getByText(/本条跟进将写入：浏览器闭环客户.*下次负责人：闭环验收销售/).waitFor();
    assert.equal(await page.getByLabel(/实际动作/).inputValue(), "电话核对了样品范围");
    if (evidenceDir) await page.screenshot({ path: path.join(evidenceDir, "02-confirm-followup.png"), fullPage: true });
    const saved = page.waitForResponse(response => response.url().endsWith(`/api/customers/${ids.customer}/followups`) && response.request().method() === "POST");
    await page.getByRole("button", { name: "确认实际跟进并保存" }).click();
    const confirmation = await saved;
    assert.equal(confirmation.status(), 201);
    const requestBody = confirmation.request().postDataJSON();
    const confirmedRecord = (await confirmation.json()).record;
    const differentTime = new Date(Date.parse(requestBody.followUpAt) + 3600000).toISOString();
    const changedFacts = [{ customerResponse: "修改反馈" }, { followUpAt: differentTime }];
    await verifyRetry(sales.request, confirmation.url(), requestBody, confirmedRecord.id, ids.customer, 1,
      [...changedFacts, { actionTaken: "修改实际动作" }, { nextAction: "修改已保存的下次动作" }], result => result.record.id);
    const wrongOwner = await sales.request.post(confirmation.url(), { data: {
      ...requestBody, requestId: crypto.randomUUID(), expectedOwnerUserId: ids.teammate
    } });
    assert.equal(wrongOwner.status(), 409);
    assert.equal((await wrongOwner.json()).code, "FOLLOWUP_OWNER_CHANGED");
    await page.getByRole("status").filter({ hasText: "跟进记录已保存，客户下一步已同步更新。" }).waitFor();

    const afterFollowup = await prisma.customer.findUniqueOrThrow({ where: { id: ids.customer } });
    assert.equal(afterFollowup.nextAction, "联系客户确认样品规格");
    assert.equal(afterFollowup.currentStageId, ids.stage2);
    assert.ok(afterFollowup.lastFollowUpAt);
    assert.equal(await prisma.battleRecord.count({ where: { customerId: ids.customer } }), 1);
    assert.equal(await prisma.salesFollowupDraft.count({ where: { customerId: ids.customer, status: "pending" } }), 0);
    assert.equal(await prisma.battleRecord.count({ where: { customerId: ids.sibling } }), 0);
    const due = await (await sales.request.get(`${baseUrl}/api/sales/customer-dashboard?status=due`)).json();
    assert.equal(due.metrics.completed, 1);
    assert.equal(due.customers.find(item => item.id === ids.customer)?.nextFollowUpAt, confirmedRecord.followUpAt);
    const report = await (await admin.request.get(`${baseUrl}/api/admin/followup-records`)).json();
    assert.equal(report.total, 1);
    assert.equal(report.records[0].id, confirmedRecord.id);
    assert.equal(report.records[0].followUpAt, confirmedRecord.followUpAt);
    assert.equal(report.records[0].customerResponse, "请先确认哑光样品规格");
    assert.equal(report.records[0].nextFollowupOwner, "闭环验收销售");

    const nextDay = new Date(Date.parse(`${today}T16:30:00+08:00`) + 24 * 3600000);
    const dashboard = loadTypescriptModule(path.join(root, "lib/customer-dashboard.ts"), { "@/lib/prisma": { prisma } });
    const later = await dashboard.readCustomerDashboard({ enterpriseId: ids.enterprise, userId: ids.sales, role: "sales" }, { status: "overdue", page: 1 }, nextDay);
    assert.equal(later.customers[0]?.id, ids.customer);
    assert.equal(later.customers[0]?.overdueDays, 1);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseUrl}/wecom-sidebar/action-log?customerId=${encodeURIComponent(ids.customer)}&context=manual`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "记录本次跟进", exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "390px customer operations page must not overflow horizontally");
    if (evidenceDir) await page.screenshot({ path: path.join(evidenceDir, "03-sales-mobile-history.png"), fullPage: true });
    await adminPage.goto(`${baseUrl}/admin/followup-records`, { waitUntil: "domcontentloaded" });
    await adminPage.getByText(/实际结果：客户确认先看样品/).click();
    await adminPage.getByText(`记录编号：${confirmedRecord.id}`, { exact: true }).waitFor();
    if (evidenceDir) await adminPage.screenshot({ path: path.join(evidenceDir, "04-admin-same-record.png"), fullPage: true });
    if (fixedImageBusiness) {
      const tasksPage = await sales.newPage();
      await tasksPage.goto(baseUrl, { waitUntil: "domcontentloaded" });
      const tasks = tasksPage.getByRole("region", { name: "我的客户待办" });
      await tasks.getByRole("button", { name: /今日应跟进/ }).click();
      await tasks.getByRole("heading", { name: "今日应跟进", exact: true }).waitFor();
      const dueCustomer = tasks.getByRole("article").filter({ has: tasksPage.getByRole("link", { name: "浏览器闭环客户", exact: true }) });
      await dueCustomer.getByText("闭环验收销售", { exact: true }).waitFor();
      await dueCustomer.getByText("联系客户确认样品规格", { exact: true }).waitFor();
      await dueCustomer.getByText(`${today} 16:30:00`, { exact: true }).waitFor();
      console.log(JSON.stringify({ status: "PR115_FIXED_IMAGE_BUSINESS_PASS", administratorAndSales: true, assignment: true,
        confirmedFollowupCount: 1, dueTaskAt: confirmedRecord.followUpAt, adminSameRecord: report.records[0].id === confirmedRecord.id,
        tenantIsolation: true, realWecomOrModel: false }));
      return;
    }
    await page.goto(`${baseUrl}/conversations`, { waitUntil: "domcontentloaded" });
    await page.getByText("尚无可用会话数据", { exact: true }).waitFor();
    await page.getByText(/消息读取和同步状态待核验/).waitFor();
    const noPlan = await scout.request.post(`${baseUrl}/api/customers/${ids.sibling}/followups`, { data: {
      ...requestBody, requestId: crypto.randomUUID(), expectedOwnerUserId: ids.teammate, content: "合成客户暂未确定下次时间",
      customerResponse: "尚未收到反馈", planMode: undefined, nextAction: "", followUpAt: "", currentStageId: ""
    } });
    assert.equal(noPlan.status(), 201);
    const unplanned = await (await scout.request.get(`${baseUrl}/api/sales/customer-dashboard?status=unplanned`)).json();
    assert.ok(unplanned.customers.some(item => item.id === ids.sibling && item.nextFollowUpAt === null));

    // The manual form defaults to preserving a real, existing plan. Mixed free text
    // is preserved for history display while structured confirmation feeds analysis.
    const manualKeepPage = await sales.newPage();
    await manualKeepPage.setViewportSize({ width: 390, height: 844 });
    await manualKeepPage.goto(`${baseUrl}/wecom-sidebar/action-log?customerId=${encodeURIComponent(ids.customer)}&context=manual`, { waitUntil: "domcontentloaded" });
    const mixedSource = "电话原文。建议回复：旧建议不得作为事实；AI判断：档案混写建议。";
    const mixedFeedback = "客户说请先比哑光和半哑光";
    const mixedResult = "已确认客户只看样品";
    await manualKeepPage.getByLabel("已发生的沟通内容").fill(mixedSource);
    await manualKeepPage.getByRole("button", { name: "直接人工记录" }).click();
    assert.equal(await manualKeepPage.getByLabel("下次跟进计划").inputValue(), "keep");
    await manualKeepPage.getByText(/当前计划：联系客户确认样品规格/).waitFor();
    await manualKeepPage.getByLabel("实际动作").fill("电话回访并核对表面效果");
    await manualKeepPage.getByLabel("本次实际结果").fill(mixedResult);
    await manualKeepPage.getByLabel("客户反馈").fill(mixedFeedback);
    const readSavedManual = await hideSavedResponse(manualKeepPage, confirmation.url());
    await manualKeepPage.getByRole("button", { name: "确认实际跟进并保存" }).click();
    await manualKeepPage.getByRole("alert").filter({ hasText: "跟进记录保存失败" }).waitFor();
    const keptManual = readSavedManual();
    assert.equal(keptManual.status, 201);
    assert.equal(keptManual.body.record.followUpAt, confirmedRecord.followUpAt);
    await manualKeepPage.getByLabel("客户反馈").fill("手工记录修改后重试");
    await manualKeepPage.getByRole("button", { name: "确认实际跟进并保存" }).click();
    await manualKeepPage.getByRole("alert").filter({ hasText: "原跟进记录已保存，本次修改未保存。" }).waitFor();
    assert.equal(await prisma.battleRecord.count({ where: { customerId: ids.customer } }), 2);
    const manualCustomer = await prisma.customer.findUniqueOrThrow({ where: { id: ids.customer } });
    assert.equal(manualCustomer.nextAction, afterFollowup.nextAction);
    assert.equal(manualCustomer.nextFollowUpAt.toISOString(), confirmedRecord.followUpAt);
    assert.equal(manualCustomer.lastCommunication, mixedSource);
    await prisma.battleRecord.create({ data: { customerId: ids.customer, businessPackId: ids.pack, operator: "合成历史销售",
      originalCommunication: "建议回复：旧建议不得作为事实", nextAction: "历史下一步未经执行",
      actionTaken: "历史下一步未经执行", analysisJson: "{}", finalReply: "", arsenalIdsJson: "[]" } });
    await verifyModelHistory(ids.customer, mixedFeedback, mixedResult);
    const manualCancel = await sales.request.post(confirmation.url(), { data: { ...requestBody,
      requestId: crypto.randomUUID(), planMode: "cancel", nextAction: "", followUpAt: "" } });
    assert.equal(manualCancel.status(), 201);
    const cancelledManual = await prisma.customer.findUniqueOrThrow({ where: { id: ids.customer } });
    assert.equal(cancelledManual.nextAction, "");
    assert.equal(cancelledManual.nextFollowUpAt, null);

    await prisma.customer.update({ where: { id: ids.sibling }, data: { nextAction: "原有的样品复核", nextFollowUpAt: new Date(confirmedRecord.followUpAt) } });
    const draftApi = `${baseUrl}/api/sales/followups`;
    async function stage(sourceText) {
      const response = await scout.request.post(draftApi, { data: { action: "stage", customerId: ids.sibling, sourceText } });
      assert.equal(response.status(), 200);
      const result = await response.json();
      assert.equal(result.status, "pending");
      return result;
    }
    await stage("客户需要两套合成样品，明天联系核对规格。");
    await scoutPage.goto(`${baseUrl}/wecom-sidebar/action-log?customerId=${encodeURIComponent(ids.sibling)}&context=manual`, { waitUntil: "domcontentloaded" });
    await scoutPage.getByText("待确认信息 · 1 条", { exact: true }).click();
    const pending = scoutPage.locator("article").filter({ has: scoutPage.getByRole("button", { name: "记入本次跟进" }) });
    await pending.getByText(/当前计划：原有的样品复核/).waitFor();
    assert.equal(await pending.getByLabel("下次跟进计划").inputValue(), "keep");
    await pending.getByLabel("实际动作").fill("当面核对了样品规格");
    await pending.getByLabel("本次实际结果").fill("两种表面已经确认");
    await pending.getByLabel("客户反馈").fill("客户接受继续看两种表面");
    if (evidenceDir) await scoutPage.screenshot({ path: path.join(evidenceDir, "05-confirm-draft-keep-plan.png"), fullPage: true });
    const readSavedDraft = await hideSavedResponse(scoutPage, draftApi);
    const submittedDraft = scoutPage.waitForRequest(request => request.url() === draftApi && request.method() === "POST");
    await pending.getByRole("button", { name: "记入本次跟进" }).click();
    const draftRequest = (await submittedDraft).postDataJSON();
    await scoutPage.getByRole("alert").filter({ hasText: "操作未完成" }).waitFor();
    const keptDraft = readSavedDraft();
    assert.equal(keptDraft.status, 200);
    const { recordId: draftRecord } = keptDraft.body;
    await pending.getByLabel("客户反馈").fill("草稿修改后重试");
    await pending.getByRole("button", { name: "记入本次跟进" }).click();
    await scoutPage.getByRole("alert").filter({ hasText: "原跟进记录已保存，本次修改未保存。" }).waitFor();
    await verifyRetry(scout.request, draftApi, draftRequest, draftRecord, ids.sibling, 2,
      [...changedFacts, { actualAction: "修改实际动作" }, { fields: { ...draftRequest.fields, nextAction: "修改下次动作" } }], result => result.recordId);
    const siblingPlan = await prisma.customer.findUniqueOrThrow({ where: { id: ids.sibling } });
    assert.equal(siblingPlan.nextAction, "原有的样品复核");
    assert.equal(siblingPlan.nextFollowUpAt.toISOString(), confirmedRecord.followUpAt);
    const siblingHistory = await (await admin.request.get(`${baseUrl}/api/customers/${ids.sibling}/followups`)).json();
    assert.equal(siblingHistory.records.find(record => record.id === draftRecord)?.result, "两种表面已经确认");
    await verifyModelHistory(ids.sibling, "客户接受继续看两种表面", "两种表面已经确认");
    for (const planMode of ["update", "cancel"]) {
      const nextDraft = await stage(`客户需要合成规格，确认操作 ${planMode}。`);
      const nextAction = planMode === "update" ? "改为复核新版样品" : "";
      const response = await scout.request.post(draftApi, { data: { ...draftRequest, id: nextDraft.id,
        fields: { ...nextDraft.fields, nextAction }, planMode, followUpAt: planMode === "update" ? differentTime : "" } });
      assert.equal(response.status(), 200);
      const plan = await prisma.customer.findUniqueOrThrow({ where: { id: ids.sibling } });
      assert.equal(plan.nextAction, nextAction);
      assert.equal(plan.nextFollowUpAt?.toISOString() ?? "", planMode === "update" ? differentTime : "");
    }
    await scout.close();
    await foreign.close();
    await admin.close();
    await sales.close();

    console.log(JSON.stringify({
      status: "CUSTOMER_OPERATIONS_BROWSER_PASS",
      salesProfileEdit: "PASS",
      salesStageChange: "PASS",
      salesStageDefinitionDenied: "PASS",
      customerTagAssociation: "PASS",
      adminAssignment: "PASS",
      ownerTasksAndDueOverdue: "PASS",
      noCountOnCopy: "PASS",
      confirmationRetry: "PASS",
      manualPlanKeepUpdateCancel: "PASS",
      draftPlanKeepUpdateCancel: "PASS",
      bothRetryConflictAndDatabaseCount: "PASS",
      mixedHistoryConfirmedFactsInModelInput: "PASS",
      legacyStageAndRecordReview: "PASS",
      customerSwitch: "PASS",
      emptyConversationState: "PASS",
      noInventedPlanDate: "PASS",
      adminSameRecord: "PASS",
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
