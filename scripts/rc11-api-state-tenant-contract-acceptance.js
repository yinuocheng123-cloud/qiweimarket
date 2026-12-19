const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
class AuthenticationRequiredError extends Error {}

class BusinessPackUnavailableError extends Error {
  constructor() {
    super("synthetic inaccessible BusinessPack detail");
    this.name = "BusinessPackUnavailableError";
  }
}

let scenario = "ok";
const syntheticState = { marker: "same-tenant-state" };
const logs = [];
const originalConsoleError = console.error;

const route = loadTypescriptModule(path.join(root, "app/api/state/route.ts"), {
  "next/server": {
    NextResponse: {
      json(body, init = {}) {
        return {
          status: init.status ?? 200,
          headers: new Headers({ "content-type": "application/json" }),
          body,
          async json() { return body; }
        };
      }
    }
  },
  "@/lib/auth-mode": {
    AuthenticationRequiredError,
    async requireApplicationIdentity() {
      if (scenario === "invalid-session") throw new AuthenticationRequiredError("Authentication is required");
      return { enterpriseId: "qa-tenant-a", role: "admin" };
    }
  },
  "@/lib/battle-store": {
    BusinessPackUnavailableError,
    async getBattleState() {
      if (scenario === "cross-tenant" || scenario === "nonexistent") throw new BusinessPackUnavailableError();
      if (scenario === "internal") throw new Error("synthetic SQL and internal path detail");
      return syntheticState;
    }
  }
});

async function invoke(businessPackId) {
  return route.GET(new Request(`http://127.0.0.1/api/state?businessPackId=${encodeURIComponent(businessPackId)}`));
}

async function main() {
  console.error = (...args) => logs.push(args);
  try {
    scenario = "ok";
    const ok = await invoke("qa-pack-a");
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), syntheticState);

    scenario = "invalid-session";
    const unauthenticated = await invoke("qa-pack-a");
    assert.equal(unauthenticated.status, 401);
    assert.deepEqual(await unauthenticated.json(), { error: "Authentication required" });

    scenario = "cross-tenant";
    const crossTenant = await invoke("qa-pack-b");
    scenario = "nonexistent";
    const nonexistent = await invoke("qa-pack-missing");
    const expectedNotFound = {
      error: {
        code: "RESOURCE_NOT_FOUND",
        message: "请求的资源不可用"
      }
    };
    assert.equal(crossTenant.status, 404);
    assert.equal(nonexistent.status, 404);
    assert.equal(crossTenant.headers.get("content-type"), "application/json");
    assert.equal(nonexistent.headers.get("content-type"), "application/json");
    assert.deepEqual(await crossTenant.json(), expectedNotFound);
    assert.deepEqual(await nonexistent.json(), expectedNotFound);

    scenario = "internal";
    const internal = await invoke("qa-pack-a");
    assert.equal(internal.status, 500);
    assert.deepEqual(await internal.json(), {
      error: {
        code: "INTERNAL_ERROR",
        message: "服务暂时不可用"
      }
    });
    assert.doesNotMatch(JSON.stringify(await internal.json()), /SQL|internal path|qa-pack-a/i);
    assert.equal(logs.length, 1);
    assert.equal(logs[0][0], "api_state_internal_error");
    assert.match(String(logs[0][1]?.correlationId || ""), /^[0-9a-f-]{36}$/i);

    const pageContracts = [
      ["app/page.tsx", "notFound"]
    ];
    for (const [file, behavior] of pageContracts) {
      const source = fs.readFileSync(path.join(root, file), "utf8");
      assert.match(source, /query\?\.context === "unavailable"/);
      if (behavior === "notFound") assert.match(source, /if \(!safeContextUnavailable && context\.failure\) notFound\(\)/);
      else assert.ok(source.includes(`if (!safeContextUnavailable && context.failure) redirect(\`${behavior}\`)`));
      assert.match(source, /contextFailure=\{renderedFailure\}/);
    }
    // P0 routes delegate the same boundary to one component; preserve every route
    // and require exact server-tenant checks at that boundary rather than old JSX.
    for (const [route, tab] of [["reply", "reply"], ["customer-sandbox", "advisor"], ["advisor", "advisor"], ["arsenal", "arsenal"], ["action-log", "followup"]]) {
      const page = fs.readFileSync(path.join(root, `app/wecom-sidebar/${route}/page.tsx`), "utf8");
      const entryTarget = route === "customer-sandbox" ? ' entryTarget="customer-sandbox"' : "";
      assert.ok(page.includes(`<WecomSalesPage tab="${tab}"${entryTarget} searchParams={searchParams}`));
    }
    const shared = fs.readFileSync(path.join(root, "components/wecom-sales-page.tsx"), "utf8");
    assert.match(shared, /import \{ requireWorkspacePageIdentity \} from "@\/lib\/auth\/workspace-page-identity"/);
    assert.match(shared, /const identity = await requireWorkspacePageIdentity\(/);
    // Validate the accepted page-only wrapper, not the previous inline location.
    // APIs above still return 401; invalid page sessions redirect without granting
    // platform identities access to enterprise data or swallowing database errors.
    let pageScenario = "enterprise";
    const enterpriseIdentity = { enterpriseId: "qa-tenant-a", role: "sales" };
    const databaseError = new Error("synthetic database unavailable");
    class PageRedirect extends Error { constructor(location) { super("redirect"); this.location = location; } }
    const pageBoundary = loadTypescriptModule(path.join(root, "lib/auth/workspace-page-identity.ts"), {
      "@/lib/auth-mode": {
        AuthenticationRequiredError,
        async requireApplicationIdentity() {
          if (pageScenario === "enterprise") return enterpriseIdentity;
          if (pageScenario === "database-error") throw databaseError;
          throw new AuthenticationRequiredError();
        },
        async requirePlatformAdminIdentity() {
          if (pageScenario === "platform") return { role: "platform_admin" };
          if (pageScenario === "platform-database-error") throw databaseError;
          throw new AuthenticationRequiredError();
        },
        async requirePlatformImpersonationIdentity() {
          if (pageScenario === "delegated-admin") return { role: "admin", enterpriseId: "qa-tenant-a" };
          throw new AuthenticationRequiredError();
        }
      },
      "next/navigation": { redirect(location) { throw new PageRedirect(location); } }
    });
    const returnTo = "/wecom-sidebar/customer-sandbox";
    assert.equal(await pageBoundary.requireWorkspacePageIdentity(returnTo), enterpriseIdentity);
    pageScenario = "invalid-session";
    await assert.rejects(pageBoundary.requireWorkspacePageIdentity(returnTo), error => error instanceof PageRedirect && error.location === "/wecom?target=customer-sandbox");
    pageScenario = "platform";
    await assert.rejects(pageBoundary.requireWorkspacePageIdentity(returnTo), error => error instanceof PageRedirect && error.location === "/platform");
    pageScenario = "delegated-admin";
    await assert.rejects(pageBoundary.requireWorkspacePageIdentity(returnTo), error => error instanceof PageRedirect && error.location === "/admin");
    for (pageScenario of ["database-error", "platform-database-error"]) {
      await assert.rejects(pageBoundary.requireWorkspacePageIdentity(returnTo), error => error === databaseError);
    }
    assert.match(shared, /query\?\.context !== "unavailable"/);
    assert.match(shared, /id: query\.businessPackId, enterpriseId: identity\.enterpriseId, enabled: true/);
    assert.match(shared, /id: query\.customerId, enterpriseId: identity\.enterpriseId/);
    assert.match(shared, /businessPack: \{ enabled: true \}/);
    assert.match(shared, /if \(!customer\) notFound\(\)/);
    assert.match(shared, /enabled: true \}.*\)\) notFound\(\)/);
    assert.doesNotMatch(shared, /redirect\(/, "foreign identifiers must not be reflected into a redirect");

    console.log(JSON.stringify({
      status: "RC11_API_STATE_TENANT_CONTRACT_PASS",
      sameTenant200: true,
      authenticationErrorPreserved: true,
      crossTenant404: true,
      nonexistent404: true,
      responseContractEquivalent: true,
      internalErrorSanitized500: true,
      correlationIdLogged: true,
      attackerIdentifierRemovedFromPageLocation: true,
      secretValueEmitted: false
    }, null, 2));
  } finally {
    console.error = originalConsoleError;
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "RC11 tenant contract test failed");
  process.exitCode = 1;
});
