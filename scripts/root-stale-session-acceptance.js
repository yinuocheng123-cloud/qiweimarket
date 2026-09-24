const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

class RedirectSignal extends Error {
  constructor(location) {
    super("redirect");
    this.location = location;
  }
}

async function main() {
  const previousAuthMode = process.env.AUTH_MODE;
  process.env.AUTH_MODE = "required";
  let session = null;
  let user = null;
  let databaseError = null;
  let reads = 0;
  const authMode = loadTypescriptModule(path.join(__dirname, "../lib/auth-mode.ts"), {
    "@/lib/prisma": { prisma: {
      user: { findUnique: async () => {
        reads++;
        if (databaseError) throw databaseError;
        return user;
      } }
    } },
    "next/headers": { cookies: async () => ({ get: () => ({ value: "signed-session" }) }) },
    "@/lib/auth/session": {
      MARKETCLAW_SESSION_COOKIE: "marketclaw_v1_session",
      verifyMarketClawSession: async () => session
    }
  });
  const navigationMock = {
    redirect: location => { throw new RedirectSignal(location); }
  };
  const identity = loadTypescriptModule(path.join(__dirname, "../lib/auth/customer-sandbox-identity.ts"), {
    "next/navigation": {
      ...navigationMock
    }
  });
  const homeIdentity = loadTypescriptModule(path.join(__dirname, "../lib/auth/home-page-identity.ts"), {
    "next/navigation": {
      ...navigationMock
    }
  });

  const expectLoginRedirect = async label => {
    await assert.rejects(
      identity.requireCustomerSandboxIdentity(),
      error => error instanceof RedirectSignal
        && error.location === "/login?redirect=%2Fwecom-sidebar%2Fcustomer-sandbox",
      label
    );
  };

  const expectHomeLoginRedirect = async label => {
    await assert.rejects(
      homeIdentity.requireHomePageIdentity(),
      error => error instanceof RedirectSignal
        && error.location === "/login?redirect=%2F",
      label
    );
  };

  try {
    await expectLoginRedirect("anonymous session");
    await expectHomeLoginRedirect("anonymous home session");
    assert.equal(reads, 0, "anonymous requests must not query tenant identity");

    session = { subject: "enterprise", email: "member@example.invalid", authVersion: 2 };
    user = { id: "user-1", name: "Member", email: session.email, role: "sales", enabled: false, authVersion: 2, enterpriseId: "enterprise-1", enterprise: { name: "Enterprise" } };
    await expectLoginRedirect("disabled or revoked member");
    await expectHomeLoginRedirect("disabled or revoked home member");

    user = { ...user, enabled: true, authVersion: 3 };
    await expectLoginRedirect("authVersion mismatch");
    await expectHomeLoginRedirect("home authVersion mismatch");

    for (const role of ["admin", "sales"]) {
      user = { ...user, role, authVersion: 2 };
      const result = await identity.requireCustomerSandboxIdentity();
      const homeResult = await homeIdentity.requireHomePageIdentity();
      assert.equal(result.role, role);
      assert.equal(result.enterpriseId, "enterprise-1");
      assert.equal(homeResult.role, role);
      assert.equal(homeResult.enterpriseId, "enterprise-1");
    }

    databaseError = new Error("database unavailable");
    await assert.rejects(identity.requireCustomerSandboxIdentity(), /database unavailable/);
    await assert.rejects(homeIdentity.requireHomePageIdentity(), /database unavailable/);

    const proxySource = fs.readFileSync(path.join(__dirname, "../proxy.ts"), "utf8");
    const loginSource = fs.readFileSync(path.join(__dirname, "../app/login/page.tsx"), "utf8");
    assert.match(proxySource, /EXACT_PUBLIC_PATHS[\s\S]*"\/login"/, "login must remain public to avoid a redirect loop");
    assert.match(loginSource, /window\.location\.href = redirectTarget/, "successful login must return to the requested business page");
    console.log("ROOT_STALE_SESSION_REDIRECT_PASS");
  } finally {
    if (previousAuthMode === undefined) delete process.env.AUTH_MODE;
    else process.env.AUTH_MODE = previousAuthMode;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
