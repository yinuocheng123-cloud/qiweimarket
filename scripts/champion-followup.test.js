const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadTypescriptModule } = require('./typescript-module-loader');
const { extractFollowupDraft, unresolvedFollowupFact } = loadTypescriptModule(path.resolve(__dirname, '../lib/knowledge/champion-followup.ts'));

test('explicit recorded question and reply are selected without an adjacent AI suggestion', () => {
  const draft = extractFollowupDraft('客户问：A型哑光小样怎么拿？；销售实际回复：我先核实小样。AI建议回复：保证寄到。\n事实依据：已备案的表面规格说明\n承诺边界：领取方式须核实', []);
  assert.equal(draft.fields.question, 'A型哑光小样怎么拿？');
  assert.equal(draft.fields.reply, '我先核实小样');
  assert.equal(draft.fields.scene, '样品咨询');
  assert.ok(draft.fields.matchTerms.length);
  assert.equal(draft.fields.evidence, '已备案的表面规格说明');
  assert.equal(draft.fields.conditions, '领取方式须核实');
  assert.equal(draft.fields.feedback, '未记录');
});

test('suggested responses and explicit non-replies remain blank, while a stated need to verify is a reply', () => {
  for (const text of [
    '客户问：能看小样吗？\n建议回复：可以寄送。',
    '客户问：能看小样吗？\n销售实际回复：尚未回复。\nAI建议回复：可以寄送。',
    '客户问：能看小样吗？\n销售回复：\nAI 建议直接寄出。',
  ]) {
    const draft = extractFollowupDraft(text, []);
    assert.equal(draft.fields.reply, '');
    assert.ok(unresolvedFollowupFact(draft.fields.evidence));
    assert.ok(unresolvedFollowupFact(draft.fields.conditions));
  }
  assert.equal(extractFollowupDraft('客户问：能先看样吗？\n销售实际回复：待核实。', []).fields.reply, '待核实。');
});

test('customer names and phone numbers never enter suggestions', () => {
  const draft = extractFollowupDraft('客户问：专属客户乙是否可先看样？\n销售回复：联系 13800138000 核对样品。', ['专属客户乙']);
  assert.doesNotMatch(JSON.stringify(draft), /专属客户乙|13800138000/);
});
