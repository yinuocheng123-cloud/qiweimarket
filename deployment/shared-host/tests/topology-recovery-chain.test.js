"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { createFixture } = require("./nginx-named-topology.test");
const profile = path.resolve(__dirname, "..");
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "marketclaw-recovery-chain-"));
const fixture = createFixture(path.join(temporary, "site"));
const applicationAuth = process.argv.includes("--application-auth");
const sameImage = process.argv.includes("--datazone-same-image");
assert.ok(!(applicationAuth && sameImage), "select one site profile");
const activeId = (sameImage ? "1" : "3").repeat(64);
const shell = process.platform === "win32" ? "C:\\Program Files\\Git\\bin\\sh.exe" : "sh";
const shellPath = value => process.platform === "win32" ? value.replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`).replace(/\\/g, "/") : value;
const env = { ...process.env, ...fixture.env,
  MARKETCLAW_ACTIVE_PORT: "3212", MARKETCLAW_ROLLBACK_PORT: "3212", MARKETCLAW_CANDIDATE_PORT: "3213", MARKETCLAW_OCCUPIED_DARK_PORT: "3210",
  MARKETCLAW_ACTIVE_APP_CONTAINER: "active-app", MARKETCLAW_ACTIVE_CADDY_CONTAINER: "active-caddy", MARKETCLAW_OCCUPIED_DARK_CADDY_CONTAINER: "dark-caddy",
  MARKETCLAW_ACTIVE_IMAGE_ID: `sha256:${activeId}`, MARKETCLAW_ACTIVE_STORAGE_VOLUME: "marketclaw-storage",
  MARKETCLAW_ROLLBACK_APPROVED: "SWITCH_MARKETCLAW_ONLY_TO_VERIFIED_ROLLBACK",
  MARKETCLAW_NGINX_EVIDENCE_ROOT: shellPath(path.join(temporary, "evidence")), MARKETCLAW_DRY_RUN: "false",
  MARKETCLAW_DEPLOYMENT_PHASE: "acceptance", MARKETCLAW_EXPECTED_ACTIVE_PORT: "3213",
};
const snapshot = path.join(temporary, "observation.json");
fs.writeFileSync(snapshot, JSON.stringify({ sealedRollbackTarget: {release: "RC11", host: "127.0.0.1", port: 3212}, initial: {
  paths: {externalPublic: true, fixedSni: true, candidateDirect: true, serverHairpin: true},
  signals: {authPass: true, coreRoutesPass: true, databasePass: true, candidateHealthy: true, tenantIsolationPass: true, battleRecordDedupPass: true, manualSendBoundaryPass: true, foreignDataLeaked: false, p2037Delta: 0, restartDelta: 0, fiveXxDelta: 0, applicationErrorDelta: 0},
} }));
// Explicit host doubles: real checked-in shell/Node gate, decision and recovery
// code execute. No Docker daemon, network endpoint or production file is used.
const bin = path.join(temporary, "bin"); fs.mkdirSync(bin);
const log = path.join(temporary, "host.log");
env.TEST_RECOVERY_LOG = shellPath(log);
env.TEST_REAL_NODE = shellPath(process.execPath);
const stub = (name, body) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nset -eu\n${body}\n`, {mode: 0o755});
stub("node", 'case "$*" in *nginx-upstream-transform.js*) if [ "${TEST_RECOVERY_FAULT-}" = unknown ]; then printf "unknown tool failure\\n" >&2; exit 70; fi ;; esac\nexec "$TEST_REAL_NODE" "$@"');
stub("ss", 'printf "LISTEN 0 10 127.0.0.1:3212 0.0.0.0:*\\nLISTEN 0 10 127.0.0.1:3210 0.0.0.0:*\\n"');
stub("docker", `case "$*" in
  *'{{.State.Running}}'*) printf 'true\\n' ;;
  *'.State.Health'*) printf 'healthy\\n' ;;
  *'.HostConfig.PortBindings'*active-caddy) printf '[{"HostIp":"127.0.0.1","HostPort":"3212"}]\\n' ;;
  *'.HostConfig.PortBindings'*dark-caddy) printf '[{"HostIp":"127.0.0.1","HostPort":"3210"}]\\n' ;;
  *'.HostConfig.PortBindings'*candidate-caddy) printf '[{"HostIp":"127.0.0.1","HostPort":"3213"}]\\n' ;;
  *'{{.Image}} active-app') printf 'sha256:${activeId}\\n' ;;
  *'{{.Image}} candidate-app'|*'{{.Id}}'*) printf 'sha256:${"1".repeat(64)}\\n' ;;
  *'.Mounts'*) printf 'marketclaw-storage\\n' ;;
  *'ps -q app') printf 'candidate-app\\n' ;;
  *'ps -q caddy') printf 'candidate-caddy\\n' ;;
  *) printf 'FORBIDDEN_HOST_ACTION\\n' >&2; exit 90 ;;
esac`);
stub("curl", 'printf "health %s\\n" "$*" >> "$TEST_RECOVERY_LOG"\nif [ "${TEST_RECOVERY_FAULT-}" = health ] && grep -q "nginx -s reload" "$TEST_RECOVERY_LOG"; then exit 72; fi');
stub("nginx", `printf 'nginx %s\\n' "$*" >> "$TEST_RECOVERY_LOG"
case "\${TEST_RECOVERY_FAULT-}:$*" in nginx-test:-t|reload:'-s reload') exit 73 ;; esac
if [ "\${TEST_RECOVERY_FAULT-}:$*" = 'final-gate:-s reload' ]; then
  printf 'upstream marketclaw_active {\\n    server 127.0.0.1:3213;\\n    keepalive 32;\\n}\\n' > "$MARKETCLAW_NGINX_UPSTREAM_PATH"
fi`);
stub("mv", 'printf "mv %s\\n" "$*" >> "$TEST_RECOVERY_LOG"\ncase "$*" in *.recovery-*) [ "${TEST_RECOVERY_FAULT-}" != atomic-replace ] || exit 74 ;; esac\nexec /usr/bin/mv "$@"');
Object.assign(env, {
  MARKETCLAW_IMAGE: `ghcr.io/example/marketclaw@sha256:${"1".repeat(64)}`, MARKETCLAW_IMAGE_DIGEST: `sha256:${"1".repeat(64)}`,
  MARKETCLAW_CADDY_IMAGE: `caddy@sha256:${"2".repeat(64)}`, MARKETCLAW_EXPECTED_REVISION: "c773cf7428fccd246103bb00cce76d776b251de7",
  MARKETCLAW_RELEASE_TAG: "v1.0.0", MARKETCLAW_RELEASE_ID: "v1.0.0", MARKETCLAW_SHARED_STORAGE_VOLUME: "marketclaw-storage",
  MARKETCLAW_ACTIVE_CONFIG_REFERENCE: shellPath(path.join(temporary, "active.properties")), MARKETCLAW_SHARED_DATABASE_CONTAINER: "marketclaw-db",
  MARKETCLAW_BACKUP_ROOT: shellPath(path.join(temporary, "backup")), MARKETCLAW_BACKUP_STORAGE_CLASS: "host-local",
  MARKETCLAW_HOST_LOCAL_BACKUP_APPROVED: "ALLOW_MARKETCLAW_ONLY_HOST_LOCAL_BACKUP", MARKETCLAW_SNAPSHOT_ROOT: shellPath(path.join(temporary, "snapshot")),
});
const invoke = (entry, args = [], overrides = {}) => spawnSync(shell, ["-c", 'PATH="$1:$PATH"; export PATH; shift; exec sh "$@"', "recovery-chain", shellPath(bin), shellPath(path.join(profile, "scripts", entry)), ...args], {env: {...env, ...overrides}, encoding: "utf8", timeout: 60000});
const gate = (phase, expected) => spawnSync(shell, ["-c", 'PATH="$1:$PATH"; export PATH; . "$2/scripts/common.sh"; profile_dir="$2"; verify_topology_vhost', "recovery-gate", shellPath(bin), shellPath(profile)], {env: {...env, MARKETCLAW_DEPLOYMENT_PHASE: phase, MARKETCLAW_EXPECTED_ACTIVE_PORT: expected}, encoding: "utf8"});
if (sameImage) {
  // Reconstruct the observed site from the existing fixture. No live service is contacted.
  const { applicationAuthConfig } = require("../tools/nginx-application-auth");
  const { DATAZONE_VHOST_SHA256, NAMED_INCLUDES, verifyNamedSources } = require("../tools/nginx-upstream-transform");
  const current = applicationAuthConfig(Buffer.from(fixture.named)).toString("utf8").replace(
    "    location = / {\n        return 302 /wecom-sidebar/customer-sandbox;\n    }\n\n    location = /api/wecom/events",
    "    include /www/server/panel/vhost/nginx/includes/marketclaw-datazone-debug.conf;\n\n    location = /api/wecom/events");
  const extra = `location = /wecom/datazone/debug-event {
    auth_basic off;
    proxy_hide_header Cache-Control;
    add_header Cache-Control "no-store, max-age=0" always;
    proxy_pass http://127.0.0.1:3260;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header Connection "";
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
    client_max_body_size 1m;
}
`;
  const file = path.join(path.dirname(fixture.vhost), "includes", "marketclaw-datazone-debug.conf");
  const verify = () => verifyNamedSources(fixture.vhost, fixture.upstream, DATAZONE_VHOST_SHA256, DATAZONE_VHOST_SHA256);
  assert.equal(crypto.createHash("sha256").update(current).digest("hex"), DATAZONE_VHOST_SHA256);
  fs.writeFileSync(fixture.vhost, current);
  assert.throws(verify, {code: "ENOENT"});
  fs.writeFileSync(file, extra);
  verify();
  for (const source of [fixture.vhost, file, ...Object.keys(NAMED_INCLUDES).map(k => path.join(path.dirname(file), k))]) {
    const bytes = fs.readFileSync(source);
    fs.appendFileSync(source, " ");
    assert.throws(verify, /contract mismatch/);
    fs.writeFileSync(source, bytes);
  }
  assert.throws(() => verifyNamedSources(fixture.vhost, fixture.upstream, fixture.env.MARKETCLAW_TOPOLOGY_VHOST_SHA256, DATAZONE_VHOST_SHA256), /identity mismatch/);
  fixture.named = current;
  env.MARKETCLAW_TOPOLOGY_VHOST_SHA256 = env.MARKETCLAW_MIGRATED_VHOST_SHA256 = DATAZONE_VHOST_SHA256;
  env.MARKETCLAW_RELEASE_TAG = env.MARKETCLAW_RELEASE_ID = "v1.4.41";
  env.MARKETCLAW_EXPECTED_REVISION = "c82003a79d247e2bdf5bdafa3591206ed958cca1";
  console.log("datazoneSources=PASS missingIncludeRejected=true exactVhostAndThreeIncludes=true mixedIdentityRejected=true");
}
if (applicationAuth) {
  const original = fs.readFileSync(fixture.vhost);
  const settings = {MARKETCLAW_APPLICATION_AUTH_APPROVED:"REMOVE_MARKETCLAW_TEST_CHALLENGE", MARKETCLAW_DEPLOYMENT_PHASE:"pre-cutover", MARKETCLAW_EXPECTED_ACTIVE_PORT:"3212"};
  const dry = invoke("nginx-application-auth.sh", [], {...settings, MARKETCLAW_DRY_RUN:"true"});
  assert.equal(dry.status,0,dry.stdout+dry.stderr); assert.deepEqual(fs.readFileSync(fixture.vhost),original);
  for (const fault of ["nginx-test", "reload", "health"]) {
    fs.writeFileSync(log, "");
    const failed = invoke("nginx-application-auth.sh", [], {...settings, TEST_RECOVERY_FAULT:fault});
    assert.notEqual(failed.status,0,fault); assert.deepEqual(fs.readFileSync(fixture.vhost),original, fault+" must restore original config");
  }
  fs.writeFileSync(log, "");
  const applied = invoke("nginx-application-auth.sh", [], settings);
  assert.equal(applied.status,0,applied.stdout+applied.stderr);
  fixture.named = fs.readFileSync(fixture.vhost,"utf8");
  const { APPLICATION_AUTH_VHOST_SHA256 } = require("../tools/nginx-upstream-transform");
  env.MARKETCLAW_TOPOLOGY_VHOST_SHA256 = APPLICATION_AUTH_VHOST_SHA256;
  env.MARKETCLAW_MIGRATED_VHOST_SHA256 = APPLICATION_AUTH_VHOST_SHA256;
  console.log("applicationAuthShell=PASS dryRun=true apply=true nginxTestReloadHealthFaultsRestore=true");
  if (process.argv.includes("--config-only")) process.exit(0);
}
const good = fs.readFileSync(fixture.upstream, "utf8");
const bad = good.replace("    server 127.0.0.1:3212;", "    server 127.0.0.1:3213;\n    server 127.0.0.1:3212;");
let positive = 0, negative = 0;
for (const phase of ["predeploy", "candidate-started"]) {
  const result = gate(phase, "3212"); assert.equal(result.status, 0, result.stderr); positive++;
}
const switched = invoke("nginx-atomic.sh", ["switch-candidate"], {MARKETCLAW_DEPLOYMENT_PHASE: "pre-cutover", MARKETCLAW_EXPECTED_ACTIVE_PORT: "3212"});
assert.equal(switched.status, 0, `${switched.stdout}\n${switched.stderr}`);
assert.equal(fs.readFileSync(fixture.upstream, "utf8"), good.replace("3212", "3213"));
assert.equal(gate("post-cutover", "3213").status, 0); positive++;
// Pin the snapshot emitted by the real, normally validated cutover. The old
// implementation emits none; still proceed to its ORIGINAL failing observation.
const sealed = switched.stdout.match(/rollbackSnapshot=VERIFIED id=(\S+) sha256=([a-f0-9]{64})/);
if (sealed) Object.assign(env, {MARKETCLAW_ROLLBACK_SNAPSHOT_ID: sealed[1], MARKETCLAW_ROLLBACK_SNAPSHOT_SHA256: sealed[2]});
if (sameImage) {
  assert.ok(sealed, "same-image cutover must seal the original rollback target");
  for (const phase of ["acceptance", "rollback"]) {
    const result = gate(phase, "3213");
    assert.equal(result.status, 0, result.stderr);
  }
  const rollback = invoke("nginx-atomic.sh", ["rollback-verified"], {MARKETCLAW_DEPLOYMENT_PHASE: "rollback", MARKETCLAW_EXPECTED_ACTIVE_PORT: "3213"});
  assert.equal(rollback.status, 0, rollback.stdout + rollback.stderr);
  assert.equal(fs.readFileSync(fixture.upstream, "utf8"), good);
  assert.equal(gate("post-rollback", "3212").status, 0);
  assert.equal(fs.readFileSync(fixture.vhost, "utf8"), fixture.named);
  console.log("sameImageCutover=PASS rollback=PASS hostDoubles=true");
}
fs.writeFileSync(fixture.upstream, bad); fs.writeFileSync(log, "");
const recovered = invoke("observe.sh", [shellPath(snapshot)]);
console.log(`recoveryRegressionEvidence=${temporary}\n${recovered.stdout}${recovered.stderr}`);
assert.match(recovered.stdout, /"action":"ROLLBACK"/, "invalid live topology must reach an explicit observation rollback decision");
assert.match(recovered.stdout, /recoveryTarget=VERIFIED/);
assert.match(recovered.stdout, /recovery=COMPLETE/);
assert.match(recovered.stderr, /NAMED_RC11_V1 upstream identity mismatch/);
assert.equal(recovered.status, 2, "observation must stop deployment even after successful recovery");
assert.equal(fs.readFileSync(fixture.upstream, "utf8"), good);
assert.equal(gate("post-rollback", "3212").status, 0);
const calls = fs.readFileSync(log, "utf8");
assert.match(calls, /mv .*\.recovery-/); assert.match(calls, /nginx -t/); assert.match(calls, /nginx -s reload/);
assert.match(calls, /health .*127\.0\.0\.1:3212\/api\/health/);
assert.ok(calls.indexOf("nginx -t") < calls.indexOf("nginx -s reload")); positive++;
const evidenceRoot = path.join(temporary, "evidence"), sealedDirectory = path.join(evidenceRoot, sealed[1]);
const recoveryEvidence = fs.readdirSync(evidenceRoot).filter(name => name.startsWith("recovery-"));
assert.equal(recoveryEvidence.length, 1);
const audit = path.join(evidenceRoot, recoveryEvidence[0]);
assert.equal(fs.readFileSync(path.join(audit, "upstream.failed"), "utf8"), bad);
assert.match(fs.readFileSync(path.join(audit, "failure.json"), "utf8"), /NAMED_RC11_V1 upstream identity mismatch/);
assert.match(fs.readFileSync(path.join(audit, "result.log"), "utf8"), /recovery=COMPLETE/);
const metadataPath = path.join(sealedDirectory, "rollback-snapshot.json"), beforePath = path.join(sealedDirectory, "upstream.before");
const originalMetadata = fs.readFileSync(metadataPath), originalBefore = fs.readFileSync(beforePath);
const digest = b => crypto.createHash("sha256").update(b).digest("hex");
const baselineDigest = env.MARKETCLAW_ROLLBACK_SNAPSHOT_SHA256;
const repin = mutate => {
  const meta = JSON.parse(originalMetadata); mutate(meta);
  fs.writeFileSync(metadataPath, JSON.stringify(meta) + "\n");
  return {MARKETCLAW_ROLLBACK_SNAPSHOT_SHA256: digest(fs.readFileSync(metadataPath))};
};
const cases = [
  ["missing-backup", "trusted-snapshot", () => { fs.renameSync(beforePath, `${beforePath}.missing`); return {}; }, () => fs.renameSync(`${beforePath}.missing`, beforePath)],
  ["wrong-hash", "trusted-snapshot", () => ({MARKETCLAW_ROLLBACK_SNAPSHOT_SHA256: "0".repeat(64)})],
  ["wrong-source", "trusted-snapshot", () => repin(meta => { meta.origin = "unverified-current"; })],
  ["path-escape", "trusted-snapshot", () => ({MARKETCLAW_ROLLBACK_SNAPSHOT_ID: "../outside"})],
  ["symlink", "trusted-snapshot", () => { fs.renameSync(sealedDirectory, `${sealedDirectory}.original`); fs.symlinkSync(`${sealedDirectory}.original`, sealedDirectory, process.platform === "win32" ? "junction" : "dir"); return {}; }, () => { fs.renameSync(sealedDirectory, `${sealedDirectory}.rejected-link`); fs.renameSync(`${sealedDirectory}.original`, sealedDirectory); }],
  ...[["double-target", bad], ["wrong-address", good.replace("127.0.0.1", "203.0.113.1")], ["wrong-port", good.replace("3212", "3213")]].map(([name, bytes]) => [name, "trusted-snapshot", () => {fs.writeFileSync(beforePath, bytes); return repin(meta => {meta.upstreamSha256 = digest(bytes);});}]),
  ...["atomic-replace", "nginx-test", "reload", "health", "final-gate"].map(fault => [fault, fault, () => ({TEST_RECOVERY_FAULT: fault})]),
  ["no-rollback-decision", "observation-decision", () => {fs.writeFileSync(snapshot, "{}"); return {};}],
  ["unknown-tool-error", "normal-gate", () => ({TEST_RECOVERY_FAULT: "unknown"})],
];
const originalObservation = fs.readFileSync(snapshot);
for (const [name, stage, setup, restore] of cases) {
  fs.writeFileSync(beforePath, originalBefore); fs.writeFileSync(metadataPath, originalMetadata); fs.writeFileSync(snapshot, originalObservation);
  fs.writeFileSync(fixture.upstream, bad); fs.writeFileSync(log, "");
  const overrides = setup();
  const trustedBefore = [beforePath, metadataPath].map(file => fs.existsSync(file) ? digest(fs.readFileSync(file)) : null);
  const result = invoke("observe.sh", [shellPath(snapshot)], {...overrides, MARKETCLAW_ROLLBACK_SNAPSHOT_SHA256: overrides.MARKETCLAW_ROLLBACK_SNAPSHOT_SHA256 || baselineDigest});
  assert.notEqual(result.status, 0, name);
  assert.match(result.stdout + result.stderr, new RegExp(`recovery=FAIL stage=${stage}`), `${name}\n${result.stdout}\n${result.stderr}`);
  assert.doesNotMatch(result.stdout, /recovery=COMPLETE|rollback=PASS|deploy=PASS/);
  assert.deepEqual([beforePath, metadataPath].map(file => fs.existsSync(file) ? digest(fs.readFileSync(file)) : null), trustedBefore, `${name}: recovery must never modify its source`);
  assert.doesNotMatch(result.stdout + result.stderr, /FORBIDDEN_HOST_ACTION/);
  if (restore) restore();
  console.log(`recoveryNegative=PASS case=${name} stage=${stage} exit=${result.status} trustedBackupUnchanged=true`); negative++;
}
fs.writeFileSync(beforePath, originalBefore); fs.writeFileSync(metadataPath, originalMetadata); fs.writeFileSync(snapshot, originalObservation);
// Dry-run validates the same trusted source and never changes the failed file.
fs.writeFileSync(fixture.upstream, bad);
for (const entry of ["rollback.sh", "observe.sh"]) {
  const result = invoke(entry, entry === "observe.sh" ? [shellPath(snapshot)] : [], {MARKETCLAW_DRY_RUN: "true", MARKETCLAW_DEPLOYMENT_PHASE: entry === "observe.sh" ? "acceptance" : "rollback"});
  assert.equal(result.status, entry === "observe.sh" ? 2 : 0, result.stderr); assert.match(result.stdout, /dryRun=true/);
  assert.equal(fs.readFileSync(fixture.upstream, "utf8"), bad); positive++;
}
fs.writeFileSync(fixture.upstream, good);
for (const tag of (sameImage ? ["v1.4.41"] : ["v1.0.0", "v1.0.0-rc11"])) for (const entry of ["backup.sh", "deploy.sh", "snapshot.sh"]) {
  const result = invoke(entry, entry === "deploy.sh" ? [] : ["--source", "verified-active"], {MARKETCLAW_DRY_RUN: "true", MARKETCLAW_DEPLOYMENT_PHASE: "predeploy", MARKETCLAW_EXPECTED_ACTIVE_PORT: "3212", MARKETCLAW_RELEASE_TAG: tag, MARKETCLAW_RELEASE_ID: tag});
  assert.equal(result.status, 0, result.stderr); assert.match(result.stdout, /dryRun=true/); positive++;
}
assert.deepEqual(fs.readFileSync(beforePath), originalBefore); assert.deepEqual(fs.readFileSync(metadataPath), originalMetadata);
const otherRound = JSON.parse(originalObservation); otherRound.sealedRollbackTarget.port = 4212;
const otherSnapshot = path.join(temporary, "other-round.json"); fs.writeFileSync(otherSnapshot, JSON.stringify(otherRound));
const otherDecision = spawnSync(process.execPath, [path.join(profile, "tools/observation-decision.js"), otherSnapshot, "", "--topology-upstream-invalid"], {encoding: "utf8", env: {...env, MARKETCLAW_ACTIVE_PORT: "4212", MARKETCLAW_ROLLBACK_PORT: "4212", MARKETCLAW_CANDIDATE_PORT: "4213", MARKETCLAW_EXPECTED_ACTIVE_PORT: "4213"}});
assert.equal(otherDecision.status, 2, otherDecision.stderr); assert.match(otherDecision.stdout, /RC11@127.0.0.1:4212/); positive++;
console.log(`recoveryChainTests=PASS positive=${positive} negative=${negative} actualShellChain=true productionConnected=false evidence=${temporary}`);
