const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCipheriv, randomBytes } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { TARGET, PRODUCTION, digest, officialProof, repair, rollback } = require('./repair-yunmubao-agentid.cjs');
const url = new URL(process.env.DATABASE_URL || 'postgresql://invalid/');
assert.equal(url.hostname, '127.0.0.1', 'ISOLATED_DATABASE_ONLY');
assert.equal(url.pathname, '/wecom_agentid_maintenance_test', 'ISOLATED_DATABASE_ONLY');
assert.ok(['5432', '55447'].includes(url.port), 'ISOLATED_DATABASE_ONLY');
const p = new PrismaClient();
const key = { suiteId: TARGET.suiteId, corpId: TARGET.corpId };
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'marketclaw-agentid-test-'));
const encryptionKey = randomBytes(32);
const env = { WECOM_SUITE_ID: TARGET.suiteId, WECOM_SUITE_SECRET: 'SYNTHETIC_SUITE_SECRET', WECOM_CREDENTIAL_ENCRYPTION_KEY: encryptionKey.toString('base64') };
function encrypted(text) { const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', encryptionKey, iv); const b = Buffer.concat([c.update(text), c.final()]); return ['v1', iv.toString('base64url'), b.toString('base64url'), c.getAuthTag().toString('base64url')].join('.'); }
const permanent = encrypted('SYNTHETIC_PERMANENT_CODE');
function mock(override = {}) {
  return async (address, options) => {
    assert.ok(address.startsWith('https://qyapi.weixin.qq.com/cgi-bin/service/'));
    assert.equal(options.method, 'POST');
    if (address.includes('get_suite_token')) return { ok: true, status: 200, json: async () => ({ suite_access_token: 'SYNTHETIC_TOKEN' }) };
    assert.equal(JSON.parse(options.body).auth_corpid, TARGET.corpId);
    return { ok: true, status: 200, json: async () => ({ errcode: 0, auth_corp_info: { corpid: TARGET.corpId, corp_name: TARGET.enterpriseName }, auth_info: { agent: [{ agentid: 7654321, name: 'MarketClaw', privilege: { allow_user: [TARGET.memberId] } }] }, ...override }) };
  };
}
const proof = () => officialProof(p, { env, fetcher: mock() });
const receipt = pr => ({ version: 1, target: digest(TARGET), authorizationDigest: pr.authorizationDigest, productionCommit: PRODUCTION.commit, productionImage: PRODUCTION.image, restoreVerified: true, offHostVerified: true, databaseSha256: 'a'.repeat(64), createdAt: Date.now() });
async function all() {
  const result = {};
  for (const n of Object.keys(p._runtimeDataModel.models)) result[n] = (await p[n[0].toLowerCase() + n.slice(1)].findMany()).map(digest).sort();
  return result;
}
test('exact one-field maintenance, official identity, concurrency, failure and executable rollback', async t => {
  try {
    assert.equal(await p.enterprise.count(), 0, 'EMPTY_SYNTHETIC_DATABASE_REQUIRED');
    await p.enterprise.createMany({ data: [{ id: TARGET.enterpriseId, name: TARGET.enterpriseName, expireAt: new Date(Date.now() + 86400000) }, { id: 'synthetic-other', name: 'SYNTHETIC OTHER' }] });
    await p.unifiedUser.create({ data: { id: 'synthetic-identity', name: 'SYNTHETIC', email: 'synthetic@invalid.test', passwordHash: 'SYNTHETIC_NOT_A_PASSWORD' } });
    await p.user.create({ data: { id: 'synthetic-member', identityId: 'synthetic-identity', enterpriseId: TARGET.enterpriseId, name: 'SYNTHETIC', email: 'synthetic@invalid.test', role: 'sales' } });
    await p.wecomSuiteCredential.create({ data: { suiteId: TARGET.suiteId, suiteTicketCiphertext: encrypted('SYNTHETIC_TICKET'), ticketUpdatedAt: new Date() } });
    await p.wecomAuthorization.createMany({ data: [{ ...key, enterpriseId: TARGET.enterpriseId, authorizationStatus: 'active', agentId: null, permanentCodeCiphertext: permanent, authorizedAt: new Date() }, { suiteId: TARGET.suiteId, corpId: 'synthetic-other-corp', enterpriseId: 'synthetic-other', authorizationStatus: 'active', permanentCodeCiphertext: 'SYNTHETIC_OTHER', authorizedAt: new Date() }] });
    await p.wecomEmployeeBinding.create({ data: { ...key, enterpriseId: TARGET.enterpriseId, wecomUserId: TARGET.memberId, userId: 'synthetic-member' } });
    await p.businessPack.create({ data: { id: 'synthetic-pack', enterpriseId: TARGET.enterpriseId, name: 'SYNTHETIC' } });
    await p.customer.create({ data: { id: 'synthetic-customer', enterpriseId: TARGET.enterpriseId, businessPackId: 'synthetic-pack', ownerUserId: 'synthetic-member', name: 'SYNTHETIC', contact: '', stage: 'SYNTHETIC', coreNeed: '', obstacle: '', stakeholderRead: '', lastCommunication: 'SYNTHETIC HISTORY', risk: '', opportunity: '', nextAction: 'SYNTHETIC NEXT', nextFollowUpAt: new Date('2027-01-01') } });
    await p.battleRecord.create({ data: { customerId: 'synthetic-customer', businessPackId: 'synthetic-pack', operator: 'SYNTHETIC ORIGINAL AUTHOR', operatorUserId: 'synthetic-member', originalCommunication: 'SYNTHETIC ORIGINAL', analysisJson: '{}', finalReply: '', arsenalIdsJson: '[]', actionTaken: 'SYNTHETIC', nextAction: 'SYNTHETIC NEXT' } });
    await p.salesFollowupDraft.create({ data: { enterpriseId: TARGET.enterpriseId, businessPackId: 'synthetic-pack', customerId: 'synthetic-customer', userId: 'synthetic-member', sourceHash: 'SYNTHETIC', sourceText: 'SYNTHETIC PRIVATE', fieldsJson: '{}' } });

    await t.test('official proof has no hardcoded agent and dry-run is read-only', async () => {
      const baseline = await all(); const pr = await proof(); assert.equal(pr.agentId, '7654321');
      assert.equal((await repair(p, { proof: pr })).status, 'DRY_RUN_PASS'); assert.deepEqual(await all(), baseline);
      assert.ok(!JSON.stringify(pr).includes('SYNTHETIC_PERMANENT'));
    });
    await t.test('wrong suite, enterprise, multiple apps and member scope fail closed', async () => {
      for (const override of [{ auth_corp_info: { corpid: 'other', corp_name: TARGET.enterpriseName } }, { auth_info: { agent: [] } }, { auth_info: { agent: [{ agentid: 1 }, { agentid: 2 }] } }, { auth_info: { agent: [{ agentid: 7654321, name: 'OTHER', privilege: { allow_user: [TARGET.memberId] } }] } }, { auth_info: { agent: [{ agentid: 7654321, name: 'MarketClaw', privilege: { allow_user: [] } }] } }, { errcode: 40014 }]) await assert.rejects(officialProof(p, { env, fetcher: mock(override) }));
      await assert.rejects(officialProof(p, { env: { ...env, WECOM_SUITE_ID: 'other' }, fetcher: mock() }));
    });
    await t.test('stale proof, missing backup and changed permanent credential deny writes', async () => {
      let pr = await proof(); await assert.rejects(repair(p, { mode: 'apply', proof: { ...pr, at: Date.now() - 61000 } }), /FRESH_OFFICIAL/);
      await assert.rejects(repair(p, { mode: 'apply', proof: pr }), /BACKUP_TARGET/);
      await p.wecomAuthorization.update({ where: { suiteId_corpId: key }, data: { permanentCodeCiphertext: encrypted('SYNTHETIC_CHANGED') } });
      await assert.rejects(repair(p, { mode: 'apply', proof: pr, receipt: receipt(pr), snapshotFile: path.join(temp, 'denied.json') }), /CHANGED_AFTER_PROOF/);
      await p.wecomAuthorization.update({ where: { suiteId_corpId: key }, data: { permanentCodeCiphertext: permanent } });
      pr = await proof(); await assert.rejects(repair(p, { mode: 'apply', proof: pr, receipt: { ...receipt(pr), restoreVerified: false } }), /VERIFIED_OFFHOST_BACKUP/);
    });
    await t.test('existing different AgentID and revoked authorization stop', async () => {
      await p.wecomAuthorization.update({ where: { suiteId_corpId: key }, data: { agentId: '9999999' } });
      await assert.rejects(repair(p, { proof: await proof() }), /EXISTING_AGENT_ID_CONFLICT/);
      await p.wecomAuthorization.update({ where: { suiteId_corpId: key }, data: { agentId: null, authorizationStatus: 'cancelled' } });
      await assert.rejects(proof(), /AUTHORIZATION_NOT_EXACT_ACTIVE_TARGET/);
      await p.wecomAuthorization.update({ where: { suiteId_corpId: key }, data: { authorizationStatus: 'active' } });
    });
    await t.test('database failure rolls back without changing any row', async () => {
      await p.$executeRawUnsafe(`CREATE FUNCTION synthetic_agentid_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_INJECTED_FAILURE'; END $$`);
      await p.$executeRawUnsafe(`CREATE TRIGGER synthetic_agentid_fail BEFORE UPDATE OF "agentId" ON "WecomAuthorization" FOR EACH ROW EXECUTE FUNCTION synthetic_agentid_fail()`);
      const baseline = await all(), pr = await proof();
      await assert.rejects(repair(p, { mode: 'apply', proof: pr, receipt: receipt(pr), snapshotFile: path.join(temp, 'failed.json') }));
      assert.deepEqual(await all(), baseline);
      await p.$executeRawUnsafe('DROP TRIGGER synthetic_agentid_fail ON "WecomAuthorization"'); await p.$executeRawUnsafe('DROP FUNCTION synthetic_agentid_fail()');
    });
    await t.test('two clients: exactly one apply; idempotent retry; all other fields and rows unchanged', async () => {
      const before = await all(); const a = await p.wecomAuthorization.findUnique({ where: { suiteId_corpId: key } });
      const pr = await proof(), second = new PrismaClient();
      let results;
      try { results = await Promise.allSettled([p, second].map((client, i) => repair(client, { mode: 'apply', proof: pr, receipt: receipt(pr), snapshotFile: path.join(temp, `concurrent-${i}.json`) }))); } finally { await second.$disconnect(); }
      assert.equal(results.filter(r => r.status === 'fulfilled' && r.value.changedRows === 1).length, 1);
      assert.equal(results.filter(r => r.status === 'rejected').length, 1);
      const after = await p.wecomAuthorization.findUnique({ where: { suiteId_corpId: key } });
      assert.deepEqual(after, { ...a, agentId: '7654321' });
      const allAfter = await all(); delete before.WecomAuthorization; delete allAfter.WecomAuthorization; assert.deepEqual(allAfter, before);
      assert.equal((await p.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId: TARGET.suiteId, corpId: 'synthetic-other-corp' } } })).agentId, null);
      assert.equal((await repair(p, { mode: 'apply', proof: await proof() })).status, 'ALREADY_CORRECT');
      const snapshot = JSON.parse(fs.readFileSync(path.join(temp, `concurrent-${results[0].status === 'fulfilled' ? 0 : 1}.json`), 'utf8'));
      assert.ok(!JSON.stringify(snapshot).includes(permanent));
      await p.wecomAuthorization.update({ where: { suiteId_corpId: key }, data: { permanentCodeCiphertext: encrypted('SYNTHETIC_CHANGED') } });
      await assert.rejects(rollback(p, snapshot), /ROLLBACK_AUTHORIZATION_CHANGED/);
      await p.wecomAuthorization.update({ where: { suiteId_corpId: key }, data: { ...after } });
      assert.equal((await rollback(p, snapshot)).status, 'ROLLED_BACK');
      assert.equal((await rollback(p, snapshot)).status, 'ALREADY_ROLLED_BACK');
      assert.deepEqual(await p.wecomAuthorization.findUnique({ where: { suiteId_corpId: key } }), a);
    });
  } finally { await p.$disconnect(); fs.rmSync(temp, { recursive: true, force: true }); }
});
