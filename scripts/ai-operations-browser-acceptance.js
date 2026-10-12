const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const baseUrl = process.env.MARKETCLAW_BROWSER_BASE_URL || "http://127.0.0.1:3229";
const password = process.env.MARKETCLAW_BROWSER_TEST_PASSWORD;
if (!password) throw new Error("MARKETCLAW_BROWSER_TEST_PASSWORD is required");

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.MARKETCLAW_BROWSER_EXECUTABLE || undefined });
  try {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 320, height: 760 }]) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      const login = await page.request.post(`${baseUrl}/api/auth/login`, { data: { email: "test-admin@marketclaw.local", password } });
      assert.equal(login.status(), 200);
      await page.goto(`${baseUrl}/admin/ai`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: "AI运营" }).waitFor();
      await page.getByText("volcengine-ark", { exact: true }).waitFor();
      await page.getByText("doubao-seed-2-0-lite-260215", { exact: true }).waitFor();
      await page.getByText("已配置（仅服务端保存）", { exact: true }).waitFor();
      const statusPayload = await page.evaluate(async () => (await fetch("/api/admin/ai/status")).json());
      assert.equal(statusPayload.apiConfigured, true);
      assert.equal(JSON.stringify(statusPayload).includes("local-browser-placeholder-not-real"), false);
      await page.getByRole("tab", { name: "用量与费用" }).click();
      await page.getByText("AI用量自本版本上线后开始统计。", { exact: false }).waitFor();
      await page.getByRole("heading", { name: "成员用量" }).waitFor();
      await page.getByText("test-admin", { exact: true }).first().waitFor();
      await page.getByRole("heading", { name: "最近AI调用" }).waitFor();
      const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      assert.equal(pageOverflow, false, `${viewport.width}px page must not overflow horizontally`);
      await context.close();
    }

    const sales = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const salesPage = await sales.newPage();
    const salesLogin = await salesPage.request.post(`${baseUrl}/api/auth/login`, { data: { email: "test-sales@marketclaw.local", password } });
    assert.equal(salesLogin.status(), 200);
    const response = await salesPage.request.get(`${baseUrl}/api/admin/ai/usage?period=month`);
    assert.equal(response.status(), 403);
    await salesPage.goto(`${baseUrl}/admin/ai`, { waitUntil: "domcontentloaded" });
    await salesPage.getByText("请使用企业管理员账号访问管理后台。", { exact: true }).waitFor();
    assert.equal(await salesPage.getByText("当前价格配置", { exact: true }).count(), 0);
    await sales.close();
    console.log(JSON.stringify({ status: "PASS", desktop: "PASS", mobile320: "PASS", tabs: "PASS", providerModel: "REAL_CONFIG", secretExposure: "ZERO", salesAdminAccess: "DENY" }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
