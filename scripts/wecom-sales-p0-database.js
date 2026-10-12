const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { spawn } = require("node:child_process");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");
const target = new URL(process.env.DATABASE_URL || "");
assert.equal(target.hostname, "127.0.0.1");
assert.ok((target.port === "55441" && target.pathname === "/sales_p0") || (process.env.CI === "true" && target.port === "5432" && target.pathname === "/marketclaw_ci"), "Only the dedicated local or isolated CI database is allowed");
const db = new PrismaClient();
const store = loadTypescriptModule(path.join(__dirname, "../lib/sales/followup-store.ts"), { "@/lib/prisma": { prisma: db } });
const { proposeFollowup } = loadTypescriptModule(path.join(__dirname, "../lib/sales/conversation.ts"));
async function childConfirm(actor, draft, customerId, mode = "confirm") {
  const child = spawn(process.execPath, [__filename, mode], { env: process.env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  child.stdin.end(JSON.stringify({ actor, draft, customerId }));
  let output = ""; child.stdout.on("data", chunk => { output += chunk; }); child.stderr.on("data", chunk => { output += chunk; });
  await new Promise((resolve, reject) => child.on("exit", code => code === 0 ? resolve() : reject(new Error(output))));
  return JSON.parse(output);
}
async function main() {
  if (["confirm", "stage"].includes(process.argv[2])) {
    let input = ""; for await (const chunk of process.stdin) input += chunk;
    const { actor, draft, customerId } = JSON.parse(input);
    process.stdout.write(JSON.stringify(process.argv[2] === "stage" ? await store.stageFollowup(actor, customerId, draft.sourceText) : await store.resolveFollowup(actor, { id: draft.id, customerId, action: "confirm", fields: draft.fields })));
    return;
  }
  const prefix = `p0-${randomUUID()}`;
  const actor = { enterpriseId: `${prefix}-a`, userId: `${prefix}-sales`, userName: "本地验收员工" };
  const foreign = { enterpriseId: `${prefix}-b`, userId: `${prefix}-foreign`, userName: "异企业员工" };
  for (const person of [actor, foreign]) {
    await db.enterprise.create({ data: { id: person.enterpriseId, name: `本地验收 ${person.enterpriseId}` } });
    await db.businessPack.create({ data: { id: `${person.enterpriseId}-pack`, enterpriseId: person.enterpriseId, name: "本地测试基础资料" } });
    await db.user.create({ data: { id: person.userId, enterpriseId: person.enterpriseId, name: person.userName, email: `${person.userId}@example.invalid`, role: "sales" } });
  }
  const customer = await db.customer.create({ data: { enterpriseId: actor.enterpriseId, businessPackId: `${actor.enterpriseId}-pack`, name: "本地客户", contact: "本地", stage: "new", coreNeed: "", obstacle: "", stakeholderRead: "", lastCommunication: "旧档案保留", risk: "", opportunity: "", nextAction: "" } });
  let count = 0;
  const pass = name => { count++; console.log(`PASS ${name}`); };
  assert.equal((await store.stageFollowup(actor, customer.id, "你好，谢谢")).status, "no_new_followup");
  assert.equal(await db.salesFollowupDraft.count({ where: { customerId: customer.id } }), 0); pass("greetings without extracted information do not create reminders");
  const staged = await Promise.all([1, 2, 3].map(() => childConfirm(actor, { sourceText: "武汉项目需要木门，规模170户。预算50万元。明天报价。" }, customer.id, "stage")));
  assert.equal(new Set(staged.map(item => item.id)).size, 1); pass("independent processes stage one pending suggestion");
  const draft = staged[0];
  assert.equal(await db.battleRecord.count({ where: { customerId: customer.id } }), 0);
  assert.equal((await db.customer.findUnique({ where: { id: customer.id } })).lastCommunication, "旧档案保留"); pass("staging does not create official record or mutate customer");
  await assert.rejects(store.stageFollowup(foreign, customer.id, "foreign"));
  await assert.rejects(store.followupHistory(foreign, customer.id));
  await assert.rejects(store.resolveFollowup(foreign, { id: draft.id, customerId: customer.id, action: "ignore" })); pass("cross-tenant read/write/ignore rejected");
  assert.equal((await store.stageFollowup(actor, customer.id, "武汉项目需要木门，规模170户。预算50万元。明天报价。")).id, draft.id); pass("repeated staging deduplicated");
  const edited = { ...draft, fields: { ...draft.fields, summary: "销售核实：不是170户，是180户", quantities: "180户", nextAction: "明天报价" } };
  const replies = await Promise.all([childConfirm(actor, edited, customer.id), childConfirm(actor, edited, customer.id), childConfirm(actor, edited, customer.id)]);
  assert.equal(new Set(replies.map(x => x.recordId)).size, 1); assert.equal(await db.battleRecord.count({ where: { customerId: customer.id } }), 1); pass("independent processes commit one official record");
  const confirmed = (await store.followupHistory(actor, customer.id)).confirmed[0];
  assert.equal(confirmed.fields.quantities, "180户"); assert.equal(confirmed.confirmedBy, actor.userName); assert.ok(confirmed.confirmedAt && confirmed.sourceReference); pass("edited fields and confirmation provenance persist");
  assert.match((await db.customer.findUnique({ where: { id: customer.id } })).lastCommunication, /180户/); pass("confirmed history available for next advice");
  const ignored = await store.stageFollowup(actor, customer.id, "另一个项目，客户尚未决定");
  await store.resolveFollowup(actor, { id: ignored.id, customerId: customer.id, action: "ignore" });
  assert.equal((await store.stageFollowup(actor, customer.id, "另一个项目，客户尚未决定")).status, "ignored");
  const resolvedIgnored = await store.resolveFollowup(actor, { id: ignored.id, customerId: customer.id, action: "confirm", fields: proposeFollowup("不应写入") });
  assert.equal(resolvedIgnored.status, "ignored"); assert.equal(await db.battleRecord.count({ where: { customerId: customer.id } }), 1); pass("ignore survives retry and cannot revive as confirmation");
  await assert.rejects(db.salesFollowupDraft.create({ data: { enterpriseId: foreign.enterpriseId, businessPackId: `${foreign.enterpriseId}-pack`, customerId: customer.id, userId: foreign.userId, sourceHash: "cross-tenant", sourceText: "x", fieldsJson: "{}" } })); pass("composite database constraints reject tenant mismatch");
  const broken = await store.stageFollowup(actor, customer.id, "测试事务故障项目");
  await db.$executeRawUnsafe(`CREATE FUNCTION p0_fail_record() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic database failure'; END $$`);
  try {
    await db.$executeRawUnsafe('CREATE TRIGGER p0_fail_record BEFORE INSERT ON "BattleRecord" FOR EACH ROW EXECUTE FUNCTION p0_fail_record()');
    await assert.rejects(store.resolveFollowup(actor, { id: broken.id, customerId: customer.id, action: "confirm", fields: broken.fields }));
    assert.equal((await db.salesFollowupDraft.findUnique({ where: { id: broken.id } })).status, "pending"); pass("database failure rolls back confirmation atomically");
  } finally { await db.$executeRawUnsafe('DROP TRIGGER IF EXISTS p0_fail_record ON "BattleRecord"'); await db.$executeRawUnsafe('DROP FUNCTION p0_fail_record()'); }
  assert.equal((await store.resolveFollowup(actor, { id: broken.id, customerId: customer.id, action: "confirm", fields: broken.fields })).status, "confirmed"); pass("retry after database recovery succeeds");
  // Verify reversible schema DDL only within an aborted transaction in this isolated database.
  await assert.rejects(db.$transaction(async tx => { await tx.$executeRawUnsafe('DROP TABLE "SalesFollowupDraft"'); assert.equal(await tx.customer.count({ where: { id: customer.id } }), 1); throw new Error("ROLLBACK_PROBE"); }), /ROLLBACK_PROBE/);
  assert.equal(await db.salesFollowupDraft.count({ where: { customerId: customer.id } }), 3); pass("additive migration rollback probe preserves old data and restores drafts");
  process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED = "true"; process.env.MARKETCLAW_REASONING_ARCHITECTURE = "v2";
  const { analyzeCustomer } = loadTypescriptModule(path.join(__dirname, "../lib/battle-store.ts"), { "@/lib/prisma": { prisma: db } });
  const originalKnowledgeRead = db.knowledgeSource.findMany; let warning = false;
  db.knowledgeSource.findMany = async () => { throw new Error("synthetic knowledge outage"); };
  try {
    const analysis = await analyzeCustomer({ enterpriseId: actor.enterpriseId, customerId: customer.id, businessPackId: customer.businessPackId, communication: "客户需要了解木门", onKnowledgeUnavailable: () => { warning = true; } });
    assert.equal(warning, true); assert.equal(analysis.knowledgeCitations?.length || 0, 0); assert.ok(analysis.replies.standard);
    await assert.rejects(analyzeCustomer({ enterpriseId: actor.enterpriseId, customerId: customer.id, businessPackId: customer.businessPackId, communication: "客户需要了解木门" }), /synthetic knowledge outage/);
    pass("actual knowledge outage permits explicit opt-in fallback; desktop default still fails closed");
  } finally { db.knowledgeSource.findMany = originalKnowledgeRead; }
  console.log(`DATABASE_TEST_COUNT=${count}`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => db.$disconnect());
