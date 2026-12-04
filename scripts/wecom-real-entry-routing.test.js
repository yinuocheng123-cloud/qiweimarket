const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");

test("phone identity public paths do not expose platform creation, confirmation or ordinary administration", async () => {
  process.env.AUTH_MODE = "required";
  delete require.cache[require.resolve('./typescript-module-loader')];
  const { loadTypescriptModule: load } = require('./typescript-module-loader');
  const middleware = load(path.join(root, 'proxy.ts'), {
    '@/lib/auth/session': { MARKETCLAW_SESSION_COOKIE: 'marketclaw_v1_session', verifyMarketClawSession: async () => null },
    '@/lib/wecom/oauth-observability': { logWecomOAuth: () => {} }
  });
  for (const route of ['/wecom/admin-identity', '/api/wecom/admin-identity/mobile/start', '/api/wecom/admin-identity/mobile/callback']) {
    const response = await middleware.proxy(request(route));
    assert.equal(response.headers.get('location'), null); assert.equal(response.status, 200);
  }
  assert.equal((await middleware.proxy(request('/admin/wecom-identity'))).headers.get('location'), 'https://market.zhengmu.cn/wecom/admin-identity');
  for (const route of ['/api/wecom/admin-identity/start', '/api/wecom/admin-identity/confirm', '/api/wecom/admin-identity/mobile/confirm', '/api/admin'])
    assert.equal((await middleware.proxy(request(route))).status, 401);
  assert.ok((await middleware.proxy(request('/admin/members'))).headers.get('location').includes('/login?'));
});

function request(pathname, userAgent = "Mozilla/5.0", cookie) {
  const nextUrl = new URL(`https://market.zhengmu.cn${pathname}`);
  nextUrl.clone = () => new URL(nextUrl.href);
  return {
    nextUrl,
    headers: { get: name => name.toLowerCase() === "user-agent" ? userAgent : null },
    cookies: { get: name => name === "marketclaw_v1_session" && cookie ? { value: cookie } : undefined }
  };
}

test("all four real WeCom toolbar entries and the customer sandbox start OAuth instead of showing email login", async () => {
  process.env.AUTH_MODE = "required";
  let session = null;
  const events = [];
  const middleware = loadTypescriptModule(path.join(root, "proxy.ts"), {
    "@/lib/auth/session": {
      MARKETCLAW_SESSION_COOKIE: "marketclaw_v1_session",
      verifyMarketClawSession: async () => session
    },
    "@/lib/wecom/oauth-observability": { logWecomOAuth: (event, details) => events.push({ event, details }) }
  });

  const entries = [
    ["/wecom-sidebar/reply", "reply"],
    ["/wecom-sidebar/advisor", "advisor"],
    ["/wecom-sidebar/arsenal", "arsenal"],
    ["/wecom-sidebar/action-log", "action-log"],
    ["/wecom-sidebar/customer-sandbox", "customer-sandbox"]
  ];
  for (const [pathname, target] of entries) {
    const directWecom = await middleware.proxy(request(pathname, "Mozilla/5.0 MicroMessenger/8.0 wxwork/4.1"));
    assert.equal(directWecom.status, 307);
    assert.equal(directWecom.headers.get("location"), `https://market.zhengmu.cn/wecom?target=${target}`);
  }
  assert.ok(events.some(item => item.event === "SMART_REPLY_OAUTH_FALLBACK"));
  assert.equal(events.filter(item => item.event === "WECOM_TOOLBAR_OAUTH_FALLBACK").length, 5);

  const ordinaryBrowser = await middleware.proxy(request("/wecom-sidebar/reply", "Mozilla/5.0 Chrome/140"));
  assert.equal(ordinaryBrowser.status, 307);
  assert.equal(ordinaryBrowser.headers.get("location"), "https://market.zhengmu.cn/wecom?target=reply");

  const personalWechat = await middleware.proxy(request("/wecom-sidebar/reply", "Mozilla/5.0 MicroMessenger/8.0"));
  assert.equal(personalWechat.status, 307);
  assert.equal(personalWechat.headers.get("location"), "https://market.zhengmu.cn/wecom?target=reply");

  for (const [pathname] of entries) {
    const missingCookie = await middleware.proxy(request(`${pathname}?wecomOauth=1`, "Mozilla/5.0 MicroMessenger/8.0 wxwork/4.1"));
    assert.equal(missingCookie.status, 307);
    assert.equal(missingCookie.headers.get("location"), "https://market.zhengmu.cn/wecom/status?code=SESSION_COOKIE_MISSING");
  }
  assert.ok(events.some(item => item.event === "SESSION_COOKIE_MISSING"));

  session = { subject: "enterprise" };
  for (const [pathname, target] of entries) {
    const stale = await middleware.proxy(request(pathname, "Mozilla/5.0 MicroMessenger/8.0 wxwork/4.1", "opaque-stale-session"));
    assert.equal(stale.status, 307);
    assert.equal(stale.headers.get("location"), `https://market.zhengmu.cn/wecom?target=${target}`);
    const desktop = await middleware.proxy(request(pathname, "Mozilla/5.0 Chrome/140", "opaque-session"));
    assert.equal(desktop.status, 200, "existing desktop sessions still use the real page identity checks");
  }
  for (const [pathname] of entries) {
    const accepted = await middleware.proxy(request(`${pathname}?wecomOauth=1`, "Mozilla/5.0 MicroMessenger/8.0 wxwork/4.1", "opaque-session"));
    assert.equal(accepted.status, 200);
  }
  assert.ok(events.some(item => item.event === "SESSION_COOKIE_RETURNED"));
  assert.ok(events.some(item => item.event === "SMART_REPLY_SESSION_ACCEPTED"));
  assert.equal(events.filter(item => item.event === "WECOM_TOOLBAR_SESSION_ACCEPTED").length, 5);
  const unrelated = await middleware.proxy(request("/admin", "Mozilla/5.0"));
  assert.equal(unrelated.status, 200);
  session = null;
  assert.match((await middleware.proxy(request("/admin"))).headers.get("location"), /\/login\?redirect=/);
  assert.equal((await middleware.proxy(request("/api/admin"))).status, 401);
  assert.doesNotMatch(JSON.stringify(events), /opaque-session|opaque-stale-session|Mozilla|MicroMessenger/);
});

test("a manual customer link opens only with a validly signed session; without one it re-enters OAuth through the fixed reselect target and the selection is dropped", async () => {
  process.env.AUTH_MODE = "required";
  process.env.MARKETCLAW_SESSION_SECRET = "synthetic-entry-routing-secret-at-least-32-bytes";
  // Own loader instance: the shared one caches modules by path and would hand back the previous test's
  // proxy together with its session stub. Sessions here are minted and verified by the real session
  // module, so "no valid signature" is decided by the real check and not by a stub returning null.
  delete require.cache[require.resolve("./typescript-module-loader")];
  const { loadTypescriptModule: load } = require("./typescript-module-loader");
  const middleware = load(path.join(root, "proxy.ts"), { "@/lib/wecom/oauth-observability": { logWecomOAuth: () => {} } });
  const { createMarketClawSession } = load(path.join(root, "lib/auth/session.ts"));
  const signed = await createMarketClawSession("synthetic@acceptance.invalid", "enterprise", Date.now(), 1);
  // These claims carry a signature that was made for other claims.
  const forged = `${signed.split(".")[0]}.${(await createMarketClawSession("synthetic-other@acceptance.invalid")).split(".")[1]}`;
  // Correctly signed, but issued nine hours ago against an eight-hour lifetime.
  const expired = await createMarketClawSession("synthetic@acceptance.invalid", "enterprise", Date.now() - 9 * 60 * 60_000, 1);
  const wxwork = "Mozilla/5.0 MicroMessenger/8.0 wxwork/4.1";
  const desktop = "Mozilla/5.0 Chrome/140";
  const sandbox = "/wecom-sidebar/customer-sandbox";
  const reselect = "/wecom-sidebar/customer-sandbox/reselect";
  const manual = "?customerId=synthetic-customer&context=manual";
  const selection = /synthetic-customer|customerId|manual/;
  // Exact location: the selection is dropped, never forwarded into OAuth or kept in a cookie.
  const reauthenticates = async (pathname, target, cookie = signed, userAgent = wxwork) => {
    const response = await middleware.proxy(request(pathname, userAgent, cookie));
    assert.equal(response.status, 307, pathname);
    assert.equal(response.headers.get("location"), `https://market.zhengmu.cn/wecom?target=${target}`, pathname);
    assert.doesNotMatch(String(response.headers.get("set-cookie")), selection, pathname);
  };
  const opens = async (pathname, cookie = signed) => {
    const response = await middleware.proxy(request(pathname, wxwork, cookie));
    assert.equal(response.status, 200, pathname);
    assert.equal(response.headers.get("location"), null, pathname);
    assert.doesNotMatch(String(response.headers.get("set-cookie")), selection, pathname);
  };

  // Signed in: the complete manual selection opens as it is; anything short of it is an ordinary
  // sandbox visit and repeats OAuth under the ordinary sandbox target, as do the other entries.
  for (const query of [manual, "?context=manual&customerId=synthetic-customer"]) await opens(sandbox + query);
  for (const query of ["", "?customerId=synthetic-customer", "?context=manual", "?customerId=&context=manual",
    "?customerId=synthetic-customer&context=native"]) await reauthenticates(sandbox + query, "customer-sandbox");
  for (const target of ["reply", "advisor", "arsenal", "action-log"])
    await reauthenticates(`/wecom-sidebar/${target}${manual}`, target);

  // No cookie, a forged signature or an expired session, in either browser: the same manual link
  // reaches only the fixed reselect target.
  for (const cookie of [null, forged, expired]) for (const userAgent of [wxwork, desktop])
    await reauthenticates(sandbox + manual, "customer-sandbox-reselect", cookie, userAgent);
  // Without a complete selection there is nothing to reselect, and the other entries never use that target.
  for (const query of ["", "?context=manual", "?customerId=&context=manual"])
    await reauthenticates(sandbox + query, "customer-sandbox", null);
  await reauthenticates(`/wecom-sidebar/advisor${manual}`, "advisor", null);

  // The fixed reselect page: an anonymous visit enters OAuth under the same target and loses any query;
  // the OAuth return opens with a valid session and otherwise stops at the status page instead of looping.
  await reauthenticates(reselect + manual, "customer-sandbox-reselect", null);
  await opens(`${reselect}?wecomOauth=1`);
  for (const cookie of [null, forged]) {
    const stopped = await middleware.proxy(request(`${reselect}?wecomOauth=1`, wxwork, cookie));
    assert.equal(stopped.status, 307);
    assert.equal(stopped.headers.get("location"), "https://market.zhengmu.cn/wecom/status?code=SESSION_COOKIE_MISSING");
  }

  assert.match((await middleware.proxy(request("/admin" + manual))).headers.get("location"), /\/login\?redirect=/);
  assert.equal((await middleware.proxy(request("/api/admin" + manual))).status, 401);
});
