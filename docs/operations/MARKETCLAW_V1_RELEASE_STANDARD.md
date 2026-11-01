# MarketClaw V1 Release Standard

## Single source of truth

The b172 development lineage is the only MarketClaw V1 application lineage. The d924 release is a read-only historical archive and is not a merge or deployment source.

The normal release chain is:

`Local -> GitHub pull request -> immutable Release image -> Staging -> Production`

Code review, exact-SHA CI/Release Gate and official artifact delivery precede deployment. After the owner approves an exact version, commit and digest, `scripts/release-production.ps1` consumes that already delivered artifact and its trusted `release-build.json`; it does not push a branch, tag, build, or invoke Actions. Use a reviewed revision of the release scripts with a clean tracked working tree (still checked), which need not equal the application image's source commit. The runner performs a fresh backup with isolated restore, migration rehearsal, candidate checks, production activation, post-activation checks and MarketClaw-only application rollback on failure. Credentials and the root-readable production topology profile remain outside Git; the command never prints them.

The formal shared-host chain still calls the existing `common.sh` capacity gate: root available space must be at least 35 GiB **and** root use at most 70%. These are the current project checks, not a cloud-provider standard; this artifact/lifecycle change does not revise them or approve an exception. `release-production.ps1` checks before transfer; the formal runner checks before backup/acquisition and before production migration and activation. A failed/unreadable capacity result stops subsequent operations. Copy the reviewed `common.sh` with the formal runner. A separately reviewed dynamic budget would require its own scoped change before deployment.

### Build once and deliver by digest

The existing `release-image.yml` serializes tag pushes and manual dispatches under the same version concurrency group (`cancel-in-progress: false`). Only a positively identified missing registry manifest without an expected existing digest permits a new build. Authentication, network and ambiguous errors stop. An existing version requires the previously delivered `expected_digest`; it must match the registry, OCI version/revision and application BUILD_ID before reuse. A tag-push rerun without that digest stops; manual dispatch from main can verify/reuse the same artifact. It never overwrites a mismatched existing version. This lock covers this repository's workflow, not independent publishers; keep other publishing entry points disabled by operating policy.

`export_offline` defaults to false. GHCR and the immutable digest are the normal delivery channel; metadata remains small. Only explicitly requested manual export saves a verified existing image as a tar and records its SHA256. Existing v1.4.28 must be reused, never rebuilt. The independent pull/startup verification remains in the existing workflow. If interrupted after publication, reuse the published digest instead of building another candidate. No PR or ordinary commit gains a new official-image trigger.

### Acceptance and bounded resource retention

Do not overlap host deployment and finalization operations. An already occupied candidate slot or existing release directory stops without adopting or overwriting old resources; investigate that exact prior invocation. Restore-test containers/networks retain their existing scoped lifecycle. Candidate app/Caddy containers are stopped after technical checks and retained until real business acceptance. Failure keeps diagnostic and rollback assets and never retires versions.

After technical success, `release-completed.json` records exact candidate IDs, active/previous image IDs, digest, backup and optional archive identity. Smoke tests only produce `BUSINESS_ACCEPTANCE=PENDING`. The operator obtains actual owner business acceptance and an explicit itemized cleanup approval, then invokes the same entry with `-FinalizeResources -AcceptancePlanPath <approved-json>` (without `-ApproveDeployment`). This operation performs no deployment or migration. The approved JSON has these fields:

```json
{
  "version": "vX.Y.Z",
  "commit": "<40 hex>",
  "digest": "sha256:<64 hex>",
  "receiptSHA256": "<hash of this release-completed.json>",
  "previousStableImage": "sha256:<confirmed previous stable image ID>",
  "businessAcceptance": {
    "passed": true, "approvedBy": "<responsible owner>",
    "acceptedAt": "<ISO timestamp after deployment>", "evidence": "<actual business acceptance record>"
  },
  "removeContainers": ["<full stopped candidate container ID from receipt>"],
  "removeImages": ["sha256:<explicitly approved obsolete MarketClaw image ID>"],
  "removeArchives": []
}
```

Use empty arrays where nothing is approved; a missing array stops, and never populate arrays with wildcard discovery. Archive cleanup is limited to this invocation's optional tar, with unchanged SHA256 and a successful exact GHCR digest lookup using the existing `docker manifest inspect` command (no Buildx plugin or image download). Finalization validates the whole plan first and rechecks each target immediately before removal. Each image check rereads saved rollback/configuration references; each removal rechecks the active release, rollback image and unchanged retention record. Current N, stable N-1, all running/stopped container references, foreign image tags/digests and unknown candidate ownership are protected. Digest-only images are eligible only when their repository/source identity is known; images with no tag or digest identity remain protected. Shared layers are inspected and removal uses exact Docker IDs without force; Docker retains referenced shared layers. No volume deletion, global prune or physical storage deletion is permitted.

The first retention record requires an existing healthy production predecessor, its local rollback image and the owner's `previousStableImage` confirmation. This existing-update runner does not provision an empty production host. Failure or rollback before business acceptance leaves the list unchanged and blocks finalization of the failed candidate. After an accepted release has been rolled back, a subsequent successful release can use the previously recorded N-1 as its predecessor only with an additional approved `rollbackFromImage` equal to the old record's current image. This records the recovery transition without inventing a new active state; all recovery dependencies still remain protected. These checks do not make concurrent host operations transactional: deployment/rollback and cleanup must remain separate operator actions.

Only successful owner-confirmed finalization updates `stable-releases.json` to N/N-1. This is a retention target, not authority to delete unique backups, protected candidates or old recovery dependencies. Such exceptions remain until separately resolved. Individual removals are recorded in `resource-finalization.jsonl`; on a partial cleanup failure stop, inspect that audit and approve a revised remaining list instead of blindly retrying. No historical inventory is automatically deleted. Ordinary successful releases need only the two stable application images; the candidate is additional during the release window. Small identity, approval, backup and rollback records remain.

### Image and actual model configuration

`production.env` supplies `MC_CANDIDATE_ENV` / `MC_ACTIVE_ENV` (Compose interpolation sources) and the corresponding Compose roots. These are not necessarily the files loaded into the application: the resolved app `env_file`, selected by `MARKETCLAW_ENV_FILE`, is the actual runtime source. Never treat `.env.example` or changing the interpolation model alone as a production model update.

After verifying the exact immutable image, the formal runner reads its `scripts/start.js --print-runtime-contract` in a read-only, network-disabled one-shot container. The existing transport includes `scripts/prepare-release-model.cjs`. The runner inspects each merged slot template with `config --no-interpolate --no-env-resolution --no-path-resolution`, requires its single runtime reference to be `${MARKETCLAW_ENV_FILE}` or `${MARKETCLAW_ENV_FILE:-.env}`, and reads the one literal absolute path from the controlled interpolation source (rejecting conflicting shell overrides). It requires that runtime file to resolve under MarketClaw, and writes exclusive mode-0600 `.candidate.runtime.env` / `.active.runtime.env` in that exact release directory. Only the model field changes in those copies; `.candidate.env` / `.active.env` bind the image, release and new runtime-file path. Source files remain untouched; missing/duplicate keys, multiple runtime files, conflicting effective Compose model/image or existing output files stop the release. Environment contents are never logged.

Before production migration or application startup, both fully resolved Compose configurations must match the image/model contract, and both run the new image's `scripts/start.js --check-runtime`. This executes the same production auth/provider/model guards without starting Next or calling the model. It is not a startup bypass. Running production model identity is checked again after activation. On success, existing `current-active.env` / `current-candidate.env` pointers receive the release-specific interpolation copies, so subsequent invocations retain the new runtime-file paths.

The backup includes an independent `rollback.env` / `rollback.runtime.env`, checked against the previous running image/model and included in SHA256SUMS. Application rollback uses that snapshot, not a potentially overwritten current pointer. Preserve those files, the original runtime source, deployment archive and old image. Model service availability is a separate rollback criterion: a retired upstream version can make **AI rollback unavailable even when application rollback and health pass**. Do not claim application health proves AI recovery.

Example shape (values must be the explicitly approved target and configured operator secrets):

`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/release-production.ps1 -Version vX.Y.Z -Commit <40-hex-commit> -ImageDigest sha256:<64-hex> -MetadataPath <trusted-release-build.json> -ServerTarget <user@host> -SshIdentity <absolute-key-path> -ApproveDeployment`

Default acquisition is GHCR by digest. For a separately approved offline fallback, add `-ImageSource Offline -ArchivePath <verified-existing-tar>`; its SHA256 must match the trusted metadata before any server access. The server also validates the loaded archive identity, image labels and BUILD_ID. Neither route builds an image. `-PlanOnly` lists stages without external access; it is not a deployment validation result. Both execution switches represent prior owner approval, not permission granted by the script itself.

For a light or ordinary-risk change when GitHub-hosted Actions is unavailable for an external account reason, the approved fallback is:

`Local change -> isolated local equivalent validation -> GitHub commit/PR record -> owner approval -> existing Docker/Compose release path -> production smoke test`

GitHub remains the code, review, and version-record system. An unavailable Actions run is recorded as `BLOCKED_EXTERNAL`, never as PASS. This fallback does not authorize a self-hosted runner, another CI platform, a new server, weaker checks, or server-side source edits/builds.

No server-side source edits or server-side application builds are permitted. A release is identified by the Git commit SHA and an immutable image reference.

The application, PostgreSQL, and Caddy images are all supplied as immutable digest references. The Node.js build and runtime image is pinned in `Dockerfile`. Caddy publishes `X-MarketClaw-Release` from the required release identifier so a deployed response can be traced to its approved candidate.

Production supports `STANDARD_DEDICATED_DEPLOYMENT` and the narrowly scoped `SHARED_HOST_NGINX_COMPAT` profile defined in `MARKETCLAW_DEPLOYMENT_PROFILES.md`. Dedicated Caddy retains public 80/443. On the approved shared host, the existing Nginx TLS edge proxies only `market.zhengmu.cn` to an internal Caddy bound at `127.0.0.1:3210`. Neither profile may expose the application or database on a public host port.

## Pull request gate

The GitHub V1 Release Gate normally verifies:

1. clean dependency install with `npm ci`;
2. Prisma schema validation, client generation, and migration deployment against an ephemeral PostgreSQL service;
3. scope guard, TypeScript, production authentication boundary, enterprise WeChat callback protocol, and Provider adapter contract tests;
4. optimized Next.js build;
5. Docker image build tagged with the candidate commit SHA.

The Provider contract gate uses a synthetic credential and mock HTTP transport. It never calls a live Provider and cannot admit a real credential.

### Risk-tier exception for externally unavailable Actions

Before using the fallback, review the exact candidate. Any `DROP`, irreversible data transformation, tenant-isolation risk, authentication-system redesign, enterprise WeChat authorization-scope expansion, or other high-risk change remains subject to the stricter GitHub/Release Gate and must stop while that gate is unavailable.

For a light or ordinary-risk change only, the owner may accept complete isolated local equivalents while GitHub Actions is `BLOCKED_EXTERNAL`. The final candidate must actually pass the applicable build, typecheck, lint/scope, Prisma schema and additive-migration checks, tenant isolation, authentication boundaries, critical product paths, secret/dependency security scan, and Docker/Compose integration. Existing evidence may be reused only when it covers the same candidate and unchanged behavior; an unrun check is not PASS. Backup, rollback, production approval, and post-release smoke requirements remain unchanged.

## Dify legacy isolation

Dify adapter and workflow files are retained only as historical source assets. They are not imported by the V1 application, Provider runtime, build entrypoints, preflight, or deployment configuration. V1 runtime configuration accepts only the Volcengine Ark adapter and `ARK_API_KEY`; the runtime reference scan fails if a Dify import or workflow configuration name re-enters a V1 runtime file.

## Release gate

Before a release is published:

- the candidate commit is immutable and its working tree is clean;
- the application image is addressed by immutable digest;
- production and staging environment values are supplied outside Git;
- `AUTH_MODE=required` and the production login/session variables are configured;
- the PostgreSQL URL and Provider/enterprise WeChat variables are present without being printed;
- a database backup has completed and its restore procedure has been checked;
- the Prisma migration plan has been reviewed separately. Database migration is never implicit in application activation.

## Staging gate

Staging must use the same application image intended for production. Required checks:

- application container and PostgreSQL health checks pass;
- unauthenticated pages and protected APIs fail closed;
- production login establishes a signed, expiring, HTTP-only session;
- enterprise separation checks pass for read and write paths;
- `/api/wecom/events` and `/api/wecom/command` are the only public enterprise WeChat API paths;
- valid, invalid, and malformed callback verification cases behave as specified;
- Provider configuration preflight passes without exposing a credential;
- the approved health URL succeeds through Caddy; the shared profile must first pass the same checks through its loopback Caddy before any Nginx upstream switch.

## Production activation

Production activation may begin only after staging sign-off, backup confirmation, and an explicit release approval. The selected profile's `deploy.sh` activates the already-built image and must not build from server source. In shared mode, deployment starts RC7 without stopping RC5 or changing the public Nginx upstream; loopback verification and an explicit cutover approval are separate gates.

## Rollback conditions

Rollback immediately when any of these occurs after activation:

- authentication bypass, session validation failure, or enterprise isolation failure;
- callback verification regression or unintended public API exposure;
- application or PostgreSQL health check failure beyond the agreed observation window;
- elevated 5xx responses, failed startup preflight, or Provider failures that break the visible V2 path;
- schema incompatibility or any unexpected data write.

Dedicated rollback means reactivating the previously approved immutable application image. Shared-host rollback changes only the MarketClaw upstream back to RC5 `127.0.0.1:3202`, verifies Nginx syntax, performs a controlled reload, and preserves RC7 data and logs. A database restore is a separate, explicitly approved operation and is used only when a reviewed migration changed data or schema. After rollback, rerun public health, authentication, callback, and database read checks.

## 2026-11-01 local release lifecycle change

- Objective / scope: simplify the three existing official-image, operator and formal-slot entries; update their existing regression test and this standard/index only. No Compose, application/auth code, schema, dependency, new workflow or tool changes.
- Related Versions: [PR91 delivery](../version-history/2026-10-31-pr91-formal-delivery.md), [PR92 scope](../version-history/2026-11-01-pr92-ci-scope.md), [model/rollback incident](../version-history/2026-10-24-yunmubao-smart-reply-incident.md). Preserve delivered artifacts, runtime model snapshots and application-only rollback without discarding later customer writes.
- Change: retain same-version workflow serialization; add exact existing-artifact reuse and optional tar export; consume delivered identity without source publication/build; add owner-approved exact resource finalization to the existing runner. Reuse metadata explicitly distinguishes verification/reuse from a new registry push. Preserve the clean tracked runner, capacity, backup/restore, model, health and rollback checks.
- Local validation: `node --test scripts/release-production.test.js` covers 22 tests, including actual Bash/PowerShell control flow with synthetic external commands, identity rejection, rollback, scoped cleanup, N/N-1, shared layers, saved rollback tag references and other-project protection. No real registry publication, Docker deletion, production access or customer-data use. Shell blocks and PowerShell parse checks are included in the local review; these do not prove a live release or GitHub scheduler behavior.
- Status: local review only; no commit/push, official tag, new image or deployment. Existing v1.4.28 is not rebuilt. Owner review and subsequent authorized exact-commit CI remain pending; real business acceptance is required after any separately approved deployment. No automatic historical cleanup or production permission is granted by this change.
- Independent boundary review: reproduced and corrected four gaps in the existing finalizer: digest-only images were never eligible, a subsequent release after accepted-version rollback could not advance retention, saved rollback references were stale after preflight, and absent candidate ownership fields could compare equal. Reuse one active-release check before mutations, reject changed retention, require explicit rollback-transition approval, and reread recovery references. Replace the finalizer's Buildx lookup with the existing Docker CLI manifest query to avoid an implicit server plugin requirement. No changes to the already reviewed workflow/PowerShell behavior in this review round.
- Review verification: 12/12 focused tests PASS (six added boundary tests plus six relevant existing cleanup/syntax tests); the prior full 22-test result is historical, not rerun or relabeled as a new full-suite pass. Four new tests first reproduced failures. Actual acquisition shell exercised with fixed v1.4.28 identity and simulated pull/digest/SHA/version/BUILD_ID failures; no fallback load/build occurred. Local delivered identity record was inspected; no registry/production access or official-image rebuild. First retention, failed/rolled-back candidate, missing list/receipt/rollback image, changed retention, new dependencies and foreign resources are covered.
- Size/necessity review: most additions implement the requested exact resource ownership, approval and retention checks plus negative tests; source publication/build orchestration was removed. Repeated artifact checks are separate transport/registry/loaded-image trust boundaries. Shared active-state checks are now one function. Real business acceptance is supplied by the responsible owner's evidence, not inferred or authenticated by a smoke test. Next eligibility: owner-approved push for review/CI only, not production deployment.
- UNIQUE_GOAL: reduce duplicate release assets; GOAL_PROGRESS: local implementation and regression verification; PROGRESS_DELTA: reuse/optional transport/approved lifecycle now represented in existing entries; DEVIATION_VALUE: 0; DEVIATION_STATUS: within scope; 已完成: code and necessary release instructions; BLOCKER: owner confirmation before external publication; NEXT_SINGLE_ACTION: review this local diff.
