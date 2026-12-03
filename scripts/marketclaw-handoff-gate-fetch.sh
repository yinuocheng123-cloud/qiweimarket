#!/usr/bin/env bash
# Policy-owned explicit fetch of the immutable same-image handoff candidate.
#
# "Who may run the policy" and "where the candidate comes from" are two separate things:
#   - the policy may run only from the two listed repositories, only by manual dispatch of the
#     gate branch, and only when the policy checkout is the workflow commit itself;
#   - the candidate always comes from one fixed repository over HTTPS, one fixed ref and one
#     fixed commit. Nothing here is taken from workflow inputs.
# A fork run is a rehearsal. A run in the upstream repository still needs the maintainers'
# own review of the policy commit; neither is an approval.
#
# Every check ends in an explicit "|| fail": this file must fail closed on bash 3.2 as well,
# where "set -e" does not stop on a failing [[ ]].
set -u

SOURCE_URL='https://github.com/yinuocheng123-cloud/qiweimarket.git'
CANDIDATE_REF='refs/pull/121/head'
CANDIDATE_SHA='96a23c50d3012b5282e0179e82ccd636c7bc7a9b'
CANDIDATE_LOCAL_REF='refs/handoff-gate/candidate'
OVERLAY_REF='refs/pull/122/head'
OVERLAY_SHA='1f5153d4df3cfb6aaa1fa4139bd176b7c8ed7022'
OVERLAY_LOCAL_REF='refs/handoff-gate/type-overlay-source'
POLICY_REF='refs/heads/codex/marketclaw-handoff-gate'
FORK_REPOSITORY='yfccccc/qiweimarket'
UPSTREAM_REPOSITORY='yinuocheng123-cloud/qiweimarket'

fail() { printf '::error::handoff gate fetch: %s\n' "$1" >&2; exit 1; }

policy_identity() {
  policy_root=$1
  role=''
  case "${GITHUB_REPOSITORY:-}" in
    "$FORK_REPOSITORY") role='FORK_REHEARSAL' ;;
    "$UPSTREAM_REPOSITORY") role='UPSTREAM_REQUIRES_INDEPENDENT_MAINTAINER_REVIEW_OF_POLICY_SHA' ;;
    *) fail 'the policy may run only in the two listed repositories' ;;
  esac
  test "${GITHUB_EVENT_NAME:-}" = workflow_dispatch || fail 'the policy runs only by manual dispatch'
  test "${GITHUB_REF:-}" = "$POLICY_REF" || fail 'the policy runs only from the gate branch'
  printf '%s\n' "${GITHUB_SHA:-}" | grep -Eq '^[0-9a-f]{40}$' || fail 'workflow commit is not a full SHA'
  head=$(git -C "$policy_root" rev-parse --verify 'HEAD^{commit}') || fail 'policy checkout is not readable'
  test "$head" = "$GITHUB_SHA" || fail 'policy checkout is not the workflow commit'
  if test -n "${GITHUB_WORKFLOW_SHA:-}"; then
    test "$GITHUB_WORKFLOW_SHA" = "$GITHUB_SHA" || fail 'workflow file commit differs from the policy commit'
  fi
  changed=$(git -C "$policy_root" status --porcelain=v1 --untracked-files=no) || fail 'policy checkout status is not readable'
  test -z "$changed" || fail 'policy checkout has modified tracked files'
  printf 'POLICY_RUN_REPOSITORY=%s\nPOLICY_RUN_ROLE=%s\nPOLICY_SHA=%s\n' "$GITHUB_REPOSITORY" "$role" "$head"
}

# Fetch one fixed ref from the fixed repository and require the fixed commit. No credentials are used.
fetch_fixed() {
  repository=$1; remote_ref=$2; local_ref=$3; expected=$4
  git -C "$repository" -c credential.helper= -c http.extraheader= fetch --quiet --no-tags --no-recurse-submodules \
    "$SOURCE_URL" "+$remote_ref:$local_ref" || fail "cannot fetch $remote_ref from the fixed source repository"
  actual=$(git -C "$repository" rev-parse --verify "$local_ref^{commit}") || fail "$local_ref is missing after the fetch"
  test "$actual" = "$expected" || fail "$remote_ref moved: it is no longer the reviewed commit"
}

checkout_candidate() {
  repository=$1
  git -C "$repository" checkout --quiet --force --detach "$CANDIDATE_SHA" || fail 'cannot check out the candidate'
  head=$(git -C "$repository" rev-parse --verify 'HEAD^{commit}') || fail 'candidate HEAD is not readable'
  test "$head" = "$CANDIDATE_SHA" || fail 'candidate HEAD is not the reviewed commit'
  again=$(git -C "$repository" rev-parse --verify "$CANDIDATE_LOCAL_REF^{commit}") || fail 'candidate ref is missing'
  test "$again" = "$CANDIDATE_SHA" || fail 'candidate ref is not the reviewed commit'
  changed=$(git -C "$repository" status --porcelain=v1 --untracked-files=all) || fail 'candidate status is not readable'
  test -z "$changed" || fail 'candidate checkout is not clean'
  printf 'CANDIDATE_SOURCE=%s %s\nCANDIDATE_SHA=%s\n' "$SOURCE_URL" "$CANDIDATE_REF" "$head"
}

main() {
  mode=${1:-}
  case "$mode" in
    in-place)
      # The job's own checkout (the policy commit) is replaced by the candidate, so every later
      # command of the job runs on the candidate. History already fetched by the job is kept.
      test "$#" -eq 2 || fail 'usage: in-place <checkout>'
      policy_identity "$2"
      fetch_fixed "$2" "$CANDIDATE_REF" "$CANDIDATE_LOCAL_REF" "$CANDIDATE_SHA"
      checkout_candidate "$2"
      ;;
    beside)
      # The policy checkout stays; the candidate gets its own repository with full history,
      # all branches and tags of the fixed source repository, like a fetch-depth 0 checkout.
      test "$#" -eq 3 || fail 'usage: beside <policy-checkout> <new-candidate-directory>'
      policy_identity "$2"
      test ! -e "$3" || fail 'candidate directory already exists'
      git init --quiet "$3" || fail 'cannot create the candidate repository'
      git -C "$3" remote add origin "$SOURCE_URL" || fail 'cannot register the fixed source repository'
      git -C "$3" -c credential.helper= -c http.extraheader= fetch --quiet --tags --no-recurse-submodules \
        origin '+refs/heads/*:refs/remotes/origin/*' || fail 'cannot fetch the fixed source repository'
      fetch_fixed "$3" "$CANDIDATE_REF" "$CANDIDATE_LOCAL_REF" "$CANDIDATE_SHA"
      checkout_candidate "$3"
      ;;
    type-overlay-source)
      # Adds only objects and one private ref; the candidate work tree is not touched.
      test "$#" -eq 2 || fail 'usage: type-overlay-source <candidate-checkout>'
      head=$(git -C "$2" rev-parse --verify 'HEAD^{commit}') || fail 'candidate HEAD is not readable'
      test "$head" = "$CANDIDATE_SHA" || fail 'candidate HEAD is not the reviewed commit'
      fetch_fixed "$2" "$OVERLAY_REF" "$OVERLAY_LOCAL_REF" "$OVERLAY_SHA"
      printf 'TYPE_OVERLAY_SOURCE=%s %s\nTYPE_OVERLAY_SOURCE_SHA=%s\n' "$SOURCE_URL" "$OVERLAY_REF" "$OVERLAY_SHA"
      ;;
    *) fail 'usage: in-place <checkout> | beside <policy-checkout> <new-candidate-directory> | type-overlay-source <candidate-checkout>' ;;
  esac
}

# The whole file is parsed before anything runs: "in-place" replaces the work tree this file lives in.
main "$@"; exit $?
