const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const prismaClientModule = process.env.MARKETCLAW_PRISMA_CLIENT_PATH
  ? require(path.resolve(process.env.MARKETCLAW_PRISMA_CLIENT_PATH))
  : require("@prisma/client");
const { PrismaClient } = prismaClientModule;

assert.notEqual(process.env.NODE_ENV, "production", "database acceptance is forbidden in production");
const databaseUrl = new URL(process.env.DATABASE_URL || "");
assert.ok(["127.0.0.1", "localhost"].includes(databaseUrl.hostname), "database acceptance requires localhost");
assert.match(databaseUrl.pathname, /(?:test|acceptance|_qa|_ci|_gate)/, "database acceptance requires an isolated database name");

const root = path.resolve(__dirname, "..");
const suffix = crypto.randomBytes(6).toString("hex");
const suiteId = `suite-existing-${suffix}`;
process.env.WECOM_SUITE_ID = suiteId;
process.env.WECOM_SUITE_SECRET = crypto.randomBytes(32).toString("base64url");
process.env.WECOM_CREDENTIAL_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");
process.env.WECOM_APP_ORIGIN = "http://127.0.0.1:39999";

const db = new PrismaClient();
const enterpriseA = { id: `tenant-a-${suffix}`, name: "原配精材隔离验收" };
const enterpriseB = { id: `tenant-b-${suffix}`, name: "其他企业隔离验收" };
const platform = { id: `platform-${suffix}`, name: "企微绑定验收管理员", email: `platform-${suffix}@acceptance.invalid` };
const impersonationA = `imp-a-${suffix}`;
const impersonationB = `imp-b-${suffix}`;
const adminA = { id: `admin-a-${suffix}`, email: `admin-a-${suffix}@acceptance.invalid`, role: "admin" };
const salesA = { id: `sales-a-${suffix}`, email: `sales-a-${suffix}@acceptance.invalid`, role: "sales" };
const projectA = `project-a-${suffix}`;
const packA = `pack-a-${suffix}`;
const customerA = `customer-a-${suffix}`;
const knowledgeA = `knowledge-a-${suffix}`;
let exchange;
let exchangeCalls = 0;

const providerStub = {
  clearWecomProviderCaches() {},
  exchangePermanentCode: async () => { exchangeCalls += 1; return exchange; },
  getAuthInfo: async () => ({ agentId: exchange.agentId })
};
const service = loadTypescriptModule(path.join(root, "lib/wecom/authorization-service.ts"), {
  "@/lib/prisma": { prisma: db },
  "@/lib/wecom/provider-client": providerStub
});
const intents = loadTypescriptModule(path.join(root, "lib/wecom/tenant-binding-intent.ts"), {
  "@/lib/prisma": { prisma: db }
});
const credentials = loadTypescriptModule(path.join(root, "lib/auth/production-credentials.ts"));

async function createIntent(state, enterpriseId, impersonationId) {
  return intents.createWecomTenantBindingIntent({
    state,
    identitySource: "platform_impersonation",
    enterpriseId,
    platformAdminId: platform.id,
    impersonationId
  });
}

async function snapshotBusinessData() {
  return {
    enterpriseCount: await db.enterprise.count({ where: { id: { in: [enterpriseA.id, enterpriseB.id] } } }),
    users: await db.user.findMany({ where: { enterpriseId: enterpriseA.id }, orderBy: { id: "asc" }, select: { id: true, role: true, enabled: true, authVersion: true } }),
    knowledge: await db.knowledgeSource.findUnique({ where: { id: knowledgeA }, select: { enterpriseId: true, name: true, normalizedText: true, lifecycle: true } }),
    customer: await db.customer.findUnique({ where: { id: customerA }, select: { enterpriseId: true, name: true, stage: true, nextAction: true } })
  };
}

async function cleanup() {
  await db.wecomEmployeeBinding.deleteMany({ where: { suiteId } });
  await db.wecomTenantBindingIntent.deleteMany({ where: { suiteId } });
  await db.wecomAuthorizationNotification.deleteMany({ where: { suiteId } });
  await db.wecomAuthorizationAttempt.deleteMany({ where: { suiteId } });
  await db.wecomDataZoneRuntime.deleteMany({ where: { suiteId } });
  await db.wecomAuthorization.deleteMany({ where: { suiteId } });
  await db.knowledgeSource.deleteMany({ where: { id: knowledgeA } });
  await db.customer.deleteMany({ where: { id: customerA } });
  await db.businessPack.deleteMany({ where: { enterpriseId: { in: [enterpriseA.id, enterpriseB.id] } } });
  await db.project.deleteMany({ where: { enterpriseId: { in: [enterpriseA.id, enterpriseB.id] } } });
  await db.user.deleteMany({ where: { enterpriseId: { in: [enterpriseA.id, enterpriseB.id] } } });
  await db.platformImpersonationAudit.deleteMany({ where: { platformAdminId: platform.id } });
  await db.platformImpersonationSession.deleteMany({ where: { platformAdminId: platform.id } });
  await db.platformAdmin.deleteMany({ where: { id: platform.id } });
  await db.enterprise.deleteMany({ where: { id: { in: [enterpriseA.id, enterpriseB.id] } } });
  await db.wecomSuiteCredential.deleteMany({ where: { suiteId } });
}

async function main() {
  await cleanup();
  try {
    const passwordHash = await credentials.hashUserPassword(`Isolated-${suffix}-Password-2026`);
    await db.wecomSuiteCredential.create({ data: { suiteId, suiteTicketCiphertext: "isolated-test-ciphertext", ticketUpdatedAt: new Date() } });
    await db.enterprise.createMany({ data: [enterpriseA, enterpriseB] });
    await db.platformAdmin.create({ data: { ...platform, passwordHash, enabled: true } });
    await db.platformImpersonationSession.createMany({ data: [
      { id: impersonationA, platformAdminId: platform.id, enterpriseId: enterpriseA.id },
      { id: impersonationB, platformAdminId: platform.id, enterpriseId: enterpriseB.id }
    ] });
    await db.user.createMany({ data: [
      { ...adminA, enterpriseId: enterpriseA.id, name: "既有管理员", enabled: true, authVersion: 4 },
      { ...salesA, enterpriseId: enterpriseA.id, name: "既有销售", enabled: true, authVersion: 2 }
    ] });
    await db.project.create({ data: { id: projectA, enterpriseId: enterpriseA.id, name: "既有项目", key: `project-${suffix}` } });
    await db.businessPack.create({ data: {
      id: packA, enterpriseId: enterpriseA.id, projectId: projectA, name: "既有业务包", enabled: false,
      revision: 1, lifecycle: "candidate", configJson: {}, contentHash: crypto.createHash("sha256").update(`pack-${suffix}`).digest("hex")
    } });
    await db.customer.create({ data: {
      id: customerA, enterpriseId: enterpriseA.id, businessPackId: packA, name: "既有客户", contact: "既有联系人", stage: "跟进中",
      coreNeed: "保持不变", obstacle: "保持不变", stakeholderRead: "保持不变", lastCommunication: "保持不变", risk: "保持不变",
      opportunity: "保持不变", nextAction: "继续既有动作"
    } });
    await db.knowledgeSource.create({ data: {
      id: knowledgeA, enterpriseId: enterpriseA.id, projectId: projectA, businessPackId: packA, name: "既有知识",
      type: "manual_text", storageRef: `db://knowledge/${knowledgeA}`, fileSizeBytes: 12, contentHash: crypto.createHash("sha256").update("既有知识内容").digest("hex"),
      normalizedText: "既有知识内容", lifecycle: "imported"
    } });
    const before = await snapshotBusinessData();

    exchange = { corpId: `corp-${suffix}`, corpName: "企微返回名称不得用于选 tenant", permanentCode: `permanent-1-${suffix}`, agentId: "100001", authUserId: `installer-${suffix}`, rawAuthInfo: {} };
    await createIntent("state-bind-a", enterpriseA.id, impersonationA);
    await service.installAuthorization("auth-bind-a", { tenantBindingState: "state-bind-a" });
    let authorization = await db.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId, corpId: exchange.corpId } } });
    assert.equal(authorization.enterpriseId, enterpriseA.id);
    assert.equal(await db.enterprise.count(), 2, "existing-tenant binding must not create another Enterprise");
    assert.equal(await db.wecomEmployeeBinding.count({ where: { suiteId } }), 0, "existing-tenant binding must not guess or create member bindings");

    await createIntent("state-idempotent-a", enterpriseA.id, impersonationA);
    exchange = { ...exchange, permanentCode: `permanent-2-${suffix}`, agentId: "100002" };
    await service.installAuthorization("auth-idempotent-a", { tenantBindingState: "state-idempotent-a" });
    assert.equal(await db.enterprise.count(), 2);
    assert.equal((await db.wecomTenantBindingIntent.findUnique({ where: { stateHash: intents.wecomTenantBindingStateHash("state-idempotent-a") } })).outcome, "idempotent");

    await createIntent("state-conflict-b", enterpriseB.id, impersonationB);
    exchange = { ...exchange, permanentCode: `permanent-conflict-${suffix}` };
    await assert.rejects(service.installAuthorization("auth-conflict-b", { tenantBindingState: "state-conflict-b" }), /WECOM_CORPID_BOUND_TO_OTHER_ENTERPRISE/);
    authorization = await db.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId, corpId: exchange.corpId } } });
    assert.equal(authorization.enterpriseId, enterpriseA.id);
    const conflictAttempt = await db.wecomAuthorizationAttempt.findUnique({ where: { authCodeHash: crypto.createHash("sha256").update("auth-conflict-b").digest("hex") } });
    assert.equal(conflictAttempt.permanentCodeCiphertext, null);
    assert.equal(conflictAttempt.lastErrorCode, "WECOM_CORPID_BOUND_TO_OTHER_ENTERPRISE");

    const exchangesBeforeInvalid = exchangeCalls;
    await assert.rejects(service.installAuthorization("auth-invalid-state", { tenantBindingState: "missing-state" }), /WECOM_TENANT_BINDING_STATE_INVALID/);
    assert.equal(exchangeCalls, exchangesBeforeInvalid);
    await createIntent("state-expired", enterpriseA.id, impersonationA);
    await db.wecomTenantBindingIntent.update({ where: { stateHash: intents.wecomTenantBindingStateHash("state-expired") }, data: { expiresAt: new Date(Date.now() - 1_000) } });
    await assert.rejects(service.installAuthorization("auth-expired-state", { tenantBindingState: "state-expired" }), /WECOM_TENANT_BINDING_STATE_EXPIRED/);
    assert.equal(exchangeCalls, exchangesBeforeInvalid);

    await service.cancelAuthorization(`<xml><SuiteId><![CDATA[${suiteId}]]></SuiteId><InfoType><![CDATA[cancel_auth]]></InfoType><TimeStamp>${Math.floor(Date.now() / 1000)}</TimeStamp><AuthCorpId><![CDATA[${exchange.corpId}]]></AuthCorpId></xml>`);
    assert.equal((await db.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId, corpId: exchange.corpId } } })).authorizationStatus, "cancelled");
    // Provider timestamps have one-second precision; prove this new grant is later.
    await new Promise(resolve => setTimeout(resolve, 1100));
    await createIntent("state-reauthorize-a", enterpriseA.id, impersonationA);
    exchange = { ...exchange, permanentCode: `permanent-reauth-${suffix}`, agentId: "100003" };
    await service.installAuthorization("auth-reauthorize-a", { tenantBindingState: "state-reauthorize-a" });
    authorization = await db.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId, corpId: exchange.corpId } } });
    assert.equal(authorization.authorizationStatus, "active");
    assert.equal(authorization.enterpriseId, enterpriseA.id);
    assert.equal(await db.enterprise.count(), 2);

    assert.deepEqual(await snapshotBusinessData(), before, "existing members, roles, knowledge and customers must remain unchanged");
    assert.equal(await db.wecomAuthorization.count({ where: { enterpriseId: enterpriseB.id } }), 0, "other tenant must not gain the authorization");
    console.log(JSON.stringify({
      status: "WECOM_EXISTING_TENANT_BINDING_DATABASE_PASS",
      existingTenantBinding: "PASS",
      noDuplicateEnterprise: "PASS",
      reauthorizationIdempotent: "PASS",
      corpIdConflictProtection: "PASS",
      invalidAndExpiredState: "PASS",
      cancelAndReauthorize: "PASS",
      memberKnowledgeCustomerPermissionsPreserved: "PASS",
      tenantIsolation: "PASS",
      realWecomE2E: "NOT_RUN"
    }, null, 2));
  } finally {
    await cleanup();
    await db.$disconnect();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
