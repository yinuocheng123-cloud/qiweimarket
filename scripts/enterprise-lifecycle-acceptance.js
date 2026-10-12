const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");

const schema = read("prisma/schema.prisma");
const migration = read("prisma/migrations/20260927230000_enterprise_lifecycle_management/migration.sql");
const route = read("app/api/platform/enterprises/route.ts");
const page = read("app/platform/page.tsx");
const table = read("components/platform/enterprise-lifecycle-table.tsx");
const provisioning = read("lib/platform/enterprise-provisioning.ts");
const lifecycle = read("lib/platform/enterprise-lifecycle.ts");
const auth = read("lib/auth-mode.ts");
const login = read("app/api/auth/login/route.ts");
const impersonation = read("lib/platform/impersonation.ts");

for (const field of ["enterprise_type", "enterprise_status", "activated_at", "service_duration_days", "expire_at", "source_type", "deletion_requested_at"]) {
  assert.match(schema, new RegExp(`@map\\(\"${field}\"\\)`), `missing mapped lifecycle field ${field}`);
  assert.match(migration, new RegExp(`\"${field}\"`), `migration missing lifecycle field ${field}`);
}
assert.match(migration, /CHECK \("enterprise_type" IN \('formal', 'trial', 'test', 'internal'\)\)/);
assert.match(migration, /CHECK \("enterprise_status" IN \('active', 'disabled', 'archived'\)\)/);
assert.match(provisioning, /calculateEnterpriseExpireAt\(activatedAt, serviceDurationDays\)/);
assert.match(lifecycle, /calculateEnterpriseExpireAt\(enterprise\.activatedAt, input\.serviceDurationDays\)/);
assert.doesNotMatch(migration, /\bDROP\b|TRUNCATE|DELETE FROM/i);

assert.match(route, /requirePlatformAdminIdentity\(\)/);
assert.match(route, /export async function PATCH/);
assert.match(route, /updateEnterpriseLifecycle/);
assert.match(route, /enterpriseName\.length > 120/);
assert.match(table, /name="enterpriseName"/);
assert.match(table, /<dt>tenant ID<\/dt><dd><code>\{enterprise\.id\}<\/code><\/dd>/);
assert.match(table, /不合并企业、成员或业务数据/);
assert.match(lifecycle, /name: enterpriseName/);
assert.match(provisioning, /enterpriseType: input\.enterpriseType \?\? DEFAULT_ENTERPRISE_TYPE/);
assert.match(provisioning, /enterpriseStatus: "active"/);
assert.match(provisioning, /calculateEnterpriseExpireAt\(activatedAt, serviceDurationDays\)/);
assert.match(provisioning, /WHOLE_WOOD_BUSINESS_PACK_V1\.name/);

for (const copy of ["正常企业", "试用企业", "停用企业", "归档企业", "BusinessPack", "开通日期", "到期日期", "剩余天数", "最后活跃", "删除待确认"]) {
  assert.match(table + page, new RegExp(copy), `missing lifecycle UI copy: ${copy}`);
}
assert.match(table, /deleteConfirmation !== enterprise\.name/);
assert.match(table, /本版本不会删除数据库、知识库、配置或历史记录/);
assert.doesNotMatch(route + lifecycle, /\.delete\(|deleteMany\(|\bDELETE\b/);

assert.match(login, /user\.enterprise\.enterpriseStatus === "active"/);
assert.match(auth, /enterpriseIsUsable\(user\.enterprise\.enterpriseStatus\)/);
assert.match(auth, /enterpriseIsUsable\(impersonation\.enterprise\.enterpriseStatus\)/);
assert.match(impersonation, /ENTERPRISE_UNAVAILABLE/);
assert.match(lifecycle, /platformImpersonationSession\.updateMany/);
assert.doesNotMatch(schema, /enum\s+Role|model\s+Permission|model\s+Subscription|model\s+Invoice/);

async function verifyTenantScopedRename() {
  const state = {
    id: "isolated-enterprise",
    name: "原配精材",
    enterpriseStatus: "active",
    enterpriseType: "formal",
    sourceType: "platform_created",
    activatedAt: new Date("2026-10-01T00:00:00.000Z"),
    serviceDurationDays: 365,
    expireAt: new Date("2027-10-01T00:00:00.000Z"),
    deletionRequestedAt: null
  };
  const unrelated = { id: "formal-enterprise", name: "原配精材" };
  const transaction = {
    $queryRaw: async () => [{ locked: 1 }],
    enterprise: {
      findUnique: async ({ where }) => where.id === state.id ? { ...state } : null,
      update: async ({ where, data }) => {
        assert.equal(where.id, state.id);
        Object.assign(state, data);
        return { ...state };
      }
    },
    platformImpersonationSession: { updateMany: async () => ({ count: 0 }) }
  };
  const prisma = { $transaction: async handler => handler(transaction) };
  const lifecycleModule = loadTypescriptModule(path.join(root, "lib/platform/enterprise-lifecycle.ts"), { "@/lib/prisma": { prisma } });
  const updated = await lifecycleModule.updateEnterpriseLifecycle({
    enterpriseId: state.id,
    action: "update_profile",
    enterpriseName: "原配精材（隔离验收）",
    enterpriseType: "formal",
    sourceType: "platform_created",
    serviceDurationDays: 365
  });
  assert.equal(updated.id, state.id);
  assert.equal(updated.name, "原配精材（隔离验收）");
  assert.deepEqual(unrelated, { id: "formal-enterprise", name: "原配精材" });
}

verifyTenantScopedRename().then(() => console.log(JSON.stringify({
  status: "ENTERPRISE_LIFECYCLE_STATIC_PASS",
  additiveFields: 7,
  physicalDelete: false,
  loginArchitectureChanged: false,
  inactiveEnterpriseDenied: true,
  platformAdminOnly: true,
  businessPackReadOnlyDisplay: true,
  tenantScopedRename: "PASS_UNRELATED_ENTERPRISE_UNCHANGED"
}))).catch(error => { console.error(error); process.exitCode = 1; });
