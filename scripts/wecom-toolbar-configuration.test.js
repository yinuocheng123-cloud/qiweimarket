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
    { name: "智能回复", path: "/wecom-sidebar/reply", url: "https://example.invalid/wecom-sidebar/reply" },
    { name: "客户参谋", path: "/wecom-sidebar/advisor", url: "https://example.invalid/wecom-sidebar/advisor" },
    { name: "销售武器", path: "/wecom-sidebar/arsenal", url: "https://example.invalid/wecom-sidebar/arsenal" },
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

test("keeps platform helper while enterprise administrators see connection state and exact copyable production links", () => {
  const component = fs.readFileSync(path.join(root, "components/admin/wecom-toolbar-configuration.tsx"), "utf8");
  const page = fs.readFileSync(path.join(root, "app/admin/wecom-toolbar/page.tsx"), "utf8");
  assert.match(component, /复制全部配置/);
  assert.match(component, /复制名称/);
  assert.match(component, /复制 URL/);
  assert.match(component, /MarketClaw 固有入口会保留/);
  assert.match(component, /当前为内部验收环境，未连接真实企业微信/);
  assert.match(component, /企业微信授权后，连接状态和功能入口将自动同步/);
  assert.match(component, /复制对应链接，粘贴到企业微信聊天工具栏配置中。/);
  assert.match(component, /复制链接/);
  assert.match(component, /setNotice\("复制成功"\)/);
  assert.match(component, /writeClipboard\(item\.url\)/);
  assert.match(page, /wecomAuthorization\.findFirst/);
  assert.match(page, /buildWecomToolbarConfiguration\("https:\/\/market\.zhengmu\.cn"\)/);
  assert.match(page, /items=\{toolbarItems\}/);
  assert.doesNotMatch(page, /currentAppOrigin|APP_ORIGIN/);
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

test("documents the exact enterprise onboarding toolbar SOP", () => {
  const sop = fs.readFileSync(path.join(root, "marketclaw_master.md"), "utf8");
  for (const value of [
    "智能回复 | `https://market.zhengmu.cn/wecom-sidebar/reply`",
    "客户参谋 | `https://market.zhengmu.cn/wecom-sidebar/advisor`",
    "销售武器 | `https://market.zhengmu.cn/wecom-sidebar/arsenal`",
    "跟进记录 | `https://market.zhengmu.cn/wecom-sidebar/action-log`",
    "进入对应应用的聊天工具栏配置",
    "点击“复制链接”，确认页面提示“复制成功”"
  ]) assert.match(sop, new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(sop, /不修改 MarketClaw OAuth、企业授权、成员绑定、租户隔离或页面权限/);
});
