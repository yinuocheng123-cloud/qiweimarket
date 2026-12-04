const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const knowledge = loadTypescriptModule(path.join(root, "lib", "knowledge", "knowledge-mvp.ts"));

class MemoryKnowledgeStore {
  constructor() {
    this.rows = [];
    this.projects = new Map();
    this.sequence = 0;
    this.knowledgeSource = {
      findMany: async args => this.rows
        .filter(row => row.enterpriseId === args.where.enterpriseId && row.lifecycle === args.where.lifecycle)
        .slice(0, args.take)
    };
  }

  async $transaction(callback) {
    const transaction = {
      project: {
        upsert: async args => {
          const key = `${args.where.enterpriseId_key.enterpriseId}:${args.where.enterpriseId_key.key}`;
          if (!this.projects.has(key)) this.projects.set(key, { id: `project-${this.projects.size + 1}`, ...args.create });
          return this.projects.get(key);
        }
      },
      knowledgeSource: {
        findFirst: async args => this.rows.find(row => row.enterpriseId === args.where.enterpriseId && row.contentHash === args.where.contentHash) || null,
        create: async args => {
          const row = { id: `knowledge-${++this.sequence}`, createdAt: new Date("2026-09-15T00:00:00.000Z"), ...args.data };
          this.rows.push(row);
          return row;
        }
      }
    };
    return callback(transaction);
  }
}

function analysisFixture() {
  return {
    summary: "你们原木板材为什么稳定？",
    customerState: "客户询问产品稳定性",
    realNeed: "了解企业稳定工艺",
    relationshipRead: "正常咨询",
    cooperationStage: "咨询",
    possibility: "需要正式企业资料支撑",
    risks: [],
    strategy: "引用企业批准资料",
    recommendedReply: "可以先确认您关注的具体板材和使用场景。",
    replies: {
      short: "可以先确认您关注的具体板材。",
      standard: "可以先确认您关注的具体板材和使用场景。",
      detailed: "可以先确认您关注的具体板材、使用场景和验收要求。"
    },
    recommendedAction: "确认板材和使用场景",
    recommendedArsenalIds: [],
    approvedSourceGap: true
  };
}

(async () => {
  const store = new MemoryKnowledgeStore();
  const sample = "原配精材采用三阶九法：\n一阶选材、二阶稳定、三阶精配。";

  const prepared = knowledge.prepareKnowledgeSource({
    name: "原配精材工艺介绍",
    bytes: new TextEncoder().encode(sample),
    fileName: "yuanpei.md"
  });
  assert.equal(prepared.type, "markdown");
  assert.equal(prepared.normalizedText, sample);
  assert.equal(prepared.fileSizeBytes, new TextEncoder().encode(sample).byteLength);
  assert.match(prepared.storageRef, /^knowledge:inline:sha256:[a-f0-9]{64}$/);
  assert.equal(knowledge.prepareKnowledgeSource({ name: "粘贴资料", text: "粘贴文字可用" }).type, "text");
  assert.equal(knowledge.prepareKnowledgeSource({ name: "TXT资料", bytes: new TextEncoder().encode("TXT文字可用"), fileName: "a.txt" }).type, "text");
  assert.throws(() => knowledge.prepareKnowledgeSource({ name: "空资料", text: "   " }), /不能为空/);
  assert.throws(() => knowledge.prepareKnowledgeSource({ name: "错误类型", bytes: new TextEncoder().encode("text"), fileName: "a.pdf" }), /只支持/);
  assert.throws(() => knowledge.prepareKnowledgeSource({ name: "非UTF8", bytes: Uint8Array.from([0xc3, 0x28]), fileName: "a.txt" }), /UTF-8/);
  assert.throws(() => knowledge.prepareKnowledgeSource({ name: "超大资料", bytes: new Uint8Array(256 * 1024 + 1), fileName: "a.txt" }), /256KB/);

  const inserted = await knowledge.createKnowledgeSource(store, "TENANT_001", prepared);
  assert.equal(inserted.name, "原配精材工艺介绍");
  const stored = store.rows[0];
  assert.equal(stored.enterpriseId, "TENANT_001");
  assert.equal(stored.lifecycle, "imported");
  assert.equal(stored.normalizedText, sample);
  assert.equal(stored.contentHash, prepared.contentHash);
  assert.equal(stored.storageRef, prepared.storageRef);
  await assert.rejects(() => knowledge.createKnowledgeSource(store, "TENANT_001", prepared), /内容相同/);

  const previousFlag = process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED;
  process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED = "true";

  const routeStore = new MemoryKnowledgeStore();
  class FakeAuthenticationRequiredError extends Error {}
  class FakeAuthorizationRequiredError extends Error {}
  const route = loadTypescriptModule(path.join(root, "app", "api", "admin", "knowledge", "route.ts"), {
    "@/lib/prisma": { prisma: routeStore },
    "@/lib/auth-mode": {
      AuthenticationRequiredError: FakeAuthenticationRequiredError,
      AuthorizationRequiredError: FakeAuthorizationRequiredError,
      requireAdminIdentity: async () => ({ enterpriseId: "TENANT_001", role: "admin" })
    }
  });
  const uploadForm = new FormData();
  uploadForm.set("name", "原配精材工艺介绍");
  uploadForm.set("action", "confirm");
  uploadForm.set("confirmedHash", prepared.contentHash);
  uploadForm.set("file", new File([new TextEncoder().encode(sample)], "yuanpei.md", { type: "text/markdown" }));
  const uploadResponse = await route.POST(new Request("http://localhost/api/admin/knowledge", { method: "POST", body: uploadForm }));
  assert.equal(uploadResponse.status, 201);
  assert.equal(routeStore.rows[0].enterpriseId, "TENANT_001");
  assert.equal(routeStore.rows[0].normalizedText, sample);
  const forgedForm = new FormData();
  forgedForm.set("name", "伪造租户资料");
  forgedForm.set("text", "不能写入其他企业");
  forgedForm.set("enterpriseId", "TENANT_B");
  const forgedResponse = await route.POST(new Request("http://localhost/api/admin/knowledge", { method: "POST", body: forgedForm }));
  assert.equal(forgedResponse.status, 400);
  assert.equal(routeStore.rows.length, 1);

  // 原问题保留。原资料只有“二阶稳定”关键词、没有原因：关键词召回不等于支持因果回答，应为 0 条。
  const question = "你们原木板材为什么稳定？";
  assert.equal((await knowledge.retrieveKnowledgeSources(store, "TENANT_001", question)).length, 0);
  const ungrounded = knowledge.groundAnalysisWithKnowledge(analysisFixture(), []);
  assert.deepEqual(ungrounded.replies, analysisFixture().replies);
  assert.equal((ungrounded.knowledgeCitations || []).length, 0);
  // 原资料对直接匹配的工艺步骤问题仍可正确取用。
  const steps = await knowledge.retrieveKnowledgeSources(store, "TENANT_001", "二阶稳定、三阶精配是什么意思？");
  assert.deepEqual(steps.map(item => [item.sourceId, item.location, item.excerpt]), [[inserted.id, "第2段", "一阶选材、二阶稳定、三阶精配。"]]);
  // 同一数据集合加入只谈配送周期稳定的无关资料，以及其他企业的高相关资料：本企业均不得取用。
  await knowledge.createKnowledgeSource(store, "TENANT_001", knowledge.prepareKnowledgeSource({ name: "配送安排", text: "配送安排\n本地订单的配送周期稳定，通常按约定日期送达。" }));
  const otherCausal = await knowledge.createKnowledgeSource(store, "TENANT_B", knowledge.prepareKnowledgeSource({ name: "窑干养护记录", text: "窑干养护\n原木板材经窑内控温干燥后再养护，内部应力释放，所以尺寸稳定。" }));
  assert.equal((await knowledge.retrieveKnowledgeSources(store, "TENANT_001", question)).length, 0);
  assert.deepEqual((await knowledge.retrieveKnowledgeSources(store, "TENANT_B", question)).map(item => item.sourceId), [otherCausal.id]);
  // 语义相关正例（合成测试资料，标题不复述问题）：只返回这份资料第 2 段、含明确原因的原文。
  const causalSentence = "本组原木板材先分段干燥，再静置调湿。板材内部的含水率差减小，所以在同一环境下尺寸较稳定。";
  const causalPrepared = knowledge.prepareKnowledgeSource({ name: "干燥调湿工序", text: `干燥调湿工序\n${causalSentence}` });
  const causal = await knowledge.createKnowledgeSource(store, "TENANT_001", causalPrepared);
  const citations = await knowledge.retrieveKnowledgeSources(store, "TENANT_001", question);
  assert.deepEqual(citations.map(item => [item.sourceId, item.contentHash, item.location, item.excerpt]), [[causal.id, causalPrepared.contentHash, "第2段", causalSentence]]);
  const grounded = knowledge.groundAnalysisWithKnowledge(analysisFixture(), citations);
  // Citation attachment preserves actual generated replies; it must not invent replacements.
  assert.deepEqual(grounded.replies, analysisFixture().replies);
  assert.doesNotMatch(grounded.replies.standard, /根据《|YF-|YAI-|风险边界|不得由\s*AI|system|prompt|context/i);
  assert.deepEqual(grounded.knowledgeCitations.map(item => [item.sourceId, item.location]), [[causal.id, "第2段"]]);

  const other = knowledge.prepareKnowledgeSource({ name: "企业B私有资料", text: "北辰企业采用五步恒温工艺。" });
  await knowledge.createKnowledgeSource(store, "TENANT_B", other);
  const tenantAResult = await knowledge.retrieveKnowledgeSources(store, "TENANT_001", "北辰企业如何恒温？");
  const tenantBResult = await knowledge.retrieveKnowledgeSources(store, "TENANT_B", "北辰企业如何恒温？");
  assert.equal(tenantAResult.length, 0);
  assert.equal(tenantBResult.length, 1);
  assert.equal(tenantBResult[0].name, "企业B私有资料");

  for (let index = 1; index <= 4; index += 1) {
    const extra = knowledge.prepareKnowledgeSource({ name: `稳定资料${index}`, text: `稳定工艺资料${index}，用于板材稳定说明。` });
    await knowledge.createKnowledgeSource(store, "TENANT_001", extra);
  }
  assert.equal((await knowledge.retrieveKnowledgeSources(store, "TENANT_001", "板材为什么稳定？")).length, 3);

  const titleRanked = knowledge.rankKnowledgeSources([
    { id: "topic", name: "碳化与养生", type: "text", contentHash: "topic", normalizedText: "碳化与养生\n具体条件、时间和工艺参数以正式工艺资料为准。" },
    { id: "generic", name: "通用工艺边界", type: "text", contentHash: "generic", normalizedText: "具体温度和时长以正式工艺资料为准。" }
  ], "碳化具体用多少温度、做多久？");
  assert.equal(titleRanked[0].sourceId, "topic", "an exact topic title must outrank generic parameter wording");
  assert.match(titleRanked[0].excerpt, /正式工艺资料/, "duration synonyms must retrieve the topic boundary paragraph");

  const definitionRanked = knowledge.rankKnowledgeSources([
    { id: "definition", name: "无水压贴", type: "text", contentHash: "definition", normalizedText: "无水压贴\n无水压贴是受控的压贴加工方式。\n适用问法：无水压贴是什么、到底是什么。" }
  ], "无水压贴到底是什么？");
  assert.match(definitionRanked[0].excerpt, /受控的压贴加工方式/, "question-example metadata must not outrank the answer paragraph");

  const processParameterRanked = knowledge.rankKnowledgeSources([
    { id: "drying", name: "二次烘干", type: "text", contentHash: "drying", normalizedText: "二次烘干\n二次烘干用于改善材料稳定性。\n风险边界：具体温度、时长和设备参数必须以正式工艺文件为准。" }
  ], "二次烘干具体几度几小时？");
  assert.match(processParameterRanked[0].excerpt, /具体温度、时长和设备参数/, "colloquial process-unit questions must retrieve the parameter boundary paragraph");
  if (previousFlag === undefined) delete process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED;
  else process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED = previousFlag;
  assert.equal(knowledge.knowledgeMvpEnabled(), false);
  assert.deepEqual(await knowledge.retrieveKnowledgeSources(store, "TENANT_001", question), []);

  const routeSource = fs.readFileSync(path.join(root, "app", "api", "admin", "knowledge", "route.ts"), "utf8");
  const adminSource = fs.readFileSync(path.join(root, "components", "admin-knowledge-panel.tsx"), "utf8");
  const battleSource = fs.readFileSync(path.join(root, "components", "battle-console.tsx"), "utf8");
  assert.match(routeSource, /identity\.enterpriseId/);
  assert.match(routeSource, /form\.has\("enterpriseId"\)/);
  assert.match(adminSource, /accept="\.doc,\.docx,\.xls,\.xlsx,\.csv,\.pdf,\.ppt,\.pptx,\.txt,\.md"/);
  assert.match(adminSource, /确认内容并加入知识库/);
  assert.match(adminSource, /粘贴企业资料内容/);
  assert.match(battleSource, /引用来源/);
  assert.match(battleSource, /资料：《\{citation\.name\}》/);
  assert.match(battleSource, /位置：\{citation\.location\}/);

  console.log(JSON.stringify({
    status: "PASS",
    scenario: "原配精材工艺介绍 / 你们原木板材为什么稳定？",
    uploadTest: "PASS",
    databaseWriteTest: "PASS",
    retrievalTest: "PASS",
    keywordOnlySourceForCausalQuestion: "0_CITATIONS",
    unrelatedDeliveryStability: "0_CITATIONS",
    causalSourceParagraph2: "PASS",
    processStepQuestion: "PASS",
    citationDisplayTest: "PASS",
    tenantIsolationTest: "PASS",
    duplicateRejectionTest: "PASS",
    maximumCitationCount: 3,
    featureFlagDefault: "OFF"
  }, null, 2));
})().catch(error => {
  console.error(error);
  process.exit(1);
});
