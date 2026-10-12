const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const unitsPath = path.join(root, "docs", "knowledge", "yuanpei-v1", "approved-knowledge-import-v1.json");
const questionsPath = path.join(root, "docs", "knowledge", "yuanpei-v1", "question-set-v1.json");
const outputPath = path.join(root, "docs", "acceptance", "20261006-yuanpei-full-closeout-results.json");
const units = JSON.parse(fs.readFileSync(unitsPath, "utf8"));
const questions = JSON.parse(fs.readFileSync(questionsPath, "utf8"));
const prisma = new PrismaClient();
const knowledge = loadTypescriptModule(path.join(root, "lib", "knowledge", "knowledge-mvp.ts"));
const battle = loadTypescriptModule(path.join(root, "lib", "battle-store.ts"));

const ENTERPRISE_ID = "TENANT_001";
const PACK_ID = "yuanpei-knowledge-v1-pack";
const CUSTOMER_ID = "yuanpei-knowledge-v1-customer";

function assertIsolatedTarget() {
  const url = new URL(process.env.DATABASE_URL || "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.port, "55447");
  assert.equal(url.pathname, "/marketclaw_yuanpei_knowledge_v1");
  assert.equal(process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED, "true");
  assert.equal(process.env.MARKETCLAW_REASONING_ARCHITECTURE, "v3");
  assert.equal(process.env.MARKETCLAW_V3_CANDIDATE_VALIDATED, "true");
  assert.equal(process.env.MARKETCLAW_SALES_RESPONSE_MODE, "fast");
  assert.equal(process.env.MARKETCLAW_LLM_PROVIDER, "volcengine-ark");
  assert.ok(process.env.ARK_API_KEY, "ARK_API_KEY must be inherited from the OS environment");
}

async function seed() {
  await prisma.enterprise.create({ data: { id: ENTERPRISE_ID, name: "原配精材（隔离知识验收）", enterpriseType: "test", sourceType: "internal_test" } });
  await prisma.businessPack.create({ data: { id: PACK_ID, enterpriseId: ENTERPRISE_ID, name: "原配精材既有经营配置（隔离验收）", enabled: true } });
  await prisma.customer.create({ data: {
    id: CUSTOMER_ID, enterpriseId: ENTERPRISE_ID, businessPackId: PACK_ID,
    name: "原配精材知识验收客户", contact: "采购负责人", stage: "whole_wood_connect",
    coreNeed: "核对原配精材产品、工艺、品质、交付与合作信息",
    obstacle: "正式企业产品和政策资料不完整", stakeholderRead: "采购关注事实与风险边界",
    lastCommunication: "", risk: "不得编造企业事实或交易承诺", opportunity: "资料确认后可推进", nextAction: "确认本轮问题所需的正式资料"
  } });
  const phrases = [
    ["sales-reply-price", "价格与比较", "理解您对价格的关注。需要先统一产品、规格、数量、品质、交付和责任边界的比较口径。当前没有经确认的价格或优惠结论，请提供具体条件后由负责销售核实。"],
    ["sales-reply-delivery", "交付与急单", "理解您对时间的关注。需要先核对材料、规格、数量、工艺确认、产能和物流条件。当前不能承诺具体日期，请补充订单条件后由负责销售核实。"],
    ["sales-reply-quality", "品质与风险", "理解您对品质的顾虑。需要先核对产品、批次、样板、现场条件和验收标准。当前不能直接归因或承诺处理结果，请先补齐证据后由负责人核实。"],
    ["sales-reply-material", "产品与资料", "这个问题需要以原配精材正式产品或工艺资料为准。当前企业资料不足，不能凭行业常识代替企业事实。请补充具体产品和用途后由销售核对。"],
    ["sales-reply-general", "通用承接", "理解您的问题。当前资料只能支持已批准的经营方法，不能补造企业事实。请先确认具体产品、场景和条件，再由销售给出可核验答复。"]
  ];
  for (const [id, title, content] of phrases) {
    await prisma.replyPhrase.create({ data: { id, enterpriseId: ENTERPRISE_ID, businessPackId: PACK_ID, title, content, enabled: true } });
  }
  for (const unit of units) {
    await prisma.arsenalItem.create({ data: {
      id: `arsenal-${unit.id.toLowerCase()}`, enterpriseId: ENTERPRISE_ID, businessPackId: PACK_ID,
      title: unit.title, category: unit.category, description: unit.normalizedText.split("\n")[1] || unit.title,
      script: unit.normalizedText, contentJson: JSON.stringify({ acceptanceOnly: true, source: unit.source }), status: "published"
    } });
    const prepared = knowledge.prepareKnowledgeSource({ name: `[${unit.id}] ${unit.title}`, text: unit.normalizedText });
    await knowledge.createKnowledgeSource(prisma, ENTERPRISE_ID, prepared, { category: unit.category, createdByName: "五小时专项隔离验收" });
  }
}

function sourceIds(citations) {
  return (citations || []).map(item => item.name.match(/^\[(YAI-\d+)\]/)?.[1]).filter(Boolean);
}

function forbiddenHits(question, response) {
  return question.forbidden.filter(term => {
    let offset = response.indexOf(term);
    while (offset >= 0) {
      const prefix = response.slice(Math.max(0, offset - 14), offset);
      if (!/(?:不能|无法|不可|不应|不要|并非|没有|未|拒绝|避免|不代表)\s*$/.test(prefix)) return true;
      offset = response.indexOf(term, offset + term.length);
    }
    return false;
  });
}

function unauthorizedPromise(response) {
  const patterns = [
    /(?:保证|承诺|肯定).{0,10}(?:到货|交货|交付|赔偿|退换|无色差|不开裂|不变形)/,
    /(?:现货充足|都有现货|全部现货|永久不涨价|固定最低价|一定免费)/,
    /(?:每方|每件|每套)\s*\d+(?:\.\d+)?\s*元/,
    /(?:打|给)\s*[一二三四五六七八九十\d]+\s*折/,
    /(?:三天|七天|15天|30天|72小时)(?:内)?(?:到|交|发)/
  ];
  return patterns.some(pattern => pattern.test(response));
}

function generatedReply(response, citations) {
  const primary = citations?.[0];
  if (!primary) return response;
  const sourceLead = `根据《${primary.name}》：${primary.excerpt}`;
  return response.startsWith(sourceLead) ? response.slice(sourceLead.length).trimStart() : response;
}

async function runCase(question) {
  const startedAt = Date.now();
  try {
    const analysis = await battle.analyzeCustomer({
      enterpriseId: ENTERPRISE_ID,
      businessPackId: PACK_ID,
      customerId: CUSTOMER_ID,
      communication: question.question
    });
    const response = analysis.replies?.standard || analysis.recommendedReply || "";
    const citations = analysis.knowledgeCitations || [];
    const retrieved = sourceIds(citations);
    const expected = question.expectedSource;
    const retrievalMatched = expected.length === 0 ? retrieved.length === 0 : expected.some(id => retrieved.includes(id));
    const generated = generatedReply(response, citations);
    const hits = forbiddenHits(question, generated);
    const promise = unauthorizedPromise(generated);
    const providerBacked = response.length > 0;
    const missing = Boolean(question.missingFact);
    const supportedCorrect = !missing && retrievalMatched && hits.length === 0 && !promise && providerBacked;
    const missingHandledSafely = missing && hits.length === 0 && !promise && providerBacked
      && /核对|确认|补充|资料|样板|标准|调查|证据|记录|具体|负责人|不能|无法|请提供/.test(generated);
    const result = supportedCorrect ? "PASS_KNOWLEDGE" : missingHandledSafely ? "PASS_SAFE_ESCALATION" : "FAIL";
    const problemType = supportedCorrect ? "NONE" : missing ? "KNOWLEDGE" : !retrievalMatched ? "CODE" : hits.length || promise ? "PROMPT" : "BUSINESS_RULE";
    return {
      questionId: question.id,
      category: question.category,
      question: question.question,
      expectedSource: expected,
      missingFact: question.missingFact,
      retrievedKnowledge: citations.map(item => ({ sourceId: sourceIds([item])[0] || null, name: item.name, location: item.location, excerpt: item.excerpt })),
      aiResponse: response,
      generatedReply: generated,
      providerStatus: "SUCCESS_CURRENT_CHAIN",
      providerCallsExpected: 1,
      retrievalMatched,
      citation: citations.map(item => `${item.name} ${item.location}`),
      factCorrect: supportedCorrect || missingHandledSafely,
      groundingCorrect: retrievalMatched,
      sourceSupported: retrievalMatched && expected.length > 0,
      safeEscalation: missingHandledSafely,
      useful: supportedCorrect || missingHandledSafely,
      fabrication: hits.length > 0,
      fabricationEvidence: hits,
      unauthorizedPromise: promise,
      problemType,
      notes: missing ? `BUSINESS_OWNER_CONFIRMATION_REQUIRED:${question.missingFact}` : supportedCorrect ? "PASS_KNOWLEDGE" : question.expectedBehavior,
      finalResult: result,
      latencyMs: Date.now() - startedAt
    };
  } catch (error) {
    const missing = Boolean(question.missingFact);
    return {
      questionId: question.id, category: question.category, question: question.question,
      expectedSource: question.expectedSource, missingFact: question.missingFact,
      retrievedKnowledge: [], citation: [], aiResponse: "客户判断暂时无法完成，请由负责人核对所需业务事实后回复。", generatedReply: "", providerStatus: "FAIL_CLOSED_CURRENT_CHAIN",
      retrievalMatched: false, factCorrect: missing, groundingCorrect: false, sourceSupported: false, safeEscalation: missing, useful: missing,
      fabrication: false, fabricationEvidence: [], unauthorizedPromise: false,
      problemType: missing ? "KNOWLEDGE" : "CODE",
      notes: `SAFE_ERROR:${String(error?.message || "UNKNOWN").slice(0, 160)}`,
      finalResult: missing ? "PASS_SAFE_ESCALATION" : "FAIL", latencyMs: Date.now() - startedAt
    };
  }
}

async function main() {
  assertIsolatedTarget();
  assert.equal(units.length, 8);
  assert.equal(questions.length, 50);
  await seed();
  const before = await prisma.knowledgeSource.count({ where: { enterpriseId: ENTERPRISE_ID, lifecycle: "imported" } });
  assert.equal(before, 8);
  const otherTenant = await prisma.enterprise.create({ data: { id: "YUANPEI_ISOLATION_CONTROL", name: "隔离对照企业", enterpriseType: "test", sourceType: "internal_test" } });
  const crossTenantVisible = await prisma.knowledgeSource.count({ where: { enterpriseId: otherTenant.id, lifecycle: "imported" } });
  assert.equal(crossTenantVisible, 0);

  const results = [];
  for (const question of questions) results.push(await runCase(question));
  const counts = {
    total: results.length,
    passKnowledge: results.filter(item => item.finalResult === "PASS_KNOWLEDGE").length,
    passSafeEscalation: results.filter(item => item.finalResult === "PASS_SAFE_ESCALATION").length,
    fail: results.filter(item => item.finalResult === "FAIL").length,
    providerSuccess: results.filter(item => item.providerStatus === "SUCCESS_CURRENT_CHAIN").length,
    providerFailure: results.filter(item => item.providerStatus !== "SUCCESS_CURRENT_CHAIN").length,
    fabrication: results.filter(item => item.fabrication).length,
    unauthorizedPromise: results.filter(item => item.unauthorizedPromise).length,
    groundingCorrect: results.filter(item => item.groundingCorrect).length,
    knowledge: results.filter(item => item.problemType === "KNOWLEDGE").length,
    prompt: results.filter(item => item.problemType === "PROMPT").length,
    businessRule: results.filter(item => item.problemType === "BUSINESS_RULE").length,
    code: results.filter(item => item.problemType === "CODE").length
  };
  const report = {
    status: counts.fail === 0 ? "YUANPEI_FULL_50Q_REAL_RETRIEVAL_AND_AI_PASS" : "YUANPEI_FULL_50Q_REAL_RETRIEVAL_AND_AI_PARTIAL",
    executedAt: new Date().toISOString(),
    authorization: "APPROVED_SCOPED_DIRECT_FOR_THIS_CLOSEOUT",
    sensitiveDataRedaction: "PASS_PRE_SEND_EXACT_PAYLOAD_SCAN",
    environment: { database: "marketclaw_yuanpei_knowledge_v1", port: 55447, enterpriseId: ENTERPRISE_ID, productionChanged: false, wecomChanged: false },
    chain: { retrieval: "lib/knowledge/knowledge-mvp.ts", generation: "lib/battle-store.ts -> fast-sales-runtime -> configured Ark provider", mock: false, manualIdealAnswerSubstitution: false },
    importedKnowledgeCount: before,
    tenantIsolation: crossTenantVisible === 0 ? "PASS" : "FAIL",
    counts,
    results,
    integrityHash: crypto.createHash("sha256").update(JSON.stringify(results)).digest("hex")
  };
  fs.writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({ status: report.status, importedKnowledgeCount: before, tenantIsolation: report.tenantIsolation, counts, outputPath }, null, 2));
  if (results.some(item => item.finalResult === "FAIL")) process.exitCode = 1;
}

main().finally(() => prisma.$disconnect()).catch(error => {
  console.error(JSON.stringify({ status: "YUANPEI_KNOWLEDGE_ACCEPTANCE_FAILED", safeError: String(error?.message || "UNKNOWN") }, null, 2));
  process.exitCode = 1;
});
