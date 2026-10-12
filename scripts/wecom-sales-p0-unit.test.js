const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");
const load = file => loadTypescriptModule(path.join(__dirname, "..", file));
const { proposeFollowup, validateFollowupFields, confirmedText, ContextRevision, SALES_TABS } = load("lib/sales/conversation.ts");
const { salesRequest } = load("lib/sales/request.ts");
const { salesError, SalesFlowError } = load("lib/sales/api-error.ts");
const { WecomProviderError } = load("lib/wecom/provider-client.ts");
test("four entrances with advisor secondary customer view", () => assert.deepEqual(SALES_TABS.map(x => x.label), ["智能回复", "参谋部", "武器库", "跟进记录"]));
test("extract source spans without inventing facts", () => {
  const source = "武汉项目需要木门，规模170多户。预算50万元。下月交付。采购经理担心色差。客户决定先看样。明天报价。我们会发样品";
  const fields = proposeFollowup(source);
  for (const [key, value] of Object.entries(fields)) if (key !== "summary") for (const span of value.split("；").filter(Boolean)) assert.ok(source.includes(span));
  for (const key of ["project", "requirements", "quantities", "budget", "timing", "stakeholders", "decisions", "objections", "commitments", "nextAction"]) assert.ok(fields[key], key);
});
test("questions and conditional statements stay source proposals, not declarations", () => {
  const fields = proposeFollowup("如果预算50万元可以做吗？不能保证月底交付。");
  assert.match(fields.budget, /如果/); assert.match(fields.timing, /不能保证/);
});
test("edit validation rejects empty summary, missing fields, excess length", () => {
  const fields = proposeFollowup("客户需要木门");
  assert.throws(() => validateFollowupFields({ ...fields, summary: " " }));
  assert.throws(() => validateFollowupFields({ summary: "x" }));
  assert.throws(() => validateFollowupFields({ ...fields, project: "x".repeat(1501) }));
  assert.equal(validateFollowupFields({ ...fields, summary: " 已核实 " }).summary, "已核实");
  assert.match(confirmedText(fields), /客户需要木门/);
});
test("A → B → A rejects both previous requests even with same customer ID", () => {
  const clock = new ContextRevision(); const firstA = clock.advance(); const b = clock.advance(); const secondA = clock.advance();
  assert.equal(clock.current(firstA), false); assert.equal(clock.current(b), false); assert.equal(clock.current(secondA), true);
});
test("request boundary rejects cross-origin, text/plain, malformed JSON and oversize", async () => {
  const req = (body, type = "application/json", origin = "http://local.test") => new Request("http://local.test/api/sales/followups", { method: "POST", headers: { "Content-Type": type, origin }, body });
  assert.deepEqual(await salesRequest(req('{"action":"ignore"}')), { action: "ignore" });
  await assert.rejects(salesRequest(req("{}", "text/plain")));
  await assert.rejects(salesRequest(req("{}", "application/json", "http://foreign.test")));
  await assert.rejects(salesRequest(req("{")));
  await assert.rejects(salesRequest(req('"' + "a".repeat(65536) + '"')));
});
test("errors expose classifications only, not credentials or provider payloads", async () => {
  for (const [error, code] of [[new WecomProviderError("WECOM_701008"), "LICENSE_INVALID"], [new WecomProviderError("CONTACT_MEMBER_FORBIDDEN"), "MEMBER_FORBIDDEN"], [new Error("secret_token_dont_emit"), "NETWORK_ERROR"], [new SalesFlowError("AI_UNAVAILABLE", 503, "AI建议暂时无法生成"), "AI_UNAVAILABLE"]]) {
    const body = await salesError(error).json(); assert.equal(body.code, code); assert.ok(!JSON.stringify(body).includes("secret_token_dont_emit"));
  }
});
