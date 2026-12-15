#!/usr/bin/env sh
# Consume the previously verified immutable application artifact; never rebuild.
set -eu
umask 077

# Use the same reviewed gate as the other shared-host entry points. Recheck
# after transport, before backup/unpacking can add further disk usage.
. "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)/common.sh"
if [ -z "${MARKETCLAW_CAPACITY_EXCEPTION_RECEIPT-}" ]; then capacity_gate; fi

[ "$#" -eq 7 ] || { printf '%s\n' 'usage: release-formal-slot.sh VERSION COMMIT METADATA ARCHIVE_OR_DASH SHA256_OR_DASH SMOKE_SCRIPT EXPECTED_DIGEST' >&2; exit 2; }
version=$1; commit=$2; metadata=$3; archive=$4; checksum=$5; smoke=$6; expected_digest=$7
formal_capacity_gate() {
  if [ -n "${MARKETCLAW_CAPACITY_EXCEPTION_RECEIPT-}" ]; then
    node "$(dirname -- "$0")/release-capacity-exception.cjs" check "$version" "$commit" "$expected_digest"
  else
    capacity_gate
  fi
}
formal_capacity_gate
image_source=offline
if [ "$archive" = - ] && [ "$checksum" = - ]; then image_source=registry; fi
profile=${MARKETCLAW_FORMAL_SLOT_PROFILE:-/opt/marketclaw/release-runner/production.env}
model_helper=$(dirname -- "$0")/prepare-release-model.cjs
readonly release_mode=${RELEASE_MODE-DEFAULT}
readonly config_snapshot_root=${MARKETCLAW_CONFIG_SNAPSHOT_ROOT-}
readonly zero_migration_candidate=315b7bd1abd445867deaf01e9297b63414bea6e9
if [ "$commit" = "$zero_migration_candidate" ] && [ "$release_mode" != NO_DATABASE_MIGRATION ]; then
  printf '%s\n' 'the approved V2 application commit requires zero-migration mode' >&2
  exit 1
fi
case "$release_mode" in
  DEFAULT) ;;
  NO_DATABASE_MIGRATION)
    [ "$commit" = "$zero_migration_candidate" ] || { printf '%s\n' 'zero-migration candidate mismatch' >&2; exit 1; }
    readonly migration_guard=$(dirname -- "$0")/release-no-database-migration.cjs
    [ -f "$migration_guard" ] && [ -n "$config_snapshot_root" ] || exit 1
    node "$migration_guard" snapshot-root "$config_snapshot_root"
    ;;
  *) printf '%s\n' 'unknown release mode' >&2; exit 1 ;;
esac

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

# The command reads one consistent PostgreSQL snapshot, never emits the raw ledger,
# and uses the verified image's migration manifest to validate every row.
read_migration_ledger() {
  ledger_json=$(docker exec -i -e 'PGOPTIONS=-c default_transaction_read_only=on -c statement_timeout=8000 -c timezone=UTC' "$1" sh -eu -c \
    'psql -X -qAt -v ON_ERROR_STOP=1 -U "${1:-$POSTGRES_USER}" -d "${2:-$POSTGRES_DB}"' sh "$2" "$3" <<'SQL'
SELECT jsonb_build_object(
  'readOnly', current_setting('transaction_read_only'),
  'rows', COALESCE(jsonb_agg(jsonb_build_object(
    'name', migration_name, 'checksum', checksum, 'steps', applied_steps_count,
    'finished', finished_at IS NOT NULL, 'reverted', rolled_back_at IS NOT NULL
  ) ORDER BY migration_name, id), '[]'::jsonb),
  'fingerprint', encode(sha256(convert_to(
    COALESCE(jsonb_agg(to_jsonb(migration) ORDER BY migration_name, id), '[]'::jsonb)::text, 'UTF8'
  )), 'hex')
) FROM "_prisma_migrations" migration;
SQL
  ) || { printf '%s\n' 'migration ledger read failed' >&2; return 1; }
  printf '%s' "$ledger_json" | node "$migration_guard" ledger "$verified_prisma"
}

assert_migration_ledger() {
  ledger_observed=$(read_migration_ledger "$1" "$2" "$3") || return 1
  [ "$ledger_observed" = "$ledger_before" ] || { printf '%s\n' 'migration ledger changed' >&2; return 1; }
}

if [ "$release_mode" = NO_DATABASE_MIGRATION ]; then
  [ "$current_version" = v1.4.41 ] &&
    [ "$current_commit" = c82003a79d247e2bdf5bdafa3591206ed958cca1 ] &&
    [ "$current_image" = sha256:4c3d6190b31aff14b4313e48cab7564461558ea063f7e4d85131de14b2f5a2d7 ] &&
    [ "$(docker exec "$MC_ACTIVE_APP" cat .next/BUILD_ID)" = c82003a79d24 ] ||
    { printf '%s\n' 'zero-migration rollback baseline mismatch' >&2; exit 1; }
  verified_prisma=$release/prisma-baseline.json
  (set -C; docker exec -i "$MC_ACTIVE_APP" node - snapshot < "$migration_guard" > "$verified_prisma")
  ledger_before=$(read_migration_ledger "$MC_DB_CONTAINER" '' '')
fi

knowledge_count_before=$(docker exec -i "$MC_DB_CONTAINER" sh -eu -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At' <<SQL
SELECT count(*) FROM "KnowledgeSource" WHERE "enterpriseId"='$MC_EXPECTED_ENTERPRISE_ID';
SQL
)
case "$knowledge_count_before" in ''|*[!0-9]*) printf '%s\n' 'invalid knowledge baseline' >&2; exit 1 ;; esac
[ "$knowledge_count_before" -gt 0 ]

authorization_before=$(docker exec -i "$MC_DB_CONTAINER" sh -eu -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At' <<SQL
SELECT count(*)::text || ':' || md5(COALESCE(jsonb_agg(to_jsonb(a) ORDER BY a."suiteId",a."corpId")::text,'[]')) FROM "WecomAuthorization" a WHERE "enterpriseId"='$MC_EXPECTED_ENTERPRISE_ID';
SQL
)
case "$authorization_before" in *[!0-9a-f:]*|'') printf '%s\n' 'invalid authorization baseline' >&2; exit 1 ;; esac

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
  # A prior authorized pull may have already delivered this exact artifact.
  # Reuse it after identity verification; do not require another registry login.
  if ! docker image inspect "$immutable_image" --format '{{.Id}}' >/dev/null 2>&1; then
    docker pull "$immutable_image" >/dev/null
  fi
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
if [ "$release_mode" = NO_DATABASE_MIGRATION ]; then
  candidate_prisma=$(docker run --rm -i --network none --read-only --entrypoint node "$image_id" - snapshot < "$migration_guard")
  [ "$candidate_prisma" = "$(cat "$verified_prisma")" ] || { printf '%s\n' 'candidate Prisma files differ' >&2; exit 1; }
fi
previous_model=$(docker exec "$MC_ACTIVE_APP" node -e 'process.stdout.write(process.env.MARKETCLAW_LLM_MODEL || "")')
if [ "$release_mode" = NO_DATABASE_MIGRATION ]; then
  [ "$model" = "$previous_model" ] || { printf '%s\n' 'candidate model differs from baseline' >&2; exit 1; }
fi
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
verify_slot_tenant() {
  docker compose --env-file "$1" -f "$2/compose.yml" -f "$2/compose.network.yml" config --format json |
    node "$migration_guard" tenant
}
if [ "$release_mode" = NO_DATABASE_MIGRATION ]; then
  verify_slot_tenant "$release/.candidate.env" "$MC_CANDIDATE_ROOT"
  verify_slot_tenant "$release/.active.env" "$MC_ACTIVE_ROOT"
fi
# Execute the image's unchanged safety predicates with the actual Compose env,
# before production migration or either slot startup. No Next server is spawned.
docker compose --env-file "$release/.candidate.env" -f "$MC_CANDIDATE_ROOT/compose.yml" -f "$MC_CANDIDATE_ROOT/compose.network.yml" run --rm --no-deps --entrypoint node app scripts/start.js --check-runtime
docker compose --env-file "$release/.active.env" -f "$MC_ACTIVE_ROOT/compose.yml" -f "$MC_ACTIVE_ROOT/compose.network.yml" run --rm --no-deps --entrypoint node app scripts/start.js --check-runtime

# Restore rehearsal uses the same release mode as production.
if [ "$release_mode" = NO_DATABASE_MIGRATION ]; then
  assert_migration_ledger "$restore_name" postgres restore_check
else
  docker run --rm --network "$restore_network" -e DATABASE_URL=postgresql://postgres:marketclaw-restore-only@${restore_name}:5432/restore_check "$image_id" node node_modules/prisma/build/index.js migrate deploy
  old_index=$(docker exec "$restore_name" psql -U postgres -d restore_check -Atc "SELECT count(*) FROM pg_indexes WHERE tablename='WecomSmartReplyResult' AND indexname='WecomSmartReplyResult_enterpriseId_customerId_messageId_key'")
  new_index=$(docker exec "$restore_name" psql -U postgres -d restore_check -Atc "SELECT count(*) FROM pg_indexes WHERE tablename='WecomSmartReplyResult' AND indexname='WecomSmartReplyResult_scope_message_key'")
  [ "$old_index" = 1 ] && [ "$new_index" = 1 ]
fi
cleanup_restore
trap - EXIT HUP INT TERM

if [ "$release_mode" = NO_DATABASE_MIGRATION ]; then
  formal_capacity_gate
  assert_migration_ledger "$MC_DB_CONTAINER" '' ''
else
formal_capacity_gate
docker compose --env-file "$release/.candidate.env" -f "$MC_CANDIDATE_ROOT/compose.yml" -f "$MC_CANDIDATE_ROOT/compose.network.yml" run --rm --no-deps --entrypoint node app node_modules/prisma/build/index.js migrate deploy
fi
printf '%s\n' 'databaseRestoreVerified=true' >> "$backup/manifest.txt"
(cd "$backup" && sha256sum database.dump database-restore-list.txt storage.tar.gz deployment.tar.gz rollback.env rollback.runtime.env manifest.txt > SHA256SUMS && sha256sum -c SHA256SUMS && tar -tzf storage.tar.gz >/dev/null)

# This copy is a recovery asset. It is not used to change live configuration.
if [ "$release_mode" = NO_DATABASE_MIGRATION ]; then
  node "$migration_guard" snapshot-root "$config_snapshot_root"
  config_snapshot=$config_snapshot_root/${backup##*/}
  mkdir -m 700 -- "$config_snapshot"
  for config_file in deployment.tar.gz rollback.env rollback.runtime.env; do
    install -m 600 -- "$backup/$config_file" "$config_snapshot/$config_file"
  done
  printf '%s\n' "$backup" > "$config_snapshot/rollback-source-path"
  (
    cd "$config_snapshot"
    sha256sum rollback-source-path > SHA256SUMS
    cd "$backup"
    sha256sum deployment.tar.gz rollback.env rollback.runtime.env >> "$config_snapshot/SHA256SUMS"
  )
  (cd "$config_snapshot" && sha256sum -c SHA256SUMS >/dev/null)
  printf '%s\n' 'externalConfigSnapshot=PASS'
fi

stop_candidate() { docker compose --env-file "$release/.candidate.env" -f "$MC_CANDIDATE_ROOT/compose.yml" -f "$MC_CANDIDATE_ROOT/compose.network.yml" stop app caddy >/dev/null 2>&1 || true; }
trap stop_candidate EXIT HUP INT TERM
docker compose --env-file "$release/.candidate.env" -f "$MC_CANDIDATE_ROOT/compose.yml" -f "$MC_CANDIDATE_ROOT/compose.network.yml" up -d --no-build --pull never --wait --wait-timeout 90 app caddy
[ "$(docker exec "$MC_CANDIDATE_APP" node -e 'process.stdout.write(require("fs").readFileSync(".next/BUILD_ID","utf8").trim())')" = "${commit%${commit#????????????}}" ]
verify_runtime_tenant() {
  docker exec "$1" node -e 'process.stdout.write(process.env.WECOM_FORMAL_DIAGNOSTIC_TENANT_ID || "")' |
    node "$migration_guard" runtime-tenant
}
if [ "$release_mode" = NO_DATABASE_MIGRATION ]; then verify_runtime_tenant "$MC_CANDIDATE_APP"; fi
node "$smoke" "http://127.0.0.1:$MC_CANDIDATE_PORT" "$version" "$commit"

rollback() {
  activation_started=0
  docker compose --env-file "$backup/rollback.env" -f "$MC_ACTIVE_ROOT/compose.yml" -f "$MC_ACTIVE_ROOT/compose.network.yml" up -d --no-build --pull never --wait --wait-timeout 90 app caddy || return 1
  [ "$(docker inspect "$MC_ACTIVE_APP" --format '{{.Image}}')" = "$current_image" ] || return 1
  curl -fsS --max-time 15 "$MC_PUBLIC_URL/api/health" >/dev/null || return 1
  [ "$(docker exec "$MC_ACTIVE_APP" node -e 'process.stdout.write(process.env.MARKETCLAW_LLM_MODEL || "")')" = "$previous_model" ] || return 1
  if [ "$release_mode" = NO_DATABASE_MIGRATION ]; then
    [ "$(docker exec "$MC_ACTIVE_APP" cat .next/BUILD_ID)" = c82003a79d24 ] || return 1
  fi
  cp "$backup/rollback.env" /opt/marketclaw/release-runner/current-active.env || return 1
  printf 'applicationRollback=PASS version=%s commit=%s sourceDatabaseRestored=false\n' "$current_version" "$current_commit"
  if [ "$previous_model" = doubao-seed-2-0-lite-260215 ]; then printf '%s\n' 'aiRollback=UNAVAILABLE retiredModel=260215'; fi
}
if [ "$release_mode" = NO_DATABASE_MIGRATION ]; then
  node "$migration_guard" snapshot-root "$config_snapshot_root"
  (cd "$config_snapshot" && sha256sum -c SHA256SUMS >/dev/null)
  assert_migration_ledger "$MC_DB_CONTAINER" '' ''
fi
activation_started=0
finish_release() {
  release_exit=$?
  trap - EXIT HUP INT TERM
  if [ "$release_exit" -ne 0 ] && [ "$activation_started" -eq 1 ]; then
    if ! rollback; then printf '%s\n' 'applicationRollback=FAIL preserve evidence; manual recovery required' >&2; fi
  fi
  stop_candidate
  exit "$release_exit"
}
trap finish_release EXIT
trap 'exit 130' HUP INT TERM
formal_capacity_gate
activation_started=1
if ! docker compose --env-file "$release/.active.env" -f "$MC_ACTIVE_ROOT/compose.yml" -f "$MC_ACTIVE_ROOT/compose.network.yml" up -d --no-build --pull never --wait --wait-timeout 90 app caddy; then rollback; exit 1; fi
if ! node "$smoke" "$MC_PUBLIC_URL" "$version" "$commit"; then rollback; exit 1; fi
if ! test "$(docker inspect "$MC_ACTIVE_APP" --format '{{.Image}}')" = "$image_id"; then rollback; exit 1; fi
if ! test "$(docker exec "$MC_ACTIVE_APP" node -e 'process.stdout.write(process.env.MARKETCLAW_LLM_MODEL || "")')" = "$model"; then rollback; exit 1; fi
if ! test "$(docker exec "$MC_ACTIVE_APP" node -e 'process.stdout.write(require("fs").readFileSync(".next/BUILD_ID","utf8").trim())')" = "${commit%${commit#????????????}}"; then rollback; exit 1; fi

# Deployment must preserve authorization; only the real Tencent flow may change it.
authorization_after=$(docker exec -i "$MC_DB_CONTAINER" sh -eu -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At' <<SQL
SELECT count(*)::text || ':' || md5(COALESCE(jsonb_agg(to_jsonb(a) ORDER BY a."suiteId",a."corpId")::text,'[]')) FROM "WecomAuthorization" a WHERE "enterpriseId"='$MC_EXPECTED_ENTERPRISE_ID';
SQL
)
[ "$authorization_after" = "$authorization_before" ] || { rollback; printf '%s\n' 'authorizationPreservation=FAIL' >&2; exit 1; }
db_facts=$(docker exec -i "$MC_DB_CONTAINER" sh -eu -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At' <<SQL
SELECT (SELECT count(*) FROM "KnowledgeSource" WHERE "enterpriseId"='$MC_EXPECTED_ENTERPRISE_ID'),(SELECT count(*) FROM "_prisma_migrations" WHERE migration_name='20261011000100_datazone_conversation_scope' AND finished_at IS NOT NULL AND rolled_back_at IS NULL),(SELECT CASE WHEN count(*)=1 THEN 'AUTHORIZED_AWAITING_ACCEPTANCE' ELSE 'DEPLOYED_AWAITING_AUTHORIZATION' END FROM "WecomAuthorization" WHERE "enterpriseId"='$MC_EXPECTED_ENTERPRISE_ID' AND "corpId"='$MC_EXPECTED_CORP_ID' AND "authorizationStatus"='active' AND "cancelledAt" IS NULL);
SQL
)
case "$db_facts" in "$knowledge_count_before|1|AUTHORIZED_AWAITING_ACCEPTANCE") lifecycle=AUTHORIZED_AWAITING_ACCEPTANCE ;; "$knowledge_count_before|1|DEPLOYED_AWAITING_AUTHORIZATION") lifecycle=DEPLOYED_AWAITING_AUTHORIZATION ;; *) rollback; printf '%s\n' 'databaseAcceptance=FAIL' >&2; exit 1 ;; esac
snapshot_containers > "$backup/containers-after.txt"
awk -F'|' -v a="$MC_ACTIVE_APP" -v b="$MC_ACTIVE_CADDY" -v c="$MC_CANDIDATE_APP" -v d="$MC_CANDIDATE_CADDY" '$1 != a && $1 != b && $1 != c && $1 != d' "$backup/containers-after.txt" > "$backup/unrelated-after.txt"
if ! cmp -s "$backup/unrelated-before.txt" "$backup/unrelated-after.txt"; then rollback; printf '%s\n' 'unrelatedContainerIdentity=FAIL' >&2; exit 1; fi
if [ "$release_mode" = NO_DATABASE_MIGRATION ]; then
  verify_runtime_tenant "$MC_ACTIVE_APP"
  assert_migration_ledger "$MC_DB_CONTAINER" '' ''
  printf '%s\n' 'releaseMode=NO_DATABASE_MIGRATION migrationLedger=31/31 migrationCommandCount=0 migrationLedgerUnchanged=PASS'
fi
cp "$release/.active.env" /opt/marketclaw/release-runner/current-active.env
cp "$release/.candidate.env" /opt/marketclaw/release-runner/current-candidate.env
activation_started=0
stop_candidate
trap - EXIT HUP INT TERM
printf 'release=PASS version=%s commit=%s image=%s backup=%s health=PASS lifecycle=%s businessAcceptance=PENDING\n' "$version" "$commit" "$image_id" "$backup" "$lifecycle"
