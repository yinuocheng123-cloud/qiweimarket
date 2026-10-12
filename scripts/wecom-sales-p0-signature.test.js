const test = require("node:test"), assert = require("node:assert/strict"), path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");
const auth = loadTypescriptModule(path.join(__dirname, "../lib/auth-mode.ts"));
const provider = loadTypescriptModule(path.join(__dirname, "../lib/wecom/provider-client.ts"));
let mode = "ok", calls = 0;
const route = loadTypescriptModule(path.join(__dirname, "../app/api/wecom/js-sdk-signature/route.ts"), {
  "@/lib/auth-mode": { ...auth, requireApplicationIdentity: async () => { if (mode === "login") throw new auth.AuthenticationRequiredError(); return { userId: "user-a", enterpriseId: "enterprise-a" }; } },
  "@/lib/wecom/configuration": { configuredSuiteId: () => "suite-a", thirdPartyConfiguration: () => ({ appOrigin: "https://local.test" }) },
  "@/lib/prisma": { prisma: { wecomEmployeeBinding: { findMany: async ({ where }) => { assert.equal(where.enterpriseId, "enterprise-a"); assert.equal(where.userId, "user-a"); assert.equal(where.suiteId, "suite-a"); return mode === "member" ? [] : [{ corpId: "corp-a", authorization: { authorizationStatus: mode === "cancelled" ? "cancelled" : "active", cancelledAt: null, agentId: "1000005" } }]; } } } },
  "@/lib/wecom/provider-client": { ...provider, createJsSdkSignature: async (corp, url) => { calls++; assert.equal(corp, "corp-a"); assert.equal(new URL(url).hash, ""); if (mode === "license") throw new provider.WecomProviderError("WECOM_701008"); return { signature: "synthetic-page-signature", timestamp: 1, nonceStr: "synthetic" }; } }
});
const request = (url = "https://local.test/wecom-sidebar/reply#part") => new Request("https://local.test/api/wecom/js-sdk-signature", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "agent", url, enterpriseId: "foreign" }) });
test("SDK signature stays under session tenant and permitted page origin", async () => {
  assert.equal((await route.POST(request())).status, 200);
  const before = calls; assert.equal((await route.POST(request("https://foreign.test/wecom-sidebar/reply"))).status, 403); assert.equal((await route.POST(request("https://local.test/platform"))).status, 403); assert.equal(calls, before);
});
test("SDK classifies missing login, missing member, inactive auth and unavailable license", async () => {
  for (const [failure, code] of [["login", "AUTH_INVALID"], ["member", "MEMBER_FORBIDDEN"], ["cancelled", "AUTH_INVALID"], ["license", "LICENSE_INVALID"]]) { mode = failure; const result = await route.POST(request()); assert.equal((await result.json()).code, code); assert.ok(result.status >= 400); }
});
