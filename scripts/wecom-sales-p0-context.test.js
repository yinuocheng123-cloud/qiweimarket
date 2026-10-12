const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");
const bindings = [{ enterpriseId: "tenant-a", corpId: "corp-a", wecomUserId: "member-a", authorization: { authorizationStatus: "active", cancelledAt: null } }];
const rows = new Map(); let providerCalls = 0; let createCalls = 0;
const prisma = {
  $transaction: async callback => callback(prisma),
  wecomEmployeeBinding: { findMany: async ({ where }) => { assert.equal(where.enterpriseId, "tenant-a"); assert.equal(where.userId, "user-a"); assert.equal(where.suiteId, "suite-a"); return bindings; } },
  stageOption: { findFirst: async ({ where }) => { assert.equal(where.enterpriseId, "tenant-a"); assert.equal(where.enabled, true); return { id: "stage-a", value: "recognize" }; } },
  customer: { findUnique: async ({ where }) => { assert.equal(where.enterpriseId_wecomExternalUserId.enterpriseId, "tenant-a"); return rows.get(where.enterpriseId_wecomExternalUserId.wecomExternalUserId) || null; },
    upsert: async ({ where, create, update }) => { assert.deepEqual(update, {}); assert.equal(create.enterpriseId, "tenant-a"); assert.equal(create.businessPackId, "pack-a"); assert.equal(create.currentStageId, "stage-a"); assert.equal(create.stage, "recognize"); assert.equal(create.name, "官方客户名称"); assert.equal(create.source, "wecom"); assert.equal(create.createdByUserId, "user-a"); assert.ok(create.createdAt instanceof Date); createCalls++; const row = { ...create, id: "customer-a", businessPack: { enabled: true } }; rows.set(where.enterpriseId_wecomExternalUserId.wecomExternalUserId, row); return row; } }
};
const { externalCustomerContext } = loadTypescriptModule(path.join(__dirname, "../lib/sales/customer-context.ts"), {
  "@/lib/prisma": { prisma }, "@/lib/wecom/configuration": { configuredSuiteId: () => "suite-a" },
  "@/lib/wecom/provider-client": { getVerifiedExternalContact: async (corp, member, external) => { assert.equal(corp, "corp-a"); assert.equal(member, "member-a"); providerCalls++; if (external === "foreign") throw new Error("provider refuses foreign contact"); return { name: "官方客户名称" }; } },
  "@/lib/battle-store": { resolveOrCreateDefaultBusinessPackId: async (tenant, tx) => { assert.equal(tenant, "tenant-a"); assert.equal(tx, prisma); return "pack-a"; } }
});
const actor = { userId: "user-a", enterpriseId: "tenant-a" };
test("new contact discovery is read-only; only explicit create persists verified name", async () => {
  assert.equal((await externalCustomerContext(actor, "external-a")).status, "NEW_CUSTOMER"); assert.equal(createCalls, 0);
  assert.equal((await externalCustomerContext(actor, "external-a", true)).customerId, "customer-a");
  assert.equal((await externalCustomerContext(actor, "external-a")).status, "MATCHED"); assert.equal(createCalls, 1);
});
test("invalid identifier, foreign contact and inactive authorization fail closed", async () => {
  await assert.rejects(externalCustomerContext(actor, "../invalid"));
  await assert.rejects(externalCustomerContext(actor, "foreign", true)); assert.equal(createCalls, 1);
  bindings[0].authorization.authorizationStatus = "cancelled"; const count = providerCalls;
  await assert.rejects(externalCustomerContext(actor, "external-a"), error => error.code === "AUTH_INVALID"); assert.equal(providerCalls, count);
  bindings[0].authorization.authorizationStatus = "active";
});
test("missing or ambiguous employee binding never uses browser enterprise identity", async () => {
  const binding = bindings.pop(); await assert.rejects(externalCustomerContext(actor, "external-a"), error => error.code === "MEMBER_FORBIDDEN");
  bindings.push(binding, binding); await assert.rejects(externalCustomerContext(actor, "external-a"), error => error.code === "MEMBER_FORBIDDEN"); bindings.pop();
});
test("same display name never selects a different external ID; disabled pack rejects mapping", async () => {
  const context = await externalCustomerContext(actor, "external-b");
  assert.equal(context.status, "NEW_CUSTOMER"); assert.equal(context.customerId, "");
  const a = rows.get("external-a"); a.businessPack.enabled = false;
  await assert.rejects(externalCustomerContext(actor, "external-a"), error => error.code === "MEMBER_FORBIDDEN");
  a.businessPack.enabled = true;
  assert.equal((await externalCustomerContext(actor, "external-a", true)).customerId, "customer-a");
  assert.equal(createCalls, 1);
});
