const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const { loadTypescriptModule } = require('./typescript-module-loader');
let entry = 'single_chat_tools', external = 'synthetic-a', calls = 0, registration;
const sdk = { register: value => { registration = value; }, getContext: async () => ({ entry }), getCurExternalContact: async () => { calls++; return { userId: external }; } };
const { readCurrentExternalContact } = loadTypescriptModule(path.join(__dirname, '../lib/sales/wecom-context-client.ts'), { '@wecom/jssdk': sdk });
test('PC/mobile client adapter uses official userId only; ordinary browsers and unsupported contexts never invent identity', async () => {
  const savedNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), savedLocation = globalThis.location, savedFetch = globalThis.fetch;
  const originalLoad = Module._load;
  Module._load = function(request, parent, isMain) { return request === '@wecom/jssdk' ? sdk : originalLoad(request, parent, isMain); };
  const setUA = userAgent => Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent } });
  let signatures = 0;
  globalThis.location = { href: 'https://isolated.example.invalid/wecom-sidebar/reply?customerId=not-an-external-id#test' };
  globalThis.fetch = async (url, options) => { signatures++; assert.equal(url, '/api/wecom/js-sdk-signature'); assert.equal(JSON.parse(options.body).url.includes('#'), false); return Response.json({ corpId: 'synthetic-corp', suiteId: 'synthetic-suite', agentId: '1' }); };
  try {
    for (const ua of ['Mozilla/5.0 Windows NT 10.0', 'Mozilla/5.0 iPhone Mobile Safari']) { setUA(ua); assert.equal(await readCurrentExternalContact(), null); }
    assert.equal(signatures, 0); assert.equal(calls, 0);
    for (const ua of ['Mozilla/5.0 Windows NT 10.0 wxwork/4.1.36', 'Mozilla/5.0 iPhone wxwork/4.1.36 MicroMessenger/8.0']) {
      setUA(ua);
      for (const id of ['synthetic-a', 'synthetic-b', 'synthetic-a']) { external = id; assert.equal(await readCurrentExternalContact(), id); }
    }
    assert.deepEqual(registration.jsApiList, ['getContext', 'getCurExternalContact']);
    assert.equal(typeof sdk.sendChatMessage, 'undefined', 'formal client adapter must not register a native send path');
    assert.equal(registration.corpId, 'synthetic-corp'); assert.equal(registration.suiteId, 'synthetic-suite');
    const before = calls; entry = 'group_chat_tools'; assert.equal(await readCurrentExternalContact(), null); assert.equal(calls, before);
    entry = 'single_chat_tools'; external = ''; await assert.rejects(readCurrentExternalContact(), /CUSTOMER_CONTEXT_FAILED/);
    entry = 'contact_profile'; external = 'synthetic-profile'; assert.equal(await readCurrentExternalContact(), external);
  } finally {
    if (savedNavigator) Object.defineProperty(globalThis, 'navigator', savedNavigator); else delete globalThis.navigator;
    globalThis.location = savedLocation; globalThis.fetch = savedFetch;
    Module._load = originalLoad;
  }
});
