const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { TARGET, PR115_TARGET, PILOT_TARGET, COMMAND_GET_TARGET, releaseBinding, validatePlan, assessPilotSpace, checkCapacity, checkMemory, availableMemoryBytes, consumeOnce, checkReceipt, hash, artifactSource } = require('./release-capacity-exception.cjs');
const now = Date.parse('2026-11-07T12:00:00Z');
const GiB = 1024 ** 3;
function plan() {
  return { ...TARGET, environment: 'production', ownerApproved: true, approvedBy: 'synthetic-owner', operator: 'synthetic-operator', reason: 'synthetic-test-only',
    approvedAt: new Date(now - 60000).toISOString(), expiresAt: new Date(now + 60000).toISOString(),
    budget: { imageCompressedBytes: 1.25 * GiB, imageUnpackedBytes: 1.25 * GiB, backupBytes: GiB / 8, restoreBytes: GiB / 4, migrationWalBytes: GiB / 4, startupTemporaryBytes: GiB / 4 },
    rollbackReserveBytes: 4 * GiB, evidence: ['a'.repeat(64)] };
}
test('exact owner-approved release with measured components fits its dynamic budget', () => {
  const p = plan(); assert.ok(validatePlan(p, TARGET, now) > 2 * GiB);
  checkCapacity(p, 18 * GiB, 17 * GiB, now);
});
test('expired, future, excessively long and missing owner approvals fail closed', () => {
  for (const delta of [{ expiresAt: new Date(now).toISOString() }, { approvedAt: new Date(now + 1).toISOString() }, { expiresAt: new Date(now + 3 * 3600000).toISOString() }, { ownerApproved: false }, { approvedBy: '' }]) {
    assert.throws(() => validatePlan({ ...plan(), ...delta }, TARGET, now));
  }
});
test('other versions, commits, digests, hosts, environments and approval IDs cannot reuse exception', () => {
  for (const [key, value] of Object.entries({ version: 'v1.4.32', commit: 'a'.repeat(40), digest: 'sha256:' + 'a'.repeat(64), instanceId: 'other-host', publicUrl: 'https://other.example', enterpriseId: 'other-tenant', corpId: 'other-corp', environment: 'staging', approvalId: 'new-attempt' })) {
    assert.throws(() => validatePlan({ ...plan(), [key]: value }, TARGET, now));
  }
  assert.throws(() => validatePlan(plan(), { ...TARGET, digest: 'latest' }, now));
});
test('missing growth components, unknown image size, understated compressed bytes and absent evidence are rejected', () => {
  const p = plan();
  for (const key of Object.keys(p.budget)) assert.throws(() => validatePlan({ ...p, budget: { ...p.budget, [key]: 0 } }, TARGET, now));
  assert.throws(() => validatePlan({ ...p, budget: { ...p.budget, imageCompressedBytes: 1 } }, TARGET, now));
  assert.throws(() => validatePlan({ ...p, budget: { ...p.budget, imageUnpackedBytes: GiB } }, TARGET, now));
  assert.throws(() => validatePlan({ ...p, evidence: [] }, TARGET, now));
  assert.throws(() => validatePlan({ ...p, rollbackReserveBytes: 1 }, TARGET, now));
});

test('v1431 target is exact and cannot accept consumed v1428 or v1429 identities or receipts', () => {
  assert.equal(TARGET.version, 'v1.4.31');
  assert.equal(TARGET.commit, 'c750f9e2ec62d037587dda34680777576f67f561');
  assert.equal(TARGET.digest, 'sha256:bd18c22670c67a22f606ccacabe4c74e1359e23ac919ffdf390c9cff6f5291e1');
  for (const delta of [{ version: 'v1.4.30' }, { approvalId: 'yuanpei-v1430-20261107' }, { version: 'v1.4.28' }, { version: 'v1.4.29' }, { approvalId: 'yuanpei-v1428-20261105' }, { approvalId: 'yuanpei-v1429-20261106' }, { approvedAt: '2026-11-06T00:47:25Z' }]) {
    assert.throws(() => validatePlan({ ...plan(), ...delta }, TARGET, now));
  }
});
test('offline input uses the existing runner only for the exact paired release paths', () => {
  const root = '/opt/marketclaw/release-artifacts/1.4.31-c750f9e2';
  assert.equal(artifactSource('-', '-'), 'registry');
  assert.equal(artifactSource(root + '/image.tar', root + '/image.tar.sha256'), 'offline');
  for (const [archive, checksum] of [['-', root + '/image.tar.sha256'], [root + '/image.tar', '-'], ['/tmp/image.tar', root + '/image.tar.sha256'], [root + '/../image.tar', root + '/image.tar.sha256'], [root + '/image.tar', '/tmp/hash']]) assert.throws(() => artifactSource(archive, checksum));
});
test('dynamic budget includes both transport and unpack staging plus rollback reserve', () => {
  const p = plan();
  p.budget = { imageCompressedBytes: 1.25 * GiB, imageUnpackedBytes: 1.25 * GiB, backupBytes: GiB / 8, restoreBytes: GiB / 8, migrationWalBytes: GiB / 4, startupTemporaryBytes: GiB / 2 };
  assert.equal(validatePlan(p, TARGET, now), 6 * GiB);
  assert.throws(() => checkCapacity(p, 10 * GiB - 1, 10 * GiB - 1, now));
  checkCapacity(p, 10 * GiB, 10 * GiB, now);
});
test('insufficient actual space, reserve crossing, growth overrun and expiry stop the window', () => {
  const p = plan();
  for (const [baseline, free, at] of [[5 * GiB, 5 * GiB, now], [18 * GiB, 4 * GiB, now], [18 * GiB, 10 * GiB, now], [18 * GiB, 18 * GiB, now + 60001]]) assert.throws(() => checkCapacity(p, baseline, free, at));
});

test('v1431 owner ceiling stops growth above 3.5 GiB even when conservative staging budget fits', () => {
  const p = plan();
  checkCapacity(p, 12 * GiB, 8.5 * GiB, now);
  assert.throws(() => checkCapacity(p, 12 * GiB, 8.5 * GiB - 1, now), /owner-approved v1431 growth ceiling/);
  p.operationStartFreeBytes = 13 * GiB;
  checkCapacity(p, 12 * GiB, 9.5 * GiB, now);
  assert.throws(() => checkCapacity(p, 12 * GiB, 9.5 * GiB - 1, now), /owner-approved v1431 growth ceiling/);
  p.operationStartFreeBytes = 'unknown';
  assert.throws(() => checkCapacity(p, 12 * GiB, 12 * GiB, now), /invalid operation-start measurement/);
});
test('one-use receipt is exclusive and survives a failed or completed invocation', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketclaw-exception-test-'));
  try {
    const file = path.join(dir, 'one-use.json');
    consumeOnce(file, { status: 'RUNNING' });
    assert.throws(() => consumeOnce(file, {}), { code: 'EEXIST' });
    fs.writeFileSync(file, JSON.stringify({ status: 'ENDED' }));
    assert.throws(() => consumeOnce(file, {}), { code: 'EEXIST' });
  } finally { fs.rmSync(dir, { recursive: true }); }
});
test('ended, tampered, stale-process and different-session receipts cannot authorize a step', () => {
  const p = plan(), r = { status: 'RUNNING', sessionHash: hash('synthetic'), planHash: hash(JSON.stringify(p)), parentBirth: '123' };
  checkReceipt(r, p, 'synthetic', now, '123');
  for (const delta of [{ status: 'ENDED' }, { sessionHash: hash('different') }, { planHash: 'changed' }, { parentBirth: '456' }]) assert.throws(() => checkReceipt({ ...r, ...delta }, p, 'synthetic', now, '123'));
  assert.throws(() => checkReceipt(r, p, 'synthetic', now + 60001, '123'));
});

const root = path.resolve(__dirname, '..');
const runner = fs.readFileSync(path.join(root, 'deployment/shared-host/scripts/release-formal-slot.sh'), 'utf8').replace(/\r/g, '');
const shell = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/sh';
test('deployment accepts unchanged cancelled or absent authorization; active still awaits business acceptance', () => {
  const start = runner.indexOf('[ "$authorization_after" = "$authorization_before" ]');
  const end = runner.indexOf('snapshot_containers > "$backup/containers-after.txt"', start);
  const segment = runner.slice(start, end);
  for (const lifecycle of ['DEPLOYED_AWAITING_AUTHORIZATION', 'AUTHORIZED_AWAITING_ACCEPTANCE']) {
    const input = `set -eu\nknowledge_count_before=29\nauthorization_before=original\nauthorization_after=original\nMC_DB_CONTAINER=synthetic\nMC_EXPECTED_ENTERPRISE_ID=synthetic\nMC_EXPECTED_CORP_ID=synthetic\nrollback() { printf ROLLBACK; }\ndocker() { cat >/dev/null; printf '29|1|${lifecycle}'; }\n${segment}\nprintf '%s' "$lifecycle"\n`;
    const result = spawnSync(shell, ['-s'], { input, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr); assert.equal(result.stdout, lifecycle);
    const changed = spawnSync(shell, ['-s'], { input: input.replace('authorization_after=original', 'authorization_after=changed'), encoding: 'utf8' });
    assert.equal(changed.status, 1); assert.match(changed.stdout, /ROLLBACK/);
  }
});
test('registry acquisition validates exact digest, labels and build ID before runtime or migration', () => {
  const start = runner.indexOf('if [ "$image_source" = registry ]; then');
  const end = runner.indexOf('# Read the contract from the verified new image', start);
  const segment = runner.slice(start, end);
  for (const fault of ['none', 'missing', 'digest', 'version', 'commit', 'build']) {
    const image = 'ghcr.io/yinuocheng123-cloud/marketclaw@' + TARGET.digest;
    const input = `set -eu\ndelivered=${fault === 'missing' ? 0 : 1}\nimage_source=registry\nimmutable_image='${image}'\nversion=${TARGET.version}\ncommit=${TARGET.commit}\ndocker() { case "$*" in pull*) delivered=1; printf PULL >&2; return 0;; *RepoDigests*) printf '%s' '["${fault === 'digest' ? 'wrong' : image}"]';; *image.version*) printf '%s' '${fault === 'version' ? 'wrong' : TARGET.version}';; *image.revision*) printf '%s' '${fault === 'commit' ? 'wrong' : TARGET.commit}';; *BUILD_ID*) printf '%s' '${fault === 'build' ? 'wrong' : TARGET.commit.slice(0, 12)}';; *'{{.Id}}'*) [ "$delivered" = 1 ] || return 1; printf '%s' 'sha256:${'a'.repeat(64)}';; *) return 1;; esac; }\n${segment}\nprintf VERIFIED\n`;
    const result = spawnSync(shell, ['-s'], { input, encoding: 'utf8' });
    assert.equal(result.status === 0, ['none', 'missing'].includes(fault), result.stderr);
    assert.equal(result.stdout.includes('VERIFIED'), ['none', 'missing'].includes(fault));
    assert.equal((result.stderr.match(/PULL/g) || []).length, fault === 'missing' ? 1 : 0);
  }
});
test('rollback never restores a production database and default shared capacity gate is unchanged', () => {
  const common = fs.readFileSync(path.join(root, 'deployment/shared-host/scripts/common.sh'), 'utf8');
  assert.match(common, /available_kb" -ge 36700160.*used_percent" -le 70/);
  assert.doesNotMatch(common, /CAPACITY_EXCEPTION/);
  const rollback = runner.slice(runner.indexOf('rollback() {'), runner.indexOf('\nformal_capacity_gate', runner.indexOf('rollback() {')));
  assert.match(rollback, /sourceDatabaseRestored=false/);
  assert.doesNotMatch(rollback, /pg_restore|DROP|UPDATE|DELETE/);
  assert.doesNotMatch(runner, /UPDATE "WecomAuthorization"|DELETE FROM|resourceFinalization|docker image rm/);
});

test('interruption or unexpected failure after activation runs application rollback once and stops candidate', () => {
  const start = runner.indexOf('activation_started=0\nfinish_release()');
  const end = runner.indexOf('\nformal_capacity_gate', start);
  assert.ok(start > 0 && end > start);
  const traps = runner.slice(start, end);
  for (const [action, expected, activated] of [['exit 7', 7, 1], ['kill -TERM $$', 130, 1], ['exit 7', 7, 0], ['exit 0', 0, 1]]) {
    const result = spawnSync(shell, ['-s'], { encoding: 'utf8', input: `set -eu\nrollback() { printf 'ROLLBACK\\n'; activation_started=0; }\nstop_candidate() { printf 'STOP_CANDIDATE\\n'; }\n${traps}\nactivation_started=${activated}\n${action}\n` });
    assert.equal(result.status, expected, result.stderr);
    assert.equal((result.stdout.match(/ROLLBACK/g) || []).length, activated && expected !== 0 ? 1 : 0);
    assert.equal((result.stdout.match(/STOP_CANDIDATE/g) || []).length, 1);
  }
});

const nowPR115 = Date.parse('2026-11-23T13:00:00Z');
const MiB = 1024 ** 2;
function pr115Plan() {
  return {
    ...plan(), ...PR115_TARGET,
    approvedAt: new Date(nowPR115 - 60000).toISOString(),
    expiresAt: new Date(nowPR115 + 60000).toISOString(),
    budget: { imageCompressedBytes: 350 * MiB, imageUnpackedBytes: 960 * MiB, backupBytes: 16 * MiB,
      restoreBytes: 32 * MiB, migrationWalBytes: 16 * MiB, startupTemporaryBytes: 64 * MiB },
    operationStartFreeBytes: 10 * GiB,
    rollbackPeakBytes: 64 * MiB, rollbackReserveBytes: 512 * MiB,
    memory: { additionalPeakBytes: 240 * MiB, rollbackPeakBytes: 175 * MiB, rollbackReserveBytes: 200 * MiB }
  };
}
test('PR115 approves only the formal artifact and retains a distinct receipt', () => {
  const p = pr115Plan();
  assert.ok(validatePlan(p, PR115_TARGET, nowPR115) > 0);
  assert.notEqual(releaseBinding(PR115_TARGET).receipt, releaseBinding(TARGET).receipt);
  for (const delta of [
    { version: 'v1.4.38-pr115-staging-test' }, { commit: '0'.repeat(40) }, { digest: 'sha256:' + '0'.repeat(64) },
    { instanceId: 'different-instance' }, { approvalId: TARGET.approvalId }, { rollbackReserveBytes: p.rollbackPeakBytes - 1 },
    { memory: { ...p.memory, rollbackReserveBytes: p.memory.rollbackPeakBytes - 1 } }
  ]) assert.throws(() => validatePlan({ ...p, ...delta }, PR115_TARGET, nowPR115));
  assert.throws(() => validatePlan(p, TARGET, nowPR115));
});
test('PR115 measured disk and startup plus rollback memory are each mandatory', () => {
  const p = pr115Plan();
  checkCapacity(p, 10 * GiB, 9 * GiB, nowPR115);
  assert.throws(() => checkCapacity(p, 10 * GiB, 7 * GiB, nowPR115));
  checkMemory(p, 460 * MiB, 230 * MiB);
  assert.throws(() => checkMemory(p, 439 * MiB, 439 * MiB));
  assert.throws(() => checkMemory(p, 460 * MiB, 219 * MiB));
  assert.throws(() => checkMemory(p, 460 * MiB, 199 * MiB));
  assert.doesNotThrow(() => checkMemory(plan(), undefined, undefined));
});

test('PR115 reads actual Linux meminfo formatting before supervising a release', context => {
  let contents = ['MemTotal:        7734232 kB', 'MemFree:          111280 kB', 'MemAvailable:     428256 kB', 'SwapCached:         4096 kB'].join('\n') + '\n';
  const read = context.mock.method(fs, 'readFileSync', (name, encoding) => {
    assert.equal(name, '/proc/meminfo');
    assert.equal(encoding, 'utf8');
    return contents;
  });
  assert.equal(availableMemoryBytes(true), 428256 * 1024);
  assert.equal(availableMemoryBytes(false), undefined);
  assert.equal(read.mock.callCount(), 1);
  contents = 'MemTotal:        7734232 kB\n';
  assert.throws(() => availableMemoryBytes(true), /MemAvailable unavailable/);
});

const PILOT_NOW = Date.parse('2026-11-25T07:45:00Z');

function measuredPilot(overrides = {}) {
  return {
    ...plan(), ...PILOT_TARGET,
    approvedAt: new Date(PILOT_NOW - 1000).toISOString(),
    expiresAt: new Date(PILOT_NOW + 3600000).toISOString(),
    offlineArchiveBytes: 339292160,
    offlineArchiveSHA256: 'f6577f229178cfec130c57432de339f69e0129670c33b30e596156e55bd71dc3',
    peakAdditionalBytes: 2.5 * GiB,
    rollbackPeakBytes: 128 * 1024,
    rollbackReserveBytes: GiB,
    memory: { additionalPeakBytes: 224 * 1024 ** 2, rollbackPeakBytes: 122 * 1024 ** 2, rollbackReserveBytes: 192 * 1024 ** 2 },
    ...overrides
  };
}

test('v1439 binds the measured exception to the exact pilot archive and its own receipt', () => {
  const p = measuredPilot();
  assert.equal(validatePlan(p, PILOT_TARGET, PILOT_NOW), p.peakAdditionalBytes);
  const pilot = releaseBinding(PILOT_TARGET);
  assert.equal(pilot.root, '/opt/marketclaw/release-artifacts/1.4.39-55acd4f0');
  assert.notEqual(pilot.receipt, releaseBinding(PR115_TARGET).receipt);
  for (const changed of [
    { version: 'v1.4.40' }, { commit: TARGET.commit }, { digest: PR115_TARGET.digest },
    { corpId: 'different' }, { ownerApproved: false }, { offlineArchiveBytes: 339292159 },
    { offlineArchiveSHA256: '0'.repeat(64) }, { rollbackReserveBytes: p.rollbackPeakBytes - 1 },
    { peakAdditionalBytes: p.offlineArchiveBytes - 1 }, { evidence: [] }
  ]) {
    assert.throws(() => validatePlan({ ...p, ...changed }, { ...PILOT_TARGET, ...changed }, PILOT_NOW));
  }
});

test('v1439 enforces the current disk shortfall, remaining peak and rollback reserve at each stage', () => {
  const p = measuredPilot();
  const reserve = p.rollbackReserveBytes + 256 * 1024 ** 2;
  const minimum = p.peakAdditionalBytes + reserve;
  assert.equal(assessPilotSpace(p, minimum - 1, minimum - 1, PILOT_NOW).shortfallBytes, 1);
  assert.throws(() => checkCapacity(p, minimum - 1, minimum - 1, PILOT_NOW), /"shortfallBytes":1/);
  assert.doesNotThrow(() => checkCapacity(p, minimum, minimum, PILOT_NOW));
  assert.doesNotThrow(() => checkCapacity(p, minimum, minimum - p.offlineArchiveBytes, PILOT_NOW));
  assert.doesNotThrow(() => checkCapacity(p, minimum, reserve, PILOT_NOW));
  assert.throws(() => checkCapacity(p, minimum, reserve - 1, PILOT_NOW), /shortfall/);
  assert.throws(() => checkCapacity(p, minimum + GiB, minimum + GiB - p.peakAdditionalBytes - 1, PILOT_NOW), /growth/);
  assert.throws(() => checkCapacity(p, minimum, minimum + 1, Date.parse(p.expiresAt)), /expired/);
  const memoryMin = p.memory.additionalPeakBytes + p.memory.rollbackReserveBytes;
  assert.doesNotThrow(() => checkMemory(p, memoryMin, memoryMin));
  assert.throws(() => checkMemory(p, memoryMin - 1, memoryMin - 1), /rollback memory cannot fit/);
});

test('v1439 post-upload diagnostic logs the rejected check and its original samples without exposing errors or approval data', async () => {
  const vm = require('node:vm');
  const script = fs.readFileSync(path.join(__dirname, 'release-capacity-exception.cjs'), 'utf8');
  const approval = measuredPilot({ reason: 'DO_NOT_LOG_APPROVAL_REASON' });
  const { root, receipt } = releaseBinding(PILOT_TARGET);
  const archive = root + '/image.tar';
  const metadata = root + '/release-build.json';
  const approvalPath = root + '/capacity-exception.json';
  const argv = ['run', approvalPath, approval.version, approval.commit, approval.digest,
    root + '/release-formal-slot.sh', metadata, archive, root + '/image.tar.sha256',
    root + '/release-production-smoke.cjs'];
  const files = new Map([
    ['/var/lib/cloud/data/instance-id', approval.instanceId],
    [approvalPath, JSON.stringify(approval)],
    ['/opt/marketclaw/release-runner/production.env', [
      'MC_EXPECTED_ENTERPRISE_ID=' + approval.enterpriseId,
      'MC_EXPECTED_CORP_ID=' + approval.corpId,
      'MC_PUBLIC_URL=' + approval.publicUrl
    ].join('\n')],
    [metadata, JSON.stringify({ commitSHA: approval.commit, imageDigest: approval.digest,
      releaseTag: approval.version, offlineArchiveSHA256: approval.offlineArchiveSHA256 })],
    ['/proc/123/stat', '123 (node) S ' + '0 '.repeat(23)]
  ]);
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [PILOT_NOW])); }
    static now() { return PILOT_NOW; }
  }
  const required = 416 * 1024 ** 2;
  for (const [memory, check, code] of [
    [required - 1024, 'memory-budget', 'CHECK_REJECTED'],
    [required, 'receipt-create', 'EEXIST']
  ]) {
    const failures = [];
    let writes = 0;
    const syntheticFs = {
      existsSync: () => true,
      lstatSync: () => ({ uid: 0, mode: 0o600, isFile: () => true, isDirectory: () => true, isSymbolicLink: () => false }),
      statSync: value => value === archive
        ? { size: approval.offlineArchiveBytes, blocks: approval.offlineArchiveBytes / 512 }
        : { dev: 1 },
      readFileSync: (file, encoding) => {
        const value = file === '/proc/meminfo' ? 'MemAvailable:       ' + memory / 1024 + ' kB\n' : files.get(file);
        assert.equal(typeof value, 'string');
        return encoding ? value : Buffer.from(value);
      },
      writeFileSync: (file, _value, options) => {
        writes++;
        assert.equal(file, receipt);
        assert.equal(options.flag, 'wx');
        throw Object.assign(new Error('DO_NOT_LOG_PRIVATE_PATH'), { code: 'EEXIST' });
      }
    };
    const childProcess = {
      execFileSync: (cmd, args) => {
        if (cmd === 'df') return '/dev/root 12000000 4000000 8000000 34% /';
        if (args[0] === 'info') return '/var/lib/docker';
        return PR115_TARGET.digest;
      },
      spawn: () => assert.fail('no release process may start after gate rejection')
    };
    const mockRequire = name => name === 'node:fs' ? syntheticFs : name === 'node:child_process' ? childProcess : require(name);
    const operation = vm.runInNewContext(script + '\nmain(argv);', {
      require: mockRequire, module: { exports: {} }, Date: FixedDate, argv: [...argv],
      process: { platform: 'linux', getuid: () => 0, pid: 123 },
      console: { log() {}, error(value) { failures.push(value); } }
    });
    await assert.rejects(operation);
    assert.equal(writes, check === 'receipt-create' ? 1 : 0);
    assert.equal(failures.length, 1);
    const record = JSON.parse(failures[0]);
    assert.equal(record.stage, 'after-upload');
    assert.equal(record.check, check);
    assert.equal(record.code, code);
    assert.equal(record.at, new Date(PILOT_NOW).toISOString());
    assert.equal(record.freeBytes, 8000000 * 1024);
    assert.equal(record.archiveBytes, approval.offlineArchiveBytes);
    assert.equal(record.memoryAvailableBytes, memory);
    assert.equal(record.memoryRequiredBytes, required);
    assert.equal(record.shortfallBytes, 0);
    assert.doesNotMatch(failures[0], /DO_NOT_LOG|\/opt\/|approvedBy|sessionHash|instanceId/);
  }
});

test('v1.4.40 has the exact patch archive, a new one-use receipt and the v1.4.39 rollback image', () => {
  const fixed = releaseBinding(COMMAND_GET_TARGET);
  const previous = releaseBinding(PILOT_TARGET);
  assert.equal(fixed.pilot, true);
  assert.equal(fixed.root, '/opt/marketclaw/release-artifacts/1.4.40-5e210618');
  assert.equal(fixed.receipt, '/opt/marketclaw/release-runner/capacity-exceptions/yuanpei-v1440-command-get.json');
  assert.notEqual(fixed.receipt, previous.receipt);
  assert.equal(fixed.rollbackImage, 'sha256:ef7104e876597064eacdd688eb62c30cd702dbb91c3676be4d0eba222e5d539e');
  const now = Date.parse('2026-11-26T08:30:00Z');
  const current = {
    ...plan(), ...COMMAND_GET_TARGET,
    approvedAt: '2026-11-26T08:00:00Z', expiresAt: '2026-11-26T09:00:00Z',
    offlineArchiveBytes: fixed.archiveBytes, offlineArchiveSHA256: fixed.archiveSHA256,
    peakAdditionalBytes: 3 * 1024 ** 3, rollbackPeakBytes: 1, rollbackReserveBytes: 1024 ** 3,
    memory: { additionalPeakBytes: 224 * 1024 ** 2, rollbackPeakBytes: 128 * 1024 ** 2, rollbackReserveBytes: 192 * 1024 ** 2 }
  };
  assert.equal(validatePlan(current, COMMAND_GET_TARGET, now), current.peakAdditionalBytes);
  assert.throws(() => validatePlan({ ...current, offlineArchiveSHA256: previous.archiveSHA256 }, COMMAND_GET_TARGET, now), /wrong fixed offline archive hash/);
  assert.throws(() => validatePlan({ ...current, approvalId: PILOT_TARGET.approvalId }, COMMAND_GET_TARGET, now));
  assert.throws(() => validatePlan(current, { ...COMMAND_GET_TARGET, digest: PILOT_TARGET.digest }, now));
});
