// Read-only diagnostic; streamed via SSH to the pinned existing application container.
// No message retrieval, configuration, authorization changes, or credential output.
const { PrismaClient } = require('@prisma/client');
const { createDecipheriv } = require('node:crypto');
const db = new PrismaClient({ log: [] });
let stage = 'identity';
function decrypt(value) {
  const [v, iv, data, tag, extra] = value.split('.');
  if (v !== 'v1' || extra) throw new Error('INVALID_CIPHERTEXT');
  const key = Buffer.from(process.env.WECOM_CREDENTIAL_ENCRYPTION_KEY, 'base64');
  try {
    const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
  } finally { key.fill(0); }
}
async function request(path, body) {
  const response = await fetch('https://qyapi.weixin.qq.com' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error('HTTP_FAILURE');
  return response.json();
}
function emit(value) { console.log(JSON.stringify({ stage, ...value })); }
(async () => {
  const suiteId = 'wwae11000262742fc3', corpId = 'wpBti9DwAAIl5TZJ5Kggk0NjCoyQ_qAw';
  if (process.env.WECOM_SUITE_ID !== suiteId) throw new Error('IDENTITY_MISMATCH');
  const { ticket, auth, binding } = await db.$transaction(async tx => {
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
    return {
      ticket: await tx.wecomSuiteCredential.findUnique({ where: { suiteId } }),
      auth: await tx.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId, corpId } } }),
      binding: await tx.wecomEmployeeBinding.findFirst({ where: { suiteId, corpId, userId: 'cmudwfh870003lm0r4dnxnya4' } })
    };
  });
  if (!ticket || !auth || auth.enterpriseId !== 'cmudwfh820001lm0ri2r5d0a2' || String(auth.agentId) !== '1000005' || auth.authorizationStatus !== 'active' || auth.cancelledAt) throw new Error('IDENTITY_MISMATCH');
  emit({ checkedAt: new Date().toISOString(), suiteId, agentId: auth.agentId, enterpriseId: auth.enterpriseId, active: true });
  stage = 'suite_token';
  let suite = await request('/cgi-bin/service/get_suite_token', { suite_id: suiteId, suite_secret: process.env.WECOM_SUITE_SECRET, suite_ticket: decrypt(ticket.suiteTicketCiphertext) });
  if (!suite.suite_access_token) { emit({ errcode: suite.errcode }); return; }
  stage = 'corp_token';
  let corp = await request('/cgi-bin/service/get_corp_token?suite_access_token=' + encodeURIComponent(suite.suite_access_token), { auth_corpid: corpId, permanent_code: decrypt(auth.permanentCodeCiphertext) });
  suite = null;
  if (!corp.access_token) { emit({ errcode: corp.errcode }); return; }
  const token = encodeURIComponent(corp.access_token); corp = null;
  stage = 'get_permissions';
  const p = await request('/cgi-bin/agent/get_permissions?access_token=' + token, {});
  emit({ errcode: p.errcode ?? 0, permissions: p.app_permissions, timedPermissions: p.app_permissions_ext });
  stage = 'get_corp_auth_info';
  const zone = await request('/cgi-bin/chatdata/get_corp_auth_info?access_token=' + token, {});
  emit({ errcode: zone.errcode ?? 0, editions: (zone.auth_edition_list || []).map(e => ({ edition: e.edition, status: e.status, beginTime: e.begin_time, endTime: e.end_time, authorizedCount: e.auth_user_count })) });
  if ((p.app_permissions || []).includes('externalcontact:base:base')) {
    stage = 'customer_contact_member_scope';
    const users = await request('/cgi-bin/externalcontact/get_follow_user_list?access_token=' + token);
    emit({ errcode: users.errcode ?? 0, enabledMemberCount: users.follow_user?.length, installerInScope: binding ? users.follow_user?.includes(binding.wecomUserId) : null });
  }
  stage = 'complete'; emit({ databaseWrites: 0, configurationWrites: 0, messageReads: 0, credentialsRecorded: false });
})().catch(() => { emit({ status: 'FAILED_REDACTED' }); process.exitCode = 1; }).finally(async () => { await db.$disconnect(); });
