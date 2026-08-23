const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "scripts", "http-loop-acceptance.js"), "utf8");
const actionLogFormSource = fs.readFileSync(path.join(root, "components", "action-log-form.tsx"), "utf8");
const seedSource = fs.readFileSync(path.join(root, "prisma", "seed.js"), "utf8");
const authResetSource = fs.readFileSync(path.join(root, "scripts", "reset-test-auth-identities.js"), "utf8");
const cnasFixtureLoaderSource = fs.readFileSync(path.join(root, "prisma", "cnas-test-fixtures.js"), "utf8");
const salesFixtureLoaderSource = fs.readFileSync(path.join(root, "prisma", "sales-test-fixtures.js"), "utf8");
const businessPackLoaderSource = fs.readFileSync(path.join(root, "lib", "business-pack-loader.js"), "utf8");
const cnasPayload = require("../lib/cnas/cnas-business-assets");
const salesPayload = require("../lib/sales/sales-business-assets");
const { loadBusinessPack } = require("../lib/business-pack-loader");
const { loadCnasTestFixtures } = require("../prisma/cnas-test-fixtures");
const { loadSalesTestFixtures } = require("../prisma/sales-test-fixtures");
const fixtureId = "test-cnas-sales-http-loop";
const prisma = new PrismaClient();
let isolatedFixturesCreated = false;

async function prepareIsolatedFixtures() {
  const targetIds = [cnasPayload.businessPackId, salesPayload.businessPackId];
  const existingTargets = await prisma.businessPack.count({ where: { id: { in: targetIds } } });
  const existingEnterprise = await prisma.enterprise.findUnique({ where: { id: cnasPayload.enterpriseId } });
  if (existingTargets || existingEnterprise) return;

  await prisma.enterprise.create({ data: { id: cnasPayload.enterpriseId, name: "Fixture Isolation Acceptance Enterprise" } });
  isolatedFixturesCreated = true;
  await loadBusinessPack(prisma, cnasPayload);
  const originalAuthMode = process.env.AUTH_MODE;
  process.env.AUTH_MODE = "test";
  try {
    await loadCnasTestFixtures(prisma);
    await loadSalesTestFixtures(prisma);
  } finally {
    if (originalAuthMode === undefined) delete process.env.AUTH_MODE;
    else process.env.AUTH_MODE = originalAuthMode;
  }
}

async function cleanupIsolatedFixtures() {
  if (!isolatedFixturesCreated) return;
  const businessPackIds = [cnasPayload.businessPackId, salesPayload.businessPackId];
  await prisma.$transaction([
    prisma.battleRecord.deleteMany({ where: { businessPackId: { in: businessPackIds } } }),
    prisma.customer.deleteMany({ where: { businessPackId: { in: businessPackIds } } }),
    prisma.arsenalItem.deleteMany({ where: { businessPackId: { in: businessPackIds } } }),
    prisma.replyPhrase.deleteMany({ where: { businessPackId: { in: businessPackIds } } }),
    prisma.businessPack.deleteMany({ where: { id: { in: businessPackIds } } }),
    prisma.enterprise.deleteMany({ where: { id: cnasPayload.enterpriseId } })
  ]);
  const residual = await prisma.businessPack.count({ where: { id: { in: businessPackIds } } })
    + await prisma.customer.count({ where: { businessPackId: { in: businessPackIds } } })
    + await prisma.arsenalItem.count({ where: { businessPackId: { in: businessPackIds } } })
    + await prisma.replyPhrase.count({ where: { businessPackId: { in: businessPackIds } } })
    + await prisma.enterprise.count({ where: { id: cnasPayload.enterpriseId } });
  assert.equal(residual, 0, "fixture-isolation acceptance data was not fully cleaned");
  console.log(`FIXTURE_ISOLATION_RESIDUAL=${residual}`);
}

async function main() {
  await prepareIsolatedFixtures();
  assert.match(source, /fixtureCustomerId\s*=\s*"test-cnas-sales-http-loop"/);
  assert.match(source, /initial\.customers\.find\(item=>item\.id===fixtureCustomerId\)/);
  assert.doesNotMatch(source, /const customer=initial\.customers\[0\]/);
  assert.match(source, /lead001Unchanged:true/);
  assert.doesNotMatch(actionLogFormSource, /customerId:\s*"lead-001"/);
  assert.match(seedSource, /loadCnasTestFixtures\(prisma\)/, "local reseed must restore persistent CNAS test fixtures");
  assert.match(seedSource, /loadSalesTestFixtures\(prisma\)/, "local reseed must restore persistent Sales test fixtures");
  assert.match(seedSource, /assertLocalTestFixtureTarget\(\)/, "seed must reject production and non-local database targets");
  assert.match(seedSource, /NODE_ENV !== "production"/, "production seed must not automatically load CNAS test fixtures");
  assert.match(authResetSource, /assertLocalTestFixtureTarget\(\)/, "test identity reset must reject production and non-local database targets");
  assert.match(cnasFixtureLoaderSource, /CNAS test fixtures are forbidden in production/);
  assert.match(salesFixtureLoaderSource, /assertLocalTestFixtureTarget\(\)/, "Sales fixtures must use the local-only target guard");
  assert.equal(cnasPayload.customers.some(item => item.id === "lead-002"), false, "production CNAS customer payload must exclude lead-002");
  assert.equal(cnasPayload.testCustomers.some(item => item.id === "lead-002"), true, "test fixture payload must include lead-002");
  assert.match(businessPackLoaderSource, /for \(const customer of payload\.customers\)/, "production loader must only load the production customer collection");
  const fixtureCustomerCount = await prisma.customer.count({ where: { id: fixtureId } });
  const fixtureRecordCount = await prisma.battleRecord.count({ where: { customerId: fixtureId } });
  const [persistentTestCustomer, salesPack, salesCustomers, salesAssets] = await Promise.all([
    prisma.customer.findUnique({ where: { id: "lead-002" } }),
    prisma.businessPack.findUnique({ where: { id: salesPayload.businessPackId } }),
    prisma.customer.findMany({ where: { businessPackId: salesPayload.businessPackId }, orderBy: { id: "asc" } }),
    prisma.arsenalItem.findMany({ where: { businessPackId: salesPayload.businessPackId }, orderBy: { id: "asc" } })
  ]);
  assert.equal(fixtureCustomerCount, 0, "dedicated fixture customer must be cleaned after acceptance");
  assert.equal(fixtureRecordCount, 0, "dedicated fixture action logs must be cleaned after acceptance");
  assert.ok(persistentTestCustomer?.name.startsWith("测试客户B｜"), "persistent manual-acceptance customer must be clearly marked as test data");
  assert.equal(persistentTestCustomer.businessPackId, "bp-cnas-sample");
  assert.ok(salesPack?.name.includes("本地测试"));
  assert.deepEqual(salesCustomers.map(item => item.id).filter(id => id.startsWith("sales-lead-")), salesPayload.customers.map(item => item.id).sort());
  assert.deepEqual(salesAssets.map(item => item.id), salesPayload.documents.map(item => item.id).sort());
  assert.equal(JSON.stringify({ salesPack, salesCustomers, salesAssets }).match(/CNAS|CMA|检测|认证|实验室|资质|能力范围|评审|校准|拿证/g), null, "Sales fixture must not contain CNAS vocabulary");
  console.log(JSON.stringify({ status: "PASS", fixtureId, fixtureCustomerCount, fixtureRecordCount, persistentFixtureId: persistentTestCustomer.id, persistentFixtureBusinessPackId: persistentTestCustomer.businessPackId, salesBusinessPackId: salesPack.id, salesFixtureCustomerIds: salesCustomers.map(item => item.id), salesFixtureAssetIds: salesAssets.map(item => item.id), productionAutoFixtureBlocked: true, productionSeedBlocked: true, productionTestIdentityResetBlocked: true, productionBusinessPackPayloadExcludesLead002: true, salesFixtureLocalOnly: true, lead001WritePathRemoved: true, unusedActionLogFormHardcodeRemoved: true }));
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  try {
    await cleanupIsolatedFixtures();
  } finally {
    await prisma.$disconnect();
  }
});
