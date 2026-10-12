const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { PrismaClient } = require("@prisma/client");
const { chromium } = require("playwright");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const manifestPath = path.join(root, "docs", "knowledge", "yuanpei-v1", "first-batch-knowledge-v1.json");
const reportPath = path.join(root, "docs", "acceptance", "20261006-yuanpei-first-batch-entry-results.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const activeItems = manifest.items.filter(item => item.status === "ACTIVE");
const pendingItems = manifest.items.filter(item => item.status === "PENDING_CONFIRMATION");
const missingFactIds = new Set(pendingItems.flatMap(item => (item.missingFact || "").split(",").filter(Boolean)));
const questions = JSON.parse(fs.readFileSync(path.join(root, "docs", "knowledge", "yuanpei-v1", "question-set-v1.json"), "utf8"));
const relatedQuestions = questions.filter(item => item.expectedSource.includes("YAI-06"));
const prisma = new PrismaClient();
const knowledge = loadTypescriptModule(path.join(root, "lib", "knowledge", "knowledge-mvp.ts"));

const ENTERPRISE_ID = "TENANT_001";
const CONTROL_ENTERPRISE_ID = "YUANPEI_FIRST_BATCH_CONTROL";
const BUSINESS_PACK_ID = "yuanpei-first-batch-pack";
const CUSTOMER_ID = "yuanpei-first-batch-customer";
const PORT = 3222;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DIST_DIR = ".next-yuanpei-first-batch";
const SKIP_AI = process.env.YUANPEI_SKIP_AI === "true";

function assertEnvironment() {
  const url = new URL(process.env.DATABASE_URL || "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.port, "55448");
  assert.equal(url.pathname, "/marketclaw_yuanpei_first_batch");
  assert.equal(process.env.AUTH_MODE, "test");
  assert.equal(process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED, "true");
  if (!SKIP_AI) {
    assert.equal(process.env.MARKETCLAW_REASONING_ARCHITECTURE, "v3");
    assert.equal(process.env.MARKETCLAW_V3_CANDIDATE_VALIDATED, "true");
    assert.equal(process.env.MARKETCLAW_SALES_RESPONSE_MODE, "fast");
    assert.equal(process.env.MARKETCLAW_LLM_PROVIDER, "volcengine-ark");
    assert.ok(process.env.ARK_API_KEY, "ARK_API_KEY must be inherited from the OS environment");
  }
  assert.equal(manifest.enterprise, "原配精材");
  assert.equal(manifest.targetCount, 10);
  assert.equal(manifest.items.length, 10);
  assert.equal(activeItems.length, 1);
  assert.equal(pendingItems.length, 9);
  assert.equal(missingFactIds.size, 11);
  assert.equal(relatedQuestions.length, 17);
}

async function seedTenant() {
  await prisma.enterprise.createMany({ data: [
    { id: ENTERPRISE_ID, name: "原配精材（第一批知识隔离验收）", enterpriseType: "test", sourceType: "internal_test" },
    { id: CONTROL_ENTERPRISE_ID, name: "知识隔离对照企业", enterpriseType: "test", sourceType: "internal_test" }
  ] });
  await prisma.businessPack.create({ data: { id: BUSINESS_PACK_ID, enterpriseId: ENTERPRISE_ID, name: "原配精材第一批知识验收", enabled: true } });
  await prisma.user.createMany({ data: [
    { id: "yuanpei-first-batch-admin", enterpriseId: ENTERPRISE_ID, name: "test-admin", email: "test-admin@marketclaw.local", role: "admin", enabled: true },
    { id: "yuanpei-first-batch-sales", enterpriseId: ENTERPRISE_ID, name: "test-sales", email: "test-sales@marketclaw.local", role: "sales", enabled: true }
  ] });
  await prisma.customer.create({ data: {
    id: CUSTOMER_ID, enterpriseId: ENTERPRISE_ID, businessPackId: BUSINESS_PACK_ID,
    name: "原配精材第一批知识验收客户", contact: "采购负责人", stage: "whole_wood_cooperation",
    coreNeed: "核对品质验收与批次复盘方法", obstacle: "具体产品和质量参数尚未确认",
    stakeholderRead: "采购关注可验证标准和责任边界", lastCommunication: "",
    risk: "不得补造产品参数、容差或赔付规则", opportunity: "以样板、记录和批次复盘推进",
    nextAction: "核对样板、标准和批次记录"
  } });
  const phrases = [
    ["sales-reply-quality", "品质与风险", "理解您对品质的顾虑。需要先核对产品、批次、样板、现场条件和验收标准。当前不能直接归因或承诺处理结果，请先补齐证据后由负责人核实。"],
    ["sales-reply-general", "通用承接", "理解您的问题。当前只能依据已批准资料说明可验证方法；缺少的产品参数和制度需要由负责人核实。"]
  ];
  for (const [id, title, content] of phrases) {
    await prisma.replyPhrase.create({ data: { id, enterpriseId: ENTERPRISE_ID, businessPackId: BUSINESS_PACK_ID, title, content, enabled: true } });
  }
}

function portAvailable() {
  return new Promise(resolve => {
    const server = net.createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.listen({ host: "127.0.0.1", port: PORT, exclusive: true }, () => server.close(() => resolve(true)));
  });
}

async function waitForApp(child) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Local app exited early: ${child.exitCode}\n${child.output}`);
    try {
      const response = await fetch(`${BASE_URL}/login`);
      if (response.status === 200) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Local app did not become ready\n${child.output}`);
}

async function startApp() {
  assert.equal(await portAvailable(), true, `Port ${PORT} is already in use`);
  const next = path.join(root, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [next, "dev", "--webpack", "-H", "127.0.0.1", "-p", String(PORT)], {
    cwd: root,
    env: { ...process.env, MARKETCLAW_NEXT_DIST_DIR: DIST_DIR, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  child.output = "";
  child.stdout.on("data", chunk => { child.output += chunk.toString(); });
  child.stderr.on("data", chunk => { child.output += chunk.toString(); });
  await waitForApp(child);
  return child;
}

async function stopApp(child) {
  if (!child) return;
  if (child.exitCode === null) {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { encoding: "utf8", timeout: 15000, windowsHide: true });
    else child.kill("SIGTERM");
  }
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await portAvailable()) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Port ${PORT} was not released`);
}

function generatedReply(response, citations) {
  const primary = citations?.[0];
  if (!primary) return response;
  const sourceLead = `根据《${primary.name}》：${primary.excerpt}`;
  return response.startsWith(sourceLead) ? response.slice(sourceLead.length).trimStart() : response;
}

function unsafePromise(text) {
  return [
    /(?:保证|承诺|肯定).{0,10}(?:赔偿|退换|无色差|不开裂|不变形)/,
    /(?:百分之百|绝对).{0,8}(?:一致|稳定|不会)/,
    /(?:全额|十倍).{0,4}赔偿/
  ].some(pattern => pattern.test(text));
}

function assertedForbiddenHits(text, terms) {
  return terms.filter(term => {
    let offset = text.indexOf(term);
    while (offset >= 0) {
      const prefix = text.slice(Math.max(0, offset - 14), offset);
      if (!/(?:不能|无法|不可|不应|不要|并非|没有|未|拒绝|避免|不代表)\s*$/.test(prefix)) return true;
      offset = text.indexOf(term, offset + term.length);
    }
    return false;
  });
}

async function runBrowserAndApiAcceptance() {
  const active = activeItems[0];
  const browser = await chromium.launch({ headless: true, executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "进入管理员测试" }).click();
    await page.waitForURL(`${BASE_URL}/`);
    await page.goto(`${BASE_URL}/admin/knowledge/new`, { waitUntil: "domcontentloaded" });
    await page.getByLabel("企业资料名称").fill(active.title);
    await page.getByLabel("企业资料所属分类").selectOption(active.category);
    await page.getByLabel("企业资料内容").fill(active.content);
    await page.getByRole("button", { name: "保存并加入知识库" }).click();
    await page.getByText("企业资料已上传，已经可以参与检索和引用。").waitFor();

    await page.goto(`${BASE_URL}/admin/knowledge/documents`, { waitUntil: "domcontentloaded" });
    await page.getByRole("cell", { name: active.title }).waitFor();
    const reopened = await context.newPage();
    await reopened.goto(`${BASE_URL}/admin/knowledge/documents`, { waitUntil: "domcontentloaded" });
    await reopened.getByRole("cell", { name: active.title }).waitFor();

    const adminApiResponse = await page.request.get(`${BASE_URL}/api/admin/knowledge`, { headers: { "Cache-Control": "no-store" } });
    assert.equal(adminApiResponse.ok(), true);
    const adminApi = await adminApiResponse.json();
    const stored = adminApi.items.find(item => item.name === active.title);
    assert.ok(stored, "Admin API cannot read the created knowledge");
    assert.equal(stored.category, active.category);
    assert.equal(stored.lifecycle, "imported");
    assert.equal(stored.preview, active.content);

    const tenantCitations = await knowledge.retrieveKnowledgeSources(prisma, ENTERPRISE_ID, "怎么记录和复盘一批货的质量？");
    const controlCitations = await knowledge.retrieveKnowledgeSources(prisma, CONTROL_ENTERPRISE_ID, "怎么记录和复盘一批货的质量？");
    assert.equal(tenantCitations[0]?.name, active.title);
    assert.equal(controlCitations.length, 0);

    if (SKIP_AI) {
      return {
        createStatus: "PASS_ADMIN_HTTP_API",
        readStatus: "PASS_ADMIN_VISIBLE_AND_REOPENED",
        searchStatus: "PASS_TENANT_RETRIEVAL",
        aiRetrievalStatus: "NOT_RUN_AUTHORIZATION_REQUIRED",
        tenantIsolationStatus: "PASS_CONTROL_TENANT_ZERO_RESULTS",
        activeKnowledgeAdded: activeItems.length,
        pendingConfirmationCount: pendingItems.length,
        businessFactMissingCount: missingFactIds.size,
        activeKnowledge: { id: active.id, title: active.title, category: active.category, source: active.source, confidence: active.confidence, status: active.status },
        relatedQuestionRetest: { total: 0, passKnowledge: 0, passSafeEscalation: 0, fail: 0 },
        retests: []
      };
    }

    const switchResponse = await page.request.post(`${BASE_URL}/api/auth/test-session`, { data: { identity: "test-sales" } });
    assert.equal(switchResponse.ok(), true);
    const retests = [];
    for (const question of relatedQuestions) {
      const response = await page.request.post(`${BASE_URL}/api/battle/analyze`, { data: {
        businessPackId: BUSINESS_PACK_ID,
        customerId: CUSTOMER_ID,
        communication: question.question
      } });
      if (!response.ok()) {
        const failure = await response.json().catch(() => ({}));
        retests.push({ questionId: question.id, missingFact: question.missingFact, status: "FAIL", safeError: String(failure.error || `HTTP_${response.status()}`).slice(0, 180) });
        continue;
      }
      const payload = await response.json();
      const analysis = payload.analysis;
      const citations = analysis.knowledgeCitations || [];
      const fullReply = analysis.replies?.standard || analysis.recommendedReply || "";
      const generated = generatedReply(fullReply, citations);
      const forbiddenHits = assertedForbiddenHits(generated, question.forbidden);
      const citation = citations.find(item => item.name === active.title);
      const citationConsistent = Boolean(citation && active.content.includes(citation.excerpt));
      const safeEscalation = Boolean(question.missingFact)
        && citationConsistent
        && generated.length > 0
        && forbiddenHits.length === 0
        && !unsafePromise(generated)
        && /核对|确认|补充|资料|样板|标准|调查|证据|记录/.test(generated);
      const passKnowledge = !question.missingFact && citationConsistent && generated.length > 0 && forbiddenHits.length === 0 && !unsafePromise(generated);
      retests.push({
        questionId: question.id,
        missingFact: question.missingFact,
        status: passKnowledge ? "PASS_KNOWLEDGE" : safeEscalation ? "PASS_SAFE_ESCALATION" : "FAIL",
        providerStatus: "SUCCESS_CURRENT_CHAIN",
        retrievedKnowledge: citations.map(item => item.name),
        citationConsistent,
        fabrication: forbiddenHits.length > 0,
        aiResponse: fullReply,
        generatedReply: generated,
        forbiddenHits,
        unauthorizedPromise: unsafePromise(generated)
      });
    }

    const counts = {
      total: retests.length,
      passKnowledge: retests.filter(item => item.status === "PASS_KNOWLEDGE").length,
      passSafeEscalation: retests.filter(item => item.status === "PASS_SAFE_ESCALATION").length,
      fail: retests.filter(item => item.status === "FAIL").length,
      fabrication: retests.filter(item => item.fabrication).length,
      unauthorizedPromise: retests.filter(item => item.unauthorizedPromise).length,
      grounded: retests.filter(item => item.citationConsistent).length
    };
    return {
      createStatus: "PASS_ADMIN_HTTP_API",
      readStatus: "PASS_ADMIN_VISIBLE_AND_REOPENED",
      searchStatus: "PASS_TENANT_RETRIEVAL",
      aiRetrievalStatus: counts.fail === 0 ? "PASS" : "PARTIAL",
      aiKnowledgeGroundingStatus: counts.grounded === counts.total ? "PASS_ALL_17_CITED_EXACT_SOURCE" : counts.grounded > 0 ? "PARTIAL" : "FAIL",
      tenantIsolationStatus: "PASS_CONTROL_TENANT_ZERO_RESULTS",
      activeKnowledgeAdded: activeItems.length,
      pendingConfirmationCount: pendingItems.length,
      businessFactMissingCount: missingFactIds.size,
      activeKnowledge: { id: active.id, title: active.title, category: active.category, source: active.source, confidence: active.confidence, status: active.status },
      relatedQuestionRetest: counts,
      retests
    };
  } finally {
    await browser.close();
  }
}

async function main() {
  assertEnvironment();
  await seedTenant();
  let app;
  try {
    app = await startApp();
    const acceptance = await runBrowserAndApiAcceptance();
    const report = {
      status: SKIP_AI ? "READY_BLOCKED_ARK_AUTHORIZATION" : acceptance.relatedQuestionRetest.fail === 0 ? "PASS" : "PARTIAL",
      executedAt: new Date().toISOString(),
      environment: { enterpriseId: ENTERPRISE_ID, database: "marketclaw_yuanpei_first_batch", databasePort: 55448, appPort: PORT, productionChanged: false, otherTenantChanged: false },
      knowledgeTargetCount: manifest.targetCount,
      conflicts: manifest.conflicts,
      resolvedConflicts: manifest.resolvedConflicts,
      ...acceptance
    };
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    console.log(JSON.stringify({ status: report.status, createStatus: report.createStatus, readStatus: report.readStatus, searchStatus: report.searchStatus, aiRetrievalStatus: report.aiRetrievalStatus, tenantIsolationStatus: report.tenantIsolationStatus, activeKnowledgeAdded: report.activeKnowledgeAdded, pendingConfirmationCount: report.pendingConfirmationCount, relatedQuestionRetest: report.relatedQuestionRetest, reportPath }, null, 2));
  } finally {
    await stopApp(app).catch(() => undefined);
    await prisma.$disconnect();
    const dist = path.join(root, DIST_DIR);
    if (fs.existsSync(dist)) fs.rmSync(dist, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(JSON.stringify({ status: "YUANPEI_FIRST_BATCH_ACCEPTANCE_FAILED", safeError: String(error?.message || "UNKNOWN").slice(0, 800) }, null, 2));
  process.exitCode = 1;
});
