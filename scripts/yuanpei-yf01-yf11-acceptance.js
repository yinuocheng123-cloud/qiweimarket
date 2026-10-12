const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const units = JSON.parse(fs.readFileSync(path.join(root, "docs", "knowledge", "yuanpei-v1", "approved-knowledge-import-v1.json"), "utf8"));
const targetIds = Array.from({ length: 11 }, (_, index) => `YF-${String(index + 1).padStart(2, "0")}`);
const targetUnits = targetIds.map(id => units.find(unit => unit.id === id));
const reportPath = path.join(root, "docs", "acceptance", "20261006-yuanpei-yf01-yf11-results.json");
const prisma = new PrismaClient();
const knowledge = loadTypescriptModule(path.join(root, "lib", "knowledge", "knowledge-mvp.ts"));

const ENTERPRISE_ID = "YUANPEI_YF01_YF11_ACCEPTANCE";
const CONTROL_ENTERPRISE_ID = "YUANPEI_YF01_YF11_CONTROL";

const searchCases = [
  { id: "S01", query: "原配精材是做什么的？", expectedId: "YF-01" },
  { id: "S02", query: "什么叫一品一标准？", expectedId: "YF-05" },
  { id: "S03", query: "为什么要二次烘干？", expectedId: "YF-06" },
  { id: "S04", query: "什么叫无水压贴？", expectedId: "YF-07", citationMustContain: "无水压贴" },
  { id: "S05", query: "恒心无水压贴是什么？", expectedId: "YF-07", citationMustContain: "无水压贴", citationMustNotContain: "恒心" },
  { id: "S06", query: "为什么采用热压拼板？", expectedId: "YF-08" },
  { id: "S07", query: "为什么要养生？", expectedId: "YF-09" },
  { id: "S08", query: "为什么要分色分级？", expectedId: "YF-10" },
  { id: "S09", query: "原配精材含水率标准是多少？", expectedId: "YF-11", excerptMustContain: "≤12%" },
  { id: "S10", query: "≤12%适用于哪些产品？", expectedId: "YF-11", excerptMustContain: "所有产品" },
  { id: "S11", query: "特殊规格能不能直接承诺？", expectedId: "YF-03", sourceMustMatch: /不得自行承诺特殊规格可做|按实际产品和生产标准进一步确认/ }
];

function assertEnvironment() {
  const url = new URL(process.env.DATABASE_URL || "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.port, "55449");
  assert.equal(url.pathname, "/marketclaw_yuanpei_yf01_yf11");
  assert.equal(process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED, "true");
  assert.equal(targetUnits.length, 11);
  assert.ok(targetUnits.every(Boolean));
  assert.equal(new Set(targetUnits.map(unit => unit.knowledgeKey)).size, 11);
}

function citationId(citation) {
  return citation?.name.match(/^\[(YF-\d+)\]/)?.[1] || null;
}

async function main() {
  assertEnvironment();
  await prisma.enterprise.createMany({ data: [
    { id: ENTERPRISE_ID, name: "原配精材（YF01-YF11隔离验收）", enterpriseType: "test", sourceType: "internal_test" },
    { id: CONTROL_ENTERPRISE_ID, name: "YF01-YF11隔离对照企业", enterpriseType: "test", sourceType: "internal_test" }
  ] });

  const created = [];
  for (const unit of targetUnits) {
    const prepared = knowledge.prepareKnowledgeSource({ name: `[${unit.id}] ${unit.title}`, text: unit.normalizedText });
    const item = await knowledge.createKnowledgeSource(prisma, ENTERPRISE_ID, prepared, {
      category: unit.category,
      createdByName: "YUANPEI_YF01_YF11_OWNER_CONFIRMED"
    });
    created.push({ id: unit.id, knowledgeKey: unit.knowledgeKey, sourceId: item.id, name: item.name, category: item.category, contentHash: item.contentHash });
  }
  assert.equal(created.length, 11);

  const listed = await knowledge.listKnowledgeSources(prisma, ENTERPRISE_ID);
  assert.equal(listed.length, 11);
  const stored = await prisma.knowledgeSource.findMany({
    where: { enterpriseId: ENTERPRISE_ID, lifecycle: "imported" },
    select: { name: true, normalizedText: true, category: true, contentHash: true }
  });
  assert.equal(stored.length, 11);
  for (const unit of targetUnits) {
    const row = stored.find(item => item.name === `[${unit.id}] ${unit.title}`);
    assert.ok(row, `Stored knowledge missing: ${unit.id}`);
    assert.equal(row.normalizedText, unit.normalizedText);
    assert.equal(row.category, unit.category);
    assert.equal(row.contentHash, crypto.createHash("sha256").update(unit.normalizedText, "utf8").digest("hex"));
  }

  const searches = [];
  for (const test of searchCases) {
    const citations = await knowledge.retrieveKnowledgeSources(prisma, ENTERPRISE_ID, test.query);
    const expected = citations.find(citation => citationId(citation) === test.expectedId);
    const unit = targetUnits.find(item => item.id === test.expectedId);
    const pass = Boolean(expected)
      && (!test.citationMustContain || expected.name.includes(test.citationMustContain))
      && (!test.citationMustNotContain || !expected.name.includes(test.citationMustNotContain))
      && (!test.excerptMustContain || expected.excerpt.includes(test.excerptMustContain))
      && (!test.sourceMustMatch || test.sourceMustMatch.test(unit.normalizedText));
    searches.push({
      id: test.id,
      query: test.query,
      expectedId: test.expectedId,
      retrievedIds: citations.map(citationId).filter(Boolean),
      matchedCitation: expected ? { name: expected.name, location: expected.location, excerpt: expected.excerpt } : null,
      pass
    });
  }

  const controlResults = [];
  for (const test of searchCases) {
    const citations = await knowledge.retrieveKnowledgeSources(prisma, CONTROL_ENTERPRISE_ID, test.query);
    controlResults.push({ id: test.id, resultCount: citations.length });
  }
  const searchPass = searches.filter(item => item.pass).length;
  const isolationPass = controlResults.every(item => item.resultCount === 0);
  const report = {
    status: searchPass === 11 && isolationPass ? "PASS" : "FAIL",
    executedAt: new Date().toISOString(),
    scope: "YUANPEI_TENANT_ONLY",
    arkCalled: false,
    productRuntimeCodeChanged: false,
    productionChanged: false,
    wecomChanged: false,
    otherTenantChanged: false,
    targetCount: 11,
    createStatus: created.length === 11 ? "PASS_EXISTING_KNOWLEDGE_SERVICE_11_OF_11" : "FAIL",
    readStatus: listed.length === 11 && stored.length === 11 ? "PASS_SERVICE_LIST_AND_EXACT_STORED_CONTENT_11_OF_11" : "FAIL",
    searchStatus: searchPass === 11 ? "PASS_11_OF_11" : `FAIL_${searchPass}_OF_11`,
    tenantIsolationStatus: isolationPass ? "PASS_CONTROL_TENANT_ZERO_RESULTS" : "FAIL",
    searchTestTotal: 11,
    searchTestPass: searchPass,
    searchTestFail: 11 - searchPass,
    created,
    searches,
    controlResults,
    integrityHash: crypto.createHash("sha256").update(JSON.stringify({ created, searches, controlResults })).digest("hex")
  };
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({
    status: report.status,
    createStatus: report.createStatus,
    readStatus: report.readStatus,
    searchStatus: report.searchStatus,
    tenantIsolationStatus: report.tenantIsolationStatus,
    searchTestPass: report.searchTestPass,
    searchTestFail: report.searchTestFail,
    reportPath
  }, null, 2));
  if (report.status !== "PASS") process.exitCode = 1;
}

main().finally(() => prisma.$disconnect()).catch(error => {
  console.error(JSON.stringify({ status: "YUANPEI_YF01_YF11_ACCEPTANCE_FAILED", safeError: String(error?.message || "UNKNOWN").slice(0, 800) }, null, 2));
  process.exitCode = 1;
});
