const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { NextRequest } = require("next/server");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const credentials = loadTypescriptModule(path.join(root, "lib/auth/production-credentials.ts"));

function buildStore(targetHash, otherHash) {
  return {
    identities: [
      { id: "identity-target", email: "target@acceptance.test", name: "隔离验收用户", passwordHash: targetHash, enabled: true, authVersion: 3, mustChangePassword: false, temporaryCredentialExpiresAt: null, platformCount: 0 },
      { id: "identity-other", email: "other@acceptance.test", name: "其他隔离用户", passwordHash: otherHash, enabled: true, authVersion: 7, mustChangePassword: false, temporaryCredentialExpiresAt: null, platformCount: 0 },
      { id: "identity-duplicate", email: "duplicate@acceptance.test", name: "重复邮箱用户", passwordHash: otherHash, enabled: true, authVersion: 1, mustChangePassword: false, temporaryCredentialExpiresAt: null, platformCount: 0 }
    ],
    users: [
      { id: "member-target", identityId: "identity-target", enterpriseId: "tenant-a", name: "隔离验收用户", email: "target@acceptance.test", role: "sales", enabled: true, passwordHash: targetHash, authVersion: 2, businessMarker: "preserved" },
      { id: "member-other", identityId: "identity-other", enterpriseId: "tenant-a", name: "其他隔离用户", email: "other@acceptance.test", role: "sales", enabled: true, passwordHash: otherHash, authVersion: 6, businessMarker: "other-preserved" },
      { id: "member-duplicate", identityId: "identity-duplicate", enterpriseId: "tenant-b", name: "重复邮箱用户", email: "duplicate@acceptance.test", role: "admin", enabled: true, passwordHash: otherHash, authVersion: 1, businessMarker: "duplicate-preserved" }
    ],
    audits: []
  };
}

function prismaFor(store) {
  function cloneState() { return structuredClone(store); }
  function commit(next) { store.identities = next.identities; store.users = next.users; store.audits = next.audits; }
  function client(state) {
    return {
      $queryRaw: async () => [{ locked: 1 }],
      unifiedUser: {
        findUnique: async ({ where, select, include }) => {
          const identity = state.identities.find(item => where.id ? item.id === where.id : item.email === where.email);
          if (!identity) return null;
          if (select?._count) return { _count: { enterpriseMemberships: state.users.filter(item => item.identityId === identity.id).length, platformAdministrators: identity.platformCount } };
          if (include) return { ...structuredClone(identity), enterpriseMemberships: state.users.filter(item => item.identityId === identity.id).map(item => ({ ...structuredClone(item), enterprise: { name: "隔离验收企业", enterpriseStatus: "active" } })), platformAdministrators: [] };
          return structuredClone(identity);
        },
        update: async ({ where, data }) => {
          const identity = state.identities.find(item => item.id === where.id);
          if (!identity) throw new Error("identity missing");
          for (const [key, value] of Object.entries(data)) {
            if (key === "authVersion" && value?.increment) identity.authVersion += value.increment;
            else identity[key] = value;
          }
          return structuredClone(identity);
        }
      },
      user: {
        findFirst: async ({ where }) => structuredClone(state.users.find(item => item.id === where.id && item.enterpriseId === where.enterpriseId) || null),
        findUnique: async ({ where }) => structuredClone(state.users.find(item => item.email === where.email) || null),
        count: async ({ where }) => state.users.filter(item => (!where.enterpriseId || item.enterpriseId === where.enterpriseId) && (!where.role || item.role === where.role) && (where.enabled === undefined || item.enabled === where.enabled)).length,
        update: async ({ where, data }) => {
          const user = state.users.find(item => item.id === where.id);
          if (!user) throw new Error("user missing");
          for (const [key, value] of Object.entries(data)) {
            if (key === "authVersion" && value?.increment) user.authVersion += value.increment;
            else user[key] = value;
          }
          return structuredClone(user);
        },
        updateMany: async ({ where, data }) => {
          const items = state.users.filter(item => item.identityId === where.identityId);
          for (const user of items) for (const [key, value] of Object.entries(data)) {
            if (key === "authVersion" && value?.increment) user.authVersion += value.increment;
            else user[key] = value;
          }
          return { count: items.length };
        }
      },
      platformAdmin: { updateMany: async () => ({ count: 0 }), findUnique: async () => null },
      platformImpersonationSession: { updateMany: async () => ({ count: 0 }) },
      accountAuditEvent: { create: async ({ data }) => { state.audits.push(structuredClone(data)); return data; } }
    };
  }
  const rootClient = client(store);
  rootClient.$transaction = async input => {
    if (Array.isArray(input)) return Promise.all(input);
    const next = cloneState();
    const result = await input(client(next));
    commit(next);
    return result;
  };
  return rootClient;
}

async function main() {
  const initialPassword = "Initial-Acceptance-2026!";
  const otherPassword = "Other-Acceptance-2026!";
  const manualTemporaryPassword = "Manual-Temporary-2026!";
  const privatePassword = "Private-Changed-2026!";
  const [initialHash, otherHash] = await Promise.all([credentials.hashUserPassword(initialPassword), credentials.hashUserPassword(otherPassword)]);
  const store = buildStore(initialHash, otherHash);
  const prisma = prismaFor(store);
  const memberManagement = loadTypescriptModule(path.join(root, "lib/admin/member-management.ts"), { "@/lib/prisma": { prisma } });

  const oldTargetSessionVersion = store.identities[0].authVersion;
  const otherSnapshot = structuredClone({ identity: store.identities[1], member: store.users[1] });
  const reset = await memberManagement.resetEnterpriseMemberPassword({ enterpriseId: "tenant-a", actorIdentityId: "admin-actor", memberId: "member-target", temporaryCredential: manualTemporaryPassword });
  assert.equal(reset.temporaryCredential, null, "administrator-supplied password must never be echoed");
  assert.equal(await credentials.verifyUserPassword(manualTemporaryPassword, store.identities[0].passwordHash), true);
  assert.equal(await credentials.verifyUserPassword(initialPassword, store.identities[0].passwordHash), false);
  assert.equal(store.identities[0].mustChangePassword, true);
  assert.ok(store.identities[0].temporaryCredentialExpiresAt);
  assert.ok(store.identities[0].authVersion > oldTargetSessionVersion, "old target sessions must be invalidated");
  assert.deepEqual({ identity: store.identities[1], member: store.users[1] }, otherSnapshot, "other accounts must remain unchanged");

  const session = { email: store.identities[0].email, subject: "enterprise", authVersion: store.identities[0].authVersion, mustChangePassword: true };
  const accountRoute = loadTypescriptModule(path.join(root, "app/api/account/route.ts"), {
    "@/lib/prisma": { prisma },
    "next/headers": { cookies: async () => ({ get: () => ({ value: "isolated-session" }) }) },
    "@/lib/auth/session": { MARKETCLAW_SESSION_COOKIE: "marketclaw_v1_session", verifyMarketClawSession: async () => session }
  });
  const passwordChange = await accountRoute.POST(new Request("https://acceptance.test/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword: manualTemporaryPassword, newPassword: privatePassword, confirmPassword: privatePassword }) }));
  assert.equal(passwordChange.status, 200);
  assert.equal((await passwordChange.json()).reloginRequired, true);
  assert.match(passwordChange.headers.get("set-cookie") || "", /Max-Age=0/i);
  assert.equal(store.identities[0].mustChangePassword, false);
  assert.equal(store.identities[0].temporaryCredentialExpiresAt, null);
  assert.equal(await credentials.verifyUserPassword(privatePassword, store.identities[0].passwordHash), true);
  assert.equal(await credentials.verifyUserPassword(manualTemporaryPassword, store.identities[0].passwordHash), false);

  const loginRoute = loadTypescriptModule(path.join(root, "app/api/auth/login/route.ts"), {
    "@/lib/prisma": { prisma },
    "@/lib/auth-mode": { assertAuthenticationModeAllowed: () => "required" },
    "@/lib/auth/login-attempt-limiter": { loginClientAddress: () => "127.0.0.1", productionLoginAttemptLimiter: { check: () => ({ allowed: true }), recordFailure: () => undefined, recordSuccess: () => undefined } },
    "@/lib/auth/session": { createMarketClawSession: async () => "isolated-login-session", MARKETCLAW_SESSION_COOKIE: "marketclaw_v1_session", MARKETCLAW_SESSION_MAX_AGE_SECONDS: 28800, productionSessionConfigurationReady: () => true }
  });
  const enrichIdentity = identity => identity && ({ ...identity, enterpriseMemberships: store.users.filter(item => item.identityId === identity.id).map(item => ({ ...item, enterprise: { enterpriseStatus: "active" } })), platformAdministrators: [] });
  prisma.unifiedUser.findUnique = async ({ where }) => enrichIdentity(store.identities.find(item => item.email === where.email) || null);
  const login = (email, password) => loginRoute.POST(new Request("https://acceptance.test/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) }));
  assert.equal((await login("target@acceptance.test", privatePassword)).status, 200, "new password must log in");
  assert.equal((await login("target@acceptance.test", manualTemporaryPassword)).status, 401, "temporary password must be invalid after first change");

  const proxyModule = loadTypescriptModule(path.join(root, "proxy.ts"), {
    "@/lib/auth/session": { MARKETCLAW_SESSION_COOKIE: "marketclaw_v1_session", verifyMarketClawSession: async () => ({ ...session, mustChangePassword: true }) },
    "@/lib/wecom/oauth-observability": { logWecomOAuth: () => undefined }
  });
  const apiBlocked = await proxyModule.proxy(new NextRequest("https://acceptance.test/api/customers", { headers: { cookie: "marketclaw_v1_session=isolated" } }));
  assert.equal(apiBlocked.status, 428);
  const pageBlocked = await proxyModule.proxy(new NextRequest("https://acceptance.test/customers", { headers: { cookie: "marketclaw_v1_session=isolated" } }));
  assert.equal(pageBlocked.status, 307);
  assert.equal(new URL(pageBlocked.headers.get("location")).pathname, "/account/password");

  const targetIdentityId = store.identities[0].id;
  const targetMemberId = store.users[0].id;
  await memberManagement.updateEnterpriseMember({ enterpriseId: "tenant-a", actorIdentityId: "admin-actor", memberId: targetMemberId, name: "隔离验收用户", email: "renamed@acceptance.test", role: "sales", enabled: true });
  assert.equal(store.identities[0].id, targetIdentityId);
  assert.equal(store.users[0].id, targetMemberId);
  assert.equal(store.users[0].businessMarker, "preserved");
  assert.equal((await login("target@acceptance.test", privatePassword)).status, 401, "old email must stop being a login name");
  assert.equal((await login("renamed@acceptance.test", privatePassword)).status, 200, "new email must log in");
  await assert.rejects(() => memberManagement.updateEnterpriseMember({ enterpriseId: "tenant-a", actorIdentityId: "admin-actor", memberId: targetMemberId, name: "隔离验收用户", email: "duplicate@acceptance.test", role: "sales", enabled: true }), /ACCOUNT_EMAIL_ALREADY_EXISTS/);
  assert.equal(store.identities[0].email, "renamed@acceptance.test", "duplicate-email failure must roll back atomically");
  store.users.push({ ...store.users[0], id: "member-target-second", enterpriseId: "tenant-c", email: "target-second@acceptance.test" });
  await assert.rejects(() => memberManagement.updateEnterpriseMember({ enterpriseId: "tenant-a", actorIdentityId: "admin-actor", memberId: targetMemberId, name: "隔离验收用户", email: "global-change@acceptance.test", role: "sales", enabled: true }), error => error?.name === "GlobalAccountProfileRequiredError");
  assert.equal(store.identities[0].email, "renamed@acceptance.test");

  class AuthenticationRequiredError extends Error {}
  class AuthorizationRequiredError extends Error {}
  let protectedQueryCount = 0;
  const deniedRoute = loadTypescriptModule(path.join(root, "app/api/admin/route.ts"), {
    "@/lib/auth-mode": { AuthenticationRequiredError, AuthorizationRequiredError, requireAdminIdentity: async () => { throw new AuthorizationRequiredError(); } },
    "@/lib/prisma": { prisma: new Proxy({}, { get() { protectedQueryCount += 1; throw new Error("denied caller reached data layer"); } }) },
    "@/lib/admin/member-management": {},
    "@/lib/ai/v1-runtime-diagnostic": { v1RuntimeDiagnostic: () => ({ ready: true }) },
    "@/lib/knowledge/knowledge-mvp": { knowledgeMvpEnabled: () => false },
    "@/lib/platform/impersonation": { PLATFORM_IMPERSONATION_ACTIONS: {}, recordPlatformImpersonationOperation: async () => undefined }
  });
  const denied = await deniedRoute.PATCH(new Request("https://acceptance.test/api/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "member", action: "reset_password", id: "member-target", temporaryCredential: "Never-Reached-2026!", confirmTemporaryCredential: "Never-Reached-2026!" }) }));
  assert.equal(denied.status, 403);
  assert.equal(protectedQueryCount, 0);

  const combinedSource = ["app/api/admin/route.ts", "app/api/platform/accounts/route.ts", "lib/admin/member-management.ts", "lib/platform/platform-account-management.ts"].map(read).join("\n");
  assert.doesNotMatch(combinedSource, /console\.(log|error)\([^\n]*(password|temporaryCredential)/i);
  assert.equal(store.audits.some(event => JSON.stringify(event).includes(manualTemporaryPassword) || JSON.stringify(event).includes(privatePassword)), false);
  const adminPage = read("app/admin/members/page.tsx");
  const platformPage = read("app/platform/accounts/page.tsx");
  const credentialFields = read("components/admin/temporary-credential-fields.tsx");
  assert.match(adminPage, /TemporaryCredentialFields/);
  assert.match(platformPage, /TemporaryCredentialFields/);
  assert.match(credentialFields, /管理员手工设置/);
  assert.ok((adminPage.match(/useState<TemporaryCredentialMode>\("manual"\)/g) || []).length >= 2, "enterprise create/reset must default to manual password");
  assert.ok((platformPage.match(/useState<TemporaryCredentialMode>\("manual"\)/g) || []).length >= 2, "platform create/reset must default to manual password");
  assert.ok(credentialFields.indexOf('value="manual"') < credentialFields.indexOf('value="generated"'), "manual password must be the first option");
  assert.match(platformPage, /tenantId：<code>\{enterprise\.id\}<\/code>/, "platform account groups must expose immutable tenant IDs so same-name enterprises are distinguishable");

  console.log(JSON.stringify({
    status: "ACCOUNT_PASSWORD_MANAGEMENT_PASS",
    isolatedAccount: "PASS_IN_MEMORY_TRANSACTIONAL",
    administratorManualPassword: "PASS_HASHED_NOT_ECHOED",
    firstPasswordChange: "PASS",
    firstChangePageAndApiBypass: "DENIED_307_428",
    selfServicePasswordChange: "PASS_OLD_PASSWORD_AND_SESSIONS_INVALIDATED",
    otherAccountImpact: "NONE",
    loginEmailChange: "PASS_ID_MEMBERSHIP_AND_BUSINESS_PRESERVED",
    duplicateEmail: "REJECTED_ATOMICALLY",
    multiEnterpriseEmailChange: "REQUIRES_PLATFORM_ADMIN",
    unauthorizedOperation: "DENIED_BEFORE_DATA_ACCESS",
    plaintextLeakage: false,
    productionDataUsed: false
  }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
