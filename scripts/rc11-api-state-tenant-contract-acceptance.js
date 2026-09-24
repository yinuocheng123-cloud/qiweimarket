const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");

class BusinessPackUnavailableError extends Error {
  constructor() {
    super("synthetic inaccessible BusinessPack detail");
    this.name = "BusinessPackUnavailableError";
  }
}

class AuthenticationRequiredError extends Error {}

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
    const invalidSession = await invoke("qa-pack-a");
    assert.equal(invalidSession.status, 401);
    assert.deepEqual(await invalidSession.json(), { error: "Authentication required" });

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
      ["app/page.tsx", "notFound"],
      ["app/wecom-sidebar/customer-sandbox/page.tsx", "notFound"],
      ["app/wecom-sidebar/arsenal/page.tsx", "/wecom-sidebar/arsenal?context=unavailable"],
      ["app/wecom-sidebar/action-log/page.tsx", "notFound"],
      ["app/wecom-sidebar/advisor/page.tsx", "notFound"]
    ];
    for (const [file, behavior] of pageContracts) {
      const source = fs.readFileSync(path.join(root, file), "utf8");
      assert.match(source, /query\?\.context === "unavailable"/);
      if (behavior === "notFound") assert.match(source, /if \(!safeContextUnavailable && context\.failure\) notFound\(\)/);
      else assert.ok(source.includes(`if (!safeContextUnavailable && context.failure) redirect(\`${behavior}\`)`));
      assert.match(source, /contextFailure=\{renderedFailure\}/);
    }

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
