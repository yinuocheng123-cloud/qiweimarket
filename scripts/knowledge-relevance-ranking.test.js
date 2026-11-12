const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {loadTypescriptModule}=require('./typescript-module-loader');
const {rankKnowledgeSources,retrieveKnowledgeSources}=loadTypescriptModule(path.resolve(__dirname,'../lib/knowledge/knowledge-mvp.ts'));
const source=(id,name,normalizedText,type='text')=>({id,name,normalizedText,type,contentHash:`hash-${id}`});
const faq=source('faq','企业问答','<a id="q037"></a>**037．目前有哪些主要产品？**\n<strong>答：</strong>主要有合成甲、合成乙两个系列。\n**038．怎样开始合作？**\n请介绍一下您现在主要做什么产品，方便推荐。','docx');
const noise=[source('placeholder','产品目录与主营产品规则','产品目录\n当前产品目录尚无正式清单，明细待补。'),source('intro','企业介绍','企业介绍\n重视长期合作。'),source('craft','工艺介绍','工艺介绍\n073．热压工艺是什么？\n合成工艺说明。')];

test('offering paraphrases prioritize the complete direct answer over placeholders, titles and craft',()=>{
  for(const query of ['请介绍一下你们的主营产品。','你们主要做什么？','你们有哪些产品？']){
    const hits=rankKnowledgeSources([...noise,faq],query);
    assert.equal(hits[0].sourceId,'faq',query);assert.match(hits[0].location,/第037题/);
    assert.match(hits[0].excerpt,/合成甲、合成乙/);assert.doesNotMatch(hits[0].excerpt,/请介绍一下您/);
    assert.deepEqual(hits.map(h=>h.sourceId),['faq']);
    assert.ok(hits.length<=3);assert.ok(!hits.some(h=>h.excerpt==='企业介绍'||h.excerpt==='工艺介绍'));
  }
});

test('another industry and plain knowledge use the same ranking without names or FAQ numbers',()=>{
  const software=source('software','供应商信息','业务说明\n主营业务包括模拟软件许可和模拟实施服务。');
  assert.equal(rankKnowledgeSources([...noise,software],'你们主要做什么？')[0].sourceId,'software');
  const renamed={...faq,id:'unrelated-tenant-faq',normalizedText:faq.normalizedText.replaceAll('037','962').replaceAll('合成甲','模拟设备A').replaceAll('合成乙','模拟设备B')};
  assert.equal(rankKnowledgeSources([...noise,renamed],'你们有哪些产品？')[0].sourceId,renamed.id);
});

test('specific craft questions and unrelated questions do not gain an offering-answer bonus',()=>{
  assert.equal(rankKnowledgeSources([...noise,faq],'热压工艺是什么？')[0].sourceId,'craft');
  assert.deepEqual(rankKnowledgeSources([...noise,faq],'月球仓库在哪里？'),[]);
  assert.equal(rankKnowledgeSources([source('empty','月球仓库','月球仓库')],'月球仓库').length,0);
  assert.equal(rankKnowledgeSources([source('usage','月球仓库','适用问法：月球仓库')],'月球仓库').length,0);
  assert.deepEqual(rankKnowledgeSources([source('operations','订单说明','内部流程\n现有仓库安排按已确认订单执行。')],'月球仓库在哪里？'),[]);
  assert.equal(rankKnowledgeSources([source('short','材料说明','材料说明\n这项内容介绍拼板。')],'拼板').length,1);
});

test('equal relevance retains newest-first input order instead of sorting source names',()=>{
  const latest={...faq,id:'latest',name:'Z updated guide'};
  const earlier={...faq,id:'earlier',name:'A earlier guide'};
  assert.deepEqual(rankKnowledgeSources([latest,earlier],'你们有哪些产品？').map(h=>h.sourceId),['latest','earlier']);
});

test('explicit missing-knowledge questions still find the relevant placeholder',()=>{
  const hits=rankKnowledgeSources([...noise,faq],'产品目录哪些明细待补？');
  assert.equal(hits[0].sourceId,'placeholder');assert.match(hits[0].excerpt,/待补/);
});

test('tenant and enabled filters isolate different product answers through the existing retrieval entry',async()=>{
  const old=process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED;process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED='true';
  try{
    const rows=[{...faq,enterpriseId:'a',lifecycle:'imported'},
      {...source('b-faq','租户知识','083．有哪些主要产品？\n主要有模拟丙系列。'),enterpriseId:'b',lifecycle:'imported'},
      {...source('disabled','主营产品','083．有哪些主要产品？\n不得使用的下线内容。'),enterpriseId:'a',lifecycle:'disabled'}];
    const store={knowledgeSource:{findMany:async({where,take})=>{assert.equal(where.lifecycle,'imported');assert.equal(take,100);return rows.filter(r=>r.enterpriseId===where.enterpriseId&&r.lifecycle===where.lifecycle);}}};
    const a=await retrieveKnowledgeSources(store,'a','你们主要做什么？');const b=await retrieveKnowledgeSources(store,'b','你们主要做什么？');
    assert.match(a[0].excerpt,/合成甲/);assert.doesNotMatch(a[0].excerpt,/模拟丙|下线/);
    assert.match(b[0].excerpt,/模拟丙/);assert.doesNotMatch(b[0].excerpt,/合成甲|下线/);
  }finally{if(old===undefined)delete process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED;else process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED=old;}
});


test('explicit causal and method topics retain the real matching paragraph',()=>{
  const row=source('process','工艺说明','工艺概览\n一阶选材、二阶稳定、三阶精配。','markdown');
  for(const query of ['你们原木板材为什么稳定？','你们原木板材为何稳定？','原木板材如何稳定？','二阶稳定']){
    const hits=rankKnowledgeSources([row],query);
    assert.equal(hits.length,1,query);assert.equal(hits[0].location,'第2段');
    assert.equal(hits[0].excerpt,'一阶选材、二阶稳定、三阶精配。');
    assert.equal(hits[0].contentHash,row.contentHash);
  }
});

test('a shared word inside a longer causal topic cannot promote unrelated content',()=>{
  const rows=[source('warehouse','内部流程','流程说明\n现有仓库安排按已确认订单执行。')];
  for(const query of ['月球仓库在哪里？','为什么月球仓库爆炸？','如何改造月球仓库？']){
    assert.deepEqual(rankKnowledgeSources(rows,query),[],query);
  }
  assert.deepEqual(rankKnowledgeSources([source('heading','稳定','稳定')],'木材为什么稳定？'),[]);
  assert.deepEqual(rankKnowledgeSources([source('usage','操作手册','适用问法：木材为什么稳定')],'木材为什么稳定？'),[]);
});

test('causal queries preserve compound question citations and do not create unsupported answers',()=>{
  const rows=[source('process','工艺说明','工艺概览\n一阶选材、二阶稳定、三阶精配。'),
    source('delivery','交付说明','交付规则\n交付周期按确认订单约定。')];
  const hits=rankKnowledgeSources(rows,'木材为什么稳定？交付周期如何约定？');
  assert.deepEqual(hits.map(h=>h.sourceId),['process','delivery']);
  assert.deepEqual(rankKnowledgeSources(rows,'航空发动机如何维修？'),[]);
});
