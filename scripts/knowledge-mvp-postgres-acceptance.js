const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const loaderPath = process.env.MARKETCLAW_TYPESCRIPT_LOADER || path.join(__dirname, "typescript-module-loader.js");
const { loadTypescriptModule } = require(loaderPath);

const root = path.resolve(__dirname, "..");
const sourcePath = process.env.MARKETCLAW_KNOWLEDGE_SOURCE || path.join(root, "lib", "knowledge", "knowledge-mvp.ts");
const knowledge = loadTypescriptModule(sourcePath);
const prisma = new PrismaClient();
const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const tenantA = `QA_KNOWLEDGE_A_${suffix}`;
const tenantB = `QA_KNOWLEDGE_B_${suffix}`;
const sample = "原配精材采用三阶九法：\n一阶选材、二阶稳定、三阶精配。";

(async () => {
  process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED = "true";
  await prisma.enterprise.createMany({ data: [{ id: tenantA, name: "知识库验收企业A" }, { id: tenantB, name: "知识库验收企业B" }] });
  const prepared = knowledge.prepareKnowledgeSource({ name: "原配精材工艺介绍", bytes: new TextEncoder().encode(sample), fileName: "yuanpei.md" });
  const inserted = await knowledge.createKnowledgeSource(prisma, tenantA, prepared);
  const stored = await prisma.knowledgeSource.findUnique({ where: { id: inserted.id } });
  assert.equal(stored.enterpriseId, tenantA);
  assert.equal(stored.normalizedText, sample);
  assert.equal(stored.lifecycle, "imported");
  assert.equal(stored.contentHash, prepared.contentHash);
  assert.equal(stored.storageRef, prepared.storageRef);
  // 原问题保留。原资料只有“二阶稳定”关键词、没有原因：关键词召回不等于支持因果回答，应为 0 条。
  const question = "你们原木板材为什么稳定？";
  assert.equal((await knowledge.retrieveKnowledgeSources(prisma, tenantA, question)).length, 0);
  // 原资料对直接匹配的工艺步骤问题仍可正确取用。
  const steps = await knowledge.retrieveKnowledgeSources(prisma, tenantA, "二阶稳定、三阶精配是什么意思？");
  assert.deepEqual(steps.map(item => [item.sourceId, item.location, item.excerpt]), [[inserted.id, "第2段", "一阶选材、二阶稳定、三阶精配。"]]);
  // 同一数据集合加入只谈配送周期稳定的无关资料，以及其他企业的高相关资料：本企业均不得取用。
  await knowledge.createKnowledgeSource(prisma, tenantA, knowledge.prepareKnowledgeSource({ name: "配送安排", text: "配送安排\n本地订单的配送周期稳定，通常按约定日期送达。" }));
  const otherCausal = await knowledge.createKnowledgeSource(prisma, tenantB, knowledge.prepareKnowledgeSource({ name: "窑干养护记录", text: "窑干养护\n原木板材经窑内控温干燥后再养护，内部应力释放，所以尺寸稳定。" }));
  assert.equal((await knowledge.retrieveKnowledgeSources(prisma, tenantA, question)).length, 0);
  assert.deepEqual((await knowledge.retrieveKnowledgeSources(prisma, tenantB, question)).map(item => item.sourceId), [otherCausal.id]);
  // 语义相关正例（合成测试资料，标题不复述问题）：只返回这份资料第 2 段、含明确原因的原文。
  const causalSentence = "本组原木板材先分段干燥，再静置调湿。板材内部的含水率差减小，所以在同一环境下尺寸较稳定。";
  const causalPrepared = knowledge.prepareKnowledgeSource({ name: "干燥调湿工序", text: `干燥调湿工序\n${causalSentence}` });
  const causal = await knowledge.createKnowledgeSource(prisma, tenantA, causalPrepared);
  const citations = await knowledge.retrieveKnowledgeSources(prisma, tenantA, question);
  assert.deepEqual(citations.map(item => [item.sourceId, item.contentHash, item.location, item.excerpt]), [[causal.id, causalPrepared.contentHash, "第2段", causalSentence]]);
  await knowledge.createKnowledgeSource(prisma, tenantB, knowledge.prepareKnowledgeSource({ name: "企业B私有资料", text: "北辰企业采用五步恒温工艺。" }));
  assert.equal((await knowledge.retrieveKnowledgeSources(prisma, tenantA, "北辰企业如何恒温？")).length, 0);
  assert.equal((await knowledge.retrieveKnowledgeSources(prisma, tenantB, "北辰企业如何恒温？")).length, 1);
  await assert.rejects(() => knowledge.createKnowledgeSource(prisma, tenantA, prepared), /内容相同/);
  console.log(JSON.stringify({ status: "PASS", database: "POSTGRESQL_QA", upload: "PASS", insert: "PASS", retrieval: "PASS", keywordOnlySourceForCausalQuestion: "0_CITATIONS", unrelatedDeliveryStability: "0_CITATIONS", causalSourceParagraph2: "PASS", processStepQuestion: "PASS", tenantIsolation: "PASS", duplicateRejection: "PASS" }, null, 2));
})().finally(async () => {
  await prisma.knowledgeSource.deleteMany({ where: { enterpriseId: { in: [tenantA, tenantB] } } }).catch(() => undefined);
  await prisma.project.deleteMany({ where: { enterpriseId: { in: [tenantA, tenantB] } } }).catch(() => undefined);
  await prisma.enterprise.deleteMany({ where: { id: { in: [tenantA, tenantB] } } }).catch(() => undefined);
  await prisma.$disconnect();
}).catch(error => {
  console.error(error);
  process.exit(1);
});
