const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadTypescriptModule } = require('./typescript-module-loader');

test('real page identity guard recovers stale sessions through OAuth without weakening any identity checks', async () => {
  process.env.AUTH_MODE = 'required';
  let session = { subject: 'enterprise', email: 'synthetic@acceptance.invalid', authVersion: 0 };
  let failure;
  let user = { id: 'synthetic-user', email: session.email, enabled: true, role: 'sales', enterpriseId: 'synthetic-tenant',
    enterprise: { name: 'Synthetic tenant', enterpriseStatus: 'active' },
    identity: { id: 'synthetic-identity', enabled: true, mustChangePassword: false, authVersion: 1 } };
  const events = [];
  class Redirect extends Error { constructor(location) { super('redirect'); this.location = location; } }
  const overrides = {
    '@/lib/auth/session': { MARKETCLAW_SESSION_COOKIE: 'marketclaw_v1_session', verifyMarketClawSession: async () => session },
    '@/lib/prisma': { prisma: { user: { findUnique: async () => { if (failure) throw failure; return user; } } } },
    'next/headers': { cookies: async () => ({ get: () => ({ value: 'NEVER-LOG-COOKIE' }) }) },
    'next/navigation': { redirect: location => { throw new Redirect(location); } },
    '@/lib/wecom/oauth-observability': { logWecomOAuth: (event, details) => events.push({ event, details }) }
  };
  const { requireWorkspacePageIdentity: guard } = loadTypescriptModule(path.resolve(__dirname, '../lib/auth/workspace-page-identity.ts'), overrides);
  const redirectIs = (promise, location) => assert.rejects(promise, e => e instanceof Redirect && e.location === location);
  // The cookie signature stays valid throughout; only the database record changes (authVersion moved on,
  // member or enterprise disabled, ...), which is what a revocation looks like to a page. Every fixed page
  // then recovers through its own fixed target. For the reselect page that target is not its last path
  // segment, and the recovery address is exact: it has no room for a previously selected customer.
  for (const [destination, target] of [['/wecom-sidebar/reply', 'reply'], ['/wecom-sidebar/advisor', 'advisor'],
    ['/wecom-sidebar/arsenal', 'arsenal'], ['/wecom-sidebar/action-log', 'action-log'],
    ['/wecom-sidebar/customer-sandbox', 'customer-sandbox'],
    ['/wecom-sidebar/customer-sandbox/reselect', 'customer-sandbox-reselect']]) {
    await redirectIs(guard(destination), '/wecom?target=' + target);
    await redirectIs(guard(destination, true), '/wecom/status?code=SESSION_IDENTITY_REJECTED');
    session.authVersion = 1;
    const identity = await guard(destination, true);
    assert.equal(identity.enterpriseId, 'synthetic-tenant');
    assert.equal(identity.role, 'sales');
    for (const denied of [
      { ...user, enabled: false }, { ...user, role: 'platform_admin' },
      { ...user, enterprise: { ...user.enterprise, enterpriseStatus: 'disabled' } },
      { ...user, identity: { ...user.identity, enabled: false } },
      { ...user, identity: { ...user.identity, mustChangePassword: true } },
      { ...user, identity: null }, null
    ]) {
      const saved = user; user = denied;
      await redirectIs(guard(destination, true), '/wecom/status?code=SESSION_IDENTITY_REJECTED');
      user = saved;
    }
    session.authVersion = 0;
  }
  await redirectIs(guard('/'), '/login?redirect=%2F');
  await redirectIs(guard('/wecom-sidebar/unlisted'), '/login?redirect=%2Fwecom-sidebar%2Funlisted');
  failure = new Error('database unavailable');
  await assert.rejects(guard('/wecom-sidebar/reply'), e => e === failure);
  assert.doesNotMatch(JSON.stringify(events), /NEVER-LOG-COOKIE|synthetic@|synthetic-tenant|synthetic-user/);
});
