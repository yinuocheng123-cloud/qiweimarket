// Actual React workspace + reply panel in an isolated headless browser.
// Native SDK and HTTP responses are synthetic; every external request is blocked.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const ROOT=path.resolve(__dirname,'..');
const OUT=process.env.MARKETCLAW_TEST_EVIDENCE_DIR || path.join(ROOT,'docs/acceptance/continuous-reply-20261128');fs.mkdirSync(OUT,{recursive:true});
const req=createRequire(path.join(ROOT,'package.json'));
const ts=req('typescript'),{chromium}=req('playwright');
const modules={};
function add(name,file){modules[name]=ts.transpileModule(fs.readFileSync(path.join(ROOT,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;}
add('workspace','components/wecom-sales-workspace.tsx');
add('@/components/smart-reply-panel','components/smart-reply-panel.tsx');
add('@/lib/sales/conversation','lib/sales/conversation.ts');
add('@/lib/browser-clipboard','lib/browser-clipboard.ts');
for(const [name,file] of Object.entries({'react':'react/cjs/react.production.js','react/jsx-runtime':'react/cjs/react-jsx-runtime.production.js','react-dom':'react-dom/cjs/react-dom.production.js','react-dom/client':'react-dom/cjs/react-dom-client.production.js','scheduler':'scheduler/cjs/scheduler.production.js'}))modules[name]=fs.readFileSync(path.join(ROOT,'node_modules',file),'utf8');
modules['@/lib/sales/wecom-context-client']=`exports.readCurrentExternalContact=async()=>window.fixture.external;exports.readCurrentWecomContext=async()=>({entry:'single_chat_tools',externalUserId:window.fixture.external});`;
modules['@/lib/arsenal-recommendation']='exports.SALES_SCENES=[];';
for(const [name,key] of Object.entries({'./customer-operations/customer-profile-card':'CustomerProfileCard','./customer-operations/customer-history':'CustomerHistory','@/components/customer-operations/customer-manual-followup-form':'CustomerManualFollowupForm','@/components/customer-operations/followup-plan-fields':'FollowupPlanFields'}))modules[name]=`exports.${key}=()=>null;`;
const boot=`window.process={env:{NODE_ENV:'production'}};const modules=${JSON.stringify(modules)},cache={};function require(name){if(name.endsWith('.module.css'))return {};if(cache[name])return cache[name].exports;if(!modules[name])throw Error('UNEXPECTED_MODULE:'+name);const m={exports:{}};cache[name]=m;new Function('require','module','exports',modules[name])(require,m,m.exports);return m.exports;}window.appRoot=require('react-dom/client').createRoot(document.getElementById('root'));window.appRoot.render(require('react').createElement(require('workspace').WecomSalesWorkspace,{initialTab:'reply',enterpriseName:'SYNTHETIC_TENANT',memberId:'sales-fixture'}));`;
const fixtureScript=`
window.fixture={external:'A',latest:{A:1,B:1},active:0,maxActive:0,calls:[],aborted:0,delay:0,failures:0,errorCode:null,analyzing:0,generated:[],sent:0};
window.visibility='visible';Object.defineProperty(document,'visibilityState',{get:()=>window.visibility});
window.setVisibility=value=>{window.visibility=value;document.dispatchEvent(new Event('visibilitychange'));};
window.fetch=async(url,init={})=>{
 const body=init.body?JSON.parse(init.body):{};
 if(url==='/api/sales/context')return new Response(JSON.stringify({status:'MATCHED',externalUserId:body.externalUserId,customerId:'customer-'+body.externalUserId,customerName:'Test '+body.externalUserId}));
 if(url.startsWith('/api/sales/followups'))return new Response(JSON.stringify({pending:[],confirmed:[],customer:{id:'customer-'+fixture.external,name:'Test '+fixture.external}}));
 if(url!=='/api/sales/current-conversation-reply'){fixture.sent++;throw Error('UNEXPECTED_HTTP');}
 const f=fixture,ext=body.externalUserId,n=f.latest[ext],id=ext+'-'+n;
 f.calls.push({ext,id,at:Date.now()});f.active++;f.maxActive=Math.max(f.maxActive,f.active);
 try{
  if(f.delay){const delay=f.delay;f.delay=0;await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{init.signal?.removeEventListener('abort',abort);resolve();},delay);const abort=()=>{clearTimeout(timer);f.aborted++;reject(new DOMException('Cancelled','AbortError'));};if(init.signal?.aborted)abort();else init.signal?.addEventListener('abort',abort,{once:true});});}
  if(f.failures>0){f.failures--;throw new TypeError('synthetic offline');}
  if(f.errorCode)return new Response(JSON.stringify({code:f.errorCode}),{status:503});
  if(!n)return new Response(JSON.stringify({status:'WAITING_FOR_CUSTOMER_MESSAGE'}));
  if(f.analyzing>0){f.analyzing--;return new Response(JSON.stringify({status:'ANALYZING'}));}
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
 await page.evaluate(c=>Object.assign(fixture,c),config);
 await page.addScriptTag({content:boot});
 try { await page.waitForFunction(()=>fixture.calls.length>0); }
 catch(e) { const detail=await page.evaluate(()=>({calls:fixture.calls,text:document.body.innerText}));await context.close();throw Error(JSON.stringify({stage:'initial-render',errors,...detail})); }
 return {page,context,errors,external:()=>external};
}
async function advance(page,ms){await page.clock.runFor(ms);await page.evaluate(()=>Promise.resolve());}
async function textHas(page,id){await page.waitForFunction(id=>document.querySelector('#reply-draft')?.value.includes(id),id);}
async function scenario(name,fn,config={}){
 if(process.argv[2]&&!name.startsWith(process.argv[2]))return;
 let h;try{h=await open(config);await fn(h);assert.equal(h.external(),0);assert.deepEqual(h.errors,[]);assert.equal(await h.page.evaluate(()=>fixture.sent),0);results.push({name,status:'PASS'});}catch(e){results.push({name,status:'FAIL',error:String(e.message).slice(0,1400)});}finally{if(h)await h.context.close();console.log(JSON.stringify(results.at(-1)));}
}
(async()=>{
 browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 await scenario('01 initial entry reads current conversation',async({page})=>{await textHas(page,'A-1');assert.equal(await page.evaluate(()=>fixture.maxActive),1);});
 await scenario('02 same visible customer receives second message',async({page})=>{await textHas(page,'A-1');await page.evaluate(()=>fixture.latest.A=2);await advance(page,5100);await textHas(page,'A-2');});
 await scenario('03 three consecutive messages preserve latest',async({page})=>{await textHas(page,'A-1');await page.evaluate(()=>fixture.latest.A=2);await advance(page,5100);await textHas(page,'A-2');await page.evaluate(()=>fixture.latest.A=3);await advance(page,5100);await textHas(page,'A-3');assert.deepEqual(await page.evaluate(()=>fixture.generated),['A-1','A-2','A-3']);});
 await scenario('04 slow first read followed by second and third messages',async({page})=>{await page.evaluate(()=>{fixture.latest.A=2;});await advance(page,5000);assert.equal(await page.evaluate(()=>fixture.calls.length),1);await page.evaluate(()=>fixture.latest.A=3);await advance(page,10000);await textHas(page,'A-3');assert.equal(await page.evaluate(()=>fixture.maxActive),1);}, {delay:9000});
 await scenario('05 customer switch aborts old response and isolates new customer',async({page})=>{await page.evaluate(()=>fixture.external='B');await advance(page,2600);await advance(page,1500);await textHas(page,'B-1');await advance(page,20000);await textHas(page,'B-1');assert.equal(await page.evaluate(()=>fixture.maxActive),1);assert.ok(await page.evaluate(()=>fixture.aborted)>0);},{delay:15000});
 await scenario('06 edited draft survives inbound message without overwrite',async({page})=>{await textHas(page,'A-1');await page.locator('#reply-draft').fill('SYNTHETIC MANUAL EDIT');await page.evaluate(()=>fixture.latest.A=2);const before=await page.evaluate(()=>fixture.calls.length);await advance(page,11000);assert.equal(await page.locator('#reply-draft').inputValue(),'SYNTHETIC MANUAL EDIT');assert.equal(await page.evaluate(()=>fixture.calls.length),before);});
 await scenario('07 background cancels work and resumes latest',async({page})=>{await page.evaluate(()=>setVisibility('hidden'));await advance(page,20000);const count=await page.evaluate(()=>fixture.calls.length);await page.evaluate(()=>{fixture.latest.A=3;setVisibility('visible');});await advance(page,1500);await textHas(page,'A-3');assert.ok(await page.evaluate(()=>fixture.calls.length)>count);},{delay:9000});
 await scenario('08 network recovery backs off with no overlapping reads',async({page})=>{await advance(page,31000);await textHas(page,'A-1');const calls=await page.evaluate(()=>fixture.calls);assert.ok(calls.length>=4&&calls.length<=6);assert.ok(calls[1].at-calls[0].at>=5000);assert.ok(calls[2].at-calls[1].at>=10000);assert.equal(await page.evaluate(()=>fixture.maxActive),1);assert.deepEqual(await page.evaluate(()=>fixture.generated),['A-1']);},{failures:2});
 await scenario('09 unmount cancels request and all owned polling',async({page})=>{await page.evaluate(()=>appRoot.unmount());await page.waitForFunction(()=>fixture.active===0);const before=await page.evaluate(()=>fixture.calls.length);await advance(page,70000);assert.equal(await page.evaluate(()=>fixture.calls.length),before);assert.equal(await page.evaluate(()=>fixture.active),0);assert.ok(await page.evaluate(()=>fixture.aborted)>0);},{delay:20000});
 await scenario('10 waiting before first message continues checking',async({page})=>{await page.waitForFunction(()=>fixture.active===0);await page.evaluate(()=>fixture.latest.A=1);await advance(page,5100);await textHas(page,'A-1');},{latest:{A:0,B:1}});
 await scenario('11 slow analysis continues beyond original twenty polls',async({page})=>{await advance(page,32000);await textHas(page,'A-1');assert.ok(await page.evaluate(()=>fixture.calls.length)>20);assert.equal(await page.evaluate(()=>fixture.maxActive),1);},{analyzing:22});
 await scenario('12 permission failure stops automatic retry',async({page})=>{await page.waitForFunction(()=>fixture.active===0);await advance(page,70000);assert.equal(await page.evaluate(()=>fixture.calls.length),1);},{errorCode:'BLOCKED_DATAZONE_PERMISSION'});
 await scenario('13 exit reply tab stops polling and reentry checks again',async({page})=>{await textHas(page,'A-1');await page.getByRole('button',{name:'参谋部',exact:true}).click();const n=await page.evaluate(()=>fixture.calls.length);await advance(page,12000);assert.equal(await page.evaluate(()=>fixture.calls.length),n);await page.evaluate(()=>fixture.latest.A=2);await page.getByRole('button',{name:'智能回复',exact:true}).click();await textHas(page,'A-2');});
 await scenario('14 three tiers citations editing and native clipboard regression',async({page})=>{
  await textHas(page,'A-1');const texts=[];
  for(const [tier,source] of [['稳妥回应','source-short'],['价值沟通','source-standard'],['推进下一步','source-detailed']]){
   await page.getByRole('button',{name:new RegExp('^'+tier)}).click();
   await page.locator('details').filter({has:page.locator('summary', {hasText:'来源标记'})}).evaluate(el=>el.open=true);
   texts.push(await page.locator('#reply-draft').inputValue());assert.ok((await page.locator('body').innerText()).includes(source));
   await page.getByRole('button',{name:'复制回复',exact:true}).click();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),texts.at(-1));
  }
  assert.equal(new Set(texts).size,3);await page.locator('#reply-draft').fill('SYNTHETIC EDITED COPY');await page.getByRole('button',{name:'复制回复',exact:true}).click();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'SYNTHETIC EDITED COPY');
  await page.screenshot({path:path.join(OUT,'continuous-reply-local-20261128.png'),fullPage:true});
 });
 await scenario('15 pagehide pauses reads without unmount then pageshow resumes',async({page})=>{await textHas(page,'A-1');await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));const n=await page.evaluate(()=>fixture.calls.length);await advance(page,12000);assert.equal(await page.evaluate(()=>fixture.calls.length),n);await page.evaluate(()=>{fixture.latest.A=2;window.dispatchEvent(new Event('pageshow'));});await textHas(page,'A-2');});
 await scenario('16 request deadline aborts then bounded retry recovers',async({page})=>{await advance(page,41000);await textHas(page,'A-1');assert.equal(await page.evaluate(()=>fixture.maxActive),1);assert.equal(await page.evaluate(()=>fixture.aborted),1);assert.equal(await page.evaluate(()=>fixture.calls.length),2);},{delay:45000});
 await scenario('17 edit during slow next read rejects its late response',async({page})=>{await textHas(page,'A-1');await page.evaluate(()=>{fixture.latest.A=2;fixture.delay=9000;});await advance(page,5100);await page.locator('#reply-draft').fill('SYNTHETIC INFLIGHT EDIT');await page.evaluate(()=>fixture.latest.A=3);await advance(page,15000);assert.equal(await page.locator('#reply-draft').inputValue(),'SYNTHETIC INFLIGHT EDIT');assert.equal(await page.evaluate(()=>fixture.maxActive),1);});
 await scenario('18 wakeups during one flight coalesce then process latest',async({page})=>{await page.evaluate(()=>{fixture.latest.A=2;for(let i=0;i<5;i++)window.dispatchEvent(new Event('pageshow'));});await advance(page,11000);await textHas(page,'A-2');assert.equal(await page.evaluate(()=>fixture.maxActive),1);assert.equal(await page.evaluate(()=>fixture.calls.length),2);},{delay:9000});
})().catch(e=>results.push({name:'harness',status:'FAIL',error:String(e.message).slice(0,1400)})).finally(async()=>{
 if(browser)await browser.close();
 const report={scope:'REAL_REACT_COMPONENT_IN_LOCAL_BROWSER_SYNTHETIC_SDK_AND_HTTP',server_started:false,production_access:false,passed:results.filter(x=>x.status==='PASS').length,failed:results.filter(x=>x.status==='FAIL').length,tests:results};
 fs.writeFileSync(path.join(OUT,'continuous-reply-browser-results-'+(process.argv[2]?process.argv[2]+'-':'')+'20261128.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));process.exitCode=report.failed?1:0;
});
