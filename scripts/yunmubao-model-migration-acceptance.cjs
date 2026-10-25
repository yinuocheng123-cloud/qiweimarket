// Bounded real Ark calls; readonly production metadata, local read-only fixtures.
// Not phone, authenticated HTTP-route or production-write acceptance.
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { loadTypescriptModule } = require('./typescript-module-loader');
const root = path.resolve(__dirname, '..');
const enterpriseId = 'cmvjbl7240006pj0r9vmlhkrd';
const packId = 'bp-wecom-494541ed-c082-4143-b131-4ca377e26030';
const model = 'doubao-seed-2-0-lite-260428';
const question = '请问你们主要做什么产品？';
const image = 'sha256:a641f9abdc2007434c8ccf4aa68c3c50009f6330882bb1d68b72c7a952297777';
const ssh = ['-T', '-i', 'C:/Users/Administrator/.ssh/marketclaw_codex_v6_ed25519', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '-o', 'IdentitiesOnly=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'UpdateHostKeys=no', 'root@123.60.14.103'];
function existingConfig() {
  try {
    const container = cp.execFileSync('ssh', [...ssh, `docker ps --filter ancestor=${image} --format '{{.ID}}'`], { encoding: 'utf8', timeout: 25000 }).trim();
    assert.match(container, /^[a-f0-9]{12}$/);
    const source = `const {PrismaClient}=require('@prisma/client'); const p=new PrismaClient(); (async()=>{ const enterpriseId=${JSON.stringify(enterpriseId)}; const e=await p.enterprise.findUnique({where:{id:enterpriseId},select:{name:true}}); const pack=await p.businessPack.findFirst({where:{enterpriseId,enabled:true},orderBy:{id:'asc'},select:{id:true}}); if(e?.name!=='湖州云木宝供应链管理有限公司'||pack?.id!==${JSON.stringify(packId)})throw Error('TARGET_CHANGED'); for(const name of ['knowledgeSource','arsenalItem','replyPhrase'])if(await p[name].count({where:{enterpriseId}})!==0)throw Error('KNOWLEDGE_CHANGED'); const keys=['ARK_API_KEY','MARKETCLAW_LLM_PROVIDER','MARKETCLAW_LLM_MODEL','MARKETCLAW_LLM_BASE_URL','MARKETCLAW_LLM_TIMEOUT_MS','MARKETCLAW_REASONING_ARCHITECTURE','MARKETCLAW_V3_CANDIDATE_VALIDATED','MARKETCLAW_SALES_RESPONSE_MODE']; console.log(JSON.stringify(Object.fromEntries(keys.map(k=>[k,process.env[k]||''])))); })().catch(()=>{process.exitCode=1}).finally(()=>p.$disconnect());`;
    return JSON.parse(cp.execFileSync('ssh', [...ssh, `docker exec -i ${container} node -`], { input: source, encoding: 'utf8', timeout: 25000, stdio: ['pipe', 'pipe', 'pipe'] }));
  } catch { throw new Error('READONLY_CONFIGURATION_OR_TARGET_CHECK_FAILED'); }
}
async function main() {
  assert.ok(process.argv.includes('--approved-live'), 'EXPLICIT_LIVE_APPROVAL_REQUIRED');
  const env = existingConfig();
  assert.equal(env.MARKETCLAW_LLM_MODEL, 'doubao-seed-2-0-lite-260215');
  assert.equal(env.MARKETCLAW_LLM_PROVIDER, 'volcengine-ark');
  Object.assign(process.env, env, { MARKETCLAW_LLM_MODEL: model });
  const pack = { id: packId, enterpriseId, enabled: true };
  const customer = { id: 'local-yunmubao-model-isolated', enterpriseId, businessPackId: packId, name: '隔离验收客户', contact: '', stage: 'new', coreNeed: '', obstacle: '', stakeholderRead: '', lastCommunication: '', risk: '', opportunity: '', nextAction: '', nextFollowUpAt: null, lastFollowUpAt: null };
  const scoped = args => assert.equal(args.where.enterpriseId, enterpriseId);
  const prisma = {
    businessPack: { findFirst: async args => { scoped(args); return pack; }, findMany: async args => { scoped(args); return [pack]; } },
    customer: { findFirst: async args => { scoped(args); assert.equal(args.where.businessPackId, packId); return args.where.id === customer.id ? customer : null; } },
    arsenalItem: { findMany: async args => { scoped(args); return []; } },
    replyPhrase: { findMany: async args => { scoped(args); return []; } },
    knowledgeSource: { findMany: async args => { scoped(args); return []; } }
  };
  const calls = [];
  const overrides = { '@/lib/prisma': { prisma }, '@/lib/ai/usage-ledger': { markAiUsageKnowledge: n => assert.equal(n, 0), recordAiProviderCall: async e => calls.push(e) } };
  const store = loadTypescriptModule(path.join(root, 'lib/battle-store.ts'), overrides);
  const results = [];
  for (const customerId of [null, customer.id]) {
    const before = calls.length;
    try {
      const result = await store.analyzeCustomer({ enterpriseId, customerId, businessPackId: packId, communication: question, confirmedHistory: '' });
      assert.equal(calls.length - before, 1);
      assert.equal(calls.at(-1).status, 'success');
      assert.equal(result.grounding.enterpriseId, enterpriseId);
      assert.equal(result.grounding.customerId, customerId || '');
      assert.equal(result.grounding.customerSource, customerId ? 'database' : 'unassigned');
      for (const level of ['short', 'standard', 'detailed']) assert.ok(result.replies[level]?.trim());
      assert.ok(!/原配精材|CNAS|CMA|主营.*(?:木|胶)|我们主要(?:生产|经营|销售)/.test(Object.values(result.replies).join('\n')));
      for (const reply of Object.values(result.replies)) {
        assert.match(reply, /不足|不全|不完整|缺少|暂缺|暂无|尚无|还没有|尚未|待核实|待确认|需.{0,4}核实|需.{0,4}确认/);
        assert.doesNotMatch(reply, /正在(?:核对|核实|整理)|已经(?:核对|核实|整理|发送)|已(?:核对|核实|整理|发送)/);
      }
      results.push({ context: customerId ? 'linked-local-isolated-fixture' : 'unassigned-null', status: 'PASS', replies: result.replies, grounding: result.grounding, provider: calls.at(-1) });
    } catch (error) {
      results.push({ context: customerId ? 'linked-local-isolated-fixture' : 'unassigned-null', status: 'FAIL', safeCode: typeof error.cause === 'string' && /^[A-Z0-9_]+$/.test(error.cause) ? error.cause : 'CONTRACT_VALIDATION_FAILED', provider: calls.at(-1) || null });
      break; // No blind retries after a provider or contract failure.
    }
  }
  const receipt = { observedAt: new Date().toISOString(), model, question, boundary: 'Real original analyzeCustomer/provider and fact guards; current target-enterprise empty knowledge confirmed readonly; local linked-customer fixture, no HTTP login/phone or production writes; original credential only in memory.', results, providerCallCount: calls.length, secretEmitted: false };
  const receiptPath = path.join(root, 'docs/acceptance/2026-10-24-yunmubao-model-migration.json');
  if (fs.existsSync(receiptPath)) {
    const previous = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
    const { previousRuns = [], ...prior } = previous;
    receipt.previousRuns = [...previousRuns, prior];
  }
  fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n');
  console.log(JSON.stringify(receipt));
  if (results.length !== 2 || results.some(r => r.status !== 'PASS')) process.exitCode = 1;
}
main().catch(() => { console.error('MODEL_MIGRATION_ACCEPTANCE_BLOCKED: configuration or target mismatch; secret details withheld'); process.exitCode = 1; });
