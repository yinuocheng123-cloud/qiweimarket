'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { profile, verifyWithGit, originalAuthModeTsconfig } = require('./oauth-diagnostics-release-scope');
const root = path.resolve(__dirname, '..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/v1-release-gate.yml'), 'utf8').replace(/\r\n/g, '\n');

function fixture(overrides = {}) {
  const values = {
    'rev-parse HEAD': profile.application,
    [`show -s --format=%P ${profile.application}`]: profile.baseline,
    [`diff --name-status --no-renames ${profile.baseline} ${profile.application}`]: Object.keys(profile.files).map(f => `M\t${f}`).join('\n'),
    'status --porcelain=v1 --untracked-files=all': '',
    ...Object.fromEntries(Object.entries(profile.files).map(([file, blob]) => [`rev-parse ${profile.application}:${file}`, blob])),
    ...overrides
  };
  return args => {
    assert.ok(Object.hasOwn(values, args.join(' ')), 'unexpected Git operation');
    return values[args.join(' ')];
  };
}

test('exact fixed baseline, candidate and three blobs pass', () => {
  assert.equal(profile.baseline, '5e21061809d6fa3991da13aae4f3cab24c148a9f');
  assert.equal(profile.application, '5ed1512c2fe0cfa9b318f7a49d902ca52fe6f7f2');
  assert.equal(verifyWithGit(fixture(), profile.application).status, 'PASS_SCOPE_ONLY');
});
test('short SHA, workflow SHA and a different candidate are rejected', () => {
  for (const sha of ['5ed1512', profile.workflowBase, '0'.repeat(40), '']) {
    assert.throws(() => verifyWithGit(fixture(), sha), /exact approved SHA/);
  }
});
test('wrong checkout and wrong or multiple parents are rejected', () => {
  assert.throws(() => verifyWithGit(fixture({'rev-parse HEAD': profile.workflowBase}), profile.application), /HEAD mismatch/);
  for (const parents of [profile.workflowBase, `${profile.baseline} ${profile.workflowBase}`, '']) {
    assert.throws(() => verifyWithGit(fixture({[`show -s --format=%P ${profile.application}`]: parents}), profile.application), /only parent/);
  }
});
test('extra migration/config/workflow, missing file and rename are rejected', () => {
  const key = `diff --name-status --no-renames ${profile.baseline} ${profile.application}`;
  const rows = Object.keys(profile.files).map(f => `M\t${f}`);
  const cases = [rows.slice(1).join('\n'), rows.join('\n').replace(/^M/, 'A'),
    ...['prisma/migrations/extra.sql', '.env', '.github/workflows/v1-release-gate.yml'].map(f => [...rows, `A\t${f}`].join('\n'))];
  for (const rows of cases) assert.throws(() => verifyWithGit(fixture({[key]: rows}), profile.application), /exact three/);
});
test('each wrong blob and dirty index/worktree/untracked file are rejected', () => {
  for (const file of Object.keys(profile.files)) {
    assert.throws(() => verifyWithGit(fixture({[`rev-parse ${profile.application}:${file}`]: '0'.repeat(40)}), profile.application), /blob mismatch/);
  }
  for (const status of [' M lib/wecom/provider-client.ts', 'M  lib/wecom/provider-client.ts', '?? gate-policy.json']) {
    assert.throws(() => verifyWithGit(fixture({'status --porcelain=v1 --untracked-files=all': status}), profile.application), /remain clean/);
  }
});
test('policy and candidate checkouts are separate, read-only credentials and candidate build identity remain bound', () => {
  assert.match(workflow, /candidate_sha:\n[\s\S]*?type: string\n\s+required: true/);
  assert.match(workflow, /GATE_WORKFLOW_SHA: \$\{\{ github.workflow_sha \}\}/);
  assert.match(workflow, /ref: \$\{\{ env.GATE_WORKFLOW_SHA \}\}\n\s+path: gate-policy/);
  assert.match(workflow, /ref: \$\{\{ env.GATE_CANDIDATE_SHA \}\}\n\s+path: candidate/);
  assert.equal((workflow.match(/persist-credentials: false/g) || []).length, 3);
  assert.match(workflow, /permissions:\n  contents: read/);
  assert.doesNotMatch(workflow, /contents: write|packages: write|docker push|gh workflow run/);
  assert.match(workflow, /GATE_RELEASE_TAG:.*v1\.4\.40-oauth-diagnostics-independent/);
  for (const line of workflow.split('\n').filter(l => /MARKETCLAW_BUILD_COMMIT:|--build-arg MARKETCLAW_BUILD_COMMIT|MARKETCLAW_IMAGE=marketclaw-v1:|image_id=|grep.*commit/.test(l))) {
    assert.ok(line.includes('env.GATE_CANDIDATE_SHA'), line);
    assert.ok(!line.includes('github.sha') && !line.includes('GATE_WORKFLOW_SHA'), line);
  }
  assert.match(workflow, /\.next\/BUILD_ID.*GATE_CANDIDATE_SHA\.slice\(0,12\)/);
  assert.ok(workflow.includes('${GATE_CANDIDATE_SHA:0:12}'));
  assert.ok(!workflow.includes('$GITHUB_WORKSPACE/scripts:'));
  assert.match(workflow, /cache-dependency-path: candidate\/package-lock.json/);
  assert.match(workflow, /name: Existing RC8 gate[^\n]*\n\s+if: env.GATE_INDEPENDENT != 'true'/);
  assert.match(workflow, /node \.\.\/gate-policy\/scripts\/rc8-shared-host-gate\.js --oauth-candidate-root/);
});
test('review fix: dispatch guard rejects every unauthorized branch or SHA before checkout', () => {
  const guard = workflow.split('      - name: Validate explicit candidate binding before checkout\n')[1].split('      - name: Checkout independent gate policy\n')[0]
    .split('        run: |\n')[1].split('\n').map(line => line.slice(10)).join('\n');
  const bash = process.platform === 'win32' ? path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git/bin/bash.exe') : 'bash';
  assert.match(workflow, /candidate_sha:\n[^]*?type: string\n\s+required: true/);
  assert.ok(workflow.indexOf('Validate explicit candidate binding') < workflow.indexOf('uses: actions/checkout'));
  for (const ref of [`refs/heads/${profile.workflowBranch}`, 'refs/heads/main', 'refs/heads/other',
    'refs/heads/codex/customer-operations-export-v1', 'refs/heads/codex/isolated-entry-onboarding', 'refs/tags/v1.4.40']) {
    for (const sha of [profile.application, profile.packaging.application, profile.workflowBase, '5ed1512', '']) {
      const context = workflowContext('workflow_dispatch', ref, sha);
      assert.equal(evaluate(jobExpression(workflow, 'release-gate', 'if'), context), true, 'all dispatches must reach the guard');
      assert.equal(evaluate(jobExpression(workflow, 'customer-operations-candidate', 'if'), context), false, 'no secondary dispatch bypass');
      const candidate = evaluate(jobExpression(workflow, 'release-gate', 'GATE_CANDIDATE_SHA'), context);
      assert.equal(candidate, sha, 'empty dispatch input must not fall back to github.sha');
      const env = {...process.env, GATE_CANDIDATE_SHA: candidate, GATE_WORKFLOW_SHA: profile.workflowBase,
        GATE_INDEPENDENT: String(evaluate(jobExpression(workflow, 'release-gate', 'GATE_INDEPENDENT'), context)),
        DISPATCH_EVENT: 'workflow_dispatch', DISPATCH_REF: ref, SELF_HOSTED_REQUESTED: 'false'};
      const result = spawnSync(bash, ['-c', guard], {env, encoding: 'utf8'});
      assert.ifError(result.error);
      assert.equal(result.status === 0, ref === `refs/heads/${profile.workflowBranch}` && [profile.application, profile.packaging.application].includes(sha), `${ref} / ${sha || 'EMPTY'}`);
    }
  }
  const env = {...process.env, GATE_INDEPENDENT: 'true', GATE_CANDIDATE_SHA: profile.application,
    GATE_WORKFLOW_SHA: profile.workflowBase, DISPATCH_EVENT: 'workflow_dispatch',
    DISPATCH_REF: `refs/heads/${profile.workflowBranch}`, SELF_HOSTED_REQUESTED: 'false'};
  for (const change of [{GATE_WORKFLOW_SHA: ''}, {SELF_HOSTED_REQUESTED: 'true'}, {GATE_INDEPENDENT: 'false'}]) {
    assert.notEqual(spawnSync(bash, ['-c', guard], {env: {...env, ...change}}).status, 0);
  }
  const pr = spawnSync(bash, ['-c', guard], {env: {...env, DISPATCH_EVENT: 'pull_request',
    DISPATCH_REF: 'refs/pull/123/merge', GATE_INDEPENDENT: 'false', GATE_CANDIDATE_SHA: profile.workflowBase}});
  assert.equal(pr.status, 0, 'PR candidate is not constrained to the OAuth SHA');
});

function jobExpression(source, job, key) {
  const section = source.split(`  ${job}:\n`)[1].split(/\n  [\w-]+:\n/)[0];
  const value = section.split('\n').find(line => line.trimStart().startsWith(`${key}: `)).trim().slice(key.length + 2);
  return value.startsWith('${{') ? value.slice(3, -2).trim() : JSON.stringify(value);
}
function evaluate(expression, context) { return vm.runInNewContext(expression, context); }
function workflowContext(event, ref, sha, head = 'codex/other', fork = false, number = 123) {
  return { github: { event_name: event, ref, sha: profile.workflowBase, repository: 'owner/repo', head_ref: head,
    event: {pull_request: {number, head: {sha: '1'.repeat(40), repo: {full_name: fork ? 'fork/repo' : 'owner/repo'}}}} },
    inputs: {candidate_sha: sha, temporary_self_hosted: false} };
}
test('review fix: PR routing, release profile, runner and candidate selection preserve the fixed HEAD behavior', () => {
  const previous = execFileSync('git', ['show', `${profile.workflowBase}:.github/workflows/v1-release-gate.yml`], {cwd: root, encoding: 'utf8'}).replace(/\r\n/g, '\n');
  assert.equal(workflow.split('  pull_request:')[1].split('  workflow_dispatch:')[0], previous.split('  pull_request:')[1].split('  workflow_dispatch:')[0]);
  for (const head of ['codex/customer-operations-export-v1', profile.workflowBranch, 'codex/yuanpei-v4-gate-846565f',
    'codex/customer-operations-loop-20261122', 'codex/customer-batch-handover-v1', 'codex/conversation-write-authorization', 'codex/unified-customer-release-v1432', 'codex/other']) {
    for (const fork of [false, true]) for (const number of [115, 123]) {
      const context = workflowContext('pull_request', `refs/pull/${number}/merge`, '', head, fork, number);
      for (const job of ['release-gate', 'customer-operations-candidate']) for (const key of ['if', 'runs-on']) {
        assert.equal(evaluate(jobExpression(workflow, job, key), context), evaluate(jobExpression(previous, job, key), context), `${job}/${key}/${head}`);
      }
      assert.equal(evaluate(jobExpression(workflow, 'release-gate', 'GATE_RELEASE_TAG'), context), evaluate(jobExpression(previous, 'release-gate', 'GATE_RELEASE_TAG'), context));
      for (const job of ['release-gate', 'customer-operations-candidate']) {
        assert.equal(evaluate(jobExpression(workflow, job, 'GATE_CANDIDATE_SHA'), context), context.github.event.pull_request.head.sha || context.github.sha);
      }
    }
  }
});

const rc8 = fs.readFileSync(path.join(__dirname, 'rc8-shared-host-gate.js'), 'utf8').replace(/\r\n/g, '\n');
function rc8Mode(candidateRoot, scopeOverride) {
  const prefix = rc8.split('const { transform, inlineFor, NAMED, EXPECTED_LOCATIONS }')[0];
  const localRequire = createRequire(path.join(__dirname, 'rc8-shared-host-gate.js'));
  return vm.runInNewContext(prefix + '\nisOAuthDiagnosticsMode;', {
    require: name => name === './oauth-diagnostics-release-scope' && scopeOverride ? scopeOverride : localRequire(name),
    __dirname, process: {argv: ['node', 'rc8', ...(candidateRoot ? ['--oauth-candidate-root', candidateRoot] : [])]}
  });
}
test('review fix: actual fixed candidate enters OAuth mode only after version and exact Git scope validation', () => {
  const candidateRoot = process.env.OAUTH_SCOPE_TEST_CANDIDATE_ROOT || process.cwd();
  assert.equal(rc8Mode(candidateRoot), true);
  assert.equal(rc8Mode(null), false);
  const scope = {profile, verifyCandidate: () => verifyWithGit(fixture(), profile.application)};
  assert.throws(() => rc8Mode(candidateRoot, {...scope, profile: {...profile, version: 'legacy'}}));
  for (const overrides of [
    {'rev-parse HEAD': profile.workflowBase},
    {[`show -s --format=%P ${profile.application}`]: `${profile.baseline} ${profile.workflowBase}`},
    {[`diff --name-status --no-renames ${profile.baseline} ${profile.application}`]: ''},
    {[`rev-parse ${profile.application}:lib/wecom/provider-client.ts`]: '0'.repeat(40)}
  ]) assert.throws(() => rc8Mode(candidateRoot, {...scope, verifyCandidate: () => verifyWithGit(fixture(overrides), profile.application)}));
});
test('review fix: all three actual historical guard blocks exclude only P0 and validated OAuth modes', () => {
  const fragments = [
    rc8.slice(rc8.indexOf('if (!p0Scope'), rc8.indexOf('assertPlatformEnterpriseV114Scope([...PLATFORM')),
    rc8.slice(rc8.indexOf('if (!p0Scope', rc8.indexOf('const TOPOLOGY_FILES')), rc8.indexOf('const releaseIncrement')),
    rc8.split('\n').find(line => line.startsWith('if (!p0Scope') && line.includes('releaseIncrement'))
  ];
  assert.equal((rc8.match(/if \(!p0Scope/g) || []).length, 3);
  for (const fragment of fragments) {
    assert.ok(fragment.includes('!p0Scope && !isOAuthDiagnosticsMode'));
    const context = { p0Scope: null, isOAuthDiagnosticsMode: false, isHandoffMaintenanceMode: false, hasRecoveryMigration: true,
      assert, assertRecoveryRc3Scope: () => assert.fail('historical recovery scope'), assertPlatformEnterpriseV114Scope: () => assert.fail('historical platform scope'),
      platformEnterpriseV114Changes: ['unexpected.ts'], releaseIncrement: ['unexpected.ts'],
      run: () => 'unexpected.ts', splitGitNames: value => value.split('\n'), TOPOLOGY_BASELINE: 'historical',
      ...Object.fromEntries(['RELEASE_COMPATIBILITY_FILES', 'TOPOLOGY_FILES', 'SECURITY_PATCH_FILES', 'FORMAL_IDENTITY_FILES',
        'SALES_ASSISTANT_POLISH_FILES', 'WECOM_THIRD_PARTY_AUTH_FILES', 'KNOWLEDGE_V1_FILES', 'ADMIN_CONSOLE_V112_FILES', 'PLATFORM_ENTERPRISE_V114_FILES'].map(key => [key, []])) };
    assert.throws(() => vm.runInNewContext(fragment, {...context}), {code: 'ERR_ASSERTION'});
    assert.throws(() => vm.runInNewContext(fragment, {...context, hasRecoveryMigration: false}), {code: 'ERR_ASSERTION'});
    assert.doesNotThrow(() => vm.runInNewContext(fragment, {...context, isOAuthDiagnosticsMode: true}));
    assert.doesNotThrow(() => vm.runInNewContext(fragment, {...context, p0Scope: {}}));
  }
});

test('both policy adapters reject the workflow checkout before dependencies or Docker', () => {
  for (const script of ['rc8-shared-host-gate.js', 'security-patch-contract.test.js']) {
    const result = spawnSync(process.execPath, [path.join(__dirname, script), '--oauth-candidate-root', root], {encoding: 'utf8'});
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /candidate checkout HEAD mismatch/);
  }
});

function packagingFixture(overrides = {}) {
  const sha = profile.packaging.application;
  return fixture({
    'rev-parse HEAD': sha,
    [`show -s --format=%P ${sha}`]: profile.application,
    [`diff --name-status --no-renames ${profile.application} ${sha}`]: 'M\tDockerfile',
    [`diff --name-status --no-renames ${profile.baseline} ${sha}`]: [...Object.keys(profile.files), 'Dockerfile'].map(f => `M\t${f}`).join('\n'),
    ...Object.fromEntries(Object.entries({...profile.files, Dockerfile: profile.packaging.dockerfile}).map(([f, blob]) => [`rev-parse ${sha}:${f}`, blob])),
    ...overrides
  });
}

test('auth-mode cleanup restores exact original bytes and rejects any unrelated config mutation', () => {
  const original = '{\r\n "compilerOptions": {"strict":true}, "include": ["**/*.ts"]\r\n}\r\n';
  const expected = JSON.parse(original);
  expected.include.push('.next-auth-mode-acceptance/dev/types/**/*.ts');
  assert.equal(originalAuthModeTsconfig(original, JSON.stringify(expected, null, 2)), original);
  for (const mutate of [
    value => {value.compilerOptions.strict = false;},
    value => {value.include.push('unapproved/**/*.ts');},
    value => {value.include.shift();},
    value => {value.include.push('.next-auth-mode-acceptance/dev/types/**/*.ts');},
    value => {value.exclude = ['sensitive.ts'];}
  ]) {
    const value = structuredClone(expected); mutate(value);
    assert.throws(() => originalAuthModeTsconfig(original, JSON.stringify(value)), /only the exact/);
  }
  assert.ok(workflow.indexOf('run: npm run test:auth-mode') < workflow.indexOf('Restore only verified auth-mode'));
  assert.ok(workflow.indexOf('name: Verify built candidate ID') < workflow.indexOf('Restore only verified auth-mode'), 'production type generation must restore next-env before the strict one-file cleanup');
  assert.ok(workflow.indexOf('Restore only verified auth-mode') < workflow.indexOf('run: docker build'));
  assert.match(workflow, /name: Confirm fixed candidate sources remain unchanged/);
});

test('packaging derivative preserves exact diagnostic lineage and four file blobs', () => {
  assert.equal(verifyWithGit(packagingFixture(), profile.packaging.application).status, 'PASS_SCOPE_ONLY');
  const sha = profile.packaging.application;
  for (const overrides of [
    {[`show -s --format=%P ${sha}`]: profile.baseline},
    {[`show -s --format=%P ${profile.application}`]: '0'.repeat(40)},
    {[`diff --name-status --no-renames ${profile.application} ${sha}`]: 'M\tDockerfile\nM\tpackage.json'},
    {[`rev-parse ${sha}:Dockerfile`]: '0'.repeat(40)},
    ...Object.keys(profile.files).map(f => ({[`rev-parse ${sha}:${f}`]: '0'.repeat(40)}))
  ]) assert.throws(() => verifyWithGit(packagingFixture(overrides), sha));
});

test('registered packaging Git objects change only eight exact OpenSSL pins', () => {
  const git = args => execFileSync('git', args, {cwd: root, encoding: 'utf8'}).trim();
  const sha = profile.packaging.application;
  assert.equal(git(['show', '-s', '--format=%P', sha]), profile.application);
  assert.equal(git(['diff', '--name-status', '--no-renames', profile.application, sha]), 'M\tDockerfile');
  const before = git(['show', `${profile.application}:Dockerfile`]);
  const after = git(['show', `${sha}:Dockerfile`]);
  assert.equal((before.match(/(?:libcrypto3|libssl3)=3\.5\.9-r1/g) || []).length, 8);
  assert.equal(after, before.replace(/3\.5\.9-r1/g, '3.5.10-r0'));
  for (const [file, blob] of Object.entries({...profile.files, Dockerfile: profile.packaging.dockerfile})) {
    assert.equal(git(['rev-parse', `${sha}:${file}`]), blob);
  }
  const checkout = workflow.split('      - name: Checkout independent gate policy')[1].split('      - name: Checkout exact candidate')[0];
  assert.doesNotMatch(checkout, /sparse-checkout:|filter:/);
  assert.match(checkout, /fetch-depth: 0/);
  assert.match(checkout, /persist-credentials: false/);
});
