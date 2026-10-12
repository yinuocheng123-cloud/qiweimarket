const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");
let inactive = false;
const provider = loadTypescriptModule(path.join(__dirname, "../lib/wecom/provider-client.ts"), {
  "@/lib/prisma": { prisma: {
    wecomSuiteCredential: { findUnique: async () => ({ suiteTicketCiphertext: "cipher" }) },
    wecomAuthorization: { findUnique: async () => ({ authorizationStatus: inactive ? "cancelled" : "active", cancelledAt: null, permanentCodeCiphertext: "cipher" }) }
  } }, "@/lib/wecom/configuration": { thirdPartyConfiguration: () => ({ suiteId: "synthetic-suite", suiteSecret: "synthetic-only" }) },
  "@/lib/wecom/secret-store": { decryptWecomCredential: () => "synthetic-only" }
});
function fetcher(pages) { return async (input, init) => {
  const url = new URL(input); assert.equal(url.origin, "https://qyapi.weixin.qq.com"); assert.ok(init.signal);
  let result;
  if (url.pathname.endsWith("get_suite_token")) result = { suite_access_token: "synthetic-suite-token", expires_in: 7200 };
  else if (url.pathname.endsWith("get_corp_token")) result = { access_token: "synthetic-corp-token", expires_in: 7200 };
  else { assert.equal(url.pathname, "/cgi-bin/externalcontact/get"); assert.equal(url.searchParams.get("external_userid"), "external-a"); result = pages(url.searchParams.get("cursor")); }
  return new Response(JSON.stringify(result), { status: 200 });
}; }
test("provider verifies external ID and bound follower, including pagination", async () => {
  const seen = [];
  const result = await provider.getVerifiedExternalContact("corp-a", "member-a", "external-a", fetcher(cursor => { seen.push(cursor); return { external_contact: { external_userid: "external-a", name: "合法客户", avatar: "not-returned" }, follow_user: [{ userid: cursor ? "member-a" : "other-member" }], next_cursor: cursor ? "" : "next" }; }));
  assert.deepEqual(result, { name: "合法客户" }); assert.deepEqual(seen, ["", "next"]);
});
test("provider rejects other member and wrong contact instead of trusting name", async () => {
  await assert.rejects(provider.getVerifiedExternalContact("corp-a", "member-a", "external-a", fetcher(() => ({ external_contact: { external_userid: "external-a", name: "同名客户" }, follow_user: [{ userid: "other-member" }] }))), error => error.code === "CONTACT_MEMBER_FORBIDDEN");
  await assert.rejects(provider.getVerifiedExternalContact("corp-a", "member-a", "external-a", fetcher(() => ({ external_contact: { external_userid: "foreign", name: "同名客户" }, follow_user: [{ userid: "member-a" }] }))), error => error.code === "CONTACT_INVALID");
});
test("missing optional display name does not erase a verified customer identity", async () => {
  const result = await provider.getVerifiedExternalContact("corp-a", "member-a", "external-a", fetcher(() => ({ external_contact: { external_userid: "external-a" }, follow_user: [{ userid: "member-a" }] })));
  assert.deepEqual(result, { name: "" });
});
test("provider preserves license failure code without exposing provider message", async () => {
  await assert.rejects(provider.getVerifiedExternalContact("corp-a", "member-a", "external-a", fetcher(() => ({ errcode: 701008, errmsg: "private-provider-detail" }))), error => error.code === "WECOM_701008" && !error.message.includes("private"));
});
test("cancelled authorization is rechecked even when access token is cached", async () => {
  inactive = true;
  await assert.rejects(provider.getVerifiedExternalContact("corp-a", "member-a", "external-a", async () => { throw new Error("must not call provider"); }), error => error.code === "AUTHORIZATION_INACTIVE");
});
test("automatic sales onboarding requires an exact official scope member; malformed replies deny", async () => {
  inactive = false;
  provider.clearWecomProviderCaches();
  const reply = value => async input => {
    const pathname = new URL(input).pathname;
    if (pathname.endsWith("get_suite_token")) return new Response(JSON.stringify({ suite_access_token: "synthetic-scope-suite", expires_in: 7200 }));
    if (pathname.endsWith("get_corp_token")) return new Response(JSON.stringify({ access_token: "synthetic-scope-corp", expires_in: 7200 }));
    assert.equal(pathname, "/cgi-bin/externalcontact/get_follow_user_list");
    return new Response(JSON.stringify(value));
  };
  assert.equal(await provider.isAuthorizedSalesMember("corp-a", "member-a", reply({ follow_user: ["member-a"] })), true);
  assert.equal(await provider.isAuthorizedSalesMember("corp-a", "member-a", reply({ follow_user: ["other", { name: "member-a" }] })), false);
  assert.equal(await provider.isAuthorizedSalesMember("corp-a", "member-a", reply({})), false);
  await assert.rejects(provider.isAuthorizedSalesMember("corp-a", "member-a", reply({ errcode: 48002, errmsg: "private" })), error => error.code === "WECOM_48002");
});
