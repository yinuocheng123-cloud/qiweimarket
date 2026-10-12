const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");

const origin = process.env.MARKETCLAW_ACCEPTANCE_ORIGIN || "http://127.0.0.1:3214";
const executablePath = process.env.MARKETCLAW_BROWSER_EXECUTABLE || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const samplePath = path.join(os.tmpdir(), `marketclaw-knowledge-${process.pid}.md`);
fs.writeFileSync(samplePath, "原配精材采用三阶九法：\n一阶选材、二阶稳定、三阶精配。\n", "utf8");

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`${origin}/login`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "进入管理员测试" }).click();
    await page.waitForURL(`${origin}/`);
    await page.goto(`${origin}/admin/knowledge`, { waitUntil: "domcontentloaded" });
    await page.getByText("知识总量", { exact: true }).waitFor();
    await page.getByRole("link", { name: "新增知识" }).first().waitFor();
    await page.getByRole("link", { name: "资料管理" }).waitFor();
    assert.equal(await page.locator("textarea").count(), 0, "knowledge home must not render the upload form");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
    await page.setViewportSize({ width: 320, height: 760 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${origin}/admin/knowledge/new`, { waitUntil: "domcontentloaded" });
    await page.getByTestId("enterprise-knowledge-panel").waitFor();
    await page.getByLabel("企业资料名称").fill("原配精材工艺介绍");
    await page.getByLabel("企业资料所属分类").selectOption("craft");
    await page.getByLabel("上传 TXT 或 Markdown 企业资料").setInputFiles(samplePath);
    await page.getByRole("button", { name: "保存并加入知识库" }).click();
    await page.getByText("企业资料已上传，已经可以参与检索和引用。").waitFor();
    await page.goto(`${origin}/admin/knowledge/documents`, { waitUntil: "domcontentloaded" });
    await page.getByRole("cell", { name: /原配精材工艺介绍/ }).waitFor();
    await page.setViewportSize({ width: 320, height: 760 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.evaluate(async () => {
      const response = await fetch("/api/auth/test-session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identity: "test-sales" }) });
      if (!response.ok) throw new Error("sales test identity switch failed");
    });
    await page.goto(`${origin}/wecom-sidebar/advisor?businessPackId=bp-sales-sample&customerId=sales-lead-001`, { waitUntil: "domcontentloaded" });
    await page.getByLabel("本次沟通").fill("你们原木板材为什么稳定？");
    await page.getByRole("button", { name: "生成建议与待确认信息" }).click();
    await page.getByRole("button", { name: "重新生成建议" }).waitFor({ timeout: 30000 });
    await page.getByRole("button", { name: "智能回复" }).click();
    const reply = await page.getByLabel("编辑回复").inputValue();
    assert.match(reply, /^根据《原配精材工艺介绍》/);
    await page.getByRole("button", { name: "武器库" }).click();
    await page.getByRole("heading", { name: "原配精材工艺介绍" }).waitFor();
    await page.getByText("企业知识库 · 第2段").waitFor();
    await page.evaluate(async () => {
      await fetch("/api/auth/test-session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identity: "test-admin" }) });
      const data = await (await fetch("/api/admin/knowledge", { cache: "no-store" })).json();
      const row = data.items.find(item => item.name === "原配精材工艺介绍");
      if (!row) throw new Error("knowledge cleanup row missing");
      const response = await fetch("/api/admin/knowledge", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.id }) });
      if (!response.ok) throw new Error("knowledge cleanup failed");
    });
    console.log(JSON.stringify({ status: "PASS", adminEntry: "PASS", markdownUpload: "PASS", intelligentReply: "PASS", citationDisplay: "PASS", replyPrefix: "根据《原配精材工艺介绍》" }, null, 2));
  } finally {
    await browser.close();
  }
})().finally(() => fs.rmSync(samplePath, { force: true })).catch(error => {
  console.error(error);
  process.exit(1);
});
