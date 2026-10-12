const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");
let fault = ""; let received; let materials = []; let aiCalls = 0;
const auth = loadTypescriptModule(path.join(__dirname, "../lib/auth-mode.ts"));
const analysis = { replies: { short: "短", standard: "标准", detailed: "详细" }, recommendedArsenalIds: ["allowed-material"], knowledgeCitations: [],
  realNeed: "确认方案", possibility: "待核对", risks: ["待核对"], recommendedAction: "确认下一步", strategy: "先核对事实", summary: "本次沟通摘要" };
const route = loadTypescriptModule(path.join(__dirname, "../app/api/sales/analyze/route.ts"), {
  "@/lib/auth-mode": { ...auth, requireApplicationIdentity: async () => { if (fault === "auth") throw new auth.AuthenticationRequiredError(); if (fault === "role") throw new auth.AuthorizationRequiredError(); return { userId: "sales-a", enterpriseId: "tenant-a" }; } },
  "@/lib/sales/followup-store": {
    salesCustomer: async (actor, id) => { assert.equal(actor.enterpriseId, "tenant-a"); assert.equal(id, "customer-a"); return {
      id, businessPackId: "pack-a", stage: "deep_following", coreNeed: "确认方案", obstacle: "待核对",
      stakeholderRead: "负责人参与", lastCommunication: "上次已沟通", risk: "待核对", opportunity: "可继续推进", nextAction: "确认下一步",
      currentStage: { label: "深入跟进" }
    }; },
    followupHistory: async () => ({ confirmed: [{ fields: { summary: "销售确认的事实" } }], previousRecords: [] })
  },
  "@/lib/battle-store": { arsenalResourceUrl: () => "https://example.invalid/material.pdf", analyzeCustomer: async input => {
    received = input;
    if (input.providerMode !== "rules_only") aiCalls++;
    if (fault === "ai" && input.providerMode !== "rules_only") throw new Error("客户判断暂时无法完成，请稍后再试；当前客户资料和跟进记录没有被修改。");
    if (fault === "knowledge") input.onKnowledgeUnavailable();
    return analysis;
  } },
  "@/lib/ai/usage-ledger": { runWithAiUsageContext: async (_context, operation) => operation() },
  "@/lib/integration/arsenal-access": { availableArsenalWhere: () => ({ status: "published" }) },
  "@/lib/prisma": { prisma: { arsenalItem: { findMany: async ({ where }) => { assert.equal(where.enterpriseId, "tenant-a"); assert.equal(where.businessPackId, "pack-a"); assert.equal(where.status, "published"); return materials; } } } }
});
const request = body => new Request("http://local.test/api/sales/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || { customerId: "customer-a", communication: "本次沟通", enterpriseId: "foreign", businessPackId: "foreign-pack", confirmedHistory: "客户端伪造事实" }) });
test("history and tenant come from server, never client", async () => {
  const response = await route.POST(request()); const body = await response.clone().json(); assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(received.enterpriseId, "tenant-a"); assert.equal(received.businessPackId, "pack-a"); assert.match(received.confirmedHistory, /销售确认的事实/); assert.doesNotMatch(received.confirmedHistory, /伪造/);
});
test("AI failure returns an explicit error without generating rule recommendations", async () => {
  fault = "ai"; aiCalls = 0; const response = await route.POST(request()); const data = await response.json(); assert.equal(response.status, 503);
  assert.equal(data.code, "AI_UNAVAILABLE"); assert.equal(data.smartReply, undefined); assert.equal(data.analysis, undefined); assert.equal(aiCalls, 1); assert.equal(received.providerMode, undefined); assert.doesNotMatch(JSON.stringify(data), /private provider/);
});
test("knowledge outage warns explicitly and allows knowledge-free suggestions", async () => {
  fault = "knowledge"; const response = await route.POST(request()); const data = await response.json(); assert.equal(response.status, 200); assert.equal(data.warning, "KNOWLEDGE_UNAVAILABLE"); assert.deepEqual(data.analysis.knowledgeCitations, []);
});
test("expired authentication and denied role stop before any data access", async () => {
  for (const [mode, code, status] of [["auth", "AUTH_INVALID", 401], ["role", "MEMBER_FORBIDDEN", 403]]) {
    fault = mode; received = null; const response = await route.POST(request()); assert.equal(response.status, status); assert.equal((await response.json()).code, code); assert.equal(received, null);
  }
});
test("oversize and empty communication are rejected", async () => {
  fault = ""; for (const communication of ["", "x".repeat(4001)]) assert.equal((await route.POST(request({ customerId: "customer-a", communication }))).status, 400);
});
test("imported material cannot bypass its existing live authorization and copy workflow", async () => {
  fault = "";
  materials = [{ id: "allowed-material", sourceAssetId: "upstream-asset", title: "资料", category: "产品资料", description: "已审核说明", script: "直接复制不应提供", contentJson: '{"url":"https://example.invalid/private.pdf"}' }];
  const result = await (await route.POST(request())).json();
  assert.equal(result.materials[0].script, ""); assert.equal(result.materials[0].url, ""); assert.equal(result.materials[0].sourceAssetId, "upstream-asset"); assert.equal(result.materials[0].contentJson, undefined);
});

test("staging recovers only the exact scoped deduplication race without reviving or swallowing faults", async () => {
  const { Prisma } = require("@prisma/client");
  const { createHash } = require("node:crypto");
  const actor = { enterpriseId: "tenant-a", userId: "sales-a", userName: "Synthetic" };
  const source = "客户需要木门，明天报价。";
  const target = ["userId", "customerId", "sourceHash"];
  const conflict = (code = "P2002", fields = target) => new Prisma.PrismaClientKnownRequestError("synthetic database error", { code, clientVersion: Prisma.prismaVersion.client, meta: { target: fields } });
  let problem = conflict(), winner = null, reads = 0;
  const store = loadTypescriptModule(path.join(__dirname, "../lib/sales/followup-store.ts"), {
    "@/lib/prisma": { prisma: {
      customer: { findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: "customer-a", enterpriseId: "tenant-a", businessPack: { enabled: true } });
        return { id: "customer-a", businessPackId: "pack-a" };
      } },
      salesFollowupDraft: {
        upsert: async ({ update }) => { assert.deepEqual(update, {}); throw problem; },
        findFirst: async ({ where }) => {
          reads++;
          assert.deepEqual(where, { userId: actor.userId, customerId: "customer-a", sourceHash: createHash("sha256").update(source).digest("hex"), enterpriseId: actor.enterpriseId, businessPackId: "pack-a" });
          return winner;
        }
      }
    } }
  });
  for (const status of ["pending", "ignored", "confirmed"]) {
    winner = { id: "same-draft", status, fieldsJson: '{"summary":"existing confirmed content"}', createdAt: new Date(0) };
    const result = await store.stageFollowup(actor, "customer-a", source);
    assert.equal(result.id, winner.id); assert.equal(result.status, status); assert.equal(result.fields.summary, "existing confirmed content");
  }
  winner = null;
  await assert.rejects(store.stageFollowup(actor, "customer-a", source), error => error === problem);
  const before = reads;
  for (const unexpected of [conflict("P2002", ["id"]), conflict("P2002", []), conflict("P2002", "userId_customerId_sourceHash"), conflict("P2024"), new Error("database unavailable")]) {
    problem = unexpected;
    await assert.rejects(store.stageFollowup(actor, "customer-a", source), error => error === unexpected);
  }
  assert.equal(reads, before, "unrelated faults must not trigger a fallback read");
});
