const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

assert.notEqual(process.env.NODE_ENV, "production", "UI acceptance browser checks are forbidden in production");
const baseUrl = process.env.UI_ROUND1_URL || "http://127.0.0.1:3214";
const root = path.resolve(__dirname, "..");
const email = "owner-acceptance@marketclaw.local";
const password = "MarketClaw-UI-2026!";
const customerId = "ui-v126-customer-yunqi";
const routes = {
  workbench: "/",
  customer: `/wecom-sidebar/customer-sandbox?customerId=${customerId}&context=manual`,
  weapon: `/wecom-sidebar/arsenal?customerId=${customerId}&context=manual`
};

async function assertResponsive(page, label) {
  const measurements = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    offenders: Array.from(document.querySelectorAll("body *")).map(element => {
      const rect = element.getBoundingClientRect();
      return { tag: element.tagName, className: element.getAttribute("class") || "", left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width), scrollWidth: element.scrollWidth };
    }).filter(item => item.left < -1 || item.right > window.innerWidth + 1).slice(0, 8)
  }));
  assert.ok(measurements.document <= measurements.viewport, `${label} document overflows horizontally: ${JSON.stringify(measurements)}`);
  assert.ok(measurements.body <= measurements.viewport, `${label} body overflows horizontally: ${JSON.stringify(measurements)}`);
}

async function main() {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  try {
    await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
    await page.getByLabel("邮箱").fill(email);
    await page.getByLabel("密码").fill(password);
    await Promise.all([
      page.waitForURL(url => url.pathname === "/"),
      page.getByRole("button", { name: "登录", exact: true }).click()
    ]);

    await page.getByRole("heading", { name: "今天先推进最重要的客户", exact: true }).waitFor();
    assert.doesNotMatch(await page.locator("body").innerText(), /analysis-session:/i, "workbench must not expose internal analysis session references");
    await page.screenshot({ path: path.join(root, "docs/acceptance/v126-ui-round1-workbench-desktop.png"), fullPage: true });

    await page.goto(`${baseUrl}${routes.customer}`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "云栖整装", exact: true }).waitFor();
    const customerProfile = page.locator('section[aria-labelledby^="customer-profile-"]');
    await customerProfile.getByText("下一步动作", { exact: true }).waitFor();
    assert.ok((await customerProfile.locator('[class*="nextAction"] strong').innerText()).trim(), "customer next action must remain visible and non-empty");
    assert.doesNotMatch(await page.locator("body").innerText(), /analysis-session:/i, "customer page must not expose internal analysis session references");
    await page.screenshot({ path: path.join(root, "docs/acceptance/v126-ui-round1-customer-desktop.png"), fullPage: true });

    await page.goto(`${baseUrl}${routes.weapon}`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "找到这个客户下一步要用的武器", exact: true }).waitFor();
    await page.getByLabel("当前客户").getByText("云栖整装", { exact: true }).waitFor();
    await page.getByRole("heading", { name: "按销售场景找到可直接使用的武器", exact: true }).waitFor();
    await page.getByText("5 个可用武器", { exact: true }).waitFor();
    await page.getByRole("heading", { name: "为什么原木需要精配", exact: true }).waitFor();
    await page.screenshot({ path: path.join(root, "docs/acceptance/v126-ui-round1-weapon-desktop.png"), fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });

    await page.goto(`${baseUrl}${routes.workbench}`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "今天先推进最重要的客户", exact: true }).waitFor();
    await assertResponsive(page, "390px workbench");
    await page.screenshot({ path: path.join(root, "docs/acceptance/v126-ui-round1-workbench-mobile-390.png"), fullPage: true });

    await page.goto(`${baseUrl}${routes.customer}`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "云栖整装", exact: true }).waitFor();
    await assertResponsive(page, "390px customer operations");
    await page.screenshot({ path: path.join(root, "docs/acceptance/v126-ui-round1-customer-mobile-390.png"), fullPage: true });

    await page.goto(`${baseUrl}${routes.weapon}`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "找到这个客户下一步要用的武器", exact: true }).waitFor();
    await page.getByLabel("当前客户").getByText("云栖整装", { exact: true }).waitFor();
    await page.getByRole("heading", { name: "按销售场景找到可直接使用的武器", exact: true }).waitFor();
    await page.getByText("5 个可用武器", { exact: true }).waitFor();
    await assertResponsive(page, "390px weapon library");
    await page.screenshot({ path: path.join(root, "docs/acceptance/v126-ui-round1-weapon-mobile-390.png"), fullPage: true });

    console.log(JSON.stringify({
      status: "UI_PRODUCTIZATION_ROUND1_BROWSER_PASS",
      login: "PASS",
      role: "sales",
      workbench: "PASS",
      customerOperations: "PASS",
      weaponLibrary: "PASS",
      desktop: "PASS",
      mobile390: "PASS",
      horizontalOverflow: "NONE",
      routes
    }, null, 2));
  } finally {
    await context.close();
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
