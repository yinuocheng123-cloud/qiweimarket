const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");

test("formal transition action renders only for a platform administrator in an existing bound enterprise", () => {
  const ts = require("typescript"), Module = require("node:module"), React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const filename = path.join(root, "components/admin/wecom-toolbar-configuration.tsx");
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
  }).outputText;
  const component = new Module(filename, module); component.filename = filename;
  component.paths = Module._nodeModulePaths(path.dirname(filename)); component._compile(code, filename);
  const status = { enterpriseName: "Synthetic", connection: "permission_incomplete", corpId: "corp-synthetic", memberCount: 2,
    permissionStatus: "尚未取得", lastSyncAt: null, canConnect: true };
  const render = input => renderToStaticMarkup(React.createElement(component.exports.WecomConnectionOverview, { status: input, items: [] }));
  assert.match(render(status), /href="\/api\/admin\/wecom\/connect\?transition=formal"/);
  assert.match(render(status), /保留原企业、成员绑定和业务数据/);
  assert.doesNotMatch(render({ ...status, canConnect: false }), /transition=formal/);
  assert.doesNotMatch(render({ ...status, corpId: null }), /transition=formal/);
});

test("builds one MarketClaw entry from the configured origin", () => {
  const oauthEntry = loadTypescriptModule(path.join(root, "lib/wecom/oauth-entry.ts"));
  const { buildWecomToolbarConfiguration, currentAppOrigin } = loadTypescriptModule(path.join(root, "lib/wecom-toolbar-configuration.ts"), {
    "@/lib/wecom/oauth-entry": oauthEntry
  });
  assert.equal(currentAppOrigin({ APP_ORIGIN: "https://example.invalid/base", WECOM_APP_ORIGIN: "https://fallback.invalid" }), "https://example.invalid");
  assert.equal(currentAppOrigin({ WECOM_APP_ORIGIN: "https://fallback.invalid" }), "https://fallback.invalid");
  assert.deepEqual(buildWecomToolbarConfiguration("https://example.invalid/base"), [
    { name: "MarketClaw", path: "/wecom?target=reply", url: "https://example.invalid/wecom?target=reply" }
  ]);
  assert.throws(() => currentAppOrigin({}), /APP_ORIGIN_MISSING/);
  assert.throws(() => buildWecomToolbarConfiguration("javascript:alert(1)"), /APP_ORIGIN_INVALID/);
});

test("routes every toolbar entry through WeCom OAuth and returns to its own function", () => {
  const wecomEntry = fs.readFileSync(path.join(root, "app/wecom/page.tsx"), "utf8");
  const oauthStart = fs.readFileSync(path.join(root, "app/api/wecom/oauth/start/route.ts"), "utf8");
  const oauthCallback = fs.readFileSync(path.join(root, "app/api/wecom/oauth/callback/route.ts"), "utf8");
  assert.match(wecomEntry, /api\/wecom\/oauth\/start\?target=/);
  assert.match(oauthStart, /connect\/oauth2\/authorize/);
  assert.match(oauthStart, /scope", "snsapi_base"/);
  assert.match(oauthStart, /createWecomOAuthBrowserState\(targetName\)/);
  assert.match(oauthCallback, /getTrustedEmployeeIdentity\(code\)/);
  assert.match(oauthCallback, /wecomEmployeeBinding\.findUnique/);
  assert.match(oauthCallback, /wecomOAuthDestination\(oauthTarget!\)/);
  assert.doesNotMatch(wecomEntry + oauthStart + oauthCallback, /redirect\([^\n]*\/login/);
});

test("keeps platform helper while enterprise administrators see connection state and exact copyable production links", () => {
  const component = fs.readFileSync(path.join(root, "components/admin/wecom-toolbar-configuration.tsx"), "utf8");
  const page = fs.readFileSync(path.join(root, "app/admin/wecom-toolbar/page.tsx"), "utf8");
  assert.match(component, /一键复制统一入口配置/);
  assert.match(component, /统一入口已生成/);
  assert.match(component, /生成配置不代表企微已安装或已添加入口/);
  assert.match(component, /企业微信后台只需添加一次/);
  assert.match(component, /当前为内部验收环境，未连接真实企业微信/);
  assert.match(component, /企业微信授权后，连接状态和功能入口将自动同步/);
  assert.match(component, /<WecomToolbarConfiguration items=\{items\}/);
  assert.doesNotMatch(component, /复制全部配置|复制对应链接/);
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

test("signs the OAuth destination into state and rejects destination tampering", () => {
  process.env.MARKETCLAW_SESSION_SECRET = "toolbar-oauth-test-secret-32-bytes-minimum";
  const oauthEntry = loadTypescriptModule(path.join(root, "lib/wecom/oauth-entry.ts"));
  const browserState = loadTypescriptModule(path.join(root, "lib/wecom/browser-state.ts"), {
    "@/lib/wecom/oauth-entry": oauthEntry
  });
  const now = 1_790_000_000_000;
  const state = browserState.createWecomOAuthBrowserState("advisor", now);
  assert.equal(browserState.verifiedWecomOAuthTarget(state, now + 1_000), "advisor");
  assert.equal(browserState.verifiedWecomOAuthTarget(state.replace(".advisor.", ".arsenal."), now + 1_000), null);
  assert.equal(browserState.verifiedWecomOAuthTarget(state, now + 11 * 60_000), null);
});

test("starts OAuth with the requested allowlisted function and safe reply fallback", async () => {
  process.env.MARKETCLAW_SESSION_SECRET = "toolbar-oauth-test-secret-32-bytes-minimum";
  const oauthEntry = loadTypescriptModule(path.join(root, "lib/wecom/oauth-entry.ts"));
  const browserState = loadTypescriptModule(path.join(root, "lib/wecom/browser-state.ts"), {
    "@/lib/wecom/oauth-entry": oauthEntry
  });
  const route = loadTypescriptModule(path.join(root, "app/api/wecom/oauth/start/route.ts"), {
    "@/lib/wecom/configuration": { thirdPartyConfiguration: () => ({ suiteId: "suite-test", appOrigin: "https://market.zhengmu.cn" }) },
    "@/lib/wecom/browser-state": browserState,
    "@/lib/wecom/oauth-observability": { logWecomOAuth: () => undefined, wecomOAuthCorrelation: async () => "correlation" },
    "@/lib/wecom/oauth-entry": oauthEntry
  });
  const manual = "&customerId=synthetic-customer&context=manual";
  for (const [query, target] of [
    ["reply", "reply"], ["advisor", "advisor"], ["arsenal", "arsenal"], ["action-log", "action-log"],
    [`customer-sandbox${manual}`, "customer-sandbox"], [`foreign${manual}`, "reply"],
    [encodeURIComponent("https://foreign.invalid/wecom-sidebar/customer-sandbox"), "reply"],
    // The reselect start signs only its fixed target name; the page path is not a target and falls back to reply.
    [`customer-sandbox-reselect${manual}`, "customer-sandbox-reselect"],
    [encodeURIComponent("/wecom-sidebar/customer-sandbox/reselect"), "reply"]
  ]) {
    const response = await route.GET({ nextUrl: new URL(`https://market.zhengmu.cn/api/wecom/oauth/start?target=${query}`) });
    assert.equal(response.status, 302);
    const location = new URL(response.headers.get("location"));
    assert.equal(location.origin, "https://open.weixin.qq.com");
    assert.equal(browserState.verifiedWecomOAuthTarget(location.searchParams.get("state")), target);
    assert.equal(location.searchParams.get("scope"), "snsapi_base");
    assert.doesNotMatch(location.href + response.headers.get("set-cookie"), /synthetic-customer|customerId|manual/);
  }
});

test("documents the exact enterprise onboarding toolbar SOP", () => {
  const sop = fs.readFileSync(path.join(root, "marketclaw_master.md"), "utf8");
  for (const value of [
    "智能回复 | `https://market.zhengmu.cn/wecom?target=reply`",
    "客户参谋 | `https://market.zhengmu.cn/wecom?target=advisor`",
    "销售武器 | `https://market.zhengmu.cn/wecom?target=arsenal`",
    "跟进记录 | `https://market.zhengmu.cn/wecom?target=action-log`",
    "进入对应应用的聊天工具栏配置",
    "点击“复制链接”，确认页面提示“复制成功”"
  ]) assert.match(sop, new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(sop, /先由已开通的员工在真实企业微信客户聊天中打开“智能回复”/);
  assert.match(sop, /不得按姓名、邮箱或浏览器参数猜测身份/);
});
