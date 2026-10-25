# MarketClaw V1 Release Standard

## Single source of truth

The b172 development lineage is the only MarketClaw V1 application lineage. The d924 release is a read-only historical archive and is not a merge or deployment source.

The normal release chain is:

`Local -> GitHub pull request -> immutable Release image -> Staging -> Production`

After an owner approves an exact version and commit, the supported operator entry is `scripts/release-production.ps1`. It runs the local release gate, pushes the exact branch, waits for the existing pull-request gate, creates the immutable version tag, waits for the existing image workflow, verifies and transfers that workflow's offline artifact, then invokes the shared-host formal-slot runner. The runner performs a fresh backup with isolated restore, migration rehearsal, candidate checks, production activation, post-activation checks and MarketClaw-only application rollback on failure. Credentials and the root-readable production topology profile remain outside Git; the command never prints them.

The formal shared-host chain calls the existing `common.sh` capacity gate: root available space must be at least 35 GiB **and** root use at most 70%. `release-production.ps1` checks the server before artifact download/transfer and immediately before scp; `release-formal-slot.sh` checks before backup/unpack and again before production migration and activation. A failed/unreadable capacity result stops subsequent operations. Copy the reviewed `common.sh` with the formal runner; do not substitute a historical runner or lower thresholds.

### Image and actual model configuration

`production.env` supplies `MC_CANDIDATE_ENV` / `MC_ACTIVE_ENV` (Compose interpolation sources) and the corresponding Compose roots. These are not necessarily the files loaded into the application: the resolved app `env_file`, selected by `MARKETCLAW_ENV_FILE`, is the actual runtime source. Never treat `.env.example` or changing the interpolation model alone as a production model update.

After verifying the exact immutable image, the formal runner reads its `scripts/start.js --print-runtime-contract` in a read-only, network-disabled one-shot container. The existing transport includes `scripts/prepare-release-model.cjs`. The runner inspects each merged slot template with `config --no-interpolate --no-env-resolution --no-path-resolution`, requires its single runtime reference to be `${MARKETCLAW_ENV_FILE}` or `${MARKETCLAW_ENV_FILE:-.env}`, and reads the one literal absolute path from the controlled interpolation source (rejecting conflicting shell overrides). It requires that runtime file to resolve under MarketClaw, and writes exclusive mode-0600 `.candidate.runtime.env` / `.active.runtime.env` in that exact release directory. Only the model field changes in those copies; `.candidate.env` / `.active.env` bind the image, release and new runtime-file path. Source files remain untouched; missing/duplicate keys, multiple runtime files, conflicting effective Compose model/image or existing output files stop the release. Environment contents are never logged.

Before production migration or application startup, both fully resolved Compose configurations must match the image/model contract, and both run the new image's `scripts/start.js --check-runtime`. This executes the same production auth/provider/model guards without starting Next or calling the model. It is not a startup bypass. Running production model identity is checked again after activation. On success, existing `current-active.env` / `current-candidate.env` pointers receive the release-specific interpolation copies, so subsequent invocations retain the new runtime-file paths.

The backup includes an independent `rollback.env` / `rollback.runtime.env`, checked against the previous running image/model and included in SHA256SUMS. Application rollback uses that snapshot, not a potentially overwritten current pointer. Preserve those files, the original runtime source, deployment archive and old image. Model service availability is a separate rollback criterion: a retired upstream version can make **AI rollback unavailable even when application rollback and health pass**. Do not claim application health proves AI recovery.

Example shape (values must be the explicitly approved target and configured operator secrets):

`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/release-production.ps1 -Version vX.Y.Z -Commit <40-hex-commit> -Branch codex/<approved-branch> -PullRequest <number> -ServerTarget <user@host> -SshIdentity <absolute-key-path>`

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
