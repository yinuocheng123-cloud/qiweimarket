const assert = require('node:assert/strict');
const base = process.argv[2] || 'https://market.zhengmu.cn';
assert.ok(['https://market.zhengmu.cn', 'http://127.0.0.1:3255'].includes(base));
async function get(path, userAgent = 'MARKETCLAW_V149_SYNTHETIC_ROUTE_PROBE') {
  return fetch(base + path, { redirect: 'manual', headers: { Host: 'market.zhengmu.cn', 'User-Agent': userAgent }, signal: AbortSignal.timeout(15000) });
}
(async () => {
  const health = await get('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('x-marketclaw-release'), 'v1.4.9');
  for (const target of ['reply', 'advisor', 'arsenal', 'action-log']) {
    for (const ua of ['Mozilla/5.0 wxwork/4.1 MARKETCLAW_V149_SYNTHETIC_ROUTE_PROBE', 'Mozilla/5.0 MARKETCLAW_V149_SYNTHETIC_ROUTE_PROBE']) {
      const direct = await get('/wecom-sidebar/' + target, ua);
      assert.equal(direct.status, 307);
      const entry = new URL(direct.headers.get('location'), base);
      assert.equal(entry.pathname, '/wecom');
      assert.equal(entry.searchParams.get('target'), target);
    }
    const entry = await get('/wecom?target=' + target);
    assert.ok([302, 307].includes(entry.status));
    const next = new URL(entry.headers.get('location'), base);
    assert.equal(next.pathname, '/api/wecom/oauth/start');
    assert.equal(next.searchParams.get('target'), target);
    const start = await get(next.pathname + next.search);
    assert.equal(start.status, 302);
    const official = new URL(start.headers.get('location'));
    assert.equal(official.origin, 'https://open.weixin.qq.com');
    assert.equal(official.pathname, '/connect/oauth2/authorize');
    assert.equal(official.searchParams.get('redirect_uri'), 'https://market.zhengmu.cn/api/wecom/oauth/callback');
    assert.equal(official.searchParams.get('scope'), 'snsapi_base');
    const missing = await get('/wecom-sidebar/' + target + '?wecomOauth=1');
    const status = new URL(missing.headers.get('location'), base);
    assert.equal(status.pathname, '/wecom/status');
    assert.equal(status.searchParams.get('code'), 'SESSION_COOKIE_MISSING');
    console.log(JSON.stringify({ target, directEntryWithAndWithoutWxwork: 'OAUTH', signedTargetRoute: 'PASS', missingReturnCookie: 'FAIL_CLOSED', realMobileLogin: 'NOT_ASSERTED_BY_PROBE' }));
  }
  assert.equal((await get('/api/admin')).status, 401);
  assert.equal(new URL((await get('/admin')).headers.get('location'), base).pathname, '/login');
  console.log('V149_PRODUCTION_ENTRY_SMOKE=PASS NO_EMPLOYEE_CODE_OR_SESSION_FABRICATED');
})().catch(error => { console.error({ status: 'FAIL', name: error.name, message: error.message }); process.exitCode = 1; });
