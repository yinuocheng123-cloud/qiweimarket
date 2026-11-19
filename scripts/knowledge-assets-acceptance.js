const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const categories = loadTypescriptModule(path.join(root, "lib/knowledge/categories.ts"));
const knowledge = loadTypescriptModule(path.join(root, "lib/knowledge/knowledge-mvp.ts"));

class MemoryStore {
  constructor() {
    this.rows = [];
    this.knowledgeSource = {
      findMany: async args => this.rows.filter(row => row.enterpriseId === args.where.enterpriseId && row.lifecycle === args.where.lifecycle).slice(0, args.take)
    };
  }
  async $transaction(callback) {
    return callback({
      project: { upsert: async () => ({ id: "knowledge-project" }) },
      knowledgeSource: {
        findFirst: async args => this.rows.find(row => row.enterpriseId === args.where.enterpriseId && row.contentHash === args.where.contentHash) || null,
        create: async args => {
          const now = new Date("2026-09-27T00:00:00.000Z");
          const row = { id: `knowledge-${this.rows.length + 1}`, createdAt: now, updatedAt: now, ...args.data };
          this.rows.push(row);
          return row;
        }
      }
    });
  }
}

(async () => {
  process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED = "true";
  assert.deepEqual(categories.KNOWLEDGE_CATEGORIES.map(item => item.label), ["产品知识", "工艺知识", "销售资料", "客户案例", "销冠实战话术", "FAQ / 异议处理", "企业规则", "其他"]);
  assert.equal(categories.normalizeKnowledgeCategory("sales_material"), "sales_material");
  assert.equal(categories.normalizeKnowledgeCategory("forged"), "other");

  const store = new MemoryStore();
  const prepared = knowledge.prepareKnowledgeSource({ name: "销售异议处理", text: "客户询价时先确认规格和数量。" });
  const inserted = await knowledge.createKnowledgeSource(store, "tenant-a", prepared, { category: "sales_material", createdByName: "企业管理员" });
  assert.equal(inserted.category, "sales_material");
  assert.equal(inserted.createdByName, "企业管理员");
  assert.equal(store.rows[0].enterpriseId, "tenant-a");
  assert.equal((await knowledge.retrieveKnowledgeSources(store, "tenant-b", "询价规格")).length, 0);
  assert.equal((await knowledge.retrieveKnowledgeSources(store, "tenant-a", "询价规格")).length, 1);

  const home = read("app/admin/knowledge/page.tsx");
  const overview = read("components/admin/knowledge-overview.tsx");
  const documents = read("components/admin/knowledge-documents.tsx");
  const upload = read("components/admin-knowledge-panel.tsx");
  const adminShell = read("components/admin/admin-shell.tsx");
  const route = read("app/api/admin/knowledge/route.ts");
  const retrieval = read("lib/knowledge/knowledge-mvp.ts");
  const migration = read("prisma/migrations/20260927090000_knowledge_asset_categories/migration.sql");

  for (const label of ["知识总量", "资料来源数量", "最近更新时间", "新增知识", "资料管理"]) assert.match(overview, new RegExp(label));
  for (const label of ["名称", "分类", "状态", "更新时间", "操作", "查看", "编辑", "停用", "删除"]) assert.match(documents, new RegExp(label));
  for (const label of ["来源", "确认人", "确认时间", "保存并查看"]) assert.match(documents, new RegExp(label));
  assert.match(upload, /accept="\.doc,\.docx,\.xls,\.xlsx,\.csv,\.pdf,\.ppt,\.pptx,\.txt,\.md"/);
  assert.match(upload, /256KB/);
  assert.match(home, /KnowledgeDocuments/);
  assert.doesNotMatch(adminShell, /\["\/admin\/materials",\s*"销售资料"\]/);
  assert.match(adminShell, /\["\/admin\/materials",\s*"企业经营配置"\]/);
  assert.match(route, /requireAdminIdentity\(\)/);
  assert.match(route, /enterpriseId:\s*identity\.enterpriseId/);
  assert.match(route, /lifecycle:\s*"deleted"/);
  assert.match(retrieval, /where:\s*\{\s*enterpriseId,\s*lifecycle:\s*"imported",\s*category: \{ not: "champion_playbook" \}, type: \{ not: "champion_playbook" \}/);
  await assert.rejects(() => knowledge.createKnowledgeSource(store, "tenant-a", prepared, { category: "champion_playbook" }), /双审核/);
  assert.doesNotMatch(migration, /\bDROP\b|TRUNCATE|DELETE FROM|UPDATE\s+"KnowledgeSource"/i);

  console.log(JSON.stringify({
    status: "PASS",
    knowledgeHome: "PASS",
    categories: "PASS",
    salesMaterialsAsCategory: "PASS",
    documentManagement: "PASS",
    tenantIsolation: "PASS",
    retrievalContractPreserved: "PASS",
    additiveMigration: "PASS"
  }, null, 2));
})().catch(error => { console.error(error); process.exit(1); });
