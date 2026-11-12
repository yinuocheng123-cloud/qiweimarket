const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { loadTypescriptModule } = require('./typescript-module-loader');
const target = new URL(process.env.DATABASE_URL || '');
assert.equal(target.hostname, '127.0.0.1');
assert.ok(['sales_p0', 'marketclaw_gate'].includes(target.pathname.slice(1)), 'isolated synthetic database only');
const db = new PrismaClient(), prefix = `identity-${randomUUID()}`;
const enterpriseIds = new Set(), identityIds = new Set(), results = [];
process.env.AUTH_MODE = 'required';
process.env.WECOM_SUITE_ID = prefix;
process.env.WECOM_SUITE_SECRET = 'synthetic-local-only';
process.env.WECOM_APP_ORIGIN = 'https://isolated.example.invalid';
process.env.MARKETCLAW_SESSION_SECRET ||= randomBytes(48).toString('base64url');
process.env.WECOM_CREDENTIAL_ENCRYPTION_KEY = randomBytes(32).toString('base64');
let allowed = true, token, trusted = { corpId: 'a', userId: 'member' }, cancelBeforeIssue = false;
let cancellationTimestamp = Math.floor(Date.now() / 1000);
const logs = [];
const overrides = {
  '@/lib/prisma': { prisma: {
    ...db,
    wecomSuiteCredential: db.wecomSuiteCredential,
    wecomAuthorizationAttempt: db.wecomAuthorizationAttempt,
    wecomAuthorizationNotification: db.wecomAuthorizationNotification,
    wecomTenantBindingIntent: db.wecomTenantBindingIntent,
    wecomAuthorization: db.wecomAuthorization,
    user: db.user, unifiedUser: db.unifiedUser,
    wecomEmployeeBinding: { findUnique: async args => {
      const value = await db.wecomEmployeeBinding.findUnique(args);
      if (cancelBeforeIssue) {
        cancelBeforeIssue = false;
        // A new provider event after reauthorization must not reuse the earlier cancellation receipt.
        cancellationTimestamp = Math.max(cancellationTimestamp + 1, Math.floor(Date.now() / 1000));
        await service.cancelAuthorization(xml(trusted.corpId, cancellationTimestamp));
      }
      return value;
    } },
    $transaction: db.$transaction.bind(db)
  } },
  '@/lib/wecom/provider-client': {
    isAuthorizedSalesMember: async () => allowed,
    getTrustedEmployeeIdentity: async () => trusted,
    clearWecomProviderCaches() {},
    exchangePermanentCode: async () => ({ corpId: 'installer', corpName: 'Synthetic installation', permanentCode: 'synthetic-unused', agentId: 'synthetic-agent', authUserId: 'installer-member' })
  },
  '@/lib/wecom/browser-state': { verifiedWecomOAuthTarget: () => 'reply', WECOM_OAUTH_STATE_COOKIE: 'synthetic-state' },
  'next/headers': { cookies: async () => ({ get: () => token ? { value: token } : undefined }) },
  'next/navigation': { redirect: url => { throw new Error(`REDIRECT:${url}`); } },
  '@/lib/wecom/oauth-observability': {
    ...loadTypescriptModule(path.resolve('lib/wecom/oauth-observability.ts')),
    logWecomOAuth: (event, details) => logs.push({ event, ...details })
  }
};
const load = file => loadTypescriptModule(path.resolve(file), overrides);
const onboarding = load('lib/wecom/employee-onboarding.ts');
const service = load('lib/wecom/authorization-service.ts');
const sessions = load('lib/auth/session.ts');
const auth = load('lib/auth-mode.ts');
const page = load('lib/auth/workspace-page-identity.ts');
const oauth = load('app/api/wecom/oauth/callback/route.ts');
const account = load('app/api/account/route.ts');
const xml = (corp, timestamp) => `<xml><SuiteId>${prefix}</SuiteId><InfoType>cancel_auth</InfoType><TimeStamp>${timestamp}</TimeStamp><AuthCorpId>${corp}</AuthCorpId></xml>`;
const request = () => ({ nextUrl: new URL('https://isolated.example.invalid/api/wecom/oauth/callback?code=synthetic-code&state=synthetic-state'), cookies: { get: () => ({ value: 'synthetic-state' }) } });
async function login(corp, employee, expectedEnterprise) {
  trusted = { corpId: corp, userId: employee };
  const response = await oauth.GET(request());
  assert.match(response.headers.get('location'), /wecom-sidebar\/reply\?wecomOauth=1$/);
  token = response.headers.get('set-cookie').match(/marketclaw_v1_session=([^;]+)/)[1];
  const claims = await sessions.verifyMarketClawSession(token);
  assert.ok(claims.wecom); assert.equal(claims.wecom.enterpriseId, expectedEnterprise);
  const identity = await page.requireWorkspacePageIdentity('/wecom-sidebar/reply', true);
  assert.equal(identity.enterpriseId, expectedEnterprise);
  return { token, claims, identity };
}
async function rejected(corp, employee, code = 'SESSION_IDENTITY_REJECTED') {
  trusted = { corpId: corp, userId: employee };
  const response = await oauth.GET(request());
  assert.match(response.headers.get('location'), new RegExp(`code=${code}$`));
  assert.equal(response.headers.get('set-cookie'), null);
}
async function legacy(corp, employee, extra = {}) {
  const enterpriseId = `${prefix}-${corp}`;
  const user = await db.user.create({ data: { enterpriseId, name: 'Synthetic legacy', email: `${prefix}-${employee}@example.invalid`, role: 'sales', ...extra } });
  await db.wecomEmployeeBinding.create({ data: { suiteId: prefix, corpId: corp, enterpriseId, wecomUserId: employee, userId: user.id } });
  return user;
}
async function main() {
  await db.wecomSuiteCredential.create({ data: { suiteId: prefix, suiteTicketCiphertext: 'synthetic-unused', ticketUpdatedAt: new Date() } });
  for (const corp of ['a', 'b']) {
    const enterpriseId = `${prefix}-${corp}`; enterpriseIds.add(enterpriseId);
    await db.enterprise.create({ data: { id: enterpriseId, name: `Synthetic ${corp}` } });
    await db.wecomAuthorization.create({ data: { suiteId: prefix, corpId: corp, enterpriseId, permanentCodeCiphertext: 'synthetic-unused', authorizationStatus: 'active', authorizedAt: new Date() } });
  }
  await service.installAuthorization(`synthetic-${randomUUID()}`);
  const installed = await db.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId: prefix, corpId: 'installer' } } });
  enterpriseIds.add(installed.enterpriseId);
  const installer = await login('installer', 'installer-member', installed.enterpriseId);
  assert.equal(installer.identity.role, 'admin'); results.push('new-installation-admin-first-entry');

  const first = await login('a', 'member', `${prefix}-a`);
  assert.equal(first.identity.role, 'sales'); results.push('authorized-new-sales-first-entry');
  const repeated = await Promise.all([onboarding.onboardAuthorizedSalesMember(prefix, 'a', 'member'), onboarding.onboardAuthorizedSalesMember(prefix, 'a', 'member')]);
  assert.equal(repeated[0].userId, first.identity.userId); assert.equal(repeated[1].userId, first.identity.userId);
  const concurrent = await Promise.all([onboarding.onboardAuthorizedSalesMember(prefix, 'b', 'concurrent'), onboarding.onboardAuthorizedSalesMember(prefix, 'b', 'concurrent')]);
  assert.equal(concurrent[0].userId, concurrent[1].userId);
  assert.equal(await db.user.count({ where: { enterpriseId: `${prefix}-b` } }), 1);
  assert.equal(await db.unifiedUser.count({ where: { enterpriseMemberships: { some: { enterpriseId: `${prefix}-b` } } } }), 1);
  results.push('concurrent-provisioning-idempotent-no-promotion');

  const orphan = await legacy('a', 'orphan', { authVersion: 7 });
  const recovered = await login('a', 'orphan', `${prefix}-a`);
  assert.equal(recovered.identity.userId, orphan.id); assert.equal(recovered.claims.authVersion, 7);
  const again = await login('a', 'orphan', `${prefix}-a`); assert.equal(again.identity.identityId, recovered.identity.identityId);
  assert.equal(await db.user.count({ where: { email: orphan.email } }), 1);
  results.push('legacy-orphan-authorized-reentry-idempotent');
  await db.unifiedUser.update({ where: { id: recovered.identity.identityId }, data: { authVersion: 11 } });
  const mismatch = await login('a', 'orphan', `${prefix}-a`);
  assert.equal(mismatch.claims.authVersion, 11); assert.equal(mismatch.claims.wecom.memberAuthVersion, 7);
  results.push('different-identity-and-member-versions-valid-new-session');

  await db.unifiedUser.update({ where: { id: recovered.identity.identityId }, data: { mustChangePassword: true } });
  await rejected('a', 'orphan');
  assert.equal((await db.unifiedUser.findUnique({ where: { id: recovered.identity.identityId } })).mustChangePassword, true);
  await db.unifiedUser.update({ where: { id: recovered.identity.identityId }, data: { mustChangePassword: false, enabled: false } });
  await rejected('a', 'orphan');
  assert.equal((await db.unifiedUser.findUnique({ where: { id: recovered.identity.identityId } })).enabled, false);
  const disabled = await legacy('a', 'disabled', { enabled: false });
  await rejected('a', 'disabled', 'UNBOUND_EMPLOYEE');
  assert.equal((await db.user.findUnique({ where: { id: disabled.id } })).identityId, null);
  await assert.rejects(legacy('a', 'invalid-role', { role: 'platform_admin' }), /User_role_allowed_check/);
  allowed = false; await rejected('a', 'outside-scope', 'UNBOUND_EMPLOYEE'); allowed = true;
  await db.enterprise.update({ where: { id: `${prefix}-a` }, data: { enterpriseStatus: 'disabled' } });
  await rejected('a', 'member');
  await db.enterprise.update({ where: { id: `${prefix}-a` }, data: { enterpriseStatus: 'active' } });
  results.push('disabled-password-role-tenant-and-scope-denials-preserved');

  const collision = await legacy('a', 'collision');
  const foreign = await db.unifiedUser.create({ data: { email: collision.email, name: 'Foreign identity', passwordHash: 'not-a-password' } }); identityIds.add(foreign.id);
  await db.user.create({ data: { identityId: foreign.id, enterpriseId: `${prefix}-b`, email: `${prefix}-foreign@example.invalid`, name: 'Other enterprise', role: 'sales' } });
  await rejected('a', 'collision', 'OAUTH_FAILED');
  assert.equal((await db.user.findUnique({ where: { id: collision.id } })).identityId, null);
  const second = await login('b', 'member', `${prefix}-b`);
  identityIds.add(second.identity.identityId);
  assert.notEqual(second.identity.userId, first.identity.userId); assert.notEqual(second.identity.identityId, first.identity.identityId);
  token = await sessions.createMarketClawSession(first.identity.userEmail, 'enterprise', Date.now(), first.claims.authVersion, false, { ...first.claims.wecom, enterpriseId: `${prefix}-b` });
  await assert.rejects(auth.requireApplicationIdentity(), /Authentication is required/);
  results.push('same-email-no-cross-tenant-merge-and-forged-tenant-rejected');

  const beforeCancel = await login('a', 'member', `${prefix}-a`);
  // One unified identity may have two explicit memberships. Revoke only A's WeCom epoch.
  await db.user.update({ where: { id: second.identity.userId }, data: { identityId: first.identity.identityId } });
  const otherAccess = await login('b', 'member', `${prefix}-b`);
  const website = await sessions.createMarketClawSession(first.identity.userEmail, 'enterprise', Date.now(), beforeCancel.claims.authVersion);
  cancellationTimestamp = Math.max(cancellationTimestamp, Math.floor(Date.now() / 1000));
  const firstCancellation = xml('a', cancellationTimestamp);
  await service.cancelAuthorization(firstCancellation);
  token = beforeCancel.token; await assert.rejects(auth.requireApplicationIdentity(), /Authentication is required/);
  assert.equal((await account.GET()).status, 401);
  token = otherAccess.token; assert.equal((await auth.requireApplicationIdentity()).enterpriseId, `${prefix}-b`);
  token = website; assert.equal((await auth.requireApplicationIdentity()).enterpriseId, `${prefix}-a`);
  const cancelledVersion = (await db.user.findUnique({ where: { id: first.identity.userId } })).authVersion;
  await service.cancelAuthorization(firstCancellation);
  assert.equal((await db.user.findUnique({ where: { id: first.identity.userId } })).authVersion, cancelledVersion);
  assert.equal(await db.wecomAuthorizationNotification.count({ where: { suiteId: prefix, corpId: 'a', eventType: 'cancel_auth' } }), 1);
  await rejected('a', 'member', 'UNAUTHORIZED_ENTERPRISE');
  results.push('cancellation-revokes-wecom-including-account-api-other-tenant-and-website-preserved');
  await db.wecomAuthorization.update({ where: { suiteId_corpId: { suiteId: prefix, corpId: 'a' } }, data: { authorizationStatus: 'active', cancelledAt: null } });
  token = beforeCancel.token; await assert.rejects(auth.requireApplicationIdentity(), /Authentication is required/);
  await login('a', 'member', `${prefix}-a`);
  token = undefined; await assert.rejects(auth.requireApplicationIdentity(), /Authentication is required/);
  await login('a', 'member', `${prefix}-a`); results.push('reauthorization-old-session-denied-logout-and-reentry');
  cancelBeforeIssue = true; await rejected('a', 'member', 'UNAUTHORIZED_ENTERPRISE');
  assert.equal(await db.wecomAuthorizationNotification.count({ where: { suiteId: prefix, corpId: 'a', eventType: 'cancel_auth' } }), 2);
  results.push('cancellation-between-lookup-and-issuance-denied');
  assert.ok(logs.some(item => item.event === 'WECOM_MEMBER_IDENTITY_READY' && /^[0-9a-f]{16}$/.test(item.memberRef)));
  assert.ok(logs.some(item => item.event === 'WECOM_SESSION_IDENTITY_REJECTED' && /^[0-9a-f]{16}$/.test(item.correlation)));
  assert.doesNotMatch(JSON.stringify(logs), /synthetic-code|synthetic-state|example\.invalid|synthetic-unused/);
  results.push('metadata-only-correlated-logs');
  console.log(JSON.stringify({ status: 'PASS_LOCAL_POSTGRES', provider: 'SIMULATED_OFFICIAL_RESPONSES', realWecom: 'PENDING_OWNER_ENTRY', cases: results }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  const installations = await db.wecomAuthorization.findMany({ where: { suiteId: prefix }, select: { enterpriseId: true } });
  installations.forEach(row => enterpriseIds.add(row.enterpriseId));
  const owned = await db.user.findMany({ where: { enterpriseId: { in: [...enterpriseIds] } }, select: { identityId: true } });
  owned.forEach(row => { if (row.identityId) identityIds.add(row.identityId); });
  // Include the identity detached only by the shared-identity isolation fixture.
  const generated = await db.unifiedUser.findMany({ where: { email: { contains: prefix } }, select: { id: true } });
  generated.forEach(row => identityIds.add(row.id));
  await db.wecomEmployeeBinding.deleteMany({ where: { suiteId: prefix } });
  await db.wecomDataZoneRuntime.deleteMany({ where: { suiteId: prefix } });
  await db.wecomAuthorization.deleteMany({ where: { suiteId: prefix } });
  await db.wecomAuthorizationNotification.deleteMany({ where: { suiteId: prefix } });
  await db.wecomAuthorizationAttempt.deleteMany({ where: { suiteId: prefix } });
  await db.user.deleteMany({ where: { enterpriseId: { in: [...enterpriseIds] } } });
  await db.unifiedUser.deleteMany({ where: { id: { in: [...identityIds] } } });
  await db.businessPack.deleteMany({ where: { enterpriseId: { in: [...enterpriseIds] } } });
  await db.enterprise.deleteMany({ where: { id: { in: [...enterpriseIds] } } });
  await db.wecomSuiteCredential.deleteMany({ where: { suiteId: prefix } });
  await db.$disconnect();
});

