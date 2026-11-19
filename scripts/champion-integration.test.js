const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const url = "http://127.0.0.1/api/knowledge/champion";

function fixture({ ready, role, authenticated = true }) {
  // The repository loader caches modules and their overrides; each actor needs its own route instance.
  const loaderPath = require.resolve("./typescript-module-loader");
  delete require.cache[loaderPath];
  const { loadTypescriptModule: loadFixture } = require(loaderPath);
  const calls = [];
  const actor = { enterpriseId: "audit-tenant", userId: "audit-member", userName: "Synthetic member", role };
  class AuthError extends Error {}
  class FlowError extends Error {
    constructor(code, status, message) { super(message); this.code = code; this.status = status; }
  }
  const route = loadFixture(path.resolve("app/api/knowledge/champion/route.ts"), {
    "@/lib/prisma": { prisma: { user: { findMany: async ({ where }) => {
      assert.deepEqual(where, { enterpriseId: actor.enterpriseId, enabled: true });
      calls.push("reviewers");
      return [];
    } } } },
    "@/lib/auth-mode": { requireApplicationIdentity: async () => {
      if (!authenticated) throw new AuthError();
      return actor;
    } },
    "@/lib/knowledge/knowledge-mvp": { knowledgeMvpEnabled: () => false },
    "@/lib/knowledge/champion-service": {
      championStorageAvailable: async () => { calls.push("storage"); return ready; },
      listChampionCases: async (identity, training) => {
        assert.equal(identity, actor);
        calls.push(training ? "training-list" : "cases-list");
        return [];
      },
      listChampionStrategies: async enterpriseId => {
        assert.equal(enterpriseId, actor.enterpriseId);
        calls.push("strategies");
        return [{ id: "rule-audit", name: "策略", description: "用于验收的策略说明" }];
      },
      listTrainingAttempts: async identity => {
        assert.equal(identity, actor);
        calls.push("own-attempts");
        return [];
      },
      championCommand: async () => { calls.push("command"); return {}; }
    },
    "@/lib/sales/api-error": {
      SalesFlowError: FlowError,
      salesError: error => {
        assert.ok(error instanceof FlowError || error instanceof AuthError);
        return Response.json({ code: error.code, error: error.message }, { status: error.status || 401 });
      }
    }
  });
  return { route, calls };
}

test("when ordinary knowledge is off, ready champion routes remain independent and reviewers are administrator scoped", async () => {
  const admin = fixture({ ready: true, role: "admin" });
  const sales = fixture({ ready: true, role: "sales" });
  const management = await admin.route.GET(new Request(url));
  assert.equal(management.status, 200);
  assert.equal((await management.json()).strategies[0].id, "rule-audit");
  const training = await sales.route.GET(new Request(url + "?mode=training"));
  assert.equal(training.status, 200);
  assert.deepEqual((await training.json()).strategies, []);
  assert.deepEqual(admin.calls, ["storage", "cases-list", "reviewers", "strategies"]);
  assert.deepEqual(sales.calls, ["storage", "training-list", "own-attempts"]);
});

test("pre-migration and unauthenticated requests fail before a list or business write", async () => {
  const legacy = fixture({ ready: false, role: "admin" });
  const response = await legacy.route.POST(new Request(url, { method: "POST", body: "{}" }));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "CHAMPION_STORAGE_REQUIRED");
  assert.deepEqual(legacy.calls, ["storage"]);
  const guest = fixture({ ready: true, role: "admin", authenticated: false });
  assert.equal((await guest.route.GET(new Request(url))).status, 401);
  assert.deepEqual(guest.calls, []);
});

test("an existing database without both migrations never queries champion business records from sales retrieval", async () => {
  const service = loadTypescriptModule(path.resolve("lib/knowledge/champion-service.ts"), { "@/lib/prisma": { prisma: {} } });
  let queryCount = 0;
  const store = { $queryRaw: async sql => {
    ++queryCount;
    assert.match(sql.join(""), /ChampionTrainingAttempt/);
    assert.match(sql.join(""), /KnowledgeCandidate_status_check/);
    return [{ ready: false }];
  } };
  assert.deepEqual(await service.retrieveChampionCases(store, "audit-tenant", "样品", "合成背景"), []);
  assert.equal(queryCount, 1);
});
