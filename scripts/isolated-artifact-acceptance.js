// A local fixed-container fixture, never a real WeCom installation test.
const fs = require('node:fs'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { validate } = require('./deploy-isolated');
const c = validate(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
assert.ok(!process.env.DOCKER_HOST && !process.env.DOCKER_CONTEXT, 'remote Docker overrides forbidden');
const container = `${c.project}-app-1`;
function docker(args, input) {
  const r = spawnSync('docker', args, { input, encoding: 'utf8', timeout: 30000, windowsHide: true });
  assert.equal(r.status, 0, 'isolated fixture command failed (details withheld)');
  return r.stdout;
}
const context = JSON.parse(docker(['context', 'inspect']))[0];
assert.match(context.Endpoints.docker.Host, /^(unix:\/\/\/|npipe:\/\/)/);
const actual = JSON.parse(docker(['inspect', container]))[0];
assert.equal(actual.Config.Labels['com.docker.compose.project'], c.project);
assert.equal(actual.Image, JSON.parse(docker(['image', 'inspect', c.image]))[0].Id);
const prefix = `delivery-${crypto.randomUUID()}`;
const password = crypto.randomBytes(32).toString('base64url');
const salt = crypto.randomBytes(24), rounds = 310000;
const passwordHash = `pbkdf2-sha256$${rounds}$${salt.toString('base64url')}$${crypto.pbkdf2Sync(password,salt,rounds,32,'sha256').toString('base64url')}`;
const seed = `const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();(async()=>{const d=new URL(process.env.DATABASE_URL);if(d.hostname!=='postgres'||!d.pathname.startsWith('/mc_test_'))throw Error('ISOLATION');for(const t of ['a','b']){const id=${JSON.stringify(prefix)}+'-'+t;await p.enterprise.create({data:{id,name:'LOCAL DELIVERY FIXTURE '+t}});await p.businessPack.create({data:{id:id+'-pack',enterpriseId:id,name:'LOCAL SYNTHETIC PACK'}});for(const role of ['admin','sales'])await p.user.create({data:{enterpriseId:id,email:id+'-'+role+'@example.invalid',name:'LOCAL FIXTURE',role,passwordHash:${JSON.stringify(passwordHash)}}});}})().finally(()=>p.$disconnect());`;
docker(['exec', '-i', container, 'node'], seed);
const base = `http://127.0.0.1:${c.port}`;
async function req(route, cookie, body) {
  return fetch(base + route, { redirect: 'manual', method: body ? 'POST' : 'GET', headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
async function main() {
  const cookies = {};
  for (const key of ['a-admin','a-sales','b-admin']) {
    const r = await req('/api/auth/login', '', { email: `${prefix}-${key}@example.invalid`, password });
    assert.equal(r.status, 200); cookies[key] = r.headers.get('set-cookie').split(';')[0];
  }
  const identity = await (await req('/api/build-info', cookies['a-admin'])).json();
  assert.equal(identity.commit, c.commit); assert.equal(identity.releaseTag, c.version);
  for (const route of ['/wecom-sidebar/reply','/wecom-sidebar/advisor','/wecom-sidebar/arsenal','/wecom-sidebar/action-log']) {
    const response = await req(route, cookies['a-sales']); assert.equal(response.status, 200);
    const html = await response.text();
    for (const label of ['智能回复','参谋部','武器库','跟进记录']) assert.ok(html.includes(label));
  }
  const own = await req('/api/admin', cookies['a-admin']); assert.equal(own.status, 200);
  const members = (await own.json()).members;
  assert.equal(members.length, 2); assert.ok(members.every(u => u.email.startsWith(`${prefix}-a-`)));
  assert.equal((await req('/api/admin', cookies['a-sales'])).status, 403);
  assert.equal((await req('/api/platform/enterprises', cookies['a-admin'])).status, 401);
  assert.equal((await req('/api/admin/knowledge', cookies['a-admin'])).status, 200);
  for (const cookie of Object.values(cookies)) await req('/api/auth/logout', cookie, {});
  console.log(JSON.stringify({ status: 'PASS_LOCAL', commit: identity.commit, passwordLogin: ['admin','sales'], fourPages: 'PASS_LOCAL_FIXED_IMAGE', memberTenantBoundary: 'PASS_LOCAL', knowledgeEndpoint: 'PASS_LOCAL', realWecom: 'PENDING_REAL' }));
}
main().catch(() => { console.error('ISOLATED_ARTIFACT_ACCEPTANCE_FAILED'); process.exitCode = 1; }).finally(() => {
  // Only this invocation's synthetic fixture rows in the verified local container.
  const clean = `const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();(async()=>{const ids=${JSON.stringify([prefix+'-a',prefix+'-b'])};await p.user.deleteMany({where:{enterpriseId:{in:ids}}});await p.businessPack.deleteMany({where:{enterpriseId:{in:ids}}});await p.enterprise.deleteMany({where:{id:{in:ids}}});})().finally(()=>p.$disconnect());`;
  docker(['exec', '-i', container, 'node'], clean);
});
