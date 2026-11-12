// Isolated component/transport tests, NOT real Ark or phone acceptance.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const root = path.resolve(__dirname, '..');
function load(file, overrides, timing = { setTimeout, clearTimeout }) {
  const compiled = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true
  }}).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', 'setTimeout', 'clearTimeout', compiled)(id => id in overrides ? overrides[id] : id.endsWith('.module.css') ? {} : require(id), mod, mod.exports, timing.setTimeout, timing.clearTimeout);
  return mod.exports;
}
function nodes(node) { return Array.isArray(node) ? node.flatMap(nodes) : node?.props ? [node, ...nodes(node.props.children)] : []; }
const deferred = () => { let resolve; const promise = new Promise(r => resolve = r); return { promise, resolve }; };
const activeHarnesses = new Set();
test.afterEach(() => { for (const dispose of activeHarnesses) dispose(); });
async function harness(options = {}) {
  let cursor = 0, tree, pendingEffects = [], native = options.native ?? 'external-a';
  const slots = [], requests = [], copies = [], listeners = {}, timers = [];
  const cleanups = new Map(), scheduled = new Map();
  let timerSequence = 0;
  const timing = { setTimeout(fn, delay) { const id = ++timerSequence; scheduled.set(id, { fn, delay }); return id; }, clearTimeout(id) { scheduled.delete(id); } };
  const previousGlobals = new Map(['window', 'document', 'navigator', 'fetch', 'sessionStorage'].map(key => [key, Object.getOwnPropertyDescriptor(global, key)]));
  function dispose() {
    for (const cleanup of cleanups.values()) cleanup();
    cleanups.clear(); scheduled.clear();
    for (const [key, descriptor] of previousGlobals) { if (descriptor) Object.defineProperty(global, key, descriptor); else delete global[key]; }
    activeHarnesses.delete(dispose);
  }
  activeHarnesses.add(dispose);
  const hooks = { ...React,
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef(initial) { const i = cursor++; return slots[i] ||= { current: initial }; },
    useCallback(fn, deps) { const i = cursor++; const old = slots[i]; if (!old || deps.some((v,n) => !Object.is(v,old.deps[n]))) slots[i] = { fn, deps }; return slots[i].fn; },
    useEffect(fn, deps) { const i = cursor++; const old = slots[i]; if (!old || deps.some((v, n) => !Object.is(v, old[n]))) { slots[i] = deps; pendingEffects.push({ index: i, fn }); } }
  };
  const storage = new Map();
  global.sessionStorage = { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k) };
  global.window = { addEventListener: (k,v) => { listeners[k] = v; }, removeEventListener() {}, setInterval: fn => { timers.push(fn); return timers.length; }, clearInterval() {}, setTimeout };
  global.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(global, 'navigator', { configurable: true, value: { userAgent: 'wxwork', clipboard: { writeText: async text => { copies.push(text); } } } });
  let automatic, manual;
  global.fetch = async (url, options) => {
    const body = options?.body ? JSON.parse(options.body) : null;
    requests.push({ url, body });
    let result;
    if (url === '/api/sales/context') result = body ? { status: 'MATCHED', customerId: body.externalUserId, externalUserId: body.externalUserId, customerName: body.externalUserId } : { customers: [{ id: 'manual-a', name: '手选甲' }, { id: 'manual-b', name: '手选乙' }] };
    else if (url.startsWith('/api/sales/followups')) { const id = new URL(url, 'http://local.test').searchParams.get('customerId'); result = { pending: [], confirmed: [], customer: { id, name: id } }; }
    else if (url === '/api/sales/current-conversation-reply') result = automatic ? await automatic.promise : { code: 'DATAZONE_NO_NOTIFICATION' };
    else if (url === '/api/sales/analyze') result = manual ? await manual.promise : { code: 'AI_UNAVAILABLE' };
    else if (url === '/api/sales/arsenal') result = { items: [], customerStages: [] };
    else if (url.startsWith('/api/customers/')) result = { recommendation: { weapons: [{ id: 'history-material', title: 'history material' }] } };
    else throw Error('Unexpected transport: ' + url);
    return { ok: !result.code, status: result.code ? 503 : 200, json: async () => result };
  };
  const Panel = () => null;
  const conversation = load('lib/sales/conversation.ts', {});
  const { WecomSalesWorkspace } = load('components/wecom-sales-workspace.tsx', {
    react: hooks, '@/lib/sales/conversation': conversation,
    // This transport harness observes copied text; real fallback branches are tested separately.
    '@/lib/browser-clipboard': { copyTextWithFallback: async text => { await navigator.clipboard.writeText(text); return true; } },
    './customer-operations/customer-profile-card': { CustomerProfileCard: () => null },
    './customer-operations/customer-history': { CustomerHistory: () => null },
    '@/lib/sales/wecom-context-client': { readCurrentExternalContact: async () => { if (options.sdkError) throw new Error(options.sdkError); return native; }, readCurrentWecomContext: async () => ({ entry: 'single_chat_tools', externalUserId: native }) },
    '@/components/customer-operations/customer-manual-followup-form': { CustomerManualFollowupForm: () => null },
    '@/lib/arsenal-recommendation': { SALES_SCENES: [] }, '@/components/smart-reply-panel': { SmartReplyPanel: Panel }
  }, timing);
  function render() { cursor = 0; pendingEffects = []; tree = WecomSalesWorkspace({ initialTab: options.tab || 'reply', enterpriseName: 'Isolated tenant', initialCustomer: options.initialCustomer, initialManual: options.initialManual }); }
  async function settle() { for (let i = 0; i < 5; i++) { render(); const effects = pendingEffects; effects.forEach(({ index, fn }) => { cleanups.get(index)?.(); const cleanup = fn(); if (typeof cleanup === 'function') cleanups.set(index, cleanup); else cleanups.delete(index); }); await new Promise(setImmediate); } render(); }
  await settle();
  return { requests, copies, storage, settle, dispose,
    scheduledCount() { return scheduled.size; },
    async tick(delay) { for (const [id, task] of [...scheduled]) { if (task.delay !== delay) continue; scheduled.delete(id); await task.fn(); } await settle(); },
    async click(label) { await nodes(tree).find(n => n.type === 'button' && n.props.children === label).props.onClick(); await settle(); },
    async select(id) { await nodes(tree).find(n => n.type === 'select' && n.props['aria-label'] === '手动选择客户').props.onChange({ target: { value: id } }); await settle(); },
    panel() { return nodes(tree).find(n => n.type === Panel).props; },
    autoPending() { automatic = deferred(); return automatic; },
    manualPending() { manual = deferred(); return manual; },
    nodes() { return nodes(tree); },
    async switchCustomer(id = 'external-b') { native = id; listeners.focus(); await settle(); },
    async tab(label) {
      const nav = nodes(tree).find(n => n.type === 'nav' && n.props['aria-label'] === '销售功能');
      assert.ok(nav, 'sales navigation must exist');
      const buttons = nodes(nav).filter(n => n.type === 'button' && nodes(n).some(child => child.props.children === label));
      assert.equal(buttons.length, 1, 'exactly one navigation button must contain ' + label);
      buttons[0].props.onClick(); await settle();
    }
  };
}
function manualResult(request) {
  const id = request.analysisSessionId;
  return { analysisSessionId: id, analysis: { recommendedAction: 'fixture next', risks: [], knowledgeCitations: [{ sourceId: 'fixture-tenant-source' }] }, materials: [],
    smartReply: { analysisSessionId: id, primaryQuestion: request.communication, sessionBindings: Object.fromEntries(Array.from({ length: 11 }, (_,i) => [i,id])), generationMode: 'STANDARD', customerReply: { short: 'fixture short', standard: 'fixture standard', detailed: 'fixture detailed' } } };
}
module.exports = { harness };
if (require.main === module) {
test('SDK failure is separate from manual customer history, focus and customer switching', async () => {
  const h = await harness({ sdkError: 'SDK_UNAVAILABLE', tab: 'advisor' });
  assert.ok(h.nodes().some(n => n.props['data-error-code'] === 'SDK_UNAVAILABLE'));
  assert.equal(h.nodes().some(n => n.type === 'h2' && n.props.children === 'AI判断'), false);
  await h.click('手动选择客户'); await h.select('manual-a');
  assert.equal(h.nodes().some(n => n.props.role === 'alert'), false);
  await h.switchCustomer('unrelated-native-chat');
  assert.equal(h.nodes().some(n => n.props.role === 'alert'), false);
  assert.ok(h.requests.some(r => r.url === '/api/sales/followups?customerId=manual-a'));
  await h.select('manual-b');
  assert.ok(h.requests.some(r => r.url === '/api/sales/followups?customerId=manual-b'));
  assert.equal(h.requests.some(r => r.url === '/api/sales/context' && r.body), false);
  assert.equal(h.requests.some(r => /analyze|current-conversation-reply/.test(r.url)), false);
});

test('explicit customer link works inside WeCom despite unavailable SDK', async () => {
  const h = await harness({ sdkError: 'LICENSE_INVALID', initialCustomer: { id: 'manual-a', name: '手选甲' }, initialManual: true });
  assert.equal(h.nodes().some(n => n.props.role === 'alert'), false);
  assert.ok(h.requests.some(r => r.url === '/api/sales/followups?customerId=manual-a'));
  await h.switchCustomer('external-other');
  assert.equal(h.panel().mode, 'manual');
  assert.equal(h.requests.some(r => r.url === '/api/sales/context'), false);
});

test('a URL customer alone never overrides the native chat; explicit manual mode is required', async () => {
  const h = await harness({ initialCustomer: { id: 'manual-a', name: '手选甲' } });
  assert.ok(h.requests.some(r => r.url === '/api/sales/followups?customerId=external-a'));
  assert.equal(h.requests.some(r => r.url.includes('customerId=manual-a')), false);
});
test('unknown customer can generate without borrowing previous identity or saving followup', async () => {
  const h = await harness();
  await h.switchCustomer('');
  assert.equal(h.panel().mode, 'manual');
  h.panel().onManualMessageChange('unassigned question'); await h.settle();
  const response = h.manualPending(); h.panel().onGenerateManual(); await h.settle();
  const request = h.requests.find(r => r.url === '/api/sales/analyze').body;
  assert.equal(request.customerId, null);
  response.resolve(manualResult(request)); await h.settle();
  assert.equal(h.panel().status, 'ready'); assert.equal(h.storage.size, 0);
  await h.tab('跟进记录');
  assert.equal(h.nodes().some(n => n.type?.name === 'CustomerManualFollowupForm'), false);
});
test('current recommendation including empty result takes precedence over customer history', async () => {
  const h = await harness(); h.panel().onManualMessageChange('current question'); await h.settle();
  const response = h.manualPending(); h.panel().onGenerateManual(); await h.settle();
  const request = h.requests.find(r => r.url === '/api/sales/analyze').body;
  response.resolve(manualResult(request)); await h.settle();
  await h.tab('武器库');
  assert.equal(h.nodes().some(n => n.props.items?.some(i => i.id === 'history-material')), false);
  assert.ok(h.nodes().some(n => n.props.children === '本次暂无合适资料'));
});
test('WeCom disconnected panel exposes existing manual input and generation', () => {
  const { SmartReplyPanel } = load('components/smart-reply-panel.tsx', { react: { ...React, useState: x => [x,()=>{}], useRef: () => ({current:null}), useEffect() {} } });
  const tree = nodes(SmartReplyPanel({ mode:'wecom', status:'disconnected', manualMessage:'explicit user input', result:null, materials:[], onGenerateManual(){} }));
  assert.ok(tree.find(n => n.type === 'textarea' && n.props.id === 'manual-customer-message'));
  assert.equal(tree.find(n => n.type === 'button' && n.props.children === '生成推荐回复').props.disabled, false);
});
test('explicit input submits for WeCom customer; edit and copy reuse current result (transport double)', async () => {
  const h = await harness(); assert.equal(h.panel().status, 'disconnected');
  h.panel().onManualMessageChange('explicit pasted question'); await h.settle();
  const response = h.manualPending(); h.panel().onGenerateManual(); await h.settle();
  const request = h.requests.find(r => r.url === '/api/sales/analyze').body;
  assert.equal(request.customerId, 'external-a'); assert.equal(request.communication, 'explicit pasted question');
  response.resolve(manualResult(request)); await h.settle();
  assert.equal(h.panel().status, 'ready'); assert.equal(h.panel().mode, 'manual');
  h.panel().onReplyChange('sales edited reply'); await h.settle(); h.panel().onCopy(); await h.settle();
  assert.deepEqual(h.copies, ['sales edited reply']); assert.equal(h.storage.size, 0);
  assert.equal(h.requests.some(r => /send/.test(r.url)), false);
});
test('late automatic result cannot overwrite manually entered text or become manual request text', async () => {
  const h = await harness(); const auto = h.autoPending(); h.panel().onRegenerate(); await h.settle();
  h.panel().onManualMessageChange('my draft'); await h.settle();
  auto.resolve({ status:'READY', analysisSessionId:'automatic', analysis:{ recommendedReply:'zone reply', summary:'restricted summary' } }); await h.settle();
  assert.equal(h.panel().manualMessage, 'my draft'); assert.equal(h.panel().result, null);
  assert.equal(h.requests.some(r => r.url === '/api/sales/analyze'), false);
});
test('automatic success remains automatic without manual action', async () => {
  const h = await harness(); const auto = h.autoPending(); h.panel().onRegenerate(); await h.settle();
  auto.resolve({ status:'READY', analysisSessionId:'automatic', customerReply:{ short:'zone short', standard:'zone reply', detailed:'zone detailed' }, analysis:{ recommendedReply:'zone reply', summary:'zone summary' } }); await h.settle();
  assert.equal(h.panel().reply, 'zone reply'); assert.equal(h.panel().mode, 'wecom'); assert.equal(h.panel().manualMessage, '');
  assert.equal(h.requests.some(r => r.url === '/api/sales/analyze'), false);
});
test('automatic response rejects missing or identical three-level replies', async () => {
  for (const customerReply of [undefined, { short:'same', standard:'same', detailed:'same' }]) {
    const h = await harness(); const auto = h.autoPending(); h.panel().onRegenerate(); await h.settle();
    auto.resolve({ status:'READY', analysisSessionId:'automatic', customerReply, analysis:{ recommendedReply:'legacy reply' } }); await h.settle();
    assert.equal(h.panel().errorCode, 'DATAZONE_RESULT_FAILED'); assert.equal(h.panel().result, null);
    h.dispose();
  }
});
test('automatic polling respects visibility and edited drafts and cleans up on unmount', async () => {
  const h = await harness();
  const count = () => h.requests.filter(r => r.url === '/api/sales/current-conversation-reply').length;
  const initial = count(); assert.equal(h.scheduledCount(), 1);
  await h.tick(12000); assert.equal(count(), initial + 1);
  document.visibilityState = 'hidden'; await h.tick(12000); assert.equal(count(), initial + 1);
  document.visibilityState = 'visible'; h.panel().onReplyChange('sales draft'); await h.settle();
  await h.tick(12000); assert.equal(count(), initial + 1);
  h.dispose(); assert.equal(h.scheduledCount(), 0);
});
test('customer switch clears manual content and rejects late previous-customer result', async () => {
  const h = await harness(); h.panel().onManualMessageChange('customer A draft'); await h.settle();
  const response = h.manualPending(); h.panel().onGenerateManual(); await h.settle();
  const request = h.requests.find(r => r.url === '/api/sales/analyze').body;
  await h.switchCustomer(); response.resolve(manualResult(request)); await h.settle();
  assert.equal(h.panel().manualMessage, ''); assert.equal(h.panel().result, null); assert.equal(h.panel().reply, '');
});
test('manual AI failure preserves input and never fabricates a recommendation', async () => {
  const h = await harness(); h.panel().onManualMessageChange('question'); await h.settle();
  h.panel().onGenerateManual(); await h.settle();
  assert.equal(h.panel().status, 'error'); assert.equal(h.panel().errorCode, 'AI_UNAVAILABLE');
  assert.equal(h.panel().manualMessage, 'question'); assert.equal(h.panel().result, null);
});
test('editing a question during generation rejects the obsolete manual response', async () => {
  const h = await harness(); h.panel().onManualMessageChange('first question'); await h.settle();
  const response = h.manualPending(); h.panel().onGenerateManual(); await h.settle();
  const request = h.requests.find(r => r.url === '/api/sales/analyze').body;
  h.panel().onManualMessageChange('updated question'); await h.settle();
  response.resolve(manualResult(request)); await h.settle();
  assert.equal(h.panel().manualMessage, 'updated question'); assert.equal(h.panel().result, null); assert.equal(h.panel().busy, false);
});
test('late automatic failure does not replace successful manual result or edited reply', async () => {
  const h = await harness(); const auto = h.autoPending(); h.panel().onRegenerate(); await h.settle();
  h.panel().onManualMessageChange('manual question'); await h.settle();
  const response = h.manualPending(); h.panel().onGenerateManual(); await h.settle();
  response.resolve(manualResult(h.requests.find(r => r.url === '/api/sales/analyze').body)); await h.settle();
  h.panel().onReplyChange('edited manual reply'); await h.settle();
  auto.resolve({code:'DATAZONE_KNOWLEDGE_NOT_READY'}); await h.settle();
  assert.equal(h.panel().status, 'ready'); assert.equal(h.panel().reply, 'edited manual reply');
});
}
