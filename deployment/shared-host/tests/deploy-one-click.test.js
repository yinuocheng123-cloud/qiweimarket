const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync, spawn } = require('node:child_process');
const http = require('node:http');
const source = path.resolve(__dirname, '../scripts/deploy-one-click.sh');
const shell = process.platform === 'win32' ? 'C:/Program Files/Git/bin/sh.exe' : 'sh';
const shellPath = p => process.platform === 'win32' ? p.replace(/^([A-Za-z]):/, (_, d) => '/' + d.toLowerCase()).replace(/\\/g, '/') : p;
function fixture(overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-one-click-simulation-'));
  const scripts = path.join(dir, 'scripts'); fs.mkdirSync(scripts);
  fs.copyFileSync(source, path.join(scripts, 'deploy-one-click.sh'));
  fs.writeFileSync(path.join(scripts, 'common.sh'), `profile_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
dry_run=\${MARKETCLAW_DRY_RUN:-false}
require_release_contract() { :; }
require_topology_contract() { :; }
verify_predeploy_vhost() { :; }
verify_topology_vhost() { [ "\${MC_TEST_ALREADY-}" = true ]; }
require_value() { eval 'test -n "\${'"$1"'-}"'; }
print_plan() { printf 'plan-only\\n'; }
compose() { printf 'migration\\n' >> "$MC_TEST_LOG"; if [ "\${MC_TEST_FAIL-}" = migration ]; then return 41; fi; }
`);
  const body = `#!/bin/sh
set -eu
name=$(basename "$0")
case "$name" in
 deploy.sh) stage="$1" ;;
 backup.sh) stage=backup ;;
 verify.sh) case "$MARKETCLAW_HEALTH_URL" in https:*) stage=public ;; *) stage=candidate ;; esac ;;
 execute-cutover.sh) stage=switch-candidate ;;
 rollback.sh) stage=rollback-verified
   [ "$MARKETCLAW_DEPLOYMENT_PHASE" = rollback ] || exit 90
   if [ "\${MC_TEST_FAIL-}" = public ]; then expected=$MARKETCLAW_CANDIDATE_PORT; else expected=$MARKETCLAW_ACTIVE_PORT; fi
   [ "$MARKETCLAW_EXPECTED_ACTIVE_PORT" = "$expected" ] || exit 91 ;;
esac
printf '%s\\n' "$stage" >> "$MC_TEST_LOG"
if [ "$stage" = rollback-verified ] && [ "\${MC_TEST_ROLLBACK_FAIL-}" = true ]; then exit 42; fi
[ "\${MC_TEST_FAIL-}" != "$stage" ] || exit 41
`;
  for (const name of ['deploy.sh', 'backup.sh', 'verify.sh', 'execute-cutover.sh', 'rollback.sh']) fs.writeFileSync(path.join(scripts, name), body);
  const log = path.join(dir, 'steps.txt');
  const env = { ...process.env, MARKETCLAW_TARGET_ENVIRONMENT: 'production',
    MARKETCLAW_PUBLIC_HOST: 'market.zhengmu.cn', MARKETCLAW_PRODUCTION_DEPLOY_APPROVED: 'DEPLOY_REVIEWED_MARKETCLAW_ARTIFACT',
    MARKETCLAW_OWNER_ACCEPTANCE: 'PASS_REAL', MARKETCLAW_SCHEMA_ROLLBACK_VERIFIED: 'true',
    MARKETCLAW_ROLLBACK_APPROVED: 'SWITCH_MARKETCLAW_ONLY_TO_VERIFIED_ROLLBACK', MARKETCLAW_DRY_RUN: 'false',
    MARKETCLAW_VERIFY_ADMIN_EMAIL: 'synthetic@example.invalid', MARKETCLAW_VERIFY_ADMIN_PASSWORD: 'synthetic-only',
    MARKETCLAW_VERIFY_SALES_EMAIL: 'synthetic-sales@example.invalid', MARKETCLAW_VERIFY_SALES_PASSWORD: 'synthetic-only',
    MARKETCLAW_VERIFY_CROSS_TENANT_PATH: '/api/state?customerId=synthetic-other', MARKETCLAW_ACTIVE_PORT: '34110',
    MARKETCLAW_ROLLBACK_PORT: '34110', MARKETCLAW_CANDIDATE_PORT: '34111', MARKETCLAW_EXPECTED_REVISION: 'a'.repeat(40),
    MARKETCLAW_RELEASE_TAG: 'v9.9.9-rc1', MC_TEST_LOG: shellPath(log), ...overrides };
  try {
    const result = spawnSync(shell, [shellPath(path.join(scripts, 'deploy-one-click.sh'))], { env, encoding: 'utf8' });
    return { ...result, steps: fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) : [] };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const steps = ['prepare', 'backup', 'migration', 'start', 'candidate', 'switch-candidate', 'public'];
test('real entry refuses missing target and test-only release identity before any operation', () => {
  const dispatcher = path.resolve(__dirname, '../scripts/deploy.sh');
  const missing = spawnSync(shell, [dispatcher, 'one-click'], { encoding: 'utf8', env: { ...process.env, MARKETCLAW_TARGET_ENVIRONMENT: '' } });
  assert.notEqual(missing.status, 0); assert.match(missing.stderr, /explicit production target/);
  const localCandidate = spawnSync(shell, [dispatcher, 'one-click'], { encoding: 'utf8', env: { ...process.env,
    MARKETCLAW_TARGET_ENVIRONMENT: 'production',
    MARKETCLAW_PUBLIC_HOST: 'market.zhengmu.cn', MARKETCLAW_RELEASE_TAG: 'v1.1.3-p0-test',
    MARKETCLAW_EXPECTED_REVISION: 'fbe7e719d35d71ce889c66af5a6883185f53b3c1',
    MARKETCLAW_IMAGE_DIGEST: 'sha256:' + 'a'.repeat(64), MARKETCLAW_IMAGE: 'example.invalid/marketclaw@sha256:' + 'a'.repeat(64)
  } });
  assert.notEqual(localCandidate.status, 0); assert.match(localCandidate.stderr, /RELEASE_TAG/);
});
test('PASS_SIMULATION: ordered orchestration, explicit approval and target, no automatic database restore', () => {
  const success = fixture(); assert.equal(success.status, 0, success.stderr); assert.deepEqual(success.steps, steps);
  const repeated = fixture({ MC_TEST_ALREADY: 'true' });
  assert.equal(repeated.status, 0, repeated.stderr); assert.deepEqual(repeated.steps, ['public']);
  assert.match(repeated.stdout, /ALREADY_DEPLOYED/);
  for (const [key, value] of Object.entries({ MARKETCLAW_TARGET_ENVIRONMENT: '', MARKETCLAW_PUBLIC_HOST: 'other.invalid',
    MARKETCLAW_PRODUCTION_DEPLOY_APPROVED: '', MARKETCLAW_OWNER_ACCEPTANCE: 'PASS_LOCAL',
    MARKETCLAW_SCHEMA_ROLLBACK_VERIFIED: '', MARKETCLAW_VERIFY_SALES_PASSWORD: '' })) {
    const result = fixture({ [key]: value }); assert.notEqual(result.status, 0, key); assert.deepEqual(result.steps, []);
  }
  assert.doesNotMatch(fs.readFileSync(source, 'utf8'), /migrate reset|restore\.sh|down --volumes|docker build|ssh /);
});
test('PASS_SIMULATION: every failure stops; only switch/public failure attempts application rollback', () => {
  for (const [index, stage] of steps.entries()) {
    const result = fixture({ MC_TEST_FAIL: stage }); assert.equal(result.status, 41, result.stderr);
    assert.deepEqual(result.steps, [...steps.slice(0, index + 1), ...(index >= 5 ? ['rollback-verified'] : [])]);
    assert.match(result.stderr, /sourceDatabaseRestoreAttempted=false/);
  }
  const dry = fixture({ MARKETCLAW_DRY_RUN: 'true', MARKETCLAW_PRODUCTION_DEPLOY_APPROVED: '' });
  assert.equal(dry.status, 0, dry.stderr); assert.ok(!dry.steps.includes('migration'));
  assert.match(dry.stdout, /dryRun=true/);
  const failedRecovery = fixture({ MC_TEST_FAIL: 'public', MC_TEST_ROLLBACK_FAIL: 'true' });
  assert.equal(failedRecovery.status, 41); assert.match(failedRecovery.stderr, /applicationRollback=FAIL/);
});
test('PASS_SIMULATION: existing deploy entry separates preparation and startup without skipping identity checks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-deploy-phase-simulation-'));
  const scripts = path.join(dir, 'scripts'); fs.mkdirSync(scripts);
  const log = path.join(dir, 'steps.txt');
  fs.copyFileSync(path.resolve(__dirname, '../scripts/deploy.sh'), path.join(scripts, 'deploy.sh'));
  fs.writeFileSync(path.join(scripts, 'common.sh'), `profile_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
dry_run=false
require_value() { :; }
require_release_contract() { :; }
require_immutable_image() { :; }
require_topology_contract() { :; }
verify_predeploy_vhost() { :; }
capacity_gate() { :; }
verify_sealed_predeploy_topology() { :; }
require_shared_database_topology() { :; }
verify_candidate_topology() { :; }
verify_topology_vhost() { :; }
docker() { printf 'container-observation\\n' >> "$MC_TEST_LOG"; }
compose() { printf 'compose:%s\\n' "$*" >> "$MC_TEST_LOG"; }
pull_with_retry() { printf 'pull\\n' >> "$MC_TEST_LOG"; }
verify_repo_digest() { printf 'digest\\n' >> "$MC_TEST_LOG"; }
verify_release_image_identity() { printf 'identity\\n' >> "$MC_TEST_LOG"; if [ "\${MC_TEST_BAD_IDENTITY-}" = true ]; then return 41; fi; }
`);
  fs.writeFileSync(path.join(scripts, 'health-check.sh'), 'printf "health\\n" >> "$MC_TEST_LOG"\n');
  const env = { ...process.env, MC_TEST_LOG: shellPath(log), MARKETCLAW_SHARED_STORAGE_VOLUME: 'synthetic-storage',
    MARKETCLAW_ACTIVE_STORAGE_VOLUME: 'synthetic-storage', MARKETCLAW_IMAGE_SOURCE: 'direct',
    MARKETCLAW_IMAGE: 'synthetic-app', MARKETCLAW_CADDY_IMAGE: 'synthetic-caddy',
    MARKETCLAW_ACTIVE_PORT: '34110', MARKETCLAW_CANDIDATE_PORT: '34111', MARKETCLAW_OCCUPIED_DARK_PORT: '34112' };
  try {
    for (const mode of ['prepare', 'start', 'all']) for (const badIdentity of [false, true]) {
      fs.writeFileSync(log, '');
      const r = spawnSync(shell, [shellPath(path.join(scripts, 'deploy.sh')), mode], { env: { ...env, MC_TEST_BAD_IDENTITY: String(badIdentity) }, encoding: 'utf8' });
      const trace = fs.readFileSync(log, 'utf8');
      assert.equal(r.status, badIdentity ? 41 : 0, r.stderr);
      assert.match(trace, /digest\n.*identity\n/s);
      assert.equal(trace.includes('pull\n'), mode !== 'start');
      assert.equal(trace.includes('compose:up '), !badIdentity && mode !== 'prepare');
      assert.equal(trace.includes('health\n'), !badIdentity && mode !== 'prepare');
    }
    fs.writeFileSync(log, '');
    const invalid = spawnSync(shell, [shellPath(path.join(scripts, 'deploy.sh')), 'unapproved'], { env, encoding: 'utf8' });
    assert.notEqual(invalid.status, 0); assert.equal(fs.readFileSync(log, 'utf8'), '');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('only the six exact delivery input declarations classify; variants remain unknown', () => {
  const { classificationForEnvironment } = require('../tools/runtime-dependency-lock');
  for (const name of ['MARKETCLAW_APPLICATION_AUTH_APPROVED', 'MARKETCLAW_OWNER_ACCEPTANCE',
    'MARKETCLAW_PRODUCTION_DEPLOY_APPROVED', 'MARKETCLAW_PUBLIC_HOST',
    'MARKETCLAW_SCHEMA_ROLLBACK_VERIFIED', 'MARKETCLAW_TARGET_ENVIRONMENT']) {
    assert.equal(classificationForEnvironment(name), 'VERIFIED_PRODUCTION_FACT');
    assert.equal(classificationForEnvironment(name + '_UNAPPROVED'), null);
  }
});
test('PASS_SIMULATION: actual verification script rejects redirects, missing tabs, role leaks and inaccessible knowledge', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-page-probe-simulation-'));
  let fault = '';
  const server = http.createServer((req, res) => {
    let input = ''; req.on('data', data => { input += data; }); req.on('end', () => {
      const role = (req.headers.cookie || '').match(/probe=(admin|sales)/)?.[1];
      const reply = (status, body = '') => { res.writeHead(status); res.end(body); };
      if (req.url === '/api/auth/login') {
        const body = JSON.parse(input);
        if (body.password !== 'synthetic-only') return reply(401);
        res.setHeader('set-cookie', `probe=${body.email.startsWith('admin') ? 'admin' : 'sales'}; Path=/`); return reply(200);
      }
      if (req.url === '/api/auth/logout') { res.setHeader('set-cookie', 'probe=; Max-Age=0; Path=/'); return reply(200); }
      if (!role) return reply(401);
      if (req.url === '/api/build-info') return reply(200, JSON.stringify({ service: 'marketclaw', commit: 'a'.repeat(40), releaseTag: 'v9.9.9-rc1' }));
      if (req.url.startsWith('/wecom-sidebar/')) {
        if (fault === 'redirect') { res.setHeader('location', '/login'); return reply(307); }
        return reply(200, fault === 'missing-tab' ? '参谋部 武器库 跟进记录' : '智能回复 参谋部 武器库 跟进记录');
      }
      if (req.url === '/api/admin') return reply(role === 'admin' || fault === 'role-leak' ? 200 : 403);
      if (req.url === '/api/admin/knowledge') return reply(fault === 'knowledge' ? 403 : 200);
      if (req.url === '/api/blocked') return reply(403);
      return reply(200, '{}');
    });
  });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const scripts = path.join(dir, 'scripts'); fs.mkdirSync(scripts);
    fs.copyFileSync(path.resolve(__dirname, '../scripts/verify.sh'), path.join(scripts, 'verify.sh'));
    fs.writeFileSync(path.join(scripts, 'common.sh'), `profile_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
dry_run=false
require_value() { eval 'test -n "\${'"$1"'-}"'; }
require_port_number() { :; }
`);
    fs.writeFileSync(path.join(scripts, 'health-check.sh'), 'exit 0\n');
    const env = { ...process.env, MARKETCLAW_VERIFY_ADMIN_EMAIL: 'admin@example.invalid', MARKETCLAW_VERIFY_ADMIN_PASSWORD: 'synthetic-only',
      MARKETCLAW_VERIFY_SALES_EMAIL: 'sales@example.invalid', MARKETCLAW_VERIFY_SALES_PASSWORD: 'synthetic-only',
      MARKETCLAW_EXPECTED_COMMIT: 'a'.repeat(40), MARKETCLAW_EXPECTED_RELEASE_TAG: 'v9.9.9-rc1',
      MARKETCLAW_CANDIDATE_PORT: String(server.address().port), MARKETCLAW_HEALTH_URL: `http://127.0.0.1:${server.address().port}`,
      MARKETCLAW_VERIFY_CROSS_TENANT_PATH: '/api/blocked', MARKETCLAW_VERIFY_RESTART: 'false', MARKETCLAW_VERIFY_WECOM_SALES_P0: 'true' };
    for (const scenario of ['', 'redirect', 'missing-tab', 'role-leak', 'knowledge']) {
      fault = scenario;
      const result = await new Promise((resolve, reject) => {
        const child = spawn(shell, [shellPath(path.join(scripts, 'verify.sh'))], { env, windowsHide: true, timeout: 20000 });
        let output = ''; child.stdout.on('data', d => { output += d; }); child.stderr.on('data', d => { output += d; });
        child.on('error', reject); child.on('close', code => resolve({ code, output }));
      });
      if (!scenario) { assert.equal(result.code, 0, result.output); assert.match(result.output, /verify=PASS/); }
      else { assert.notEqual(result.code, 0, scenario); assert.doesNotMatch(result.output, /verify=PASS/); }
    }
  } finally {
    await new Promise(resolve => server.close(resolve)); fs.rmSync(dir, { recursive: true, force: true });
  }
});
