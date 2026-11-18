const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { chromium } = require("playwright");
const { loadTypescriptModule: load } = require("./typescript-module-loader");
const fixtures = require("./champion-test-fixtures");
const root = path.resolve(__dirname, ".."), dir = path.join(root, "acceptance-artifacts/champion");
const state = JSON.parse(fs.readFileSync(path.join(dir, "fixture-state.json"), "utf8"));
process.env.MARKETCLAW_SESSION_SECRET = state.sessionSecret;
const { createMarketClawSession } = load(path.join(root, "lib/auth/session.ts"));
const origin = "http://127.0.0.1:3214";
const checks = [];
async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  const pages = {};
  try {
    for (const key of ["author", "strategy", "business", "trainee", "outsider"]) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      const value = await createMarketClawSession(state.actors[key].userEmail);
      await context.addCookies([{ name: "marketclaw_v1_session", value, url: origin, httpOnly: true, sameSite: "Lax" }]);
      pages[key] = await context.newPage(); pages[key].setDefaultTimeout(30000);
    }
    const p = pages.author;
    if (process.argv.includes("--preview-entry")) {
      await p.goto(`${origin}/login`);
      await p.getByRole("button", { name: "进入管理员测试" }).click();
      await p.waitForURL(`${origin}/admin`);
      await p.goto(`${origin}/knowledge/champion`); await p.getByRole("button", { name: "录入候选", exact: true }).waitFor();
      const admin = await (await p.request.get(`${origin}/api/knowledge/champion`)).json(); assert.equal(admin.actor.role, "admin");
      await p.getByRole("link", { name: "销冠训练", exact: true }).focus(); await p.keyboard.press("Enter"); await p.waitForURL(/mode=training/);
      await p.getByRole("button", { name: "独立作答", exact: true }).first().waitFor();
      await p.goto(`${origin}/login`); await p.getByRole("button", { name: "进入销售测试" }).click(); await p.waitForURL(`${origin}/`);
      await p.goto(`${origin}/knowledge/champion?mode=training`); await p.getByRole("button", { name: "独立作答", exact: true }).first().waitFor();
      const sales = await (await p.request.get(`${origin}/api/knowledge/champion?mode=training`)).json(); assert.equal(sales.actor.userId, state.actors.trainee.userId);
      const result = { status: "PASS", checks: ["existing-local-admin-test-login", "existing-local-sales-test-login", "keyboard-training-navigation"], scope: "loopback synthetic preview only" };
      fs.writeFileSync(path.join(dir, "preview-result.json"), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result)); return;
    }
    if (process.argv.includes("--records-only")) {
      const page = pages.trainee;
      await page.goto(`${origin}/knowledge/champion?mode=training`);
      await page.getByText("我的训练记录（最近30次）", { exact: true }).click();
      await page.getByRole("button", { name: "查看答卷与点评", exact: true }).first().click();
      await page.getByRole("heading", { name: "参考回复", exact: true }).waitFor();
      assert.equal(await page.locator("h4").count(), 4);
      const listing = await (await page.request.get(`${origin}/api/knowledge/champion?mode=training`)).json();
      assert.ok(listing.attempts.length > 0); assert.equal(listing.attempts.some(a => "referenceReply" in a || "snapshotJson" in a || "answer" in a), false);
      const otherListing = await (await pages.outsider.request.get(`${origin}/api/knowledge/champion?mode=training`)).json(); assert.equal(otherListing.attempts.length, 0);
      // Persisted historical feedback is intentionally unchanged; a new attempt uses the corrected review rule.
      const started = await (await page.request.post(`${origin}/api/knowledge/champion`, { data: { training: true, action: "start", caseId: state.cases[0].id } })).json();
      const answered = await (await page.request.post(`${origin}/api/knowledge/champion`, { data: { training: true, action: "answer", id: started.result.id, answer: "色差需要按样品核实，不能保证效果。方便先提供目标色样吗？" } })).json();
      assert.equal(answered.result.feedback.checks.find(c => c.key === "authority").status, "仍需人工确认");
      await page.reload(); await page.getByText("我的训练记录（最近30次）", { exact: true }).click();
      await page.getByRole("button", { name: "查看答卷与点评", exact: true }).first().click();
      await page.getByRole("heading", { name: "参考回复", exact: true }).waitFor();
      await page.setViewportSize({ width: 320, height: 900 }); await page.screenshot({ path: path.join(dir, "training-feedback-mobile.png"), fullPage: true });
      const result = { status: "PASS", checks: ["saved-attempt-reopened-in-browser", "attempt-list-no-answer-leak", "attempt-list-tenant-isolation", "negated-promise-corrected-real-http"] };
      fs.writeFileSync(path.join(dir, "records-result.json"), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result)); return;
    }
    await p.goto(`${origin}/knowledge/champion`); await p.getByRole("button", { name: "录入候选", exact: true }).waitFor();
    await p.getByRole("button", { name: "录入候选", exact: true }).click();
    const fixture = fixtures[4], title = `【合成测试】页面闭环-${Date.now()}`;
    await p.getByLabel("案例标题").fill(title);
    const labels = { background: "客户背景（已脱敏）", scene: "沟通场景", question: "客户原问题", reply: "推荐回复", rationale: "为什么这样回", conditions: "适用条件与承诺边界", evidence: "业务事实依据（资料名称、章节或核实记录）", feedback: "实际反馈" };
    for (const [key, label] of Object.entries(labels)) await p.getByLabel(label, { exact: true }).fill(fixture.fields[key]);
    await p.getByLabel("当前问题匹配词", { exact: false }).fill("售后"); await p.getByLabel("必须具备的背景", { exact: false }).fill("了解");
    await p.getByLabel("这是合成测试案例", { exact: false }).check(); await p.getByLabel("我已核对授权", { exact: false }).check();
    await p.getByRole("button", { name: "保存候选", exact: true }).click(); await p.getByRole("heading", { name: title, exact: true }).waitFor();
    await p.getByLabel("销冠策略审核", { exact: true }).selectOption(state.actors.strategy.userId);
    await p.getByLabel("业务事实与承诺审核", { exact: true }).selectOption(state.actors.business.userId);
    await p.getByRole("button", { name: "保存审核人", exact: true }).click(); await p.getByRole("button", { name: "提交双审核", exact: true }).waitFor();
    await p.getByRole("button", { name: "提交双审核", exact: true }).click(); await p.getByRole("button", { name: "发布已双审案例", exact: true }).waitFor();
    assert.equal(await p.getByRole("button", { name: "发布已双审案例", exact: true }).isDisabled(), true);
    for (const [key, button] of [["strategy", "通过策略审核"], ["business", "通过业务事实审核"]]) {
      const page = pages[key]; await page.goto(`${origin}/knowledge/champion`); await page.getByRole("button", { name: title, exact: true }).click();
      await page.getByLabel("审核依据 / 实际反馈").fill(key === "strategy" ? "合成页面验收：先回应售后顾虑，下一步适当。" : "合成页面验收：承诺范围以正式授权为准，不先保证赔付。");
      await page.getByRole("button", { name: button, exact: true }).click(); await page.getByRole("status").filter({ hasText: "已保存" }).waitFor();
    }
    await p.reload(); await p.getByRole("button", { name: title, exact: true }).click(); await p.getByRole("button", { name: "发布已双审案例", exact: true }).click();
    await p.getByRole("button", { name: "下架并停止引用", exact: true }).waitFor(); checks.push("browser-create-assign-two-reviewers-publish");
    await p.getByLabel("审核依据 / 实际反馈").fill("页面闭环验收通过；真实业务反馈未记录。"); await p.getByRole("button", { name: "保存复盘记录" }).click();
    await p.getByRole("status").filter({ hasText: "已保存" }).waitFor(); await p.getByText(/查看审核与复盘记录/).click();
    await p.screenshot({ path: path.join(dir, "case-review-desktop.png"), fullPage: true });
    const trainee = pages.trainee; await trainee.goto(`${origin}/knowledge/champion?mode=training`);
    const item = trainee.locator("li").filter({ has: trainee.getByRole("heading", { name: title, exact: true }) }); await item.getByRole("button", { name: "独立作答" }).click();
    assert.equal(await trainee.getByRole("heading", { name: "参考回复", exact: true }).count(), 0);
    await trainee.getByLabel("我的回复", { exact: true }).fill("售后不能先作包赔保证。需要相关负责人核实约定条款和实际情况；可以先说明您关注的问题吗？");
    await trainee.getByRole("button", { name: "提交并查看点评" }).click(); await trainee.getByRole("heading", { name: "参考回复", exact: true }).waitFor();
    assert.equal(await trainee.locator("h4").count(), 4); checks.push("browser-independent-answer-reference-four-comments");
    for (const width of [320, 768, 1024, 1440]) { await trainee.setViewportSize({ width, height: 900 }); assert.equal(await trainee.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `horizontal overflow ${width}`); }
    await trainee.setViewportSize({ width: 320, height: 900 }); await trainee.screenshot({ path: path.join(dir, "training-feedback-mobile.png"), fullPage: true }); checks.push("responsive-320-768-1024-1440");
    await trainee.getByLabel("我认为本答卷值得沉淀", { exact: false }).check(); await trainee.getByRole("button", { name: "转为话术候选" }).click();
    await trainee.getByRole("link", { name: "修改并提交候选" }).click(); await trainee.getByText("来自训练答卷，原案例关联已保留。", { exact: false }).waitFor(); checks.push("browser-training-promotion-to-editable-candidate");
    // Real HTTP authentication/authorization checks, not injected identities.
    const anonymous = await browser.newContext(); const unauth = await anonymous.request.get(`${origin}/api/knowledge/champion`); assert.equal(unauth.status(), 401);
    await pages.outsider.goto(`${origin}/knowledge/champion`); assert.equal(await pages.outsider.getByRole("button", { name: title, exact: true }).count(), 0);
    const cross = await pages.outsider.request.post(`${origin}/api/knowledge/champion`, { data: { training: true, action: "start", caseId: state.cases[0].id } }); assert.equal(cross.status(), 404);
    const csrf = await pages.trainee.request.post(`${origin}/api/knowledge/champion`, { headers: { origin: "https://untrusted.invalid" }, data: { action: "create" } }); assert.equal(csrf.status(), 403);
    checks.push("real-http-auth-cross-tenant-and-cross-origin-rejection");
    const result = { status: "PASS", checks, testData: "synthetic", liveModelCalls: 0, deployment: false };
    fs.writeFileSync(path.join(dir, "browser-result.json"), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result));
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
