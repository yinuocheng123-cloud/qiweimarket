const assert = require("node:assert/strict");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

assert.notEqual(process.env.NODE_ENV, "production", "Round 2 UI fixtures are forbidden in production");
const target = new URL(process.env.DATABASE_URL || "");
assert.equal(target.hostname, "127.0.0.1");
assert.equal(target.port, "55446");
assert.equal(target.pathname, "/marketclaw_ui_v126");

const prisma = new PrismaClient();
const credentials = loadTypescriptModule(path.join(__dirname, "..", "lib/auth/production-credentials.ts"));
const password = "MarketClaw-Admin-2026!";

const enterprises = [
  {
    id: "ui-v126-enterprise",
    name: "木作经营示范企业",
    enterpriseType: "formal",
    enterpriseStatus: "active",
    sourceType: "platform_created",
    serviceDurationDays: 365,
    activatedAt: new Date("2026-01-08T00:00:00.000Z"),
    expireAt: new Date("2027-01-08T00:00:00.000Z"),
    packId: "ui-v126-business-pack",
    packName: "整木行业 BusinessPack 1.0"
  },
  {
    id: "ui-r2-trial-enterprise",
    name: "青屿整装试用企业",
    enterpriseType: "trial",
    enterpriseStatus: "active",
    sourceType: "sales_entered",
    serviceDurationDays: 30,
    activatedAt: new Date("2026-09-10T00:00:00.000Z"),
    expireAt: new Date("2026-10-10T00:00:00.000Z"),
    packId: "ui-r2-trial-pack",
    packName: "整木行业 BusinessPack 1.0"
  },
  {
    id: "ui-r2-disabled-enterprise",
    name: "澄境家居",
    enterpriseType: "formal",
    enterpriseStatus: "disabled",
    sourceType: "channel_partner",
    serviceDurationDays: 365,
    activatedAt: new Date("2026-03-18T00:00:00.000Z"),
    expireAt: new Date("2027-03-18T00:00:00.000Z"),
    packId: "ui-r2-disabled-pack",
    packName: "整木行业 BusinessPack 1.0"
  },
  {
    id: "ui-r2-archived-enterprise",
    name: "内部演示企业",
    enterpriseType: "internal",
    enterpriseStatus: "archived",
    sourceType: "internal_test",
    serviceDurationDays: 90,
    activatedAt: new Date("2025-11-01T00:00:00.000Z"),
    expireAt: new Date("2026-01-30T00:00:00.000Z"),
    packId: "ui-r2-archived-pack",
    packName: "整木行业 BusinessPack 1.0"
  }
];

async function main() {
  const passwordHash = await credentials.hashUserPassword(password);
  await prisma.platformAdmin.upsert({
    where: { email: "platform-acceptance@marketclaw.local" },
    update: { name: "平台验收管理员", enabled: true, passwordHash },
    create: { id: "ui-r2-platform-admin", name: "平台验收管理员", email: "platform-acceptance@marketclaw.local", enabled: true, passwordHash }
  });

  for (const enterprise of enterprises) {
    await prisma.enterprise.upsert({
      where: { id: enterprise.id },
      update: {
        name: enterprise.name,
        enterpriseType: enterprise.enterpriseType,
        enterpriseStatus: enterprise.enterpriseStatus,
        sourceType: enterprise.sourceType,
        serviceDurationDays: enterprise.serviceDurationDays,
        activatedAt: enterprise.activatedAt,
        expireAt: enterprise.expireAt
      },
      create: {
        id: enterprise.id,
        name: enterprise.name,
        enterpriseType: enterprise.enterpriseType,
        enterpriseStatus: enterprise.enterpriseStatus,
        sourceType: enterprise.sourceType,
        serviceDurationDays: enterprise.serviceDurationDays,
        activatedAt: enterprise.activatedAt,
        expireAt: enterprise.expireAt
      }
    });
    await prisma.businessPack.upsert({
      where: { id: enterprise.packId },
      update: { name: enterprise.packName, enabled: true },
      create: { id: enterprise.packId, enterpriseId: enterprise.id, name: enterprise.packName, enabled: true }
    });
    await prisma.user.upsert({
      where: { email: `admin-${enterprise.id}@marketclaw.local` },
      update: { enterpriseId: enterprise.id, name: `${enterprise.name}管理员`, role: "admin", enabled: true, passwordHash },
      create: { id: `admin-${enterprise.id}`, enterpriseId: enterprise.id, name: `${enterprise.name}管理员`, email: `admin-${enterprise.id}@marketclaw.local`, role: "admin", enabled: true, passwordHash }
    });
  }

  await prisma.user.upsert({
    where: { email: "admin-acceptance@marketclaw.local" },
    update: { enterpriseId: "ui-v126-enterprise", name: "企业验收管理员", role: "admin", enabled: true, passwordHash },
    create: { id: "ui-r2-enterprise-admin", enterpriseId: "ui-v126-enterprise", name: "企业验收管理员", email: "admin-acceptance@marketclaw.local", role: "admin", enabled: true, passwordHash }
  });

  console.log(JSON.stringify({
    status: "UI_PRODUCTIZATION_ROUND2_FIXTURE_READY",
    platformAccount: "platform-acceptance@marketclaw.local",
    enterpriseAdminAccount: "admin-acceptance@marketclaw.local",
    enterpriseCount: await prisma.enterprise.count({ where: { id: { in: enterprises.map(item => item.id) } } })
  }));
}

main().finally(() => prisma.$disconnect()).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
