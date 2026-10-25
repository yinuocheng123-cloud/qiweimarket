const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.join(__dirname, "..");
const pricing = loadTypescriptModule(path.join(root, "lib/ai/pricing.ts"));
for (const [tokens, input, output] of [[1000, "0.600000", "3.600000"], [40000, "0.900000", "5.400000"], [129000, "1.800000", "10.800000"]]) {
  const migrated = pricing.calculateAiCost("volcengine-ark", "doubao-seed-2-0-lite-260428", tokens, 500);
  assert.equal(migrated.inputUnitPricePer1M, input);
  assert.equal(migrated.outputUnitPricePer1M, output);
  assert.equal(migrated.pricingEffectiveFrom.toISOString(), "2026-10-24T00:00:00.000Z");
}

const lowest = pricing.calculateAiCost("volcengine-ark", "doubao-seed-2-0-lite-260215", 1_000, 500);
assert.equal(lowest.inputUnitPricePer1M, "0.600000");
assert.equal(lowest.outputUnitPricePer1M, "3.600000");
assert.equal(lowest.estimatedCost, "0.00240000");
assert.equal(pricing.calculateAiCost("volcengine-ark", "doubao-seed-2-0-lite-260215"), null);
assert.equal(pricing.calculateAiCost("unknown", "unknown", 100, 100), null);
assert.equal(pricing.calculateAiCost("volcengine-ark", "doubao-seed-2-0-lite-260215", 40_000, 1_000).inputUnitPricePer1M, "0.900000");

const created = [];
const ledger = loadTypescriptModule(path.join(root, "lib/ai/usage-ledger.ts"), {
  "@/lib/prisma": { prisma: { aiUsageEvent: { create: async input => { created.push(input.data); return input.data; } } } },
  "@/lib/ai/pricing": pricing
});

(async () => {
  await ledger.runWithAiUsageContext({
    enterpriseId: "tenant-a", memberId: "member-a", memberName: "销售甲", memberRole: "sales",
    feature: "smart_reply", operationSource: "enterprise", actualOperator: "member-a"
  }, async () => {
    ledger.markAiUsageKnowledge(2);
    await ledger.recordAiProviderCall({ provider: "volcengine-ark", model: "doubao-seed-2-0-lite-260215", status: "success", usage: { latencyMs: 12, inputTokens: 1000, outputTokens: 500, totalTokens: 1500 } });
  });
  assert.equal(created.length, 1);
  assert.equal(created[0].enterpriseId, "tenant-a");
  assert.equal(created[0].knowledgeUsed, true);
  assert.equal(created[0].knowledgeCount, 2);
  assert.equal(created[0].tokenStatus, "AVAILABLE");
  assert.equal(created[0].estimatedCost, "0.00240000");

  await ledger.runWithAiUsageContext({
    enterpriseId: "tenant-b", memberId: null, memberName: "平台管理员", memberRole: "platform_admin",
    feature: "smart_reply", operationSource: "platform_impersonation", actualOperator: "platform_admin"
  }, () => ledger.recordAiProviderCall({ provider: "volcengine-ark", model: "doubao-seed-2-0-lite-260215", status: "timeout", usage: { latencyMs: 20_000 } }));
  assert.equal(created[1].enterpriseId, "tenant-b");
  assert.equal(created[1].operationSource, "platform_impersonation");
  assert.equal(created[1].actualOperator, "platform_admin");
  assert.equal(created[1].tokenStatus, "UNAVAILABLE");
  assert.equal(created[1].totalTokens, null);
  assert.equal(created[1].estimatedCost, undefined);

  const providerCalls = [];
  const provider = loadTypescriptModule(path.join(root, "lib/ai/volcengine-ark-production-llm-provider.ts"), {
    "@/lib/ai/usage-ledger": { recordAiProviderCall: async event => providerCalls.push(event) }
  });
  const adapter = provider.configuredProductionLLMProvider({
    MARKETCLAW_LLM_PROVIDER: "volcengine-ark",
    MARKETCLAW_LLM_MODEL: "doubao-seed-2-0-lite-260215",
    MARKETCLAW_LLM_BASE_URL: "https://ark.cn-beijing.volces.com/api/v3",
    ARK_API_KEY: "test-only-not-a-real-secret"
  }, async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 } }) }));
  const result = await adapter.invokeText({ operation: "TEST", systemContract: ["test"], input: {}, temperature: 0, maximumOutputTokens: 20 });
  assert.equal(result.status, "success");
  assert.deepEqual(result.usage, { latencyMs: result.usage.latencyMs, inputTokens: 11, outputTokens: 7, totalTokens: 18 });
  assert.equal(providerCalls.length, 1, "every real provider invocation must report one ledger event");

  const statusRoute = fs.readFileSync(path.join(root, "app/api/admin/ai/status/route.ts"), "utf8");
  const usageRoute = fs.readFileSync(path.join(root, "app/api/admin/ai/usage/route.ts"), "utf8");
  const panel = fs.readFileSync(path.join(root, "components/admin/ai-operations-panel.tsx"), "utf8");
  const migration = fs.readFileSync(path.join(root, "prisma/migrations/20260927150000_ai_usage_events/migration.sql"), "utf8");
  assert.match(statusRoute, /requireAdminIdentity/);
  assert.match(statusRoute, /火山引擎 Ark/);
  assert.match(statusRoute, /internal_acceptance/);
  assert.doesNotMatch(statusRoute, /ARK_API_KEY/);
  assert.match(usageRoute, /enterpriseId: identity\.enterpriseId/);
  assert.doesNotMatch(usageRoute, /searchParams\.get\("tenantId"\)/);
  assert.match(usageRoute, /AI用量自本版本上线后开始统计/);
  assert.match(usageRoute, /rows\.find\(row => row\.status === "success"\)\?\.createdAt/);
  assert.match(panel, /内部验收环境，不产生企业账单/);
  assert.match(panel, /统计仅使用服务商真实返回值/);
  assert.match(panel, /\[\['today', '今日'\], \['7d', '7天'\], \['month', '本月'\]\]/);
  assert.match(panel, /aria-label="AI用量统计周期"/);
  assert.doesNotMatch(panel, /API配置|Secret|endpoint|not_configured/);
  assert.doesNotMatch(migration, /^\s*(DROP|TRUNCATE|DELETE)\b/im);
  console.log(JSON.stringify({ status: "PASS", pricing: "OFFICIAL_TIERED_SERVER_CONFIG", ledger: "REAL_PROVIDER_USAGE", tenantScope: "SERVER_DERIVED", secretExposure: "ZERO", platformImpersonation: "ATTRIBUTED", migration: "ADDITIVE" }));
})().catch(error => { console.error(error); process.exitCode = 1; });
