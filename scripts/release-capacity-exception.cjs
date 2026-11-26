// One owner-approved release window. Default common.sh capacity rules are unchanged.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawn } = require('node:child_process');

const TARGET = Object.freeze({
  version: 'v1.4.31', commit: 'c750f9e2ec62d037587dda34680777576f67f561',
  digest: 'sha256:bd18c22670c67a22f606ccacabe4c74e1359e23ac919ffdf390c9cff6f5291e1',
  instanceId: '665f5c30-fa77-4a19-90be-e078c3203a32', publicUrl: 'https://market.zhengmu.cn',
  enterpriseId: 'cmuhz51bl0000ox0rj6jluaqv', corpId: 'wpBti9DwAAgfIfuGKWQFjrS5xVr0N42w',
  approvalId: 'yuanpei-v1431-20261107'
});
const ROOT = '/opt/marketclaw/release-artifacts/1.4.31-c750f9e2';
const RECEIPT = '/opt/marketclaw/release-runner/capacity-exceptions/yuanpei-v1431-20261107.json';
const PR115_TARGET = Object.freeze({
  ...TARGET,
  version: 'v1.4.38',
  commit: '35c7697944395ad94fd582f8273906c07109ea3c',
  digest: 'sha256:e24d409218d0f89fb58bcc9408ecaa00fddc49e193aadfe94f16067480bf18d5',
  approvalId: 'pr115-v1438-20261123'
});
const PR115_ROOT = '/opt/marketclaw/release-artifacts/1.4.38-35c76979';
const PR115_RECEIPT = '/opt/marketclaw/release-runner/capacity-exceptions/pr115-v1438-20261123.json';

const PILOT_TARGET = Object.freeze({
  ...TARGET,
  version: 'v1.4.39',
  commit: '55acd4f0d63ff2d11d8a4345291607c040813402',
  digest: 'sha256:71cf5ca5a4c7a167a5c712a1a8e842f561eefcad18cc019ffe3527eb039f84b6',
  approvalId: 'yuanpei-v1439-single-member'
});
const PILOT_ARCHIVE_BYTES = 339292160;
const PILOT_ARCHIVE_SHA256 = 'f6577f229178cfec130c57432de339f69e0129670c33b30e596156e55bd71dc3';
const PILOT_ROLLBACK_IMAGE = 'sha256:e24d409218d0f89fb58bcc9408ecaa00fddc49e193aadfe94f16067480bf18d5';
const DISK_STOP_MARGIN_BYTES = 256 * 1024 ** 2;

const COMMAND_GET_TARGET = Object.freeze({
  ...PILOT_TARGET,
  version: 'v1.4.40',
  commit: '5e21061809d6fa3991da13aae4f3cab24c148a9f',
  digest: 'sha256:593ac80131beabb7d885d3f09a3a29bb44512b3092060dfa4dfd910e8496d269',
  approvalId: 'yuanpei-v1440-command-get'
});

const MEASURED_PILOT_RELEASES = Object.freeze([
  {
    target: PILOT_TARGET,
    root: '/opt/marketclaw/release-artifacts/1.4.39-55acd4f0',
    receipt: '/opt/marketclaw/release-runner/capacity-exceptions/yuanpei-v1439-single-member.json',
    notBefore: '2026-11-25T00:00:00Z',
    archiveBytes: PILOT_ARCHIVE_BYTES,
    archiveSHA256: PILOT_ARCHIVE_SHA256,
    rollbackImage: PILOT_ROLLBACK_IMAGE
  },
  {
    target: COMMAND_GET_TARGET,
    root: '/opt/marketclaw/release-artifacts/1.4.40-5e210618',
    receipt: '/opt/marketclaw/release-runner/capacity-exceptions/yuanpei-v1440-command-get.json',
    notBefore: '2026-11-26T00:00:00Z',
    archiveBytes: 338148352,
    archiveSHA256: '078cc1a212e2882524edec675c77825ee554c91b58e36463208c0fadf66e2893',
    rollbackImage: 'sha256:ef7104e876597064eacdd688eb62c30cd702dbb91c3676be4d0eba222e5d539e'
  }
]);

function releaseBinding(identity) {
  const measured = MEASURED_PILOT_RELEASES.find(({ target }) =>
    identity.version === target.version && identity.commit === target.commit && identity.digest === target.digest);
  if (measured) return { ...measured, pilot: true, pr115: false };
  const pr115 = identity.version === PR115_TARGET.version &&
    identity.commit === PR115_TARGET.commit && identity.digest === PR115_TARGET.digest;
  return pr115
    ? { pr115, target: PR115_TARGET, root: PR115_ROOT, receipt: PR115_RECEIPT }
    : { pr115, target: TARGET, root: ROOT, receipt: RECEIPT };
}

const budgetKeys = ['imageCompressedBytes', 'imageUnpackedBytes', 'backupBytes', 'restoreBytes', 'migrationWalBytes', 'startupTemporaryBytes'];
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function validatePlan(plan, identity, now = Date.now()) {
  const { pr115, pilot, target, notBefore, archiveBytes, archiveSHA256 } = releaseBinding(identity);
  for (const key of ['version', 'commit', 'digest']) {
    assert.equal(identity[key], target[key], 'release outside one-time approval');
    assert.equal(plan[key], target[key], 'approval identity mismatch');
  }
  for (const key of ['instanceId', 'publicUrl', 'enterpriseId', 'corpId', 'approvalId']) assert.equal(plan[key], target[key]);
  assert.equal(plan.environment, 'production');
  assert.equal(plan.ownerApproved, true);
  for (const key of ['approvedBy', 'operator', 'reason']) assert.ok(typeof plan[key] === 'string' && plan[key].trim().length > 0 && plan[key].length <= 300);
  const issued = Date.parse(plan.approvedAt), expires = Date.parse(plan.expiresAt);
  assert.ok(Number.isFinite(issued) && Number.isFinite(expires) && issued <= now && now < expires, 'approval expired or not yet valid');
  assert.ok(issued >= Date.parse(pilot ? notBefore : pr115 ? '2026-11-23T00:00:00Z' : '2026-11-07T00:00:00Z') && expires - issued <= 2 * 3600000, 'window must be at most two hours');
  assert.ok(Array.isArray(plan.evidence) && plan.evidence.length > 0 && plan.evidence.every(x => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x)), 'measured evidence hashes required');
  if (pilot) {
    assert.equal(plan.offlineArchiveBytes, archiveBytes, 'wrong fixed offline archive size');
    assert.equal(plan.offlineArchiveSHA256, archiveSHA256, 'wrong fixed offline archive hash');
    assert.ok(Number.isSafeInteger(plan.peakAdditionalBytes) && plan.peakAdditionalBytes >= archiveBytes, 'missing measured simultaneous disk peak');
    assert.ok(Number.isSafeInteger(plan.rollbackPeakBytes) && plan.rollbackPeakBytes > 0, 'missing measured rollback disk peak');
    assert.ok(Number.isSafeInteger(plan.rollbackReserveBytes) && plan.rollbackReserveBytes >= plan.rollbackPeakBytes, 'disk reserve below measured rollback peak');
    validateMemory(plan);
    return plan.peakAdditionalBytes;
  }
  let required = 0;
  for (const key of budgetKeys) {
    assert.ok(Number.isSafeInteger(plan.budget?.[key]) && plan.budget[key] > 0, 'missing measured capacity component');
    required += plan.budget[key];
  }
  // Account for both compressed content and unpack staging, without counting any cleanup.
  required += plan.budget.imageCompressedBytes + plan.budget.imageUnpackedBytes;
  assert.ok(Number.isSafeInteger(required));
  if (pr115) {
    assert.ok(Number.isSafeInteger(plan.rollbackPeakBytes) && plan.rollbackPeakBytes >= plan.budget.backupBytes, 'missing measured rollback disk peak');
    assert.ok(Number.isSafeInteger(plan.rollbackReserveBytes) && plan.rollbackReserveBytes >= plan.rollbackPeakBytes, 'disk reserve below measured rollback peak');
    assert.ok(Number.isSafeInteger(plan.operationStartFreeBytes) && plan.operationStartFreeBytes > 0, 'missing initial disk measurement');
    validateMemory(plan);
  } else {
    assert.ok(plan.budget.imageCompressedBytes >= 1.25 * 1024 ** 3, 'approved compressed-space allowance understated');
    assert.ok(plan.budget.imageUnpackedBytes >= 1.25 * 1024 ** 3, 'approved unpacked-space allowance understated');
    assert.ok(Number.isSafeInteger(plan.rollbackReserveBytes) && plan.rollbackReserveBytes >= 4 * 1024 ** 3, 'rollback reserve below four GiB');
  }
  return required;
}

function validateMemory(plan) {
  const { additionalPeakBytes, rollbackPeakBytes, rollbackReserveBytes } = plan.memory || {};
  assert.ok([additionalPeakBytes, rollbackPeakBytes, rollbackReserveBytes].every(bytes => Number.isSafeInteger(bytes) && bytes > 0), 'missing measured memory budget');
  assert.ok(rollbackReserveBytes >= rollbackPeakBytes, 'memory reserve below measured rollback peak');
}

function assessPilotSpace(plan, baseline, free, now = Date.now()) {
  assert.equal(releaseBinding(plan).pilot, true, 'not the measured pilot');
  const peak = validatePlan(plan, plan, now);
  assert.ok([baseline, free].every(bytes => Number.isSafeInteger(bytes) && bytes >= 0), 'missing live root filesystem measurement');
  const observedGrowthBytes = Math.max(0, baseline - free);
  const reserve = plan.rollbackReserveBytes + DISK_STOP_MARGIN_BYTES;
  const total = peak + reserve;
  assert.ok(Number.isSafeInteger(total), 'measured capacity budget overflow');
  const requiredBytes = Math.max(total - observedGrowthBytes, reserve);
  return { freeBytes: free, requiredBytes, shortfallBytes: Math.max(0, requiredBytes - free), observedGrowthBytes, peakBytes: peak };
}

function checkCapacity(plan, baseline, free, now = Date.now()) {
  const required = validatePlan(plan, plan, now);
  assert.ok(Number.isSafeInteger(free) && free >= 0 && Number.isSafeInteger(baseline));
  if (releaseBinding(plan).pilot) {
    const space = assessPilotSpace(plan, baseline, free, now);
    assert.ok(space.shortfallBytes === 0, 'measured window space shortfall: ' + JSON.stringify(space));
    assert.ok(space.observedGrowthBytes <= space.peakBytes, 'live growth exceeded measured pilot peak');
    return;
  }
  assert.ok(baseline >= required + plan.rollbackReserveBytes, 'dynamic peak plus rollback reserve cannot fit');
  assert.ok(free >= plan.rollbackReserveBytes + DISK_STOP_MARGIN_BYTES, 'dynamic reserve early-stop threshold');
  assert.ok(baseline - free <= required, 'observed growth exceeds measured budget');
  const operationStart = plan.operationStartFreeBytes ?? baseline;
  assert.ok(Number.isSafeInteger(operationStart) && operationStart >= 0, 'invalid operation-start measurement');
  if (releaseBinding(plan).pr115) {
    assert.ok(Math.max(baseline, operationStart) - free <= required, 'approved measured growth ceiling exceeded');
  } else {
    assert.ok(Math.max(baseline, operationStart) - free <= 3.5 * 1024 ** 3, 'owner-approved v1431 growth ceiling exceeded');
  }
}

function checkMemory(plan, baseline, free) {
  const { pr115, pilot } = releaseBinding(plan);
  if (!pr115 && !pilot) return;
  const { additionalPeakBytes, rollbackReserveBytes } = plan.memory;
  assert.ok([baseline, free].every(bytes => Number.isSafeInteger(bytes) && bytes > 0), 'missing live memory measurement');
  assert.ok(baseline >= additionalPeakBytes + rollbackReserveBytes, 'measured startup peak plus rollback memory cannot fit');
  assert.ok(free >= rollbackReserveBytes && baseline - free <= additionalPeakBytes, 'live memory reserve or measured peak exceeded');
}

function availableMemoryBytes(measured) {
  if (!measured) return undefined;
  const match = /^MemAvailable:\s+(\d+)\s+kB$/m.exec(fs.readFileSync('/proc/meminfo', 'utf8'));
  assert.ok(match, 'MemAvailable unavailable');
  return Number(match[1]) * 1024;
}

function artifactSource(archive, checksum, root = ROOT) {
  if (archive === '-' && checksum === '-') return 'registry';
  assert.equal(archive, root + '/image.tar', 'offline archive outside exact release');
  assert.equal(checksum, root + '/image.tar.sha256', 'offline checksum outside exact release');
  return 'offline';
}

function availableBytes() {
  const rows = execFileSync('df', ['-Pk', '/'], { encoding: 'utf8', timeout: 5000 }).trim().split('\n');
  const fields = rows.at(-1).trim().split(/\s+/);
  assert.ok(/^\d+$/.test(fields[3]));
  return Number(fields[3]) * 1024;
}
function privateFile(file) {
  const stat = fs.lstatSync(file);
  assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.uid === 0 && (stat.mode & 0o077) === 0, 'root-private regular file required');
  return fs.readFileSync(file);
}
function hostCheck() {
  assert.equal(process.platform, 'linux'); assert.equal(process.getuid(), 0);
  assert.equal(fs.readFileSync('/var/lib/cloud/data/instance-id', 'utf8').trim(), TARGET.instanceId, 'wrong host');
}
function checkPilotHostResources(rollbackImage) {
  const dockerRoot = execFileSync('docker', ['info', '--format', '{{.DockerRootDir}}'], { encoding: 'utf8', timeout: 5000 }).trim();
  assert.ok(path.isAbsolute(dockerRoot), 'missing Docker root');
  const expectedDevice = fs.statSync('/').dev;
  for (const dir of ['/opt/marketclaw/release-artifacts', '/opt/marketclaw/backups', dockerRoot, '/var/lib/containerd']) {
    assert.equal(fs.statSync(dir).dev, expectedDevice, 'pilot storage is outside the measured root filesystem');
  }
  const rollback = execFileSync('docker', ['image', 'inspect', '--format', '{{.Id}}', rollbackImage], { encoding: 'utf8', timeout: 5000 }).trim();
  assert.equal(rollback, rollbackImage, 'retained rollback image is unavailable');
}
function birth(pid) { return fs.readFileSync('/proc/' + pid + '/stat', 'utf8').split(') ').at(-1).split(' ')[19]; }
function consumeOnce(file, record) {
  fs.writeFileSync(file, JSON.stringify(record), { flag: 'wx', mode: 0o600 });
}
function checkReceipt(record, plan, session, now, actualBirth) {
  assert.equal(record.status, 'RUNNING', 'exception ended');
  assert.equal(record.sessionHash, hash(session || ''), 'different invocation');
  assert.equal(record.planHash, hash(JSON.stringify(plan)), 'plan changed');
  assert.equal(record.parentBirth, actualBirth, 'supervisor no longer owns this window');
  validatePlan(plan, plan, now);
}

function reportPilotCheckFailure(stage, check, readings, error) {
  const osCodes = ['EACCES', 'EAGAIN', 'EBUSY', 'EEXIST', 'EIO', 'ENOENT', 'ENOSPC', 'EPERM', 'EROFS', 'ETIMEDOUT'];
  const code = osCodes.includes(error?.code) ? error.code
    : error?.code === 'ERR_ASSERTION' ? 'CHECK_REJECTED' : 'CHECK_ERROR';
  const safeReadings = Object.fromEntries([
    'freeBytes', 'requiredBytes', 'shortfallBytes', 'observedGrowthBytes', 'peakBytes', 'baselineBytes',
    'archiveBytes', 'archiveAllocatedBytes', 'memoryAvailableBytes', 'memoryRequiredBytes', 'memoryBaselineBytes'
  ].map(key => [key, Number.isSafeInteger(readings[key]) && readings[key] >= 0 ? readings[key] : null]));
  console.error(JSON.stringify({ stage, status: 'FAIL', at: new Date().toISOString(), check, code, ...safeReadings }));
}

async function main(args) {
  const mode = args.shift();
  if (mode === 'validate') {
    const [file, version, commit, digest] = args;
    validatePlan(JSON.parse(fs.readFileSync(file, 'utf8')), { version, commit, digest });
    console.log('capacityExceptionIdentity=PASS dynamicMeasurement=PENDING'); return;
  }
  hostCheck();
  if (mode === 'preflight') {
    const [version, commit, digest, payload] = args;
    const identity = { version, commit, digest };
    const binding = releaseBinding(identity);
    assert.equal(binding.pilot, true, 'preflight target not permitted');
    const plan = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
    validatePlan(plan, identity);
    assert.ok(!fs.existsSync(binding.receipt), 'pilot window approval already consumed');
    checkPilotHostResources(binding.rollbackImage);
    const free = availableBytes();
    const space = assessPilotSpace(plan, free, free);
    const memory = availableMemoryBytes(true);
    console.log(JSON.stringify({ stage: 'before-upload', ...space, memoryAvailableBytes: memory }));
    checkCapacity(plan, free, free);
    checkMemory(plan, memory, memory);
    return;
  }
  if (mode === 'check') {
    const [version, commit, digest] = args;
    const { pr115, pilot, receipt, rollbackImage } = releaseBinding({ version, commit, digest });
    const readings = {};
    let check = 'receipt-verify';
    try {
      assert.equal(process.env.MARKETCLAW_CAPACITY_EXCEPTION_RECEIPT, receipt);
      const record = JSON.parse(privateFile(receipt));
      validatePlan(record.plan, { version, commit, digest });
      checkReceipt(record, record.plan, process.env.MARKETCLAW_CAPACITY_EXCEPTION_SESSION, Date.now(), birth(record.parentPid));
      if (pilot) {
        readings.baselineBytes = record.baseline;
        readings.peakBytes = record.plan.peakAdditionalBytes;
        readings.memoryBaselineBytes = record.baselineMemory;
        readings.memoryRequiredBytes = Math.max(record.plan.memory.rollbackReserveBytes,
          record.baselineMemory - record.plan.memory.additionalPeakBytes);
        check = 'host-resources';
        checkPilotHostResources(rollbackImage);
      }
      check = 'disk-reading';
      readings.freeBytes = availableBytes();
      check = 'disk-budget';
      checkCapacity(record.plan, record.baseline, readings.freeBytes);
      check = 'memory-reading';
      readings.memoryAvailableBytes = availableMemoryBytes(pr115 || pilot);
      check = 'memory-budget';
      checkMemory(record.plan, record.baselineMemory, readings.memoryAvailableBytes);
    } catch (error) {
      if (pilot) reportPilotCheckFailure('release-step', check, readings, error);
      throw error;
    }
    console.log('capacityExceptionDynamicGate=PASS'); return;
  }
  assert.equal(mode, 'run');
  const [file, version, commit, digest, runner, metadata, archive, checksum, smoke] = args;
  const { pr115, pilot, target, root, receipt, archiveBytes, archiveSHA256, rollbackImage } = releaseBinding({ version, commit, digest });
  const profilePath = '/opt/marketclaw/release-runner/production.env';
  const readings = {};
  let check = 'artifact-paths';
  let plan, baseline, session, record;
  try {
    assert.equal(file, root + '/capacity-exception.json');
    assert.equal(runner, root + '/release-formal-slot.sh');
    assert.equal(metadata, root + '/release-build.json');
    assert.equal(smoke, root + '/release-production-smoke.cjs');
    check = 'artifact-files';
    const source = artifactSource(archive, checksum, root);
    if (pilot) assert.equal(source, 'offline', 'pilot requires the fixed offline archive');
    if (source === 'offline') {
      // The existing runner checks the checksum and the official archive identity.
      // Reject aliases and externally writable input before creating a one-use receipt.
      for (const p of [archive, checksum]) {
        const st = fs.lstatSync(p);
        assert.ok(st.isFile() && !st.isSymbolicLink() && st.uid === 0 && (st.mode & 0o077) === 0, 'root-private offline input required');
      }
    }
    check = 'receipt-directory';
    for (const p of [root, path.dirname(receipt)]) {
      if (!fs.existsSync(p)) fs.mkdirSync(p, { mode: 0o700 });
      const st = fs.lstatSync(p); assert.ok(st.isDirectory() && !st.isSymbolicLink() && st.uid === 0 && (st.mode & 0o022) === 0);
    }
    check = 'approval';
    plan = JSON.parse(privateFile(file));
    validatePlan(plan, { version, commit, digest });
    if (pilot) {
      readings.peakBytes = plan.peakAdditionalBytes;
      readings.memoryRequiredBytes = plan.memory.additionalPeakBytes + plan.memory.rollbackReserveBytes;
    }
    check = 'deployment-profile';
    const profile = privateFile(profilePath).toString('utf8');
    for (const [key, expected] of Object.entries({ MC_EXPECTED_ENTERPRISE_ID: target.enterpriseId, MC_EXPECTED_CORP_ID: target.corpId, MC_PUBLIC_URL: target.publicUrl })) {
      const lines = profile.split(/\r?\n/).filter(line => line.startsWith(key + '='));
      assert.equal(lines.length, 1, 'ambiguous production identity');
      const raw = lines[0].slice(key.length + 1);
      assert.ok([expected, `'${expected}'`, `"${expected}"`].includes(raw), 'wrong enterprise deployment profile');
    }
    check = 'artifact-identity';
    const identity = JSON.parse(fs.readFileSync(metadata, 'utf8'));
    assert.equal(identity.commitSHA, commit); assert.equal(identity.imageDigest, digest); assert.equal(identity.releaseTag, version);
    check = 'disk-reading';
    const free = availableBytes();
    readings.freeBytes = free;
    baseline = free;
    if (pilot) {
      check = 'host-resources';
      checkPilotHostResources(rollbackImage);
      check = 'archive-allocation';
      const archiveStat = fs.statSync(archive);
      readings.archiveBytes = archiveStat.size;
      assert.equal(archiveStat.size, archiveBytes, 'uploaded pilot archive size mismatch');
      assert.equal(identity.offlineArchiveSHA256, archiveSHA256, 'uploaded pilot archive identity mismatch');
      const uploadBytes = archiveStat.blocks * 512;
      readings.archiveAllocatedBytes = uploadBytes;
      assert.ok(Number.isSafeInteger(uploadBytes) && uploadBytes >= archiveStat.size && uploadBytes <= archiveStat.size + 64 * 1024, 'uploaded pilot archive allocation does not match the measured transport');
      baseline += uploadBytes;
      readings.baselineBytes = baseline;
      check = 'disk-budget';
      const space = assessPilotSpace(plan, baseline, free);
      Object.assign(readings, space);
      console.log(JSON.stringify({ stage: 'after-upload', ...space }));
    }
    check = 'disk-budget';
    checkCapacity(plan, baseline, free);
    check = 'memory-reading';
    const baselineMemory = availableMemoryBytes(pr115 || pilot);
    readings.memoryAvailableBytes = readings.memoryBaselineBytes = baselineMemory;
    check = 'memory-budget';
    checkMemory(plan, baselineMemory, baselineMemory);
    check = 'supervisor-identity';
    session = crypto.randomBytes(32).toString('hex');
    record = { status: 'RUNNING', startedAt: new Date().toISOString(), parentPid: process.pid, parentBirth: birth(process.pid), sessionHash: hash(session), planHash: hash(JSON.stringify(plan)), plan, baseline, minimumFreeBytes: free };
    // A fixed, non-deleted receipt prevents reusing this approval even after failure.
    if (pr115 || pilot) Object.assign(record, { baselineMemory, minimumMemoryBytes: baselineMemory });
    check = 'receipt-create';
    consumeOnce(receipt, record);
  } catch (error) {
    if (pilot) reportPilotCheckFailure('after-upload', check, readings, error);
    throw error;
  }
  let child, timer, cancelled = false;
  const stop = () => {
    if (cancelled) return;
    cancelled = true;
    clearInterval(timer);
    // Signal once: the runner needs its reserved space and time to roll back
    // the application. Repeated signals would interrupt that recovery.
    if (child?.pid) { try { process.kill(-child.pid, 'SIGTERM'); } catch {} }
  };
  const signals = ['SIGTERM', 'SIGINT', 'SIGHUP'];
  for (const signal of signals) process.on(signal, stop);
  try {
    child = spawn('sh', [runner, version, commit, metadata, archive, checksum, smoke, digest], {
      detached: true, stdio: 'inherit', env: { ...process.env, MARKETCLAW_FORMAL_SLOT_PROFILE: profilePath, MARKETCLAW_CAPACITY_EXCEPTION_RECEIPT: receipt, MARKETCLAW_CAPACITY_EXCEPTION_SESSION: session }
    });
    timer = setInterval(() => {
      const sample = { baselineBytes: baseline, peakBytes: plan.peakAdditionalBytes,
        memoryBaselineBytes: record.baselineMemory };
      if (pilot) sample.memoryRequiredBytes = Math.max(plan.memory.rollbackReserveBytes,
        record.baselineMemory - plan.memory.additionalPeakBytes);
      let check = 'disk-reading';
      try {
        const free = availableBytes(); record.minimumFreeBytes = Math.min(free, record.minimumFreeBytes);
        sample.freeBytes = free;
        check = 'disk-budget';
        checkCapacity(plan, baseline, free);
        check = 'memory-reading';
        const freeMemory = availableMemoryBytes(pr115 || pilot);
        sample.memoryAvailableBytes = freeMemory;
        if (pr115 || pilot) record.minimumMemoryBytes = Math.min(freeMemory, record.minimumMemoryBytes);
        check = 'memory-budget';
        checkMemory(plan, record.baselineMemory, freeMemory);
      } catch (error) {
        if (pilot) reportPilotCheckFailure('supervisor', check, sample, error);
        console.error('capacityExceptionDynamicGate=FAIL supervisor stopping this release only');
        stop();
      }
    }, 1000);
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
    process.exitCode = cancelled || code !== 0 ? 1 : 0;
  } finally {
    clearInterval(timer);
    for (const signal of signals) process.removeListener(signal, stop);
    record.status = 'ENDED'; record.endedAt = new Date().toISOString(); record.cancelled = cancelled;
    fs.writeFileSync(receipt, JSON.stringify(record), { mode: 0o600 });
  }
}
function reportFailure(error) {
  const message = String(error && error.message);
  if (message.startsWith('measured window space shortfall: ')) console.error(message);
  console.error('capacityException=FAIL closed; inspect non-secret approval and budget evidence');
  process.exitCode = 1;
}

module.exports = { TARGET, PR115_TARGET, PILOT_TARGET, COMMAND_GET_TARGET, releaseBinding, validatePlan, assessPilotSpace, checkCapacity, checkMemory, availableMemoryBytes, checkReceipt, consumeOnce, hash, artifactSource };
if (require.main === module && process.argv[1] !== '-') main(process.argv.slice(2)).catch(reportFailure);
