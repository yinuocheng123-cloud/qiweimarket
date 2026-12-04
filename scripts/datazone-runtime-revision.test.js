// Real application services; isolated storage and provider transport, no real chats.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { loadTypescriptModule } = require('./typescript-module-loader');
const root = path.resolve(__dirname, '..');

test('effective revision scopes start/result to tenant, customer and original task; unavailable providers fail before analysis', async () => {
  class BoundaryError extends Error { constructor(code) { super(code); this.code = code; } }
  const hash = text => crypto.createHash('sha256').update(text).digest('hex');
  const sources = ['A', 'B'].map(enterpriseId => ({ enterpriseId, id: 'source-' + enterpriseId,
    name: 'approved knowledge', type: 'text', category: 'other', normalizedText: 'Isolated approved content',
    contentHash: hash('Isolated approved content'), updatedAt: new Date('2026-10-14T00:00:00Z'), lifecycle: 'imported' }));
  sources.push({ ...sources[0], id: 'champion-excluded', category: 'champion_playbook', type: 'champion_playbook' });
  let permission = true, oldProgram = false, notifications = true, mutateResult = false, messageId = 'same-message', messageTime = 1;
  const jobs = [], calls = [];
  const match = (row, where) => Object.entries(where).every(([key, value]) =>
    value && typeof value === 'object' && 'not' in value ? row[key] !== value.not : row[key] === value);
  const prisma = {
    knowledgeSource: { findMany: async ({ where, orderBy }) => {
      assert.deepEqual(orderBy, { id: 'asc' });
      assert.deepEqual(where.category, { not: 'champion_playbook' });
      assert.deepEqual(where.type, { not: 'champion_playbook' });
      return sources.filter(row => match(row, where));
    } },
    wecomEmployeeBinding: { findMany: async ({ where }) => [{ suiteId: 'suite', corpId: where.enterpriseId, wecomUserId: where.userId }] },
    customer: { findFirst: async ({ where }) => where.id === where.enterpriseId + ':' + where.wecomExternalUserId ? { id: where.id } : null },
    wecomSmartReplyResult: {
      findFirst: async ({ where }) => [...jobs].reverse().find(row => match(row, where)) || null,
      upsert: async ({ create }) => { const row = { id: 'result-' + jobs.length, createdAt: new Date(), ...create }; jobs.push(row); return row; },
      updateMany: async ({ where, data }) => { const rows = jobs.filter(row => match(row, where)); rows.forEach(row => Object.assign(row, data)); return { count: rows.length }; }
    },
    wecomDataZoneNotification: {
      findFirst: async ({ where }) => notifications ? { id: where.enterpriseId + '-event', notifyIdHash:messageId, notifyIdCiphertext: 'isolated' } : null,
      updateMany: async () => ({ count: 1 })
    }
  };
  require('./prepare-receipt-fixture').withPrepareReceipts(prisma);
  const client = {
    DATAZONE_REPLY_CONTRACT: "three-strategy-v4", DataZoneError: BoundaryError, DATAZONE_ABILITIES: { knowledge: 'knowledge', prepare: 'prepare', start: 'start', result: 'result' },
    opaqueHash: hash, safeDataZoneError: error => error.code || 'DATAZONE_UNAVAILABLE',
    assertDataZoneAvailable: async () => { if (!permission) throw new BoundaryError('BLOCKED_DATAZONE_PERMISSION'); },
    dataZoneConfiguration: () => ({ modelAbilityId: 'isolated-model' }),
    decryptDataZoneSecretKey: () => 'isolated-key', parsePreparedMessages: value => value,
    parseAnalysis: value => ({ status: 'ready', analysis: value.analysis }),
    callDataZoneProgram: async (corp, ability, input) => {
      calls.push({ corp, ability, input });
      if (ability === "start" || ability === "result") assert.equal(input.contract_version, "three-strategy-v4");
      if (ability === "start") assert.deepEqual(input.source_documents.map(row => row.source_id), ["source-" + corp]);
      if (ability === 'knowledge') {
        if (oldProgram) throw new BoundaryError('DATAZONE_PROGRAM_FAILED');
        return { status: input.empty ? 'KNOWLEDGE_EMPTY' : 'KNOWLEDGE_READY', knowledge_revision: input.knowledge_revision, kb_id: 'kb-' + corp };
      }
      if (ability === 'prepare') return [{ msgid: messageId, send_time: messageTime }];
      if (ability === 'start') return { status: 'ANALYSIS_STARTED', jobid: 'job-' + jobs.length };
      if (ability === 'result') {
        if (mutateResult) sources.find(row => row.enterpriseId === corp).updatedAt = new Date('2026-10-14T00:00:02Z');
        const source = sources.find(row => row.enterpriseId === corp);
        return { analysis: { reply_options: ['稳妥回应', '价值沟通', '推进下一步'].map((level, i) => ({
          level, status: 'ready', text: ['I understand the current concern and will first clarify the intended use.', 'The approved material explains the available approach for this use.', 'Could we agree on a small sample review as the next step?'][i],
          source_refs: [{ source_id: source.id, content_hash: source.contentHash }]
        })) } };
      }
      throw new Error('Unexpected ability');
    }
  };
  const overrides = {
    '@/lib/prisma': { prisma }, '@/lib/wecom/datazone-client': client,
    '@/lib/knowledge/knowledge-mvp': { knowledgeMvpEnabled: () => true },
    '@/lib/wecom/provider-client': { getVerifiedExternalContact: async () => ({}), getCorpAccessToken: async () => { throw new Error('Unexpected upload'); } },
    '@/lib/wecom/configuration': { configuredSuiteId: () => 'suite' },
    '@/lib/wecom/secret-store': { decryptWecomCredential: () => 'isolated' },
    '@/lib/sales/api-error': { SalesFlowError: BoundaryError }
  };
  const knowledge = loadTypescriptModule(path.join(root, 'lib/wecom/datazone-knowledge.ts'), overrides);
  overrides['@/lib/wecom/datazone-knowledge'] = knowledge;
  const service = loadTypescriptModule(path.join(root, 'lib/sales/current-conversation-reply.ts'), overrides);
  const invoke = (tenant, customer = 'one') => {
    process.env.WECOM_DATAZONE_PILOT_JSON = JSON.stringify({ enterpriseId: tenant, userId: 'member', suiteId: 'suite', corpId: tenant, agentId: 'agent', wecomUserId: 'member' });
    return service.currentConversationReply({ enterpriseId: tenant, userId: 'member', role: 'sales' }, { customerId: tenant + ':' + customer, externalUserId: customer });
  };
  const revisionA = (await knowledge.effectiveKnowledge('A')).revision;
  const revisionB = (await knowledge.effectiveKnowledge('B')).revision;
  assert.match(revisionA, /^[a-f0-9]{64}$/); assert.notEqual(revisionA, revisionB);
  assert.equal((await invoke('A')).status, 'ANALYZING');
  const ready = await invoke('A'); assert.equal(ready.status, 'READY');
  assert.deepEqual(Object.values(ready.optionStatus), ['ready', 'ready', 'ready']);
  const start = calls.find(call => call.ability === 'start');
  const result = calls.find(call => call.ability === 'result');
  assert.equal(start.input.knowledge_revision, revisionA); assert.equal(start.input.knowledge_base_id, 'kb-A');
  assert.equal(result.input.knowledge_revision, revisionA); assert.equal(result.input.jobid, jobs[0].jobId);
  await invoke('A'); assert.equal(calls.filter(call => call.ability === 'start').length, 1);
  await invoke('B'); await invoke('A', 'two');
  assert.equal(new Set(jobs.map(job => job.conversationScope)).size, 3);
  assert.equal(calls.find(call => call.ability === 'start' && call.corp === 'B').input.knowledge_revision, revisionB);
  let count = calls.length; permission = false;
  await assert.rejects(invoke('A'), /BLOCKED_DATAZONE_PERMISSION/); assert.equal(calls.length, count);
  permission = true; oldProgram = true; count = jobs.length;
  await assert.rejects(invoke('A'), /DATAZONE_PROGRAM_FAILED/); assert.equal(jobs.length, count);
  oldProgram = false; sources[0].updatedAt = new Date('2026-10-14T00:00:01Z');
  count = calls.filter(call => call.ability === 'start').length;
  await assert.rejects(invoke('A', 'two'), /DATAZONE_KNOWLEDGE_REVISION_CHANGED/);
  assert.equal(calls.filter(call => call.ability === 'start').length, count);
  assert.equal(jobs.find(job => job.customerId === 'A:two').status, 'failed');
  notifications = false;
  await assert.rejects(invoke('A'), /DATAZONE_KNOWLEDGE_REVISION_CHANGED/);
  notifications = true; messageId = 'new-message'; messageTime = 2;
  assert.equal((await invoke('A', 'two')).status, 'ANALYZING');
  await invoke('A', 'three'); mutateResult = true;
  await assert.rejects(invoke('A', 'three'), /DATAZONE_KNOWLEDGE_REVISION_CHANGED/);
  sources[1].lifecycle = 'disabled';
  await assert.rejects(invoke('B'), /DATAZONE_KNOWLEDGE_EMPTY/);
});
