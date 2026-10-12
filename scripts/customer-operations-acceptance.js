const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const schema = read("prisma/schema.prisma");
const migration = read("prisma/migrations/20260928010000_customer_operations_minimal_loop/migration.sql");
const service = read("lib/customer-operations.ts");
const customerRoute = read("app/api/customers/[id]/route.ts");
const followupRoute = read("app/api/customers/[id]/followups/route.ts");
const followupStore = read("lib/sales/followup-store.ts");
const battleStore = read("lib/battle-store.ts");
const adminRoute = read("app/api/admin/operation-config/route.ts");
const profile = read("components/customer-operations/customer-profile-card.tsx");
const manualFollowup = read("components/customer-operations/customer-manual-followup-form.tsx");

assert.match(schema, /model Customer \{[\s\S]*currentStageId\s+String\?[\s\S]*lastFollowUpAt\s+DateTime\?[\s\S]*tagAssignments\s+CustomerTagAssignment\[\]/);
assert.match(schema, /model CustomerTag \{[\s\S]*customerAssignments\s+CustomerTagAssignment\[\]/);
assert.match(schema, /model CustomerTagAssignment \{[\s\S]*@@id\(\[enterpriseId, customerId, tagId\]\)/);
assert.match(schema, /currentStage\s+StageOption\?[\s\S]*fields: \[currentStageId, enterpriseId\][\s\S]*references: \[id, enterpriseId\]/);
assert.match(schema, /customer\s+Customer[\s\S]*fields: \[customerId, enterpriseId\][\s\S]*tag\s+CustomerTag[\s\S]*fields: \[tagId, enterpriseId\]/);

const categoryModel = schema.match(/model CustomerCategory \{[\s\S]*?\n\}/)?.[0] || "";
assert.doesNotMatch(categoryModel.replace("model CustomerCategory", ""), /customerAssignments|customers\s+Customer/i, "CustomerCategory must not be linked to customer profiles in v1.2.5");
assert.equal((schema.match(/model BattleRecord \{/g) || []).length, 1, "BattleRecord remains the sole official follow-up model");
assert.match(schema, /model SalesFollowupDraft \{/, "AI follow-up drafts must remain separate");
assert.doesNotMatch(schema, /model (?:CustomerFollowup|FollowupRecord|Crm)/i, "No CRM or duplicate follow-up table may be introduced");

for (const fragment of ["ADD COLUMN \"currentStageId\"", "ADD COLUMN \"lastFollowUpAt\"", "CREATE TABLE \"CustomerTagAssignment\""]) {
  assert.ok(migration.includes(fragment), `migration missing ${fragment}`);
}
assert.doesNotMatch(migration, /^\s*(?:UPDATE|DELETE FROM|DROP TABLE|ALTER TABLE[^;]*DROP COLUMN|TRUNCATE)\b/im, "migration must remain additive and must not map legacy stages");
assert.doesNotMatch(migration, /CustomerCategory/, "migration must not add CustomerCategory associations");

assert.ok((service.match(/prisma\.\$transaction/g) || []).length >= 4, "customer mutations must use server-side transactions");
assert.match(customerRoute, /requireApplicationIdentity/);
assert.match(customerRoute, /updateCustomerProfile/);
assert.match(followupRoute, /requireApplicationIdentity/);
assert.match(followupRoute, /createManualFollowup/);
assert.match(service, /tx\.battleRecord\.create/);
assert.match(service, /tx\.customer\.update/);
assert.match(battleStore, /prisma\.\$transaction[\s\S]*tx\.battleRecord\.(?:create|update)[\s\S]*tx\.customer\.update/);
assert.match(followupStore, /salesFollowupDraft\.upsert/);
assert.match(followupStore, /prisma\.\$transaction[\s\S]*tx\.battleRecord\.create[\s\S]*tx\.salesFollowupDraft\.update[\s\S]*tx\.customer\.update/);

assert.match(adminRoute, /requireAdminIdentity/);
assert.match(profile, /客户推进阶段/);
assert.match(profile, /客户标签/);
assert.match(manualFollowup, /"AI整理"/);
assert.match(manualFollowup, /AI整理只生成可编辑草稿，不会新增正式跟进/);
assert.match(manualFollowup, /保存跟进记录/);
assert.match(manualFollowup, /conversationContext/);
assert.match(manualFollowup, /sessionStorage\.setItem/);
assert.match(manualFollowup, /AI已根据本次沟通整理，请确认后保存/);
assert.match(manualFollowup, /重新整理/);
assert.match(service, /tx\.salesFollowupDraft\.create/);
assert.match(service, /status: "confirmed"/);

console.log(JSON.stringify({
  status: "CUSTOMER_OPERATIONS_CONTRACT_PASS",
  additiveMigration: true,
  legacyStageBackfill: false,
  customerTagAssociation: true,
  customerCategoryAssociation: false,
  officialFollowupModel: "BattleRecord",
  aiDraftModel: "SalesFollowupDraft",
  serverTransactionClosure: true,
  existingRbacPreserved: true
}));
