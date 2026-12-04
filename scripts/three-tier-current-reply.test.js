const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),path=require('node:path');
const {loadTypescriptModule:load}=require('./typescript-module-loader');
const file=p=>path.resolve(__dirname,'..',p),hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const provider={getCorpAccessToken:async()=>{throw Error('No external requests');},WecomProviderError:class extends Error{},getVerifiedExternalContact:async(corp,member,external)=>{assert.equal(corp,'corp');if(external==='forbidden')throw Error('Forbidden');}};
const client=load(file('lib/wecom/datazone-client.ts'),{'@/lib/wecom/provider-client':provider});
const texts=['我理解您想先弄清使用范围，资料说明这类材料适用于室内装饰，我们可以先核对您的具体使用位置。','从现有资料看，材料采用分层加工方式，价值在于便于按需求组织加工，我们可以结合应用场景进一步讨论。','您方便先说明希望采用的表面处理方式吗？资料列出了不同处理选择，我们可以据此安排一次样品方案核对。'];
const excerpts=['这类材料适用于室内装饰，应结合具体位置核对使用条件。','材料采用分层加工方式，便于按需求组织加工流程。','表面处理提供不同选择，可按使用需求进行样品方案核对。'];
const rows=excerpts.map((text,i)=>({id:'source_'+i,enterpriseId:'tenant',name:'授权资料'+i,type:'text',normalizedText:text,contentHash:hash(text),updatedAt:new Date('2026-11-01')}));
const fixture=()=>({intent_label:'需求确认',judgment:'核对当前问题',next_action:'人工确认后选择回复',risk:'保持证据范围',reply_options:['稳妥回应','价值沟通','推进下一步'].map((level,i)=>({level,text:texts[i],source_refs:[{source_id:rows[i].id,content_hash:rows[i].contentHash}]}))});
let queryLog=[],model=fixture(),customer=true,bindings=true,knowledge=true;
const prisma={knowledgeSource:{findMany:async()=>rows},wecomEmployeeBinding:{findMany:async({where})=>{queryLog.push(where);return bindings?[{suiteId:'suite',corpId:'corp',wecomUserId:where.userId}]:[];}},customer:{findFirst:async({where})=>{queryLog.push(where);return customer?{id:where.id}:null;}},wecomSmartReplyResult:{findFirst:async({where})=>{queryLog.push(where);return{id:'job',messageId:'message',status:'pending',createdAt:new Date(),jobId:'provider-job',analysisJson:JSON.stringify({knowledge_revision:'revision'})};},updateMany:async()=>({count:1})}};
const knowledgeModule=load(file('lib/wecom/datazone-knowledge.ts'),{'@/lib/prisma':{prisma},'@/lib/knowledge/knowledge-mvp':{knowledgeMvpEnabled:()=>true},'@/lib/wecom/provider-client':provider});
const service=load(file('lib/sales/current-conversation-reply.ts'),{'@/lib/prisma':{prisma},'@/lib/wecom/configuration':{configuredSuiteId:()=> 'suite'},'@/lib/wecom/provider-client':provider,'@/lib/wecom/secret-store':{decryptWecomCredential:()=>{throw Error('unexpected');}},'@/lib/wecom/datazone-knowledge':{...knowledgeModule,ensureDataZoneKnowledge:async()=>{if(!knowledge)throw new client.DataZoneError('DATAZONE_KNOWLEDGE_EMPTY');return{revision:'revision',kbId:'kb',sources:rows};},assertKnowledgeCurrent:async()=>{}},'@/lib/wecom/datazone-client':{...client,assertDataZoneAvailable:async()=>{},dataZoneConfiguration:()=>({}),callDataZoneProgram:async()=>({status:'ANALYSIS_READY',analysis:model})}});
const pilot = { enterpriseId:'tenant', userId:'employee', suiteId:'suite', corpId:'corp', agentId:'agent', wecomUserId:'employee' };
const actor = { enterpriseId:pilot.enterpriseId, userId:pilot.userId, role:'sales' };
function configurePilot(scope = pilot) { process.env.WECOM_DATAZONE_PILOT_JSON = JSON.stringify(scope); }
configurePilot();

const parsed=a=>client.parseAnalysis({status:'ANALYSIS_READY',analysis:a}).analysis;
const publish=a=>service.publicAnalysis('id','message',parsed(a),false,rows,'tenant');
test('actual service delivers three distinct goals and independently resolved tenant citations',async()=>{
 const r=await service.currentConversationReply(actor,{customerId:'customer',externalUserId:'external'});
 assert.deepEqual(Object.values(r.customerReply),texts);assert.equal(new Set(Object.values(r.customerReply)).size,3);
 assert.deepEqual(Object.values(r.optionCitations).map(v=>v[0].source_id),rows.map(r=>r.id));assert.equal(r.autoSend,false);
 assert.deepEqual(Object.values(r.optionStatus),['ready','ready','ready']);
});
test('one explicit pilot sales binding is required before the customer or provider boundary', async () => {
 const input = {customerId:'customer', externalUserId:'external', userId:pilot.userId, enterpriseId:pilot.enterpriseId};
 const denied = error => error.code === 'DATAZONE_PILOT_MEMBER_FORBIDDEN' && error.status === 403;
 queryLog = [];
 for (const identity of [{...actor,userId:'another-sales'}, {...actor,enterpriseId:'another-enterprise'}, {...actor,role:'admin'}]) {
   await assert.rejects(() => service.currentConversationReply(identity,input), denied);
 }
 for (const invalid of ['', '{', JSON.stringify([pilot, pilot]), JSON.stringify({...pilot,wecomUserId:''}), JSON.stringify({...pilot,suiteId:'different-suite'})]) {
   process.env.WECOM_DATAZONE_PILOT_JSON = invalid;
   await assert.rejects(() => service.currentConversationReply(actor,input), denied);
 }
 assert.equal(queryLog.length,0);
 for (const mismatch of [{...pilot,corpId:'other-corp'}, {...pilot,wecomUserId:'other-member'}]) {
   configurePilot(mismatch);
   await assert.rejects(() => service.currentConversationReply(actor,input), denied);
 }
 assert.equal(queryLog.length,2);
 assert.ok(queryLog.every(query => query.authorization.agentId === 'agent' && !('id' in query)));
 configurePilot();
 const r=await service.currentConversationReply(actor,input);
 assert.equal(r.status,'READY');
 assert.equal(r.manualPasteRequired,false);
 assert.deepEqual(Object.values(r.optionCitations).map(refs=>refs[0].source_id),rows.map(row=>row.id));
});

test('one model tier failure or missing evidence never borrows another tier',()=>{
 for(const reason of ['failed','insufficient_evidence']){const a=fixture();a.reply_options[1].status=reason;const r=publish(a);assert.equal(r.customerReply.standard,'');assert.deepEqual(r.optionCitations.standard,[]);assert.equal(r.optionStatus.standard,reason);assert.equal(r.customerReply.short,texts[0]);assert.equal(r.customerReply.detailed,texts[2]);}
 const a=fixture();a.reply_options[0].source_refs=[];assert.equal(publish(a).optionStatus.short,'insufficient_evidence');
});
test('unknown source, stale hash, fabricated quote and other tenant fail only affected tier',()=>{
 for(const change of [r=>r.source_id='foreign',r=>r.content_hash='0'.repeat(64),r=>r.excerpt='不存在于授权资料中的伪造来源文字']){const a=fixture();change(a.reply_options[0].source_refs[0]);const r=publish(a);assert.equal(r.optionStatus.short,'failed');assert.equal(r.customerReply.short,'');assert.equal(r.optionStatus.standard,'ready');}
 const r=service.publicAnalysis('id','m',parsed(fixture()),false,rows,'other-tenant');assert.deepEqual(Object.values(r.customerReply),['','','']);
});
test('source identity matches never claim content support and return no document text',()=>{
 const r=publish(fixture());assert.equal(r.knowledgeCitationStatus,'SOURCE_VERSION_MATCHED_NOT_CONTENT_VERIFIED');
 assert.equal(r.replyContract,'three-strategy-v4');
 for(const refs of Object.values(r.optionCitations))for(const ref of refs)assert.deepEqual(Object.keys(ref).sort(),['content_hash','source_id']);
 for(const row of rows)assert.equal(JSON.stringify(r).includes(row.normalizedText),false);
});
test('duplicate and title-only copied replies are not three independent successes',()=>{
 const a=fixture();a.reply_options[1].text=a.reply_options[0].text;a.reply_options[2].text='推进下一步：'+a.reply_options[0].text;const r=publish(a);assert.deepEqual(Object.values(r.customerReply),['','','']);
});
test('missing conversation output, knowledge failure and legacy single-output contract fail closed',async()=>{
 assert.throws(()=>parsed({recommended_reply:'legacy'}));assert.throws(()=>client.parseAnalysis({status:'ERROR'}));
 knowledge=false;await assert.rejects(()=>service.currentConversationReply(actor,{customerId:'customer',externalUserId:'external'}));knowledge=true;
});
test('tenant employee customer and external identity remain in service selection and task scope',async()=>{
 const invoke=(user,customerId)=>{configurePilot({...pilot,userId:user,wecomUserId:user});return service.currentConversationReply({...actor,userId:user},{customerId,externalUserId:customerId});};queryLog=[];
 await invoke('member-a','customer-a');await invoke('member-b','customer-a');await invoke('member-a','customer-b');
 const scopes=queryLog.filter(q=>q.conversationScope);assert.equal(new Set(scopes.map(q=>q.conversationScope)).size,3);assert.ok(queryLog.every(q=>q.enterpriseId==='tenant'));
 customer=false;await assert.rejects(()=>invoke('member-a','customer-a'));customer=true;
 bindings=false;await assert.rejects(()=>invoke('member-a','customer-a'));bindings=true;
 await assert.rejects(()=>invoke('member-a','forbidden'));
 configurePilot();
});

test('actual panel switches citation sets and disables a failed tier without copying another tier',async()=>{
 const fs=require('node:fs'),ts=require('typescript'),React=require('react');
 let cursor=0;const slots=[];const changes=[];let copies=0;
 const hooks={...React,useState(initial){const i=cursor++;if(!(i in slots))slots[i]=initial;return[slots[i],v=>slots[i]=v];},useRef(initial){const i=cursor++;return slots[i]||={current:initial};},useEffect(){}};
 const compiled=ts.transpileModule(fs.readFileSync(file('components/smart-reply-panel.tsx'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 const mod={exports:{}};new Function('require','module','exports',compiled)(name=>name==='react'?hooks:name.endsWith('.module.css')?{}:require(name),mod,mod.exports);
 const r=publish(fixture());const props={status:'ready',mode:'wecom',manualMessage:'',reply:texts[1],result:{...r,analysisSessionId:'session'},materials:[],busy:false,onReplyChange:v=>{changes.push(v);props.reply=v;},onConfirmSend:async()=>{copies++;return true;}};
 const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n?.props?[n,...nodes(n.props.children)]:[];
 const render=()=>{cursor=0;return nodes(mod.exports.SmartReplyPanel(props));};
 const text=n=>Array.isArray(n)?n.map(text).join(''):typeof n==='string'?n:n?.props?text(n.props.children):'';
 let tree=render();assert.equal(tree.some(n=>n.type==='button'&&text(n).includes('查看原文')),false);assert.ok(tree.some(n=>text(n).includes(rows[1].id)));
 tree.filter(n=>n.type==='button'&&n.props['aria-pressed']!==undefined)[0].props.onClick();tree=render();
 assert.equal(props.reply,texts[0]);assert.ok(tree.some(n=>text(n).includes(rows[0].id)));
 assert.equal(tree.some(n=>text(n).includes(rows[1].id)),false);
 props.result.customerReply.detailed='';props.result.optionStatus.detailed='failed';props.result.optionCitations.detailed=[];
 tree.filter(n=>n.type==='button'&&n.props['aria-pressed']!==undefined)[2].props.onClick();tree=render();
 assert.equal(props.reply,'');assert.equal(tree.find(n=>n.props.id==='reply-draft').props.disabled,true);
 const copy=tree.find(n=>n.type==='button'&&n.props.children==='复制回复');assert.equal(copy.props.disabled,true);await copy.props.onClick();assert.equal(copies,0);
});
