// One-time metadata maintenance, independent of the application release. No binding or role edits.
const fs = require('node:fs');
const { createDecipheriv, createHash } = require('node:crypto');

const TARGET = Object.freeze({
  suiteId: 'wwae11000262742fc3',
  corpId: 'wpBti9DwAA0wq8iNHnSYXIAF9bcGmq7A',
  enterpriseId: 'cmvjbl7240006pj0r9vmlhkrd',
  enterpriseName: '湖州云木宝供应链管理有限公司',
  memberId: 'woBti9DwAAtnGavwOvoIcHYT0lezuFyA',
  applicationName: 'MarketClaw'
});
const PRODUCTION = Object.freeze({
  version: 'v1.4.23', commit: '686d8a460a718087cdd92ffa78bf152c1742cb81',
  image: 'sha256:a641f9abdc2007434c8ccf4aa68c3c50009f6330882bb1d68b72c7a952297777'
});
const key = { suiteId: TARGET.suiteId, corpId: TARGET.corpId };
function demand(condition, code) { if (!condition) { const e = new Error(code); e.code = code; throw e; } }
function canonical(x) {
  if (x instanceof Date) return x.toISOString();
  if (Array.isArray(x)) return x.map(canonical);
  if (x && typeof x === 'object') return Object.fromEntries(Object.keys(x).sort().map(k => [k, canonical(x[k])]));
  return x;
}
const digest = x => createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
function decrypt(value, env) {
  const [v, iv, body, tag, extra] = value.split('.');
  const k = Buffer.from(env.WECOM_CREDENTIAL_ENCRYPTION_KEY || '', 'base64');
  demand(v === 'v1' && iv && body && tag && !extra && k.length === 32, 'CREDENTIAL_FORMAT_INVALID');
  const d = createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString();
}
async function state(p) {
  const a = await p.wecomAuthorization.findUniqueOrThrow({ where: { suiteId_corpId: key } });
  demand(a.enterpriseId === TARGET.enterpriseId && a.authorizationStatus === 'active' && !a.cancelledAt, 'AUTHORIZATION_NOT_EXACT_ACTIVE_TARGET');
  const e = await p.enterprise.findUniqueOrThrow({ where: { id: TARGET.enterpriseId }, select: { id: true, name: true, enterpriseStatus: true, expireAt: true, deletionRequestedAt: true } });
  demand(e.name === TARGET.enterpriseName && e.enterpriseStatus === 'active' && !e.deletionRequestedAt && e.expireAt > new Date(), 'ENTERPRISE_NOT_ACTIVE_TARGET');
  const bindings = await p.wecomEmployeeBinding.findMany({ where: { ...key, wecomUserId: TARGET.memberId }, include: { user: { select: { id: true, enterpriseId: true, enabled: true, identityId: true, authVersion: true, role: true } } }, take: 2 });
  demand(bindings.length === 1, 'MEMBER_BINDING_NOT_UNIQUE');
  const b = bindings[0];
  demand(b.enterpriseId === TARGET.enterpriseId && b.user.enterpriseId === TARGET.enterpriseId && b.user.enabled && b.user.identityId, 'MEMBER_BINDING_INVALID');
  demand(await p.wecomEmployeeBinding.count({ where: { suiteId: TARGET.suiteId, userId: b.userId } }) === 1, 'MEMBER_BINDING_NOT_UNIQUE');
  const identity = await p.unifiedUser.findUniqueOrThrow({ where: { id: b.user.identityId }, select: { id: true, enabled: true, authVersion: true } });
  demand(identity.enabled, 'IDENTITY_DISABLED');
  return { a, relatedDigest: digest({ enterprise: e, binding: b, identity }) };
}
async function officialProof(p, { env = process.env, fetcher = fetch } = {}) {
  demand(env.WECOM_SUITE_ID === TARGET.suiteId && env.WECOM_SUITE_SECRET, 'SUITE_CONFIGURATION_MISMATCH');
  const before = await state(p);
  const c = await p.wecomSuiteCredential.findUniqueOrThrow({ where: { suiteId: TARGET.suiteId } });
  async function post(path, body) {
    let response;
    try { response = await fetcher('https://qyapi.weixin.qq.com' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }); }
    catch { demand(false, 'OFFICIAL_REQUEST_FAILED'); }
    demand(response.ok, 'OFFICIAL_HTTP_' + response.status);
    let reply; try { reply = await response.json(); } catch { demand(false, 'OFFICIAL_RESPONSE_INVALID'); }
    demand(reply && typeof reply === 'object', 'OFFICIAL_RESPONSE_INVALID');
    demand(!reply.errcode, 'OFFICIAL_CODE_' + (Number.isInteger(reply.errcode) ? reply.errcode : 'INVALID'));
    return reply;
  }
  const token = await post('/cgi-bin/service/get_suite_token', { suite_id: TARGET.suiteId, suite_secret: env.WECOM_SUITE_SECRET, suite_ticket: decrypt(c.suiteTicketCiphertext, env) });
  demand(typeof token.suite_access_token === 'string' && token.suite_access_token, 'OFFICIAL_TOKEN_MISSING');
  const info = await post('/cgi-bin/service/v2/get_auth_info?suite_access_token=' + encodeURIComponent(token.suite_access_token), { auth_corpid: TARGET.corpId, permanent_code: decrypt(before.a.permanentCodeCiphertext, env) });
  demand(info.auth_corp_info?.corpid === TARGET.corpId && info.auth_corp_info?.corp_name === TARGET.enterpriseName, 'OFFICIAL_ENTERPRISE_MISMATCH');
  const agents = info.auth_info?.agent;
  demand(Array.isArray(agents) && agents.length === 1, 'OFFICIAL_AGENT_NOT_UNIQUE');
  const agentId = String(agents[0].agentid);
  demand(/^[1-9][0-9]{0,15}$/.test(agentId) && agents[0].name === TARGET.applicationName, 'OFFICIAL_AGENT_INVALID');
  demand(agents[0].privilege?.allow_user?.includes(TARGET.memberId), 'OFFICIAL_MEMBER_OUTSIDE_APPLICATION');
  return { at: Date.now(), target: digest(TARGET), authorizationDigest: digest(before.a), relatedDigest: before.relatedDigest, agentId, providerHttp: 200, providerCode: 0 };
}
function requireProof(proof) {
  demand(proof && proof.target === digest(TARGET) && Number.isFinite(proof.at) && Date.now() >= proof.at && Date.now() - proof.at < 60000, 'FRESH_OFFICIAL_PROOF_REQUIRED');
  demand(/^[1-9][0-9]{0,15}$/.test(proof.agentId) && proof.providerHttp === 200 && proof.providerCode === 0, 'OFFICIAL_PROOF_INVALID');
}
function requireBackup(receipt, beforeDigest) {
  demand(receipt?.version === 1 && receipt.target === digest(TARGET) && receipt.authorizationDigest === beforeDigest, 'BACKUP_TARGET_MISMATCH');
  demand(receipt.productionCommit === PRODUCTION.commit && receipt.productionImage === PRODUCTION.image, 'BACKUP_PRODUCTION_MISMATCH');
  demand(receipt.restoreVerified === true && receipt.offHostVerified === true && /^[0-9a-f]{64}$/.test(receipt.databaseSha256 || ''), 'VERIFIED_OFFHOST_BACKUP_REQUIRED');
  demand(Number.isFinite(receipt.createdAt) && Date.now() >= receipt.createdAt && Date.now() - receipt.createdAt < 3600000, 'FRESH_BACKUP_REQUIRED');
}
function persistSnapshot(file, snapshot) {
  demand(typeof file === 'string' && file.length > 0, 'SNAPSHOT_PATH_REQUIRED');
  // This file contains only metadata hashes and the one non-secret value, never credentials.
  const fd = fs.openSync(file, 'wx', 0o600);
  try { fs.writeFileSync(fd, JSON.stringify(snapshot, null, 2)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
async function repair(p, { proof, mode = 'dry-run', receipt, snapshotFile } = {}) {
  demand(['dry-run', 'apply'].includes(mode), 'MODE_INVALID'); requireProof(proof);
  return p.$transaction(async tx => {
    if (mode === 'dry-run') await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    else {
      await tx.$queryRaw`SELECT "id" FROM "Enterprise" WHERE "id"=${TARGET.enterpriseId} FOR SHARE`;
      await tx.$queryRaw`SELECT "corpId" FROM "WecomAuthorization" WHERE "suiteId"=${TARGET.suiteId} AND "corpId"=${TARGET.corpId} FOR UPDATE`;
    }
    const current = await state(tx);
    demand(digest(current.a) === proof.authorizationDigest && current.relatedDigest === proof.relatedDigest, 'AUTHORIZATION_OR_IDENTITY_CHANGED_AFTER_PROOF');
    requireProof(proof);
    if (current.a.agentId === proof.agentId) return { status: 'ALREADY_CORRECT', changedRows: 0, agentId: proof.agentId };
    demand(current.a.agentId === null, 'EXISTING_AGENT_ID_CONFLICT');
    if (mode === 'dry-run') return { status: 'DRY_RUN_PASS', changedRows: 0, expectedChangedRows: 1, agentId: proof.agentId, authorizationDigest: proof.authorizationDigest, relatedDigest: proof.relatedDigest, target: digest(TARGET) };
    requireBackup(receipt, proof.authorizationDigest);
    const expected = { ...current.a, agentId: proof.agentId };
    const snapshot = { version: 1, target: digest(TARGET), agentIdBefore: null, agentIdAfter: proof.agentId, beforeDigest: digest(current.a), afterDigest: digest(expected), relatedDigest: current.relatedDigest, databaseSha256: receipt.databaseSha256, createdAt: new Date().toISOString() };
    persistSnapshot(snapshotFile, snapshot);
    // Explicit original updatedAt prevents Prisma's automatic timestamp mutation: only agentId changes.
    const changed = await tx.wecomAuthorization.updateMany({ where: { ...key, enterpriseId: TARGET.enterpriseId, agentId: null, authorizationStatus: 'active', cancelledAt: null, permanentCodeCiphertext: current.a.permanentCodeCiphertext, updatedAt: current.a.updatedAt }, data: { agentId: proof.agentId, updatedAt: current.a.updatedAt } });
    demand(changed.count === 1, 'EXACTLY_ONE_AUTHORIZATION_REQUIRED');
    const after = await state(tx);
    demand(digest(after.a) === snapshot.afterDigest && after.relatedDigest === snapshot.relatedDigest, 'POST_WRITE_INVARIANT_FAILED');
    return { status: 'APPLIED', changedRows: 1, agentId: proof.agentId, beforeDigest: snapshot.beforeDigest, afterDigest: snapshot.afterDigest, relatedUnchanged: true };
  }, { isolationLevel: 'Serializable', timeout: 15000, maxWait: 5000 });
}
async function rollback(p, snapshot) {
  demand(snapshot?.version === 1 && snapshot.target === digest(TARGET) && snapshot.agentIdBefore === null && /^[1-9][0-9]{0,15}$/.test(snapshot.agentIdAfter), 'ROLLBACK_SNAPSHOT_INVALID');
  return p.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "Enterprise" WHERE "id"=${TARGET.enterpriseId} FOR SHARE`;
    await tx.$queryRaw`SELECT "corpId" FROM "WecomAuthorization" WHERE "suiteId"=${TARGET.suiteId} AND "corpId"=${TARGET.corpId} FOR UPDATE`;
    const current = await state(tx);
    demand(current.relatedDigest === snapshot.relatedDigest, 'ROLLBACK_RELATED_STATE_CHANGED');
    if (digest(current.a) === snapshot.beforeDigest) return { status: 'ALREADY_ROLLED_BACK', changedRows: 0 };
    demand(current.a.agentId === snapshot.agentIdAfter && digest(current.a) === snapshot.afterDigest, 'ROLLBACK_AUTHORIZATION_CHANGED');
    const changed = await tx.wecomAuthorization.updateMany({ where: { ...key, enterpriseId: TARGET.enterpriseId, agentId: snapshot.agentIdAfter, permanentCodeCiphertext: current.a.permanentCodeCiphertext, updatedAt: current.a.updatedAt }, data: { agentId: null, updatedAt: current.a.updatedAt } });
    demand(changed.count === 1, 'EXACTLY_ONE_AUTHORIZATION_REQUIRED');
    demand(digest((await state(tx)).a) === snapshot.beforeDigest, 'ROLLBACK_VERIFY_FAILED');
    return { status: 'ROLLED_BACK', changedRows: 1 };
  }, { isolationLevel: 'Serializable', timeout: 15000, maxWait: 5000 });
}
module.exports = { TARGET, PRODUCTION, digest, officialProof, repair, rollback, requireBackup };
if (require.main === module) {
  const { PrismaClient } = require('@prisma/client'); const p = new PrismaClient();
  (async () => {
    const mode = process.argv[2] || 'dry-run';
    demand(['dry-run', 'apply', 'rollback'].includes(mode), 'MODE_INVALID');
    if (mode !== 'dry-run') demand(process.env.MARKETCLAW_AGENTID_MAINTENANCE === 'YUNMUBAO_AGENTID_ONLY', 'EXACT_MAINTENANCE_SCOPE_REQUIRED');
    const result = mode === 'rollback'
      ? await rollback(p, JSON.parse(fs.readFileSync('/maintenance/agentid-snapshot.json', 'utf8')))
      : await repair(p, { mode, proof: await officialProof(p), ...(mode === 'apply' ? { receipt: JSON.parse(fs.readFileSync('/maintenance/backup-receipt.json', 'utf8')), snapshotFile: '/maintenance/agentid-snapshot.json' } : {}) });
    console.log(JSON.stringify({ ...result, productionVersion: PRODUCTION.version, at: new Date().toISOString(), credentialsPrinted: false }));
  })().catch(e => { console.error(JSON.stringify({ status: 'STOPPED', code: /^[A-Z0-9_]+$/.test(e.code || '') ? e.code : 'MAINTENANCE_FAILED' })); process.exitCode = 1; }).finally(() => p.$disconnect());
}
