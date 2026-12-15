'use strict';

const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { snapshotPrisma, verifyPrisma, verifyLedger, validateMounts } = require('./release-no-database-migration.cjs');

const root = path.resolve(__dirname, '..');
const baseline = 'c82003a79d247e2bdf5bdafa3591206ed958cca1';
const candidate = '315b7bd1abd445867deaf01e9297b63414bea6e9';
const runner = fs.readFileSync(path.join(root, 'deployment/shared-host/scripts/release-formal-slot.sh'), 'utf8').replace(/\r/g, '');
const guard = path.join(root, 'scripts/release-no-database-migration.cjs');
const shell = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/sh';
const git = (...args) => execFileSync('git', args, { cwd: root });
const checksum = bytes => createHash('sha256').update(bytes).digest('hex');
const prismaPaths = git('ls-tree', '-r', '--name-only', candidate, 'prisma/migrations', 'prisma/schema.prisma').toString().trim().split('\n');

function fixture(revision) {
  return {
    schema: checksum(git('show', revision + ':prisma/schema.prisma')),
    files: prismaPaths.filter(file => file.startsWith('prisma/migrations/')).sort().map(file =>
      [file.slice('prisma/migrations/'.length), checksum(git('show', revision + ':' + file))]
    ),
  };
}

const candidatePrisma = fixture(candidate);
const oldCrlf = new Set([
  '20260921170000_user_auth_version',
  '20260923110000_sales_followup_drafts',
  '20260923140000_wecom_customer_origin',
  '20260926150000_platform_enterprise_impersonation',
]);
function ledgerFixture() {
  return {
    readOnly: 'on',
    fingerprint: 'a'.repeat(64),
    rows: [...verifyPrisma(candidatePrisma)].map(([name, raw]) => ({
      name, steps: 1, finished: true, reverted: false,
      checksum: oldCrlf.has(name)
        ? checksum(git('show', candidate + ':prisma/migrations/' + name + '/migration.sql').toString().replace(/\n/g, '\r\n'))
        : raw,
    })),
  };
}
function section(start, end) {
  const first = runner.indexOf(start);
  const last = runner.indexOf(end, first);
  assert.ok(first >= 0 && last > first);
  return runner.slice(first, last);
}

test('fixed baseline and candidate have byte-identical Prisma schema and complete migration tree', () => {
  assert.deepEqual(fixture(baseline), candidatePrisma);
  assert.equal(verifyPrisma(candidatePrisma).size, 31);
  assert.equal(candidatePrisma.files.length, 33);
});

test('real image scanner rejects a changed schema or auxiliary migration file', t => {
  const parent = fs.realpathSync(os.tmpdir());
  const folder = fs.mkdtempSync(path.join(parent, 'marketclaw-prisma-fixture-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(folder)), parent);
    assert.match(path.basename(folder), /^marketclaw-prisma-fixture-/);
    fs.rmSync(folder, { recursive: true });
  });
  for (const file of prismaPaths) {
    const output = path.join(folder, file);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, git('show', candidate + ':' + file));
  }
  const prisma = path.join(folder, 'prisma');
  assert.deepEqual(snapshotPrisma(prisma), candidatePrisma);
  const imageProbe = () => spawnSync(process.execPath, ['-', 'snapshot'], {
    cwd: folder, input: fs.readFileSync(guard), encoding: 'utf8',
  });
  const probe = imageProbe();
  assert.equal(probe.status, 0, probe.stderr);
  assert.deepEqual(JSON.parse(probe.stdout), candidatePrisma);
  const lock = path.join(prisma, 'migrations', 'migration_lock.toml');
  fs.appendFileSync(lock, '# modified\n');
  assert.throws(() => snapshotPrisma(prisma), /MIGRATION_DIFF/);
  const rejected = imageProbe();
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stderr.trim(), 'releaseGuard=MIGRATION_DIFF');
  fs.writeFileSync(lock, git('show', candidate + ':prisma/migrations/migration_lock.toml'));
  fs.appendFileSync(path.join(prisma, 'schema.prisma'), '// modified\n');
  assert.throws(() => snapshotPrisma(prisma), /SCHEMA_DIFF/);
});

test('production ledger contract accepts 31/31 only with complete verified checksums', () => {
  const ledger = ledgerFixture();
  assert.equal(verifyLedger(ledger, candidatePrisma), ledger.fingerprint);
  for (const mutate of [
    table => { table.readOnly = 'off'; },
    table => { table.rows.pop(); },
    table => { table.rows[0] = table.rows[1]; },
    table => { table.rows[0].finished = false; },
    table => { table.rows[0].reverted = true; },
    table => { table.rows[0].checksum = 'f'.repeat(64); },
    table => { delete table.rows[0].checksum; },
    table => { table.rows[0].name = 'unexpected'; },
  ]) {
    const altered = structuredClone(ledger);
    mutate(altered);
    assert.throws(() => verifyLedger(altered, candidatePrisma), /MIGRATION_LEDGER_INVALID/);
  }
});

test('zero-migration and default execute the actual runner branch with zero and two migrate calls', () => {
  const gates = section('# Restore rehearsal uses the same release mode', "printf '%s\\n' 'databaseRestoreVerified=true'");
  for (const [mode, expectedCalls, expectedReads] of [['NO_DATABASE_MIGRATION', 0, 2], ['DEFAULT', 2, 0]]) {
    const mock = [
      'set -eu',
      'release_mode=$1',
      "release=/release; image_id=mock; restore_network=restore; restore_name=isolated; MC_DB_CONTAINER=production; MC_CANDIDATE_ROOT=/candidate",
      'cleanup_restore() { :; }',
      'formal_capacity_gate() { :; }',
      'assert_migration_ledger() { printf "ledger:%s\\n" "$1"; }',
      'docker() { case "$*" in *"migrate deploy") echo MIGRATE_CALL ;; *"SELECT count"*) echo 1 ;; *) exit 85 ;; esac; }',
      gates,
    ].join('\n');
    const result = spawnSync(shell, ['-s', mode], { input: mock, cwd: root, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr || result.error);
    assert.equal((result.stdout.match(/MIGRATE_CALL/g) || []).length, expectedCalls);
    assert.equal((result.stdout.match(/ledger:/g) || []).length, expectedReads);
    if (expectedReads) assert.deepEqual(result.stdout.trim().split(/\r?\n/), ['ledger:isolated', 'ledger:production']);
  }
});

test('actual ledger assertion rejects post-release drift even with 31 valid migration rows', () => {
  const functions = section('read_migration_ledger() {', 'if [ "$release_mode" = NO_DATABASE_MIGRATION ]; then\n  [ "$current_version"');
  const ledger = ledgerFixture();
  const script = [
    'set -eu',
    'migration_guard=$1; verified_prisma=$2; ledger_before=$3',
    'docker() {',
    '  case "$*" in *default_transaction_read_only=on*) ;; *) exit 84 ;; esac',
    '  query=$(cat); case "$query" in *\'FROM "_prisma_migrations" migration;\'*) ;; *) exit 85 ;; esac',
    '  printf "%s" "$FIXTURE_LEDGER"',
    '}',
    'node() {',
    '  JSON_LEDGER=$(cat)',
    '  MSYS2_ARG_CONV_EXCL="*" FIXTURE_CAPTURE="$JSON_LEDGER" FIXTURE_PRISMA="$3" command node -e \'const f=require("./scripts/release-no-database-migration.cjs");process.stdout.write(f.verifyLedger(JSON.parse(process.env.FIXTURE_CAPTURE),JSON.parse(process.env.FIXTURE_PRISMA)));\'',
    '}',
    functions,
    "assert_migration_ledger production '' ''",
    'printf ledger-preserved',
  ].join('\n');
  for (const drift of [false, true]) {
    const result = spawnSync(shell, ['-s', guard, JSON.stringify(candidatePrisma), ledger.fingerprint], {
      cwd: root, encoding: 'utf8', input: script,
      env: { ...process.env, FIXTURE_LEDGER: JSON.stringify({ ...ledger, fingerprint: (drift ? 'b' : 'a').repeat(64) }) },
    });
    assert.equal(result.status, drift ? 1 : 0, result.error || result.stderr);
    if (drift) assert.match(result.stderr, /migration ledger changed/);
    else assert.equal(result.stdout, 'ledger-preserved');
  }
});

test('mode is pinned on both launchers, and postflight is protected by the rollback trap', () => {
  const launch = fs.readFileSync(path.join(root, 'scripts/release-production.ps1'), 'utf8');
  assert.ok(launch.includes(candidate) && runner.includes(candidate));
  assert.match(launch, /requires zero-migration mode/);
  const selection = section('readonly release_mode=', "printf '%s' \"$version\"");
  for (const [commit, mode, message] of [
    [candidate, 'DEFAULT', 'requires zero-migration mode'],
    [baseline, 'NO_DATABASE_MIGRATION', 'candidate mismatch'],
  ]) {
    const result = spawnSync(shell, ['-s'], {
      cwd: root, encoding: 'utf8',
      input: 'set -eu\ncommit=' + commit + '\nRELEASE_MODE=' + mode + '\n' + selection,
    });
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes(message), result.stderr);
  }
  assert.match(launch, /elseif \(\$ConfigSnapshotRoot\)/);
  assert.ok(runner.indexOf('trap finish_release EXIT') < runner.lastIndexOf('assert_migration_ledger "$MC_DB_CONTAINER"'));
  assert.ok(runner.lastIndexOf('assert_migration_ledger "$MC_DB_CONTAINER"') < runner.indexOf('cp "$release/.active.env"'));
  assert.match(runner, /verify_slot_tenant "\$release\/\.active\.env"/);
  assert.match(runner, /verify_runtime_tenant "\$MC_ACTIVE_APP"/);
});

test('tenant gate rejects missing and other values without echoing the submitted value', () => {
  const other = 'synthetic-tenant-for-another-enterprise';
  for (const value of [undefined, other]) {
    const payload = { services: { app: { environment: { WECOM_FORMAL_DIAGNOSTIC_TENANT_ID: value } } } };
    const result = spawnSync(process.execPath, [guard, 'tenant'], { input: JSON.stringify(payload), encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.equal(result.stderr.trim(), 'releaseGuard=TENANT_ALLOWLIST_MISMATCH');
    assert.equal(result.stdout, '');
  }
});

test('external snapshots reject root mounts, same-root partitions and unknown local backing disks', () => {
  const rootMount = { target: '/', fstype: 'ext4', 'maj:min': '252:1' };
  const storage = { target: '/mnt/private', fstype: 'xfs', 'maj:min': '253:1' };
  const rootDisks = new Set(['252:0']);
  validateMounts(rootMount, storage, rootDisks, new Set(['253:0']));
  validateMounts(rootMount, { ...storage, fstype: 'nfs4', 'maj:min': '0:43' }, rootDisks, new Set());
  assert.throws(() => validateMounts(rootMount, rootMount, rootDisks, rootDisks), /CONFIG_SNAPSHOT/);
  assert.throws(() => validateMounts(rootMount, storage, rootDisks, rootDisks), /CONFIG_SNAPSHOT/);
  assert.throws(() => validateMounts(rootMount, storage, rootDisks, new Set()), /CONFIG_SNAPSHOT/);
});
