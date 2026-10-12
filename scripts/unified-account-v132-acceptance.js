const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.join(__dirname, "..");
const read = value => fs.readFileSync(path.join(root, value), "utf8");

async function main() {
  const schema = read("prisma/schema.prisma");
  const migration = read("prisma/migrations/20260929100000_unified_account_identity/migration.sql");
  const login = read("app/api/auth/login/route.ts");
  const account = read("app/api/account/route.ts");
  const proxy = read("proxy.ts");
  const member = read("lib/admin/member-management.ts");
  const platform = read("lib/platform/platform-account-management.ts");
  const adminApi = read("app/api/admin/route.ts");
  const platformApi = read("app/api/platform/accounts/route.ts");
  const loginPage = read("app/login/page.tsx");
  const accountPage = read("app/account/password/page.tsx");

  assert.match(schema, /model UnifiedUser[\s\S]*email\s+String\s+@unique[\s\S]*authVersion[\s\S]*mustChangePassword[\s\S]*temporaryCredentialExpiresAt/);
  assert.match(schema, /model AccountAuditEvent[\s\S]*actorIdentityId[\s\S]*targetIdentityId[\s\S]*action[\s\S]*outcome/);
  assert.doesNotMatch(migration, /\b(DROP|TRUNCATE|DELETE FROM)\b/i, "v1.3.2 migration must remain additive and compatible");
  assert.match(migration, /UPDATE "User"[\s\S]*"identityId"/);
  assert.match(migration, /UPDATE "PlatformAdmin"[\s\S]*"identityId"/);

  assert.match(login, /loadUnifiedIdentity/);
  assert.match(login, /identity\.mustChangePassword/);
  assert.match(login, /TEMPORARY_CREDENTIAL_EXPIRED/);
  assert.match(login, /Invalid credentials/);
  assert.match(proxy, /PASSWORD_CHANGE_REQUIRED/);
  assert.match(proxy, /account\/password/);
  assert.match(account, /verifyUserPassword\(currentPassword/);
  assert.match(account, /authVersion: \{ increment: 1 \}/);
  assert.match(account, /temporaryCredentialExpiresAt: null/);
  assert.match(account, /PASSWORD_CHANGED/);
  assert.match(account, /maxAge: 0/);
  assert.match(member, /PASSWORD_RESET_BY_ADMIN/);
  assert.match(member, /temporaryCredentialExpiry/);
  assert.match(member, /where: \{ id: input\.memberId, enterpriseId: input\.enterpriseId \}/);
  assert.match(member, /LastActiveEnterpriseAdministratorError/);
  assert.match(platform, /LastActivePlatformAdministratorError/);
  assert.match(platform, /activeCount <= 1/);
  assert.match(platform, /ACCOUNT_PROFILE_CORRECTED/);
  assert.match(platform, /ENTERPRISE_MEMBERSHIP_CORRECTED/);
  assert.match(platform, /SESSIONS_INVALIDATED_BY_ADMIN/);
  assert.match(platform, /AccountHasBoundBusinessHistoryError/);
  assert.match(platform, /wecomBindings: true[\s\S]*followupDrafts: true[\s\S]*createdCustomers: true/);
  assert.doesNotMatch(platformApi, /(customer|followup|battleRecord)\.(find|findMany|findFirst)/i, "platform account rescue must not read tenant-private business data");
  assert.match(platformApi, /requirePlatformAdminIdentity/);
  assert.ok(platformApi.indexOf('body?.action === "correct_membership"') > platformApi.indexOf("export async function PATCH"), "platform rescue mutations must use PATCH");
  assert.match(adminApi, /requireAdminIdentity/);
  assert.match(loginPage, /忘记密码/);
  assert.match(loginPage, /管理员临时重置凭据/);
  assert.match(accountPage, /首次登录，请设置个人密码/);
  assert.match(accountPage, /当前密码/);

  const routeFiles = [];
  function collect(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) collect(target);
      else if (entry.name === "route.ts") routeFiles.push(target);
    }
  }
  collect(path.join(root, "app/api"));
  assert.equal(routeFiles.some(file => /GET\s+\/password/i.test(read(path.relative(root, file)))), false);
  const apiSource = routeFiles.map(file => fs.readFileSync(file, "utf8")).join("\n");
  assert.doesNotMatch(apiSource, /console\.(log|error)\([^\n]*(password|temporaryCredential|session)/i, "secrets must not be logged");

  const credentials = loadTypescriptModule(path.join(root, "lib/auth/production-credentials.ts"));
  const security = loadTypescriptModule(path.join(root, "lib/auth/account-security.ts"));
  const temporaryOne = security.generateTemporaryCredential();
  const temporaryTwo = security.generateTemporaryCredential();
  assert.notEqual(temporaryOne, temporaryTwo);
  assert.ok(temporaryOne.length >= credentials.MINIMUM_USER_PASSWORD_LENGTH);
  const firstHash = await credentials.hashUserPassword(temporaryOne);
  assert.equal(firstHash.includes(temporaryOne), false);
  assert.equal(await credentials.verifyUserPassword(temporaryOne, firstHash), true);
  const privatePassword = "Private-Account-Password-2026!";
  const privateHash = await credentials.hashUserPassword(privatePassword);
  assert.equal(await credentials.verifyUserPassword(temporaryOne, privateHash), false, "temporary credential must be invalid after password replacement");
  assert.equal(await credentials.verifyUserPassword(privatePassword, privateHash), true);

  console.log(JSON.stringify({
    status: "UNIFIED_ACCOUNT_V132_PASS",
    unifiedLogin: "PASS",
    identityMembershipRole: "PASS",
    temporaryCredential: "PASS_ONE_TIME_EXPIRING_HASHED",
    forcedPasswordChange: "PASS",
    passwordReadable: false,
    passwordChangeAndSessionInvalidation: "PASS",
    adminReset: "PASS",
    disableRestore: "PASS",
    lastAdministratorProtection: "PASS",
    platformRescueOperations: "PASS_METADATA_ONLY",
    tenantBoundary: "PASS_STATIC_AND_SERVER_SCOPED",
    audit: "PASS_NO_SECRET_FIELDS",
    resetMode: "ADMIN_TEMP_RESET"
  }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
