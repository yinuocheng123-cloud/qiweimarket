const test = require('node:test');
const assert = require('node:assert/strict');
const { VERSION, BASELINE, FILES, assertScope, verifyCommittedCandidate } = require('./wecom-p0-release-scope');
const { FINAL_VERSION, FINAL_APPLICATION, FINAL_FILES, profileForVersion } = require('./wecom-p0-release-scope');
const { RESET_VERSION, RESET_BASELINE, RESET_APPLICATION, RESET_FILES } = require('./wecom-p0-release-scope');

test('reset patch requires exact production baseline, scoped paths and browser-accepted runtime', () => {
  assertScope(RESET_FILES, RESET_VERSION, RESET_BASELINE);
  assert.throws(() => assertScope(RESET_FILES, RESET_VERSION, BASELINE), /incorrect reviewed/);
  assert.throws(() => assertScope(RESET_FILES.slice(1), RESET_VERSION, RESET_BASELINE), /exact reviewed/);
  for (const extra of ['lib/auth/session.ts', 'prisma/schema.prisma', '.env.production',
    'deployment/shared-host/compose.yml', 'scripts/delete-tenant001.js']) {
    assert.throws(() => assertScope([...RESET_FILES, extra], RESET_VERSION, RESET_BASELINE), /exact reviewed/);
  }
  const runner = (dirty = '', runtime = '') => (_cmd, args) => {
    if (args.join(' ') === 'diff --name-only HEAD') return dirty;
    if (args[0] === 'merge-base') { assert.ok(args.includes(RESET_BASELINE) || args.includes(RESET_APPLICATION)); return ''; }
    if (args.includes('--')) { assert.ok(args.includes(RESET_APPLICATION)); return runtime; }
    assert.ok(args.includes(RESET_BASELINE)); return RESET_FILES.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner(), RESET_VERSION).baseline, RESET_BASELINE);
  assert.throws(() => verifyCommittedCandidate(runner('app/platform/accounts/page.tsx'), RESET_VERSION), /commit tracked/);
  assert.throws(() => verifyCommittedCandidate(runner('', 'app/platform/accounts/page.tsx'), RESET_VERSION), /fixed application changed/);
  assert.throws(() => profileForVersion('v1.4.7'), /unsupported/);
});
test('exact version and complete reviewed scope; additional or missing paths fail', () => {
  assertScope(FILES, VERSION, BASELINE);
  for (const file of ['app/unapproved.ts', 'prisma/migrations/20990101000000_unapproved/migration.sql',
    'deployment/other.sh', '.env.production', 'scripts/unapproved.js']) {
    assert.throws(() => assertScope([...FILES, file], VERSION, BASELINE), /exact reviewed/);
  }
  assert.throws(() => assertScope(FILES.slice(1), VERSION, BASELINE), /exact reviewed/);
  for (const version of ['v1.1.4-rc3', 'v1.1.3', '', 'latest']) assert.throws(() => assertScope(FILES, version, BASELINE), /unsupported/);
  assert.throws(() => assertScope(FILES, VERSION, '0'.repeat(40)), /incorrect reviewed/);
});
test('final identity candidate is a separate exact scope, not a relaxation of the old profile', () => {
  assertScope(FINAL_FILES, FINAL_VERSION, BASELINE);
  assert.equal(FINAL_FILES.length, FILES.length + 12);
  assert.equal(profileForVersion(FINAL_VERSION).application, FINAL_APPLICATION);
  assert.throws(() => assertScope(FINAL_FILES, VERSION, BASELINE), /exact reviewed/);
  assert.throws(() => assertScope(FILES, FINAL_VERSION, BASELINE), /exact reviewed/);
  for (const extra of ['app/unapproved.ts', 'lib/auth/session.ts', 'prisma/migrations/20990101000000_new/migration.sql', '.env.production']) {
    assert.throws(() => assertScope([...FINAL_FILES, extra], FINAL_VERSION, BASELINE), /exact reviewed/);
  }
  assert.throws(() => profileForVersion('v1.1.4-unreviewed'), /unsupported/);
  const runner = (dirty, runtime) => (_cmd, args) => {
    if (args.join(' ') === 'diff --name-only HEAD') return dirty;
    if (args[0] === 'merge-base') return '';
    if (args.includes('--')) { assert.ok(args.includes(FINAL_APPLICATION)); return runtime; }
    return FINAL_FILES.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner('', ''), FINAL_VERSION).applicationCommit, FINAL_APPLICATION);
  assert.throws(() => verifyCommittedCandidate(runner('app/page.tsx', ''), FINAL_VERSION), /commit tracked/);
  assert.throws(() => verifyCommittedCandidate(runner('', 'app/page.tsx'), FINAL_VERSION), /fixed application changed/);
});
test('committed artifact scope rejects dirty tracked files and changed runtime even on an allowed path', () => {
  const runner = (dirty, runtime) => (_cmd, args) => {
    if (args.join(' ') === 'diff --name-only HEAD') return dirty;
    if (args[0] === 'merge-base') return '';
    if (args.includes('--')) return runtime;
    return FILES.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner('', ''), VERSION).scope, 'COMMITTED_GIT_ARCHIVE');
  assert.throws(() => verifyCommittedCandidate(runner('lib/auth-mode.ts', ''), VERSION), /commit tracked/);
  assert.throws(() => verifyCommittedCandidate(runner('', 'lib/wecom/provider-client.ts'), VERSION), /fixed application changed/);
});
