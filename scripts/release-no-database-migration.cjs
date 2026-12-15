'use strict';

// This guard is specific to the V2 application artifact and its v1.4.41 baseline.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const SCHEMA_SHA256 = '1a70ecac60aa015e47526d6094491697d2b8e1b9d78282b0b40d68c09029b9a0';
const MIGRATION_TREE_SHA256 = '5659690734371ed7d6ea1e34826881109c665c8131e497aa3dad32b245f5f487';
const MIGRATION_COUNT = 31;
// These four existing ledger rows were verified against the CRLF serialization
// of their pinned SQL bytes. New or otherwise different checksums are rejected.
const VERIFIED_CRLF = new Map([
  ['20260921170000_user_auth_version', '3ebf86fdfb548ffaec04cb6497bf6af25530f1b87f43948ac359d4b8a6000a46'],
  ['20260923110000_sales_followup_drafts', '492c627a2ca88de8964a88a7f8431765fa99e154cd57e9aa3734b22b70c4e405'],
  ['20260923140000_wecom_customer_origin', '414815c58b4736832a72db0096e9c2c269afa4a1f207b2a5eb2e73f5ec17cdb8'],
  ['20260926150000_platform_enterprise_impersonation', '617646d8adf4ce08073458695d958c7e3d5a2867eb958615f7b8dd80c348eab4'],
]);
const ADVANTAGE_FINGERPRINT = 'c7a58ec8c12b3004';
const sha256 = content => createHash('sha256').update(content).digest('hex');
const hexHash = /^[a-f0-9]{64}$/;

function listMigrationFiles(root, directory = '') {
  const files = [];
  for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
    const relative = directory ? directory + '/' + entry.name : entry.name;
    if (entry.isDirectory()) files.push(...listMigrationFiles(root, relative));
    else if (entry.isFile()) files.push([relative, sha256(fs.readFileSync(path.join(root, relative)))]);
    else throw new Error('MIGRATION_TREE_UNSAFE_ENTRY');
  }
  return files;
}

function verifyPrisma(snapshot) {
  if (snapshot.schema !== SCHEMA_SHA256) throw new Error('SCHEMA_DIFF');
  if (sha256(JSON.stringify(snapshot.files)) !== MIGRATION_TREE_SHA256) throw new Error('MIGRATION_DIFF');
  const migrations = new Map(
    snapshot.files
      .filter(([file]) => /^[^/]+\/migration\.sql$/.test(file))
      .map(([file, checksum]) => [file.split('/')[0], checksum])
  );
  if (migrations.size !== MIGRATION_COUNT) throw new Error('MIGRATION_COUNT');
  return migrations;
}

function snapshotPrisma(directory) {
  const schema = path.join(directory, 'schema.prisma');
  const migrations = path.join(directory, 'migrations');
  if (!fs.lstatSync(schema).isFile() || !fs.lstatSync(migrations).isDirectory()) {
    throw new Error('PRISMA_UNSAFE_ENTRY');
  }
  const snapshot = {
    schema: sha256(fs.readFileSync(schema)),
    files: listMigrationFiles(migrations).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0),
  };
  verifyPrisma(snapshot);
  return snapshot;
}

function verifyLedger(ledger, snapshot) {
  const expected = verifyPrisma(snapshot);
  if (ledger.readOnly !== 'on' || !Array.isArray(ledger.rows) || !hexHash.test(ledger.fingerprint) ||
      ledger.rows.length !== MIGRATION_COUNT) throw new Error('MIGRATION_LEDGER_INVALID');
  for (const row of ledger.rows) {
    if (!row || typeof row.checksum !== 'string') throw new Error('MIGRATION_LEDGER_INVALID');
    const rawChecksum = expected.get(row.name);
    const approvedCrlfChecksum = VERIFIED_CRLF.get(row.name);
    if (!rawChecksum || (row.checksum !== rawChecksum && row.checksum !== approvedCrlfChecksum) ||
        row.finished !== true || row.reverted !== false || !Number.isInteger(row.steps) || row.steps < 0) {
      throw new Error('MIGRATION_LEDGER_INVALID');
    }
    expected.delete(row.name);
  }
  return ledger.fingerprint;
}

function verifyTenant(tenantId) {
  if (typeof tenantId !== 'string' || sha256(tenantId.trim()).slice(0, 16) !== ADVANTAGE_FINGERPRINT) {
    throw new Error('TENANT_ALLOWLIST_MISMATCH');
  }
}

function validateMounts(rootMount, snapshotMount, rootDisks, snapshotDisks) {
  const network = new Set(['nfs', 'nfs4', 'cifs']);
  if (rootMount.target !== '/' || snapshotMount.target === '/' || !rootMount['maj:min'] ||
      !snapshotMount['maj:min'] || rootMount['maj:min'] === snapshotMount['maj:min'] || !rootDisks.size ||
      (!network.has(snapshotMount.fstype) &&
        (!snapshotDisks.size || [...snapshotDisks].some(disk => rootDisks.has(disk))))) {
    throw new Error('CONFIG_SNAPSHOT_ON_ROOT_DISK_OR_UNVERIFIED');
  }
}

// Accept an existing private mount on separate backing disks or a distinct
// remote filesystem. Reject bind mounts/partitions backed by the root disk.
function verifySnapshotRoot(directory) {
  if (!/^(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)+$/.test(directory) || fs.realpathSync(directory) !== directory) {
    throw new Error('CONFIG_SNAPSHOT_ROOT_INVALID');
  }
  const stat = fs.statSync(directory);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o777) !== 0o700) {
    throw new Error('CONFIG_SNAPSHOT_ROOT_NOT_PRIVATE');
  }
  const run = (tool, args) => execFileSync(tool, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  function mountAt(target) {
    const { filesystems } = JSON.parse(run('findmnt', ['-J', '-l', '-o', 'TARGET,FSTYPE,MAJ:MIN', '--target', target]));
    if (filesystems.length !== 1) throw new Error('CONFIG_SNAPSHOT_MOUNT_UNVERIFIED');
    return filesystems[0];
  }
  function disksFor(mount) {
    if (!/^\d+:\d+$/.test(mount['maj:min']) || !fs.existsSync('/dev/block/' + mount['maj:min'])) return new Set();
    const devices = run('lsblk', ['-s', '-n', '-r', '-o', 'TYPE,MAJ:MIN', '/dev/block/' + mount['maj:min']]);
    return new Set(devices.trim().split('\n').map(line => line.trim().split(/\s+/))
      .filter(([type]) => type === 'disk').map(([, id]) => id));
  }
  const rootMount = mountAt('/');
  const snapshotMount = mountAt(directory);
  validateMounts(rootMount, snapshotMount, disksFor(rootMount), disksFor(snapshotMount));
}

function main([command, argument]) {
  if (command === 'snapshot') {
    process.stdout.write(JSON.stringify(snapshotPrisma('prisma')));
  } else if (command === 'ledger') {
    const snapshot = JSON.parse(fs.readFileSync(argument, 'utf8'));
    process.stdout.write(verifyLedger(JSON.parse(fs.readFileSync(0, 'utf8')), snapshot));
  } else if (command === 'tenant') {
    const config = JSON.parse(fs.readFileSync(0, 'utf8'));
    verifyTenant(config.services?.app?.environment?.WECOM_FORMAL_DIAGNOSTIC_TENANT_ID);
  } else if (command === 'runtime-tenant') {
    verifyTenant(fs.readFileSync(0, 'utf8'));
  } else if (command === 'snapshot-root') {
    verifySnapshotRoot(argument);
  } else {
    throw new Error('UNKNOWN_GUARD_OPERATION');
  }
}

const isImageProbe = module.id === '[stdin]' && process.argv[1] === '-' && process.argv[2] === 'snapshot';
if (require.main === module || isImageProbe) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    // Never print error details from database payloads, environment or paths.
    const label = /^[A-Z_]+$/.test(error.message) ? error.message : 'NO_MIGRATION_GUARD_FAILED';
    process.stderr.write('releaseGuard=' + label + '\n');
    process.exitCode = 1;
  }
}

module.exports = { snapshotPrisma, verifyPrisma, verifyLedger, validateMounts };
