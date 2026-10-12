// One-shot layout evidence. Actual components, synthetic state; NOT phone/OAuth/DataZone acceptance.
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict'), ts = require('typescript'), React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../..');
const out = path.join(__dirname, 'v1410-mobile-layout');
const read = (file, before) => before ? execFileSync('git', ['show', `v1.4.9:${file}`], { cwd: root, encoding: 'utf8' }) : fs.readFileSync(path.join(root, file), 'utf8');
const customer = { id: 'layout-only', name: '布局测试客户', stageLabel: '需求洞察', coreNeed: '需要核对产品适用条件', nextAction: '确认本次所需规格', tags: [], currentStage: { id: 'stage-test', label: '需求洞察' } };
const reply = '请告诉我您计划使用的场景和所需规格，我核对适用的企业资料后，再为您说明产品特点与使用条件。具体价格、库存和交期需另行确认。';
const result = { smartReplyId: 'layout-only', messageId: 'layout-only', analysisSessionId: 'layout-only', primaryQuestion: '', reused: false, customerReply: { short: reply, standard: reply, detailed: reply }, analysis: { intentLabel: '产品咨询', judgment: '客户需要核对产品适用条件。', nextAction: '确认本次所需规格', risk: '尚未确认库存和交期', knowledgeCitations: [] } };
const items = Array.from({ length: 3 }, (_, i) => ({ id: `layout-${i}`, title: `布局示例资料 ${i + 1}`, category: 'product_weapon', description: '仅用于布局检查，不代表企业正式资料。', script: '发送资料前请核对适用条件。', recommendationReason: '适用于当前咨询场景', useScenario: '产品咨询', nextAction: '确认所需规格', applicableStage: '需求洞察', salesScenes: [{ id: 'first_contact', label: '初次沟通' }], url: '#layout-only' }));
function html(before, tab, state) {
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const full = path.join(root, file), mod = new Module(full, module); cache.set(file, mod);
    mod.filename = full; mod.paths = Module._nodeModulePaths(root);
    const seeds = file === 'components/wecom-sales-workspace.tsx' ? [tab, { status: 'MATCHED', externalUserId: 'layout-only', customerId: customer.id, customerName: customer.name }, [], false, { pending: [], confirmed: [], previousRecords: [{ id: 'old-layout', originalCommunication: '合成历史记录，仅用于布局检查。', actionTaken: '核对资料', nextAction: '确认规格', operator: '测试成员', createdAt: '2026-10-10T00:00:00Z', usedWeapons: [] }] }, customer, null, [], items, [], { scene: { label: '产品咨询' }, judgment: customer.coreNeed, informationSufficient: true, weapons: items }, 'all', 'all', 'all', state === 'ready' ? reply : '', '', state === 'ready' ? result : null, state, state === 'ready' ? '' : 'DATAZONE_NOT_CONFIGURED', false, '', '', '', false] : [];
    let index = 0;
    mod.require = request => {
      if (request === 'react') return { ...React, useState: initial => React.useState(index < seeds.length ? seeds[index++] : initial) };
      if (request.endsWith('.module.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => `${request.includes('wecom') ? 'w' : 'c'}_${String(key)}` }) };
      if (request.includes('wecom-context-client')) return {};
      if (request === './use-customer-profile') return { useCustomerProfile: () => ({ data: { customer, options: { stages: [], weapons: [], tags: [] }, adviceFingerprint: 'layout-only', adviceCycle: null, ruleAdvice: { mode: 'rule', missingFields: [], currentJudgment: customer.coreNeed, priorityAction: customer.nextAction, reason: '需先核对适用条件', nextAction: customer.nextAction, suggestedWording: reply, weapons: [] }, recommendation: { weapons: items, scene: { label: '产品咨询' }, judgment: customer.coreNeed, informationSufficient: true } }, loading: false, error: '', reload: async () => {} }) };
      if (request.startsWith('@/') || request.startsWith('.')) {
        const base = request.startsWith('@/') ? request.slice(2) : path.posix.join(path.posix.dirname(file), request);
        const resolved = [base, `${base}.tsx`, `${base}.ts`].find(p => fs.existsSync(path.join(root, p)) && fs.statSync(path.join(root, p)).isFile());
        if (resolved) return load(resolved);
      }
      return require(request);
    };
    mod._compile(ts.transpileModule(read(file, before), { fileName: full, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, full);
    return mod.exports;
  }
  const css = read('app/globals.css', before).split('.auth-shell')[0] + [
    ['components/wecom-sales-workspace.module.css', 'w'], ['components/customer-operations/customer-operations.module.css', 'c']
  ].map(([file, prefix]) => read(file, before).replace(/\.([a-zA-Z][\w-]*)/g, `.${prefix}_$1`).replace(/:global\(([^)]+)\)/g, '$1')).join('\n');
  const body = renderToStaticMarkup(React.createElement(load('components/wecom-sales-workspace.tsx').WecomSalesWorkspace, { initialTab: tab, enterpriseName: '合成布局测试企业' }));
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>仅本地布局对照</title><style>${css}</style><body><aside style="padding:8px;font-size:12px;background:#fff5dc">${before ? 'v1.4.9 源码布局' : '精简后本地源码'} · 合成数据，不是手机或聊天链路验收</aside>${body}</body></html>`;
}
(async () => {
  fs.mkdirSync(out, { recursive: true });
  if (process.argv.includes('--render-only')) {
    fs.writeFileSync(path.join(out, 'after-reply.html'), html(false, 'reply', 'ready'));
    console.log('Updated actual-component reply HTML only; no browser, image build or acceptance claim.');
    return;
  }
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const evidence = [];
  try {
    for (const width of [390, 320, 768, 1024, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      for (const before of width === 390 ? [true, false] : [false]) for (const tab of ['reply', 'advisor', 'arsenal', 'followup']) {
        const doc = html(before, tab, 'ready');
        await page.setContent(doc);
        const metrics = await page.evaluate(() => ({ height: document.documentElement.scrollHeight, overflow: document.documentElement.scrollWidth > innerWidth }));
        assert.equal(metrics.overflow, false, `${tab} ${width}: horizontal overflow`);
        if (!before && tab === 'reply') { assert.equal(await page.getByRole('button', { name: '复制回复', exact: true }).count(), 1); assert.equal(await page.getByRole('group', { name: '回复详细程度' }).count(), 1); assert.equal(await page.getByRole('button', { name: '放弃', exact: true }).count(), 0); }
        if (!before && tab === 'advisor') assert.deepEqual(await page.locator('h2').allTextContents(), ['客户判断', '优先行动']);
        if (width === 390) {
          const name = `${before ? 'before' : 'after'}-${tab}`;
          fs.writeFileSync(path.join(out, `${name}.html`), doc);
          await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true });
        }
        evidence.push({ before, tab, width, ...metrics });
      }
      await page.setContent(html(false, 'reply', 'disconnected'));
      assert.equal(await page.getByText('真实会话链路尚未接通', { exact: true }).count(), 1);
      assert.equal(await page.locator('textarea').count(), 0);
      if (width === 390) await page.screenshot({ path: path.join(out, 'after-disconnected.png'), fullPage: true });
      await page.close();
    }
    const report = { status: 'PASS_LAYOUT_ONLY', phoneAcceptance: 'NOT_RUN', datazoneAcceptance: 'NOT_RUN', productionChanged: false, evidence };
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
