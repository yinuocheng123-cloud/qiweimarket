const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const baseUrl = process.env.ACCEPTANCE_URL || "http://127.0.0.1:3224";
const email = process.env.YUANPEI_ACCEPTANCE_SALES_ACCOUNT || "yuanpei-acceptance-sales@marketclaw.local";
const password = process.env.YUANPEI_ACCEPTANCE_SALES_PASSWORD;
const customerUrl = `${baseUrl}/wecom-sidebar/advisor?businessPackId=yuanpei-manual-acceptance-pack&customerId=yuanpei-manual-acceptance-customer&context=manual`;

async function main() {
  assert.ok(password, "YUANPEI_ACCEPTANCE_SALES_PASSWORD is required");
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await page.goto(`${baseUrl}/login`, { waitUntil: "load" });
    await page.getByLabel("邮箱", { exact: true }).fill(email);
    await page.getByLabel("密码", { exact: true }).fill(password);
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await page.waitForURL(url => url.pathname !== "/login");
    await page.goto(customerUrl, { waitUntil: "load" });
    await page.getByRole("button", { name: "智能回复", exact: true }).click();

    const oldQuestion = "三天能不能交？";
    const currentQuestion = "已经有供应商了，为什么换你们？";
    let delayedOldRequest = false;
    await page.route("**/api/sales/analyze", async route => {
      const body = route.request().postDataJSON();
      if (body.communication === oldQuestion) {
        delayedOldRequest = true;
        await new Promise(resolve => setTimeout(resolve, 2_000));
      }
      await route.continue();
    });

    const input = page.getByLabel("请输入或粘贴客户刚刚说的话", { exact: true });
    await input.fill(oldQuestion);
    await page.getByRole("button", { name: "生成推荐回复", exact: true }).click();
    assert.equal(await page.getByRole("heading", { name: "推荐回复", exact: true }).count(), 0, "old result must clear when request A starts");
    await input.fill(currentQuestion);
    await page.getByRole("button", { name: "正在生成，可提交新问题", exact: true }).click();
    assert.equal(await page.getByRole("heading", { name: "推荐回复", exact: true }).count(), 0, "old result must remain cleared when request B starts");
    await page.getByRole("heading", { name: "推荐回复", exact: true }).waitFor();
    await page.waitForTimeout(16_000);

    const reply = await page.getByLabel("可编辑的推荐回复", { exact: true }).inputValue();
    assert.match(reply, /供应商|换|没有必要|没必要|补充选择/);
    assert.doesNotMatch(reply, /三天能不能交|木种、规格、数量和送货地点/);
    assert.equal(await input.inputValue(), currentQuestion);
    const sessionIds = await page.locator("[data-analysis-session-id]").evaluateAll(elements => [...new Set(elements.map(element => element.getAttribute("data-analysis-session-id")).filter(Boolean))]);
    assert.equal(sessionIds.length, 1, JSON.stringify(sessionIds));
    await page.getByRole("button", { name: "参谋部", exact: true }).click();
    const advisor = await page.getByRole("heading", { name: "现在最应该干什么", exact: true }).evaluate(element => element.closest("section")?.innerText || "");
    assert.match(advisor, /供应商|品质|交付|补单|服务/);
    assert.doesNotMatch(advisor, /木种、规格、数量和送货地点/);
    const advisorSessionId = await page.locator("[data-analysis-session-id]").first().getAttribute("data-analysis-session-id");
    assert.equal(advisorSessionId, sessionIds[0]);
    assert.equal(delayedOldRequest, true);

    console.log(JSON.stringify({
      status: "YUANPEI_FINAL_BROWSER_STALE_RESPONSE_PASS",
      delayedOldRequest,
      staleResultOverwriteCount: 0,
      crossQuestionContaminationCount: 0,
      currentSessionId: sessionIds[0],
      advisorSessionAligned: true
    }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(`ACCEPTANCE_FAILED=${error.message}`); process.exitCode = 1; });
