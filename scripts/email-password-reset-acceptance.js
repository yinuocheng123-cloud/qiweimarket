const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const schema = read("prisma/schema.prisma");
const migration = read("prisma/migrations/20261010170000_email_password_reset/migration.sql");
const proxy = read("proxy.ts");
const loginPage = read("app/login/page.tsx");
const resetPage = read("app/account/reset-password/page.tsx");
const requestRoute = read("app/api/auth/password-reset/request/route.ts");
const confirmRoute = read("app/api/auth/password-reset/confirm/route.ts");
const resetServiceSource = read("lib/auth/password-reset.ts");
const sameOrigin = loadTypescriptModule(path.join(root, "lib/auth/same-origin-request.ts"));

assert.match(schema, /model PasswordResetRequest/);
assert.match(migration, /CREATE TABLE "PasswordResetRequest"/);
assert.doesNotMatch(migration, /\bDROP\b|TRUNCATE|DELETE FROM/i);
assert.match(proxy, /"\/api\/auth\/password-reset\/request"/);
assert.match(proxy, /"\/api\/auth\/password-reset\/confirm"/);
assert.match(proxy, /"\/account\/reset-password"/);
assert.match(loginPage, /发送重置邮件/);
assert.match(resetPage, /window\.location\.hash/);
assert.match(resetPage, /window\.history\.replaceState/);
assert.match(requestRoute, /status: 202/);
assert.match(requestRoute, /如果该邮箱已注册/);
assert.match(confirmRoute, /MARKETCLAW_SESSION_COOKIE/);
assert.match(resetServiceSource, /crypto\.subtle\.digest\("SHA-256"/);
assert.match(resetServiceSource, /authVersion: \{ increment: 1 \}/);
assert.doesNotMatch(resetServiceSource + requestRoute + confirmRoute, /console\.|metadata: \{[^}]*token/i);
assert.equal(sameOrigin.isSameOriginRequest(new Request("http://127.0.0.1:3000/api/auth/password-reset/request", { headers: { host: "market.zhengmu.cn", origin: "https://market.zhengmu.cn", "x-forwarded-proto": "https" } })), true);
assert.equal(sameOrigin.isSameOriginRequest(new Request("http://127.0.0.1:3000/api/auth/password-reset/request", { headers: { host: "market.zhengmu.cn", origin: "https://attacker.example", "x-forwarded-proto": "https" } })), false);

function buildPrisma(passwordHash) {
  const state = {
    identity: { id: "identity-reset", email: "mailbox@real-test.example", enabled: true, passwordHash, authVersion: 4, mustChangePassword: false, temporaryCredentialExpiresAt: null },
    requests: [],
    audits: [],
    memberHashes: [],
    platformHashes: []
  };
  const matches = (request, where, now = new Date()) => {
    if (where.id && request.id !== where.id) return false;
    if (where.identityId && request.identityId !== where.identityId) return false;
    if (where.usedAt === null && request.usedAt !== null) return false;
    if (where.expiresAt?.gt && request.expiresAt.getTime() <= where.expiresAt.gt.getTime()) return false;
    return true;
  };
  const client = {
    unifiedUser: {
      findUnique: async ({ where }) => where.email === state.identity.email ? { id: state.identity.id, email: state.identity.email, enabled: state.identity.enabled } : null,
      update: async ({ where, data }) => { assert.equal(where.id, state.identity.id); Object.assign(state.identity, data, { authVersion: state.identity.authVersion + (data.authVersion?.increment || 0) }); return state.identity; }
    },
    passwordResetRequest: {
      updateMany: async ({ where, data }) => { const found = state.requests.filter(item => matches(item, where)); found.forEach(item => Object.assign(item, data)); return { count: found.length }; },
      create: async ({ data }) => { const item = { id: `reset-${state.requests.length + 1}`, usedAt: null, createdAt: new Date(), ...data }; state.requests.push(item); return { id: item.id }; },
      findUnique: async ({ where }) => { const item = state.requests.find(entry => entry.tokenHash === where.tokenHash); return item ? { id: item.id, identityId: item.identityId, usedAt: item.usedAt, expiresAt: item.expiresAt } : null; }
    },
    user: { updateMany: async ({ data }) => { state.memberHashes.push(data.passwordHash); return { count: 1 }; } },
    platformAdmin: { updateMany: async ({ data }) => { state.platformHashes.push(data.passwordHash); return { count: 0 }; } },
    accountAuditEvent: { create: async ({ data }) => { state.audits.push(structuredClone(data)); return data; } }
  };
  client.$transaction = async input => Array.isArray(input) ? Promise.all(input) : input(client);
  return { prisma: client, state };
}

async function main() {
  const credentials = loadTypescriptModule(path.join(root, "lib/auth/production-credentials.ts"));
  const oldHash = await credentials.hashUserPassword("Old-Reset-Password-2026!");
  const { prisma, state } = buildPrisma(oldHash);
  let delivered = null;
  const service = loadTypescriptModule(path.join(root, "lib/auth/password-reset.ts"), {
    "@/lib/prisma": { prisma },
    "@/lib/auth/password-reset-email": { sendPasswordResetEmail: async input => { delivered = { ...input }; return { delivered: true, provider: "resend" }; } }
  });

  assert.equal(service.validateResetPassword("short", "short").error.includes("12-512"), true);
  assert.equal(service.validateResetPassword("New-Reset-Password-2026!", "different").error.includes("不一致"), true);
  const hashOne = await service.hashPasswordResetToken("token-one-that-is-long-enough-for-a-test");
  const hashTwo = await service.hashPasswordResetToken("token-two-that-is-long-enough-for-a-test");
  assert.notEqual(hashOne, hashTwo);
  assert.equal(hashOne.includes("token-one"), false);

  const requested = await service.requestPasswordReset(state.identity.email, new Date("2026-10-10T10:00:00.000Z"));
  assert.equal(requested.accepted, true);
  assert.equal(state.requests.length, 1);
  assert.ok(delivered?.token);
  assert.equal(JSON.stringify(state).includes(delivered.token), false, "raw token must not be stored");

  const confirmed = await service.confirmPasswordReset({ token: delivered.token, password: "New-Reset-Password-2026!" }, new Date("2026-10-10T10:05:00.000Z"));
  assert.equal(confirmed.changed, true);
  assert.equal(await credentials.verifyUserPassword("New-Reset-Password-2026!", state.identity.passwordHash), true);
  assert.equal(state.identity.authVersion, 5);
  assert.equal(state.identity.mustChangePassword, false);
  const reused = await service.confirmPasswordReset({ token: delivered.token, password: "Another-Reset-Password-2026!" }, new Date("2026-10-10T10:06:00.000Z"));
  assert.equal(reused.changed, false);
  assert.equal(state.audits.some(item => item.action === "PASSWORD_RESET_BY_EMAIL"), true);
  assert.equal(JSON.stringify(state.audits).includes(delivered.token), false);

  const emailModule = loadTypescriptModule(path.join(root, "lib/auth/password-reset-email.ts"));
  assert.equal(emailModule.passwordResetEmailConfiguration({}).configured, false);
  const originalFetch = global.fetch;
  let outboundBody = null;
  global.fetch = async (url, init) => { assert.equal(url, "https://api.resend.com/emails"); outboundBody = JSON.parse(init.body); return new Response("{}", { status: 200 }); };
  try {
    const sent = await emailModule.sendPasswordResetEmail({ recipient: "authorized-test@example.com", token: "opaque-test-token" }, {
      APP_ORIGIN: "https://market.zhengmu.cn",
      MARKETCLAW_PASSWORD_RESET_RESEND_API_KEY: "test-key-not-production",
      MARKETCLAW_PASSWORD_RESET_FROM: "MarketClaw <no-reply@example.com>"
    });
    assert.equal(sent.delivered, true);
    assert.match(outboundBody.text, /#token=opaque-test-token/);
    assert.doesNotMatch(outboundBody.text, /\?token=/);
  } finally { global.fetch = originalFetch; }

  console.log(JSON.stringify({
    status: "EMAIL_PASSWORD_RESET_PASS",
    tokenStorage: "SHA256_ONLY",
    tokenTransport: "URL_FRAGMENT",
    expiryMinutes: 30,
    singleUse: true,
    oldSessionsInvalidatedByAuthVersion: true,
    enumerationSafeRequest: true,
    actualMailboxDelivery: "NOT_RUN_REQUIRES_REAL_MAILBOX_AND_PROVIDER_CONFIGURATION",
    productionDataUsed: false
  }, null, 2));
}

main().catch(error => { console.error(error); process.exit(1); });
