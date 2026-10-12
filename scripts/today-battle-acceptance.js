const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const calls = [];
const prismaStub = { customer: { findMany: async query => { calls.push(query); return []; } } };
const runtime = loadTypescriptModule(path.join(root, "lib/today-battle.ts"), { "@/lib/prisma": { prisma: prismaStub } });

const now = new Date("2026-09-29T02:00:00.000Z");
const date = value => value ? new Date(value) : null;
const candidate = (id, overrides = {}) => ({
  id, businessPackId: "pack-a", name: `客户${id}`, stage: "new", coreNeed: "推进合作", obstacle: "待确认具体方案",
  stakeholderRead: "已联系业务负责人", lastCommunication: "已沟通当前需求", risk: "暂无", opportunity: "暂无",
  nextAction: "确认下一步", nextFollowUpAt: date("2026-10-05T02:00:00.000Z"), lastFollowUpAt: date("2026-09-28T02:00:00.000Z"),
  createdAt: date("2026-09-01T02:00:00.000Z"), currentStage: { value: "first_contact", label: "初次沟通" }, records: [], followupDrafts: [],
  ...overrides
});

const advice = {
  schemaVersion: "marketclaw.customer.advice_cycle.v1", source: "customer_active_advice",
  priorityAction: "发送确认清单并约定回复时间", nextAction: "发送确认清单"
};

const scenarios = [
  candidate("A", { nextFollowUpAt: date("2026-09-29T04:00:00.000Z"), followupDrafts: [{ status: "pending", fieldsJson: JSON.stringify(advice), createdAt: now, resolvedAt: null }] }),
  candidate("B", { nextFollowUpAt: date("2026-09-27T02:00:00.000Z") }),
  candidate("C", { opportunity: "合作机会明确，客户已有成交意向", lastFollowUpAt: date("2026-09-20T02:00:00.000Z") }),
  candidate("D", { risk: "高风险：关键决策人尚未触达" }),
  candidate("E", { opportunity: "仍有合作空间", lastFollowUpAt: date("2026-09-01T02:00:00.000Z") }),
  candidate("F", { nextFollowUpAt: date("2026-10-08T02:00:00.000Z") })
];

const result = runtime.buildTodayBattle(scenarios, now);
assert.equal(result.aiCallCount, 0);
assert.deepEqual(result.customers.map(item => item.customerId), ["B", "A", "C", "D", "E", "F"], "A-F priority order must be deterministic");
assert.equal(result.customers[0].priority, "立即处理");
assert.match(result.customers[0].reason, /逾期/);
assert.match(result.customers.find(item => item.customerId === "C").reason, /机会明确.*没有有效推进/);
assert.match(result.customers.find(item => item.customerId === "D").reason, /风险|关键关系/);
assert.match(result.customers.find(item => item.customerId === "E").reason, /没有有效沟通.*机会/);
assert.equal(result.customers.find(item => item.customerId === "F").priority, "可以随后处理", "future planned customer must not be promoted to today's high priority");
assert.equal(result.customers.find(item => item.customerId === "A").todayAction, advice.priorityAction, "latest adopted advice action must be reused");
assert.equal(result.customers.find(item => item.customerId === "A").adviceState, "adopted");

const afterAction = runtime.buildTodayBattle(scenarios.map(item => item.id === "B" ? {
  ...item, nextFollowUpAt: date("2026-10-09T02:00:00.000Z"), lastFollowUpAt: now,
  records: [{ nextAction: "下周复核", actionTaken: "已完成今日动作", createdAt: now }]
} : item), now);
const moved = afterAction.customers.findIndex(item => item.customerId === "B");
assert.ok(moved === -1 || moved > 0, "G completed customer must lower priority or leave today's list after refresh");

const empty = runtime.buildTodayBattle([scenarios[5]], now);
assert.equal(empty.customers.length, 0);
assert.equal(empty.suggestions.length, 1);
assert.equal(empty.suggestions[0].priority, "建议关注");

const service = read("lib/today-battle.ts");
const battleStore = read("lib/battle-store.ts");
const route = read("app/api/sales/today-battle/route.ts");
const board = read("components/today-battle-board.tsx");
const schema = read("prisma/schema.prisma");
assert.match(service, /where: \{[\s\S]*enterpriseId,[\s\S]*businessPack: \{ enabled: true \}/, "H query must be tenant-derived");
assert.match(service, /NOT: \{ source: \{ startsWith: "internal_acceptance" \} \}/, "internal acceptance customers must be excluded from formal ranking");
assert.match(service, /take: 100/);
assert.match(service, /records: \{ orderBy: \{ createdAt: "desc" \}, take: 1/);
assert.match(service, /followupDrafts:[\s\S]*take: 1/);
assert.match(battleStore, /recordLimit[\s\S]*take: options\.recordLimit/, "workspace must not load every BattleRecord body");
assert.match(route, /requireApplicationIdentity/);
assert.doesNotMatch(route, /searchParams.*enterpriseId|body\.enterpriseId/);
assert.doesNotMatch(service, /generateCustomerAiAdvice|invokeStructured|invokeText|provider/);
assert.match(board, /cache: "no-store"/);
assert.match(board, /今天暂无必须处理的客户/);
assert.match(board, /查看已采用建议|查看并采用建议/);
assert.doesNotMatch(schema, /model (?:DailyTask|AIWorkQueue|SalesPriorityScore|DailyBattleCenter)/);

runtime.readTodayBattle("tenant-a", now).then(() => {
  assert.equal(calls.length, 1);
  assert.equal(calls[0].where.enterpriseId, "tenant-a");
  console.log(JSON.stringify({
    status: "TODAY_BATTLE_PASS", scenarios: "A_TO_H_PASS", selection: "5_TO_10_OR_EMPTY_WITH_MAX_3_SUGGESTIONS",
    priorityOrder: "PASS", reasons: "PASS_EXPLAINABLE", latestAdvice: "PASS_REUSED_ONLY", postActionRefresh: "PASS",
    tenantIsolation: "PASS_SERVER_DERIVED", queryShape: "PASS_BOUNDED_NO_N_PLUS_ONE", aiBatchScan: false, aiCallCount: 0,
    migrationRequired: false
  }, null, 2));
}).catch(error => { console.error(error); process.exitCode = 1; });
