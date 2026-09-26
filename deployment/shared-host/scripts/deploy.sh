#!/usr/bin/env sh
set -eu
. "$(dirname -- "$0")/common.sh"
mode=${1:-all}
case "$mode" in
  one-click) exec sh "$profile_dir/scripts/deploy-one-click.sh" ;;
  all|prepare|start) ;;
  *) printf '%s\n' 'usage: deploy.sh [all|prepare|start|one-click]' >&2; exit 2 ;;
esac

for variable in MARKETCLAW_RELEASE_ID MARKETCLAW_IMAGE MARKETCLAW_CADDY_IMAGE MARKETCLAW_RELEASE_TAG MARKETCLAW_IMAGE_DIGEST MARKETCLAW_EXPECTED_REVISION MARKETCLAW_NGINX_VHOST_PATH MARKETCLAW_SHARED_STORAGE_VOLUME; do require_value "$variable"; done
require_release_contract
require_immutable_image MARKETCLAW_CADDY_IMAGE
require_topology_contract
image_source=${MARKETCLAW_IMAGE_SOURCE:-direct}
case "$image_source" in direct|offline) ;; *) printf '%s\n' 'MARKETCLAW_IMAGE_SOURCE must be direct or offline' >&2; exit 1 ;; esac
verify_predeploy_vhost

if [ "$dry_run" = true ]; then
  if [ "${MARKETCLAW_EXECUTION_CONTRACT_PROBE:-false}" = true ]; then sh "$profile_dir/scripts/health-check.sh" >/dev/null; fi
  print_plan "release-identity,sealed-active-topology,capacity,explicit-candidate-port,occupied-dark-slot-preserved,shared-db-and-storage-topology,compose-config,image-$image_source,digest-and-label-verification,start-app-caddy,dynamic-migration-health,no-upstream-switch"
  exit 0
fi

capacity_gate
verify_sealed_predeploy_topology
require_shared_database_topology
docker volume inspect "$MARKETCLAW_SHARED_STORAGE_VOLUME" >/dev/null
[ "$MARKETCLAW_SHARED_STORAGE_VOLUME" = "$MARKETCLAW_ACTIVE_STORAGE_VOLUME" ] || { printf '%s\n' 'storageGate=FAIL candidate must reuse the sealed active MarketClaw storage volume' >&2; exit 1; }
compose config --quiet
if [ "$mode" != start ]; then
case "$image_source" in
  direct)
    pull_with_retry "$MARKETCLAW_IMAGE"
    pull_with_retry "$MARKETCLAW_CADDY_IMAGE"
    ;;
  offline)
    for variable in MARKETCLAW_OFFLINE_IMAGE_ARCHIVE MARKETCLAW_OFFLINE_IMAGE_SHA256 MARKETCLAW_OFFLINE_IMAGE_MANIFEST; do require_absolute_path "$variable"; done
    archive_directory=$(dirname "$MARKETCLAW_OFFLINE_IMAGE_ARCHIVE")
    (cd "$archive_directory" && sha256sum -c "$(basename "$MARKETCLAW_OFFLINE_IMAGE_SHA256")")
    node "$profile_dir/tools/offline-image-manifest.js" verify "$MARKETCLAW_OFFLINE_IMAGE_MANIFEST" "$MARKETCLAW_OFFLINE_IMAGE_ARCHIVE" "$MARKETCLAW_IMAGE" "$MARKETCLAW_EXPECTED_COMMIT" "$MARKETCLAW_EXPECTED_RELEASE_TAG"
    docker load -i "$MARKETCLAW_OFFLINE_IMAGE_ARCHIVE"
    verify_repo_digest "$MARKETCLAW_IMAGE"
    [ "${MARKETCLAW_OFFLINE_DELETE_AFTER_LOAD:-false}" = true ] || { printf '%s\n' 'offline transfer cleanup confirmation is required' >&2; exit 1; }
    cleanup_offline_transfer=true
    ;;
esac
fi
verify_repo_digest "$MARKETCLAW_IMAGE"
verify_repo_digest "$MARKETCLAW_CADDY_IMAGE"
verify_release_image_identity
if [ "${cleanup_offline_transfer:-false}" = true ]; then rm -f -- "$MARKETCLAW_OFFLINE_IMAGE_ARCHIVE" "$MARKETCLAW_OFFLINE_IMAGE_SHA256" "$MARKETCLAW_OFFLINE_IMAGE_MANIFEST"; fi
if [ "$mode" = prepare ]; then printf 'artifactPreparation=PASS image=%s applicationStarted=false\n' "$MARKETCLAW_IMAGE"; exit 0; fi
compose up -d --no-build app caddy
verify_candidate_topology
verify_topology_vhost candidate-started "$MARKETCLAW_ACTIVE_PORT"
sh "$profile_dir/scripts/health-check.sh"
printf 'deploy=PASS profile=SHARED_HOST_NGINX_COMPAT imageSource=%s activePort=%s candidatePort=%s darkPort=%s publicUpstreamChanged=false activeStopped=false darkSlotModified=false secondWritableDatabaseCreated=false\n' "$image_source" "$MARKETCLAW_ACTIVE_PORT" "$MARKETCLAW_CANDIDATE_PORT" "$MARKETCLAW_OCCUPIED_DARK_PORT"
