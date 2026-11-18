'use strict';
const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto'),Module=require('module'),assert=require('assert/strict');
const repo=path.resolve(__dirname,'..').replaceAll('\\','/');
const evidence=path.join(repo,'docs/acceptance/2026-11-18-datazone-source-markers');
const legacyRepo=process.env.LEGACY_PROGRAM_ROOT||'C:/Users/Administrator/Documents/New project 14/marketclaw-v140-candidate-freeze';
const python=process.env.PYTHON_BINARY||'C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe';
const req=Module.createRequire(repo+'/package.json'),ts=req('typescript'),React=req('react');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const read=p=>fs.readFileSync(repo+'/'+p,'utf8');
const deny=()=>{throw Error('EXTERNAL_OPERATION_FORBIDDEN')};
const provider={getCorpAccessToken:deny,WecomProviderError:class extends Error{}};
function load(source,label,overrides={}){
 const m=new Module(label);m.filename=repo+'/'+label;m.paths=Module._nodeModulePaths(repo);
 m.require=id=>Object.hasOwn(overrides,id)?overrides[id]:id.startsWith('node:')?require(id):(()=>{throw Error('UNEXPECTED_IMPORT:'+id)})();
 m._compile(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,m.filename);return m.exports;
}
const prodSource=cp.execFileSync('git',['-c','safe.directory='+repo,'-C',repo,'show','54d0bf8cd7f065847394150aba3ab5ab0df16a4a:lib/wecom/datazone-client.ts'],{encoding:'utf8'});
const prod=load(prodSource,'local-prod.ts',{'@/lib/wecom/provider-client':provider});
const client=load(read('lib/wecom/datazone-client.ts'),'local-candidate.ts',{'@/lib/wecom/provider-client':provider});
const knowledge=load(read('lib/wecom/datazone-knowledge.ts'),'local-knowledge.ts',{'@/lib/prisma':{prisma:new Proxy({},{get:deny})},'@/lib/knowledge/knowledge-mvp':{},'@/lib/wecom/provider-client':provider,'@/lib/wecom/datazone-client':client});
const service=load(read('lib/sales/current-conversation-reply.ts'),'local-service.ts',{'@/lib/wecom/datazone-knowledge':knowledge,'@/lib/prisma':{prisma:new Proxy({},{get:deny})},'@/lib/wecom/configuration':{},'@/lib/wecom/provider-client':provider,'@/lib/wecom/secret-store':{},'@/lib/wecom/datazone-client':client,'@/lib/sales/api-error':{}});
const wrap=analysis=>({status:'ANALYSIS_READY',analysis});
const publish=(analysis,rows,tenant='synthetic_enterprise')=>service.publicAnalysis('synthetic_task','synthetic_message',client.parseAnalysis(wrap(analysis)).analysis,false,rows,tenant);
const previous=JSON.parse(fs.readFileSync(repo+'/docs/acceptance/2026-11-17-datazone-pilot/contract-samples.synthetic.json','utf8'));
const originalRows=[{id:'synthetic_doc',enterpriseId:'synthetic_enterprise',name:'合成协议样例',type:'test',normalizedText:previous.newFormat.reply_options[0].source_refs[0].excerpt,contentHash:previous.newFormat.reply_options[0].source_refs[0].content_hash,updatedAt:new Date('2026-11-17T00:00:00Z')}];
previous.newFormat.reply_options.forEach(option=>option.source_refs.forEach(ref=>delete ref.excerpt));
const checks=[];
function check(name,fn){const value=fn();checks.push({name,status:'PASS',value});}
check('production_legacy',()=>{assert.equal(prod.parseAnalysis(wrap(previous.legacy)).status,'ready');return 'ready'});
check('production_reply_options_only',()=>{assert.throws(()=>prod.parseAnalysis(wrap(previous.newFormat)),e=>e.code==='DATAZONE_RESULT_FAILED');return 'EXPECTED_DATAZONE_RESULT_FAILED'});
check('production_both_fields',()=>{const r=prod.parseAnalysis(wrap({...previous.legacy,reply_options:previous.newFormat.reply_options}));assert.equal(Object.hasOwn(r.analysis,'reply_options'),false);return 'NEW_FIELDS_DROPPED'});
check('candidate_three_tiers_and_exact_refs',()=>{const r=publish(previous.newFormat,originalRows);assert.deepEqual(Object.values(r.optionStatus),['ready','ready','ready']);assert.equal(new Set(Object.values(r.customerReply)).size,3);assert.deepEqual(Object.values(r.optionCitations).map(x=>x.length),[1,1,1]);assert.equal(r.autoSend,false);return 'THREE_DISTINCT_WITH_REFS'});
check('candidate_without_refs',()=>{const a=structuredClone(previous.newFormat);a.reply_options.forEach(x=>x.source_refs=[]);const r=publish(a,originalRows);assert.deepEqual(Object.values(r.optionStatus),Array(3).fill('insufficient_evidence'));assert.deepEqual(Object.values(r.customerReply),['','','']);return 'FAIL_CLOSED'});
check('candidate_wrong_tenant_refs',()=>{assert.deepEqual(Object.values(publish(previous.newFormat,originalRows,'another_enterprise').optionStatus),Array(3).fill('failed'));return 'REJECTED'});
check('candidate_fabricated_excerpt',()=>{const a=structuredClone(previous.newFormat);a.reply_options.forEach(x=>x.source_refs[0].excerpt='这段文字在当前企业原文中完全不存在，必须拒绝作为知识依据。');assert.deepEqual(Object.values(publish(a,originalRows).optionStatus),Array(3).fill('failed'));return 'REJECTED'});

// Three distinct synthetic source records demonstrate per-option preservation.
const excerpts=['合成资料甲：应用场景需要先核对实际使用位置，本例仅用于协议验证。','合成资料乙：方案比较应依据已核实的内容，未知部分需要人工确认。','合成资料丙：可以先整理客户需求清单，再共同确定后续沟通安排。'];
const rows=excerpts.map((text,i)=>({id:'synthetic_doc_'+i,enterpriseId:'synthetic_enterprise',name:'合成资料'+['甲','乙','丙'][i],type:'test',normalizedText:text,contentHash:sha(text),updatedAt:new Date('2026-11-17T00:00:00Z')}));
const three=structuredClone(previous.newFormat);
three.reply_options.forEach((x,i)=>x.source_refs=[{source_id:rows[i].id,content_hash:rows[i].contentHash}]);
const noRefs=structuredClone(three);noRefs.reply_options.forEach(x=>x.source_refs=[]);
const partialFailure=structuredClone(three);partialFailure.reply_options[1].status='failed';
const fixture={synthetic:true,newFormat:three,legacy:previous.legacy,noRefs,partialFailure};
const fixturePath=evidence+'/integration-input.synthetic.json';fixture.rows=rows;fixture.revision=sha(JSON.stringify(rows));fixture.knowledge_docx=knowledge.knowledgeDocument({rows,revision:fixture.revision}).toString('base64');fs.writeFileSync(fixturePath,JSON.stringify(fixture,null,2)+'\n');

if(process.argv.includes('--prepare-only')) {console.log('Synthetic DOCX/fixtures prepared; existing seven checks '+checks.length+'/7 PASS');process.exit(0);}
const outputPath=process.env.IMAGE_PROBE_OUTPUT;
const probe=outputPath?JSON.parse(fs.readFileSync(outputPath,'utf8')):JSON.parse(cp.execFileSync(python,['-B',repo+'/scripts/datazone-pilot-probe.py',repo+'/integrations/wecom-datazone/src',fixturePath],{encoding:'utf8',env:{...process.env,PYTHONUTF8:'1'},timeout:30000}));
const application=publish(probe.wires.pilot.analysis,rows);
assert.deepEqual(Object.values(application.optionCitations).map(x=>x[0].source_id),rows.map(x=>x.id));
assert.deepEqual(Object.values(application.customerReply),three.reply_options.map(x=>x.text));
assert.equal(prod.parseAnalysis(probe.wires.legacy).status,'ready');
assert.throws(()=>client.parseAnalysis(probe.wires.legacy),e=>e.code==='DATAZONE_PROTOCOL_MISMATCH');
const legacyPython=JSON.parse(cp.execFileSync(python,['-B',repo+'/scripts/datazone-legacy-probe.py',legacyRepo,fixturePath,'legacy'],{encoding:'utf8',env:{...process.env,PYTHONUTF8:'1'},timeout:30000}));
assert.deepEqual(legacyPython.results.find(x=>x.case==='legacy').wire.output,probe.wires.legacy);
// Reuse the repository's component harness: actual component/event handlers,
// deterministic hooks, no browser/network/phone claims.
let cursor=0;const slots=[];
const hooks={...React,useState(initial){const i=cursor++;if(!(i in slots))slots[i]=initial;return[slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v}];},useRef(initial){const i=cursor++;return slots[i]||={current:initial};},useEffect(){}};
const compiled=ts.transpileModule(read('components/smart-reply-panel.tsx'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
const mod={exports:{}};new Function('require','module','exports',compiled)(id=>id==='react'?hooks:id.endsWith('.module.css')?{}:req(id),mod,mod.exports);
const props={status:'ready',mode:'wecom',manualMessage:'',reply:application.customerReply.standard,result:{...application,analysisSessionId:'synthetic_session'},materials:[],busy:false,onReplyChange:v=>{props.reply=v},onConfirmSend:deny,onCopy:deny};
const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n?.props?[n,...nodes(n.props.children)]:[];
const text=n=>Array.isArray(n)?n.map(text).join(''):typeof n==='string'?n:n?.props?text(n.props.children):'';
const render=()=>{cursor=0;return nodes(mod.exports.SmartReplyPanel(props))};
const rendered=[];
for(let i=0;i<3;i++){
 let tree=render();tree.filter(n=>n.type==='button'&&n.props['aria-pressed']!==undefined)[i].props.onClick();tree=render();
 assert.equal(props.reply,three.reply_options[i].text);
 const allText=tree.map(text).join('\n');assert.ok(allText.includes(rows[i].id));
 for(let j=0;j<3;j++)if(i!==j)assert.ok(!allText.includes(rows[j].id));
 assert.equal(tree.some(n=>n.type==='button'&&text(n).includes('查看原文')),false);
 for(const row of rows)assert.equal(allText.includes(row.normalizedText),false);
 assert.equal(tree.find(n=>n.props.id==='reply-draft').props.value,three.reply_options[i].text);
 rendered.push({mode:['short','standard','detailed'][i],visibleSource:rows[i].id,replyMatchesPython:true,otherSourceNamesAbsent:true});
}

const result={at:new Date().toISOString(),sourceCommit:cp.execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim(),image:process.env.PILOT_IMAGE||null,sevenTypeScriptChecks:checks,program:probe,component:rendered,legacy:{newProgramOldParser:'PASS',pilotRejectsLegacy:'PASS_DATAZONE_PROTOCOL_MISMATCH',rollbackHistoricalProgramOldParser:'PASS'},limits:'Synthetic SDK/model/upload; actual dispatcher/storage/sync/validators/serializer/parser/component. Not Tencent ingestion, model quality, phone, or browser acceptance.'};
fs.writeFileSync(evidence+(outputPath?'/image-results.json':'/local-results.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({sevenChecks:checks.length,knowledgeSync:'PASS',bridge:'PASS',componentTiers:rendered.length,legacy:'PASS',rollbackLegacy:'PASS',image:result.image}));
