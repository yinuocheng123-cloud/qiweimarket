const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const ps = path.join(root, "scripts/release-production.ps1");
const psSource = fs.readFileSync(ps, "utf8");
const remote = fs.readFileSync(path.join(root, "deployment/shared-host/scripts/release-formal-slot.sh"), "utf8");

test("one-click entry exposes the complete ordered plan without external writes", () => {
  const declaration = psSource.match(/\$stages\s*=\s*@\(([^)]+)\)/);
  assert.ok(declaration, "ordered stage declaration missing");
  const stages = [...declaration[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(stages, ["local-gate", "push-branch", "github-pr-gate", "immutable-tag", "github-image", "artifact-verify", "server-backup-and-restore", "candidate", "production", "post-acceptance"]);
  assert.match(psSource, /if \(\$PlanOnly\) \{ Write-Output \('oneClickPlan=' \+ \(\$stages -join ' -> '\)\); exit 0 \}/);
});

test("remote entry is fail-closed, restores backup, and rolls back only the MarketClaw app", () => {
  for (const marker of ["FORMAL_RELEASE_APPROVED", "database.dump", "pg_restore", "migrate deploy", "old_index", "new_index", "rollback()", "sourceDatabaseRestored=false", "$knowledge_count_before|1|1"]) assert.match(remote, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(remote, /docker system prune|docker volume rm|DROP TABLE|git pull|git clone/);
});

test("release inputs reject traversal and unsupported versions before operations", () => {
  assert.match(remote, /\^v\[0-9\]\+\\\.\[0-9\]\+\\\.\[0-9\]\+\$/);
  assert.match(remote, /\/opt\/marketclaw\/\*/);
  assert.match(remote, /metadata is not in exact release directory/);
});

test("actual restore-network shell path rejects unsafe reuse and preserves borrowed networks", () => {
  const segment = remote.slice(remote.indexOf('restore_name='), remote.indexOf('docker run -d --name "$restore_name"'));
  const shell = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/sh';
  function run(network, facts = 'true|0', existing = false) {
    const script = `set -eu\nexec 3>&2\nversion=v1.4.12\nMC_RESTORE_NETWORK='${network}'\n` +
      `docker() { printf 'CALL:%s\\n' "$*" >&3; case "$*" in inspect*) return ${existing ? 0 : 1};; 'network inspect'*) printf '%s\\n' '${facts}';; esac; }\n` + segment;
    return spawnSync(shell, ['-s'], { input: script.replace(/\r/g, ''), encoding: 'utf8' });
  }
  const borrowed = run('marketclaw-restore-existing');
  assert.equal(borrowed.status, 0, borrowed.stderr);
  assert.match(borrowed.stderr, /CALL:rm -f marketclaw-1.4.12-restore-check/);
  assert.doesNotMatch(borrowed.stderr, /CALL:network (create|rm)/);
  const created = run('');
  assert.equal(created.status, 0, created.stderr);
  assert.match(created.stderr, /CALL:network create --internal marketclaw-1.4.12-restore-check-network/);
  assert.match(created.stderr, /CALL:network rm marketclaw-1.4.12-restore-check-network/);
  for (const [network, facts, existing] of [['shared', 'true|0', false], ['marketclaw-restore-existing', 'false|0', false], ['marketclaw-restore-existing', 'true|1', false], ['marketclaw-restore-existing', 'true|0', true]]) {
    const denied = run(network, facts, existing);
    assert.equal(denied.status, 1, denied.stderr);
    assert.doesNotMatch(denied.stderr, /CALL:(rm|network (create|rm))/);
  }
});

test("other project snapshots compare stable identity and health rather than elapsed uptime", () => {
  assert.match(remote, /\{\{\.State.Status\}\}/);
  assert.match(remote, /\{\{\.State.Health.Status\}\}/);
  assert.doesNotMatch(remote, /\{\{\.Status\}\}/);
  assert.match(remote, /cmp -s "\$backup\/unrelated-before.txt" "\$backup\/unrelated-after.txt"/);
});

test("restore waits for final TCP server, and separate attempts never overwrite backups", () => {
  assert.match(remote, /pg_isready -h 127\.0\.0\.1 -U postgres -d restore_check/);
  assert.match(remote, /-predeploy-\$\(date -u \+%Y%m%dT%H%M%SZ\)/);
  assert.match(remote, /\[ ! -e "\$backup" \]/);
});

test("production acceptance uses the existing authorization schema field", () => {
  const schema = fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf8');
  assert.match(schema, /model WecomAuthorization \{[\s\S]*?authorizationStatus\s+String/);
  assert.match(remote, /AND "authorizationStatus"='active'/);
  assert.doesNotMatch(remote, /AND status='active'/);
});

test("official archive identity accepts platform/config IDs but rejects substituted artifacts", () => {
  const vm = require('node:vm');
  const crypto = require('node:crypto');
  const body = remote.split("<<'ARCHIVE_IDENTITY'\n")[1].split('\nARCHIVE_IDENTITY')[0];
  const config = 'sha256:' + '1'.repeat(64);
  const bytes = Buffer.from(JSON.stringify({ config: { digest: config } }));
  const digest = 'sha256:' + crypto.createHash('sha256').update(bytes).digest('hex');
  const tag = 'ghcr.io/yinuocheng123-cloud/marketclaw:v1.4.12';
  const hash = '2'.repeat(64);
  function run(loaded = digest, suppliedHash = hash, corrupt = false, declaredTag = tag) {
    const index = { manifests: [{ digest, annotations: { 'io.containerd.image.name': declaredTag } }] };
    vm.runInNewContext(body, {
      process: { argv: ['node', '-', 'metadata', 'archive', loaded, suppliedHash] }, console: { log() {} },
      require(name) {
        if (name === 'node:fs') return { readFileSync: () => JSON.stringify({ offlineArchiveSHA256: hash, imageTag: tag }) };
        if (name === 'node:child_process') return { execFileSync(cmd, args) { assert.equal(cmd, 'tar'); assert.equal(args[1], 'archive'); return args[2] === 'index.json' ? Buffer.from(JSON.stringify(index)) : corrupt ? Buffer.from('{}') : bytes; } };
        return require(name);
      }
    });
  }
  run(); run(config);
  assert.throws(() => run('sha256:' + '3'.repeat(64)), /loaded image differs/);
  assert.throws(() => run(digest, '4'.repeat(64)), /archive SHA mismatch/);
  assert.throws(() => run(digest, hash, true));
  assert.throws(() => run(digest, hash, false, 'another-project:v1'));
});
