#!/usr/bin/env sh
# Version-independent shared-host release entry. The operator supplies an exact
# GitHub artifact; topology facts live in a root-readable server profile.
set -eu
umask 077

# Finalization is deliberately separate from smoke tests and production activation.
if [ "${1-}" = finalize ]; then
  [ "$#" -eq 5 ] || exit 2
  [ "${MARKETCLAW_RESOURCE_FINALIZATION_APPROVED-}" = OWNER_ACCEPTED_EXACT_PLAN ] || exit 1
  node - "$2" "$3" "$4" "$5" <<'FINALIZE_RESOURCES'
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const [version, commit, digest, planFile] = process.argv.slice(2);
assert.match(version, /^v\d+\.\d+\.\d+$/);
assert.match(commit, /^[0-9a-f]{40}$/);
assert.match(digest, /^sha256:[0-9a-f]{64}$/);
const release = '/opt/marketclaw/release-artifacts/' + version.slice(1) + '-' + commit.slice(0,8);
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file,'utf8'));
const docker = (...args) => execFileSync('docker',args,{encoding:'utf8'}).trim();
const inspect = (kind, id) => JSON.parse(docker(kind,'inspect',id))[0];
const exactFile = file => {
  assert.equal(path.dirname(file),release,'file outside exact release directory');
  assert.equal(fs.realpathSync(file),file,'symlink is not an approved cleanup target');
  assert.ok(fs.lstatSync(file).isFile());
};
exactFile(planFile);
const planBytes = fs.readFileSync(planFile);
const plan = JSON.parse(planBytes);
const receiptFile = release + '/release-completed.json';
exactFile(receiptFile);
const receiptBytes = fs.readFileSync(receiptFile);
const r = JSON.parse(receiptBytes);
for (const [key,value] of Object.entries({version,commit,digest})) {
  assert.equal(plan[key],value); assert.equal(r[key],value);
}
assert.equal(plan.receiptSHA256,hash(receiptBytes),'acceptance targets another deployment');
assert.equal(plan.businessAcceptance?.passed,true,'real business acceptance required');
assert.equal(plan.previousStableImage,r.previousImage,'owner must confirm the previous stable identity');
for (const key of ['approvedBy','acceptedAt','evidence']) assert.ok(typeof plan.businessAcceptance[key]==='string' && plan.businessAcceptance[key].trim());
assert.ok(Number.isFinite(Date.parse(plan.businessAcceptance.acceptedAt)));
assert.ok(Date.parse(plan.businessAcceptance.acceptedAt) >= Date.parse(r.completedAt),'acceptance predates deployment');
for (const key of ['removeContainers','removeImages','removeArchives']) {
  assert.ok(Array.isArray(plan[key])); assert.equal(new Set(plan[key]).size,plan[key].length);
  assert.ok(plan[key].every(x=>typeof x==='string'));
}
const stableFile = '/opt/marketclaw/release-runner/stable-releases.json';
assert.ok(!fs.existsSync(stableFile+'.tmp'),'unfinished retention record requires review');
const stableHash = fs.existsSync(stableFile) ? hash(fs.readFileSync(stableFile)) : null;
if (fs.existsSync(stableFile)) {
  const stable = read(stableFile);
  assert.ok(stable.current.image===r.previousImage ||
    (stable.current.image===r.image && stable.previous.image===r.previousImage) ||
    (stable.previous.image===r.previousImage && plan.rollbackFromImage===stable.current.image),
    'previous running image is not the last accepted stable version');
}
function activeRelease() {
  assert.equal(fs.existsSync(stableFile) ? hash(fs.readFileSync(stableFile)) : null,stableHash,'retention record changed');
  const current = inspect('container',r.activeApp);
  assert.equal(current.Image,r.image,'active release changed; stop finalization');
  assert.equal(current.State.Health?.Status,'healthy');
  assert.equal(current.Config.Labels?.['org.opencontainers.image.revision'],commit);
  assert.equal(current.Config.Labels?.['org.opencontainers.image.version'],version);
  inspect('image',r.previousImage); // Rollback must still exist locally.
}
activeRelease();
assert.notEqual(r.image,r.previousImage,'release must preserve a distinct rollback version');
const retained = new Set([r.image,r.previousImage]);
const ownedCandidate = new Map(r.candidates.map(c=>[c.Id,c]));
const containerIds = () => docker('ps','-aq','--no-trunc').split(/\s+/).filter(Boolean);
function candidate(id) {
  activeRelease();
  assert.match(id,/^[0-9a-f]{64}$/);
  const saved = ownedCandidate.get(id);
  assert.ok(saved,'container is not from this deployment');
  for(const key of ['project','service']) assert.ok(typeof saved[key]==='string' && saved[key].trim(),'unknown candidate ownership');
  const c = inspect('container',id);
  assert.equal(c.Id,saved.Id); assert.equal(c.Name,saved.Name); assert.equal(c.Image,saved.Image);
  assert.notEqual(c.Name.replace(/^\//,''),r.activeApp);
  assert.equal(c.State.Running,false,'only stopped temporary containers can be removed');
  assert.equal(c.Config.Labels?.['com.docker.compose.project'],saved.project);
  assert.equal(c.Config.Labels?.['com.docker.compose.service'],saved.service);
  return c;
}
const protectedMetadata = [];
function collect(dir, names) {
  for (const e of fs.readdirSync(dir,{withFileTypes:true})) {
    const file=path.join(dir,e.name);
    assert.ok(!e.isSymbolicLink(),'ambiguous retention metadata symlink');
    if(e.isDirectory()) collect(file,names);
    else if(names.test(e.name)) protectedMetadata.push(fs.readFileSync(file,'utf8'));
  }
}
// Never retire an image still pinned by a saved recovery/configuration asset.
function image(id) {
  activeRelease();
  protectedMetadata.length=0;
  collect('/opt/marketclaw/backups',/^(manifest\.txt|rollback\.env)$/);
  collect('/opt/marketclaw/release-runner',/\.env$/);
  assert.match(id,/^sha256:[0-9a-f]{64}$/);
  assert.ok(!retained.has(id),'current or stable rollback image is protected');
  assert.ok(!protectedMetadata.some(s=>s.includes(id)),'saved rollback/configuration dependency');
  const im=inspect('image',id);
  assert.equal(im.Id,id);
  assert.equal(im.Config.Labels?.['org.opencontainers.image.source'],'https://github.com/yinuocheng123-cloud/qiweimarket');
  assert.ok((im.RepoTags?.length||0)+(im.RepoDigests?.length||0)>0,'unclassified image');
  assert.ok((im.RepoTags||[]).every(t=>t.startsWith('ghcr.io/yinuocheng123-cloud/marketclaw:')),'foreign image');
  assert.ok((im.RepoDigests||[]).every(t=>t.startsWith('ghcr.io/yinuocheng123-cloud/marketclaw@')),'shared image identity');
  assert.ok(!protectedMetadata.some(s=>[...(im.RepoTags||[]),...(im.RepoDigests||[])].some(ref=>s.includes(ref))),'saved tagged rollback dependency');
  for(const cid of containerIds()) assert.notEqual(inspect('container',cid).Image,id,'image is referenced by a container');
  return im;
}
function archive(file) {
  activeRelease();
  assert.equal(file,r.archive,'only this invocation archive is eligible');
  exactFile(file);
  assert.equal(execFileSync('sha256sum',[file],{encoding:'utf8'}).split(/\s+/)[0],r.archiveSHA256,'archive changed');
  // Query only the fixed digest with the existing CLI; no Buildx plugin or pull.
  const manifest=JSON.parse(docker('manifest','inspect','ghcr.io/yinuocheng123-cloud/marketclaw@'+digest));
  assert.equal(manifest.schemaVersion,2,'registry recovery source unavailable');
  assert.ok(manifest.manifests?.length || (manifest.config?.digest && Array.isArray(manifest.layers)),'invalid registry manifest');
}
// Validate the entire list before the first removal. Never infer a global candidate set.
plan.removeContainers.forEach(candidate);
plan.removeImages.forEach(image);
plan.removeArchives.forEach(archive);
const audit=[];
function removed(entry) {
  audit.push(entry);
  fs.appendFileSync(release+'/resource-finalization.jsonl',JSON.stringify({planSHA256:hash(planBytes),...entry})+'\n',{mode:0o600});
}
for(const id of plan.removeContainers) { candidate(id); docker('container','rm',id); removed({container:id}); }
for(const id of plan.removeImages) {
  const im=image(id);
  const others=JSON.parse(docker('image','inspect',...Array.from(retained)));
  const sharedLayers=(im.RootFS?.Layers||[]).filter(l=>others.some(o=>o.RootFS?.Layers?.includes(l)));
  // No --force; Docker manages shared-layer references, never physical directory deletion.
  docker('image','rm',id); removed({image:id,sharedLayersRetained:sharedLayers.length});
}
for(const file of plan.removeArchives) { archive(file); fs.unlinkSync(file); removed({archive:file}); }
activeRelease();
const record={current:{version,commit,image:r.image,digest},previous:{version:r.previousVersion,image:r.previousImage},
  businessAcceptance:plan.businessAcceptance,rollbackFromImage:plan.rollbackFromImage||null,planSHA256:hash(planBytes),receiptSHA256:hash(receiptBytes),audit};
const temp=stableFile+'.tmp';
fs.writeFileSync(temp,JSON.stringify(record,null,2),{flag:'wx',mode:0o600});
fs.renameSync(temp,stableFile);
console.log('resourceFinalization=PASS retained=N,N-1 businessAcceptance=OWNER_CONFIRMED');
FINALIZE_RESOURCES
  exit $?
fi


# Use the same reviewed gate as the other shared-host entry points. Recheck
# after transport, before backup/unpacking can add further disk usage.
. "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)/common.sh"
capacity_gate

[ "$#" -eq 7 ] || { printf '%s\n' 'usage: release-formal-slot.sh VERSION COMMIT METADATA ARCHIVE_OR_DASH SHA256_OR_DASH SMOKE_SCRIPT EXPECTED_DIGEST' >&2; exit 2; }
version=$1; commit=$2; metadata=$3; archive=$4; checksum=$5; smoke=$6; expected_digest=$7
image_source=offline
if [ "$archive" = - ] && [ "$checksum" = - ]; then image_source=registry; fi
profile=${MARKETCLAW_FORMAL_SLOT_PROFILE:-/opt/marketclaw/release-runner/production.env}
model_helper=$(dirname -- "$0")/prepare-release-model.cjs

printf '%s' "$version" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$' || { printf '%s\n' 'invalid release version' >&2; exit 1; }
printf '%s' "$commit" | grep -Eq '^[0-9a-f]{40}$' || { printf '%s\n' 'invalid release commit' >&2; exit 1; }
for path in "$profile" "$metadata" "$smoke" "$model_helper"; do
  case "$path" in /opt/marketclaw/*) ;; *) printf 'path outside MarketClaw root: %s\n' "$path" >&2; exit 1 ;; esac
  [ -f "$path" ] || { printf 'missing release input: %s\n' "$path" >&2; exit 1; }
done
if [ "$image_source" = offline ]; then
  for path in "$archive" "$checksum"; do
    case "$path" in /opt/marketclaw/*) ;; *) exit 1 ;; esac
    [ -f "$path" ] || exit 1
  done
fi
# shellcheck disable=SC1090
. "$profile"
for variable in MC_ACTIVE_ROOT MC_CANDIDATE_ROOT MC_ACTIVE_ENV MC_CANDIDATE_ENV MC_ACTIVE_APP MC_ACTIVE_CADDY MC_CANDIDATE_APP MC_CANDIDATE_CADDY MC_DB_CONTAINER MC_STORAGE_VOLUME MC_POSTGRES_IMAGE MC_PUBLIC_URL MC_ACTIVE_PORT MC_CANDIDATE_PORT MC_EXPECTED_ENTERPRISE_ID MC_EXPECTED_CORP_ID; do
  eval "value=\${$variable-}"
  [ -n "$value" ] || { printf '%s is required in production profile\n' "$variable" >&2; exit 1; }
done
printf '%s' "$MC_EXPECTED_ENTERPRISE_ID" | grep -Eq '^[A-Za-z0-9_-]+$' || exit 1
printf '%s' "$MC_EXPECTED_CORP_ID" | grep -Eq '^[A-Za-z0-9_-]+$' || exit 1
for path in "$MC_ACTIVE_ROOT" "$MC_CANDIDATE_ROOT" "$MC_ACTIVE_ENV" "$MC_CANDIDATE_ENV"; do case "$path" in /opt/marketclaw/*) ;; *) exit 1 ;; esac; done
[ "$MC_PUBLIC_URL" = https://market.zhengmu.cn ] || { printf '%s\n' 'unapproved public URL' >&2; exit 1; }
[ "${MARKETCLAW_FORMAL_RELEASE_APPROVED-}" = RELEASE_APPROVED_MARKETCLAW_ONLY ] || { printf '%s\n' 'formal release approval missing' >&2; exit 1; }

release=/opt/marketclaw/release-artifacts/${version#v}-${commit%${commit#????????}}
backup=/opt/marketclaw/backups/${version#v}-${commit%${commit#???????}}-predeploy-$(date -u +%Y%m%dT%H%M%SZ)
[ "$(dirname "$metadata")" = "$release" ] || { printf '%s\n' 'metadata is not in exact release directory' >&2; exit 1; }
[ ! -e "$backup" ] || { printf '%s\n' 'backup target already exists' >&2; exit 1; }

node - "$metadata" "$version" "$commit" "$expected_digest" <<'NODE'
const fs = require('node:fs');
const [file, version, commit, digest] = process.argv.slice(2);
const value = JSON.parse(fs.readFileSync(file, 'utf8'));
if (value.releaseTag !== version || value.commitSHA !== commit || !/^sha256:[0-9a-f]{64}$/.test(digest) || value.imageDigest !== digest || value.immutableImage !== 'ghcr.io/yinuocheng123-cloud/marketclaw@' + digest || value.imageTag !== 'ghcr.io/yinuocheng123-cloud/marketclaw:' + version) process.exit(1);
NODE
if [ "$image_source" = offline ]; then
  [ "$(dirname "$archive")" = "$release" ] && [ "$(dirname "$checksum")" = "$release" ] || exit 1
  (cd "$release" && sha256sum -c "$(basename "$checksum")")
fi
metadata_digest=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).imageDigest' "$metadata")
image_tag=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).imageTag' "$metadata")
immutable_image=ghcr.io/yinuocheng123-cloud/marketclaw@$metadata_digest

# Candidate names must not already belong to a previous invocation or another service.
for name in "$MC_CANDIDATE_APP" "$MC_CANDIDATE_CADDY"; do
  if docker container inspect "$name" >/dev/null 2>&1; then printf '%s\n' 'candidate slot is occupied; preserve it' >&2; exit 1; fi
done

current_version=$(docker inspect "$MC_ACTIVE_APP" --format '{{index .Config.Labels "org.opencontainers.image.version"}}')
current_commit=$(docker inspect "$MC_ACTIVE_APP" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}')
current_image=$(docker inspect "$MC_ACTIVE_APP" --format '{{.Image}}')
[ "$(docker inspect "$MC_ACTIVE_APP" --format '{{.State.Health.Status}}')" = healthy ]
[ "$(docker inspect "$MC_ACTIVE_CADDY" --format '{{.State.Health.Status}}')" = healthy ]
curl -fsS --max-time 15 "$MC_PUBLIC_URL/api/health" >/dev/null
[ "$(docker inspect "$MC_ACTIVE_APP" --format '{{range .Mounts}}{{if eq .Destination "/opt/marketclaw/storage"}}{{.Name}}{{end}}{{end}}')" = "$MC_STORAGE_VOLUME" ]
knowledge_count_before=$(docker exec -i "$MC_DB_CONTAINER" sh -eu -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At' <<SQL
SELECT count(*) FROM "KnowledgeSource" WHERE "enterpriseId"='$MC_EXPECTED_ENTERPRISE_ID';
SQL
)
case "$knowledge_count_before" in ''|*[!0-9]*) printf '%s\n' 'invalid knowledge baseline' >&2; exit 1 ;; esac
[ "$knowledge_count_before" -gt 0 ]

mkdir -p "$backup"
snapshot_containers() {
  # Compare identity and health, not Docker's elapsed "Up N minutes" display.
  docker ps -q | while IFS= read -r container_id; do
    docker inspect "$container_id" --format '{{.Name}}|{{.Id}}|{{.Image}}|{{.State.Status}}|{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' | sed 's|^/||'
  done | sort
}
snapshot_containers > "$backup/containers-before.txt"
awk -F'|' -v a="$MC_ACTIVE_APP" -v b="$MC_ACTIVE_CADDY" -v c="$MC_CANDIDATE_APP" -v d="$MC_CANDIDATE_CADDY" '$1 != a && $1 != b && $1 != c && $1 != d' "$backup/containers-before.txt" > "$backup/unrelated-before.txt"
docker exec "$MC_DB_CONTAINER" sh -eu -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup/database.dump"
docker exec -i "$MC_DB_CONTAINER" pg_restore --list < "$backup/database.dump" > "$backup/database-restore-list.txt"
docker run --rm --user 0 --volumes-from "$MC_ACTIVE_APP" "$current_image" tar -czf - -C /opt/marketclaw/storage . > "$backup/storage.tar.gz"
tar -czf "$backup/deployment.tar.gz" -C /opt/marketclaw "${MC_ACTIVE_ROOT#/opt/marketclaw/}" "${MC_CANDIDATE_ROOT#/opt/marketclaw/}" release-runner
printf '%s\n' "version=$version" "commit=$commit" "previousVersion=$current_version" "previousCommit=$current_commit" "previousImage=$current_image" "databaseRestoreVerified=pending" > "$backup/manifest.txt"

restore_name=marketclaw-${version#v}-restore-check
restore_network=${MC_RESTORE_NETWORK:-$restore_name-network}
restore_network_created=false
restore_container_created=false
if docker inspect "$restore_name" >/dev/null 2>&1; then
  printf '%s\n' 'restore container already exists' >&2; exit 1
fi
if [ -n "${MC_RESTORE_NETWORK-}" ]; then
  case "$restore_network" in marketclaw-restore-*) ;; *) printf '%s\n' 'unapproved restore network' >&2; exit 1 ;; esac
  [ "$(docker network inspect "$restore_network" --format '{{.Internal}}|{{len .Containers}}')" = 'true|0' ] || { printf '%s\n' 'restore network must be internal and unused' >&2; exit 1; }
fi
cleanup_restore() {
  if [ "$restore_container_created" = true ]; then docker rm -f "$restore_name" >/dev/null 2>&1 || true; fi
  if [ "$restore_network_created" = true ]; then docker network rm "$restore_network" >/dev/null 2>&1 || true; fi
}
trap cleanup_restore EXIT HUP INT TERM
if [ -z "${MC_RESTORE_NETWORK-}" ]; then
  docker network create --internal "$restore_network" >/dev/null
  restore_network_created=true
fi
restore_container_created=true
docker run -d --name "$restore_name" --network "$restore_network" --tmpfs /var/lib/postgresql/data:rw,noexec,nosuid,size=768m -e POSTGRES_PASSWORD=marketclaw-restore-only -e POSTGRES_DB=restore_check "$MC_POSTGRES_IMAGE" >/dev/null
attempt=0; until docker exec "$restore_name" pg_isready -h 127.0.0.1 -U postgres -d restore_check >/dev/null 2>&1; do attempt=$((attempt+1)); [ "$attempt" -lt 40 ] || exit 1; sleep 1; done
docker exec -i "$restore_name" pg_restore -U postgres -d restore_check --no-owner --no-privileges --exit-on-error < "$backup/database.dump"
restored_tables=$(docker exec "$restore_name" psql -U postgres -d restore_check -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
[ "$restored_tables" -gt 0 ]

if [ "$image_source" = registry ]; then
  docker pull "$immutable_image" >/dev/null
  docker image inspect "$immutable_image" --format '{{json .RepoDigests}}' |
    node -e 'let s="";process.stdin.on("data",c=>s+=c);process.stdin.on("end",()=>{if(!JSON.parse(s).includes(process.argv[1]))process.exit(1)})' "$immutable_image"
  image_id=$(docker image inspect "$immutable_image" --format '{{.Id}}')
else
docker load -i "$archive" >/dev/null
image_id=$(docker image inspect "$image_tag" --format '{{.Id}}')
# docker save exports the selected platform manifest, not its registry index.
# Bind the loaded image to the exact archive hash emitted by the trusted build.
archive_sha=$(sha256sum "$archive" | cut -d ' ' -f 1)
node - "$metadata" "$archive" "$image_id" "$archive_sha" <<'ARCHIVE_IDENTITY'
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [metadataFile, archive, loaded, archiveSha] = process.argv.slice(2);
const metadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
assert.equal(archiveSha, metadata.offlineArchiveSHA256, 'official archive SHA mismatch');
const read = name => execFileSync('tar', ['-xOf', archive, name]);
const index = JSON.parse(read('index.json'));
assert.equal(index.manifests.length, 1, 'expected one exported platform');
const descriptor = index.manifests[0];
assert.match(descriptor.digest, /^sha256:[0-9a-f]{64}$/);
assert.equal(descriptor.annotations['io.containerd.image.name'], metadata.imageTag);
const bytes = read('blobs/sha256/' + descriptor.digest.slice(7));
assert.equal('sha256:' + crypto.createHash('sha256').update(bytes).digest('hex'), descriptor.digest);
const manifest = JSON.parse(bytes);
assert.ok(loaded === descriptor.digest || loaded === manifest.config.digest, 'loaded image differs from official platform');
console.log('officialArchiveLoadedIdentity=PASS');
ARCHIVE_IDENTITY
fi
[ "$(docker image inspect "$image_id" --format '{{index .Config.Labels "org.opencontainers.image.version"}}')" = "$version" ]
[ "$(docker image inspect "$image_id" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}')" = "$commit" ]
[ "$(docker run --rm --network none --read-only --entrypoint cat "$image_id" .next/BUILD_ID)" = "${commit%${commit#????????????}}" ]

# Read the contract from the verified new image, without starting the app or
# contacting any service. Runtime env snapshots are private, release-specific.
model=$(docker run --rm --network none --read-only "$image_id" node scripts/start.js --print-runtime-contract | node -e 'let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>{const m=JSON.parse(s).model;if(!/^[a-z0-9][a-z0-9.-]+$/.test(m))process.exit(1);process.stdout.write(m)})')
previous_model=$(docker exec "$MC_ACTIVE_APP" node -e 'process.stdout.write(process.env.MARKETCLAW_LLM_MODEL || "")')
prepare_slot_config() {
  docker compose --env-file "$1" -f "$2/compose.yml" -f "$2/compose.network.yml" config --no-interpolate --no-env-resolution --no-path-resolution --format json |
    node "$model_helper" prepare "$1" "$3" "$4" "$5" "$6" "$7"
}
verify_slot_config() {
  docker compose --env-file "$1" -f "$2/compose.yml" -f "$2/compose.network.yml" config --format json |
    node "$model_helper" verify "$3" "$4"
}
verify_slot_config "$MC_ACTIVE_ENV" "$MC_ACTIVE_ROOT" "$current_image" "$previous_model"
prepare_slot_config "$MC_ACTIVE_ENV" "$MC_ACTIVE_ROOT" "$backup/rollback.env" "$backup/rollback.runtime.env" "$current_image" "$current_version" "$previous_model"
verify_slot_config "$backup/rollback.env" "$MC_ACTIVE_ROOT" "$current_image" "$previous_model"
prepare_slot_config "$MC_CANDIDATE_ENV" "$MC_CANDIDATE_ROOT" "$release/.candidate.env" "$release/.candidate.runtime.env" "$image_id" "$version" "$model"
prepare_slot_config "$MC_ACTIVE_ENV" "$MC_ACTIVE_ROOT" "$release/.active.env" "$release/.active.runtime.env" "$image_id" "$version" "$model"
verify_slot_config "$release/.candidate.env" "$MC_CANDIDATE_ROOT" "$image_id" "$model"
verify_slot_config "$release/.active.env" "$MC_ACTIVE_ROOT" "$image_id" "$model"
# Execute the image's unchanged safety predicates with the actual Compose env,
# before production migration or either slot startup. No Next server is spawned.
docker compose --env-file "$release/.candidate.env" -f "$MC_CANDIDATE_ROOT/compose.yml" -f "$MC_CANDIDATE_ROOT/compose.network.yml" run --rm --no-deps --entrypoint node app scripts/start.js --check-runtime
docker compose --env-file "$release/.active.env" -f "$MC_ACTIVE_ROOT/compose.yml" -f "$MC_ACTIVE_ROOT/compose.network.yml" run --rm --no-deps --entrypoint node app scripts/start.js --check-runtime

docker run --rm --network "$restore_network" -e DATABASE_URL=postgresql://postgres:marketclaw-restore-only@${restore_name}:5432/restore_check "$image_id" node node_modules/prisma/build/index.js migrate deploy
old_index=$(docker exec "$restore_name" psql -U postgres -d restore_check -Atc "SELECT count(*) FROM pg_indexes WHERE tablename='WecomSmartReplyResult' AND indexname='WecomSmartReplyResult_enterpriseId_customerId_messageId_key'")
new_index=$(docker exec "$restore_name" psql -U postgres -d restore_check -Atc "SELECT count(*) FROM pg_indexes WHERE tablename='WecomSmartReplyResult' AND indexname='WecomSmartReplyResult_scope_message_key'")
[ "$old_index" = 1 ] && [ "$new_index" = 1 ]
cleanup_restore
trap - EXIT HUP INT TERM

capacity_gate
docker compose --env-file "$release/.candidate.env" -f "$MC_CANDIDATE_ROOT/compose.yml" -f "$MC_CANDIDATE_ROOT/compose.network.yml" run --rm --no-deps --entrypoint node app node_modules/prisma/build/index.js migrate deploy
printf '%s\n' 'databaseRestoreVerified=true' >> "$backup/manifest.txt"
(cd "$backup" && sha256sum database.dump database-restore-list.txt storage.tar.gz deployment.tar.gz rollback.env rollback.runtime.env manifest.txt > SHA256SUMS && sha256sum -c SHA256SUMS && tar -tzf storage.tar.gz >/dev/null)

stop_candidate() { docker compose --env-file "$release/.candidate.env" -f "$MC_CANDIDATE_ROOT/compose.yml" -f "$MC_CANDIDATE_ROOT/compose.network.yml" stop app caddy >/dev/null 2>&1 || true; }
trap stop_candidate EXIT HUP INT TERM
docker compose --env-file "$release/.candidate.env" -f "$MC_CANDIDATE_ROOT/compose.yml" -f "$MC_CANDIDATE_ROOT/compose.network.yml" up -d --no-build --pull never --wait --wait-timeout 90 app caddy
[ "$(docker exec "$MC_CANDIDATE_APP" node -e 'process.stdout.write(require("fs").readFileSync(".next/BUILD_ID","utf8").trim())')" = "${commit%${commit#????????????}}" ]
node "$smoke" "http://127.0.0.1:$MC_CANDIDATE_PORT" "$version" "$commit"

rollback() {
  docker compose --env-file "$backup/rollback.env" -f "$MC_ACTIVE_ROOT/compose.yml" -f "$MC_ACTIVE_ROOT/compose.network.yml" up -d --no-build --pull never --wait --wait-timeout 90 app caddy
  [ "$(docker inspect "$MC_ACTIVE_APP" --format '{{.Image}}')" = "$current_image" ]
  curl -fsS --max-time 15 "$MC_PUBLIC_URL/api/health" >/dev/null
  [ "$(docker exec "$MC_ACTIVE_APP" node -e 'process.stdout.write(process.env.MARKETCLAW_LLM_MODEL || "")')" = "$previous_model" ]
  printf 'applicationRollback=PASS version=%s commit=%s sourceDatabaseRestored=false\n' "$current_version" "$current_commit"
  if [ "$previous_model" = doubao-seed-2-0-lite-260215 ]; then printf '%s\n' 'aiRollback=UNAVAILABLE retiredModel=260215'; fi
}
capacity_gate
if ! docker compose --env-file "$release/.active.env" -f "$MC_ACTIVE_ROOT/compose.yml" -f "$MC_ACTIVE_ROOT/compose.network.yml" up -d --no-build --pull never --wait --wait-timeout 90 app caddy; then rollback; exit 1; fi
if ! node "$smoke" "$MC_PUBLIC_URL" "$version" "$commit"; then rollback; exit 1; fi
if ! test "$(docker inspect "$MC_ACTIVE_APP" --format '{{.Image}}')" = "$image_id"; then rollback; exit 1; fi
if ! test "$(docker exec "$MC_ACTIVE_APP" node -e 'process.stdout.write(process.env.MARKETCLAW_LLM_MODEL || "")')" = "$model"; then rollback; exit 1; fi
if ! test "$(docker exec "$MC_ACTIVE_APP" node -e 'process.stdout.write(require("fs").readFileSync(".next/BUILD_ID","utf8").trim())')" = "${commit%${commit#????????????}}"; then rollback; exit 1; fi

db_facts=$(docker exec -i "$MC_DB_CONTAINER" sh -eu -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At' <<SQL
SELECT (SELECT count(*) FROM "KnowledgeSource" WHERE "enterpriseId"='$MC_EXPECTED_ENTERPRISE_ID'),(SELECT count(*) FROM "WecomAuthorization" WHERE "enterpriseId"='$MC_EXPECTED_ENTERPRISE_ID' AND "corpId"='$MC_EXPECTED_CORP_ID' AND "authorizationStatus"='active'),(SELECT count(*) FROM "_prisma_migrations" WHERE migration_name='20261011000100_datazone_conversation_scope');
SQL
)
[ "$db_facts" = "$knowledge_count_before|1|1" ] || { rollback; printf 'databaseAcceptance=FAIL facts=%s\n' "$db_facts" >&2; exit 1; }
snapshot_containers > "$backup/containers-after.txt"
awk -F'|' -v a="$MC_ACTIVE_APP" -v b="$MC_ACTIVE_CADDY" -v c="$MC_CANDIDATE_APP" -v d="$MC_CANDIDATE_CADDY" '$1 != a && $1 != b && $1 != c && $1 != d' "$backup/containers-after.txt" > "$backup/unrelated-after.txt"
if ! cmp -s "$backup/unrelated-before.txt" "$backup/unrelated-after.txt"; then rollback; printf '%s\n' 'unrelatedContainerIdentity=FAIL' >&2; exit 1; fi
cp "$release/.active.env" /opt/marketclaw/release-runner/current-active.env
cp "$release/.candidate.env" /opt/marketclaw/release-runner/current-candidate.env
stop_candidate
trap - EXIT HUP INT TERM
node - "$release" "$version" "$commit" "$metadata_digest" "$image_id" "$current_image" "$current_version" "$backup" "$MC_ACTIVE_APP" "$MC_CANDIDATE_APP" "$MC_CANDIDATE_CADDY" "$archive" <<'RELEASE_RECEIPT'
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const [release,version,commit,digest,image,previousImage,previousVersion,backup,activeApp,app,caddy,archive]=process.argv.slice(2);
const candidates=[app,caddy].map(name=>{
  const c=JSON.parse(execFileSync('docker',['container','inspect',name],{encoding:'utf8'}))[0];
  return {Id:c.Id,Name:c.Name,Image:c.Image,project:c.Config.Labels['com.docker.compose.project'],service:c.Config.Labels['com.docker.compose.service']};
});
const record={version,commit,digest,image,previousImage,previousVersion,backup,activeApp,candidates,completedAt:new Date().toISOString(),archive:archive==='-'?null:archive,
  archiveSHA256:archive==='-'?null:execFileSync('sha256sum',[archive],{encoding:'utf8'}).split(/\s+/)[0]};
fs.writeFileSync(release+'/release-completed.json',JSON.stringify(record,null,2),{flag:'wx',mode:0o600});
RELEASE_RECEIPT
printf 'release=PASS version=%s commit=%s image=%s backup=%s health=PASS database=PASS rollbackReady=%s businessAcceptance=PENDING retention=UNCHANGED\n' "$version" "$commit" "$image_id" "$backup" "$current_version"
