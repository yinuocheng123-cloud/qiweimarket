const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");
const { TARGETS, recover, hashPassword } = require("./recover-yuanpei-accounts");

async function main() {
  const credentials = loadTypescriptModule(path.join(__dirname, "../lib/auth/production-credentials.ts"));
  const session = loadTypescriptModule(path.join(__dirname, "../lib/auth/session.ts"));
  process.env.AUTH_MODE = "required";
  process.env.MARKETCLAW_SESSION_SECRET = crypto.randomBytes(48).toString("base64url");
  const oldPasswords = TARGETS.map(() => crypto.randomBytes(32).toString("base64url"));
  const users = await Promise.all(TARGETS.map(async (target, i) => ({ ...target, authVersion: 0, passwordHash: await hashPassword(oldPasswords[i]), name: "QA", enterprise: { name: "QA enterprise", enterpriseStatus: "active" } })));
  let cookie = "";
  let writes = 0;
  const tx = {
    $queryRaw: async () => [],
    user: {
      findUnique: async ({ where }) => users.find(user => where.id ? user.id === where.id : user.email === where.email),
      updateMany: async ({ where, data }) => {
        const user = users.find(user => Object.keys(where).every(key => user[key] === where[key]));
        if (!user) return { count: 0 };
        writes++; Object.assign(user, data); return { count: 1 };
      }
    },
    platformAdmin: { findUnique: async () => null }
  };
  let serial = Promise.resolve();
  const prisma = { ...tx, $transaction: fn => {
    const next = serial.then(async () => {
      const snapshot = structuredClone(users);
      try { return await fn(tx); } catch (error) { users.splice(0, users.length, ...snapshot); throw error; }
    });
    serial = next.catch(() => {}); return next;
  } };
  const auth = loadTypescriptModule(path.join(__dirname, "../lib/auth-mode.ts"), {
    "@/lib/prisma": { prisma }, "next/headers": { cookies: async () => ({ get: () => ({ value: cookie }) }) }
  });
  const tokens = await Promise.all(TARGETS.map(target => session.createMarketClawSession(target.email)));
  cookie = tokens[0]; assert.equal((await auth.requireAdminIdentity()).userId, TARGETS[0].id);
  cookie = tokens[1]; await assert.rejects(auth.requireAdminIdentity(), /访问权限/);
  // A legacy signed cookie without the optional version stays compatible only at version zero.
  const legacyPayload = Buffer.from(JSON.stringify({ version: 1, email: TARGETS[0].email, issuedAt: Date.now(), expiresAt: Date.now() + 60000 })).toString("base64url");
  const legacy = legacyPayload + "." + crypto.createHmac("sha256", process.env.MARKETCLAW_SESSION_SECRET).update(legacyPayload).digest("base64url");
  cookie = legacy; await auth.requireAdminIdentity();
  const input = { confirm: "RECOVER_TWO_PINNED_YUANPEI_USERS", accounts: TARGETS.map(target => ({ ...target, password: crypto.randomBytes(32).toString("base64url") })) };
  for (const key of ["id", "enterpriseId", "email", "role", "enabled"]) {
    const bad = structuredClone(input); bad.accounts[0][key] = key === "enabled" ? false : "wrong";
    await assert.rejects(recover(prisma, bad), /REJECTED/); assert.equal(writes, 0);
  }
  users[1].enterpriseId = "other";
  await assert.rejects(recover(prisma, input), /MISMATCH/); assert.equal(writes, 0);
  users[1].enterpriseId = TARGETS[1].enterpriseId;
  const results = await Promise.allSettled([recover(prisma, input), recover(prisma, input)]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(writes, 2);
  for (const [i, target] of TARGETS.entries()) {
    for (const key of Object.keys(target)) assert.equal(users[i][key], target[key]);
    assert.equal(await credentials.verifyUserPassword(oldPasswords[i], users[i].passwordHash), false);
    assert.equal(await credentials.verifyUserPassword(input.accounts[i].password, users[i].passwordHash), true);
    cookie = tokens[i]; await assert.rejects(auth.requireApplicationIdentity(), /Authentication is required/);
    cookie = await session.createMarketClawSession(target.email, "enterprise", Date.now(), 1);
    const identity = await auth.requireApplicationIdentity(); assert.equal(identity.enterpriseId, "TENANT_001"); assert.equal(identity.role, target.role);
  }
  cookie = legacy; await assert.rejects(auth.requireApplicationIdentity(), /Authentication is required/);
  let stateReads = 0;
  const state = loadTypescriptModule(path.join(__dirname, "../app/api/state/route.ts"), {
    "@/lib/auth-mode": auth,
    "@/lib/battle-store": {
      BusinessPackUnavailableError: class extends Error {},
      getBattleState: async enterpriseId => { stateReads++; return { enterpriseId }; }
    }
  });
  assert.equal((await state.GET(new Request("http://localhost/api/state"))).status, 401);
  assert.equal(stateReads, 0, "Revoked session must not read business data");
  cookie = await session.createMarketClawSession(TARGETS[0].email, "enterprise", Date.now(), 1);
  assert.equal((await state.GET(new Request("http://localhost/api/state"))).status, 200);
  assert.equal(stateReads, 1);
  console.log("RECOVERY_TARGETED_PASS: exact identities; all-or-nothing; repeated claim rejected; old password/session rejected; new credentials valid; identity unchanged");
  delete process.env.MARKETCLAW_SESSION_SECRET;
}
main().catch(() => { console.error("RECOVERY_TARGETED_FAIL"); process.exitCode = 1; });
