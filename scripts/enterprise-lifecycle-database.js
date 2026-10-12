const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

assert.notEqual(process.env.NODE_ENV, "production", "Lifecycle database acceptance is forbidden in production");
if (!process.env.DATABASE_URL?.includes("127.0.0.1")) throw new Error("Lifecycle database acceptance requires an explicit loopback database");

const root = path.resolve(__dirname, "..");
const prisma = new PrismaClient();
const suffix = crypto.randomBytes(6).toString("hex");
const ids = {
  enterprise: `lifecycle-${suffix}`,
  sentinel: `lifecycle-sentinel-${suffix}`,
  user: `lifecycle-user-${suffix}`,
  pack: `lifecycle-pack-${suffix}`,
  platform: `lifecycle-platform-${suffix}`,
  impersonation: `lifecycle-impersonation-${suffix}`
};

async function cleanup() {
  await prisma.platformImpersonationSession.deleteMany({ where: { id: ids.impersonation } });
  await prisma.user.deleteMany({ where: { id: ids.user } });
  await prisma.businessPack.deleteMany({ where: { id: ids.pack } });
  await prisma.enterprise.deleteMany({ where: { id: { in: [ids.enterprise, ids.sentinel] } } });
  await prisma.platformAdmin.deleteMany({ where: { id: ids.platform } });
}

async function main() {
  await cleanup();
  const credentials = loadTypescriptModule(path.join(root, "lib/auth/production-credentials.ts"));
  const lifecycle = loadTypescriptModule(path.join(root, "lib/platform/enterprise-lifecycle.ts"), {
    "@/lib/prisma": { prisma }
  });
  try {
    const activatedAt = new Date();
    const enterprise = await prisma.enterprise.create({ data: { id: ids.enterprise, name: "生命周期验收企业", activatedAt, expireAt: new Date(activatedAt.getTime() + 365 * 86_400_000) } });
    const sentinelActivatedAt = new Date();
    await prisma.enterprise.create({ data: { id: ids.sentinel, name: "隔离哨兵企业", enterpriseType: "test", sourceType: "internal_test", activatedAt: sentinelActivatedAt, expireAt: new Date(sentinelActivatedAt.getTime() + 365 * 86_400_000) } });
    await prisma.user.create({ data: { id: ids.user, enterpriseId: ids.enterprise, name: "企业管理员", email: `${ids.user}@example.invalid`, role: "admin" } });
    await prisma.businessPack.create({ data: { id: ids.pack, enterpriseId: ids.enterprise, name: "验收 BusinessPack", enabled: true } });
    await prisma.platformAdmin.create({ data: { id: ids.platform, name: "平台管理员", email: `${ids.platform}@example.invalid`, passwordHash: await credentials.hashUserPassword("Lifecycle-Only-Password-2026") } });
    await prisma.platformImpersonationSession.create({ data: { id: ids.impersonation, platformAdminId: ids.platform, enterpriseId: ids.enterprise } });

    assert.equal(enterprise.enterpriseType, "formal");
    assert.equal(enterprise.enterpriseStatus, "active");
    assert.equal(enterprise.serviceDurationDays, 365);
    assert.equal(enterprise.sourceType, "platform_created");
    assert.equal(enterprise.expireAt.getTime() - enterprise.activatedAt.getTime(), 365 * 86_400_000);

    const updated = await lifecycle.updateEnterpriseLifecycle({
      enterpriseId: ids.enterprise,
      action: "update_profile",
      enterpriseName: "生命周期验收企业（已改名）",
      enterpriseType: "trial",
      sourceType: "sales_entered",
      serviceDurationDays: 90
    });
    assert.equal(updated.enterpriseType, "trial");
    assert.equal(updated.name, "生命周期验收企业（已改名）");
    assert.equal(updated.serviceDurationDays, 90);
    const afterProfile = await prisma.enterprise.findUniqueOrThrow({ where: { id: ids.enterprise } });
    assert.equal(afterProfile.expireAt.getTime() - afterProfile.activatedAt.getTime(), 90 * 86_400_000);
    assert.equal(afterProfile.name, "生命周期验收企业（已改名）");

    await lifecycle.updateEnterpriseLifecycle({ enterpriseId: ids.enterprise, action: "disable" });
    assert.equal((await prisma.enterprise.findUniqueOrThrow({ where: { id: ids.enterprise } })).enterpriseStatus, "disabled");
    assert.ok((await prisma.platformImpersonationSession.findUniqueOrThrow({ where: { id: ids.impersonation } })).endedAt);
    assert.equal(await prisma.user.count({ where: { enterpriseId: ids.enterprise } }), 1);
    assert.equal(await prisma.businessPack.count({ where: { enterpriseId: ids.enterprise } }), 1);

    await lifecycle.updateEnterpriseLifecycle({ enterpriseId: ids.enterprise, action: "restore" });
    assert.equal((await prisma.enterprise.findUniqueOrThrow({ where: { id: ids.enterprise } })).enterpriseStatus, "active");
    await lifecycle.updateEnterpriseLifecycle({ enterpriseId: ids.enterprise, action: "archive" });
    await lifecycle.updateEnterpriseLifecycle({ enterpriseId: ids.enterprise, action: "request_delete" });
    const archived = await prisma.enterprise.findUniqueOrThrow({ where: { id: ids.enterprise } });
    assert.equal(archived.enterpriseStatus, "archived");
    assert.ok(archived.deletionRequestedAt);
    assert.equal(await prisma.user.count({ where: { enterpriseId: ids.enterprise } }), 1);
    assert.equal(await prisma.businessPack.count({ where: { enterpriseId: ids.enterprise } }), 1);

    await assert.rejects(prisma.enterprise.update({ where: { id: ids.enterprise }, data: { enterpriseStatus: "unknown" } }));
    await assert.rejects(prisma.enterprise.update({ where: { id: ids.enterprise }, data: { serviceDurationDays: 0 } }));
    const sentinel = await prisma.enterprise.findUniqueOrThrow({ where: { id: ids.sentinel } });
    assert.equal(sentinel.enterpriseStatus, "active");
    assert.equal(sentinel.enterpriseType, "test");

    console.log(JSON.stringify({
      status: "ENTERPRISE_LIFECYCLE_DATABASE_PASS",
      defaults: "formal/active/365/platform_created",
      expiryRecalculation: "PASS",
      disableClosedImpersonation: true,
      restore: "PASS",
      archiveAndDeleteProtection: "PASS_NO_DATA_DELETED",
      tenantSentinel: "PASS"
    }));
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
