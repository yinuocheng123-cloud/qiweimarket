const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
const store = loadTypescriptModule(path.join(root, "lib", "battle-store.ts"));
const suffix = process.pid.toString(36);
const ids = {
  enterprise: `rc10-context-${suffix}`,
  emptyEnterprise: `rc10-empty-${suffix}`,
  foreignEnterprise: `rc10-foreign-${suffix}`,
  packA: `rc10-pack-a-${suffix}`,
  packB: `rc10-pack-b-${suffix}`,
  foreignPack: `rc10-foreign-pack-${suffix}`,
  customerA: `rc10-customer-a-${suffix}`,
  customerB: `rc10-customer-b-${suffix}`,
  customerC: `rc10-customer-c-${suffix}`,
  foreignCustomer: `rc10-foreign-customer-${suffix}`
};

function customer(id, enterpriseId, businessPackId, name, wecomExternalUserId = null) {
  return { id, enterpriseId, businessPackId, wecomExternalUserId, name, contact: "采购负责人", stage: "new", coreNeed: "确认当前需求", obstacle: "待确认", stakeholderRead: "待确认", lastCommunication: "", risk: "待确认", opportunity: "待确认", nextAction: "完成首次判断" };
}

async function cleanup(prisma) {
  await prisma.battleRecord.deleteMany({ where: { customerId: { in: [ids.customerA, ids.customerB, ids.customerC, ids.foreignCustomer] } } });
  await prisma.arsenalItem.deleteMany({ where: { enterpriseId: { in: [ids.enterprise, ids.foreignEnterprise] } } });
  await prisma.customer.deleteMany({ where: { enterpriseId: { in: [ids.enterprise, ids.foreignEnterprise, ids.emptyEnterprise] } } });
  await prisma.businessPack.deleteMany({ where: { enterpriseId: { in: [ids.enterprise, ids.foreignEnterprise, ids.emptyEnterprise] } } });
  await prisma.user.deleteMany({ where: { enterpriseId: { in: [ids.enterprise, ids.foreignEnterprise, ids.emptyEnterprise] } } });
  await prisma.enterprise.deleteMany({ where: { id: { in: [ids.enterprise, ids.foreignEnterprise, ids.emptyEnterprise] } } });
}

function sourceContracts() {
  const consoleSource = read("components/battle-console.tsx");
  const adminPage = read("app/admin/page.tsx");
  const adminRoute = read("app/api/admin/route.ts");
  const customerRoute = read("app/api/customers/route.ts");
  const customerOperations = read("lib/customer-operations.ts");
  const wecomRoute = read("app/api/channel/wecom-context/route.ts");
  const loginPage = read("app/login/page.tsx");
  const wecomAdapter = read("components/wecom-channel-adapter.tsx");
  const schema = read("prisma/schema.prisma");

  // These routes now share one authenticated workspace. Keep the same identity/
  // foreign-ID denial requirements at that shared boundary, not the removed JSX.
  for (const [route, tab] of [["reply", "reply"], ["advisor", "advisor"], ["customer-sandbox", "advisor"], ["arsenal", "arsenal"], ["action-log", "followup"]]) {
    const source = read(`app/wecom-sidebar/${route}/page.tsx`);
    const entryTarget = route === "customer-sandbox" ? ' entryTarget="customer-sandbox"' : "";
    assert.ok(source.includes(`<WecomSalesPage tab="${tab}"${entryTarget} searchParams={searchParams}`));
  }
  const page = read("components/wecom-sales-page.tsx");
  assert.match(page, /await requireWorkspacePageIdentity\(/);
  const pageIdentity = fs.readFileSync(path.join(root, "lib/auth/workspace-page-identity.ts"), "utf8");
  assert.match(pageIdentity, /await requireApplicationIdentity\(\)/);
  assert.match(pageIdentity, /error instanceof AuthenticationRequiredError/);
  assert.match(page, /id: query\.businessPackId, enterpriseId: identity\.enterpriseId, enabled: true/);
  assert.match(page, /id: query\.customerId, enterpriseId: identity\.enterpriseId/);
  assert.match(page, /businessPack: \{ enabled: true \}/);
  assert.match(page, /if \(!customer\) notFound\(\)/);
  assert.match(page, /enabled: true \}.*\)\) notFound\(\)/);
  const workspace = read("components/wecom-sales-workspace.tsx");
  assert.doesNotMatch(workspace, /customers\[0\]/, "single local customer must not become native identity");
  // Explicit manual entry is allowed; a customer URL alone must not override native chat identity.
  assert.match(workspace, /if \(initialCustomer && \(initialManual \|\| !\/wxwork\/i\.test\(navigator\.userAgent\)\) && activeContext\.current\.status === "LOADING" && !activeContext\.current\.externalUserId\)/);
  assert.match(page, /initialManual=\{query\?\.context === "manual"\}/);
  assert.match(read("lib/sales/customer-context.ts"), /enterpriseId_wecomExternalUserId: \{ enterpriseId: actor\.enterpriseId, wecomExternalUserId: externalUserId \}/);
  assert.match(consoleSource, /data-testid=\{hasCustomers \? "customer-selection" : "zero-customer-state"\}/);
  assert.match(wecomAdapter, /手动选择本次要跟进的客户/);
  assert.match(wecomAdapter, /ww\.getCurExternalContact/);
  assert.match(consoleSource, /企业资料库还是空的/);
  assert.match(consoleSource, /next\.businessPackId !== packId/);
  assert.match(read("app/page.tsx"), /contextFailure=\{renderedFailure\}/);
  assert.match(read("app/page.tsx"), /!safeContextUnavailable && context\.failure\) notFound\(\)/);
  assert.match(customerRoute, /requireApplicationIdentity/);
  assert.match(customerRoute, /createCustomer/);
  assert.match(customerOperations, /prisma\.\$transaction/);
  assert.match(customerOperations, /resolveOrCreateDefaultBusinessPackId\(actor\.enterpriseId, tx\)/);
  assert.doesNotMatch(read("app/customers/new/page.tsx"), /businessPackId.*name=|customerId.*name=/);
  assert.match(wecomRoute, /await externalCustomerContext\(identity, body\.externalUserId\)/);
  assert.doesNotMatch(wecomAdapter, />externalUserId/);
  assert.match(wecomAdapter, /不会读取聊天原文/);
  assert.match(schema, /@@unique\(\[enterpriseId, wecomExternalUserId\]\)/);
  assert.match(adminRoute, /requireAdminIdentity/);
  // The accepted dashboard keeps member and AI operations as labeled entries.
  // Preserve visible coverage and real destinations without requiring retired cards.
  assert.match(adminPage, /<strong>企业成员<\/strong>/);
  assert.match(adminPage, /href="\/admin\/members"/);
  assert.match(adminPage, /<strong>AI 运营<\/strong>/);
  assert.match(adminPage, /href="\/admin\/ai"/);
  assert.match(read("app/admin/materials/page.tsx"), /title="企业经营配置"/);
  assert.doesNotMatch(adminPage, /TEST_ONLY=true|example\.invalid|Provider：|Runtime：|试点基础配置/);
  assert.doesNotMatch(loginPage, /result\?\.role === "admin" \? "\/admin"/);
  assert.match(wecomAdapter, /不会读取聊天原文/);
  assert.match(wecomAdapter, /人工发送/);
  assert.match(consoleSource, /本次分析已自动记录。/);
}

async function main() {
  sourceContracts();
  const prisma = new PrismaClient();
  const before = { enterprise: await prisma.enterprise.count(), businessPack: await prisma.businessPack.count(), customer: await prisma.customer.count(), arsenal: await prisma.arsenalItem.count() };
  try {
    await cleanup(prisma);
    await prisma.enterprise.createMany({ data: [
      { id: ids.enterprise, name: "RC10 Context Enterprise" },
      { id: ids.emptyEnterprise, name: "RC10 Empty Enterprise" },
      { id: ids.foreignEnterprise, name: "RC10 Foreign Enterprise" }
    ] });
    await prisma.businessPack.createMany({ data: [
      { id: ids.packA, enterpriseId: ids.enterprise, name: "基础资料 A", enabled: true },
      { id: ids.packB, enterpriseId: ids.enterprise, name: "基础资料 B", enabled: true },
      { id: ids.foreignPack, enterpriseId: ids.foreignEnterprise, name: "Foreign", enabled: true }
    ] });

    const empty = await store.resolveBattleContext({ enterpriseId: ids.emptyEnterprise });
    assert.equal(empty.state.customers.length, 0);
    assert.equal(empty.resolvedCustomerId, "");
    assert.equal(empty.failure, null);
    assert.equal(await prisma.businessPack.count({ where: { enterpriseId: ids.emptyEnterprise, enabled: true } }), 1, "default BusinessPack must be created automatically");

    await prisma.customer.create({ data: customer(ids.customerA, ids.enterprise, ids.packA, "客户甲", `wecom_${suffix}`) });
    const single = await store.resolveBattleContext({ enterpriseId: ids.enterprise });
    assert.equal(single.resolvedCustomerId, ids.customerA, "single customer must resolve automatically");

    await prisma.customer.create({ data: customer(ids.customerB, ids.enterprise, ids.packA, "客户乙") });
    const multiple = await store.resolveBattleContext({ enterpriseId: ids.enterprise });
    assert.equal(multiple.resolvedCustomerId, "", "multiple customers must require an explicit choice");

    await prisma.customer.create({ data: customer(ids.customerC, ids.enterprise, ids.packB, "客户丙") });
    await prisma.customer.create({ data: customer(ids.foreignCustomer, ids.foreignEnterprise, ids.foreignPack, "其他租户客户") });
    await prisma.arsenalItem.createMany({ data: [
      { enterpriseId: ids.enterprise, businessPackId: ids.packA, title: "企业资料 A", category: "new", description: "A", script: "A", status: "published" },
      { enterpriseId: ids.enterprise, businessPackId: ids.packB, title: "企业资料 B", category: "new", description: "B", script: "B", status: "published" },
      { enterpriseId: ids.foreignEnterprise, businessPackId: ids.foreignPack, title: "其他租户资料", category: "new", description: "X", script: "X", status: "published" }
    ] });

    const valid = await store.resolveBattleContext({ enterpriseId: ids.enterprise, customerId: ids.customerC });
    assert.equal(valid.resolvedBusinessPackId, ids.packB);
    assert.equal(valid.resolvedCustomerId, ids.customerC);
    assert.equal(valid.failure, null);

    const mismatch = await store.resolveBattleContext({ enterpriseId: ids.enterprise, businessPackId: ids.packA, customerId: ids.customerC });
    assert.equal(mismatch.failure, "customer_business_pack_mismatch");
    assert.equal(mismatch.resolvedCustomerId, "");

    const forgedCustomer = await store.resolveBattleContext({ enterpriseId: ids.enterprise, customerId: ids.foreignCustomer });
    assert.equal(forgedCustomer.failure, "invalid_customer");
    assert.equal(forgedCustomer.resolvedCustomerId, "");
    assert.equal(forgedCustomer.state.customers.some(item => item.id === ids.foreignCustomer), false);

    const forgedPack = await store.resolveBattleContext({ enterpriseId: ids.enterprise, businessPackId: ids.foreignPack });
    assert.equal(forgedPack.failure, "invalid_business_pack");
    assert.equal(forgedPack.state.businessPacks.some(item => item.id === ids.foreignPack), false);

    const arsenal = await store.resolveBattleContext({ enterpriseId: ids.enterprise, enterpriseArsenal: true });
    assert.deepEqual(arsenal.state.arsenal.map(item => item.title).sort(), ["企业资料 A", "企业资料 B"]);

    console.log(JSON.stringify({ status: "PASS", zeroCustomerFlow: true, singleCustomerAutoResolution: true, multipleCustomerSelectionRequired: true, invalidCustomerRejected: true, invalidBusinessPackRejected: true, mismatchedCustomerBusinessPackRejected: true, enterpriseArsenalWithoutCustomer: true, wecomCustomerMappingTenantScoped: true, automaticSendEnabled: false }, null, 2));
  } finally {
    await cleanup(prisma);
    const after = { enterprise: await prisma.enterprise.count(), businessPack: await prisma.businessPack.count(), customer: await prisma.customer.count(), arsenal: await prisma.arsenalItem.count() };
    assert.deepEqual(after, before, "RC10 acceptance fixtures must leave database counts unchanged");
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
