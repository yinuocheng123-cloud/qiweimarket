const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");

test("builds the four approved toolbar URLs from the configured origin", async () => {
  const moduleUrl = pathToFileURL(path.join(root, "lib/wecom-toolbar-configuration.ts")).href;
  const { buildWecomToolbarConfiguration, currentAppOrigin } = await import(moduleUrl);
  assert.equal(currentAppOrigin({ APP_ORIGIN: "https://example.invalid/base", WECOM_APP_ORIGIN: "https://fallback.invalid" }), "https://example.invalid");
  assert.equal(currentAppOrigin({ WECOM_APP_ORIGIN: "https://fallback.invalid" }), "https://fallback.invalid");
  assert.deepEqual(buildWecomToolbarConfiguration("https://example.invalid/base"), [
    { name: "智能回复", path: "/wecom", url: "https://example.invalid/wecom" },
    { name: "参谋部", path: "/wecom-sidebar/advisor", url: "https://example.invalid/wecom-sidebar/advisor" },
    { name: "武器库", path: "/wecom-sidebar/arsenal", url: "https://example.invalid/wecom-sidebar/arsenal" },
    { name: "跟进记录", path: "/wecom-sidebar/action-log", url: "https://example.invalid/wecom-sidebar/action-log" }
  ]);
  assert.throws(() => currentAppOrigin({}), /APP_ORIGIN_MISSING/);
  assert.throws(() => buildWecomToolbarConfiguration("javascript:alert(1)"), /APP_ORIGIN_INVALID/);
});

test("routes the smart reply toolbar entry through WeCom OAuth without an email login detour", () => {
  const wecomEntry = fs.readFileSync(path.join(root, "app/wecom/page.tsx"), "utf8");
  const oauthStart = fs.readFileSync(path.join(root, "app/api/wecom/oauth/start/route.ts"), "utf8");
  const oauthCallback = fs.readFileSync(path.join(root, "app/api/wecom/oauth/callback/route.ts"), "utf8");
  assert.match(wecomEntry, /redirect\("\/api\/wecom\/oauth\/start"\)/);
  assert.match(oauthStart, /connect\/oauth2\/authorize/);
  assert.match(oauthStart, /scope", "snsapi_base"/);
  assert.match(oauthCallback, /getTrustedEmployeeIdentity\(code\)/);
  assert.match(oauthCallback, /wecomEmployeeBinding\.findUnique/);
  assert.match(oauthCallback, /wecom-sidebar\/reply/);
  assert.doesNotMatch(wecomEntry + oauthStart + oauthCallback, /redirect\([^\n]*\/login/);
});

test("keeps the helper manual and exposes every required copy action", () => {
  const component = fs.readFileSync(path.join(root, "components/admin/wecom-toolbar-configuration.tsx"), "utf8");
  const page = fs.readFileSync(path.join(root, "app/admin/wecom-toolbar/page.tsx"), "utf8");
  assert.match(component, /复制全部配置/);
  assert.match(component, /复制名称/);
  assert.match(component, /复制 URL/);
  assert.match(component, /MarketClaw 固有入口会保留/);
  assert.match(component, /客户联系.*聊天工具栏管理.*配置应用页面/s);
  assert.match(page, /currentAppOrigin\(\)/);
  assert.doesNotMatch(component + page, /qyapi|access_token|agent\/set|fetch\(/i);
});

test("platform administrators receive only the static toolbar helper", () => {
  const platformPage = fs.readFileSync(path.join(root, "app/platform/wecom-toolbar/page.tsx"), "utf8");
  const platformShell = fs.readFileSync(path.join(root, "components/platform/platform-shell.tsx"), "utf8");
  const platformHome = fs.readFileSync(path.join(root, "app/platform/page.tsx"), "utf8");
  const platformLayout = fs.readFileSync(path.join(root, "app/platform/layout.tsx"), "utf8");
  assert.match(platformPage, /requirePlatformAdminIdentity\(\)/);
  assert.match(platformPage, /buildWecomToolbarConfiguration\(currentAppOrigin\(\)\)/);
  assert.match(platformPage, /WecomToolbarConfiguration/);
  assert.match(platformShell, /\/platform\/wecom-toolbar/);
  assert.match(platformHome, /PlatformShell/);
  assert.match(platformLayout, /requirePlatformAdminIdentity\(\)/);
  assert.doesNotMatch(platformPage, /\/api\/admin|useAdmin|requireAdminIdentity|requireApplicationIdentity|prisma|customer|knowledge|member/i);
});
