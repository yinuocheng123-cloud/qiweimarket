const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

const baseUrl = process.env.MARKETCLAW_BROWSER_BASE_URL || "http://127.0.0.1:3216";
const expected = [
  "智能回复 = https://market.zhengmu.cn/wecom-sidebar/reply",
  "参谋部 = https://market.zhengmu.cn/wecom-sidebar/advisor",
  "武器库 = https://market.zhengmu.cn/wecom-sidebar/arsenal",
  "跟进记录 = https://market.zhengmu.cn/wecom-sidebar/action-log"
].join("\n");

const adminFixture = {
  enterprise: { name: "本地验收企业" },
  businessPack: { name: "销售作战包", enabled: true, lifecycle: "active" },
  knowledgeSummary: { count: 0, updatedAt: null },
  arsenal: [], phrases: [], stages: [], actions: [], members: [],
  knowledgeMvpEnabled: false,
  aiStatus: { healthy: true, model: "本地验收", checkedAt: new Date().toISOString() }
};

async function verifyViewport(browser, name, viewport) {
  const context = await browser.newContext({ viewport, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  await page.route("**/api/admin", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(adminFixture) }));
  await page.goto(`${baseUrl}/admin/wecom-toolbar`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "企业微信聊天工具栏配置", exact: true }).waitFor();
  assert.equal(await page.locator('.admin-toolbar-list > [role="listitem"]').count(), 4);
  assert.equal(await page.getByRole("button", { name: "复制名称", exact: true }).count(), 4);
  assert.equal(await page.getByRole("button", { name: "复制 URL", exact: true }).count(), 4);
  await page.getByRole("button", { name: "复制全部配置", exact: true }).click();
  assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n"), expected);
  assert.equal(await page.getByRole("status").textContent(), "已复制全部四项配置。");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
  await page.screenshot({ path: path.join(__dirname, `../docs/acceptance/20260925-wecom-toolbar-helper-${name}.png`), fullPage: true });
  await context.close();
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    await verifyViewport(browser, "desktop", { width: 1280, height: 900 });
    await verifyViewport(browser, "mobile", { width: 320, height: 780 });
    console.log("WECOM_TOOLBAR_CONFIGURATION_BROWSER=PASS");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
