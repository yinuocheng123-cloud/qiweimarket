const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadTypescriptModule } = require('./typescript-module-loader');
const { rankKnowledgeSources, retrieveKnowledgeSources } = loadTypescriptModule(path.resolve(__dirname, '../lib/knowledge/knowledge-mvp.ts'));
const row = normalizedText => ({ id: 'test-source', name: '测试FAQ', type: 'text', contentHash: 'test-hash', normalizedText });

test('compound questions retain both complete FAQ answers with one traceable source', () => {
  const result = rankKnowledgeSources([row('001. 企业主营什么？\n提供已约定服务。\n024. 特殊材料区别是什么？\n配置约定尺寸。\n025. 其他问题？\n无关的下一题。')], '企业主营什么？特殊材料区别是什么？');
  assert.equal(result.length, 1);
  assert.match(result[0].location, /第001题.*；第024题/);
  assert.match(result[0].excerpt, /提供已约定服务。/);
  assert.match(result[0].excerpt, /配置约定尺寸。/);
  assert.doesNotMatch(result[0].excerpt, /无关的下一题/);
  assert.equal(result[0].contentHash, 'test-hash');
});

test('ordinary-material comparison retrieves buying-material comparison rather than only full versus half processing', () => {
  const source = row('002. 与自己直接买材料相比，多做了什么？\n按约定补充选料与加工准备。\n024. 全精配料与半精配料的主要区别是什么？\n长度配置不同。');
  const result = rankKnowledgeSources([source], '精配料和别的材料有什么区别？')[0];
  assert.match(result.location, /第002题/);
  assert.match(result.excerpt, /按约定补充/);
  assert.match(rankKnowledgeSources([source], '精配料是什么？')[0].location, /第024题/);
});

test('FAQ retrieval keeps the complete multiline answer beyond 280 characters and excludes the next question', () => {
  const answer = '这是对应的正式解释。'.repeat(40) + '\n最后的适用条件不可遗漏。';
  const result = rankKnowledgeSources([row(`024. 测试材料是什么？\n${answer}\n025. 下个产品是什么？\n不属于本题的答案。`)], '测试材料是什么？')[0];
  assert.equal(result.excerpt, `024. 测试材料是什么？\n${answer}`);
  assert.match(result.location, /第024题/);
  assert.equal(result.contentHash, 'test-hash');
});

test('an empty FAQ question cannot borrow the next answer', () => {
  assert.deepEqual(rankKnowledgeSources([row('024. 独有问题是什么？\n025. 其他事情是什么？\n其他答案。')], '独有问题'), []);
});

test('FAQ stops at a section heading and supports Markdown numbered questions', () => {
  const result = rankKnowledgeSources([row('## 024. 特殊木料是什么？\n对应答案。\n第四部分 其他事项\n不相关内容。')], '特殊木料')[0];
  assert.equal(result.excerpt, '## 024. 特殊木料是什么？\n对应答案。');
});

test('ordinary knowledge keeps existing paragraph and excerpt boundaries', () => {
  const result = rankKnowledgeSources([row('标题\n木料内容。'.repeat(80))], '木料内容')[0];
  assert.equal(result.excerpt, '木料内容。标题');
  assert.equal(result.location, '第2段');
});

test('office HTML anchors and bold FAQ retain answer, source position and hash',()=>{
  const source={...row('目录\n<a id="q060"></a>**060．可以先发货后付款吗？**\n<strong>答：</strong>合成付款条件。\n<a id="q061"></a>**061．其他问题？**\n不得混入的下一题。'),type:'docx'};
  const hit=rankKnowledgeSources([source],'先付一部分行不行？')[0];
  assert.match(hit.excerpt,/合成付款条件/);assert.doesNotMatch(hit.excerpt,/不得混入/);assert.equal(hit.location,'第060题（第2段）');assert.equal(hit.contentHash,'test-hash');
});
test('generic pronouns and location words do not retrieve unrelated FAQ',()=>{
  assert.deepEqual(rankKnowledgeSources([row('052. 你们的价格差别在哪里？\n这是价格解释。')],'你们的月球仓库在哪里？'),[]);
});
test('last office FAQ does not swallow internal appendix',()=>{const source={...row('<a id="q100"></a>**100．产品价值是什么？**\n<strong>答：</strong>有依据的解释。\n<a id="appendix1"></a>**附录一｜学习索引**\n仅供内部使用。'),type:'docx'};const hit=rankKnowledgeSources([source],'产品价值')[0];assert.match(hit.excerpt,/有依据的解释/);assert.doesNotMatch(hit.excerpt,/附录|仅供内部/);});

test('existing tenant, imported lifecycle and disabled retrieval boundaries remain intact', async () => {
  const previous = process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED;
  try {
    process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED = 'true';
    const store = { knowledgeSource: { findMany: async args => {
      assert.deepEqual(args.where, { enterpriseId: 'test-tenant', lifecycle: 'imported', category: { not: 'champion_playbook' }, type: { not: 'champion_playbook' } });
      assert.equal(args.take, 100);
      return [row('001. 木料是什么？\n对应的解释。')];
    } } };
    assert.equal((await retrieveKnowledgeSources(store, 'test-tenant', '木料是什么？')).length, 1);
    process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED = 'false';
    assert.deepEqual(await retrieveKnowledgeSources({ knowledgeSource: { findMany: () => { throw Error('must not read'); } } }, 'test-tenant', '木料'), []);
  } finally {
    if (previous === undefined) delete process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED;
    else process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED = previous;
  }
});
