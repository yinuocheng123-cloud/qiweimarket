const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadTypescriptModule } = require('./typescript-module-loader');
const { recordVerifiedCustomerContext } = loadTypescriptModule(path.join(__dirname, '../lib/sales/context-diagnostics.ts'));
test('acceptance evidence is opt-in, stable for A→B→A, tenant scoped and excludes source values', () => {
  const original = console.info, flag = process.env.MARKETCLAW_WECOM_CONTEXT_DIAGNOSTICS, rows = [];
  console.info = value => rows.push(value);
  try {
    const actor = { enterpriseId: 'private-tenant', userId: 'private-member' };
    const a = { status: 'MATCHED', externalUserId: 'private-external-a', customerId: 'private-customer-a', name: 'private-name', token: 'private-token' };
    delete process.env.MARKETCLAW_WECOM_CONTEXT_DIAGNOSTICS;
    recordVerifiedCustomerContext(actor, 'resolve', a); assert.equal(rows.length, 0);
    process.env.MARKETCLAW_WECOM_CONTEXT_DIAGNOSTICS = 'true';
    recordVerifiedCustomerContext(actor, 'resolve', a);
    recordVerifiedCustomerContext(actor, 'resolve', { ...a, externalUserId: 'private-external-b', customerId: 'private-customer-b' });
    recordVerifiedCustomerContext(actor, 'resolve', a);
    recordVerifiedCustomerContext({ ...actor, enterpriseId: 'other-tenant' }, 'resolve', a);
    recordVerifiedCustomerContext(actor, 'resolve', { ...a, status: 'NEW_CUSTOMER', customerId: '' });
    const [first, second, again, foreign, fresh] = rows.map(JSON.parse);
    assert.equal(first.externalRef, again.externalRef); assert.equal(first.customerRef, again.customerRef);
    assert.notEqual(first.externalRef, second.externalRef); assert.notEqual(first.externalRef, foreign.externalRef);
    assert.notEqual(first.tenantRef, foreign.tenantRef); assert.equal(fresh.customerRef, null);
    assert.doesNotMatch(rows.join('\n'), /private-|other-tenant|token|name/i);
    assert.deepEqual(Object.keys(first).sort(), ['event', 'at', 'action', 'status', 'tenantRef', 'memberRef', 'externalRef', 'customerRef'].sort());
    recordVerifiedCustomerContext(actor, 'resolve', { ...a, status: 'FAILED' }); assert.equal(rows.length, 5);
  } finally { console.info = original; if (flag === undefined) delete process.env.MARKETCLAW_WECOM_CONTEXT_DIAGNOSTICS; else process.env.MARKETCLAW_WECOM_CONTEXT_DIAGNOSTICS = flag; }
});
test('context endpoint uses server actor and records evidence only after verified resolution', async () => {
  const auth = loadTypescriptModule(path.join(__dirname, '../lib/auth-mode.ts'));
  let denied = false, verified = false, observed;
  const route = loadTypescriptModule(path.join(__dirname, '../app/api/sales/context/route.ts'), {
    '@/lib/auth-mode': { ...auth, requireApplicationIdentity: async () => { if (denied) throw new auth.AuthenticationRequiredError(); return { enterpriseId: 'server-tenant', userId: 'server-member' }; } },
    '@/lib/sales/customer-context': { externalCustomerContext: async (actor, external, create) => { observed = { actor, external, create }; if (!verified) throw new Error('private-provider-body'); return { status: 'NEW_CUSTOMER', externalUserId: external, customerId: '' }; } }
  });
  const saved = console.info, flag = process.env.MARKETCLAW_WECOM_CONTEXT_DIAGNOSTICS, rows = [];
  console.info = value => rows.push(value); process.env.MARKETCLAW_WECOM_CONTEXT_DIAGNOSTICS = 'true';
  const req = () => new Request('https://isolated.example.invalid/api/sales/context', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'resolve', externalUserId: 'contact-a', enterpriseId: 'forged-tenant', userId: 'forged-member' }) });
  try {
    denied = true; assert.equal((await route.POST(req())).status, 401); assert.equal(rows.length, 0);
    denied = false; const failed = await route.POST(req()); assert.equal(failed.status, 503); assert.equal(rows.length, 0); assert.doesNotMatch(await failed.text(), /private-provider-body/);
    verified = true; assert.equal((await route.POST(req())).status, 200);
    assert.deepEqual(observed.actor, { enterpriseId: 'server-tenant', userId: 'server-member' }); assert.equal(observed.create, false);
    assert.equal(rows.length, 1); assert.doesNotMatch(rows[0], /server-tenant|server-member|contact-a|forged/);
  } finally { console.info = saved; if (flag === undefined) delete process.env.MARKETCLAW_WECOM_CONTEXT_DIAGNOSTICS; else process.env.MARKETCLAW_WECOM_CONTEXT_DIAGNOSTICS = flag; }
});
