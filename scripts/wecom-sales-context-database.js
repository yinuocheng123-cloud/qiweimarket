// Isolated real database test; official contact verification is a synthetic boundary stub.
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { loadTypescriptModule } = require('./typescript-module-loader');
const target = new URL(process.env.DATABASE_URL || '');
assert.equal(target.hostname, '127.0.0.1'); assert.equal(target.port, '55441'); assert.equal(target.pathname, '/sales_p0');
const db = new PrismaClient();
const prefix = `context-${randomUUID()}`;
const suiteId = prefix;
const { externalCustomerContext } = loadTypescriptModule(path.join(__dirname, '../lib/sales/customer-context.ts'), {
  '@/lib/prisma': { prisma: db }, '@/lib/wecom/configuration': { configuredSuiteId: () => suiteId },
  '@/lib/wecom/provider-client': { getVerifiedExternalContact: async () => ({ name: '同名客户' }) },
  '@/lib/battle-store': { resolveOrCreateDefaultBusinessPackId: async id => `${id}-pack` }
});
const store = loadTypescriptModule(path.join(__dirname, '../lib/sales/followup-store.ts'), { '@/lib/prisma': { prisma: db } });
async function main() {
  await db.wecomSuiteCredential.create({ data: { suiteId, suiteTicketCiphertext: 'synthetic-unused', ticketUpdatedAt: new Date() } });
  const actors = [];
  for (const suffix of ['a', 'b']) {
    const enterpriseId = `${prefix}-${suffix}`, userId = `${enterpriseId}-user`;
    await db.enterprise.create({ data: { id: enterpriseId, name: '隔离测试企业' } });
    await db.businessPack.create({ data: { id: `${enterpriseId}-pack`, enterpriseId, name: '测试资料' } });
    await db.user.create({ data: { id: userId, enterpriseId, name: '本地员工', email: `${userId}@example.invalid`, role: 'sales' } });
    await db.wecomAuthorization.create({ data: { suiteId, corpId: enterpriseId, enterpriseId, permanentCodeCiphertext: 'synthetic-unused', authorizationStatus: 'active', authorizedAt: new Date() } });
    await db.wecomEmployeeBinding.create({ data: { suiteId, corpId: enterpriseId, enterpriseId, wecomUserId: userId, userId } });
    actors.push({ enterpriseId, userId, userName: '本地员工' });
  }
  const [a, b] = actors;
  assert.equal((await externalCustomerContext(a, 'external-a')).status, 'NEW_CUSTOMER');
  assert.equal(await db.customer.count({ where: { enterpriseId: a.enterpriseId } }), 0);
  const created = await Promise.all(Array.from({ length: 6 }, () => externalCustomerContext(a, 'external-a', true)));
  assert.equal(new Set(created.map(c => c.customerId)).size, 1);
  const id = created[0].customerId;
  const row = await db.customer.findUniqueOrThrow({ where: { id } });
  assert.equal(row.source, 'wecom'); assert.equal(row.createdByUserId, a.userId); assert.ok(row.createdAt);
  console.log('PASS explicit creation, real DB concurrent dedup and provenance');
  assert.equal((await externalCustomerContext(a, 'external-b')).status, 'NEW_CUSTOMER');
  const other = await externalCustomerContext(b, 'external-a', true);
  assert.notEqual(other.customerId, id);
  await assert.rejects(store.followupHistory(b, id));
  await assert.rejects(db.customer.update({ where: { id }, data: { createdByUserId: b.userId } }));
  console.log('PASS same name and same external ID never merge tenants; cross-tenant creator FK rejected');
  const record = await db.battleRecord.create({ data: { businessPackId: row.businessPackId, customerId: id, operator: '历史员工', originalCommunication: '原有历史沟通', actionTaken: '电话跟进', nextAction: '核实需求', analysisJson: '{}', finalReply: '', arsenalIdsJson: '[]' } });
  assert.equal((await store.followupHistory(a, id)).previousRecords[0].id, record.id);
  assert.equal((await store.followupHistory(b, other.customerId)).previousRecords.length, 0);
  console.log('PASS existing history loads only for mapped customer');
  await assert.rejects(db.$transaction(async tx => {
    await tx.$executeRawUnsafe('ALTER TABLE "Customer" DROP CONSTRAINT "Customer_createdByUserId_enterpriseId_fkey", DROP COLUMN "source", DROP COLUMN "createdAt", DROP COLUMN "createdByUserId"');
    const old = await tx.$queryRawUnsafe('SELECT id, name FROM "Customer" WHERE id = $1', id);
    assert.equal(old[0].name, '同名客户');
    throw new Error('ROLLBACK_PROBE');
  }), /ROLLBACK_PROBE/);
  assert.equal((await db.customer.findUniqueOrThrow({ where: { id } })).createdByUserId, a.userId);
  console.log('PASS additive DDL rollback probe preserves existing customer/history and restores provenance');
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
