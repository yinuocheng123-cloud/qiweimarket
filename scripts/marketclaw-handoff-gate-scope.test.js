'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { spawnSync, execFileSync } = require('node:child_process');
const scope = require('./marketclaw-handoff-gate-scope');
const { profile, verifyRegistration, verifyWithGit, manifestDigest, assertPolicyRun, assertRegressionOutput, typeOverlay, restoredTsconfig, verifyOverlaySource, blobId } = scope;

const root = path.resolve(__dirname, '..');
const candidateRoot = path.resolve(process.env.HANDOFF_SCOPE_TEST_CANDIDATE_ROOT || process.cwd());
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const gate = read('.github/workflows/v1-release-gate.yml');
const ci = read('.github/workflows/v1-ci.yml');
const previous = file => execFileSync('git', ['show', `${profile.workflowBase}:${file}`], { cwd: root, encoding: 'utf8' }).replace(/\r\n/g, '\n');
const bash = process.platform === 'win32' ? path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git/bin/bash.exe') : 'bash';

// Second, independent copy of the reviewed identities. A profile edit alone cannot move the gate.
const PRODUCTION = '5e21061809d6fa3991da13aae4f3cab24c148a9f';
const HANDOFF = '9b866e785aa7dc347ec6de4dc974166c8bd024d2';
const CANDIDATE = '96a23c50d3012b5282e0179e82ccd636c7bc7a9b';
const SOURCE_REF = 'refs/handoff-gate/candidate^{commit}';
const LOCAL_CANDIDATE_REF = 'refs/handoff-gate/candidate';
const SOURCE_URL = 'https://github.com/yinuocheng123-cloud/qiweimarket.git';
const FORK = 'yfccccc/qiweimarket';
const UPSTREAM = 'yinuocheng123-cloud/qiweimarket';
const OVERLAY_COMMIT = '1f5153d4df3cfb6aaa1fa4139bd176b7c8ed7022';
const OVERLAY_LOCAL_REF = 'refs/handoff-gate/type-overlay-source';
const POLICY_REF = 'refs/heads/codex/marketclaw-handoff-gate';
const SUPERSEDED = ['16404f5bd5ba2d19f61ce29a46464f3d07bf13dd', 'b57b1e181341c4cca490dbd0602a2862d1dc214b',
  '61c09bf8258b772c47358d82e9e4f83bf8904c0b', 'fff26624f055c93c6c27384823d8c178e0006c85'];
const fakeBlob = (revision, file) => require('node:crypto').createHash('sha1').update(`${revision}:${file}`).digest('hex');

function fixture(overrides = {}, blobs = {}) {
  const values = {
    'rev-parse HEAD': CANDIDATE,
    [`rev-parse --verify ${SOURCE_REF}`]: CANDIDATE,
    [`ls-tree ${CANDIDATE}`]: [...Object.entries(profile.rootEntries).map(([name, meta]) => `${meta}\t${name}`), `040000 tree ${'d'.repeat(40)}\tdocs`].join('\n'),
    [`diff --name-status --no-renames ${PRODUCTION} ${CANDIDATE}`]: profile.files.map(row => row.join('\t')).join('\n'),
    [`diff --name-status --no-renames ${PRODUCTION} ${HANDOFF}`]: profile.handoffFiles.map(file => `A\t${file}`).join('\n'),
    [`diff --name-status --no-renames ${HANDOFF} ${CANDIDATE}`]: profile.repairDelta.map(row => row.join('\t')).join('\n'),
    'status --porcelain=v1 --untracked-files=all': '',
    ...Object.fromEntries(profile.lineage.map((commit, index) => [`show -s --format=%P ${commit}`, index ? profile.lineage[index - 1] : PRODUCTION])),
    ...overrides
  };
  return args => {
    const key = args.join(' ');
    if (Object.hasOwn(values, key)) return values[key];
    const blob = /^rev-parse ([0-9a-f]{40}):(.+)$/.exec(key);
    assert.ok(blob, `unexpected Git operation: ${key}`);
    return blobs[`${blob[1]}:${blob[2]}`] || fakeBlob(blob[1], blob[2]);
  };
}
// The registered digests bind real blob ids, so the synthetic fixture swaps in digests of its synthetic blobs.
function withFixtureDigests(run) {
  const saved = [profile.filesDigest, profile.handoffDigest];
  profile.filesDigest = manifestDigest(fixture(), profile.files, CANDIDATE);
  profile.handoffDigest = manifestDigest(fixture(), profile.handoffFiles.map(file => ['A', file]), HANDOFF);
  try { return run(); } finally { [profile.filesDigest, profile.handoffDigest] = saved; }
}
const rejects = (overrides, pattern, blobs) => withFixtureDigests(() => assert.throws(() => verifyWithGit(fixture(overrides, blobs), CANDIDATE), pattern));

test('registration pins production, handoff baseline, candidate, lineage, repair bytes and the reviewed file set', () => {
  verifyRegistration();
  assert.equal(profile.baseline, PRODUCTION);
  assert.equal(profile.handoffBaseline, HANDOFF);
  assert.equal(profile.application, CANDIDATE);
  assert.deepEqual(profile.lineage, [HANDOFF, ...SUPERSEDED, CANDIDATE]);
  assert.equal(profile.workflowBase, '45d3cd7dc0e59e42dc6fcaf2b072e8d36fc8fb4f');
  assert.equal(profile.workflowBranch, 'codex/marketclaw-handoff-gate');
  // Policy run identity and candidate origin are two separate registrations.
  assert.deepEqual(profile.policyRun.repositories, [{ repository: FORK, role: 'FORK_REHEARSAL' },
    { repository: UPSTREAM, role: 'UPSTREAM_REQUIRES_INDEPENDENT_MAINTAINER_REVIEW_OF_POLICY_SHA' }]);
  assert.deepEqual([profile.policyRun.event, profile.policyRun.ref], ['workflow_dispatch', POLICY_REF]);
  const { note, ...source } = profile.candidateSource;
  assert.deepEqual(source, { repository: UPSTREAM, url: SOURCE_URL, ref: 'refs/pull/121/head', localRef: LOCAL_CANDIDATE_REF });
  assert.deepEqual(profile.typeCheck.overlaySource, { repository: UPSTREAM, ref: 'refs/pull/122/head', localRef: OVERLAY_LOCAL_REF, commit: OVERLAY_COMMIT, parent: HANDOFF });
  assert.match(profile.typeCheck.label, /^ADDITIONAL_VALIDATION_WITH_PR122_TSCONFIG_BYTES_NOT_THE_NATIVE/);
  for (const entry of profile.policyRun.repositories) assert.doesNotMatch(entry.role, /APPROVED|PASS/i);
  assert.equal(profile.files.length, 47);
  assert.equal(profile.handoffFiles.length, 43);
  assert.equal(profile.repairDelta.length, 8);
  assert.equal(profile.repairDigests.scriptSha256, 'a1ba0400212631b36c216ede07292e22dd6b3f886eaf9a878be7087ae3574d10');
  assert.equal(profile.repairDigests.transferSha256, '87043e04e37e570cc01fdbb90bbbd8ef0221cbb301b3529a442009daf083e08f');
  assert.equal(profile.repair.regressionTests, 102);
  assert.equal(profile.typeCheck.archived.length, 5);
  assert.equal(profile.typeCheck.originalBlob, 'c4c5bbda2118ca201fe1aa8e27b1672c6a00bf60');
  assert.equal(profile.typeCheck.overlayBlob, '342a1c1341912cbdc8fdee7b01fe9219f47f19a6');
  for (const [, file] of profile.files) assert.match(file, /^docs\/(?:acceptance\/marketclaw-handoff-20261203|version-history)\//);
  assert.doesNotMatch(profile.kind, /APPROVED|PASS/i, 'registration never claims approval');
});

test('registration itself rejects wildcards, application paths, deletions, extra sources and unpinned inputs', () => {
  const mutate = change => { const copy = structuredClone(profile); change(copy); return copy; };
  for (const change of [
    p => { p.files.push(['A', 'docs/version-history/*.md']); },
    p => { p.files.push(['A', 'docs/version-history/../../app/page.tsx']); },
    p => { p.files.unshift(['A', 'app/api/health/route.ts']); },
    p => { p.files.push(['A', 'prisma/migrations/20991231000000_x/migration.sql']); },
    p => { p.files.push(['A', 'deployment/shared-host/compose.yml']); },
    p => { p.files.push(['A', 'scripts/marketclaw-handoff-gate-scope.js']); },
    p => { p.files.push(['A', '.github/workflows/v1-ci.yml']); },
    p => { p.files.push(['A', 'docs/version-history/zz-extra.ts']); },
    p => { p.files.push(p.files[0]); },
    p => { p.files.reverse(); },
    p => { p.files[0][0] = 'D'; },
    p => { p.files[0][0] = 'M'; },
    p => { p.policyRun.repositories.push({ repository: 'someone/else', role: 'FORK_REHEARSAL' }); },
    p => { p.policyRun.repositories.pop(); },
    p => { p.policyRun.repositories.shift(); },
    p => { p.policyRun.repositories[0].repository = 'someone/qiweimarket'; },
    p => { p.policyRun.repositories[0].role = 'APPROVED'; },
    p => { p.policyRun.repositories[1].role = 'FORK_REHEARSAL'; },
    p => { p.policyRun.event = 'pull_request'; },
    p => { p.policyRun.ref = 'refs/heads/main'; },
    p => { p.workflowBranch = 'main'; },
    p => { p.candidateSource.repository = FORK; },
    p => { p.candidateSource.url = `https://github.com/${FORK}.git`; },
    p => { p.candidateSource.url = SOURCE_URL.replace('https:', 'http:'); },
    p => { p.candidateSource.url = SOURCE_URL.replace('https://', 'git@'); },
    p => { p.candidateSource.ref = 'refs/heads/*'; },
    p => { p.candidateSource.ref = 'refs/heads/codex/marketclaw-oom-livefix'; },
    p => { p.candidateSource.ref = 'refs/pull/122/head'; },
    p => { p.candidateSource.ref = 'refs/pull/121/merge'; },
    p => { p.candidateSource.localRef = 'refs/remotes/origin/main'; },
    p => { p.candidateSource.repositories = [FORK]; },
    p => { p.typeCheck.label = 'NATIVE_TYPECHECK'; },
    p => { delete p.typeCheck.label; },
    p => { p.typeCheck.overlaySource = OVERLAY_COMMIT; },
    p => { p.typeCheck.overlaySource.commit = CANDIDATE; },
    p => { p.typeCheck.overlaySource.ref = 'refs/pull/121/head'; },
    p => { p.typeCheck.overlaySource.repository = FORK; },
    p => { p.typeCheck.overlaySource.parent = PRODUCTION; },
    p => { p.application = CANDIDATE.slice(0, 12); },
    p => { p.lineage.pop(); },
    p => { p.lineage.splice(2, 1); p.lineage.push(p.lineage[1]); },
    p => { p.repair.regressionTests = 101; },
    p => { p.repair.script = 'scripts/start.js'; },
    p => { delete p.rootEntries.Dockerfile; },
    p => { delete p.rootEntries['tsconfig.json']; },
    p => { p.rootEntries['tsconfig.json'] = `100644 blob ${p.typeCheck.overlayBlob}`; },
    p => { p.rootEntries.docs = `040000 tree ${'0'.repeat(40)}`; },
    p => { p.typeCheck.archived.pop(); },
    p => { p.handoffFiles.push('docs/version-history/INDEX.md'); },
    p => { p.changedRoots.push('app/'); },
    p => { p.version = 'v1.4.40'; }
  ]) assert.throws(() => verifyRegistration(mutate(change)), { code: 'ERR_ASSERTION' });
});

test('exact candidate passes; every other SHA, including each superseded repair commit, is rejected', () => {
  withFixtureDigests(() => {
    const result = verifyWithGit(fixture(), CANDIDATE);
    assert.deepEqual([result.status, result.files, result.applicationChanged], ['PASS_SCOPE_ONLY', 47, false]);
    for (const sha of [CANDIDATE.slice(0, 7), '', PRODUCTION, HANDOFF, ...SUPERSEDED, profile.workflowBase, '0'.repeat(40),
      '1f5153d4df3cfb6aaa1fa4139bd176b7c8ed7022', CANDIDATE.toUpperCase()]) {
      assert.throws(() => verifyWithGit(fixture({ 'rev-parse HEAD': sha }), sha), /exact approved SHA/);
    }
  });
});

test('wrong checkout, a moved or foreign source ref, and any altered parent chain are rejected', () => {
  rejects({ 'rev-parse HEAD': HANDOFF }, /HEAD mismatch/);
  for (const tip of [HANDOFF, SUPERSEDED[3], '0'.repeat(40), '']) rejects({ [`rev-parse --verify ${SOURCE_REF}`]: tip }, /registered source ref/);
  profile.lineage.forEach((commit, index) => {
    const parent = index ? profile.lineage[index - 1] : PRODUCTION;
    for (const parents of ['', '0'.repeat(40), `${parent} ${profile.workflowBase}`, index ? PRODUCTION : HANDOFF]) {
      rejects({ [`show -s --format=%P ${commit}`]: parents }, /registered parent/);
    }
  });
});

test('any change to a production application, image, deployment or gate input is rejected', () => {
  const key = `ls-tree ${CANDIDATE}`;
  const rows = fixture()(['ls-tree', CANDIDATE]).split('\n');
  for (const name of scope.FIXED_INPUTS) {
    rejects({ [key]: rows.map(row => row.endsWith(`\t${name}`) ? row.replace(/[0-9a-f]{40}/, '0'.repeat(40)) : row).join('\n') }, /byte-identical/);
    rejects({ [key]: rows.filter(row => !row.endsWith(`\t${name}`)).join('\n') }, /byte-identical/);
  }
  // The tested 1f5153d tsconfig is a different application input: merging it into the candidate is refused.
  rejects({ [key]: rows.map(row => row.endsWith('\ttsconfig.json') ? `100644 blob ${profile.typeCheck.overlayBlob}\ttsconfig.json` : row).join('\n') }, /byte-identical/);
  rejects({ [key]: [...rows, `100644 blob ${'1'.repeat(40)}\t.env`].join('\n') }, /byte-identical/);
  rejects({ [key]: rows.map(row => row.endsWith('\tDockerfile') ? row.replace('100644', '100755') : row).join('\n') }, /byte-identical/);
  rejects({ [key]: rows.filter(row => !row.endsWith('\tdocs')).join('\n') }, /docs tree missing/);
});

test('extra, missing, deleted, renamed or re-typed files are rejected in all three registered comparisons', () => {
  const full = `diff --name-status --no-renames ${PRODUCTION} ${CANDIDATE}`;
  const rows = profile.files.map(row => row.join('\t'));
  for (const extra of ['A\tapp/api/health/route.ts', 'M\tlib/prisma.ts', 'A\tprisma/migrations/20991231000000_x/migration.sql', 'M\tDockerfile',
    'M\tpackage-lock.json', 'M\ttsconfig.json', 'M\t.github/workflows/v1-release-gate.yml', 'M\tdeployment/shared-host/compose.yml',
    'M\tscripts/start.js', 'A\t.env', 'D\tdocs/operations/MARKETCLAW_V1_RELEASE_STANDARD.md', 'A\tdocs/version-history/unreviewed.md',
    'A\tdocs/acceptance/marketclaw-handoff-20261203/workspaces/customer-loop-20261122/files/lib/extra.ts']) {
    rejects({ [full]: [...rows, extra].join('\n') }, /exact reviewed file set/);
  }
  rejects({ [full]: rows.slice(1).join('\n') }, /exact reviewed file set/);
  rejects({ [full]: rows.join('\n').replace(/^A\t/, 'M\t') }, /exact reviewed file set/);
  rejects({ [full]: rows.join('\n').replace('M\tdocs/version-history/INDEX.md', 'D\tdocs/version-history/INDEX.md') }, /exact reviewed file set/);
  rejects({ [full]: '' }, /exact reviewed file set/);
  const handoff = `diff --name-status --no-renames ${PRODUCTION} ${HANDOFF}`;
  const handoffRows = profile.handoffFiles.map(file => `A\t${file}`);
  for (const value of [handoffRows.slice(1).join('\n'), [...handoffRows, 'M\tpackage.json'].join('\n'), handoffRows.join('\n').replace(/^A/, 'M'), '']) {
    rejects({ [handoff]: value }, /handoff baseline must add exactly/);
  }
  const repair = `diff --name-status --no-renames ${HANDOFF} ${CANDIDATE}`;
  const repairRows = profile.repairDelta.map(row => row.join('\t'));
  for (const value of [repairRows.slice(1).join('\n'), [...repairRows, 'M\tapp/page.tsx'].join('\n'), '',
    [...repairRows, 'M\tdocs/acceptance/marketclaw-handoff-20261203/current-repair/readonly-1.sh'].join('\n')]) {
    rejects({ [repair]: value }, /only the registered repair files/);
  }
});

test('one changed blob anywhere in the handoff baseline or the candidate is rejected', () => {
  for (const [, file] of profile.files) rejects({}, /candidate content mismatch/, { [`${CANDIDATE}:${file}`]: '0'.repeat(40) });
  for (const file of profile.handoffFiles) rejects({}, /handoff baseline content mismatch/, { [`${HANDOFF}:${file}`]: '0'.repeat(40) });
});

test('dirty index, worktree or untracked files are rejected; the type-check overlay is tolerated only where requested', () => {
  for (const status of ['M tsconfig.json', `M ${profile.repair.script}`, 'M  package.json', '?? gate-policy.json', '?? handoff-candidate/',
    'M tsconfig.json\n?? x', 'D tsconfig.json', 'M next-env.d.ts']) {
    rejects({ 'status --porcelain=v1 --untracked-files=all': status }, /remain clean/);
  }
  withFixtureDigests(() => {
    const overlay = { 'status --porcelain=v1 --untracked-files=all': 'M tsconfig.json' };
    assert.equal(verifyWithGit(fixture(overlay), CANDIDATE, { typeOverlay: true }).status, 'PASS_SCOPE_ONLY');
    for (const status of ['M tsconfig.json\nM package.json', 'M package.json', '?? x', 'D tsconfig.json']) {
      assert.throws(() => verifyWithGit(fixture({ 'status --porcelain=v1 --untracked-files=all': status }), CANDIDATE, { typeOverlay: true }), /remain clean/);
    }
  });
});

test('policy run identity: only the two listed repositories, manual dispatch of the gate branch, and the checked-out workflow commit', () => {
  const POLICY_SHA = 'a'.repeat(40);
  const policyGit = (head = POLICY_SHA, status = '') => args => {
    const key = args.join(' ');
    if (key === 'rev-parse HEAD') return head;
    if (key === 'status --porcelain=v1 --untracked-files=no') return status;
    assert.fail(`unexpected policy Git operation: ${key}`);
  };
  const env = { GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: FORK, GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: POLICY_REF, GITHUB_SHA: POLICY_SHA, GITHUB_WORKFLOW_SHA: POLICY_SHA };
  assert.deepEqual(assertPolicyRun({}, policyGit('never-read')), { repository: 'LOCAL_NOT_CHECKED', role: 'LOCAL_NOT_CHECKED' });
  assert.deepEqual(assertPolicyRun(env, policyGit()), { repository: FORK, role: 'FORK_REHEARSAL', policySha: POLICY_SHA });
  assert.deepEqual(assertPolicyRun({ ...env, GITHUB_REPOSITORY: UPSTREAM }, policyGit()),
    { repository: UPSTREAM, role: 'UPSTREAM_REQUIRES_INDEPENDENT_MAINTAINER_REVIEW_OF_POLICY_SHA', policySha: POLICY_SHA });
  const { GITHUB_WORKFLOW_SHA, ...withoutWorkflowSha } = env;
  assert.equal(assertPolicyRun(withoutWorkflowSha, policyGit()).role, 'FORK_REHEARSAL');
  for (const repository of ['yfccccc/other', 'YFCCCCC/qiweimarket', 'someone/qiweimarket', `${UPSTREAM}.git`, `${FORK} `, '', undefined]) {
    assert.throws(() => assertPolicyRun({ ...env, GITHUB_REPOSITORY: repository }, policyGit()), /not registered/);
  }
  for (const event of ['pull_request', 'push', 'pull_request_target', 'schedule', '', undefined]) {
    assert.throws(() => assertPolicyRun({ ...env, GITHUB_EVENT_NAME: event }, policyGit()), /manual dispatch/);
  }
  for (const ref of ['refs/heads/main', 'refs/heads/codex/marketclaw-oom-livefix', 'refs/tags/codex/marketclaw-handoff-gate', `${POLICY_REF}-2`, 'refs/pull/121/merge', '', undefined]) {
    assert.throws(() => assertPolicyRun({ ...env, GITHUB_REF: ref }, policyGit()), /gate branch/);
  }
  for (const sha of ['', undefined, POLICY_SHA.slice(0, 12), POLICY_SHA.toUpperCase()]) {
    assert.throws(() => assertPolicyRun({ ...env, GITHUB_SHA: sha, GITHUB_WORKFLOW_SHA: sha }, policyGit()), /full SHA/);
  }
  assert.throws(() => assertPolicyRun(env, policyGit('b'.repeat(40))), /must be the workflow commit/);
  assert.throws(() => assertPolicyRun(env, policyGit(CANDIDATE)), /must be the workflow commit/);
  assert.throws(() => assertPolicyRun({ ...env, GITHUB_WORKFLOW_SHA: 'b'.repeat(40) }, policyGit()), /differs from the policy commit/);
  assert.throws(() => assertPolicyRun(env, policyGit(POLICY_SHA, ' M scripts/marketclaw-handoff-gate-scope.json')), /modified tracked files/);
});

test('type-check overlay source must be the explicitly fetched fixed ref with exactly the registered one-file change', () => {
  const sourceGit = (overrides = {}) => args => {
    const values = { [`rev-parse --verify ${OVERLAY_LOCAL_REF}^{commit}`]: OVERLAY_COMMIT, [`show -s --format=%P ${OVERLAY_COMMIT}`]: HANDOFF,
      [`diff --name-status --no-renames ${HANDOFF} ${OVERLAY_COMMIT}`]: 'M\ttsconfig.json', [`rev-parse ${OVERLAY_COMMIT}:tsconfig.json`]: profile.typeCheck.overlayBlob, ...overrides };
    const key = args.join(' ');
    assert.ok(Object.hasOwn(values, key), `unexpected Git operation: ${key}`);
    return values[key];
  };
  const verified = verifyOverlaySource(sourceGit());
  assert.equal(verified.typeCheckMode, profile.typeCheck.label);
  assert.equal(verified.typeOverlaySource, `${UPSTREAM} refs/pull/122/head ${OVERLAY_COMMIT}`);
  for (const [key, values, pattern] of [
    [`rev-parse --verify ${OVERLAY_LOCAL_REF}^{commit}`, [CANDIDATE, HANDOFF, '0'.repeat(40), ''], /explicitly fetched fixed ref/],
    [`show -s --format=%P ${OVERLAY_COMMIT}`, [PRODUCTION, CANDIDATE, `${HANDOFF} ${PRODUCTION}`, ''], /directly on the handoff baseline/],
    [`diff --name-status --no-renames ${HANDOFF} ${OVERLAY_COMMIT}`, ['', 'M\ttsconfig.json\nM\tpackage.json', 'M\ttsconfig.json\nA\tapp/x.ts', 'A\ttsconfig.json', 'M\tapp/page.tsx'], /only tsconfig\.json/],
    [`rev-parse ${OVERLAY_COMMIT}:tsconfig.json`, [profile.typeCheck.originalBlob, '0'.repeat(40)], /bytes mismatch/]
  ]) for (const value of values) assert.throws(() => verifyOverlaySource(sourceGit({ [key]: value })), pattern);
});

test('the repair regression must pass with exactly 102 tests and no skips', () => {
  const ok = n => `${'.'.repeat(n)}\n----------------------------------------------------------------------\nRan ${n} tests in 0.812s\n\nOK\n`;
  assert.deepEqual(assertRegressionOutput(0, ok(102)), { regressionTests: 102 });
  assert.throws(() => assertRegressionOutput(1, ok(102)), /regression failed/);
  for (const count of [0, 43, 101, 103]) assert.throws(() => assertRegressionOutput(0, ok(count)), /exactly the registered number/);
  assert.throws(() => assertRegressionOutput(0, ok(102).replace('\nOK\n', '\nOK (skipped=1)\n')), /plain OK/);
  assert.throws(() => assertRegressionOutput(0, ok(102).replace('\nOK\n', '\nOK (expected failures=1)\n')), /plain OK/);
  assert.throws(() => assertRegressionOutput(0, ok(102).replace('\nOK\n', '\nFAILED (failures=1)\n')), /plain OK/);
  assert.throws(() => assertRegressionOutput(0, 'OK\n'), /did not report a test count/);
  assert.throws(() => assertRegressionOutput(0, ''), /did not report a test count/);
});

test('type-check overlay is exactly the tested one-line exclusion and only it can be restored', () => {
  const original = execFileSync('git', ['show', `${PRODUCTION}:tsconfig.json`], { cwd: root, encoding: 'utf8' });
  assert.equal(blobId(original), profile.typeCheck.originalBlob);
  const overlay = typeOverlay(original);
  assert.equal(blobId(overlay), '342a1c1341912cbdc8fdee7b01fe9219f47f19a6', 'overlay bytes equal the tsconfig blob of the separately tested build-fix commit');
  assert.equal(profile.typeCheck.overlaySource.commit, OVERLAY_COMMIT);
  assert.deepEqual(overlay.split('\n').filter(line => !original.split('\n').includes(line)),
    ['    "node_modules",', '    "docs/acceptance/marketclaw-handoff-20261203/workspaces"']);
  assert.deepEqual(JSON.parse(overlay).compilerOptions, JSON.parse(original).compilerOptions);
  assert.deepEqual(JSON.parse(overlay).include, JSON.parse(original).include);
  for (const file of profile.typeCheck.archived) assert.ok(file.startsWith('docs/acceptance/marketclaw-handoff-20261203/workspaces/'));
  assert.throws(() => typeOverlay(overlay), /production file/);
  assert.throws(() => typeOverlay(original.replace('"strict": true', '"strict": false')), /production file/);

  assert.equal(restoredTsconfig(original, overlay), original);
  const withAuthMode = JSON.parse(overlay);
  withAuthMode.include.push('.next-auth-mode-acceptance/dev/types/**/*.ts');
  assert.equal(restoredTsconfig(original, JSON.stringify(withAuthMode, null, 2)), original);
  for (const change of [
    value => { value.compilerOptions.strict = false; },
    value => { value.compilerOptions.skipLibCheck = false; },
    value => { value.exclude.push('lib'); },
    value => { value.exclude = ['node_modules']; },
    value => { value.exclude = ['node_modules', 'docs']; },
    value => { value.exclude = ['node_modules', 'docs/acceptance/marketclaw-handoff-20261203']; },
    value => { value.exclude.reverse(); },
    value => { value.include.push('unapproved/**/*.ts'); },
    value => { value.include.shift(); },
    value => { value.include.push('.next-auth-mode-acceptance/dev/types/**/*.ts'); },
    value => { value.files = ['app/page.tsx']; },
    value => { delete value.compilerOptions.paths; }
  ]) {
    const value = structuredClone(withAuthMode); change(value);
    assert.throws(() => restoredTsconfig(original, JSON.stringify(value)), /only the exact reviewed type-check overlay/);
  }
  const authModeOnly = JSON.parse(original);
  authModeOnly.include.push('.next-auth-mode-acceptance/dev/types/**/*.ts');
  assert.throws(() => restoredTsconfig(original, JSON.stringify(authModeOnly)), /only the exact reviewed type-check overlay/);
  assert.throws(() => restoredTsconfig(original, '{'), /only the exact reviewed type-check overlay/);
});

// ---- real Git objects --------------------------------------------------------------------
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function scratchCandidate(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-gate-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const clone = path.join(directory, 'candidate');
  git(directory, 'clone', '--quiet', '--no-checkout', candidateRoot, clone);
  git(clone, 'update-ref', LOCAL_CANDIDATE_REF, CANDIDATE);
  git(clone, 'checkout', '--quiet', '--detach', CANDIDATE);
  return clone;
}
const hasCommit = (repository, sha) => spawnSync('git', ['cat-file', '-e', `${sha}^{commit}`], { cwd: repository }).status === 0;
const fetchScript = path.join(__dirname, 'marketclaw-handoff-gate-fetch.sh');
// A clean candidate-only checkout does not contain the PR 122 commit. It is then fetched from its fixed ref,
// exactly as the gate does; nothing depends on the object happening to be there.
function ensureOverlaySource(clone) {
  if (hasCommit(clone, OVERLAY_COMMIT)) return git(clone, 'update-ref', OVERLAY_LOCAL_REF, OVERLAY_COMMIT);
  const fetched = spawnSync(bash, [fetchScript, 'type-overlay-source', clone], { encoding: 'utf8' });
  assert.equal(fetched.status, 0, `PR 122 must be fetched from its fixed ref: ${fetched.stderr}`);
}
const cli = (args, env = {}) => spawnSync(process.execPath, [path.join(__dirname, 'marketclaw-handoff-gate-scope.js'), ...args],
  { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '', ...env } });

test('real registered candidate: exact scope, repair bytes and 102 regressions pass and leave the checkout clean', t => {
  const clone = scratchCandidate(t);
  const verified = cli([clone, CANDIDATE]);
  assert.equal(verified.status, 0, verified.stderr);
  assert.equal(JSON.parse(verified.stdout).status, 'PASS_SCOPE_ONLY');
  const regression = cli(['--regression', clone, CANDIDATE]);
  assert.equal(regression.status, 0, regression.stderr);
  assert.equal(JSON.parse(regression.stdout).regressionTests, 102);
  assert.equal(git(clone, 'status', '--porcelain=v1', '--untracked-files=all', '--ignored'), '');
  assert.equal(git(clone, 'diff', '--name-only', PRODUCTION, CANDIDATE, '--', ...scope.FIXED_INPUTS), '', 'no production input differs');
  assert.equal(git(clone, 'rev-parse', `${CANDIDATE}:app`), profile.rootEntries.app.split(' ')[2]);
  assert.equal(git(clone, 'rev-parse', `${PRODUCTION}^{tree}:Dockerfile`), profile.rootEntries.Dockerfile.split(' ')[2]);
  const policySha = git(root, 'rev-parse', 'HEAD');
  const run = { GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: FORK, GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: POLICY_REF, GITHUB_SHA: policySha, GITHUB_WORKFLOW_SHA: policySha };
  for (const [change, pattern] of [[{ GITHUB_REPOSITORY: 'someone/else' }, /not registered/], [{ GITHUB_REPOSITORY: '' }, /not registered/],
    [{ GITHUB_EVENT_NAME: 'pull_request' }, /manual dispatch/], [{ GITHUB_REF: 'refs/heads/main' }, /gate branch/],
    [{ GITHUB_SHA: CANDIDATE, GITHUB_WORKFLOW_SHA: CANDIDATE }, /must be the workflow commit/], [{ GITHUB_SHA: '' }, /full SHA/]]) {
    const refused = cli([clone, CANDIDATE], { ...run, ...change });
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, pattern);
  }
  // With the real policy checkout: both listed repositories pass when the policy files are the committed ones, and only then.
  const policyClean = git(root, 'status', '--porcelain=v1', '--untracked-files=no') === '';
  for (const [repository, role] of [[FORK, 'FORK_REHEARSAL'], [UPSTREAM, 'UPSTREAM_REQUIRES_INDEPENDENT_MAINTAINER_REVIEW_OF_POLICY_SHA']]) {
    const result = cli([clone, CANDIDATE], { ...run, GITHUB_REPOSITORY: repository });
    if (policyClean) assert.deepEqual(JSON.parse(result.stdout).policyRun, { repository, role, policySha }, result.stderr);
    else assert.match(result.stderr, /modified tracked files/);
  }
});

test('real checkout negatives: edits, new commits, moved source ref and unrelated changes are all refused', t => {
  const clone = scratchCandidate(t);
  const script = path.join(clone, profile.repair.script);
  const bytes = fs.readFileSync(script);
  fs.appendFileSync(script, '\n');
  assert.match(cli([clone, CANDIDATE]).stderr, /remain clean/);
  assert.match(cli(['--regression', clone, CANDIDATE]).stderr, /remain clean/);
  fs.writeFileSync(script, bytes);
  fs.writeFileSync(path.join(clone, 'app', '__unreviewed__.ts'), 'export {};\n');
  assert.match(cli([clone, CANDIDATE]).stderr, /remain clean/);
  fs.rmSync(path.join(clone, 'app', '__unreviewed__.ts'));
  assert.equal(cli([clone, CANDIDATE]).status, 0);

  git(clone, '-c', 'user.name=gate-test', '-c', 'user.email=gate-test@example.invalid', 'commit', '--quiet', '--allow-empty', '-m', 'unreviewed child');
  const child = git(clone, 'rev-parse', 'HEAD');
  assert.match(cli([clone, child]).stderr, /exact approved SHA/);
  assert.match(cli([clone, CANDIDATE]).stderr, /HEAD mismatch/);
  git(clone, 'checkout', '--quiet', '--detach', CANDIDATE);

  git(clone, 'update-ref', LOCAL_CANDIDATE_REF, child);
  assert.match(cli([clone, CANDIDATE]).stderr, /registered source ref/);
  git(clone, 'update-ref', '-d', LOCAL_CANDIDATE_REF);
  assert.notEqual(cli([clone, CANDIDATE]).status, 0, 'a candidate that was not fetched explicitly from the fixed ref is refused');
  // A branch of the same name, or any other ref at the candidate, is not the registered source.
  git(clone, 'update-ref', 'refs/remotes/origin/codex/marketclaw-oom-livefix', CANDIDATE);
  git(clone, 'update-ref', 'refs/heads/codex/marketclaw-oom-livefix', CANDIDATE);
  assert.notEqual(cli([clone, CANDIDATE]).status, 0, 'a branch name alone never satisfies the source check');
  git(clone, 'update-ref', LOCAL_CANDIDATE_REF, CANDIDATE);
  assert.equal(cli([clone, CANDIDATE]).status, 0);

  for (const earlier of [HANDOFF, ...SUPERSEDED]) {
    git(clone, 'checkout', '--quiet', '--detach', earlier);
    assert.match(cli([clone, earlier]).stderr, /exact approved SHA/);
    assert.match(cli([clone, CANDIDATE]).stderr, /HEAD mismatch/);
  }
});

test('real checkout: overlay is written once, verified, and restored to the production bytes; anything else blocks the restore', t => {
  const clone = scratchCandidate(t);
  const tsconfig = path.join(clone, 'tsconfig.json');
  const original = fs.readFileSync(tsconfig, 'utf8');
  const native = cli(['--native-build-input', clone, CANDIDATE]);
  assert.equal(JSON.parse(native.stdout).imageBuildInput, 'NATIVE_CANDIDATE_TSCONFIG_PRODUCTION_BYTES', native.stderr);
  // Without the explicitly fetched PR 122 ref, or with that ref anywhere else, nothing is written.
  assert.match(cli(['--exclude-archived-types', clone, CANDIDATE]).stderr, /Needed a single revision|explicitly fetched fixed ref|unknown revision/);
  git(clone, 'update-ref', OVERLAY_LOCAL_REF, HANDOFF);
  assert.match(cli(['--exclude-archived-types', clone, CANDIDATE]).stderr, /explicitly fetched fixed ref/);
  git(clone, 'update-ref', '-d', OVERLAY_LOCAL_REF);
  assert.equal(fs.readFileSync(tsconfig, 'utf8'), original);
  ensureOverlaySource(clone);
  assert.equal(git(clone, 'rev-parse', `${OVERLAY_COMMIT}:tsconfig.json`), profile.typeCheck.overlayBlob, 'the registered overlay bytes are the PR 122 file itself');
  const applied = cli(['--exclude-archived-types', clone, CANDIDATE]);
  assert.equal(applied.status, 0, applied.stderr);
  const appliedResult = JSON.parse(applied.stdout);
  assert.equal(appliedResult.typeCheckExcluded, 5);
  assert.equal(appliedResult.typeCheckMode, 'ADDITIONAL_VALIDATION_WITH_PR122_TSCONFIG_BYTES_NOT_THE_NATIVE_CANDIDATE_TYPECHECK_OR_BUILD');
  assert.equal(appliedResult.nativeTypecheckAndBuild, 'NOT_RUN_IN_THIS_JOB');
  assert.match(cli(['--native-build-input', clone, CANDIDATE]).stderr, /remain clean/, 'the image-build record never accepts the overlay');
  assert.equal(git(clone, 'hash-object', 'tsconfig.json'), profile.typeCheck.overlayBlob);
  assert.equal(git(clone, 'status', '--porcelain=v1', '--untracked-files=all'), 'M tsconfig.json');
  assert.match(cli([clone, CANDIDATE]).stderr, /remain clean/, 'the strict final check never accepts the overlay');
  assert.match(cli(['--exclude-archived-types', clone, CANDIDATE]).stderr, /remain clean/, 'the overlay cannot be stacked');

  const value = JSON.parse(fs.readFileSync(tsconfig, 'utf8'));
  value.compilerOptions.strict = false;
  fs.writeFileSync(tsconfig, JSON.stringify(value, null, 2));
  assert.match(cli(['--restore-types', clone, CANDIDATE]).stderr, /only the exact reviewed type-check overlay/);
  assert.notEqual(fs.readFileSync(tsconfig, 'utf8'), original, 'a refused restore writes nothing');

  value.compilerOptions.strict = true;
  value.include.push('.next-auth-mode-acceptance/dev/types/**/*.ts');
  fs.writeFileSync(tsconfig, JSON.stringify(value, null, 2));
  fs.writeFileSync(path.join(clone, 'next-env.d.ts'), `${fs.readFileSync(path.join(clone, 'next-env.d.ts'), 'utf8')}// drift\n`);
  assert.match(cli(['--restore-types', clone, CANDIDATE]).stderr, /remain clean/, 'another modified file blocks the restore');
  git(clone, 'checkout', '--quiet', '--', 'next-env.d.ts');
  const restored = cli(['--restore-types', clone, CANDIDATE]);
  assert.equal(restored.status, 0, restored.stderr);
  assert.deepEqual([JSON.parse(restored.stdout).imageBuildInput, JSON.parse(restored.stdout).tsconfigBlob],
    ['NATIVE_CANDIDATE_TSCONFIG_PRODUCTION_BYTES', profile.typeCheck.originalBlob]);
  assert.equal(fs.readFileSync(tsconfig, 'utf8'), original);
  assert.equal(git(clone, 'status', '--porcelain=v1', '--untracked-files=all'), '');
  assert.equal(cli(['--restore-types', clone, CANDIDATE]).status, 0, 'restore is a no-op on a clean checkout');
  assert.equal(cli([clone, CANDIDATE]).status, 0);
});

// ---- policy adapters ---------------------------------------------------------------------
const rc8 = fs.readFileSync(path.join(__dirname, 'rc8-shared-host-gate.js'), 'utf8').replace(/\r\n/g, '\n');
test('RC8 enters handoff mode only after the version and the exact scope validate, and never mixes modes', () => {
  const prefix = rc8.split('const { transform, inlineFor, NAMED, EXPECTED_LOCATIONS }')[0] + '\nconst p0Scope = null;\n[isHandoffMaintenanceMode, isOAuthDiagnosticsMode];';
  const localRequire = createRequire(path.join(__dirname, 'rc8-shared-host-gate.js'));
  const run = (args, override) => vm.runInNewContext(prefix, { __dirname, process: { argv: ['node', 'rc8', ...args] },
    require: name => name === './marketclaw-handoff-gate-scope' && override ? override : localRequire(name) });
  const pass = { profile, verifyCandidate: () => withFixtureDigests(() => verifyWithGit(fixture(), CANDIDATE)) };
  assert.deepEqual([...run(['--handoff-candidate-root', candidateRoot], pass)], [true, false]);
  assert.deepEqual([...run([])], [false, false]);
  assert.deepEqual([...run(['--scope-version', 'v1.4.40-yuanpei-current-reply-test'])], [false, false]);
  assert.throws(() => run(['--handoff-candidate-root', candidateRoot], { ...pass, profile: { ...profile, version: 'v1.4.40-oauth-diagnostics-independent' } }));
  assert.throws(() => run(['--handoff-candidate-root']), /invalid scope arguments/);
  assert.throws(() => run(['--handoff-candidate-root', candidateRoot, 'extra']), /invalid scope arguments/);
  for (const overrides of [{ 'rev-parse HEAD': HANDOFF }, { [`rev-parse --verify ${SOURCE_REF}`]: HANDOFF },
    { [`diff --name-status --no-renames ${PRODUCTION} ${CANDIDATE}`]: '' }, { 'status --porcelain=v1 --untracked-files=all': 'M tsconfig.json' }]) {
    assert.throws(() => run(['--handoff-candidate-root', candidateRoot],
      { ...pass, verifyCandidate: () => withFixtureDigests(() => verifyWithGit(fixture(overrides), CANDIDATE)) }), { code: 'ERR_ASSERTION' });
  }
  assert.equal((rc8.match(/if \(!p0Scope && !isOAuthDiagnosticsMode && !isHandoffMaintenanceMode\)/g) || []).length, 3, 'only the three historical file-set comparisons are replaced');
  assert.equal((rc8.match(/isHandoffMaintenanceMode/g) || []).length, 5, 'handoff mode skips nothing else in RC8');
});

test('both policy adapters refuse the gate checkout itself before dependencies or Docker', () => {
  for (const script of ['rc8-shared-host-gate.js', 'security-patch-contract.test.js']) {
    const result = spawnSync(process.execPath, [path.join(__dirname, script), '--handoff-candidate-root', root], { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '' } });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /candidate checkout HEAD mismatch|registered source ref/);
  }
  const contract = fs.readFileSync(path.join(__dirname, 'security-patch-contract.test.js'), 'utf8');
  assert.match(contract, /if \(independentScope\) \{\n\s+assert\.deepEqual\(pkg, previousPackage,[^\n]*\n\s+assert\.deepEqual\(lock, previousLock,/,
    'the handoff candidate must keep the production manifest and dependency lock');
});

// ---- workflows ---------------------------------------------------------------------------
function jobSection(source, job) { return source.split(`  ${job}:\n`)[1].split(/\n  [\w-]+:\n/)[0]; }
function jobExpression(source, job, key) {
  const value = jobSection(source, job).split('\n').find(line => line.trimStart().startsWith(`${key}: `)).trim().slice(key.length + 2);
  return value.startsWith('${{') ? value.slice(3, -2).trim() : JSON.stringify(value);
}
const evaluate = (expression, context) => vm.runInNewContext(expression, context);
function context(event, ref, sha, { head = 'codex/other', fork = false, number = 123, repository = 'yfccccc/qiweimarket' } = {}) {
  return { github: { event_name: event, ref, sha: profile.workflowBase, repository, head_ref: head,
    event: { pull_request: { number, head: { sha: '1'.repeat(40), repo: { full_name: fork ? 'fork/repo' : repository } } } } },
    inputs: { candidate_sha: sha, temporary_self_hosted: false } };
}
const HANDOFF_REF = 'refs/heads/codex/marketclaw-handoff-gate';
const OAUTH_REF = 'refs/heads/codex/oauth-diagnostics-gate-5ed1512';
const OAUTH_SHAS = ['5ed1512c2fe0cfa9b318f7a49d902ca52fe6f7f2', 'd0b58ec66a2d091de3b056bdc177f387fef621b6'];

test('dispatch guard: only the gate branch, the exact candidate and the two listed policy repositories pass; OAuth dispatch is unchanged', () => {
  const guard = gate.split('      - name: Validate explicit candidate binding before checkout\n')[1].split('      - name: Checkout independent gate policy\n')[0]
    .split('        run: |\n')[1].split('\n').map(line => line.slice(10)).join('\n');
  assert.ok(gate.indexOf('Validate explicit candidate binding') < gate.indexOf('uses: actions/checkout'));
  assert.equal(spawnSync(bash, ['-n', '-c', guard]).status, 0);
  for (const ref of [HANDOFF_REF, OAUTH_REF, 'refs/heads/main', 'refs/heads/codex/marketclaw-oom-livefix', 'refs/heads/codex/marketclaw-recovery-20261203',
    'refs/heads/codex/marketclaw-handoff-build-fix', 'refs/heads/codex/marketclaw-handoff-gate-2', 'refs/tags/codex/marketclaw-handoff-gate', 'refs/heads/other']) {
    for (const sha of [CANDIDATE, HANDOFF, PRODUCTION, ...SUPERSEDED, ...OAUTH_SHAS, profile.workflowBase, CANDIDATE.slice(0, 12), '']) {
      for (const repository of ['yfccccc/qiweimarket', 'yinuocheng123-cloud/qiweimarket', 'someone/qiweimarket']) {
        const ctx = context('workflow_dispatch', ref, sha, { repository });
        assert.equal(evaluate(jobExpression(gate, 'release-gate', 'if'), ctx), true, 'every dispatch must reach the guard');
        assert.equal(evaluate(jobExpression(gate, 'customer-operations-candidate', 'if'), ctx), false, 'no secondary dispatch path');
        const candidate = evaluate(jobExpression(gate, 'release-gate', 'GATE_CANDIDATE_SHA'), ctx);
        assert.equal(candidate, sha, 'an empty input never falls back to github.sha');
        const handoffFlag = evaluate(jobExpression(gate, 'release-gate', 'GATE_HANDOFF'), ctx);
        const independentFlag = evaluate(jobExpression(gate, 'release-gate', 'GATE_INDEPENDENT'), ctx);
        assert.equal(handoffFlag, ref === HANDOFF_REF);
        assert.equal(independentFlag, ref === OAUTH_REF);
        const result = spawnSync(bash, ['-c', guard], { encoding: 'utf8', env: { ...process.env, GATE_CANDIDATE_SHA: candidate, GATE_WORKFLOW_SHA: profile.workflowBase,
          GATE_INDEPENDENT: String(independentFlag), GATE_HANDOFF: String(handoffFlag), DISPATCH_EVENT: 'workflow_dispatch', DISPATCH_REF: ref,
          DISPATCH_REPOSITORY: repository, SELF_HOSTED_REQUESTED: 'false' } });
        assert.ifError(result.error);
        const expected = (ref === HANDOFF_REF && sha === CANDIDATE && [FORK, UPSTREAM].includes(repository)) || (ref === OAUTH_REF && OAUTH_SHAS.includes(sha));
        assert.equal(result.status === 0, expected, `${ref} / ${sha || 'EMPTY'} / ${repository}`);
      }
    }
  }
  const env = { ...process.env, GATE_CANDIDATE_SHA: CANDIDATE, GATE_WORKFLOW_SHA: profile.workflowBase, GATE_INDEPENDENT: 'false', GATE_HANDOFF: 'true',
    DISPATCH_EVENT: 'workflow_dispatch', DISPATCH_REF: HANDOFF_REF, DISPATCH_REPOSITORY: 'yfccccc/qiweimarket', SELF_HOSTED_REQUESTED: 'false' };
  assert.equal(spawnSync(bash, ['-c', guard], { env }).status, 0);
  assert.equal(spawnSync(bash, ['-c', guard], { env: { ...env, DISPATCH_REPOSITORY: UPSTREAM } }).status, 0);
  for (const change of [{ GATE_WORKFLOW_SHA: '' }, { GATE_CANDIDATE_SHA: '' }, { GATE_WORKFLOW_SHA: 'main' }, { SELF_HOSTED_REQUESTED: 'true' }, { GATE_HANDOFF: 'false' }, { GATE_HANDOFF: '' },
    { GATE_INDEPENDENT: 'true' }, { DISPATCH_REPOSITORY: '' }, { DISPATCH_REPOSITORY: `${UPSTREAM}-fork` }, { DISPATCH_REPOSITORY: 'yfccccc/other' },
    { GATE_CANDIDATE_SHA: `${CANDIDATE} ` }, { GATE_CANDIDATE_SHA: CANDIDATE.toUpperCase() }]) {
    assert.notEqual(spawnSync(bash, ['-c', guard], { env: { ...env, ...change } }).status, 0, JSON.stringify(change));
  }
  // Fail closed without relying on "set -e": bash 3.2 does not stop on a failing [[ ]], so every check carries its own exit.
  const unchecked = guard.split('\n').map(line => line.trim()).filter(line => /^(?:\[\[|test |\{ test )/.test(line) && !/\|\| (?:exit 1|\{ echo '::error::[^']+'; exit 1; \})$/.test(line));
  assert.deepEqual(unchecked, ['test "$GATE_INDEPENDENT" = true', 'test "${GATE_HANDOFF:-}" != true', 'test "$SELF_HOSTED_REQUESTED" != true'],
    'only the three earlier plain test lines (which do stop under set -e on every bash) are left as they were');
  const emptyWorkflowSha = { ...env, GATE_INDEPENDENT: 'true', GATE_HANDOFF: 'false', DISPATCH_REF: OAUTH_REF, GATE_CANDIDATE_SHA: OAUTH_SHAS[0], GATE_WORKFLOW_SHA: '' };
  assert.notEqual(spawnSync(bash, ['-c', guard], { env: emptyWorkflowSha }).status, 0, 'the OAuth dispatch also refuses an empty workflow SHA');
  assert.equal(spawnSync(bash, ['-c', guard], { env: { ...emptyWorkflowSha, GATE_WORKFLOW_SHA: profile.workflowBase } }).status, 0, 'the earlier OAuth positive case still passes');
  // The same guard with errexit switched off behaves like bash 3.2 for [[ ]]: the explicit exits alone must refuse.
  const withoutErrexit = guard.replace('set -euo pipefail', 'set -uo pipefail');
  assert.notEqual(withoutErrexit, guard);
  for (const change of [{ GATE_WORKFLOW_SHA: '' }, { GATE_CANDIDATE_SHA: '' }, { GATE_CANDIDATE_SHA: CANDIDATE.slice(0, 12) }]) {
    assert.notEqual(spawnSync(bash, ['-c', withoutErrexit], { env: { ...env, ...change } }).status, 0, `explicit exit: ${JSON.stringify(change)}`);
    assert.notEqual(spawnSync(bash, ['-c', withoutErrexit], { env: { ...emptyWorkflowSha, GATE_WORKFLOW_SHA: profile.workflowBase, ...change } }).status, 0, `explicit exit (OAuth): ${JSON.stringify(change)}`);
  }
  const withoutNewVariables = { ...env, GATE_INDEPENDENT: 'true', DISPATCH_REF: OAUTH_REF, GATE_CANDIDATE_SHA: OAUTH_SHAS[1] };
  delete withoutNewVariables.GATE_HANDOFF; delete withoutNewVariables.DISPATCH_REPOSITORY;
  assert.equal(spawnSync(bash, ['-c', guard], { env: withoutNewVariables }).status, 0, 'the earlier OAuth dispatch needs none of the new variables');
});

test('pull requests and every earlier branch select exactly what they selected before', () => {
  const before = previous('.github/workflows/v1-release-gate.yml');
  assert.equal(gate.split('  pull_request:')[1].split('  workflow_dispatch:')[0], before.split('  pull_request:')[1].split('  workflow_dispatch:')[0]);
  const heads = ['codex/customer-operations-export-v1', 'codex/oauth-diagnostics-gate-5ed1512', 'codex/yuanpei-v4-gate-846565f', 'codex/customer-operations-loop-20261122',
    'codex/customer-batch-handover-v1', 'codex/conversation-write-authorization', 'codex/unified-customer-release-v1432', 'codex/marketclaw-handoff-gate',
    'codex/marketclaw-oom-livefix', 'codex/owner-handoff-20261203', 'codex/other'];
  const contexts = [];
  for (const head of heads) for (const fork of [false, true]) for (const number of [115, 123]) contexts.push(context('pull_request', `refs/pull/${number}/merge`, '', { head, fork, number }));
  for (const ref of [OAUTH_REF, 'refs/heads/main', 'refs/heads/codex/yuanpei-v4-gate-846565f', 'refs/heads/codex/customer-operations-loop-20261122',
    'refs/heads/codex/unified-customer-release-v1432', 'refs/heads/codex/customer-operations-export-v1', 'refs/heads/other']) {
    contexts.push(context('workflow_dispatch', ref, OAUTH_SHAS[0]));
  }
  for (const ctx of contexts) {
    for (const job of ['release-gate', 'customer-operations-candidate']) for (const key of ['if', 'runs-on', 'GATE_CANDIDATE_SHA']) {
      assert.equal(evaluate(jobExpression(gate, job, key), ctx), evaluate(jobExpression(before, job, key), ctx), `${job}/${key}/${ctx.github.head_ref}/${ctx.github.ref}`);
    }
    for (const key of ['GATE_RELEASE_TAG', 'GATE_INDEPENDENT']) {
      assert.equal(evaluate(jobExpression(gate, 'release-gate', key), ctx), evaluate(jobExpression(before, 'release-gate', key), ctx), `${key}/${ctx.github.ref}`);
    }
    assert.equal(evaluate(jobExpression(gate, 'release-gate', 'GATE_HANDOFF'), ctx), false);
  }
  const handoff = context('workflow_dispatch', HANDOFF_REF, CANDIDATE);
  assert.equal(evaluate(jobExpression(gate, 'release-gate', 'GATE_RELEASE_TAG'), handoff), profile.version);
  assert.equal(evaluate(jobExpression(gate, 'release-gate', 'GATE_INDEPENDENT'), handoff), false);
  assert.equal(evaluate(jobExpression(gate, 'release-gate', 'runs-on'), handoff), 'ubuntu-latest');
});

const lines = text => text.split('\n');
function addedLines(now, before) {
  // Earlier lines must appear in the new text in the same order; whatever is not matched is reported.
  const current = lines(now);
  const used = new Set();
  const missing = [];
  let position = 0;
  for (const line of lines(before)) {
    const found = current.indexOf(line, position);
    if (found === -1) missing.push(line); else { used.add(found); position = found + 1; }
  }
  return { added: current.filter((_, index) => !used.has(index)), missing };
}

test('release gate keeps every earlier step in order; the handoff path only adds policy steps around them', () => {
  const before = previous('.github/workflows/v1-release-gate.yml');
  const changed = [
    ["        if: env.GATE_INDEPENDENT == 'true'", "        if: env.GATE_INDEPENDENT == 'true' || env.GATE_HANDOFF == 'true'"],
    ["        if: env.GATE_INDEPENDENT != 'true'", "        if: env.GATE_INDEPENDENT != 'true' && env.GATE_HANDOFF != 'true'"],
    ["        if: env.GATE_RELEASE_TAG == 'v1.4.40-yuanpei-current-reply-test' || env.GATE_INDEPENDENT == 'true'",
      "        if: env.GATE_RELEASE_TAG == 'v1.4.40-yuanpei-current-reply-test' || env.GATE_INDEPENDENT == 'true' || env.GATE_HANDOFF == 'true'"]
  ];
  // Undo the reviewed one-line edits, then every earlier line must still be present, in order.
  let normalised = gate.replace(/      GATE_RELEASE_TAG: \$\{\{ \(github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/codex\/marketclaw-handoff-gate'\) && 'v1\.4\.40-marketclaw-handoff-maintenance' \|\| /, '      GATE_RELEASE_TAG: ${{ ');
  assert.notEqual(normalised, gate);
  for (const [was, is] of changed) {
    assert.ok(normalised.includes(is) && !before.includes(is), is);
    normalised = normalised.replace(is, was);
  }
  for (const variable of ['GATE_CANDIDATE_SHA', 'GATE_WORKFLOW_SHA']) {
    const was = `          [[ "$${variable}" =~ ^[0-9a-f]{40}$ ]]\n`;
    const is = was.replace(']]\n', ']] || exit 1\n');
    assert.ok(before.includes(was) && gate.includes(is) && !gate.includes(was), `explicit exit for ${variable}`);
    normalised = normalised.replace(is, was);
  }
  const guardWas = before.split('          if [ "$DISPATCH_EVENT" = workflow_dispatch ]; then\n')[1].split('          fi\n')[0];
  const guardNow = normalised.split('            else\n')[1].split('            fi\n')[0];
  assert.deepEqual(lines(guardNow).filter(Boolean).map(line => line.slice(2)).filter(line => !line.includes('SELF_HOSTED') && !line.includes('GATE_HANDOFF')),
    lines(guardWas).filter(Boolean).filter(line => !line.includes('SELF_HOSTED')), 'the OAuth dispatch rules are byte-identical, only nested one level');
  const { added, missing } = addedLines(normalised, before);
  assert.deepEqual(missing.map(line => line.trim()), [
    'test "$DISPATCH_REF" = refs/heads/codex/oauth-diagnostics-gate-5ed1512 || { echo \'::error::Manual dispatch requires the independent OAuth gate branch\'; exit 1; }',
    '{ test "$GATE_CANDIDATE_SHA" = 5ed1512c2fe0cfa9b318f7a49d902ca52fe6f7f2 || test "$GATE_CANDIDATE_SHA" = d0b58ec66a2d091de3b056bdc177f387fef621b6; } || { echo \'::error::Manual dispatch requires an exact registered OAuth candidate SHA\'; exit 1; }',
    'test "$GATE_INDEPENDENT" = true'], 'only the three re-indented OAuth guard lines moved');
  for (const line of added) assert.ok(!/^\s+- run: /.test(line), `no unconditional command may be added: ${line}`);
  const steps = normalised.split('\n      - ').slice(1).filter(step => step.includes('GATE_HANDOFF') || step.includes('marketclaw-handoff'));
  for (const step of steps.filter(step => step.startsWith('name: ') && step.includes('marketclaw-handoff-gate-scope') || step.includes('--handoff-candidate-root'))) {
    assert.match(step, /\n        if: env\.GATE_HANDOFF == 'true'\n/, 'every handoff policy step is gated on the handoff flag');
  }
  assert.equal((gate.match(/persist-credentials: false/g) || []).length, 3);
  assert.equal((gate.match(/uses: actions\/checkout@v6/g) || []).length, (before.match(/uses: actions\/checkout@v6/g) || []).length);
  assert.doesNotMatch(gate, /contents: write|packages: write|docker push|gh workflow run|continue-on-error/);
  assert.match(gate, /permissions:\n  contents: read\n/);
  const order = ['name: Checkout independent gate policy', 'Fetch the immutable handoff candidate explicitly from its fixed repository, ref and SHA',
    'Checkout exact candidate without injecting gate policy', 'Verify handoff policy identity, the exact same-image candidate and its repair regressions',
    '- run: npm ci', 'RC8 checks with policy-owned exact handoff scope',
    'BEGIN additional validation with the PR 122 tsconfig bytes (type check and build below are not the native candidate ones)',
    '- run: npx next typegen', '- run: npx tsc --noEmit', '- run: npm run test:auth-mode', '- run: npm run build', 'name: Verify built candidate ID',
    'END additional validation; restore the production tsconfig bytes before the image build', '- run: docker build',
    'Record the image build separately (untouched candidate with the production tsconfig bytes)', 'Verify RC11 shared Compose auth and existing-database integration',
    'Confirm the fixed handoff candidate and production inputs remain unchanged'];
  order.reduce((position, marker) => { const next = gate.indexOf(marker, position); assert.ok(next > position, `out of order: ${marker}`); return next; }, 0);
  assert.ok(gate.indexOf('RC8 checks with policy-owned exact handoff scope') < gate.indexOf('BEGIN additional validation'), 'RC8 sees the untouched candidate');
  const stepNamed = name => { const found = gate.split('\n      - ').filter(step => step.startsWith(`name: ${name}`)); assert.equal(found.length, 1, name); return found[0]; };
  const commandsOf = step => step.split('        run: |\n')[1].split('\n').map(line => line.slice(10)).filter(Boolean);
  // The candidate is never taken from the running repository in handoff mode: the shared checkout is skipped and the fixed source is fetched.
  assert.match(stepNamed('Checkout exact candidate without injecting gate policy'), /^[^\n]+\n        if: env\.GATE_HANDOFF != 'true'\n        uses: actions\/checkout@v6\n        with:\n          ref: \$\{\{ env\.GATE_CANDIDATE_SHA \}\}\n          path: candidate\n          fetch-depth: 0\n          persist-credentials: false$/);
  const fetchStep = stepNamed('Fetch the immutable handoff candidate explicitly');
  assert.match(fetchStep, /\n        if: env\.GATE_HANDOFF == 'true'\n        working-directory: \$\{\{ github\.workspace \}\}\n        shell: bash\n/);
  assert.deepEqual(commandsOf(fetchStep), ['set -euo pipefail', 'bash gate-policy/scripts/marketclaw-handoff-gate-fetch.sh beside "$PWD/gate-policy" "$PWD/candidate" || exit 1']);
  // The overlay type check and build are labelled as additional; the image build is recorded on its own.
  const begin = stepNamed('BEGIN additional validation');
  assert.deepEqual(commandsOf(begin).slice(0, 3), ['set -euo pipefail', 'bash ../gate-policy/scripts/marketclaw-handoff-gate-fetch.sh type-overlay-source "$PWD" || exit 1',
    'node ../gate-policy/scripts/marketclaw-handoff-gate-scope.js --exclude-archived-types "$PWD" "$GATE_CANDIDATE_SHA" || exit 1']);
  assert.match(begin, /ADDITIONAL validation only[\s\S]+NOT the native type check or build of the candidate[\s\S]+expected to fail[\s\S]+>> "\$GITHUB_STEP_SUMMARY"/);
  const record = stepNamed('Record the image build separately');
  assert.deepEqual(commandsOf(record).slice(0, 4), ['set -euo pipefail', 'node ../gate-policy/scripts/marketclaw-handoff-gate-scope.js --native-build-input "$PWD" "$GATE_CANDIDATE_SHA" || exit 1',
    "image_id=$(docker image inspect \"marketclaw-v1:${{ env.GATE_CANDIDATE_SHA }}\" --format '{{.Id}}') || exit 1", 'test -n "$image_id" || exit 1']);
  assert.match(record, /restored to the production bytes[\s\S]+nothing is pushed or deployed/);
  for (const step of [fetchStep, begin, record, stepNamed('END additional validation')]) assert.match(step, /\n        if: env\.GATE_HANDOFF == 'true'\n/);
  assert.doesNotMatch(gate.split('BEGIN additional validation')[1].split('END additional validation')[0], /docker build/, 'no image is built under the overlay');
  assert.doesNotMatch(gate, /native (?:type ?check|build) (?:passed|ok)/i);
  for (const line of lines(gate).filter(l => /MARKETCLAW_BUILD_COMMIT:|--build-arg MARKETCLAW_BUILD_COMMIT|MARKETCLAW_IMAGE=marketclaw-v1:|image_id=/.test(l))) {
    assert.ok(line.includes('env.GATE_CANDIDATE_SHA') && !line.includes('GATE_WORKFLOW_SHA'), line);
  }
  assert.match(gate, /git -C \.\.\/gate-policy merge-base --is-ancestor 45d3cd7dc0e59e42dc6fcaf2b072e8d36fc8fb4f "\$GATE_WORKFLOW_SHA"/);
});

const SWITCH = `      - name: Replace the policy checkout with the exact handoff candidate (fixed repository, ref and SHA)
        if: env.HANDOFF_GATE == 'true'
        shell: bash
        run: |
          set -euo pipefail
          cp scripts/marketclaw-handoff-gate-fetch.sh "$RUNNER_TEMP/marketclaw-handoff-gate-fetch.sh" || exit 1
          bash "$RUNNER_TEMP/marketclaw-handoff-gate-fetch.sh" in-place "$PWD" || exit 1
          test "$(git rev-parse HEAD)" = "$HANDOFF_CANDIDATE_SHA" || exit 1
`;
const expression = value => value.startsWith('${{') ? value.slice(3, -2).trim() : value;
const ciBefore = () => previous('.github/workflows/v1-ci.yml');
const ciJobs = source => [...source.matchAll(/^  ([\w-]+):\n    name: /gm)].map(match => match[1]);
const ciCases = () => [context('workflow_dispatch', HANDOFF_REF, ''), context('workflow_dispatch', HANDOFF_REF, '', { repository: UPSTREAM }),
  context('workflow_dispatch', OAUTH_REF, ''), context('workflow_dispatch', 'refs/heads/main', ''),
  context('workflow_dispatch', 'refs/heads/codex/customer-operations-export-v1', ''), context('workflow_dispatch', 'refs/heads/codex/marketclaw-oom-livefix', ''),
  context('workflow_dispatch', 'refs/heads/codex/yuanpei-v4-gate-846565f', ''), context('workflow_dispatch', 'refs/tags/codex/marketclaw-handoff-gate', ''),
  context('pull_request', 'refs/pull/123/merge', '', { head: 'codex/marketclaw-handoff-gate' }), context('pull_request', 'refs/pull/123/merge', '', { head: 'codex/customer-operations-export-v1' }),
  context('pull_request', 'refs/pull/121/merge', '', { head: 'codex/marketclaw-oom-livefix', number: 121 }),
  context('pull_request', 'refs/pull/115/merge', '', { head: 'codex/customer-operations-loop-20261122', number: 115 })];
const isHandoffDispatch = ctx => ctx.github.event_name === 'workflow_dispatch' && ctx.github.ref === HANDOFF_REF;

test('CI: on the gate dispatch all nine jobs validate the exact candidate; every earlier ref keeps every job as it was', () => {
  const before = ciBefore();
  const names = ciJobs(before);
  assert.equal(names.length, 9);
  assert.deepEqual(ciJobs(ci), names);
  // Workflow header: only the two handoff variables (and their comment) are added.
  const header = ci.split('jobs:\n')[0];
  const addedHeader = addedLines(header, before.split('jobs:\n')[0]);
  assert.deepEqual(addedHeader.missing, []);
  assert.deepEqual(addedHeader.added.map(line => line.trim()), [
    '# Manual dispatch of the handoff gate branch only: every job below then validates the fixed candidate, not the policy commit.',
    "HANDOFF_GATE: ${{ github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/codex/marketclaw-handoff-gate' }}",
    `HANDOFF_CANDIDATE_SHA: ${CANDIDATE}`]);
  const flag = expression(header.split('\n').find(line => line.startsWith('  HANDOFF_GATE: ')).slice('  HANDOFF_GATE: '.length));
  for (const ctx of ciCases()) assert.equal(evaluate(flag, ctx), isHandoffDispatch(ctx));

  const buildCommit = "          MARKETCLAW_BUILD_COMMIT: ${{ env.HANDOFF_GATE == 'true' && env.HANDOFF_CANDIDATE_SHA || github.event.pull_request.head.sha || github.sha }}\n";
  const buildTag = "          MARKETCLAW_RELEASE_TAG: ${{ env.HANDOFF_GATE == 'true' && 'v1.4.40-marketclaw-handoff-maintenance' || ((github";
  for (const job of names.filter(name => name !== 'shared-host-release-chain')) {
    const now = jobSection(ci, job);
    const was = jobSection(before, job);
    assert.equal(now.split(SWITCH).length, 2, `${job}: exactly one switch to the candidate`);
    // Directly after the job's own checkout and before anything else runs.
    const checkoutEnd = now.indexOf('          persist-credentials: false\n') + '          persist-credentials: false\n'.length;
    assert.equal(now.indexOf(SWITCH), checkoutEnd, `${job}: the candidate replaces the policy checkout before any other step`);
    assert.ok(now.indexOf('uses: actions/checkout@v6') < checkoutEnd && now.indexOf('uses: ', checkoutEnd) > checkoutEnd);
    let reverted = now.replace(SWITCH, '');
    if (job === 'build') {
      assert.ok(reverted.includes(buildCommit) && reverted.includes(buildTag));
      reverted = reverted.replace(buildCommit, '          MARKETCLAW_BUILD_COMMIT: ${{ github.event.pull_request.head.sha || github.sha }}\n').replace(buildTag, '          MARKETCLAW_RELEASE_TAG: ${{ ((github');
    }
    assert.equal(reverted, was, `${job}: nothing else changed, so every earlier ref runs exactly the earlier steps`);
  }
  assert.equal(ci.split(SWITCH).length - 1, 8);
  // The switch itself: policy script copied out first (the work tree it lives in is replaced), explicit exits, no input-derived value.
  const block = SWITCH.split('        run: |\n')[1].split('\n').map(line => line.slice(10)).filter(Boolean);
  assert.equal(spawnSync(bash, ['-n', '-c', block.join('\n')]).status, 0);
  for (const command of block.slice(1)) assert.match(command, / \|\| exit 1$/);
  assert.doesNotMatch(SWITCH, /inputs\.|github\.event|\$\{\{/);

  // Full-history jobs keep their full history; the secret scan runs after the candidate is in place and is otherwise untouched.
  for (const job of ['typecheck', 'security-scan']) assert.match(jobSection(ci, job).split(SWITCH)[0], /\n          fetch-depth: 0\n          persist-credentials: false\n$/);
  const scan = jobSection(ci, 'security-scan');
  assert.ok(scan.indexOf(SWITCH) < scan.indexOf('      - name: Scan repository history for secrets\n'));
  assert.equal(scan.split('      - name: Scan repository history for secrets\n')[1], jobSection(before, 'security-scan').split('      - name: Scan repository history for secrets\n')[1]);

  // Build identity follows the object that is built; earlier refs get exactly the earlier values.
  const build = jobSection(ci, 'build');
  const buildWas = jobSection(before, 'build');
  const envValue = (section, key) => expression(section.split('\n').find(line => line.trimStart().startsWith(`${key}: `)).trim().slice(key.length + 2));
  for (const ctx of ciCases()) {
    const env = { HANDOFF_GATE: String(isHandoffDispatch(ctx)), HANDOFF_CANDIDATE_SHA: CANDIDATE };
    for (const key of ['MARKETCLAW_BUILD_COMMIT', 'MARKETCLAW_RELEASE_TAG']) {
      const value = evaluate(envValue(build, key), { ...ctx, env });
      if (isHandoffDispatch(ctx)) assert.equal(value, key === 'MARKETCLAW_BUILD_COMMIT' ? CANDIDATE : profile.version);
      else assert.equal(value, evaluate(envValue(buildWas, key), ctx), `${key} / ${ctx.github.ref} / ${ctx.github.head_ref}`);
    }
    for (const job of names) assert.equal(evaluate(jobExpression(ci, job, 'runs-on'), ctx), 'ubuntu-latest');
  }
  // Native type check and build use the candidate's own tsconfig and are shown as they are: no overlay, nothing tolerated.
  assert.doesNotMatch(ci, /continue-on-error|\|\| true|exclude-archived-types|restore-types|type-overlay-source|tsconfig|contents: write/);
  for (const [job, command] of [['typecheck', '        run: npx tsc --noEmit\n'], ['build', '        run: npm run build\n']]) {
    const step = jobSection(ci, job).split('\n      - name: ').find(part => part.includes(command));
    assert.doesNotMatch(step, /\n        if: /, `${job}: the native command is unconditional`);
  }
});

test('CI shared-host chain: earlier refs run every earlier command unchanged; the gate branch runs them all against the exact candidate', () => {
  const before = ciBefore();
  const now = jobSection(ci, 'shared-host-release-chain');
  const was = jobSection(before, 'shared-host-release-chain');
  assert.doesNotMatch(now, /Replace the policy checkout/, 'this job keeps the policy checkout: it needs the policy scripts beside the candidate');
  const directory = "        working-directory: ${{ env.HANDOFF_GATE == 'true' && 'handoff-candidate' || '.' }}";
  const legacyIf = lines(was).filter(line => line.trimStart().startsWith('if: ${{ !(('))[0];
  const reverted = now.replace(legacyIf.replace(/\)\) \}\}$/, ")) && env.HANDOFF_GATE != 'true' }}"), legacyIf);
  assert.notEqual(reverted, now);
  const { added, missing } = addedLines(reverted, was);
  assert.deepEqual(missing, [], 'no earlier line was removed or reordered');
  assert.equal(added.filter(line => line === directory).length, 6, 'install and the five remaining checks follow the candidate on the gate branch only');
  const commands = text => lines(text).filter(line => /^        run: /.test(line)).map(line => line.trim());
  assert.deepEqual(commands(reverted).filter(command => commands(was).includes(command)), commands(was));
  assert.deepEqual(commands(reverted).filter(command => !commands(was).includes(command)), ['run: |', 'run: |']);
  assert.equal((now.match(/uses: actions\/checkout@v6/g) || []).length, 1, 'the candidate is not taken from the running repository');

  const stepIf = name => now.split('\n      - name: ').find(step => step.startsWith(name)).split('\n').find(line => line.trimStart().startsWith('if: ')).trim().slice(4);
  const legacy = 'Validate shared-host Compose, Caddy, target vhost, scripts, scope, and migration freeze';
  for (const ctx of ciCases()) {
    const handoff = isHandoffDispatch(ctx);
    const env = { HANDOFF_GATE: String(handoff) };
    assert.equal(evaluate(expression(directory.trim().slice('working-directory: '.length)), { env }), handoff ? 'handoff-candidate' : '.');
    assert.equal(evaluate(expression(stepIf('Fetch the exact handoff candidate beside the gate policy')), { env }), handoff);
    assert.equal(evaluate(expression(stepIf('Validate the exact same-image handoff candidate')), { env }), handoff);
    const legacyBefore = evaluate(expression(was.split('\n      - name: ').find(step => step.startsWith(legacy)).split('\n').find(line => line.trimStart().startsWith('if: ')).trim().slice(4)), ctx);
    assert.equal(evaluate(expression(stepIf(legacy)), { ...ctx, env }), handoff ? false : legacyBefore, 'the registered legacy scope still runs wherever it ran before');
  }
  const scriptOf = name => now.split(`      - name: ${name}`)[1].split('      - name: ')[0].split('        run: |\n')[1].split('\n').map(line => line.slice(10)).filter(Boolean);
  const fetch = scriptOf('Fetch the exact handoff candidate beside the gate policy');
  assert.deepEqual(fetch, ['set -euo pipefail', 'bash scripts/marketclaw-handoff-gate-fetch.sh beside "$PWD" "$PWD/handoff-candidate" || exit 1',
    'test "$(git -C handoff-candidate rev-parse HEAD)" = "$HANDOFF_CANDIDATE_SHA" || exit 1']);
  assert.ok(now.indexOf('Fetch the exact handoff candidate beside') < now.indexOf('      - name: Set up Node.js'));
  const block = now.split('      - name: Validate the exact same-image handoff candidate')[1].split('      - name: ')[0];
  assert.match(block, /\n        working-directory: handoff-candidate\n/);
  const script = scriptOf('Validate the exact same-image handoff candidate');
  assert.equal(spawnSync(bash, ['-n', '-c', script.join('\n')]).status, 0);
  assert.deepEqual(script, ['set -euo pipefail', 'node --test ../scripts/marketclaw-handoff-gate-scope.test.js || exit 1',
    'node ../scripts/marketclaw-handoff-gate-scope.js --regression "$PWD" "$HANDOFF_CANDIDATE_SHA" || exit 1',
    'node ../scripts/rc8-shared-host-gate.js --handoff-candidate-root "$PWD" || exit 1', 'node ../scripts/marketclaw-handoff-gate-scope.js "$PWD" "$HANDOFF_CANDIDATE_SHA" || exit 1']);
});

// ---- explicit fetch of the fixed source (real Git, local stand-in for the fixed HTTPS URL) --------------
function sourceFixture(t, refs) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-fetch-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const source = path.join(directory, 'source.git');
  git(directory, 'clone', '--quiet', '--bare', candidateRoot, source);
  for (const [ref, sha] of Object.entries(refs)) git(source, 'update-ref', ref, sha);
  const policy = path.join(directory, 'policy');
  fs.mkdirSync(policy);
  git(policy, 'init', '--quiet');
  fs.writeFileSync(path.join(policy, 'policy.txt'), 'policy\n');
  git(policy, 'add', 'policy.txt');
  git(policy, '-c', 'user.name=gate-test', '-c', 'user.email=gate-test@example.invalid', 'commit', '--quiet', '-m', 'policy');
  const policySha = git(policy, 'rev-parse', 'HEAD');
  // Only the transport is replaced: the script still asks for the fixed HTTPS URL and the fixed refs.
  const env = { ...process.env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `url.file://${source}.insteadOf`, GIT_CONFIG_VALUE_0: SOURCE_URL,
    GITHUB_REPOSITORY: FORK, GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: POLICY_REF, GITHUB_SHA: policySha, GITHUB_WORKFLOW_SHA: policySha };
  const run = (args, change = {}) => spawnSync(bash, [fetchScript, ...args], { encoding: 'utf8', env: { ...env, ...change } });
  return { directory, source, policy, policySha, run };
}

test('fetch script: constants equal the registration, and it fails closed without relying on set -e', () => {
  const text = fs.readFileSync(fetchScript, 'utf8');
  const constant = name => new RegExp(`^${name}='([^']+)'$`, 'm').exec(text)[1];
  assert.deepEqual([constant('SOURCE_URL'), constant('CANDIDATE_REF'), constant('CANDIDATE_SHA'), constant('CANDIDATE_LOCAL_REF')],
    [profile.candidateSource.url, profile.candidateSource.ref, profile.application, profile.candidateSource.localRef]);
  assert.deepEqual([constant('OVERLAY_REF'), constant('OVERLAY_SHA'), constant('OVERLAY_LOCAL_REF')],
    [profile.typeCheck.overlaySource.ref, profile.typeCheck.overlaySource.commit, profile.typeCheck.overlaySource.localRef]);
  assert.deepEqual([constant('POLICY_REF'), constant('FORK_REPOSITORY'), constant('UPSTREAM_REPOSITORY')], [profile.policyRun.ref, FORK, UPSTREAM]);
  assert.deepEqual([constant('SOURCE_URL'), constant('CANDIDATE_REF'), constant('OVERLAY_REF')], [SOURCE_URL, 'refs/pull/121/head', 'refs/pull/122/head']);
  assert.equal(spawnSync(bash, ['-n', fetchScript]).status, 0);
  const code = text.split('\n').filter(line => !line.trimStart().startsWith('#'));
  assert.ok(!code.some(line => line.includes('[[')), 'no [[ ]]: it does not stop bash 3.2 under set -e');
  assert.ok(!code.some(line => /set -[a-z]*e/.test(line)), 'errexit is not what makes this script stop');
  // Every check and every Git call carries its own failure exit (continuation lines are joined first).
  const statements = code.join('\n').replace(/\\\n\s*/g, ' ').split('\n').map(line => line.trim());
  for (const statement of statements.filter(line => /^(?:test |git |printf '%s\\n' "\$\{GITHUB_SHA|[a-z_]+=\$\(git )/.test(line))) {
    assert.match(statement, /\|\| fail '[^']+'$|\|\| fail "[^"]+"$/, statement);
  }
  assert.match(text, /\nmain "\$@"; exit \$\?\n$/, 'parsed completely before the work tree it lives in is replaced');
  assert.doesNotMatch(text, /GITHUB_TOKEN|x-access-token|Authorization|ssh:|git@/i, 'no credentials');
  assert.equal(fs.statSync(fetchScript).mode & 0o111 ? true : process.platform === 'win32', true);
});

test('fetch script beside the policy: fixed source only; wrong policy identity, a moved or missing ref and reuse are refused', t => {
  const { directory, source, policy, policySha, run } = sourceFixture(t, { 'refs/pull/121/head': CANDIDATE });
  let count = 0;
  const target = () => path.join(directory, `candidate-${count++}`);
  for (const [repository, role] of [[FORK, 'FORK_REHEARSAL'], [UPSTREAM, 'UPSTREAM_REQUIRES_INDEPENDENT_MAINTAINER_REVIEW_OF_POLICY_SHA']]) {
    const checkout = target();
    const result = run(['beside', policy, checkout], { GITHUB_REPOSITORY: repository });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, new RegExp(`POLICY_RUN_REPOSITORY=${repository}\\nPOLICY_RUN_ROLE=${role}\\nPOLICY_SHA=${policySha}\\n`));
    assert.match(result.stdout, new RegExp(`CANDIDATE_SOURCE=${SOURCE_URL.replace(/\./g, '\\.')} refs/pull/121/head\\nCANDIDATE_SHA=${CANDIDATE}\\n`));
    assert.equal(git(checkout, 'rev-parse', 'HEAD'), CANDIDATE);
    assert.equal(git(checkout, 'rev-parse', LOCAL_CANDIDATE_REF), CANDIDATE);
    assert.equal(git(checkout, 'config', 'remote.origin.url'), SOURCE_URL, 'the same fixed source for every policy repository');
    assert.equal(git(checkout, 'status', '--porcelain=v1', '--untracked-files=all', '--ignored'), '');
    assert.equal(git(checkout, 'rev-parse', '--is-shallow-repository'), 'false', 'full history');
    const verified = cli([checkout, CANDIDATE]);
    assert.equal(verified.status, 0, verified.stderr);
    assert.equal(cli(['--regression', checkout, CANDIDATE]).status, 0);
  }
  const refused = (change, pattern, args) => {
    const checkout = target();
    const result = run(args || ['beside', policy, checkout], change);
    assert.notEqual(result.status, 0, JSON.stringify(change));
    assert.match(result.stderr, pattern);
    assert.ok(!fs.existsSync(path.join(checkout, '.git', 'HEAD')) || spawnSync('git', ['rev-parse', '--verify', 'HEAD^{commit}'], { cwd: checkout }).status !== 0, 'nothing is checked out after a refusal');
  };
  for (const repository of ['someone/qiweimarket', 'yfccccc/other', `${UPSTREAM}.git`, 'YFCCCCC/qiweimarket', '']) refused({ GITHUB_REPOSITORY: repository }, /two listed repositories/);
  for (const event of ['pull_request', 'pull_request_target', 'push', '']) refused({ GITHUB_EVENT_NAME: event }, /manual dispatch/);
  for (const ref of ['refs/heads/main', 'refs/heads/codex/marketclaw-oom-livefix', `${POLICY_REF}-2`, 'refs/tags/codex/marketclaw-handoff-gate', '']) refused({ GITHUB_REF: ref }, /gate branch/);
  for (const sha of ['', policySha.slice(0, 12), 'main']) refused({ GITHUB_SHA: sha, GITHUB_WORKFLOW_SHA: sha }, /full SHA/);
  refused({ GITHUB_SHA: CANDIDATE, GITHUB_WORKFLOW_SHA: CANDIDATE }, /not the workflow commit/);
  refused({ GITHUB_WORKFLOW_SHA: CANDIDATE }, /differs from the policy commit/);
  refused({}, /usage/, ['beside', policy]);
  refused({}, /usage/, ['anywhere', policy, target()]);
  refused({}, /usage/, []);
  fs.appendFileSync(path.join(policy, 'policy.txt'), 'edited\n');
  refused({}, /modified tracked files/);
  git(policy, 'checkout', '--quiet', '--', 'policy.txt');
  const existing = target();
  fs.mkdirSync(existing);
  assert.match(run(['beside', policy, existing]).stderr, /already exists/);

  // The source ref moved (a new push to the pull request), points at an earlier commit, or is gone.
  for (const moved of [HANDOFF, SUPERSEDED[3], PRODUCTION]) {
    git(source, 'update-ref', 'refs/pull/121/head', moved);
    refused({}, /moved: it is no longer the reviewed commit/);
  }
  git(source, 'update-ref', '-d', 'refs/pull/121/head');
  git(source, 'update-ref', 'refs/heads/codex/marketclaw-oom-livefix', CANDIDATE);
  git(source, 'update-ref', 'refs/pull/122/head', CANDIDATE);
  refused({}, /cannot fetch refs\/pull\/121\/head/);
});

test('fetch script in place: the job checkout becomes the exact candidate, also when it was shallow; refusals leave it as it was', t => {
  const { directory, source, run } = sourceFixture(t, { 'refs/pull/121/head': CANDIDATE });
  git(source, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  const full = path.join(directory, 'job-full');
  git(directory, 'clone', '--quiet', '--no-checkout', candidateRoot, full);
  git(full, 'checkout', '--quiet', '--detach', HANDOFF);
  const shallow = path.join(directory, 'job-shallow');
  fs.mkdirSync(shallow);
  git(shallow, 'init', '--quiet');
  git(shallow, 'fetch', '--quiet', '--depth', '1', `file://${source}`, PRODUCTION);
  git(shallow, 'checkout', '--quiet', '--detach', PRODUCTION);
  assert.equal(git(shallow, 'rev-parse', '--is-shallow-repository'), 'true');
  for (const [checkout, start] of [[full, HANDOFF], [shallow, PRODUCTION]]) {
    const identity = { GITHUB_SHA: start, GITHUB_WORKFLOW_SHA: start };
    git(source, 'update-ref', 'refs/pull/121/head', SUPERSEDED[3]);
    assert.match(run(['in-place', checkout], identity).stderr, /moved: it is no longer the reviewed commit/);
    assert.equal(git(checkout, 'rev-parse', 'HEAD'), start, 'a refusal leaves the checkout where it was');
    git(source, 'update-ref', 'refs/pull/121/head', CANDIDATE);
    assert.match(run(['in-place', checkout], { ...identity, GITHUB_REPOSITORY: 'someone/qiweimarket' }).stderr, /two listed repositories/);
    assert.match(run(['in-place', checkout], { GITHUB_SHA: CANDIDATE, GITHUB_WORKFLOW_SHA: CANDIDATE }).stderr, /not the workflow commit/);
    assert.equal(git(checkout, 'rev-parse', 'HEAD'), start);
    const result = run(['in-place', checkout], { ...identity, GITHUB_REPOSITORY: UPSTREAM });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(git(checkout, 'rev-parse', 'HEAD'), CANDIDATE);
    assert.equal(git(checkout, 'status', '--porcelain=v1', '--untracked-files=all'), '');
    const verified = cli([checkout, CANDIDATE]);
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(run(['in-place', checkout], identity).stderr, /not the workflow commit/, 'it cannot be run a second time on the candidate');
  }
});

test('fetch script type-overlay source: only the fixed PR 122 ref at its reviewed commit, and only onto the candidate', t => {
  const { directory, source, policy, run } = sourceFixture(t, { 'refs/pull/121/head': CANDIDATE });
  const checkout = path.join(directory, 'candidate');
  assert.equal(run(['beside', policy, checkout]).status, 0);
  git(source, 'update-ref', 'refs/pull/122/head', HANDOFF);
  assert.match(run(['type-overlay-source', checkout]).stderr, /refs\/pull\/122\/head moved/);
  assert.match(cli(['--exclude-archived-types', checkout, CANDIDATE]).stderr, /explicitly fetched fixed ref/);
  git(source, 'update-ref', '-d', 'refs/pull/122/head');
  assert.match(run(['type-overlay-source', checkout]).stderr, /cannot fetch refs\/pull\/122\/head/);
  assert.match(run(['type-overlay-source', policy]).stderr, /candidate HEAD is not the reviewed commit/);
  // Positive: from the local stand-in when it has the commit, otherwise from the real fixed ref.
  const available = hasCommit(source, OVERLAY_COMMIT);
  if (available) git(source, 'update-ref', 'refs/pull/122/head', OVERLAY_COMMIT);
  const fetched = available ? run(['type-overlay-source', checkout]) : spawnSync(bash, [fetchScript, 'type-overlay-source', checkout], { encoding: 'utf8' });
  assert.equal(fetched.status, 0, fetched.stderr);
  assert.match(fetched.stdout, new RegExp(`TYPE_OVERLAY_SOURCE_SHA=${OVERLAY_COMMIT}\\n`));
  assert.equal(git(checkout, 'rev-parse', OVERLAY_LOCAL_REF), OVERLAY_COMMIT);
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), CANDIDATE);
  assert.equal(git(checkout, 'status', '--porcelain=v1', '--untracked-files=all'), '', 'only objects and one private ref are added');
  const applied = cli(['--exclude-archived-types', checkout, CANDIDATE]);
  assert.equal(applied.status, 0, applied.stderr);
  assert.equal(cli(['--restore-types', checkout, CANDIDATE]).status, 0);
});

test('secret-scan configuration and earlier registered scopes are not part of this change', () => {
  const changed = git(root, 'diff', '--name-only', profile.workflowBase, '--').split('\n').filter(Boolean)
    .concat(git(root, 'ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean));
  for (const file of changed) {
    assert.doesNotMatch(file, /gitleaks|^\.gitleaksignore$|^app\/|^components\/|^lib\/|^prisma\/|^deployment\/|^Dockerfile$|^package(?:-lock)?\.json$|^tsconfig\.json$|^next\.config|^proxy\.ts$|^instrumentation\.ts$/, file);
    assert.doesNotMatch(file, /oauth-diagnostics-release-scope\.(?:js|json)$|wecom-p0-release-scope\.js$|-release-scope\.json$/, `earlier registration must stay as reviewed: ${file}`);
  }
  const scanStep = source => jobSection(source, 'security-scan').split('      - name: Scan repository history for secrets\n')[1].split('      - name: ')[0];
  assert.equal(scanStep(ci), scanStep(ciBefore()), 'the scan action, its pin and its settings are untouched');
});
