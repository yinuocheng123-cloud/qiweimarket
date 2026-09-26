#!/usr/bin/env sh
set -eu
. "$(dirname -- "$0")/common.sh"

for variable in MARKETCLAW_VERIFY_ADMIN_EMAIL MARKETCLAW_VERIFY_ADMIN_PASSWORD MARKETCLAW_VERIFY_SALES_EMAIL MARKETCLAW_VERIFY_SALES_PASSWORD MARKETCLAW_VERIFY_CROSS_TENANT_PATH MARKETCLAW_EXPECTED_COMMIT MARKETCLAW_EXPECTED_RELEASE_TAG MARKETCLAW_CANDIDATE_PORT; do require_value "$variable"; done
require_port_number MARKETCLAW_CANDIDATE_PORT
case "$MARKETCLAW_VERIFY_CROSS_TENANT_PATH" in /api/*) ;; *) printf '%s\n' 'cross-tenant path must be an approved /api/ path' >&2; exit 1 ;; esac
if [ "$dry_run" = true ]; then
  if [ "${MARKETCLAW_EXECUTION_CONTRACT_PROBE:-false}" = true ]; then sh "$profile_dir/scripts/health-check.sh" >/dev/null; fi
  print_plan 'health,unauth-build-info-401,login,authenticated-build-info-identity,wrong-password,roles,session,logout,tenant-isolation,restart-recovery'
  exit 0
fi

base_url=${MARKETCLAW_HEALTH_URL:-http://127.0.0.1:$MARKETCLAW_CANDIDATE_PORT}
verify_restart=${MARKETCLAW_VERIFY_RESTART:-true}
umask 077
work_dir=$(mktemp -d)
trap 'rm -rf -- "$work_dir"' EXIT HUP INT TERM
create_body() {
  email_variable=$1; password_variable=$2; output_file=$3
  MARKETCLAW_VERIFY_BODY_EMAIL_VARIABLE="$email_variable" MARKETCLAW_VERIFY_BODY_PASSWORD_VARIABLE="$password_variable" MARKETCLAW_VERIFY_BODY_FILE="$output_file" node -e 'const fs=require("node:fs");fs.writeFileSync(process.env.MARKETCLAW_VERIFY_BODY_FILE,JSON.stringify({email:process.env[process.env.MARKETCLAW_VERIFY_BODY_EMAIL_VARIABLE],password:process.env[process.env.MARKETCLAW_VERIFY_BODY_PASSWORD_VARIABLE]}),{mode:0o600})'
}
login() {
  create_body "$1" "$2" "$4"
  status=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 -c "$3" -H 'content-type: application/json' --data-binary "@$4" "${base_url%/}/api/auth/login")
  [ "$status" = 200 ]
}

sh "$profile_dir/scripts/health-check.sh"
[ "$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "${base_url%/}/api/build-info")" = 401 ]
login MARKETCLAW_VERIFY_ADMIN_EMAIL MARKETCLAW_VERIFY_ADMIN_PASSWORD "$work_dir/admin.cookies" "$work_dir/admin.json"
login MARKETCLAW_VERIFY_SALES_EMAIL MARKETCLAW_VERIFY_SALES_PASSWORD "$work_dir/sales.cookies" "$work_dir/sales.json"
build_info=$(curl -fsS --max-time 15 -b "$work_dir/admin.cookies" "${base_url%/}/api/build-info")
printf '%s' "$build_info" | grep -Fq '"service":"marketclaw"'
printf '%s' "$build_info" | grep -Fq "\"commit\":\"$MARKETCLAW_EXPECTED_COMMIT\""
printf '%s' "$build_info" | grep -Fq "\"releaseTag\":\"$MARKETCLAW_EXPECTED_RELEASE_TAG\""
MARKETCLAW_VERIFY_WRONG_PASSWORD=marketclaw-intentionally-wrong-password create_body MARKETCLAW_VERIFY_ADMIN_EMAIL MARKETCLAW_VERIFY_WRONG_PASSWORD "$work_dir/wrong.json"
[ "$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 -H 'content-type: application/json' --data-binary "@$work_dir/wrong.json" "${base_url%/}/api/auth/login")" = 401 ]
curl -fsS --max-time 15 -b "$work_dir/admin.cookies" "${base_url%/}/admin" >/dev/null
if [ "${MARKETCLAW_VERIFY_WECOM_SALES_P0:-false}" = true ]; then
  for page in reply advisor arsenal action-log; do
    page_body=$(curl -fsS --max-time 15 -b "$work_dir/sales.cookies" "${base_url%/}/wecom-sidebar/$page")
    for label in 智能回复 参谋部 武器库 跟进记录; do printf '%s' "$page_body" | grep -Fq "$label"; done
  done
  [ "$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 -b "$work_dir/admin.cookies" "${base_url%/}/api/admin")" = 200 ]
  [ "$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 -b "$work_dir/admin.cookies" "${base_url%/}/api/admin/knowledge")" = 200 ]
  [ "$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 -b "$work_dir/sales.cookies" "${base_url%/}/api/admin")" = 403 ]
else
  curl -fsS --max-time 15 -b "$work_dir/sales.cookies" "${base_url%/}/wecom-sidebar/cnas-sales" >/dev/null
fi
curl -fsS --max-time 15 -b "$work_dir/admin.cookies" "${base_url%/}/api/state" >/dev/null
isolation_status=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 -b "$work_dir/sales.cookies" "${base_url%/}$MARKETCLAW_VERIFY_CROSS_TENANT_PATH")
case "$isolation_status" in 403|404) ;; *) exit 1 ;; esac
logout_status=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 -b "$work_dir/admin.cookies" -c "$work_dir/admin.cookies" -X POST "${base_url%/}/api/auth/logout")
case "$logout_status" in 200|204) ;; *) exit 1 ;; esac
post_logout_status=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 -b "$work_dir/admin.cookies" "${base_url%/}/api/state")
case "$post_logout_status" in 401|403|307|308) ;; *) printf 'sessionRevocation=FAIL httpStatus=%s\n' "$post_logout_status" >&2; exit 1 ;; esac
if [ "$verify_restart" = true ]; then compose restart app caddy; attempts=0; until sh "$profile_dir/scripts/health-check.sh" >/dev/null 2>&1; do attempts=$((attempts+1)); [ "$attempts" -lt 24 ] || exit 1; sleep 5; done; fi
printf 'verify=PASS buildInfoProtected=true authenticatedBuildInfo=true roles=true session=true logout=true tenantIsolation=true restartRecovery=%s secretExposed=false\n' "$verify_restart"
