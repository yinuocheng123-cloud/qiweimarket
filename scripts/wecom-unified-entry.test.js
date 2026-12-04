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

// Each allowlisted target and its one fixed local page. The reselect page sits under the sandbox,
// so its path is spelled out here and is not the sidebar prefix followed by the target name.
const entries = [['reply', '/wecom-sidebar/reply'], ['advisor', '/wecom-sidebar/advisor'], ['arsenal', '/wecom-sidebar/arsenal'],
  ['action-log', '/wecom-sidebar/action-log'], ['customer-sandbox', '/wecom-sidebar/customer-sandbox'],
  ['customer-sandbox-reselect', '/wecom-sidebar/customer-sandbox/reselect']];

test('one exact public entry defaults to reply while historical targets, the customer sandbox and its internal reselect page stay fixed and allowlisted', () => {
  // The published toolbar configuration is this single item; the internal targets below add nothing to it.
  assert.deepEqual(config.buildWecomToolbarConfiguration('https://market.zhengmu.cn'), [
    { name: 'MarketClaw', path: '/wecom?target=reply', url: 'https://market.zhengmu.cn/wecom?target=reply' }
  ]);
  assert.equal(oauth.normalizeWecomOAuthTarget(undefined), 'reply');
  assert.equal(oauth.normalizeWecomOAuthTarget('https://foreign.invalid'), 'reply');
  for (const foreign of ['sandbox', 'customer-sandbox-admin', 'customer-sandbox?customerId=synthetic-customer&context=manual',
    'https://foreign.invalid/wecom-sidebar/customer-sandbox', 'reselect', 'customer-sandbox/reselect',
    '/wecom-sidebar/customer-sandbox/reselect', 'customer-sandbox-reselect?customerId=synthetic-customer&context=manual'
  ]) assert.equal(oauth.normalizeWecomOAuthTarget(foreign), 'reply');
  for (const [target, destination] of entries) {
    assert.equal(oauth.normalizeWecomOAuthTarget(target), target);
    assert.equal(oauth.wecomOAuthTargetForDestination(destination), target);
    assert.equal(oauth.wecomOAuthDestination(target), destination);
    assert.ok(fs.existsSync(path.join(root, `app${destination}/page.tsx`)));
  }
  // The target name appended to the sidebar prefix is neither an entry nor a page.
  assert.equal(oauth.wecomOAuthTargetForDestination('/wecom-sidebar/customer-sandbox-reselect'), null);
  assert.equal(fs.existsSync(path.join(root, 'app/wecom-sidebar/customer-sandbox-reselect')), false);
});

let tenant = 'tenant-a', enabled = true, authorizationActive = true;
let sessions = [], identityLookups = 0;
const authorization = () => ({ enterpriseId: 'tenant-a', authorizationStatus: authorizationActive ? 'active' : 'cancelled', cancelledAt: null });
const binding = () => ({ enterpriseId: tenant, userId: 'member-a', user: { enterpriseId: tenant, enabled, role: 'sales' } });
const db = {
  wecomAuthorization: { findUnique: async ({ where }) => {
    assert.deepEqual(where, { suiteId_corpId: { suiteId: 'suite-a', corpId: 'corp-a' } }); return authorization();
  } },
  wecomEmployeeBinding: { findUnique: async ({ where }) => {
    assert.deepEqual(where, { suiteId_corpId_wecomUserId: { suiteId: 'suite-a', corpId: 'corp-a', wecomUserId: 'wecom-member-a' } }); return binding();
  } },
  $queryRaw: async () => [],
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
// The callback URL always carries a foreign enterprise and a manual customer selection; neither may influence the result.
// cookie: true = the browser returns the same state, false = it returns a different value, null = it returns no state cookie.
async function callbackRequest(target, cookie = true, state = states.createWecomOAuthBrowserState(target)) {
  return callback.GET({ nextUrl: new URL(`https://market.zhengmu.cn/api/wecom/oauth/callback?code=synthetic&state=${state}&enterpriseId=foreign&customerId=synthetic-customer&context=manual`),
    cookies: { get: () => cookie === null ? undefined : { value: cookie ? state : 'wrong-state' } } });
}

test('real callback handler returns reply, each historical target, the customer sandbox and the reselect target to their own fixed pages using trusted existing identity (provider/DB simulated)', async () => {
  for (const [target, destination] of entries) {
    assert.equal(states.verifiedWecomOAuthTarget(states.createWecomOAuthBrowserState(target)), target);
    const response = await callbackRequest(target);
    assert.equal(response.status, 302);
    // Exact: only the fixed page plus the loop-guard flag, never the selection carried by the callback URL.
    assert.equal(response.headers.get('location'), `https://market.zhengmu.cn${destination}?wecomOauth=1`);
    assert.match(response.headers.get('set-cookie'), /test-session=synthetic-session/);
    assert.doesNotMatch(response.headers.get('set-cookie'), /synthetic-customer|manual/);
    assert.equal(sessions.at(-1)[5].enterpriseId, 'tenant-a');
    assert.equal(sessions.at(-1)[5].corpId, 'corp-a');
  }
  assert.equal(identityLookups, 6);
});

test('mismatched tenant, disabled member, cancelled grant and invalid state never mint sessions', async () => {
  sessions = [];
  for (const target of ['reply', 'customer-sandbox', 'customer-sandbox-reselect']) {
    tenant = 'foreign';
    assert.match((await callbackRequest(target)).headers.get('location'), /UNBOUND_EMPLOYEE/);
    tenant = 'tenant-a'; enabled = false;
    assert.match((await callbackRequest(target)).headers.get('location'), /UNBOUND_EMPLOYEE/);
    enabled = true; authorizationActive = false;
    assert.match((await callbackRequest(target)).headers.get('location'), /UNAUTHORIZED_ENTERPRISE/);
    authorizationActive = true;
    assert.match((await callbackRequest(target, false)).headers.get('location'), /INVALID_OAUTH/);
  }
  const signed = states.createWecomOAuthBrowserState('customer-sandbox');
  const reselect = states.createWecomOAuthBrowserState('customer-sandbox-reselect');
  assert.ok(signed.includes('.customer-sandbox.'));
  assert.ok(reselect.includes('.customer-sandbox-reselect.'));
  for (const rejected of [
    signed.replace('.customer-sandbox.', '.reply.'),
    states.createWecomOAuthBrowserState('reply').replace('.reply.', '.customer-sandbox.'),
    states.createWecomOAuthBrowserState('customer-sandbox', Date.now() - 11 * 60_000),
    // The signature covers the target: sandbox and reselect cannot be relabelled as each other, and reselect expires like the rest.
    signed.replace('.customer-sandbox.', '.customer-sandbox-reselect.'),
    reselect.replace('.customer-sandbox-reselect.', '.customer-sandbox.'),
    states.createWecomOAuthBrowserState('customer-sandbox-reselect', Date.now() - 11 * 60_000)
  ]) {
    assert.equal(states.verifiedWecomOAuthTarget(rejected), null);
    const response = await callbackRequest('customer-sandbox', true, rejected);
    assert.doesNotMatch(String(response.headers.get('location')), /wecom-sidebar/);
  }
  // This state is itself valid, so the only thing missing is the browser's state cookie.
  assert.equal(states.verifiedWecomOAuthTarget(reselect), 'customer-sandbox-reselect');
  assert.equal((await callbackRequest('customer-sandbox-reselect', null, reselect)).headers.get('location'),
    'https://market.zhengmu.cn/wecom/status?code=INVALID_OAUTH');
  assert.equal(sessions.length, 0);
});
