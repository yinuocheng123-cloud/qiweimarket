const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { chromium } = require('playwright');
const { loadTypescriptModule } = require('./typescript-module-loader');

assert.notEqual(process.env.NODE_ENV, 'production');
const database = new URL(process.env.DATABASE_URL || '');
assert.equal(database.hostname, '127.0.0.1');
assert.equal(database.pathname, '/marketclaw_v149_acceptance');
const base = 'http://127.0.0.1:33529';
const suffix = crypto.randomBytes(6).toString('hex');
const email = `entry-${suffix}@acceptance.invalid`;
const tenantId = `entry-tenant-${suffix}`;
const identityId = `entry-identity-${suffix}`;
const userId = `entry-user-${suffix}`;
const db = new PrismaClient();
const sessions = loadTypescriptModule(path.resolve(__dirname, '../lib/auth/session.ts'));

(async () => {
  let browser;
  try {
    await db.enterprise.create({ data: { id: tenantId, name: 'LOCAL SYNTHETIC ENTRY ACCEPTANCE' } });
    await db.unifiedUser.create({ data: { id: identityId, name: 'Synthetic member', email, passwordHash: 'not-a-login-credential', authVersion: 1 } });
    await db.user.create({ data: { id: userId, name: 'Synthetic member', email, enterpriseId: tenantId, identityId, role: 'sales', authVersion: 1 } });
    const stale = await sessions.createMarketClawSession(email, 'enterprise', Date.now(), 0);
    const fresh = await sessions.createMarketClawSession(email, 'enterprise', Date.now(), 1);
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    for (const target of ['reply', 'advisor', 'arsenal', 'action-log']) {
      for (const userAgent of ['Mozilla/5.0 MicroMessenger/8.0 wxwork/4.1 LOCAL_SYNTHETIC', 'Mozilla/5.0 LOCAL_SYNTHETIC']) {
        for (const cookie of [null, stale]) {
          const context = await browser.newContext({ userAgent, viewport: { width: 390, height: 844 } });
          if (cookie) await context.addCookies([{ name: sessions.MARKETCLAW_SESSION_COOKIE, value: cookie, url: base }]);
          const page = await context.newPage();
          const paths = [];
          page.on('request', request => { if (request.isNavigationRequest()) paths.push(new URL(request.url()).pathname); });
          // Observe the actual server 302, then close the page at the provider boundary.
          // Playwright route handlers do not intercept every URL in an HTTP redirect chain.
          // No provider identity or callback is fabricated by this browser test.
          const startResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/wecom/oauth/start');
          const navigation = page.goto(base + '/wecom-sidebar/' + target, { waitUntil: 'load' }).catch(() => null);
          const response = await startResponse;
          assert.equal(response.status(), 302);
          const destination = new URL(response.headers().location);
          assert.equal(destination.origin, 'https://open.weixin.qq.com');
          assert.equal(destination.pathname, '/connect/oauth2/authorize');
          assert.equal(destination.searchParams.get('redirect_uri'), base + '/api/wecom/oauth/callback');
          assert.ok(destination.searchParams.get('state').includes('.' + target + '.'));
          assert.ok(paths.includes('/wecom'), 'entry page missing: ' + JSON.stringify(paths));
          assert.ok(paths.includes('/api/wecom/oauth/start'), 'OAuth start missing: ' + JSON.stringify(paths));
          assert.ok(!paths.includes('/login'), 'unexpected login detour');
          await context.close();
          await navigation;
        }
      }
      for (const [cookie, accepted] of [[fresh, true], [stale, false], ['invalid-synthetic-cookie', false]]) {
        const context = await browser.newContext({ userAgent: 'Mozilla/5.0 wxwork/4.1 LOCAL_SYNTHETIC', viewport: { width: 390, height: 844 } });
        await context.addCookies([{ name: sessions.MARKETCLAW_SESSION_COOKIE, value: cookie, url: base }]);
        const page = await context.newPage();
        await page.goto(base + '/wecom-sidebar/' + target + '?wecomOauth=1', { waitUntil: 'load' });
        if (accepted) {
          await page.getByRole('heading', { name: 'LOCAL SYNTHETIC ENTRY ACCEPTANCE', exact: true }).waitFor();
          assert.equal(new URL(page.url()).pathname, '/wecom-sidebar/' + target);
          assert.equal((await page.request.get(base + '/api/admin')).status(), 403);
        } else {
          assert.equal(new URL(page.url()).pathname, '/wecom/status');
          assert.equal(new URL(page.url()).searchParams.get('code'), cookie === stale ? 'SESSION_IDENTITY_REJECTED' : 'SESSION_COOKIE_MISSING');
        }
        await context.close();
      }
      console.log(JSON.stringify({ target, noCookie: 'OAUTH', staleCookie: 'OAUTH', missingWxworkUA: 'OAUTH', freshSyntheticSession: 'CORRECT_LOCAL_TENANT', rejectedReturn: 'FAIL_CLOSED_NO_LOOP', realMobileOAuth: 'NOT_TESTED_BY_LOCAL_BROWSER' }));
    }
  } finally {
    if (browser) await browser.close();
    await db.user.deleteMany({ where: { id: userId } });
    await db.unifiedUser.deleteMany({ where: { id: identityId } });
    await db.enterprise.deleteMany({ where: { id: tenantId } });
    await db.$disconnect();
  }
})().catch(error => { console.error({ name: error.name, message: error.message }); process.exitCode = 1; });
