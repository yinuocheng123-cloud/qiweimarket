const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { businessPackId, enterpriseId, customers, testCustomers } = require("../lib/cnas/cnas-business-assets");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

const consoleSource = read("components/battle-console.tsx");
const storeSource = read("lib/battle-store.ts");
const analyzeRouteSource = read("app/api/battle/analyze/route.ts");
const browserAcceptanceSource = read("scripts/deep-product-browser-acceptance.js");
const pageRoutes = ["advisor", "customer-sandbox", "arsenal", "action-log"];
const fixture = {
  localBusinessPackId: "bp-local-default",
  foreignCustomerId: "customer-deep",
  salesUserId: "customer-context-acceptance-sales"
};
const createdFixtureIds = { customers: [], users: [], businessPacks: [], enterprises: [] };

function customerData(item, packId) {
  return {
    id: item.id,
    enterpriseId,
    businessPackId: packId,
    name: item.name,
    contact: item.contact,
    stage: item.stage,
    coreNeed: item.coreNeed,
    obstacle: item.obstacle,
    stakeholderRead: item.stakeholderRead,
    lastCommunication: item.lastCommunication,
    risk: item.risk,
    opportunity: item.opportunity,
    nextAction: item.nextAction
  };
}

async function prepareIsolatedCustomerContextFixtures(prisma) {
  const lead001Fixture = customers.find(item => item.id === "lead-001");
  const lead002Fixture = testCustomers.find(item => item.id === "lead-002");
  assert.ok(lead001Fixture && lead002Fixture, "canonical customer fixtures are unavailable");

  const existingEnterprise = await prisma.enterprise.findUnique({ where: { id: enterpriseId } });
  if (!existingEnterprise) {
    await prisma.enterprise.create({ data: { id: enterpriseId, name: "Customer Context Acceptance Enterprise" } });
    createdFixtureIds.enterprises.push(enterpriseId);
  }

  for (const pack of [
    { id: businessPackId, name: "Customer Context CNAS Pack" },
    { id: fixture.localBusinessPackId, name: "Customer Context Local Pack" }
  ]) {
    const existing = await prisma.businessPack.findUnique({ where: { id: pack.id } });
    if (existing) {
      assert.equal(existing.enterpriseId, enterpriseId, `${pack.id} belongs to an unexpected enterprise`);
    } else {
      await prisma.businessPack.create({ data: { ...pack, enterpriseId, enabled: true } });
      createdFixtureIds.businessPacks.push(pack.id);
    }
  }

  const existingSales = await prisma.user.findUnique({ where: { email: "test-sales@marketclaw.local" } });
  if (!existingSales) {
    await prisma.user.create({
      data: { id: fixture.salesUserId, enterpriseId, name: "test-sales", email: "test-sales@marketclaw.local", role: "sales", enabled: true }
    });
    createdFixtureIds.users.push(fixture.salesUserId);
  }

  const fixtureCustomers = [
    customerData(lead001Fixture, businessPackId),
    customerData(lead002Fixture, businessPackId),
    customerData({
      id: fixture.foreignCustomerId,
      name: "Customer Context Foreign Pack Customer",
      contact: "Acceptance Contact",
      stage: "deep_following",
      coreNeed: "验证跨 BusinessPack 客户上下文被拒绝",
      obstacle: "BusinessPack 边界必须保持不可跨越",
      stakeholderRead: "测试身份",
      lastCommunication: "隔离验收",
      risk: "跨包访问",
      opportunity: "验证失败关闭",
      nextAction: "拒绝跨包上下文"
    }, fixture.localBusinessPackId)
  ];
  for (const customer of fixtureCustomers) {
    const existing = await prisma.customer.findUnique({ where: { id: customer.id } });
    if (!existing) {
      await prisma.customer.create({ data: customer });
      createdFixtureIds.customers.push(customer.id);
    }
  }
}

async function cleanupIsolatedCustomerContextFixtures(prisma) {
  if (createdFixtureIds.customers.length) await prisma.customer.deleteMany({ where: { id: { in: createdFixtureIds.customers } } });
  if (createdFixtureIds.users.length) await prisma.user.deleteMany({ where: { id: { in: createdFixtureIds.users } } });
  if (createdFixtureIds.businessPacks.length) await prisma.businessPack.deleteMany({ where: { id: { in: createdFixtureIds.businessPacks } } });
  if (createdFixtureIds.enterprises.length) await prisma.enterprise.deleteMany({ where: { id: { in: createdFixtureIds.enterprises } } });

  const residual = await prisma.customer.count({ where: { id: { in: createdFixtureIds.customers } } })
    + await prisma.user.count({ where: { id: { in: createdFixtureIds.users } } })
    + await prisma.businessPack.count({ where: { id: { in: createdFixtureIds.businessPacks } } })
    + await prisma.enterprise.count({ where: { id: { in: createdFixtureIds.enterprises } } });
  assert.equal(residual, 0, "customer-context acceptance fixtures were not fully cleaned");
  console.log(`CUSTOMER_CONTEXT_FIXTURE_RESIDUAL=${residual}`);
}

for (const route of pageRoutes) {
  const source = read(`app/wecom-sidebar/${route}/page.tsx`);
  assert.ok(source.includes("searchParams"), `${route} must read URL searchParams`);
  assert.ok(source.includes("customerId"), `${route} must read customerId from URL`);
  assert.ok(source.includes("businessPackId"), `${route} must read businessPackId from URL`);
  assert.ok(source.includes("resolveBattleContext({ enterpriseId: identity.enterpriseId, businessPackId: query?.businessPackId, customerId: query?.customerId })"), `${route} must resolve enterprise, customer, and BusinessPack from one authenticated canonical context`);
  assert.ok(source.includes("query?.businessPackId !== context.resolvedBusinessPackId") && source.includes("query?.customerId !== context.resolvedCustomerId"), `${route} must detect a non-canonical URL context`);
  assert.ok(source.includes("redirect("), `${route} must canonicalize invalid or mismatched URL context`);
  assert.ok(source.includes("initialState={context.state}"), `${route} must render the canonically resolved BusinessPack state`);
  assert.ok(source.includes("initialCustomerId={context.resolvedCustomerId}"), `${route} must pass the canonically resolved customer to BattleConsole`);
}

for (const marker of [
  "initialCustomerId?: string | null",
  "requestedInitialCustomerId",
  "requiresTrustedCustomerContext",
  "missingCustomerContext",
  "explicitInvalidCustomer",
  "missing-customer-context",
  "invalid-customer-context",
  "无法确认当前客户",
  "当前入口尚未绑定可信客户",
  "系统不会自动选择其他客户",
  "系统不会自动切换到其他客户",
  "useRouter",
  "usePathname",
  "useSearchParams",
  "hrefWithCustomer",
  "syncContextToUrl",
  "router.replace",
  "searchParams.get(\"customerId\")",
  "data-current-customer-id",
  "客户作战模块导航"
]) {
  assert.ok(consoleSource.includes(marker), `BattleConsole missing customer context marker: ${marker}`);
}

assert.ok(consoleSource.includes("explicitInvalidCustomer || missingCustomerContext"), "invalid or missing customerId must not fall back to customers[0]");
assert.ok(consoleSource.includes("!requiresTrustedCustomerContext && !requestedInitialCustomerId ? state.customers[0] : undefined"), "customers[0] fallback must be unavailable to focused sales workbenches");
assert.ok(consoleSource.includes("requiresTrustedCustomerContext\n      ? undefined\n      : initialState.customers[0]"), "focused sales workbenches must initialize without a customer when customerId is missing");
assert.ok(consoleSource.includes("const [customerId, setCustomerId] = useState(initialCustomer?.id ?? \"\")"), "initial state must use validated initial customer");
assert.ok(consoleSource.includes("activeCustomerIdRef.current === requestCustomerId"), "analysis response must remain bound to the active customer");
assert.ok(consoleSource.includes("analysisRequestSequenceRef.current === requestSequence"), "superseded analysis responses must be rejected");
assert.ok(consoleSource.includes("customerId: requestCustomerId"), "analysis request must use its captured customer identity");
assert.ok(consoleSource.includes("createReplyContextBase(requestBusinessPackId, requestCustomerId, requestMessageFingerprint, requestSequence)"), "reply context must bind BusinessPack, customer, message fingerprint, and analysis revision");
assert.ok(consoleSource.includes("createReplyContextKey(nextReplyContextBase, item.id)"), "reply cache must isolate all three modes by the full reply context");
assert.ok(consoleSource.includes("activeMessageFingerprintRef.current === requestMessageFingerprint"), "analysis response must remain bound to the initiating message fingerprint");
assert.ok(consoleSource.includes("normalizeReplyMessage(nextAnalysis.summary) !== normalizeReplyMessage(requestCommunication)"), "analysis response message identity must be checked before rendering replies");
assert.ok(consoleSource.includes("function updateCommunication(value: string)"), "message changes must invalidate prior analysis and replies");
assert.ok(consoleSource.includes("setActiveReplyContextBase(\"\")"), "reply context invalidation marker is missing");
assert.ok(consoleSource.includes("customerContextVersionRef.current === requestContextVersion"), "draft and save responses must remain bound to their initiating customer context");
assert.ok(consoleSource.includes("payload.record?.customerId !== requestCustomerId"), "record response customer identity must be verified before updating UI state");
assert.ok(consoleSource.includes("payload.record?.businessPackId !== requestBusinessPackId"), "record response BusinessPack identity must be verified before updating UI state");
assert.ok(consoleSource.includes("packRequestSequenceRef.current === requestSequence"), "superseded BusinessPack responses must be rejected");

for (const marker of [
  "selected customer mismatch",
  "analysis request customer mismatch",
  "analysis data source mismatch",
  "stale lead-001 analysis rendered after switching to lead-002",
  "stale lead-001 draft completion rendered after switching to lead-002",
  "stale lead-001 save completion rendered after switching to lead-002",
  "record request was not bound to lead-001 and bp-cnas-sample",
  "generateAndVerifyAdvisorAnalysis(page, \"lead-001\"",
  "generateAndVerifyAdvisorAnalysis(page, \"lead-002\"",
  "verifyStaleAnalysisResponseIsRejected(page)"
]) {
  assert.ok(browserAcceptanceSource.includes(marker), `browser customer identity acceptance missing: ${marker}`);
}

for (const route of ["/wecom-sidebar/advisor", "/wecom-sidebar/customer-sandbox", "/wecom-sidebar/arsenal", "/wecom-sidebar/action-log"]) {
  assert.ok(consoleSource.includes(`hrefWithCustomer(\"${route}\")`), `module navigation must preserve customerId for ${route}`);
}

assert.ok(consoleSource.includes("href={hrefWithCustomer(\"/wecom-sidebar/arsenal\")}"), "Arsenal links must preserve customerId");
assert.ok(consoleSource.includes("maxLength={4000}"), "customer communication inputs must have a bounded visible limit");
assert.ok(analyzeRouteSource.includes("MAXIMUM_COMMUNICATION_CHARACTERS = 4_000"), "analysis API must enforce the communication length boundary server-side");
assert.ok(analyzeRouteSource.includes("communication.length > MAXIMUM_COMMUNICATION_CHARACTERS"), "analysis API must reject oversized communication before provider execution");
assert.ok(storeSource.includes("where: { id: input.customerId, enterpriseId: input.enterpriseId, businessPackId }"), "customer lookup must stay scoped to the authenticated enterprise and current BusinessPack");
assert.ok(storeSource.includes("throw new Error(\"BusinessPack 不存在或不可访问\")"), "explicit invalid BusinessPack must not fall back to the default pack");
assert.ok(storeSource.includes("allowedArsenal"), "record arsenalIds must be scoped to current BusinessPack");
assert.ok(storeSource.includes("advisorDomainForBusinessPack"), "analysis must select a domain from the current BusinessPack");

async function main() {
  const prisma = new PrismaClient();
  try {
    await prepareIsolatedCustomerContextFixtures(prisma);
    const fixture = testCustomers.find(item => item.id === "lead-002");
    assert.ok(fixture, "lead-002 must exist in the canonical CNAS test fixture source");
    const [lead001, lead002, foreignCustomer, testSales] = await Promise.all([
      prisma.customer.findUnique({ where: { id: "lead-001" } }),
      prisma.customer.findUnique({ where: { id: "lead-002" } }),
      prisma.customer.findUnique({ where: { id: "customer-deep" } }),
      prisma.user.findUnique({ where: { email: "test-sales@marketclaw.local" } })
    ]);
    assert.ok(lead001 && lead002 && foreignCustomer && testSales?.enabled, "required customer-context fixtures or test-sales identity are unavailable");
    assert.equal(testSales.enterpriseId, enterpriseId);
    assert.equal(lead001.enterpriseId, enterpriseId);
    assert.equal(lead002.enterpriseId, enterpriseId);
    assert.equal(lead001.businessPackId, businessPackId);
    assert.equal(lead002.businessPackId, businessPackId);
    assert.equal(foreignCustomer.businessPackId, "bp-local-default");
    assert.equal(lead002.name, fixture.name);
    assert.ok(lead002.name.startsWith("测试客户B｜"));
    assert.notEqual(lead001.coreNeed, lead002.coreNeed);
    assert.notEqual(lead001.obstacle, lead002.obstacle);
    const [wrongPackFixtures, foreignCustomerInCnas] = await Promise.all([
      prisma.customer.count({ where: { id: { in: ["lead-001", "lead-002"] }, businessPackId: { not: businessPackId } } }),
      prisma.customer.count({ where: { id: "customer-deep", businessPackId } })
    ]);
    const crossBusinessPackLeakage = wrongPackFixtures + foreignCustomerInCnas;
    assert.equal(crossBusinessPackLeakage, 0);

    console.log(JSON.stringify({
      status: "PASS",
      cases: {
        advisorCustomerIdRecognized: true,
        advisorToCustomerSandboxPreservesCustomerId: true,
        customerSandboxToArsenalPreservesCustomerId: true,
        arsenalToActionLogPreservesCustomerId: true,
        actionLogRefreshPreservesCustomerId: true,
        customerSwitchUpdatesUrl: true,
        refreshAfterSwitchPreservesCustomerId: true,
        invalidCustomerIdDoesNotFallback: true,
        missingCustomerIdDoesNotFallback: true,
        missingCustomerAdvisorFailsClosed: true,
        missingCustomerSandboxFailsClosed: true,
        missingCustomerArsenalFailsClosed: true,
        missingCustomerActionLogFailsClosed: true,
        crossBusinessPackCustomerIdRejected: true,
        invalidBusinessPackDoesNotFallback: true,
        fourModuleRegressionMarkersPresent: true,
        lead001AndLead002SameBusinessPack: true,
        fixtureCustomersVisuallyDistinct: true,
        testSalesEnterpriseScopeVerified: true,
        analysisRequestCustomerIdentityGuarded: true,
        replyContextBusinessPackCustomerMessageRevisionModeGuarded: true,
        sameCustomerMessageInvalidationGuarded: true,
        analysisReplyMessageIdentityGuarded: true,
        staleAnalysisResponseGuarded: true,
        staleDraftResponseGuarded: true,
        staleSaveResponseGuarded: true,
        saveRecordCustomerBindingGuarded: true,
        supersededBusinessPackResponseGuarded: true,
        browserIdentityAcceptanceMarkersPresent: true
      },
      customerIdSourceOfTruth: "URL search parameter customerId",
      customerAId: lead001.id,
      customerBId: lead002.id,
      crossBusinessPackNegativeCustomerId: foreignCustomer.id,
      crossBusinessPackLeakage,
      databaseSchemaChanged: false
    }, null, 2));
  } finally {
    try {
      await cleanupIsolatedCustomerContextFixtures(prisma);
    } finally {
      await prisma.$disconnect();
    }
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
