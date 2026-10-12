const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const baseUrl = process.env.ENTERPRISE_OPERATION_CONFIG_URL || "http://127.0.0.1:34567";

async function jsonFetch(page, url, options = {}) {
  return page.evaluate(async ({ url, options }) => {
    const response = await fetch(url, options);
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { url, options });
}

async function selectIdentity(page, identity) {
  const response = await page.request.post(`${baseUrl}/api/auth/test-session`, { data: { identity } });
  assert.equal(response.status(), 200);
}

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const admin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await admin.newPage();
    await selectIdentity(page, "test-admin");
    await page.goto(`${baseUrl}/admin/materials`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "企业经营配置", exact: true }).waitFor();
    await page.getByRole("link", { name: /客户管理/ }).waitFor();
    for (const label of ["客户管理", "客户推进阶段", "沟通策略", "销售武器库"]) assert.equal(await page.getByRole("link", { name: new RegExp(label) }).isVisible(), true, await page.locator("body").innerText());
    await page.getByLabel("选择行业模板").selectOption("whole_wood_v1");
    await page.getByRole("button", { name: "初始化企业经营配置" }).click();
    await page.getByText("整木行业模板已初始化。企业现在可以按实际经营方式继续修改。").waitFor();
    for (const metric of ["客户分类 6", "客户标签 8", "推进阶段 7", "规则数量 12", "销售武器 20"]) await page.getByText(metric, { exact: true }).waitFor();

    const repeatedInit = await jsonFetch(page, "/api/admin/operation-config", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "industry_template", templateId: "whole_wood_v1" })
    });
    assert.equal(repeatedInit.status, 200);
    assert.equal(repeatedInit.body.status, "already_initialized");

    await page.getByRole("link", { name: /客户管理/ }).click();
    await page.locator('input[value="战略客户"]').waitFor();
    assert.equal(await page.locator('input[value="战略客户"]').count(), 1);
    assert.equal(await page.locator('input[value="高端住宅"]').count(), 1);
    const strategicCategory = page.locator(".operation-editor-card").filter({ has: page.locator('input[value="战略客户"]') });
    await strategicCategory.getByLabel("说明").fill("本企业重点经营的长期合作客户");
    await strategicCategory.getByRole("button", { name: "保存", exact: true }).click();
    await strategicCategory.getByText("已保存。").waitFor();

    await page.goto(`${baseUrl}/admin/materials/stages`, { waitUntil: "networkidle" });
    await page.locator(".operation-stage-heading").first().waitFor();
    assert.equal(await page.locator(".operation-stage-heading").count(), 7);
    for (const stage of ["认识客户", "了解需求", "认可价值", "沟通方案", "开始合作", "持续合作", "长期经营"]) await page.locator(`input[value="${stage}"]`).waitFor();
    const connectStage = page.locator(".operation-editor-card").filter({ has: page.locator('input[value="认识客户"]') });
    await connectStage.getByLabel("阶段目标").fill("让客户认识本企业价值。");
    await connectStage.getByRole("button", { name: "保存", exact: true }).click();
    await connectStage.getByText("已保存。").waitFor();
    for (const label of ["阶段名称", "阶段编码", "阶段目标", "客户状态描述", "关键推进动作", "完成标准"]) assert.equal(await connectStage.getByLabel(label).count(), 1);
    await connectStage.getByText("推荐销售武器").waitFor();
    await connectStage.getByText("下一阶段").waitFor();
    const separatedConfig = await jsonFetch(page, "/api/admin/operation-config");
    assert.equal(separatedConfig.body.availableTemplates[0].stages[0].stageGoal, "建立初步连接，让客户了解企业。");
    assert.equal(separatedConfig.body.salesStages[0].stageGoal, "让客户认识本企业价值。");

    await page.goto(`${baseUrl}/admin/materials/rules`, { waitUntil: "networkidle" });
    await page.locator(".operation-editor-card").first().waitFor();
    assert.equal(await page.locator(".operation-editor-card").count(), 12);
    const firstRule = page.locator(".operation-editor-card").first();
    await firstRule.getByLabel("规则内容").fill("不先谈价格：先确认需求、场景与价值。");
    await firstRule.getByRole("button", { name: "保存", exact: true }).click();
    await firstRule.getByText("已保存。").waitFor();

    await page.goto(`${baseUrl}/admin/materials/arsenal`, { waitUntil: "networkidle" });
    await page.locator(".operation-editor-list .operation-editor-card").first().waitFor();
    assert.equal(await page.locator(".operation-editor-list .operation-editor-card").count(), 20);
    const precisionWeapon = page.locator(".operation-editor-card").filter({ has: page.locator('input[value="《为什么原木需要精配》"]') });
    await precisionWeapon.getByLabel("适用客户").fill("原木需求与品质导向客户");
    await precisionWeapon.getByRole("button", { name: "保存", exact: true }).click();
    await precisionWeapon.getByText("已保存。").waitFor();
    for (const label of ["适用推进阶段", "适用客户", "使用场景", "客户资料", "配套讲解话术", "下一步动作", "关联知识库内容"]) assert.equal(await precisionWeapon.getByLabel(label).count(), 1);

    const forgedTenant = await jsonFetch(page, "/api/admin/operation-config", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "customer_tag", name: "伪造租户", description: "必须拒绝", tenantId: "another-tenant" })
    });
    assert.equal(forgedTenant.status, 400);

    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(`${baseUrl}/admin/materials`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "企业经营配置", exact: true }).waitFor();
    await page.getByRole("link", { name: /客户管理/ }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "企业经营配置", exact: true }).isVisible(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "320px page must not overflow horizontally");
    await admin.close();

    const sales = await browser.newContext(); const salesPage = await sales.newPage();
    await selectIdentity(salesPage, "test-sales");
    await salesPage.goto(`${baseUrl}/`, { waitUntil: "load" });
    assert.equal((await jsonFetch(salesPage, "/api/admin/operation-config")).status, 403);
    await salesPage.goto(`${baseUrl}/wecom-sidebar/arsenal`, { waitUntil: "networkidle" });
    await salesPage.getByRole("heading", { name: "客户推进阶段", exact: true }).waitFor();
    for (const stage of ["认识客户", "了解需求", "认可价值", "沟通方案", "开始合作", "持续合作", "长期经营"]) await salesPage.getByRole("heading", { name: stage, exact: true }).waitFor();
    await salesPage.getByText(/为什么原木需要精配/).first().waitFor();
    const salesWeapon = salesPage.locator("article").filter({ hasText: "为什么原木需要精配" });
    for (const label of ["适用客户：", "使用场景：", "客户资料：", "配套讲解话术：", "下一步动作：", "关联知识库内容："]) await salesWeapon.getByText(label, { exact: false }).waitFor();
    await salesWeapon.getByRole("button", { name: "复制资料话术" }).waitFor();
    await sales.close();

    console.log(JSON.stringify({ enterpriseAdmin: "PASS", templateInitialization: "PASS", templateInstanceSeparation: "PASS", idempotency: "PASS", businessPackCounts: "6/8/7/12/20", adminEditPaths: "PASS", customerStageFields: "PASS", salesReadOnlyStagesAndWeapons: "PASS", salesDeniedAdminConfig: "PASS", fourModules: "PASS", forgedTenantRejected: "PASS", desktopAnd320px: "PASS" }, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
