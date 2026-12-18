// Actual React workspace + reply panel in an isolated headless browser.
// Native SDK and HTTP responses are synthetic; every external request is blocked.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const ROOT=path.resolve(__dirname,'..');
const OUT=process.env.MARKETCLAW_TEST_EVIDENCE_DIR || path.join(ROOT,'docs/acceptance/on-demand-conversation-20261130');fs.mkdirSync(OUT,{recursive:true});
const DEPENDENCIES=process.env.MARKETCLAW_TEST_NODE_MODULES || path.join(ROOT,'node_modules');
const req=createRequire(path.join(DEPENDENCIES,'..','package.json'));
const ts=req('typescript'),{chromium}=req('playwright');
const modules={};
function add(name,file){modules[name]=ts.transpileModule(fs.readFileSync(path.join(ROOT,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;}
add('workspace','components/wecom-sales-workspace.tsx');
add('@/components/smart-reply-panel','components/smart-reply-panel.tsx');
add('@/lib/sales/conversation','lib/sales/conversation.ts');
add('@/lib/browser-clipboard','lib/browser-clipboard.ts');
for(const [name,file] of Object.entries({'react':'react/cjs/react.production.js','react/jsx-runtime':'react/cjs/react-jsx-runtime.production.js','react-dom':'react-dom/cjs/react-dom.production.js','react-dom/client':'react-dom/cjs/react-dom-client.production.js','scheduler':'scheduler/cjs/scheduler.production.js'}))modules[name]=fs.readFileSync(path.join(DEPENDENCIES,file),'utf8');
modules['@/lib/sales/wecom-context-client']=`
exports.readCurrentExternalContact = async () => {
  const external = fixture.external;
  if (fixture.holdNextContact) {
    fixture.holdNextContact = false;
    await new Promise(resolve => { fixture.releaseContact = resolve; });
  }
  return external;
};
exports.readCurrentWecomContext=async()=>({entry:'single_chat_tools',externalUserId:window.fixture.external});`;
modules['@/lib/arsenal-recommendation']='exports.SALES_SCENES=[];';
for(const [name,key] of Object.entries({'./customer-operations/customer-profile-card':'CustomerProfileCard','./customer-operations/customer-history':'CustomerHistory','@/components/customer-operations/customer-manual-followup-form':'CustomerManualFollowupForm','@/components/customer-operations/followup-plan-fields':'FollowupPlanFields'}))modules[name]=`exports.${key}=()=>null;`;
const boot=`window.process={env:{NODE_ENV:'production'}};const modules=${JSON.stringify(modules)},cache={};function require(name){if(name.endsWith('.module.css'))return {};if(cache[name])return cache[name].exports;if(!modules[name])throw Error('UNEXPECTED_MODULE:'+name);const m={exports:{}};cache[name]=m;new Function('require','module','exports',modules[name])(require,m,m.exports);return m.exports;}window.appRoot=require('react-dom/client').createRoot(document.getElementById('root'));window.appRoot.render(require('react').createElement(require('workspace').WecomSalesWorkspace,{initialTab:'reply',enterpriseName:'SYNTHETIC_TENANT',memberId:'sales-fixture'}));`;
const fixtureScript=`
window.fixture={external:'A',latest:{A:1,B:1},active:0,maxActive:0,calls:[],aborted:0,delay:0,failures:0,errorCode:null,analyzing:0,generated:[],sent:0,observations:0,ignoreAbort:false,processingVersion:0};
window.visibility='visible';Object.defineProperty(document,'visibilityState',{get:()=>window.visibility});
window.setVisibility=value=>{window.visibility=value;document.dispatchEvent(new Event('visibilitychange'));};
async function stallProbe(kind, signal) {
 if (fixture.stallNext !== kind) return;
 fixture.stallNext = null;
 const started = Date.now();
 await new Promise((resolve, reject) => {
   const abort = () => {
     fixture.stalled.elapsed = Date.now() - started;
     reject(signal.reason);
   };
   fixture.stalled = {kind, started, elapsed:null, release:() => {
     signal.removeEventListener('abort', abort);
     resolve();
   }};
   if (signal.aborted) abort();
   else signal.addEventListener('abort', abort, {once:true});
 });
}
window.fetch=async(url,init={})=>{
 const body=init.body?JSON.parse(init.body):{};
 if(url==='/api/sales/context'){
   (fixture.contextReads ??= []).push(body.externalUserId);
   if (fixture.holdNextContext) {
     fixture.holdNextContext = false;
     init.signal?.addEventListener('abort', () => { fixture.contextAborted = true; }, {once:true});
     await new Promise(resolve => { fixture.releaseContext = resolve; });
   }
   await stallProbe('context', init.signal);
   return new Response(JSON.stringify({status:'MATCHED',externalUserId:body.externalUserId,customerId:'customer-'+body.externalUserId,customerName:'Test '+body.externalUserId}));
 }
 if(url.startsWith('/api/sales/followups')){
   const id = new URL(url, window.location.href).searchParams.get('customerId');
   (fixture.historyReads ??= []).push(id);
   if (fixture.holdNextHistory) {
     fixture.holdNextHistory = false;
     init.signal?.addEventListener('abort', () => { fixture.historyAborted = true; }, {once:true});
     await new Promise(resolve => { fixture.releaseHistory = resolve; });
   }
   await stallProbe('history', init.signal);
   const contact = id.slice('customer-'.length);
   const pending = fixture.markHistory && contact === 'B' ? [{id:'only-B-has-a-pending-followup',fields:{}}] : [];
   return new Response(JSON.stringify({pending,confirmed:[],customer:{id,name:'Test '+contact,stageLabel:'Stage '+contact}}));
 }
 if(url!=='/api/sales/current-conversation-reply'){fixture.sent++;throw Error('UNEXPECTED_HTTP');}
 const f=fixture,ext=body.externalUserId,n=body.observeOnly?f.latest[ext]:(f.processingVersion||f.latest[ext]),id=ext+'-'+n;
 if(body.observeOnly){(f.observedContacts ??= []).push(ext);f.observations++;return new Response(JSON.stringify({status:'OBSERVED',workKey:f.processingVersion?'analysis:'+ext+'-'+f.processingVersion:(n?id:''),pending:Boolean(f.processingVersion)||f.analyzing>0}));}
 f.calls.push({ext,id,at:Date.now()});f.active++;f.maxActive=Math.max(f.maxActive,f.active);
 try{
  if(f.delay){const delay=f.delay;f.delay=0;await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{init.signal?.removeEventListener('abort',abort);resolve();},delay);const abort=()=>{clearTimeout(timer);f.aborted++;reject(new DOMException('Cancelled','AbortError'));};if(init.signal?.aborted)abort();else if(!f.ignoreAbort)init.signal?.addEventListener('abort',abort,{once:true});});}
  if(f.failures>0){f.failures--;throw new TypeError('synthetic offline');}
  if(f.errorCode)return new Response(JSON.stringify({code:f.errorCode}),{status:503});
  if(!n)return new Response(JSON.stringify({status:'WAITING_FOR_CUSTOMER_MESSAGE'}));
  if(f.analyzing>0){f.analyzing--;return new Response(JSON.stringify({status:'ANALYZING'}));}
  f.processingVersion=0;
  if(!f.generated.includes(id))f.generated.push(id);
  const tiers={short:'稳妥回应 '+id+'：先确认您的实际需要，再核对适用条件。',standard:'价值沟通 '+id+'：结合已授权资料说明特点，并针对用途比较。',detailed:'推进下一步 '+id+'：请确认下一步需要核对的具体条件。'};
  return new Response(JSON.stringify({status:'READY',messageId:id,smartReplyId:id,analysisSessionId:id,replyContract:'three-strategy-v4',customerReply:tiers,optionStatus:{short:'ready',standard:'ready',detailed:'ready'},optionCitations:{short:[{source_id:'source-short',content_hash:'a'.repeat(64)}],standard:[{source_id:'source-standard',content_hash:'b'.repeat(64)}],detailed:[{source_id:'source-detailed',content_hash:'c'.repeat(64)}]},analysis:{summary:'Synthetic '+id,judgment:'合成判断',nextAction:'人工确认',risk:'核对来源'},autoSend:false}));
 }finally{f.active--;}
};`;
const results=[];let browser;
async function open(config={}){
 const context=await browser.newContext({viewport:{width:390,height:844},userAgent:'Synthetic wxwork acceptance',permissions:['clipboard-read','clipboard-write']});
 const page=await context.newPage();page.setDefaultTimeout(5000);let external=0;const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{if(route.request().url()==='http://127.0.0.1:39199/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><div id="root"></div>'});external++;return route.abort();});
 await page.goto('http://127.0.0.1:39199/');
 await page.clock.install({time:new Date('2026-11-28T02:00:00Z')});
 await page.addScriptTag({content:fixtureScript});
 await page.evaluate(c=>{Object.assign(fixture,c);if(c.visibility)window.visibility=c.visibility;},config);
 await page.addScriptTag({content:boot});
 try { if(config.visibility!=='hidden'){await page.waitForFunction(()=>fixture.observations>0);await advance(page,800);} }
 catch(e) { const detail=await page.evaluate(()=>({calls:fixture.calls,text:document.body.innerText}));await context.close();throw Error(JSON.stringify({stage:'initial-render',errors,...detail})); }
 return {page,context,errors,external:()=>external};
}
async function advance(page,ms){await page.clock.runFor(ms);await page.evaluate(()=>Promise.resolve());}
async function textHas(page,id){await page.waitForFunction(id=>document.querySelector('#reply-draft')?.value.includes(id),id);}
async function watchCustomerView(page) {
 await page.evaluate(() => {
   fixture.rendered = [];
   const record = () => {
     const section = document.querySelector('[aria-label="当前客户"]');
     const error = document.querySelector('[data-error-code]')?.dataset.errorCode;
     const pending = Boolean(document.querySelector('[aria-label="1 条待确认"]'));
     fixture.rendered.push({status:section?.dataset.contextStatus, text:section?.textContent || '', pending, error});
   };
   record();
   new MutationObserver(record).observe(document.getElementById('root'), {
     childList:true, subtree:true, attributes:true, characterData:true,
   });
 });
}
async function timeoutRecovery(page, kind) {
 await textHas(page, 'A-1');
 await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
 await page.evaluate(kind => {
   fixture.external = 'B';
   fixture.stallNext = kind;
   window.dispatchEvent(new Event('focus'));
 }, kind);
 await advance(page, 1);
 assert.equal(await page.evaluate(() => fixture.stalled?.kind), kind, 'The selected HTTP request started');
 await watchCustomerView(page);
 await page.evaluate(() => { fixture.external = 'A'; fixture.latest.A = 2; });
 const elapsed = await page.evaluate(() => Date.now() - fixture.stalled.started);
 await advance(page, 34999 - elapsed);
 assert.equal(await page.evaluate(() => fixture.stalled.elapsed), null);
 await advance(page, 1);
 assert.equal(await page.evaluate(() => fixture.stalled.elapsed), 35000);
 // No focus, visibility or pageshow event is sent. The regular poll must recover.
 for (let tick = 0; tick < 16; tick++) {
   await advance(page, 500);
   if (await page.evaluate(() => document.querySelector('#reply-draft')?.value.includes('A-2'))) break;
 }
 const recovered = await page.evaluate(() => ({
   draft:document.querySelector('#reply-draft')?.value,
   reads:fixture.contextReads,
   generated:fixture.generated,
   observed:fixture.observedContacts,
   status:document.querySelector('[data-context-status]')?.dataset.contextStatus,
 }));
 assert.match(recovered.draft || '', /A-2/, JSON.stringify(recovered));
 await page.evaluate(() => fixture.stalled.release());
 await advance(page, 3500);
 assert.match(await page.locator('#reply-draft').inputValue(), /A-2/, 'The old response left the fresh reply intact');
 assert.deepEqual(await page.evaluate(() => fixture.contextReads), ['A', 'B', 'A']);
 assert.equal(await page.locator('[data-error-code]').count(), 0);
 assert.equal(await page.evaluate(() => fixture.rendered.some(view => /Test B|Stage B/.test(view.text))), false);
 assert.equal(await page.evaluate(() => fixture.observedContacts.includes('B') || fixture.calls.some(call => call.ext === 'B')), false);
}
async function scenario(name,fn,config={}){
 if(process.argv[2]&&!name.startsWith(process.argv[2]))return;
 let h;try{h=await open(config);await fn(h);assert.equal(h.external(),0);assert.deepEqual(h.errors,[]);assert.equal(await h.page.evaluate(()=>fixture.sent),0);results.push({name,status:'PASS'});}catch(e){results.push({name,status:'FAIL',error:String(e.message).slice(0,1400)});}finally{if(h)await h.context.close();console.log(JSON.stringify(results.at(-1)));}
}

(async()=>{
 browser=await chromium.launch({executablePath:process.env.MARKETCLAW_TEST_BROWSER || (process.platform==='win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : undefined),headless:true});
 await scenario('R terminal model failure resumes for a later message without refresh',async({page})=>{
   await textHas(page,'A-1');
   await page.evaluate(()=>{fixture.latest.A=2;fixture.errorCode='DATAZONE_MODEL_RESULT_FAILED';});
   for(let tick=0;tick<24;tick++){await advance(page,500);if(await page.locator('[data-error-code="DATAZONE_MODEL_RESULT_FAILED"]').count())break;}
   assert.equal(await page.locator('[data-error-code="DATAZONE_MODEL_RESULT_FAILED"]').count(),1,JSON.stringify(await page.evaluate(()=>({calls:fixture.calls,observations:fixture.observations,text:document.body.innerText}))));
   const calls=await page.evaluate(()=>fixture.calls.length);
   await advance(page,15000);assert.equal(await page.evaluate(()=>fixture.calls.length),calls);
   await page.evaluate(()=>{fixture.errorCode=null;fixture.latest.A=3;});
   for(let tick=0;tick<24;tick++){await advance(page,500);if(await page.evaluate(()=>fixture.generated.includes('A-3')))break;}await textHas(page,'A-3');
 });
 await scenario('W tier selection keeps continuous reading',async({page})=>{
   await textHas(page,'A-1');
   await page.getByRole('button',{name:'稳妥回应'}).click();
   await page.evaluate(()=>fixture.latest.A=2);
   await advance(page,7000);
   await textHas(page,'A-2');
 });
 await scenario('W successful copy resumes after protecting the edited draft',async({page})=>{
   await textHas(page,'A-1');
   await page.locator('#reply-draft').fill('Sales edited draft');
   await page.evaluate(()=>fixture.latest.A=2);
   await advance(page,7000);
   assert.equal(await page.locator('#reply-draft').inputValue(),'Sales edited draft');
   await page.getByRole('button',{name:'复制回复',exact:true}).click();
   assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'Sales edited draft');
   await advance(page,7000);
   await textHas(page,'A-2');
 });
 await scenario('W failed copy keeps the draft protected',async({page})=>{
   await textHas(page,'A-1');
   await page.locator('#reply-draft').fill('Draft not copied');
   await page.evaluate(()=>{
     document.execCommand=()=>false;
     navigator.clipboard.writeText=async()=>{throw Error('Synthetic clipboard denied');};
     fixture.latest.A=2;
   });
   await page.getByRole('button',{name:'复制回复',exact:true}).click();
   await advance(page,7000);
   assert.equal(await page.locator('#reply-draft').inputValue(),'Draft not copied');
   assert.deepEqual(await page.evaluate(()=>fixture.generated),['A-1']);
 });
 await scenario('W late copy cannot release a newer edit',async({page})=>{
   await textHas(page,'A-1');
   await page.locator('#reply-draft').fill('First draft');
   await page.evaluate(()=>{
     document.execCommand=()=>false;
     navigator.clipboard.writeText=()=>new Promise(resolve=>{fixture.releaseCopy=resolve;});
   });
   await page.getByRole('button',{name:'复制回复',exact:true}).click();
   await page.waitForFunction(()=>typeof fixture.releaseCopy==='function');
   await page.locator('#reply-draft').fill('Newer draft');
   await page.evaluate(()=>{fixture.latest.A=2;fixture.releaseCopy();});
   await advance(page,7000);
   assert.equal(await page.locator('#reply-draft').inputValue(),'Newer draft');
   assert.deepEqual(await page.evaluate(()=>fixture.generated),['A-1']);
 });
 await scenario('A hidden sidebar zero AI',async({page})=>{await advance(page,30000);assert.equal(await page.evaluate(()=>fixture.calls.length),0);},{visibility:'hidden'});
 await scenario('B first open once and idle no prepare',async({page})=>{await textHas(page,'A-1');await advance(page,30000);assert.equal(await page.evaluate(()=>fixture.calls.length),1);});
 await scenario('C new message updates current customer',async({page})=>{await textHas(page,'A-1');await page.evaluate(()=>fixture.latest.A=2);await advance(page,6000);await textHas(page,'A-2');assert.deepEqual(await page.evaluate(()=>fixture.generated),['A-1','A-2']);});
 await scenario('D five messages coalesce latest',async({page})=>{await textHas(page,'A-1');for(let i=2;i<=6;i++){await page.evaluate(i=>fixture.latest.A=i,i);await advance(page,100);}await advance(page,6000);await textHas(page,'A-6');assert.deepEqual(await page.evaluate(()=>fixture.generated),['A-1','A-6']);assert.equal(await page.evaluate(()=>fixture.maxActive),1);});
 await scenario('E closed sidebar no AI or observation',async({page})=>{await textHas(page,'A-1');await page.evaluate(()=>{setVisibility('hidden');fixture.latest.A=2;});const before=await page.evaluate(()=>[fixture.calls.length,fixture.observations]);await advance(page,30000);assert.deepEqual(await page.evaluate(()=>[fixture.calls.length,fixture.observations]),before);});
 await scenario('F reopen latest once unchanged reuse',async({page})=>{await textHas(page,'A-1');await page.evaluate(()=>{setVisibility('hidden');fixture.latest.A=3;});await advance(page,10000);await page.evaluate(()=>setVisibility('visible'));await advance(page,2000);await textHas(page,'A-3');assert.deepEqual(await page.evaluate(()=>fixture.generated),['A-1','A-3']);await page.evaluate(()=>{setVisibility('hidden');setVisibility('visible');});await advance(page,2000);await textHas(page,'A-3');assert.equal(await page.evaluate(()=>fixture.generated.length),2);});
 await scenario('G duplicate notification no prepare',async({page})=>{await textHas(page,'A-1');await advance(page,40000);assert.equal(await page.evaluate(()=>fixture.calls.length),1);});
 await scenario('H switched customer rejects late response',async({page})=>{await textHas(page,'A-1');await page.evaluate(()=>{fixture.delay=8000;fixture.ignoreAbort=true;fixture.latest.A=2;});await advance(page,6000);await page.evaluate(()=>{fixture.external='B';window.dispatchEvent(new Event('focus'));});await advance(page,12000);await textHas(page,'B-1');assert.equal((await page.locator('#reply-draft').inputValue()).includes('A-2'),false);});
 await scenario('I manual draft survives late response',async({page})=>{await textHas(page,'A-1');await page.evaluate(()=>{fixture.delay=8000;fixture.ignoreAbort=true;fixture.latest.A=2;});await advance(page,6000);await page.locator('#reply-draft').fill('Sales edited draft');await advance(page,20000);assert.equal(await page.locator('#reply-draft').inputValue(),'Sales edited draft');});
 await scenario('J unmount stops work',async({page})=>{await textHas(page,'A-1');await page.evaluate(()=>appRoot.unmount());const before=await page.evaluate(()=>fixture.calls.length);await advance(page,30000);assert.equal(await page.evaluate(()=>fixture.calls.length),before);});
 await scenario('K pagehide stops work without visibility event',async({page})=>{await textHas(page,'A-1');await page.evaluate(()=>{window.dispatchEvent(new Event('pagehide'));fixture.latest.A=2;});const before=await page.evaluate(()=>fixture.calls.length);await advance(page,20000);assert.equal(await page.evaluate(()=>fixture.calls.length),before);});
 await scenario('M draft survives focus and reopen of same customer',async({page})=>{await textHas(page,'A-1');await page.locator('#reply-draft').fill('Human draft stays');await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await advance(page,2000);assert.equal(await page.locator('#reply-draft').inputValue(),'Human draft stays');await page.evaluate(()=>{setVisibility('hidden');fixture.latest.A=2;setVisibility('visible');});await advance(page,5000);assert.equal(await page.locator('#reply-draft').inputValue(),'Human draft stays');assert.equal(await page.evaluate(()=>fixture.generated.length),1);});
 await scenario('N closed sidebar never probes or analyzes a switched customer',async({page})=>{await textHas(page,'A-1');await page.evaluate(()=>{window.dispatchEvent(new Event('pagehide'));fixture.external='B';});const before=await page.evaluate(()=>[fixture.calls.length,fixture.observations]);await advance(page,30000);assert.deepEqual(await page.evaluate(()=>[fixture.calls.length,fixture.observations]),before);await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await advance(page,4000);await textHas(page,'B-1');});
 await scenario('O new burst during old analysis is not lost',async({page})=>{await page.evaluate(()=>fixture.latest.A=6);await advance(page,14000);await textHas(page,'A-6');assert.deepEqual(await page.evaluate(()=>fixture.generated),['A-1','A-6']);},{processingVersion:1,analyzing:2});
 await scenario('P a native contact callback delivered after pagehide cannot start a context request', async ({page}) => {
   await textHas(page, 'A-1');
   await page.evaluate(() => {
     fixture.external = 'B';
     fixture.holdNextContact = true;
     window.dispatchEvent(new Event('focus'));
   });
   await page.waitForFunction(() => typeof fixture.releaseContact === 'function');
   await page.evaluate(() => {
     window.dispatchEvent(new Event('pagehide'));
     fixture.releaseContact();
   });
   await advance(page, 7000);
   assert.deepEqual(await page.evaluate(() => fixture.contextReads), ['A']);
   assert.deepEqual(await page.evaluate(() => fixture.generated), ['A-1']);
 });
 await scenario('Q reopening another chat does not wait for the previous context response', async ({page}) => {
   await textHas(page, 'A-1');
   await page.evaluate(() => {
     fixture.external = 'B';
     fixture.holdNextContext = true;
     window.dispatchEvent(new Event('focus'));
   });
   await page.waitForFunction(() => typeof fixture.releaseContext === 'function');
   await page.evaluate(() => {
     setVisibility('hidden');
     fixture.external = 'A';
     setVisibility('visible');
   });
   await advance(page, 6000);
   assert.equal(await page.evaluate(() => fixture.contextAborted), true);
   assert.deepEqual(await page.evaluate(() => fixture.contextReads), ['A', 'B', 'A']);
   await textHas(page, 'A-1');
   await page.evaluate(() => fixture.releaseContext());
   await advance(page, 6000);
   await textHas(page, 'A-1');
   assert.equal(await page.evaluate(() => fixture.generated.some(id => id.startsWith('B-'))), false);
 });
 await scenario('R a history read cancelled on hide can be retried for the same chat', async ({page}) => {
   await textHas(page, 'A-1');
   await page.evaluate(() => {
     fixture.external = 'B';
     fixture.holdNextHistory = true;
     window.dispatchEvent(new Event('focus'));
   });
   await page.waitForFunction(() => typeof fixture.releaseHistory === 'function');
   await page.evaluate(() => { setVisibility('hidden'); setVisibility('visible'); });
   await advance(page, 6000);
   assert.equal(await page.evaluate(() => fixture.historyAborted), true);
   assert.deepEqual(await page.evaluate(() => fixture.historyReads), ['customer-A', 'customer-B', 'customer-B']);
   await textHas(page, 'B-1');
   await page.evaluate(() => fixture.releaseHistory());
   await advance(page, 6000);
   await textHas(page, 'B-1');
 });
 await scenario('S a visible switch during history cannot publish the stale customer or stage', async ({page}) => {
   await textHas(page, 'A-1');
   await page.evaluate(() => { fixture.external = 'B'; fixture.holdNextHistory = true; fixture.markHistory = true; });
   await advance(page, 3000);
   await page.waitForFunction(() => typeof fixture.releaseHistory === 'function');
   await watchCustomerView(page);
   await page.evaluate(() => {
     fixture.external = 'A';
     fixture.latest.A = 2;
     fixture.releaseHistory();
   });
   await advance(page, 7500);
   await textHas(page, 'A-2');
   const views = await page.evaluate(() => fixture.rendered);
   assert.deepEqual(views.filter(view => /Test B|Stage B/.test(view.text) || view.pending), []);
   assert.ok(views.some(view => view.status === 'MATCHED' && view.text.includes('Stage A')));
   assert.equal(await page.evaluate(() => fixture.observedContacts.includes('B') || fixture.calls.some(call => call.ext === 'B')), false);
 });
 await scenario('T a 35s context timeout recovers without reopening', ({page}) => timeoutRecovery(page, 'context'));
 await scenario('U a 35s history timeout recovers without reopening', ({page}) => timeoutRecovery(page, 'history'));
 await scenario('V pagehide cancels a pending request without showing a network error', async ({page}) => {
   await textHas(page, 'A-1');
   await page.evaluate(() => { fixture.external = 'B'; fixture.stallNext = 'history'; });
   await advance(page, 3000);
   await page.waitForFunction(() => fixture.stalled?.kind === 'history');
   await watchCustomerView(page);
   await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
   await advance(page, 40000);
   assert.ok(await page.evaluate(() => fixture.stalled.elapsed !== null && fixture.stalled.elapsed < 35000));
   assert.equal(await page.evaluate(() => fixture.observedContacts.includes('B')), false);
   await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
   await advance(page, 6000);
   await textHas(page, 'B-1');
   assert.deepEqual(await page.evaluate(() => fixture.rendered.filter(view => view.error)), []);
 });
 await scenario('L no message zero AI',async({page})=>{await advance(page,30000);assert.equal(await page.evaluate(()=>fixture.calls.length),0);},{latest:{A:0,B:0}});
})().catch(e=>results.push({name:'harness',status:'FAIL',error:String(e.message)})).finally(async()=>{if(browser)await browser.close();fs.writeFileSync(path.join(OUT,'browser-results.json'),JSON.stringify({kind:'SYNTHETIC_SDK_HTTP_REAL_REACT_BROWSER',results},null,2));process.exitCode=results.some(r=>r.status!=='PASS')?1:0;});
