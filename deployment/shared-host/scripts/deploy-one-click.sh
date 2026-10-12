#!/usr/bin/env sh
# Orchestrate the existing shared-host operations. No SSH, build or credential acquisition.
set -eu
. "$(dirname -- "$0")/common.sh"

[ "${MARKETCLAW_TARGET_ENVIRONMENT-}" = production ] || { printf '%s\n' 'explicit production target required; use deploy-isolated.js for test/staging' >&2; exit 1; }
[ "${MARKETCLAW_PUBLIC_HOST-}" = market.zhengmu.cn ] || { printf '%s\n' 'unapproved public host' >&2; exit 1; }
require_release_contract
require_topology_contract
if [ "$dry_run" != true ]; then
  [ "${MARKETCLAW_PRODUCTION_DEPLOY_APPROVED-}" = DEPLOY_REVIEWED_MARKETCLAW_ARTIFACT ] || { printf '%s\n' 'production approval missing' >&2; exit 1; }
  [ "${MARKETCLAW_OWNER_ACCEPTANCE-}" = PASS_REAL ] || { printf '%s\n' 'BLOCKED_OWNER_ACCEPTANCE_MISSING' >&2; exit 1; }
  [ "${MARKETCLAW_SCHEMA_ROLLBACK_VERIFIED-}" = true ] || { printf '%s\n' 'schema-compatible application rollback evidence required' >&2; exit 1; }
  [ "${MARKETCLAW_ROLLBACK_APPROVED-}" = SWITCH_MARKETCLAW_ONLY_TO_VERIFIED_ROLLBACK ] || { printf '%s\n' 'verified application rollback approval required' >&2; exit 1; }
fi

# Required login/tenant probes are checked before any migration or application startup.
for variable in MARKETCLAW_VERIFY_ADMIN_EMAIL MARKETCLAW_VERIFY_ADMIN_PASSWORD MARKETCLAW_VERIFY_SALES_EMAIL MARKETCLAW_VERIFY_SALES_PASSWORD MARKETCLAW_VERIFY_CROSS_TENANT_PATH; do require_value "$variable"; done
unset MARKETCLAW_CUTOVER_SCRIPT
export MARKETCLAW_VERIFY_RESTART=false
export MARKETCLAW_VERIFY_WECOM_SALES_P0=true
# A repeated operation may verify the same declared candidate already serving.
# Only the exact existing topology/identity contract can accept that state.
if [ "$dry_run" != true ] && (verify_topology_vhost acceptance "$MARKETCLAW_CANDIDATE_PORT") >/dev/null 2>&1; then
  export MARKETCLAW_DEPLOYMENT_PHASE=acceptance MARKETCLAW_EXPECTED_ACTIVE_PORT="$MARKETCLAW_CANDIDATE_PORT"
  export MARKETCLAW_HEALTH_URL=https://market.zhengmu.cn
  sh "$profile_dir/scripts/verify.sh"
  printf '%s\n' 'oneClick=ALREADY_DEPLOYED verified=true databaseMigrationAttempted=false'
  exit 0
fi
verify_predeploy_vhost
stage=preflight
switch_attempted=false
switch_succeeded=false
finish() {
  result=$?
  trap - 0 HUP INT TERM
  if [ "$result" -ne 0 ]; then
    printf 'oneClick=FAIL stage=%s sourceDatabaseRestoreAttempted=false\n' "$stage" >&2
    if [ "$switch_attempted" = true ] && [ "$dry_run" != true ]; then
      if [ "$switch_succeeded" = true ]; then rollback_from=$MARKETCLAW_CANDIDATE_PORT; else rollback_from=$MARKETCLAW_ACTIVE_PORT; fi
      export MARKETCLAW_DEPLOYMENT_PHASE=rollback MARKETCLAW_EXPECTED_ACTIVE_PORT="$rollback_from"
      if sh "$profile_dir/scripts/rollback.sh"; then
        printf '%s\n' 'applicationRollback=PASS sourceDatabaseRestored=false'
      else
        printf '%s\n' 'applicationRollback=FAIL manual-recovery-required sourceDatabaseRestored=false' >&2
      fi
    fi
  fi
  exit "$result"
}
trap finish 0
trap 'exit 130' HUP INT TERM

stage=artifact
sh "$profile_dir/scripts/deploy.sh" prepare
stage=backup-and-isolated-restore
sh "$profile_dir/scripts/backup.sh" --source verified-active
stage=migration
if [ "$dry_run" = true ]; then
  print_plan 'reviewed-artifact-prisma-migrate-deploy,never-reset-database'
else
  # Uses the same verified immutable image and private Compose configuration as deploy.sh.
  compose run --rm --no-deps --entrypoint node app node_modules/prisma/build/index.js migrate deploy
fi
stage=start-candidate
sh "$profile_dir/scripts/deploy.sh" start
export MARKETCLAW_DEPLOYMENT_PHASE=candidate-started MARKETCLAW_EXPECTED_ACTIVE_PORT="$MARKETCLAW_ACTIVE_PORT"
export MARKETCLAW_HEALTH_URL="http://127.0.0.1:$MARKETCLAW_CANDIDATE_PORT"
stage=candidate-business-verification
sh "$profile_dir/scripts/verify.sh"
stage=cutover
export MARKETCLAW_DEPLOYMENT_PHASE=pre-cutover
switch_attempted=true
bash "$profile_dir/scripts/execute-cutover.sh"
switch_succeeded=true
stage=public-business-verification
export MARKETCLAW_DEPLOYMENT_PHASE=acceptance MARKETCLAW_EXPECTED_ACTIVE_PORT="$MARKETCLAW_CANDIDATE_PORT"
export MARKETCLAW_HEALTH_URL=https://market.zhengmu.cn
sh "$profile_dir/scripts/verify.sh"
if [ "$dry_run" = true ]; then result_label=PLAN_ONLY; else result_label=PASS; fi
printf 'oneClick=%s dryRun=%s sourceDatabaseRestored=false source=%s release=%s\n' "$result_label" "$dry_run" "$MARKETCLAW_EXPECTED_REVISION" "$MARKETCLAW_RELEASE_TAG"
