const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const base = path.join(root, "docs", "knowledge", "yuanpei-v1");
const readJson = name => JSON.parse(fs.readFileSync(path.join(base, name), "utf8"));
const sources = readJson("canonical-source-map-v1.json");
const units = readJson("approved-knowledge-import-v1.json");
const topics = readJson("yuanpei-topic-coverage-v1.json");
const risks = readJson("yuanpei-risk-boundary-config-v1.json");
const stages = readJson("yuanpei-stage-canonical-config-v1.json");
const questions = readJson("question-set-v1.json");
const packageManifest = readJson("yuanpei-knowledge-package-v1.json");
const pendingMaster = readJson("yuanpei-pending-fact-master-list-v1.json");
const ownerPack = fs.readFileSync(path.join(base, "business-owner-confirmation-pack-v1.md"), "utf8");
const finalConfirmationTable = fs.readFileSync(path.join(base, "business-owner-final-confirmation-table-v1.md"), "utf8");
const importRunner = fs.readFileSync(path.join(root, "scripts", "import-yuanpei-knowledge-package.js"), "utf8");

assert.equal(sources.sources.length, 14);
assert.equal(sources.sources.filter(item => item.canonical).length, 5);
assert.equal(sources.businessFactConflictCount, 0);
assert.equal(units.length, 19);
assert.equal(new Set(units.map(item => item.knowledgeKey)).size, 19);
assert.ok(units.every(item => item.enterpriseKey === "yuanpei" && item.knowledgeKey.startsWith("yuanpei.")));
assert.equal(topics.topics.length, 30);
assert.equal(risks.rules.length, 11);
assert.equal(stages.stages.length, 7);
assert.deepEqual(stages.stages.map(item => item.displayName), ["建立连接", "需求洞察", "价值认同", "方案交流", "试单验证", "深度合作", "长期经营"]);
assert.equal(questions.length, 50);
assert.equal((ownerPack.match(/^## YF-/gm) || []).length, 19);
assert.equal(packageManifest.activeKnowledgeCount, 19);
assert.equal(packageManifest.pendingConfirmationCount, 19);
assert.equal(packageManifest.pendingDetailCount, 10);
assert.equal(packageManifest.knowledgeItemCount, 38);
assert.equal(packageManifest.duplicateConfirmationCount, 0);
assert.equal(packageManifest.alreadyResolvedCountInPendingSet, 0);
assert.deepEqual(packageManifest.evidenceLevelCounts, { A: 0, B: 6, C: 13 });
assert.equal(packageManifest.autoConfirmedFactCount, 0);
assert.equal(packageManifest.suggestedCanonicalFactCount, 6);
assert.equal(packageManifest.ownerOnlyFactCount, 13);
assert.equal(packageManifest.requiresManualReentry, false);
assert.equal(pendingMaster.items.length, 19);
assert.equal(new Set(pendingMaster.items.map(item => item.factId)).size, 19);
assert.ok(pendingMaster.items.every(item => item.factId !== "YF-01" && item.factId !== "YF-20"));
assert.deepEqual(pendingMaster.evidenceLevelCounts, { A: 0, B: 6, C: 13 });
assert.equal(pendingMaster.items.filter(item => item.evidenceLevel === "A").length, 0);
assert.equal(pendingMaster.items.filter(item => item.evidenceLevel === "B").length, 6);
assert.equal(pendingMaster.items.filter(item => item.evidenceLevel === "C").length, 13);
assert.ok(pendingMaster.items.filter(item => item.evidenceLevel === "B").every(item => item.suggestedCanonicalValue && item.ownerOnlyNeedsToConfirm.length >= 1));
assert.ok(pendingMaster.items.filter(item => item.evidenceLevel === "C").every(item => item.missingFields.length >= 1 && item.missingFields.length <= 5));
const finalConfirmationIds = [...finalConfirmationTable.matchAll(/^\| (YF-\d+) \|/gm)].map(match => match[1]);
assert.equal(finalConfirmationIds.length, 19);
assert.equal(new Set(finalConfirmationIds).size, 19);
assert.deepEqual(new Set(finalConfirmationIds), new Set(pendingMaster.items.map(item => item.factId)));
const waterlessPressing = units.find(item => item.id === "YF-07");
assert.equal(waterlessPressing.title, "原配精材｜无水压贴");
assert.equal(waterlessPressing.canonicalName, "无水压贴");
assert.deepEqual(waterlessPressing.historicalAliases, ["恒心无水压贴"]);
const moisture = units.find(item => item.id === "YF-11");
assert.equal(moisture.moistureStandard, "≤12%");
assert.equal(moisture.appliesTo, "ALL_PRODUCTS");
assert.match(importRunner, /createKnowledgeSource/);
assert.match(importRunner, /prepareKnowledgeSource/);
assert.doesNotMatch(importRunner, /INSERT\s+INTO/i);
assert.doesNotMatch(importRunner, /knowledgeSource\.create/);
assert.match(importRunner, /YUANPEI_PACKAGE_IMPORT_AUTHORIZED/);

const portable = JSON.stringify({ sources, units, topics, risks, stages, questions, packageManifest, pendingMaster });
for (const pattern of [/1[3-9]\d{9}/, /wxid_[a-z0-9_-]+/i, /\b(?:sk-|AKLT)[a-z0-9_-]{10,}/i, /TENANT_001|YUANPEI_ADMIN_ACCEPTANCE/, /postgresql:\/\//i]) {
  assert.doesNotMatch(portable, pattern);
}

console.log(JSON.stringify({
  status: "PASS",
  sourceCount: 14,
  canonicalSourceCount: 5,
  activeKnowledgeCount: 19,
  pendingConfirmationCount: 19,
  pendingDetailCount: 10,
  packageItemCount: 38,
  evidenceLevelCounts: { A: 0, B: 6, C: 13 },
  duplicateConfirmationCount: 0,
  topicCount: 30,
  riskRuleCount: 11,
  stageCount: 7,
  questionCount: 50,
  directSql: false,
  tenantDecoupled: true,
  sensitiveDataScan: "PASS"
}, null, 2));
