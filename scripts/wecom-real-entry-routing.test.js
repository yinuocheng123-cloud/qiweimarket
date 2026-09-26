const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");

function request(pathname, userAgent = "Mozilla/5.0", cookie) {
  const nextUrl = new URL(`https://market.zhengmu.cn${pathname}`);
  nextUrl.clone = () => new URL(nextUrl.href);
  return {
    nextUrl,
    headers: { get: name => name.toLowerCase() === "user-agent" ? userAgent : null },
    cookies: { get: name => name === "marketclaw_v1_session" && cookie ? { value: cookie } : undefined }
  };
}

test("real WeCom smart reply entry starts OAuth instead of showing email login", async () => {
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

  const directWecom = await middleware.proxy(request("/wecom-sidebar/reply", "Mozilla/5.0 MicroMessenger/8.0 wxwork/4.1"));
  assert.equal(directWecom.status, 307);
  assert.equal(directWecom.headers.get("location"), "https://market.zhengmu.cn/wecom");
  assert.ok(events.some(item => item.event === "SMART_REPLY_OAUTH_FALLBACK"));

  const ordinaryBrowser = await middleware.proxy(request("/wecom-sidebar/reply", "Mozilla/5.0 Chrome/140"));
  assert.equal(ordinaryBrowser.status, 307);
  assert.match(ordinaryBrowser.headers.get("location"), /\/login\?redirect=/);

  const personalWechat = await middleware.proxy(request("/wecom-sidebar/reply", "Mozilla/5.0 MicroMessenger/8.0"));
  assert.equal(personalWechat.status, 307);
  assert.match(personalWechat.headers.get("location"), /\/login\?redirect=/);

  const missingCookie = await middleware.proxy(request("/wecom-sidebar/reply?wecomOauth=1", "Mozilla/5.0 MicroMessenger/8.0 wxwork/4.1"));
  assert.equal(missingCookie.status, 307);
  assert.equal(missingCookie.headers.get("location"), "https://market.zhengmu.cn/wecom/status?code=SESSION_COOKIE_MISSING");
  assert.ok(events.some(item => item.event === "SESSION_COOKIE_MISSING"));

  session = { subject: "enterprise" };
  const accepted = await middleware.proxy(request("/wecom-sidebar/reply?wecomOauth=1", "Mozilla/5.0 MicroMessenger/8.0 wxwork/4.1", "opaque-session"));
  assert.equal(accepted.status, 200);
  assert.ok(events.some(item => item.event === "SESSION_COOKIE_RETURNED"));
  assert.ok(events.some(item => item.event === "SMART_REPLY_SESSION_ACCEPTED"));
});
