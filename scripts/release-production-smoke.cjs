const assert = require("node:assert/strict");

const [base, version, commit] = process.argv.slice(2);
assert.ok(base === "https://market.zhengmu.cn" || /^http:\/\/127\.0\.0\.1:\d{4,5}$/.test(base));
assert.match(version || "", /^v\d+\.\d+\.\d+$/);
assert.match(commit || "", /^[0-9a-f]{40}$/);

async function get(path, userAgent = "MARKETCLAW_RELEASE_SYNTHETIC_ROUTE_PROBE") {
  return fetch(base + path, { redirect: "manual", headers: { Host: "market.zhengmu.cn", "User-Agent": userAgent }, signal: AbortSignal.timeout(15000) });
}

(async () => {
  const health = await get("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("x-marketclaw-release"), version);
  for (const target of ["reply", "advisor", "arsenal", "action-log"]) {
    const direct = await get(`/wecom-sidebar/${target}`, "Mozilla/5.0 wxwork/4.1 MARKETCLAW_RELEASE_PROBE");
    assert.equal(direct.status, 307);
    const entry = new URL(direct.headers.get("location"), base);
    assert.equal(entry.pathname, "/wecom"); assert.equal(entry.searchParams.get("target"), target);
    const oauth = await get(`/wecom?target=${target}`);
    assert.ok([302, 307].includes(oauth.status));
    const start = new URL(oauth.headers.get("location"), base);
    assert.equal(start.pathname, "/api/wecom/oauth/start"); assert.equal(start.searchParams.get("target"), target);
  }
  assert.equal((await get("/api/admin")).status, 401);
  assert.equal((await get("/login")).status, 200);
  for (const target of ["/admin", "/"]) {
    const result = await get(target);
    assert.equal(result.status, 307);
    const login = new URL(result.headers.get("location"), base);
    assert.equal(login.pathname, "/login");
    assert.equal(login.searchParams.get("redirect"), target);
  }
  console.log(JSON.stringify({ status: "PASS", version, commit, health: true, loginEntry: true,
    administratorEntry: true, salesEntry: true, toolbarRoutes: 4, employeeOAuthCodeSubmitted: false }));
})().catch(error => { console.error({ status: "FAIL", name: error.name, message: error.message }); process.exitCode = 1; });
