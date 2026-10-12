// Real existing route/service code + isolated in-memory DB and official-SDK double.
// No production, network, real customer, official ingestion or model acceptance.
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { loadTypescriptModule } = require('./typescript-module-loader');
const root = path.resolve(__dirname, '..');
const python = process.env.PYTHON || 'python';
process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED = 'true';
let tenant = 'isolated-A', sequence = 0, failUpload = false, mutateDuringUpload = false;
const rows = [], copies = new Map();
const match = (row, where) => Object.entries(where).every(([key, value]) =>
  value && typeof value === 'object' ? row[key] !== value.not : row[key] === value);
const store = { knowledgeSource: {
  findMany: async ({where, take}) => rows.filter(row => match(row, where)).slice(0, take).map(row => ({...row})),
  findFirst: async ({where}) => rows.find(row => match(row, where)) || null,
  create: async ({data}) => { const row = {id: `source-${++sequence}`, ...data, createdAt: new Date(), updatedAt: new Date()}; rows.push(row); return row; },
  update: async ({where, data}) => { const row = rows.find(row => match(row, where)); Object.assign(row, data, {updatedAt: new Date(row.updatedAt.getTime() + 1)}); return row; }
}, project: {upsert: async () => ({id: 'isolated-project'})}};
store.$transaction = fn => fn(store);
class DataZoneError extends Error { constructor(code) { super(code); this.code = code; } }
const bridge = `import sys,json,copy,base64,zipfile,io,xml.etree.ElementTree as ET
sys.path[:0]=['integrations/wecom-datazone/src','integrations/wecom-datazone/tests']
from test_knowledge_copy import SDK
import knowledge_copy as k
v=json.load(sys.stdin); sdk=SDK(); sdk.__dict__.update(v['sdk']); state=v['state']
def save(s):
 global state
 state=copy.deepcopy(s)
if v.get('document'):
 z=zipfile.ZipFile(io.BytesIO(base64.b64decode(v['document'])))
 assert z.testzip() is None
 text='\\n'.join(ET.fromstring(z.read('word/document.xml')).itertext())
 assert v['expected'] in text
result=k.reconcile(sdk,v['scope'],v['input'],lambda:copy.deepcopy(state),save)
json.dump({'state':state,'sdk':sdk.__dict__,'result':result},sys.stdout)
`;
async function callZone(corp, ability, input) {
  assert.equal(corp, tenant); // Actual caller must select verified tenant, never browser IDs.
  const prior = copies.get(corp) || {state: null, sdk: {}};
  const raw = execFileSync(python, ['-B', '-c', bridge], {cwd: root, encoding:'utf8', input:JSON.stringify({
    ...prior, scope:[corp, 'isolated-app'], input,
    document: input.file_media_id ? prior.document : null,
    expected: rows.filter(row => row.enterpriseId === corp && row.lifecycle === 'imported')[0]?.normalizedText
  })});
  const result = JSON.parse(raw);
  copies.set(corp, {...prior, ...result});
  return result.result;
}
const overrides = {
  '@/lib/prisma': {prisma:store},
  '@/lib/auth-mode': {AuthenticationRequiredError:class extends Error {}, AuthorizationRequiredError:class extends Error {}, requireAdminIdentity:async () => ({enterpriseId:tenant, role:'admin'})},
  '@/lib/platform/impersonation': {PLATFORM_IMPERSONATION_ACTIONS:{}, recordPlatformImpersonationOperation:async () => {}},
  '@/lib/wecom/provider-client': {getCorpAccessToken:async corp => {assert.equal(corp, tenant); return 'isolated-token';}},
  '@/lib/wecom/datazone-client': {DataZoneError, DATAZONE_ABILITIES:{knowledge:'knowledge'}, callDataZoneProgram:callZone}
};
const route = loadTypescriptModule(path.join(root,'app/api/admin/knowledge/route.ts'),overrides);
const knowledge = loadTypescriptModule(path.join(root,'lib/knowledge/knowledge-mvp.ts'),overrides);
const zone = loadTypescriptModule(path.join(root,'lib/wecom/datazone-knowledge.ts'),overrides);
const originalFetch = global.fetch;
global.fetch = async (url, init) => {
  assert.match(url,/^https:\/\/qyapi\.weixin\.qq\.com\/cgi-bin\/chatdata\/upload_media\?/);
  if (failUpload) return new Response(JSON.stringify({errcode:42}));
  const copy = copies.get(tenant);
  copy.document = Buffer.from(await init.body.get('media').arrayBuffer()).toString('base64');
  if (mutateDuringUpload) rows.find(row => row.enterpriseId === tenant).updatedAt = new Date('2099-01-01');
  return new Response(JSON.stringify({errcode:0,media_id:`media-${sequence}-${Date.now()}`}));
};
const patch = async body => route.PATCH(new Request('http://isolated/api/admin/knowledge',{method:'PATCH',body:JSON.stringify(body)}));
async function upload(text) {
  const form = new FormData(); form.set('name','隔离测试资料'); form.set('file',new File([text],'test.md'));
  const response = await route.POST(new Request('http://isolated/api/admin/knowledge',{method:'POST',body:form}));
  assert.equal(response.status,201); return (await response.json()).item.id;
}
const sync = () => zone.ensureDataZoneKnowledge(tenant,tenant);
async function confirm() {
  await assert.rejects(sync,/DATAZONE_KNOWLEDGE_PENDING/);
  copies.get(tenant).sdk.docs[0].status = 0;
  return sync();
}
(async () => {
  const id = await upload('001. 测试产品是什么？\n测试产品采用甲工艺。');
  const initial = await confirm();
  assert.equal(initial.kbId,'own-kb');
  assert.equal((await patch({id,content:'001. 测试产品是什么？\n测试产品采用乙工艺。'})).status,200);
  await assert.rejects(() => zone.assertKnowledgeCurrent(tenant,initial.revision),/REVISION_CHANGED/);
  const updated = await confirm(); assert.notEqual(updated.revision,initial.revision);
  assert.equal(copies.get(tenant).sdk.docs.length,1);
  const arkSources = await knowledge.retrieveKnowledgeSources(store,tenant,'测试产品是什么？');
  assert.ok(arkSources.some(source => source.excerpt.includes('乙工艺')));
  assert.ok(arkSources.every(source => !source.excerpt.includes('甲工艺')));
  assert.equal((await patch({id,lifecycle:'disabled'})).status,200);
  await assert.rejects(sync,/KNOWLEDGE_EMPTY/); assert.deepEqual(copies.get(tenant).sdk.docs,[]);
  assert.deepEqual(await knowledge.retrieveKnowledgeSources(store,tenant,'测试产品是什么？'),[]);
  tenant='isolated-B'; const otherId=await upload('001. 别家产品是什么？\n别家采用丙工艺。'); await confirm();
  assert.equal((await patch({id,content:'越权'})).status,404);
  const otherSnapshot=await zone.effectiveKnowledge(tenant); assert.deepEqual(otherSnapshot.rows.map(row=>row.id),[otherId]);
  tenant='isolated-A'; await patch({id,lifecycle:'imported',content:'001. 测试产品是什么？\n测试产品采用丁工艺。'});
  failUpload=true; await assert.rejects(sync,/UPLOAD_FAILED/);
  assert.notEqual(copies.get(tenant).state.phase,'ready');
  tenant='isolated-B'; assert.equal((await sync()).kbId,'own-kb');
  tenant='isolated-A'; failUpload=false; mutateDuringUpload=true;
  await assert.rejects(sync,/REVISION_CHANGED/); assert.notEqual(copies.get(tenant).state.phase,'ready');
  console.log('PASS: existing upload/PATCH entry → DOCX ZIP/XML → Python SDK-copy lifecycle; update, disable, upload failure, concurrent edit, cross-tenant denial; Ark retrieval unchanged. OFFLINE ONLY; real browser/official model pending.');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{global.fetch=originalFetch;});
