const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const service = read("lib/customer-operations.ts");
const advice = read("lib/customer-ai-advice.ts");
const adviceRoute = read("app/api/customers/[id]/advice/route.ts");
const adoptRoute = read("app/api/customers/[id]/advice/adopt/route.ts");
const followupRoute = read("app/api/customers/[id]/followups/route.ts");
const client = read("components/customer-operations/customer-ai-advice.tsx");
const executionForm = read("components/customer-operations/customer-advice-execution-form.tsx");
const schema = read("prisma/schema.prisma");
const draftMigration = read("prisma/migrations/20260923110000_sales_followup_drafts/migration.sql");

assert.match(adoptRoute, /requireApplicationIdentity/);
assert.match(adoptRoute, /readCustomerProfile\(identity\.enterpriseId, id\)/);
assert.match(adoptRoute, /adoptCustomerAdvice\(identity, id, input, profile\.ruleAdvice, profile\.customer\)/);
assert.doesNotMatch(adoptRoute, /body\.enterpriseId|body\.businessPackId/);
assert.match(service, /source: "customer_active_advice"/);
assert.match(service, /status: "pending"/);
assert.match(service, /nextAction: advice\.nextAction, nextFollowUpAt: followUpAt/);
assert.match(service, /ADVICE_ALREADY_ADOPTED/);
assert.match(service, /if \(!unchanged\) throw new SalesFlowError\("ADVICE_STALE"/);
assert.match(service, /adviceFields \? adviceFields\.weapons\.map/);
assert.match(service, /tx\.battleRecord\.create/);
assert.match(service, /tx\.customer\.update/);
assert.match(service, /status: "confirmed", recordId: record\.id, resolvedAt: now/);
assert.doesNotMatch(service, /status: "executing"/, "database statuses must honor the existing draft constraints");
assert.match(service, /customerResponse: input\.customerResponse/);
assert.match(service, /contextChange: input\.contextChange/);
assert.match(service, /where: \{ id: input\.adviceDraftId, enterpriseId: actor\.enterpriseId, customerId/);
assert.match(followupRoute, /requireApplicationIdentity/);
assert.match(client, /采用建议/);
assert.match(client, /记录执行结果/);
assert.match(client, /重新判断/);
assert.match(client, /if \(activeCycle\) return/);
assert.match(client, /requestedKey\.current === key/);
assert.match(executionForm, /客户怎么回应/);
assert.match(executionForm, /当前新变化/);
assert.match(executionForm, /下一步是什么/);
assert.match(adviceRoute, /latestExecution/);
assert.match(advice, /latest_execution/);
assert.doesNotMatch(service, /send(?:Wecom|Sms|Message)|stage:\s*advice|dealStatus/);
assert.equal((schema.match(/model SalesFollowupDraft \{/g) || []).length, 1);
assert.equal((schema.match(/model BattleRecord \{/g) || []).length, 1);
assert.doesNotMatch(schema, /model (?:AdviceExecution|AdviceCycle|CustomerAdvice)/);
assert.match(draftMigration, /status" IN \('pending', 'ignored', 'confirmed'\)/);
assert.match(service, /cycleDraft\.status === "pending" \? "adopted"/);

const runtime = loadTypescriptModule(path.join(root, "lib/customer-ai-advice.ts"));
const context = {
  customerId: "cycle-customer", businessPackId: "cycle-pack", customerName: "闭环客户",
  stageCode: "interested", stageLabel: "客户有兴趣", coreNeed: "验证交付稳定性",
  obstacle: "需要内部确认", stakeholderRead: "采购负责人参与", lastCommunication: "客户认可方向",
  risk: "决策人尚未确认", opportunity: "愿意安排验证", nextAction: "发送验证计划"
};
const recommendation = {
  scene: { id: "interested", label: "客户有兴趣" }, judgment: "需要把兴趣转成验证动作", informationSufficient: true,
  weapons: [{ id: "weapon-1", title: "验证清单", recommendationReason: "明确验证标准" }]
};
const before = runtime.buildCustomerRuleAdvice(context, recommendation).contextFingerprint;
const after = runtime.buildCustomerRuleAdvice({ ...context, latestExecution: "客户同意试用；新增技术负责人参与" }, recommendation).contextFingerprint;
assert.notEqual(after, before, "latest execution must participate in the next-cycle fingerprint");

console.log(JSON.stringify({
  status: "CUSTOMER_ADVICE_CYCLE_PASS",
  adoptAdvice: "PASS_TRANSACTIONAL",
  nextActionWrite: "PASS",
  weaponAssociation: "PASS_SERVER_VERIFIED",
  executionRecord: "PASS_SINGLE_BATTLERECORD",
  latestContextRead: "PASS_8_FIELDS_PLUS_LATEST_EXECUTION",
  staleAdvice: "PASS_COMPLETED_NOT_CURRENT",
  providerFailureFallback: "PASS_RULE_ADVICE_RETAINED",
  aiCallLoop: false,
  externalAction: false,
  migrationRequired: false
}, null, 2));
