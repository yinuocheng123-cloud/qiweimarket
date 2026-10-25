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
  assert.deepEqual(stages, ["local-gate", "push-branch", "github-pr-gate", "immutable-tag", "github-image", "server-capacity-before-transfer", "artifact-verify", "server-backup-and-restore", "candidate", "production", "post-acceptance"]);
  assert.match(psSource, /if \(\$PlanOnly\) \{ Write-Output \('oneClickPlan=' \+ \(\$stages -join ' -> '\)\); exit 0 \}/);
});

test('formal entry actually rejects low capacity before any operation; exact thresholds continue', () => {
  const os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketclaw-capacity-gate-'));
  const shell = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/sh';
  try {
    const common = fs.readFileSync(path.join(root, 'deployment/shared-host/scripts/common.sh'), 'utf8').replace(/\r/g, '');
    fs.writeFileSync(path.join(dir, 'common.sh'), common);
    fs.writeFileSync(path.join(dir, 'release-formal-slot.sh'), remote.replace(/\r/g, ''));
    const prefix = 'Filesystem 1024-blocks Used Available Capacity Mounted on\n';
    function run(available, percent, failure = false) {
      const script = `df() { printf '%s\\n' '${prefix}/dev/mock 200000000 100000000 ${available} ${percent}% /'; return ${failure ? 1 : 0}; }\n. ./release-formal-slot.sh\n`;
      return spawnSync(shell, ['-c', script, './release-formal-slot.sh'], { cwd: dir, encoding: 'utf8' });
    }
    for (const [free, use, failure] of [[36700159, 70], [36700160, 71], [13377804, 89], ['bad', 60], [40000000, 60, true]]) {
      const denied = run(free, use, failure);
      assert.equal(denied.status, 1, denied.stderr); assert.match(denied.stderr, /capacityGate=FAIL/);
      assert.doesNotMatch(denied.stderr, /usage:|missing release input/);
    }
    const accepted = run(36700160, 70);
    assert.equal(accepted.status, 2, accepted.stderr); assert.match(accepted.stdout, /capacityGate=PASS/);
    assert.match(accepted.stderr, /usage: release-formal-slot/);
    for (const target of ['docker compose --env-file "$release/.candidate.env" -f "$MC_CANDIDATE_ROOT/compose.yml" -f "$MC_CANDIDATE_ROOT/compose.network.yml" run --rm --no-deps --entrypoint node app node_modules/prisma/build/index.js migrate deploy', 'if ! docker compose --env-file "$release/.active.env"']) {
      const at = remote.indexOf(target); assert.ok(at > 0); assert.ok(remote.slice(0, at).trimEnd().endsWith('capacity_gate'));
      const guarded = remote.slice(remote.lastIndexOf('capacity_gate', at), at) + 'printf NEXT_OPERATION';
      for (const [free, use, pass] of [[36700159, 70, false], [40000000, 71, false], [36700160, 70, true]]) {
        const result = spawnSync(shell, ['-s'], { cwd: dir, input: `set -eu\n. ./common.sh\ndf() { printf '%s\\n' '${prefix}/dev/mock 200000000 100000000 ${free} ${use}% /'; }\n${guarded}`, encoding: 'utf8' });
        assert.equal(result.status, pass ? 0 : 1); assert.equal(result.stdout.includes('NEXT_OPERATION'), pass);
      }
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('PowerShell transport invokes the actual capacity preflight and halts downstream on rejection', () => {
  const os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketclaw-transport-gate-'));
  const pwsh = process.platform === 'win32' ? 'powershell.exe' : 'pwsh';
  const shell = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/sh';
  const func = psSource.slice(psSource.indexOf('function Assert-ServerCapacity {'), psSource.indexOf("Run npm.cmd @('ci')"));
  assert.ok(psSource.indexOf('\nAssert-ServerCapacity\n') < psSource.indexOf("Run gh @('run','download'"));
  assert.match(psSource, /Join-Path \$root 'deployment\/shared-host\/scripts\/common.sh'/);
  assert.match(func, /StrictHostKeyChecking=yes/);
  try {
    for (const [free, use, pass] of [[13377804, 89, false], [40000000, 71, false], [36700160, 70, true]]) {
      const mock = `df() { printf '%s\\n' 'Filesystem 1024-blocks Used Available Capacity Mounted on' '/dev/mock 200000000 100000000 ${free} ${use}% /'; }\n`;
      const source = `$ErrorActionPreference='Stop'\n$root='${root.replace(/'/g,"''")}'\n$SshIdentity='mock'\n$ServerTarget='mock'\n` +
        `function ssh { $script = ($input | Out-String); ('${mock.replace(/'/g,"''")}' + $script) | & '${shell}' -s; $global:LASTEXITCODE=$LASTEXITCODE }\n` + func + '\nAssert-ServerCapacity\nWrite-Output TRANSFER_ALLOWED\n';
      const result = spawnSync(pwsh, ['-NoProfile', '-EncodedCommand', Buffer.from(source, 'utf16le').toString('base64')], { encoding: 'utf8', cwd: root });
      assert.ifError(result.error); assert.equal(result.status === 0, pass, result.stderr);
      assert.equal(result.stdout.includes('TRANSFER_ALLOWED'), pass, result.stdout);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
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

test('model preparation preserves original envs and fails closed on ambiguous or stale Compose values', () => {
  const os = require('node:os');
  const vm = require('node:vm');
  const helper = fs.readFileSync(path.join(__dirname, 'prepare-release-model.cjs'), 'utf8');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketclaw-model-env-'));
  const module = {exports:{}};
  const runtimeProcess={env:{}};
  // Only filesystem location is adapted in this Windows-compatible unit test.
  vm.runInNewContext(helper, {module, process:runtimeProcess, require: id => id === 'node:fs' ? {...fs, realpathSync: () => '/opt/marketclaw/test/runtime.env'} : require(id)});
  const {prepare, replaceOne, validateResolved} = module.exports;
  const image = 'sha256:' + '1'.repeat(64), model = 'doubao-seed-2-0-lite-260428';
  try {
    const source=path.join(dir,'source.env'), runtime=path.join(dir,'old-runtime.env').replaceAll('\\','/');
    const original='MARKETCLAW_IMAGE=old\nMARKETCLAW_RELEASE_ID=v1.4.23\nMARKETCLAW_ENV_FILE='+runtime+'\nOTHER_SETTING=retain\n';
    const oldRuntime='MARKETCLAW_LLM_MODEL=doubao-seed-2-0-lite-260215\nARK_API_KEY=synthetic-only\nUNCHANGED="a$literal#value"\n';
    fs.writeFileSync(source,original);fs.writeFileSync(runtime,oldRuntime);
    const output=path.join(dir,'new.env'), target=path.join(dir,'new-runtime.env').replaceAll('\\','/');
    const config={services:{app:{env_file:[{path:'${MARKETCLAW_ENV_FILE:-.env}'}]}}};
    prepare(config,source,output,target,image,'v1.4.25',model);
    assert.equal(fs.readFileSync(source,'utf8'),original);assert.equal(fs.readFileSync(runtime,'utf8'),oldRuntime);
    assert.equal(fs.readFileSync(target,'utf8'),oldRuntime.replace('260215','260428'));
    assert.equal(fs.readFileSync(output,'utf8'),original.replace('=old\n','='+image+'\n').replace('v1.4.23','v1.4.25').replace(runtime,target));
    const rollback=path.join(dir,'rollback.env'),rollbackRuntime=path.join(dir,'rollback.runtime.env').replaceAll('\\','/');
    prepare({services:{app:{env_file:['${MARKETCLAW_ENV_FILE}']}}},source,rollback,rollbackRuntime,'sha256:'+'2'.repeat(64),'v1.4.23','doubao-seed-2-0-lite-260215');
    assert.equal(fs.readFileSync(rollbackRuntime,'utf8'),oldRuntime);
    runtimeProcess.env.MARKETCLAW_ENV_FILE='/other-project/runtime.env';
    assert.throws(()=>prepare(config,source,output,target,image,'v1.4.25',model),/conflicting runtime source override/);
    delete runtimeProcess.env.MARKETCLAW_ENV_FILE;
    assert.throws(()=>prepare({services:{app:{env_file:[runtime]}}},source,output,target,image,'v1.4.25',model),/unsupported runtime source template/);
    assert.throws(()=>prepare(config,source,output,target,image,'v1.4.25',model),/already exists/);
    assert.throws(()=>prepare({services:{app:{env_file:[runtime,runtime]}}},source,output,target,image,'v1.4.25',model),/one explicit/);
    for(const text of ['OTHER=x', 'MARKETCLAW_LLM_MODEL=a\nMARKETCLAW_LLM_MODEL=b', 'MARKETCLAW_LLM_MODEL=a\n export MARKETCLAW_LLM_MODEL=b']) assert.throws(()=>replaceOne(text,'MARKETCLAW_LLM_MODEL',model));
    const resolved={services:{app:{image,environment:{MARKETCLAW_LLM_MODEL:model}}}};
    validateResolved(resolved,image,model);
    assert.throws(()=>validateResolved(resolved,'sha256:'+'2'.repeat(64),model),/image mismatch/);
    assert.throws(()=>validateResolved(resolved,image,'doubao-seed-2-0-lite-260215'),/model mismatch/);
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('formal release validates both effective slot configurations before production actions and snapshots rollback', () => {
  const beforeMigration=remote.slice(0,remote.indexOf('capacity_gate\ndocker compose --env-file "$release/.candidate.env"'));
  for(const slot of ['candidate','active']) {
    assert.ok(beforeMigration.includes(`verify_slot_config "$release/.${slot}.env"`));
    assert.ok(beforeMigration.includes(`--env-file "$release/.${slot}.env" -f "$MC_${slot.toUpperCase()}_ROOT/compose.yml" -f "$MC_${slot.toUpperCase()}_ROOT/compose.network.yml" run --rm --no-deps --entrypoint node app scripts/start.js --check-runtime`));
  }
  assert.match(remote,/--network none --read-only "\$image_id" node scripts\/start.js --print-runtime-contract/);
  assert.match(remote,/rollback\(\) \{\s+docker compose --env-file "\$backup\/rollback.env"/);
  assert.match(remote,/aiRollback=UNAVAILABLE retiredModel=260215/);
  assert.match(psSource,/scripts\/prepare-release-model.cjs/);
});
