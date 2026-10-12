const assert = require("node:assert/strict");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");
const root = path.resolve(__dirname, "..");
let tenant = "TENANT_001";
let role = "admin";
const observed = [];
const tenants = {
  TENANT_001: { name: "原配精材", pack: "原配精材基础资料", count: 57 },
  TENANT_B: { name: "另一家企业", pack: "另一家企业资料", count: 2 }
};
class AuthorizationRequiredError extends Error {}
class AuthenticationRequiredError extends Error {}
const scoped = (kind, result) => async args => {
  assert.equal(args.where.enterpriseId, tenant, kind + " must use the session tenant");
  observed.push(kind);
  return result(args);
};
const prisma = {
  arsenalItem: { findMany: scoped("arsenal", () => [{ id: tenant + "-arsenal", title: tenants[tenant].name, description: "" }]) },
  replyPhrase: { findMany: scoped("phrases", () => []) },
  stageOption: { findMany: scoped("stages", () => []) },
  actionOption: { findMany: scoped("actions", () => []) },
  user: { findMany: scoped("members", args => {
    assert.deepEqual(args.select, { id: true, name: true, email: true, role: true, enabled: true, identity: { select: { mustChangePassword: true, temporaryCredentialExpiresAt: true, lastLoginAt: true } } });
    return [{ id: tenant + "-admin", name: "管理员", email: "admin@company.cn", role: "admin", enabled: true,
      identity: { mustChangePassword: false, temporaryCredentialExpiresAt: null, lastLoginAt: new Date("2026-10-07T00:00:00Z") } }];
  }) },
  businessPack: { findFirst: scoped("pack", args => {
    assert.equal(args.where.enabled, true);
    return { name: tenants[tenant].pack, enabled: true, lifecycle: null };
  }) },
  knowledgeSource: { aggregate: scoped("knowledge", args => {
    assert.equal(args.where.lifecycle, "imported");
    assert.deepEqual(args._count, { id: true });
    return { _count: { id: tenants[tenant].count }, _max: { updatedAt: new Date("2026-09-15T00:00:00Z") } };
  }) }
};
const route = loadTypescriptModule(path.join(root, "app/api/admin/route.ts"), {
  "@/lib/prisma": { prisma },
  "@/lib/auth-mode": { AuthorizationRequiredError, AuthenticationRequiredError, requireAdminIdentity: async () => {
    if (role !== "admin") throw new AuthorizationRequiredError();
    return { enterpriseId: tenant, enterpriseName: tenants[tenant].name, userId: tenant + "-admin" };
  } },
  "@/lib/knowledge/knowledge-mvp": { knowledgeMvpEnabled: () => process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED === "true" },
  "@/lib/ai/v1-runtime-diagnostic": { v1RuntimeDiagnostic: () => ({ ready: true, model: "synthetic-only" }) },
  "@/lib/admin/member-management": { enterpriseMemberDeletionEligibility: async () => ({ allowed: false, reason: "MEMBER_HAS_HISTORY" }) }
});
(async () => {
  process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED = "true";
  for (tenant of ["TENANT_001", "TENANT_B"]) {
    const response = await route.GET(new Request("http://localhost/api/admin?enterpriseId=FORGED"));
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.enterprise.name, tenants[tenant].name);
    assert.equal(data.businessPack.name, tenants[tenant].pack);
    assert.equal(data.knowledgeSummary.count, tenants[tenant].count);
    assert.equal(data.knowledgeSummary.updatedAt, "2026-09-15T00:00:00.000Z");
    assert.equal(data.members[0].id, tenant + "-admin");
    assert.equal(data.aiStatus.healthy, true);
    assert.equal(JSON.stringify(data).includes("FORGED"), false);
    assert.equal(JSON.stringify(data).includes(tenant === "TENANT_001" ? "另一家企业" : "原配精材"), false);
  }
  role = "sales";
  const callsBefore = observed.length;
  assert.equal((await route.GET()).status, 403);
  assert.equal(observed.length, callsBefore, "sales must be rejected before querying data");
  role = "admin"; tenant = "TENANT_001";
  process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED = "false";
  const beforeKnowledge = observed.filter(kind => kind === "knowledge").length;
  const disabled = await (await route.GET()).json();
  assert.equal(disabled.knowledgeMvpEnabled, false);
  assert.deepEqual(disabled.knowledgeSummary, { count: 0, updatedAt: null });
  assert.equal(observed.filter(kind => kind === "knowledge").length, beforeKnowledge);
  console.log(JSON.stringify({ status: "PASS", sessionDerivedIdentity: "PASS", forgedTenantIgnored: "PASS", crossTenantReadIsolation: "PASS", salesDeniedBeforeQuery: "PASS", knowledgeTotalBeyondListLimit: "PASS", flagOffNoKnowledgeQuery: "PASS", environment: "mocked database; actual GET handler" }, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
