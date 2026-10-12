const assert = require("node:assert/strict");
const { PrismaClient } = require("@prisma/client");
const { chromium } = require("playwright");

const baseUrl = process.env.ACCEPTANCE_URL || "http://127.0.0.1:3224";
const adminEmail = "yuanpei-acceptance-admin@marketclaw.local";
const salesEmail = "yuanpei-acceptance-sales@marketclaw.local";
const adminPassword = process.env.YUANPEI_ACCEPTANCE_ADMIN_PASSWORD;
const salesPassword = process.env.YUANPEI_ACCEPTANCE_SALES_PASSWORD;
const enterpriseId = "YUANPEI_MANUAL_ACCEPTANCE";
const businessPackId = "yuanpei-manual-acceptance-pack";
const prisma = new PrismaClient();

async function login(page, email, password, destination) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "load" });
  await page.getByLabel("邮箱", { exact: true }).fill(email);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await page.waitForURL(url => destination === "/" ? url.pathname !== "/login" : url.pathname.startsWith(destination));
}

async function logout(page) { await page.evaluate(async () => { await fetch("/api/auth/logout", { method: "POST" }); }); }
async function counts(customerId) { return { followup: await prisma.salesFollowupDraft.count({ where: { enterpriseId, customerId } }), battleRecord: await prisma.battleRecord.count({ where: { customerId } }) }; }

async function main() {
  assert.ok(adminPassword && salesPassword, "fixed local acceptance passwords are required through environment variables");
  assert.match(process.env.DATABASE_URL || "", /127\.0\.0\.1:55451\/marketclaw_yuanpei_manual/);
  const database = await prisma.$queryRawUnsafe("SELECT current_database() AS name");
  assert.equal(database[0]?.name, "marketclaw_yuanpei_manual");
  assert.equal(await prisma.enterprise.count({ where: { id: { not: enterpriseId } } }), 0, "isolated database contains another tenant");

  const stamp = Date.now();
  const temporaryMemberEmail = `yuanpei-loop-${stamp}@marketclaw.local`;
  const editedMemberEmail = `yuanpei-loop-edited-${stamp}@marketclaw.local`;
  const temporaryCustomerName = `内部验收跟进客户-${stamp}`;
  let temporaryMemberId = "";
  let temporaryCustomerId = "";
  let browser;
  const result = { status: "RUNNING" };
  const browserErrors = [];
  const secretMarkers = [/ARK_API_KEY/i, /Bearer\s+[A-Za-z0-9._-]{16,}/i, /ark\.cn-beijing\.volces\.com\/api\/v3/i];
  try {
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.setDefaultTimeout(90_000);
    page.on("pageerror", error => browserErrors.push(`pageerror:${error.message}`));
    page.on("console", message => { if (message.type() === "error") browserErrors.push(`console:${message.text()}`); });
    page.on("response", async response => {
      if (!response.url().startsWith(baseUrl) || !/\/api\//.test(response.url())) return;
      const text = await response.text().catch(() => "");
      if (secretMarkers.some(marker => marker.test(text))) browserErrors.push(`secret-response:${new URL(response.url()).pathname}`);
    });

    await login(page, adminEmail, adminPassword, "/admin");
    await page.goto(`${baseUrl}/admin/members`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "成员与角色", exact: true }).waitFor();
    assert.match(await page.locator("main").innerText(), /本版本不支持自定义角色/);
    await page.getByLabel("姓名", { exact: true }).fill("临时销售成员");
    await page.getByLabel("邮箱 / 账号", { exact: true }).fill(temporaryMemberEmail);
    await page.getByRole("button", { name: "新增成员", exact: true }).click();
    await page.getByText("成员已创建。请立即安全交付下方一次性临时凭据，首次登录后必须设置个人密码。", { exact: true }).waitFor();
    const temporaryAccountInput = page.getByLabel("临时销售成员的账号", { exact: true });
    await temporaryAccountInput.waitFor();
    let memberRow = temporaryAccountInput.locator("xpath=ancestor::tr");
    temporaryMemberId = await memberRow.locator(".admin-user-id").innerText();

    await memberRow.getByLabel("临时销售成员的姓名", { exact: true }).fill("临时销售成员已修改");
    await memberRow.getByLabel("临时销售成员的账号", { exact: true }).fill(editedMemberEmail);
    await memberRow.getByLabel("临时销售成员的角色", { exact: true }).selectOption("admin");
    await memberRow.getByRole("button", { name: "保存", exact: true }).click();
    memberRow = page.getByLabel("临时销售成员已修改的账号", { exact: true }).locator("xpath=ancestor::tr"); await memberRow.waitFor();
    assert.equal(await memberRow.getByLabel("临时销售成员已修改的姓名", { exact: true }).inputValue(), "临时销售成员已修改");
    assert.equal(await memberRow.getByLabel("临时销售成员已修改的账号", { exact: true }).inputValue(), editedMemberEmail);

    await memberRow.getByLabel("临时销售成员已修改的状态", { exact: true }).selectOption("disabled");
    await memberRow.getByRole("button", { name: "保存", exact: true }).click();
    await page.reload({ waitUntil: "networkidle" });
    memberRow = page.getByLabel("临时销售成员已修改的账号", { exact: true }).locator("xpath=ancestor::tr"); await memberRow.waitFor();
    assert.equal(await memberRow.getByLabel("临时销售成员已修改的状态", { exact: true }).inputValue(), "disabled");
    await memberRow.getByLabel("临时销售成员已修改的状态", { exact: true }).selectOption("enabled");
    await memberRow.getByRole("button", { name: "保存", exact: true }).click();
    await page.reload({ waitUntil: "networkidle" });
    memberRow = page.getByLabel("临时销售成员已修改的账号", { exact: true }).locator("xpath=ancestor::tr"); await memberRow.waitFor();
    page.once("dialog", dialog => dialog.accept());
    await memberRow.getByRole("button", { name: "重置密码", exact: true }).click();
    await memberRow.getByText(/一次性临时凭据已生成/).waitFor();

    const historicalSalesRow = page.locator(`input[value="${salesEmail}"]`).locator("xpath=ancestor::tr");
    assert.equal(await historicalSalesRow.getByRole("button", { name: "删除", exact: true }).isDisabled(), true, "member with business history was deletable");
    page.once("dialog", dialog => dialog.accept());
    await memberRow.getByRole("button", { name: "删除", exact: true }).click();
    await memberRow.waitFor({ state: "detached" });
    assert.equal(await prisma.user.count({ where: { id: temporaryMemberId, enterpriseId } }), 0);

    const adminRow = page.locator(`input[value="${adminEmail}"]`).locator("xpath=ancestor::tr");
    await adminRow.getByLabel(/的状态$/).selectOption("disabled");
    await adminRow.getByRole("button", { name: "保存", exact: true }).click();
    await adminRow.getByText("必须保留至少一名已启用的企业管理员", { exact: true }).waitFor();
    assert.equal((await prisma.user.findFirstOrThrow({ where: { enterpriseId, email: adminEmail }, select: { enabled: true } })).enabled, true);

    await page.goto(`${baseUrl}/admin/ai`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "AI服务与用量", exact: true }).waitFor();
    await page.getByText("AI服务状态", { exact: true }).waitFor();
    await page.getByText("已启用", { exact: true }).first().waitFor();
    const aiText = await page.locator("main").innerText();
    assert.match(aiText, /AI服务状态[\s\S]*已启用/);
    assert.match(aiText, /火山引擎 Ark/);
    assert.match(aiText, /豆包 Seed 2\.0 Lite/);
    assert.match(aiText, /内部验收环境，不产生企业账单/);
    assert.doesNotMatch(aiText, /not_configured|API配置|Secret|endpoint|ARK_API_KEY/i);
    const aiStatusResponse = await page.evaluate(async () => (await fetch("/api/admin/ai/status", { cache: "no-store" })).text());
    assert.equal(secretMarkers.some(marker => marker.test(aiStatusResponse)), false);

    await page.goto(`${baseUrl}/admin/wecom-toolbar`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "企业微信连接", exact: true }).waitFor();
    const wecomText = await page.locator("main").innerText();
    assert.match(wecomText, /当前为内部验收环境，未连接真实企业微信/);
    assert.match(wecomText, /智能回复[\s\S]*参谋部[\s\S]*武器库[\s\S]*跟进记录/);
    assert.doesNotMatch(wecomText, /APP_ORIGIN|environment variable|Callback URL|SuiteID|CorpID|AgentID/i);

    await logout(page);
    await login(page, salesEmail, salesPassword, "/");
    const customerCreation = await page.evaluate(async name => {
      const response = await fetch("/api/customers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, contact: "", customerSource: "other", currentConcern: "" }) });
      return { status: response.status, payload: await response.json() };
    }, temporaryCustomerName);
    assert.equal(customerCreation.status, 201, JSON.stringify(customerCreation.payload));
    temporaryCustomerId = customerCreation.payload.customer?.id || "";
    assert.ok(temporaryCustomerId);

    await page.goto(`${baseUrl}/wecom-sidebar/action-log?businessPackId=${businessPackId}&customerId=${temporaryCustomerId}&context=manual`, { waitUntil: "load" });
    await page.getByRole("heading", { name: "记录本次跟进", exact: true }).waitFor();
    const sourceText = "客户问樱桃木等级和交期，我已经给他解释了一品一标准，客户希望下周拿样。";
    const beforeDraft = await counts(temporaryCustomerId);
    await page.getByLabel("输入或粘贴本次沟通内容", { exact: true }).fill(sourceText);
    const draftResponsePromise = page.waitForResponse(response => response.url().includes(`/api/customers/${temporaryCustomerId}/followups/draft`) && response.request().method() === "POST");
    await page.getByRole("button", { name: "AI整理本次跟进", exact: true }).click();
    const draftResponse = await draftResponsePromise; assert.equal(draftResponse.status(), 200);
    const draftPayload = await draftResponse.json(); assert.equal(draftPayload.draft.mode, "ai", JSON.stringify({ mode: draftPayload.draft.mode }));
    await page.getByText("AI已整理草稿，请确认或修改后再保存。", { exact: true }).waitFor();
    const draftText = await page.locator("main").innerText();
    for (const label of ["本次沟通摘要", "客户当前关注点", "本次结果", "建议客户阶段", "下一步动作", "下次跟进时间", "待确认事实"]) assert.match(draftText, new RegExp(label), `missing ${label}`);
    const actionTaken = page.locator("label").filter({ hasText: "实际动作" }).locator("textarea");
    assert.equal(await actionTaken.inputValue().then(value => /已发送|已确认|已报价/.test(value)), false);
    const afterDraft = await counts(temporaryCustomerId); assert.deepEqual(afterDraft, beforeDraft, "draft generation wrote formal records");

    const saveResponsePromise = page.waitForResponse(response => response.url().endsWith(`/api/customers/${temporaryCustomerId}/followups`) && response.request().method() === "POST");
    await page.getByRole("button", { name: "保存跟进记录", exact: true }).click();
    const saveResponse = await saveResponsePromise; assert.equal(saveResponse.status(), 201, await saveResponse.text());
    await page.getByText("跟进记录已保存，客户下一步已同步更新。", { exact: true }).waitFor();
    const afterSave = await counts(temporaryCustomerId);
    assert.equal(afterSave.followup, beforeDraft.followup + 1); assert.equal(afterSave.battleRecord, beforeDraft.battleRecord + 1);

    const questions = ["你们的精配料是什么东西？", "我现在有个急单，能不能三天交？", "你们为什么比别人贵？", "我已经有供应商了，为什么还要换你们？", "二次烘干有什么用？", "二次烘干具体多少度、多久？"];
    await page.goto(`${baseUrl}/wecom-sidebar/reply?businessPackId=${businessPackId}&customerId=${temporaryCustomerId}&context=manual`, { waitUntil: "load" });
    const manualInput = page.getByLabel("请输入或粘贴客户刚刚说的话", { exact: true });
    const aiAnswers = [];
    for (const question of questions) {
      await manualInput.fill(question);
      const responsePromise = page.waitForResponse(response => response.url().endsWith("/api/sales/analyze") && response.request().method() === "POST");
      await page.getByRole("button", { name: "生成推荐回复", exact: true }).click();
      const response = await responsePromise; assert.equal(response.status(), 200);
      const payload = await response.json(); assert.equal(payload.smartReply.generationMode, "STANDARD", JSON.stringify({ question, mode: payload.smartReply.generationMode, warning: payload.warning }));
      assert.notEqual(payload.warning, "AI_FALLBACK");
      const reply = payload.analysis.replies?.standard || payload.analysis.recommendedReply || "";
      assert.ok(reply.trim(), `empty reply: ${question}`);
      assert.doesNotMatch(reply, /YF-|YAI-|prompt|context|citation id|系统判断|分析过程/i);
      aiAnswers.push({ question, replyLength: reply.length, citations: payload.analysis.knowledgeCitations?.length ?? 0 });
    }
    for (const mode of ["简短", "标准", "详细"]) { await page.getByRole("button", { name: new RegExp(`^${mode}`) }).click(); assert.ok((await page.getByRole("textbox", { name: "可编辑的推荐回复", exact: true }).inputValue()).trim()); }
    const afterSmartReply = await counts(temporaryCustomerId); assert.deepEqual(afterSmartReply, afterSave, "smart replies changed formal records");

    assert.equal(browserErrors.filter(item => item.startsWith("secret-response:")).length, 0, JSON.stringify(browserErrors));
    result.status = "PASS";
    result.member = { create: "PASS", edit: "PASS", roleChange: "PASS", disableRestore: "PASS", passwordReset: "PASS", safeDelete: "PASS", historicalDeleteBlocked: "PASS", lastAdmin: "PASS" };
    result.aiAdmin = "PASS_HUMAN_READABLE";
    result.aiProvider = "VOLCENGINE_ARK";
    result.aiModel = "doubao-seed-2-0-lite-260215";
    result.wecom = "PASS_HUMAN_READABLE_LOCAL_NOT_CONNECTED";
    result.followupBeforeDraft = beforeDraft;
    result.followupAfterDraft = afterDraft;
    result.followupAfterSave = afterSave;
    result.realAiQuestions = aiAnswers;
    result.secretInApiResponse = false;
    result.browserErrors = browserErrors;
  } finally {
    if (temporaryCustomerId) {
      await prisma.$transaction(async tx => {
        await tx.salesFollowupDraft.deleteMany({ where: { enterpriseId, customerId: temporaryCustomerId } });
        await tx.battleRecord.deleteMany({ where: { customerId: temporaryCustomerId, customer: { enterpriseId } } });
        await tx.customer.deleteMany({ where: { id: temporaryCustomerId, enterpriseId, name: temporaryCustomerName } });
      });
    }
    if (temporaryMemberId) {
      const member = await prisma.user.findFirst({ where: { id: temporaryMemberId, enterpriseId }, select: { id: true, identityId: true } });
      if (member) {
        await prisma.user.delete({ where: { id: member.id } });
        if (member.identityId) await prisma.unifiedUser.update({ where: { id: member.identityId }, data: { enabled: false, authVersion: { increment: 1 }, accountPurpose: "deleted_enterprise_member" } });
      }
    }
    if (browser) await browser.close();
    await prisma.$disconnect();
  }
  console.log(JSON.stringify(result, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
