const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { chromium } = require("playwright");

const baseUrl = process.env.ACCEPTANCE_URL || "http://127.0.0.1:3224";
const adminEmail = process.env.ACCEPTANCE_ADMIN_EMAIL || "yuanpei-acceptance-admin@marketclaw.local";
const salesEmail = process.env.ACCEPTANCE_SALES_EMAIL || "yuanpei-acceptance-sales@marketclaw.local";
const enterpriseId = "YUANPEI_MANUAL_ACCEPTANCE";
const businessPackId = "yuanpei-manual-acceptance-pack";
const customerId = "yuanpei-manual-acceptance-customer";
const question = "二次烘干具体多少度、多久？";
const prisma = new PrismaClient();

async function counts() {
  return {
    followup: await prisma.salesFollowupDraft.count({ where: { enterpriseId, customerId } }),
    battleRecord: await prisma.battleRecord.count({ where: { customerId } })
  };
}

async function analyzeFromPage(page) {
  return page.evaluate(async ({ enterpriseId, businessPackId, customerId, question }) => {
    const response = await fetch("/api/battle/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enterpriseId,
        businessPackId,
        customerId,
        communication: question,
        analysisSessionId: crypto.randomUUID()
      })
    });
    return { status: response.status, payload: await response.json() };
  }, { enterpriseId, businessPackId, customerId, question });
}

async function main() {
  assert.match(process.env.DATABASE_URL || "", /127\.0\.0\.1:55451\/marketclaw_yuanpei_manual/);
  const [adminIdentity, salesIdentity] = await Promise.all([
    prisma.unifiedUser.findUniqueOrThrow({ where: { email: adminEmail }, select: { id: true, passwordHash: true, authVersion: true } }),
    prisma.unifiedUser.findUniqueOrThrow({ where: { email: salesEmail }, select: { id: true, passwordHash: true, authVersion: true } })
  ]);
  function temporaryCredential() {
    const password = crypto.randomBytes(32).toString("base64url");
    const salt = crypto.randomBytes(18);
    const derived = crypto.pbkdf2Sync(password, salt, 310000, 32, "sha256");
    return { password, hash: `pbkdf2-sha256$310000$${salt.toString("base64url")}$${derived.toString("base64url")}` };
  }
  const adminCredential = temporaryCredential();
  const salesCredential = temporaryCredential();
  await prisma.$transaction([
    prisma.unifiedUser.update({ where: { id: adminIdentity.id }, data: { passwordHash: adminCredential.hash, authVersion: { increment: 1 } } }),
    prisma.unifiedUser.update({ where: { id: salesIdentity.id }, data: { passwordHash: salesCredential.hash, authVersion: { increment: 1 } } })
  ]);
  let browser;
  const result = {};
  let originalContent = "";
  try {
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await page.goto(`${baseUrl}/login`, { waitUntil: "load" });
    await page.getByLabel("邮箱").fill(adminEmail);
    await page.getByLabel("密码").fill(adminCredential.password);
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await page.waitForURL(url => url.pathname.startsWith("/admin"));

    await page.goto(`${baseUrl}/admin/knowledge/documents`, { waitUntil: "load" });
    await page.getByRole("heading", { name: "资料来源", exact: true }).waitFor();
    assert.match(await page.locator("body").innerText(), /ACTIVE \/ PENDING_CONFIRMATION \/ DISABLED/);
    assert.equal(await page.locator("tbody tr").count(), 29);

    let row = page.getByRole("row").filter({ hasText: "[YF-06]" });
    await row.getByRole("button", { name: "查看", exact: true }).click();
    const details = await row.innerText();
    for (const label of ["SOURCE", "CONFIRMED_BY", "CONFIRMED_AT", "UPDATED_AT", "STATUS", "ACTIVE"]) assert.match(details, new RegExp(label));

    await row.getByRole("button", { name: "编辑", exact: true }).click();
    const editor = row.getByRole("textbox", { name: /知识正文/ });
    originalContent = await editor.inputValue();
    const marker = `内部验收编辑保存验证-${Date.now()}`;
    await editor.fill(`${originalContent}\n\n${marker}`);
    await row.getByRole("button", { name: "保存", exact: true }).click();
    await page.getByText("资料已更新。", { exact: true }).waitFor();
    row = page.getByRole("row").filter({ hasText: "[YF-06]" });
    await row.getByRole("button", { name: "编辑", exact: true }).click();
    assert.match(await row.getByRole("textbox", { name: /知识正文/ }).inputValue(), new RegExp(marker));
    await row.getByRole("textbox", { name: /知识正文/ }).fill(originalContent);
    await row.getByRole("button", { name: "保存", exact: true }).click();
    await page.getByText("资料已更新。", { exact: true }).waitFor();

    row = page.getByRole("row").filter({ hasText: "[YF-06]" });
    const sourceId = await prisma.knowledgeSource.findFirstOrThrow({ where: { enterpriseId, name: { contains: "二次烘干" } }, select: { id: true } });
    await row.getByRole("button", { name: "停用", exact: true }).click();
    await page.getByText("资料已更新。", { exact: true }).waitFor();
    row = page.getByRole("row").filter({ hasText: "[YF-06]" });
    assert.match(await row.innerText(), /DISABLED/);
    const disabledAnalysis = await analyzeFromPage(page);
    assert.equal(disabledAnalysis.status, 200, JSON.stringify(disabledAnalysis.payload));
    assert.ok(!(disabledAnalysis.payload.analysis.knowledgeCitations || []).some(item => item.sourceId === sourceId.id), "disabled knowledge remained retrievable");
    await row.getByRole("button", { name: "恢复", exact: true }).click();
    await page.getByText("资料已更新。", { exact: true }).waitFor();
    const restoredAnalysis = await analyzeFromPage(page);
    assert.equal(restoredAnalysis.status, 200, JSON.stringify(restoredAnalysis.payload));
    assert.ok((restoredAnalysis.payload.analysis.knowledgeCitations || []).some(item => item.sourceId === sourceId.id), "restored knowledge was not retrievable");

    const before = await counts();
    await page.evaluate(async () => { await fetch("/api/auth/logout", { method: "POST" }); });
    await page.goto(`${baseUrl}/login`, { waitUntil: "load" });
    await page.getByLabel("邮箱").fill(salesEmail);
    await page.getByLabel("密码").fill(salesCredential.password);
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await page.waitForURL(url => url.pathname !== "/login");
    await page.goto(`${baseUrl}/?businessPackId=${businessPackId}&customerId=${customerId}`, { waitUntil: "load" });
    if (await page.getByRole("textbox", { name: "粘贴客户原话", exact: true }).count() === 0) {
      throw new Error(`advisor entry unavailable at ${page.url()}: ${(await page.locator("body").innerText()).slice(0, 1000)}`);
    }
    const input = page.getByRole("textbox", { name: "粘贴客户原话", exact: true });
    await input.fill(question);
    const responsePromise = page.waitForResponse(response => response.url().endsWith("/api/battle/analyze") && response.request().method() === "POST");
    await page.getByRole("button", { name: "生成推荐回复", exact: true }).click();
    const response = await responsePromise;
    assert.equal(response.status(), 200, await response.text());
    await page.getByRole("textbox", { name: "编辑回复", exact: true }).waitFor();
    const reply = await page.getByRole("textbox", { name: "编辑回复", exact: true }).inputValue();
    const forbidden = /YF-|YAI-|风险边界|不得由\s*AI|脱敏测试角色|\b(?:system|prompt|context)\b/i;
    const leaks = reply.match(new RegExp(forbidden.source, "gi")) || [];
    assert.equal(leaks.length, 0, reply);
    assert.match(reply, /正式工艺文件|生产|品质|确认/);
    const replySection = page.locator(".advisor-focus-reply");
    assert.match(await replySection.innerText(), /复制后由销售在客户会话中确认发送/);
    assert.equal(await replySection.getByRole("button", { name: "复制回复", exact: true }).count(), 1);
    assert.doesNotMatch(await replySection.innerText(), /人工确认后发送|已发送/);
    const after = await counts();
    assert.deepEqual(after, before, "generating advice created a follow-up or BattleRecord");

    const activeCount = await prisma.knowledgeSource.count({ where: { enterpriseId, lifecycle: "imported" } });
    const otherTenantCount = await prisma.knowledgeSource.count({ where: { enterpriseId: { not: enterpriseId } } });
    assert.equal(activeCount, 29);
    assert.equal(otherTenantCount, 0);
    result.status = "PASS";
    result.editSave = "PASS";
    result.disableExcludeRestore = "PASS";
    result.metadata = "PASS";
    result.internalLeakCount = leaks.length;
    result.before = before;
    result.after = after;
    result.activeKnowledge = activeCount;
    result.tenantIsolation = "PASS";
  } finally {
    if (originalContent) {
      const source = await prisma.knowledgeSource.findFirst({ where: { enterpriseId, name: { contains: "二次烘干" } } });
      if (source && (source.normalizedText !== originalContent || source.lifecycle !== "imported")) {
        const { createHash } = require("node:crypto");
        await prisma.knowledgeSource.update({
          where: { id: source.id },
          data: {
            normalizedText: originalContent,
            contentHash: createHash("sha256").update(originalContent, "utf8").digest("hex"),
            fileSizeBytes: Buffer.byteLength(originalContent, "utf8"),
            lifecycle: "imported"
          }
        });
      }
    }
    await prisma.$transaction([
      prisma.unifiedUser.update({ where: { id: adminIdentity.id }, data: { passwordHash: adminIdentity.passwordHash, authVersion: adminIdentity.authVersion } }),
      prisma.unifiedUser.update({ where: { id: salesIdentity.id }, data: { passwordHash: salesIdentity.passwordHash, authVersion: salesIdentity.authVersion } })
    ]);
    if (browser) await browser.close();
    await prisma.$disconnect();
  }
  console.log(JSON.stringify(result, null, 2));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
