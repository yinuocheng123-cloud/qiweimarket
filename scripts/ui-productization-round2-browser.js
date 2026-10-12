const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

assert.notEqual(process.env.NODE_ENV, "production", "Round 2 browser acceptance is forbidden in production");

const baseUrl = process.env.UI_ROUND2_URL || "http://127.0.0.1:3214";
const root = path.resolve(__dirname, "..");
const password = "MarketClaw-Admin-2026!";

async function login(page, email, expectedPath, loginPassword = password) {
  const response = await page.request.post(`${baseUrl}/api/auth/login`, { data: { email, password: loginPassword } });
  assert.equal(response.status(), 200, `login API must accept ${email}`);
  await page.goto(`${baseUrl}${expectedPath}`, { waitUntil: "domcontentloaded" });
  assert.equal(new URL(page.url()).pathname, expectedPath, `${email} must enter ${expectedPath}`);
}

async function waitForReactInteraction(locator) {
  await locator.waitFor();
  await locator.evaluate(element => new Promise(resolve => {
    function ready() {
      if (Object.keys(element).some(key => key.startsWith("__reactProps"))) resolve(true);
      else requestAnimationFrame(ready);
    }
    ready();
  }));
}

async function status(page, pathname) {
  return page.evaluate(async pathValue => (await fetch(pathValue, { cache: "no-store" })).status, pathname);
}

async function assertResponsive(page, label) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${label} must not overflow horizontally`);
}

async function assertDesktopFiltersSingleLine(page, label) {
  const buttonTops = await page.locator(".platform-filters button").evaluateAll(buttons => buttons.map(button => Math.round(button.getBoundingClientRect().top)));
  assert.equal(buttonTops.length, 4, `${label} must retain all four enterprise status filters`);
  assert.equal(new Set(buttonTops).size, 1, `${label} enterprise status filters must stay on one line`);
}

async function main() {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const platformContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ["clipboard-read", "clipboard-write"] });
    const platformPage = await platformContext.newPage();
    await login(platformPage, "platform-acceptance@marketclaw.local", "/platform");
    await platformPage.getByRole("heading", { name: "企业运营管理中心", exact: true }).waitFor();
    await platformPage.getByRole("heading", { name: /企业列表/ }).waitFor();
    await platformPage.getByText("木作经营示范企业", { exact: true }).waitFor();
    assert.equal(await status(platformPage, "/api/admin"), 401, "platform mode must remain outside tenant admin data");
    await assertResponsive(platformPage, "platform desktop");
    await assertDesktopFiltersSingleLine(platformPage, "platform 1440px");
    await platformPage.screenshot({ path: path.join(root, "docs/acceptance/v126-ui-round2-platform-desktop.png"), fullPage: true });

    await platformPage.setViewportSize({ width: 1366, height: 900 });
    await platformPage.goto(`${baseUrl}/platform`, { waitUntil: "domcontentloaded" });
    await platformPage.getByRole("heading", { name: "企业运营管理中心", exact: true }).waitFor();
    await platformPage.getByText("木作经营示范企业", { exact: true }).waitFor();
    await assertResponsive(platformPage, "platform 1366px");
    await assertDesktopFiltersSingleLine(platformPage, "platform 1366px");
    const platform1366 = await platformPage.evaluate(() => {
      const tableWrap = document.querySelector(".platform-enterprise-list .admin-table-wrap");
      const enterpriseName = document.querySelector(".platform-enterprise-name");
      return {
        tableFits: Boolean(tableWrap && tableWrap.scrollWidth <= tableWrap.clientWidth),
        enterpriseNameWhiteSpace: enterpriseName ? getComputedStyle(enterpriseName).whiteSpace : "missing"
      };
    });
    assert.equal(platform1366.tableFits, true, "platform table must fit without horizontal scrolling at 1366px");
    assert.equal(platform1366.enterpriseNameWhiteSpace, "nowrap", "enterprise name must remain on one line");
    await platformPage.screenshot({ path: path.join(root, "docs/acceptance/v126-ui-round2-platform-desktop-1366.png"), fullPage: true });

    const moreActions = platformPage.getByRole("button", { name: "更多操作", exact: true }).first();
    await waitForReactInteraction(moreActions);
    await moreActions.click();
    await platformPage.getByText("开通日期", { exact: true }).last().waitFor();
    await platformPage.getByText("最后活跃", { exact: true }).last().waitFor();
    await assertResponsive(platformPage, "platform 1366px details");
    await platformPage.getByRole("button", { name: "收起", exact: true }).first().click();

    const createButton = platformPage.getByRole("button", { name: "创建企业", exact: true });
    await waitForReactInteraction(createButton);
    await createButton.click();
    const createDialog = platformPage.getByRole("dialog", { name: "创建企业" });
    await createDialog.waitFor();
    assert.equal(await createDialog.getByLabel("企业名称").evaluate(element => element === document.activeElement), true, "create dialog must move focus to the first field");
    await platformPage.keyboard.press("Escape");
    await createDialog.waitFor({ state: "hidden" });
    await platformPage.waitForFunction(() => document.activeElement?.textContent?.trim() === "创建企业");
    assert.equal(await platformPage.getByRole("button", { name: "创建企业", exact: true }).evaluate(element => element === document.activeElement), true, "closing the dialog must restore focus");

    await platformPage.goto(`${baseUrl}/platform/wecom-toolbar`, { waitUntil: "domcontentloaded" });
    await platformPage.getByRole("heading", { name: "企微入口配置", exact: true }).waitFor();
    await platformPage.getByText("保持现有授权", { exact: true }).waitFor();
    const platformCopyAll = platformPage.getByRole("button", { name: "复制全部配置", exact: true });
    await waitForReactInteraction(platformCopyAll);
    await platformCopyAll.click();
    await platformPage.getByText("已复制全部 4 项配置。", { exact: true }).waitFor();

    await platformPage.setViewportSize({ width: 390, height: 844 });
    await platformPage.goto(`${baseUrl}/platform`, { waitUntil: "domcontentloaded" });
    await platformPage.getByRole("heading", { name: "企业运营管理中心", exact: true }).waitFor();
    await platformPage.getByText("木作经营示范企业", { exact: true }).waitFor();
    await assertResponsive(platformPage, "platform 390px");
    await platformPage.screenshot({ path: path.join(root, "docs/acceptance/v126-ui-round2-platform-mobile-390.png"), fullPage: true });

    const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ["clipboard-read", "clipboard-write"] });
    const adminPage = await adminContext.newPage();
    await login(adminPage, "admin-acceptance@marketclaw.local", "/admin");
    await adminPage.getByRole("heading", { name: "企业管理工作台", exact: true }).waitFor();
    await adminPage.getByText("企业经营", { exact: true }).first().waitFor();
    await adminPage.getByText("配置管理", { exact: true }).first().waitFor();
    assert.equal(await status(adminPage, "/api/platform/enterprises"), 401, "enterprise admin must remain outside platform management");
    const ownAdminData = await adminPage.evaluate(async () => (await fetch("/api/admin", { cache: "no-store" })).json());
    assert.equal(ownAdminData.enterprise.name, "木作经营示范企业", "enterprise admin must remain bound to its own tenant");
    await assertResponsive(adminPage, "admin desktop");
    await adminPage.screenshot({ path: path.join(root, "docs/acceptance/v126-ui-round2-admin-desktop.png"), fullPage: true });

    await adminPage.goto(`${baseUrl}/admin/wecom-toolbar`, { waitUntil: "domcontentloaded" });
    await adminPage.getByRole("heading", { name: "企微入口配置", exact: true }).waitFor();
    await adminPage.getByText("企业管理员手工配置", { exact: true }).waitFor();
    await adminPage.getByText("本页不读取、不修改成员许可或应用授权", { exact: true }).waitFor();
    await assertResponsive(adminPage, "WeCom configuration desktop");
    await adminPage.screenshot({ path: path.join(root, "docs/acceptance/v126-ui-round2-wecom-config-desktop.png"), fullPage: true });

    await adminPage.setViewportSize({ width: 390, height: 844 });
    await adminPage.goto(`${baseUrl}/admin`, { waitUntil: "domcontentloaded" });
    await adminPage.getByRole("heading", { name: "企业管理工作台", exact: true }).waitFor();
    await assertResponsive(adminPage, "admin 390px");
    await adminPage.screenshot({ path: path.join(root, "docs/acceptance/v126-ui-round2-admin-mobile-390.png"), fullPage: true });

    await adminPage.goto(`${baseUrl}/admin/wecom-toolbar`, { waitUntil: "domcontentloaded" });
    await adminPage.getByRole("heading", { name: "企微入口配置", exact: true }).waitFor();
    await assertResponsive(adminPage, "WeCom configuration 390px");
    await adminPage.screenshot({ path: path.join(root, "docs/acceptance/v126-ui-round2-wecom-config-mobile-390.png"), fullPage: true });

    const salesContext = await browser.newContext();
    const salesPage = await salesContext.newPage();
    await login(salesPage, "owner-acceptance@marketclaw.local", "/", "MarketClaw-UI-2026!");
    assert.equal(await status(salesPage, "/api/admin"), 403, "sales must remain outside enterprise administration");
    assert.equal(await status(salesPage, "/api/platform/enterprises"), 401, "sales must remain outside platform management");

    await salesContext.close();
    await adminContext.close();
    await platformContext.close();
    console.log(JSON.stringify({
      status: "UI_PRODUCTIZATION_ROUND2_BROWSER_PASS",
      platformOperations: "PASS",
      enterpriseAdminWorkspace: "PASS",
      wecomConfiguration: "PASS",
      dialogFocus: "PASS",
      roleBoundary: "PASS",
      tenantBinding: "PASS",
      desktop: "PASS",
      desktop1366: "PASS",
      mobile390: "PASS",
      horizontalOverflow: "NONE"
    }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
