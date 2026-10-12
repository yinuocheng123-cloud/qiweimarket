const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");

test("keeps the existing-tenant authorization entry server-derived and additive", () => {
  const schema = read("prisma/schema.prisma");
  const migration = read("prisma/migrations/20261009190000_wecom_existing_tenant_binding/migration.sql");
  const connect = read("app/api/admin/wecom/connect/route.ts");
  const callback = read("app/api/wecom/install/callback/route.ts");
  const authorization = read("lib/wecom/authorization-service.ts");
  const page = read("app/admin/wecom-toolbar/page.tsx") + read("components/admin/wecom-toolbar-configuration.tsx");

  assert.match(schema, /model WecomTenantBindingIntent/);
  assert.match(schema, /claimedAuthCodeHash\s+String\?\s+@unique/);
  assert.match(schema, /platformAdminId\s+String/);
  assert.match(schema, /impersonationId\s+String/);
  assert.doesNotMatch(migration, /\b(?:DROP|TRUNCATE|DELETE FROM|UPDATE\s+"(?:Enterprise|User|WecomAuthorization))\b/i);
  assert.match(connect, /requirePlatformImpersonationIdentity\(\)/);
  assert.match(connect, /createWecomTenantBindingIntent\(\{ state, \.\.\.identity \}\)/);
  assert.match(connect, /createWecomBrowserState\("tenant_install"\)/);
  assert.doesNotMatch(connect, /searchParams\.get\([^)]*(?:tenant|enterprise|corp)/i);
  assert.match(callback, /tenantBindingState: state/);
  assert.match(authorization, /authorization\.enterpriseId !== bindingIntent\.enterpriseId/);
  assert.match(authorization, /WECOM_CORPID_BOUND_TO_OTHER_ENTERPRISE/);
  assert.match(authorization, /!bindingIntent && attempt\.authUserId/);
  assert.match(page, /CorpID/);
  assert.match(page, /已绑定成员/);
  assert.match(page, /权限状态/);
  assert.match(page, /最近授权或同步/);
  assert.doesNotMatch(page, /permanentCode|suiteSecret|accessToken/i);
});

test("binding intents are expiring, one-time, and fixed to the impersonated tenant", async () => {
  process.env.WECOM_SUITE_ID = "suite-existing-tenant-test";
  const records = new Map();
  const prisma = {
    wecomTenantBindingIntent: {
      create: async ({ data }) => {
        const value = { ...data, claimedAuthCodeHash: null, claimedAt: null, consumedAt: null, outcome: null };
        records.set(value.stateHash, value);
        return value;
      },
      findUnique: async ({ where }) => records.get(where.stateHash) || null,
      findUniqueOrThrow: async ({ where }) => {
        const value = records.get(where.stateHash);
        if (!value) throw new Error("missing");
        return value;
      },
      updateMany: async ({ where, data }) => {
        const value = records.get(where.stateHash);
        if (!value || (where.consumedAt === null && value.consumedAt !== null)
          || (where.claimedAuthCodeHash === null && value.claimedAuthCodeHash !== null)
          || (where.expiresAt?.gt && value.expiresAt <= where.expiresAt.gt)) return { count: 0 };
        Object.assign(value, data);
        return { count: 1 };
      }
    }
  };
  const intents = loadTypescriptModule(path.join(root, "lib/wecom/tenant-binding-intent.ts"), {
    "@/lib/prisma": { prisma },
    "@/lib/wecom/configuration": { configuredSuiteId: () => process.env.WECOM_SUITE_ID }
  });
  const now = new Date("2026-10-09T10:00:00.000Z");
  await assert.rejects(intents.createWecomTenantBindingIntent({
    state: "invalid-context", identitySource: "enterprise", enterpriseId: "tenant-a"
  }, now), /PLATFORM_CONTEXT_REQUIRED/);
  const created = await intents.createWecomTenantBindingIntent({
    state: "targeted-state-a",
    identitySource: "platform_impersonation",
    enterpriseId: "tenant-a",
    platformAdminId: "platform-a",
    impersonationId: "impersonation-a"
  }, now);
  assert.equal(created.enterpriseId, "tenant-a");
  assert.equal(created.platformAdminId, "platform-a");
  const claimed = await intents.claimWecomTenantBindingIntent("targeted-state-a", "auth-hash-a", new Date(now.getTime() + 1_000));
  assert.equal(claimed.claimedAuthCodeHash, "auth-hash-a");
  assert.equal((await intents.claimWecomTenantBindingIntent("targeted-state-a", "auth-hash-a", new Date(now.getTime() + 700_000))).enterpriseId, "tenant-a");
  await assert.rejects(intents.claimWecomTenantBindingIntent("targeted-state-a", "different-auth-hash", new Date(now.getTime() + 2_000)), /STATE_USED/);

  await intents.createWecomTenantBindingIntent({
    state: "expired-state",
    identitySource: "platform_impersonation",
    enterpriseId: "tenant-b",
    platformAdminId: "platform-a",
    impersonationId: "impersonation-b"
  }, now);
  await assert.rejects(intents.claimWecomTenantBindingIntent("expired-state", "expired-auth", new Date(now.getTime() + 700_000)), /STATE_EXPIRED/);
});
