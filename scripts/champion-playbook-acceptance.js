const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { randomUUID, randomBytes } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule: load } = require("./typescript-module-loader");
const fixtures = require("./champion-test-fixtures");
const dbUrl = new URL(process.env.DATABASE_URL || "http://invalid");
assert.equal(dbUrl.hostname, "127.0.0.1"); assert.equal(dbUrl.pathname, "/champion_local");
assert.notEqual(process.env.NODE_ENV, "production");
process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED = "true";
process.env.MARKETCLAW_REASONING_ARCHITECTURE = "v3";
process.env.MARKETCLAW_V3_CANDIDATE_VALIDATED = "true";
process.env.MARKETCLAW_SALES_RESPONSE_MODE = "fast";
const prisma = new PrismaClient(), root = path.resolve(__dirname, "..");
const suffix = randomUUID().slice(0, 8), tenant = `champion-test-${suffix}`, other = `champion-other-${suffix}`;
const checks = []; const pass = name => { checks.push(name); console.log(`PASS ${name}`); };
let actor, providerRequest;
class AuthenticationRequiredError extends Error {} class AuthorizationRequiredError extends Error {}
const provider = { providerName: "local-test-double", modelId: "synthetic-no-network", capabilities: () => ({ structuredOutput: true }), async invokeStructured(request) {
  providerRequest = request;
  const facts = request.input.approved_facts, known = facts.length > 0;
  const replies = known ? {
    short: "颜色需按样品核对，照片不能保证一致。方便提供目标色样吗？",
    standard: "颜色需要按双方确认的样品核对，屏幕照片不能作为一致性保证。您还在了解阶段，可以先提供目标色样。",
    detailed: "您当前关心颜色能否一致。测试资料说明应以双方确认的样品核对，屏幕照片不能作为一致性保证，也不能据历史案例保证本次效果。方便先提供目标色样吗？"
  } : { short: "目前资料不足，需人工确认产品信息。您关注哪类用途？", standard: "现有产品资料不足，具体产品信息需要负责人核实后确认。方便先说明您关注的用途吗？", detailed: "现有资料还不足以确认您询问的产品信息，不能据此作产品或效果承诺。需要负责人核实后再确认；您可以先说明关注的用途，便于核对适用资料。" };
  return { status: "success", usage: { latencyMs: 1 }, output: { primary_question: request.input.primary_question, customer_reply: replies, customer_judgment: { intent: "了解", mainIssue: "核实资料", opportunity: "", risk: "信息待核实" }, next_action: { action: "核实需求", reason: "资料边界", suggested_time: "" }, recommended_assets: [], internal_summary: "本地合成验证", citations: facts.map(f => f.sourceId) } };
} };
const overrides = { "@/lib/prisma": { prisma }, "@/lib/auth-mode": { requireApplicationIdentity: async () => actor, requireAdminIdentity: async () => { if (actor.role !== "admin") throw new AuthorizationRequiredError(); return actor; }, AuthenticationRequiredError, AuthorizationRequiredError }, "@/lib/ai/configured-production-llm-provider": { configuredProductionLLMProvider: () => provider, auditConfiguredProductionLLMProvider: () => ({}) } };
const service = load(path.join(root, "lib/knowledge/champion-service.ts"), overrides);
const errors = load(path.join(root, "lib/sales/api-error.ts"), overrides);
overrides["@/lib/sales/api-error"] = { ...errors, salesError: error => { if (!(error instanceof errors.SalesFlowError)) console.error(error); return errors.salesError(error); } };
const route = load(path.join(root, "app/api/knowledge/champion/route.ts"), overrides);
const knowledge = load(path.join(root, "lib/knowledge/knowledge-mvp.ts"), overrides);
async function post(as, body, expected = 200) { actor = as; const res = await route.POST(new Request("http://localhost/api/knowledge/champion", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })); const json = await res.json(); assert.equal(res.status, expected, JSON.stringify(json)); return json.result; }
async function act(as, row, action, extra = {}, expected = 200) { return post(as, { id: row.id, revision: row.playbookJson.revision, action, ...extra }, expected); }
async function main() {
  await prisma.enterprise.createMany({ data: [{ id: tenant, name: "销冠专项合成验收企业" }, { id: other, name: "隔离测试企业" }] });
  const actors = {};
  for (const [key, role] of [["author", "admin"], ["strategy", "sales"], ["business", "admin"], ["trainee", "sales"], ["outsider", "admin"]]) {
    const email = `${key}-${suffix}@champion.invalid`, name = `测试${key}`;
    const identity = await prisma.unifiedUser.create({ data: { email, name, passwordHash: "!local-test-no-password-login" } });
    const user = await prisma.user.create({ data: { email, name, role, identityId: identity.id, enterpriseId: key === "outsider" ? other : tenant } });
    actors[key] = { enterpriseId: user.enterpriseId, userId: user.id, userName: name, role, userEmail: email };
  }
  await prisma.businessPack.create({ data: { id: `champion-pack-${suffix}`, enterpriseId: tenant, name: "销售测试业务包" } });
  const { author, strategy, business, trainee, outsider } = actors;
  const cases = [];
  for (const fixture of fixtures) cases.push(await post(author, { action: "create", ...fixture, privacyConfirmed: true }));
  pass("five-labelled-synthetic-candidates");
  assert.deepEqual(await service.retrieveChampionCases(prisma, tenant, fixtures[0].fields.question, "了解"), []); pass("draft-excluded");
  await act(outsider, cases[0], "submit", {}, 404); await act(trainee, cases[0], "assign", {}, 403);
  await post(author, { action: "create", ...fixtures[0], privacyConfirmed: true, enterpriseId: other }, 400); pass("tenant-and-role-enforced");
  cases[0] = await act(author, cases[0], "edit", { ...fixtures[0], privacyConfirmed: true });
  await act(author, { ...cases[0], playbookJson: { revision: 1 } }, "submit", {}, 409); pass("edit-and-stale-revision");
  for (let i = 0; i < 3; i++) {
    let row = await act(author, cases[i], "assign", { strategyReviewerId: strategy.userId, businessReviewerId: business.userId });
    row = await act(author, row, "submit");
    if (i === 0) {
      await act(author, row, "publish", {}, 409); await act(author, row, "review", { lane: "strategy", decision: "approve", note: "尝试自审" }, 403);
      actor = author; const oldApprove = load(path.join(root, "app/api/knowledge/candidates/[id]/approve/route.ts"), overrides);
      const rejected = await oldApprove.POST(new Request("http://localhost/approve", { method: "POST", body: "{}", headers: { "content-type": "application/json" } }), { params: Promise.resolve({ id: row.id }) });
      assert.equal(rejected.status, 404); pass("no-single-review-bypass");
    }
    row = await act(strategy, row, "review", { lane: "strategy", decision: "approve", note: "先回应顾虑，下一步符合了解阶段，不催单。" });
    if (i === 0) { await act(author, row, "publish", {}, 409); pass("one-review-cannot-publish"); }
    row = await act(business, row, "review", { lane: "business", decision: "approve", note: "已核对合成事实依据，交期、价格和售后仍需负责人确认。" });
    cases[i] = await act(author, row, "publish");
  }
  pass("three-dual-reviewed-published-cases");
  const citations = await service.retrieveChampionCases(prisma, tenant, fixtures[0].fields.question, "了解"); assert.equal(citations.length, 1);
  assert.equal((await service.retrieveChampionCases(prisma, other, fixtures[0].fields.question, "了解")).length, 0);
  assert.equal((await service.retrieveChampionCases(prisma, tenant, "色差", "已购买")).length, 0);
  assert.equal((await service.retrieveChampionCases(prisma, tenant, "报价", "了解")).length, 0);
  assert.equal((await knowledge.retrieveKnowledgeSources(prisma, tenant, fixtures[0].fields.question)).length, 0); pass("only-published-matching-same-tenant-case-retrieved");
  const adminRoute = load(path.join(root, "app/api/admin/knowledge/route.ts"), overrides); actor = author;
  for (const method of ["PATCH", "DELETE"]) { const response = await adminRoute[method](new Request("http://localhost/api/admin/knowledge", { method, headers: { "content-type": "application/json" }, body: JSON.stringify({ id: cases[0].playbookJson.sourceId, category: "other", content: "绕过双审" }) })); assert.equal(response.status, 400); }
  await assert.rejects(() => knowledge.createKnowledgeSource(prisma, tenant, knowledge.prepareKnowledgeSource({ name: "不可直发", text: "测试知识" }), { category: "champion_playbook" })); pass("direct-knowledge-edit-and-import-blocked");
  const attempts = [];
  actor = trainee; const listing = await (await route.GET(new Request("http://localhost/api/knowledge/champion?mode=training"))).json();
  assert.equal(listing.items.length, 3); assert.equal(JSON.stringify(listing).includes("referenceReply"), false); assert.equal(JSON.stringify(listing).includes(fixtures[0].fields.reply), false);
  for (let i = 0; i < 3; i++) {
    let attempt = await post(trainee, { training: true, action: "start", caseId: cases[i].id });
    assert.equal(attempt.referenceReply, undefined); assert.equal(attempt.feedback, undefined);
    await post(outsider, { training: true, action: "read", id: attempt.id }, 404);
    attempt = await post(trainee, { training: true, action: "answer", id: attempt.id, answer: fixtures[i].fields.reply });
    assert.equal(attempt.referenceReply, fixtures[i].fields.reply); assert.equal(attempt.feedback.checks.length, 4);
    attempts.push(attempt);
  }
  pass("three-independent-answers-then-reference-and-four-checks");
  let promoted = await post(trainee, { training: true, action: "promote", id: attempts[0].id, privacyConfirmed: true });
  const repeated = await post(trainee, { training: true, action: "promote", id: attempts[0].id, privacyConfirmed: true }); assert.equal(repeated.promotedCandidateId, promoted.promotedCandidateId);
  const mine = await service.listChampionCases(trainee); const newCase = mine.find(c => c.id === promoted.promotedCandidateId); assert.equal(newCase.status, "DRAFT"); assert.equal(newCase.playbookJson.originCaseId, cases[0].id); assert.equal(newCase.playbookJson.originAttemptId, attempts[0].id); pass("training-promotion-linked-idempotent-needs-review");
  cases[0] = await act(author, cases[0], "retrospect", { note: "合成训练已完成，真实客户反馈未记录。" }); assert.ok(cases[0].playbookJson.history.some(h => h.action === "retrospect")); pass("retrospective-keeps-review-audit");
  // Normal reply route, real database/auth boundary, deterministic model double; no external model call.
  actor = trainee; const salesRoute = load(path.join(root, "app/api/sales/analyze/route.ts"), overrides);
  async function reply(question) { const response = await salesRoute.POST(new Request("http://localhost/api/sales/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ communication: question }) })); const body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body)); return body; }
  const known = await reply(fixtures[0].fields.question); assert.ok(providerRequest.systemContract.some(s => s.includes("真正要解决"))); assert.equal(providerRequest.input.approved_facts.length, 1); assert.equal(known.smartReply.citations[0].sourceId, citations[0].sourceId);
  const unknown = await reply("你们有哪些产品？"); assert.equal(providerRequest.input.approved_facts.length, 0); assert.match(unknown.smartReply.customerReply.standard, /资料不足|核实/); pass("normal-reply-route-matched-case-and-missing-facts-model-double");
  const pendingAttempt = await post(trainee, { training: true, action: "start", caseId: cases[2].id });
  cases[2] = await act(author, cases[2], "withdraw"); assert.equal((await service.retrieveChampionCases(prisma, tenant, fixtures[2].fields.question, "了解")).length, 0);
  await post(trainee, { training: true, action: "answer", id: pendingAttempt.id, answer: fixtures[2].fields.reply }, 409); pass("withdraw-blocks-retrieval-and-stale-training");
  cases[2] = await act(author, cases[2], "edit", { ...fixtures[2], privacyConfirmed: true }); assert.deepEqual(cases[2].playbookJson.reviews, {}); assert.equal(cases[2].status, "DRAFT"); pass("editing-invalidates-both-reviews");
  // Restore the third synthetic exercise through the same reviews for local browser acceptance.
  cases[2] = await act(author, cases[2], "submit"); cases[2] = await act(strategy, cases[2], "review", { lane: "strategy", decision: "approve", note: "合成场景复核通过" }); cases[2] = await act(business, cases[2], "review", { lane: "business", decision: "approve", note: "事实边界复核通过" }); cases[2] = await act(author, cases[2], "publish");
  const dir = path.join(root, "acceptance-artifacts/champion"); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "fixture-state.json"), JSON.stringify({ tenant, actors, cases: cases.map(c => ({ id: c.id, title: c.title })), attempts: attempts.map(a => a.id), sessionSecret: randomBytes(40).toString("hex") }, null, 2));
  const result = { status: "PASS", checks, syntheticCandidates: 5, trainingCases: 3, model: "deterministic local double; no live-model claim", database: "isolated localhost PostgreSQL", production: "untouched" };
  fs.writeFileSync(path.join(dir, "database-result.json"), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result));
}
async function replyOnly() {
  const dir = path.join(root, "acceptance-artifacts/champion"), state = JSON.parse(fs.readFileSync(path.join(dir, "fixture-state.json"), "utf8"));
  actor = state.actors.trainee;
  await assert.rejects(() => service.championCommand(actor, { action: "create", ...fixtures[0], title: "客户营收属于私有资料", privacyConfirmed: true }), /标题须脱敏/);
  await assert.rejects(() => service.championCommand(actor, { action: "create", ...fixtures[0], fields: { ...fixtures[0].fields, matchTerms: ["客户预算"] }, privacyConfirmed: true }), /私有信息/);
  pass("private-title-and-matching-term-rejected-before-persisting");
  const originalMode = process.env.NODE_ENV;
  try { process.env.NODE_ENV = "production"; assert.equal((await service.retrieveChampionCases(prisma, state.tenant, fixtures[0].fields.question, "了解")).length, 0); }
  finally { if (originalMode === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = originalMode; }
  pass("synthetic-cases-never-ground-production-replies");
  const salesRoute = load(path.join(root, "app/api/sales/analyze/route.ts"), overrides);
  async function reply(communication) { const response = await salesRoute.POST(new Request("http://localhost/api/sales/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ communication }) })); const body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body)); return body; }
  const known = await reply(fixtures[0].fields.question); assert.equal(known.smartReply.citations.length, 1); assert.equal(providerRequest.input.approved_facts.length, 1); assert.equal(providerRequest.input.customer_background, ""); pass("normal-entry-case-and-unassigned-background");
  const unknown = await reply("你们有哪些产品？"); assert.equal(providerRequest.input.approved_facts.length, 0); assert.match(unknown.smartReply.customerReply.standard, /资料不足|核实/); pass("normal-entry-missing-information-confirmation");
  process.env.MARKETCLAW_REASONING_ARCHITECTURE = "v2";
  const legacy = await reply(fixtures[0].fields.question); assert.equal(legacy.smartReply.citations.length, 0); pass("legacy-mode-cannot-claim-unused-case-citation");
  const result = { status: "PASS", checks, model: "deterministic local double; no live-model claim" };
  fs.writeFileSync(path.join(dir, "reply-result.json"), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result));
}
(process.argv.includes("--reply-only") ? replyOnly() : main()).catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
