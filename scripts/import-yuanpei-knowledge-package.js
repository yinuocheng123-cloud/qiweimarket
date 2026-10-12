const assert = require("node:assert/strict");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const units = require("../docs/knowledge/yuanpei-v1/approved-knowledge-import-v1.json");
const packageManifest = require("../docs/knowledge/yuanpei-v1/yuanpei-knowledge-package-v1.json");
const knowledge = loadTypescriptModule(path.join(root, "lib", "knowledge", "knowledge-mvp.ts"));
const prisma = new PrismaClient();

function argument(name) {
  const prefix = `${name}=`;
  return process.argv.find(value => value.startsWith(prefix))?.slice(prefix.length).trim() || "";
}

async function main() {
  const enterpriseId = argument("--enterprise-id");
  const apply = process.argv.includes("--apply");
  assert.equal(packageManifest.enterpriseKey, "yuanpei");
  assert.equal(packageManifest.tenantIdEmbedded, false);
  assert.equal(units.length, 19);
  assert.ok(enterpriseId, "--enterprise-id=<mapped tenant id> is required");
  if (apply) {
    assert.equal(argument("--confirm-enterprise-key"), "yuanpei", "--confirm-enterprise-key=yuanpei is required for apply");
    assert.equal(process.env.YUANPEI_PACKAGE_IMPORT_AUTHORIZED, "YES", "YUANPEI_PACKAGE_IMPORT_AUTHORIZED=YES is required for apply");
  }

  const enterprise = await prisma.enterprise.findUnique({ where: { id: enterpriseId }, select: { id: true, name: true } });
  assert.ok(enterprise, "Mapped enterprise does not exist");
  const results = [];
  for (const unit of units) {
    assert.equal(unit.enterpriseKey, "yuanpei");
    assert.ok(unit.knowledgeKey.startsWith("yuanpei."));
    const source = knowledge.prepareKnowledgeSource({ name: `[${unit.knowledgeKey}] ${unit.title}`, text: unit.normalizedText });
    const existing = await prisma.knowledgeSource.findFirst({
      where: { enterpriseId, contentHash: source.contentHash, lifecycle: { not: "deleted" } },
      select: { id: true, lifecycle: true }
    });
    if (existing) {
      results.push({ knowledgeKey: unit.knowledgeKey, action: "SKIP_EXISTING_CONTENT_HASH", lifecycle: existing.lifecycle });
      continue;
    }
    if (!apply) {
      results.push({ knowledgeKey: unit.knowledgeKey, action: "WOULD_CREATE", categoryKey: unit.category });
      continue;
    }
    const created = await knowledge.createKnowledgeSource(prisma, enterpriseId, source, {
      category: unit.category,
      createdByName: "YUANPEI_KNOWLEDGE_PACKAGE_V1"
    });
    results.push({ knowledgeKey: unit.knowledgeKey, action: "CREATED", categoryKey: created.category });
  }

  console.log(JSON.stringify({
    packageKey: packageManifest.packageKey,
    mode: apply ? "APPLY" : "DRY_RUN",
    mappedEnterpriseIdPresent: true,
    mappedEnterpriseName: enterprise.name,
    targetCount: units.length,
    createCount: results.filter(item => item.action === "CREATED").length,
    wouldCreateCount: results.filter(item => item.action === "WOULD_CREATE").length,
    skippedCount: results.filter(item => item.action === "SKIP_EXISTING_CONTENT_HASH").length,
    directSql: false,
    results
  }, null, 2));
}

main().finally(() => prisma.$disconnect()).catch(error => {
  console.error(JSON.stringify({ status: "YUANPEI_PACKAGE_IMPORT_FAILED", safeError: String(error?.message || "UNKNOWN").slice(0, 240) }, null, 2));
  process.exitCode = 1;
});
