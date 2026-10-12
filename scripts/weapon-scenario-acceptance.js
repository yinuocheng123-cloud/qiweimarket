const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const schema = read("prisma/schema.prisma");
const service = read("lib/customer-operations.ts");
const profile = read("components/customer-operations/customer-profile-card.tsx");
const manual = read("components/customer-operations/customer-manual-followup-form.tsx");
const library = read("components/customer-operations/customer-weapon-library.tsx");
const history = read("lib/sales/followup-store.ts");

assert.match(schema, /model ArsenalItem \{/);
assert.match(schema, /model BattleRecord \{[\s\S]*arsenalIdsJson\s+String/);
assert.equal((schema.match(/model ArsenalItem \{/g) || []).length, 1, "must reuse the existing ArsenalItem model");
assert.equal((schema.match(/model BattleRecord \{/g) || []).length, 1, "must reuse the existing BattleRecord model");
assert.doesNotMatch(schema, /model (?:CustomerWeapon|WeaponUsage|RecommendedMaterial)/, "must not create a parallel weapon system");

assert.match(service, /businessPackId: customer\.businessPackId[\s\S]*availableArsenalWhere/);
assert.match(service, /enterpriseId: actor\.enterpriseId[\s\S]*businessPackId: customer\.businessPackId[\s\S]*sourceAssetId: null/);
assert.match(service, /arsenalIdsJson: JSON\.stringify\(arsenalIds\)/);
assert.match(service, /已人工引用武器/);
assert.match(service, /INVALID_ARSENAL/);
assert.match(history, /usedWeapons/);
assert.match(service, /prisma\.\$transaction/);
assert.match(service, /recommendArsenalForCustomer/);

assert.match(profile, /CustomerWeaponLibrary/);
assert.match(manual, /form\.getAll\("arsenalIds"\)/);
assert.match(manual, /CustomerWeaponSelector/);
for (const label of ["产品资料", "案例资料", "企业知识", "销售话术", "解决方案资料"]) assert.match(library, new RegExp(label));
assert.match(library, /规则推荐/);
assert.match(library, /推荐仅用于辅助判断，不会自动发送/);
assert.doesNotMatch(manual, /\/api\/sales\/analyze|SalesFollowupDraft|AI.*fetch/);

console.log(JSON.stringify({
  status: "WEAPON_SCENARIO_CONTRACT_PASS",
  migrationRequired: false,
  reusedArsenalItem: true,
  reusedBattleRecord: true,
  ruleRecommendationEnabled: true,
  manualUseOnly: true,
  tenantScoped: true,
  aiRecommendationEnabled: false
}));
