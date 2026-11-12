const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadTypescriptModule: load } = require('./typescript-module-loader');
const root = path.resolve(__dirname, '..');
const oauth = load(path.join(root, 'lib/wecom/oauth-entry.ts'));
const config = load(path.join(root, 'lib/wecom-toolbar-configuration.ts'));
const states = load(path.join(root, 'lib/wecom/browser-state.ts'));
process.env.MARKETCLAW_SESSION_SECRET = 'synthetic-unified-entry-secret-at-least-32-bytes';

test('one exact public entry defaults to reply while all historical target mappings survive', () => {
  assert.deepEqual(config.buildWecomToolbarConfiguration('https://market.zhengmu.cn'), [
    { name: 'MarketClaw', path: '/wecom?target=reply', url: 'https://market.zhengmu.cn/wecom?target=reply' }
  ]);
  assert.equal(oauth.normalizeWecomOAuthTarget(undefined), 'reply');
  assert.equal(oauth.normalizeWecomOAuthTarget('https://foreign.invalid'), 'reply');
  for (const target of ['reply', 'advisor', 'arsenal', 'action-log']) {
    assert.equal(oauth.wecomOAuthTargetForDestination(`/wecom-sidebar/${target}`), target);
    assert.equal(oauth.wecomOAuthDestination(target), `/wecom-sidebar/${target}`);
    assert.ok(fs.existsSync(path.join(root, `app/wecom-sidebar/${target}/page.tsx`)));
  }
});

let tenant = 'tenant-a', enabled = true, authorizationActive = true, role = 'sales', roleOnLock = null;
let sessions = [], identityLookups = 0;
const authorization = () => ({ enterpriseId: 'tenant-a', authorizationStatus: authorizationActive ? 'active' : 'cancelled', cancelledAt: null });
const binding = () => ({ enterpriseId: tenant, userId: 'member-a', user: { enterpriseId: tenant, enabled, role } });
const db = {
  wecomAuthorization: { findUnique: async ({ where }) => {
    assert.deepEqual(where, { suiteId_corpId: { suiteId: 'suite-a', corpId: 'corp-a' } }); return authorization();
  } },
  wecomEmployeeBinding: { findUnique: async ({ where }) => {
    assert.deepEqual(where, { suiteId_corpId_wecomUserId: { suiteId: 'suite-a', corpId: 'corp-a', wecomUserId: 'wecom-member-a' } }); return binding();
  } },
  $queryRaw: async () => { if (roleOnLock) role = roleOnLock; return []; },
  $transaction: async fn => fn(db)
};
const callback = load(path.join(root, 'app/api/wecom/oauth/callback/route.ts'), {
  '@/lib/prisma': { prisma: db },
  '@/lib/wecom/configuration': { thirdPartyConfiguration: () => ({ suiteId: 'suite-a', appOrigin: 'https://market.zhengmu.cn' }) },
  '@/lib/wecom/provider-client': { getTrustedEmployeeIdentity: async () => ({ corpId: 'corp-a', userId: 'wecom-member-a' }) },
  '@/lib/wecom/employee-onboarding': { onboardAuthorizedSalesMember: async () => { throw Error('Existing binding must be reused'); } },
  '@/lib/wecom/member-identity': { ensureWecomMemberIdentity: async (tx, member, enterprise) => {
    assert.equal(tx, db); assert.equal(member, 'member-a'); assert.equal(enterprise, 'tenant-a'); identityLookups++;
    return { id: 'member-a', enterpriseId: 'tenant-a', email: 'synthetic@example.invalid', authVersion: 4, identity: { enabled: true, mustChangePassword: false, authVersion: 2 } };
  } },
  '@/lib/auth/session': { MARKETCLAW_SESSION_COOKIE: 'test-session', MARKETCLAW_SESSION_MAX_AGE_SECONDS: 28800,
    createMarketClawSession: async (...args) => { sessions.push(args); return 'synthetic-session'; } },
  '@/lib/wecom/browser-state': states,
  '@/lib/wecom/oauth-observability': { logWecomOAuth: () => {}, wecomOAuthCorrelation: async () => 'synthetic-ref' }
});
async function callbackRequest(target, cookieMatches = true) {
  const state = states.createWecomOAuthBrowserState(target);
  return callback.GET({ nextUrl: new URL(`https://market.zhengmu.cn/api/wecom/oauth/callback?code=synthetic&state=${state}&enterpriseId=foreign`),
    cookies: { get: () => ({ value: cookieMatches ? state : 'wrong-state' }) } });
}

test('real callback handler returns to reply and each historical target using trusted existing identity (provider/DB simulated)', async () => {
  for (const target of ['reply', 'advisor', 'arsenal', 'action-log']) {
    const response = await callbackRequest(target);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), `https://market.zhengmu.cn/wecom-sidebar/${target}?wecomOauth=1`);
    assert.match(response.headers.get('set-cookie'), /test-session=synthetic-session/);
    assert.equal(sessions.at(-1)[5].enterpriseId, 'tenant-a');
    assert.equal(sessions.at(-1)[5].corpId, 'corp-a');
  }
  assert.equal(identityLookups, 4);
});

test('mismatched tenant, disabled member, cancelled grant and invalid state never mint sessions', async () => {
  sessions = [];
  tenant = 'foreign';
  assert.match((await callbackRequest('reply')).headers.get('location'), /UNBOUND_EMPLOYEE/);
  tenant = 'tenant-a'; enabled = false;
  assert.match((await callbackRequest('reply')).headers.get('location'), /UNBOUND_EMPLOYEE/);
  enabled = true; authorizationActive = false;
  assert.match((await callbackRequest('reply')).headers.get('location'), /UNAUTHORIZED_ENTERPRISE/);
  authorizationActive = true;
  assert.match((await callbackRequest('reply', false)).headers.get('location'), /INVALID_OAUTH/);
  assert.equal(sessions.length, 0);
});

test('setup OAuth accepts only the same active admin and rechecks a role revoked under the authorization lock', async () => {
 sessions=[]; role='sales';
 assert.match((await callbackRequest('setup')).headers.get('location'),/ADMIN_REQUIRED/);assert.equal(sessions.length,0);
 role='admin';const response=await callbackRequest('setup');assert.equal(response.headers.get('location'),'https://market.zhengmu.cn/admin/wecom-toolbar?wecomOauth=1');assert.equal(sessions.length,1);
 roleOnLock='sales';role='admin';assert.match((await callbackRequest('setup')).headers.get('location'),/ADMIN_REQUIRED/);assert.equal(sessions.length,1);roleOnLock=null;role='sales';
});
