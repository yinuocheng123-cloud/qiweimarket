const assert = require("node:assert/strict");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
class AuthenticationRequiredError extends Error {}
class AuthorizationRequiredError extends Error {}

let tenant = "YUANPEI_MANUAL_ACCEPTANCE";
let lifecycle = "imported";
const source = {
  id: "citation-acceptance-source",
  enterpriseId: "YUANPEI_MANUAL_ACCEPTANCE",
  name: "引用隔离验收资料",
  type: "text",
  contentHash: "current-content-hash",
  normalizedText: "第一段\n用于验证引用定位的正式片段。",
  updatedAt: new Date("2026-10-07T00:00:00Z")
};

const prisma = {
  knowledgeSource: {
    findFirst: async args => {
      assert.equal(args.where.enterpriseId, tenant, "citation lookup must be scoped to the session tenant");
      assert.equal(args.where.lifecycle, "imported", "disabled sources must never be readable");
      if (args.where.id !== source.id || tenant !== source.enterpriseId || lifecycle !== "imported") return null;
      return source;
    }
  }
};

const route = loadTypescriptModule(path.join(root, "app/api/knowledge/citations/[sourceId]/route.ts"), {
  "@/lib/prisma": { prisma },
  "@/lib/auth-mode": {
    AuthenticationRequiredError,
    AuthorizationRequiredError,
    requireApplicationIdentity: async () => ({ enterpriseId: tenant, userId: `${tenant}-sales`, role: "sales" })
  }
});

async function request(expectedHash = "current-content-hash") {
  return route.GET(
    new Request(`http://localhost/api/knowledge/citations/${source.id}?contentHash=${expectedHash}`),
    { params: Promise.resolve({ sourceId: source.id }) }
  );
}

(async () => {
  let response = await request();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).sourceUpdated, false);

  response = await request("previous-content-hash");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).sourceUpdated, true);

  lifecycle = "disabled";
  response = await request();
  assert.equal(response.status, 404);

  lifecycle = "imported";
  tenant = "CONTROLLED_FOREIGN_TENANT";
  response = await request();
  assert.equal(response.status, 404);

  console.log(JSON.stringify({
    status: "PASS",
    sameTenantSalesRead: "PASS",
    sourceUpdatedSignal: "PASS",
    disabledSourceRejected: "PASS",
    crossTenantSourceRejected: "PASS",
    dataMode: "IN_MEMORY_CONTROLLED_FIXTURE"
  }));
})().catch(error => {
  console.error(error instanceof Error ? error.message : "citation acceptance failed");
  process.exitCode = 1;
});
