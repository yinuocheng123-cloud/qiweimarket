const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { loadTypescriptModule } = require('./typescript-module-loader');
const target = new URL(process.env.DATABASE_URL || '');
assert.equal(target.hostname, '127.0.0.1'); assert.equal(target.port, '55441'); assert.equal(target.pathname, '/sales_p0');
const db = new PrismaClient(); const prefix = `onboard-${randomUUID()}`;
process.env.AUTH_MODE = 'required'; process.env.WECOM_SUITE_ID = prefix;
process.env.WECOM_SUITE_SECRET = 'synthetic-local-only';
process.env.WECOM_APP_ORIGIN = 'https://isolated.example.invalid';
process.env.MARKETCLAW_SESSION_SECRET = randomBytes(48).toString('base64url');
process.env.WECOM_CREDENTIAL_ENCRYPTION_KEY = randomBytes(32).toString('base64');
let allowed = true, token;
let refreshEntered, finishRefresh;
const entered = new Promise(resolve => { refreshEntered = resolve; });
const refreshResult = new Promise(resolve => { finishRefresh = resolve; });
const overrides = {
  '@/lib/prisma': { prisma: db },
  '@/lib/wecom/provider-client': { isAuthorizedSalesMember: async () => allowed, clearWecomProviderCaches() {}, getAuthInfo: async () => { refreshEntered(); await refreshResult; return { agentId: 'synthetic-agent' }; } },
  'next/headers': { cookies: async () => ({ get: () => ({ value: token }) }) }
};
const member = loadTypescriptModule(path.join(__dirname, '../lib/wecom/employee-onboarding.ts'), overrides);
const auth = loadTypescriptModule(path.join(__dirname, '../lib/wecom/authorization-service.ts'), overrides);
const sessions = loadTypescriptModule(path.join(__dirname, '../lib/auth/session.ts'));
const secrets = loadTypescriptModule(path.join(__dirname, '../lib/wecom/secret-store.ts'));
const identity = loadTypescriptModule(path.join(__dirname, '../lib/auth-mode.ts'), overrides);
async function main() {
  await db.wecomSuiteCredential.create({ data: { suiteId: prefix, suiteTicketCiphertext: 'synthetic-unused', ticketUpdatedAt: new Date() } });
  for (const corp of ['a', 'b']) {
    const id = `${prefix}-${corp}`;
    await db.enterprise.create({ data: { id, name: 'SYNTHETIC ONBOARDING ONLY' } });
    await db.wecomAuthorization.create({ data: { suiteId: prefix, corpId: corp, enterpriseId: id, permanentCodeCiphertext: secrets.encryptWecomCredential('synthetic-unused'), authorizationStatus: 'active', authorizedAt: new Date() } });
  }
  const [first, duplicate] = await Promise.all([member.onboardAuthorizedSalesMember(prefix, 'a', 'member'), member.onboardAuthorizedSalesMember(prefix, 'a', 'member')]);
  assert.equal(first.user.id, duplicate.user.id); assert.equal(first.user.role, 'sales');
  const other = await member.onboardAuthorizedSalesMember(prefix, 'b', 'member');
  assert.notEqual(first.user.id, other.user.id); assert.notEqual(first.enterpriseId, other.enterpriseId);
  allowed = false; assert.equal(await member.onboardAuthorizedSalesMember(prefix, 'a', 'outside'), null); allowed = true;
  await db.user.update({ where: { id: first.user.id }, data: { enabled: false } });
  assert.equal((await member.onboardAuthorizedSalesMember(prefix, 'a', 'member')).user.enabled, false);
  await db.user.update({ where: { id: first.user.id }, data: { enabled: true } });
  token = await sessions.createMarketClawSession(first.user.email);
  assert.equal((await identity.requireApplicationIdentity()).userId, first.user.id);
  const xml = `<xml><SuiteId>${prefix}</SuiteId><AuthCorpId>a</AuthCorpId></xml>`;
  await auth.cancelAuthorization(xml);
  await assert.rejects(identity.requireApplicationIdentity(), /Authentication is required/);
  assert.equal(await member.onboardAuthorizedSalesMember(prefix, 'a', 'new-member'), null);
  assert.equal((await db.user.findUnique({ where: { id: other.user.id } })).authVersion, 0);
  await auth.cancelAuthorization(xml);
  assert.equal((await db.user.findUnique({ where: { id: first.user.id } })).authVersion, 1);
  await db.wecomAuthorization.update({ where: { suiteId_corpId: { suiteId: prefix, corpId: 'a' } }, data: { authorizationStatus: 'active', cancelledAt: null } });
  const restored = await member.onboardAuthorizedSalesMember(prefix, 'a', 'member');
  assert.equal(restored.user.id, first.user.id); assert.equal(restored.user.authVersion, 1);
  token = await sessions.createMarketClawSession(restored.user.email, 'enterprise', Date.now(), restored.user.authVersion);
  assert.equal((await identity.requireApplicationIdentity()).userId, first.user.id);
  assert.equal(await db.user.count({ where: { enterpriseId: { startsWith: prefix } } }), 2);
  let cancelOnLookup = false;
  const oauth = loadTypescriptModule(path.join(__dirname, '../app/api/wecom/oauth/callback/route.ts'), {
    ...overrides,
    '@/lib/prisma': { prisma: {
      wecomAuthorization: db.wecomAuthorization,
      wecomEmployeeBinding: { findUnique: async args => {
        const found = await db.wecomEmployeeBinding.findUnique(args);
        if (cancelOnLookup) { cancelOnLookup = false; await auth.cancelAuthorization(xml); }
        return found;
      } },
      $transaction: db.$transaction.bind(db)
    } },
    '@/lib/wecom/provider-client': { getTrustedEmployeeIdentity: async () => ({ corpId: 'a', userId: 'member' }) },
    '@/lib/wecom/browser-state': { verifiedWecomOAuthTarget: () => 'reply', WECOM_OAUTH_STATE_COOKIE: 'synthetic-state' },
    '@/lib/wecom/oauth-entry': { wecomOAuthDestination: () => '/wecom-sidebar/reply' }
  });
  const request = { nextUrl: new URL('https://isolated.example.invalid/api/wecom/oauth/callback?code=synthetic&state=synthetic'), cookies: { get: () => ({ value: 'synthetic' }) } };
  const login = await oauth.GET(request);
  assert.match(login.headers.get('location'), /wecom-sidebar\/reply/);
  const cookie = login.headers.get('set-cookie').match(/marketclaw_v1_session=([^;]+)/)[1];
  assert.equal((await sessions.verifyMarketClawSession(cookie)).authVersion, 1);
  cancelOnLookup = true;
  const denied = await oauth.GET(request);
  assert.match(denied.headers.get('location'), /UNAUTHORIZED_ENTERPRISE/);
  assert.equal(denied.headers.get('set-cookie'), null);
  const bXml = `<xml><SuiteId>${prefix}</SuiteId><AuthCorpId>b</AuthCorpId></xml>`;
  const pendingRefresh = auth.refreshAuthorization(bXml);
  await entered;
  await auth.cancelAuthorization(bXml);
  finishRefresh();
  await assert.rejects(pendingRefresh, /WECOM_AUTHORIZATION_NOT_ACTIVE/);
  assert.equal((await db.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId: prefix, corpId: 'b' } } })).authorizationStatus, 'cancelled');
  console.log(JSON.stringify({ status: 'PASS_LOCAL', provider: 'SIMULATION', cases: ['concurrent-deduplication', 'default-sales', 'corp-isolation', 'out-of-scope-denied', 'disabled-preserved', 'cancel-revokes-old-session', 'duplicate-cancel-idempotent', 'reactivation-retains-user-and-version', 'new-session-current-version', 'real-database-oauth-current-version', 'cancel-between-oauth-check-and-issuance', 'change-auth-cannot-resurrect-cancelled-authorization'], realScan: 'PENDING_REAL' }));
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => {
  await db.wecomEmployeeBinding.deleteMany({ where: { suiteId: prefix } });
  await db.wecomAuthorization.deleteMany({ where: { suiteId: prefix } });
  await db.user.deleteMany({ where: { enterpriseId: { startsWith: prefix } } });
  await db.enterprise.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.wecomSuiteCredential.deleteMany({ where: { suiteId: prefix } });
  await db.$disconnect();
});
