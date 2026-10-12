# Isolated delivery rehearsal

This supplements the existing dedicated `compose.yml` and `Caddyfile`; it does not replace the production release chain. PR #58 supplies the four-tab application. This branch adds local delivery orchestration and narrowly scoped employee onboarding/session fixes. Keep both PRs Draft until real acceptance and release gates pass.

## One operation after initial setup

`node scripts/deploy-isolated.js <absolute-path-to-private-manifest.json>`

Copy the adjacent JSON example outside Git and fill the reviewed commit, version and immutable artifact identity. A local `sha256:…` image ID is accepted explicitly as an image ID, **not** as a registry manifest digest. Images must already be imported/pulled by the approved artifact process. No image build, push or pull is hidden in this command.

The private environment file must contain independently generated test-only values for `POSTGRES_DB` and `POSTGRES_USER` (both start with `mc_test_`), `POSTGRES_PASSWORD` (24+ characters), `DATABASE_URL` pointing to that user/database on `postgres:5432`, `AUTH_MODE=required`, and `MARKETCLAW_SESSION_SECRET` (32+ characters). Use a fresh random secret, never the production file. Preserve the application’s existing runtime settings for provider/model/reasoning; use a synthetic API key in rehearsal. No paid provider request is part of deployment. Do not put real WeCom credentials or authorization data in this environment.

The executable validates the local Docker endpoint, exact artifact/OCI identity, available disk, loopback port, project-owned volumes/networks, database credentials and mounts. It starts only the named isolated database, dumps it, validates the archive and restores it into a separate disposable database, runs additive migrations, starts the fixed application, checks health/build identity and unauthenticated API denial. Repeating the operation reuses the database/volumes; it does not reinitialize users or tenants. Backups and restore-probe databases are retained until explicit cleanup. A failed step stops subsequent steps and reports a redacted error and backup location.

This entry is **local HTTP only**. It deliberately rejects production targets, real WeCom configuration, shared volumes and external namespaces. A successful run is `PASS_LOCAL`, including synthetic-account fixed-image business checks; real WeCom acceptance remains pending. It is not the requested final public HTTPS test entry or a production deployment approval.

The same deployment command invokes `scripts/isolated-artifact-acceptance.js` and checks real password HTTP login, all four internal pages, authenticated build identity and role/member boundaries. It creates and removes only invocation-specific synthetic records in the verified local container. It neither calls a paid model nor claims native-client acceptance. The operator need not invoke it separately. The shared-host production entry is now integrated in Draft as `sh deployment/shared-host/scripts/deploy.sh one-click`; see below. Its stage/HTTP fault probes are PASS_SIMULATION, not a production deployment verification. Tests: `node --test scripts/deploy-isolated.test.js`; isolated authorization/session cases: `DATABASE_URL=postgresql://…@127.0.0.1:55441/sales_p0 node scripts/wecom-onboarding-database.js`.

## Recovery

Do not restore a database merely to undo an application upgrade. After examining the failure, select a verified schema-compatible previous application image/commit/version in the same manifest and run the same command. New database writes, current passwords and authentication versions remain. Schema incompatibility stops recovery until reviewed. Database recovery is a separate restore into an isolated target, never automatic source replacement or volume deletion. The restore probe is evidence of archive readability, not proof that every older application remains schema-compatible.

## Enterprise onboarding boundary

Existing `lib/wecom/authorization-service.ts` owns validated installation, encrypted credential staging, unique Suite/CorpID mapping, initial administrator and BusinessPack provisioning. Do not populate this from production exports. `lib/wecom/employee-onboarding.ts` adds first-login sales binding only after official OAuth identity **and** the official customer-contact member list verify that exact ID. Existing bindings/disabled accounts/roles remain unchanged. A user outside customer-contact scope is not automatically enabled; administrators retain the existing explicit binding flow. No display-name matching, cross-tenant copying or permission expansion.

Cancellation now increments existing member authentication versions atomically with cancellation. It revokes already issued sessions, including website sessions of those bound members. Independently permitted website credentials remain usable afterwards; a repeated cancel does not revoke later website sessions again. OAuth uses the current authentication version. Four internal features do not imply automatic chat-body access; the separate data permission remains unavailable.

## Outstanding real-entry prerequisite

The provider-side independent trusted URL/callback/native-entry configuration and reversal must be verified without overwriting formal settings. Browser transport is unavailable. No new scan, permanent-code copy, production route change or server test resource creation is permitted as a shortcut. Local simulated authorization does not count as real installation acceptance.

## Shared-host one-operation entry (Draft; do not execute in production this round)

Reuse the existing private shared-host environment and reviewed topology/artifact values. The explicit entry is `sh deployment/shared-host/scripts/deploy.sh one-click`. It selects only the existing shared-host profile and exact public host market.zhengmu.cn; test/staging still use the isolated Node entry above. No server access, credential acquisition, build, initialization, or new tenant is hidden in this command.

The operator must supply an approved formal artifact and current topology, `MARKETCLAW_TARGET_ENVIRONMENT=production`, exact deployment approval `MARKETCLAW_PRODUCTION_DEPLOY_APPROVED=DEPLOY_REVIEWED_MARKETCLAW_ARTIFACT`, `MARKETCLAW_OWNER_ACCEPTANCE=PASS_REAL`, and schema-compatible rollback evidence (`MARKETCLAW_SCHEMA_ROLLBACK_VERIFIED=true`) plus the existing explicit rollback authorization and verification account inputs. These are required inputs, not evidence generated by the script. None is granted by the current task or its synthetic fixtures. Current v1.1.3-p0-test is deliberately rejected by the existing formal release identity rule. Do not change its label or bypass this refusal.

Sequence: existing target/topology/capacity/artifact preparation → existing backup with separate restore probe → immutable-image Prisma migrate deploy → existing candidate start/health → administrator and employee login, four tabs, knowledge endpoint and role/tenant probes → existing traffic-switch entry → same public business verification. An already-active exact declared candidate is verified again without migration or initialization. Unknown/mixed topology remains rejected. Failures stop; failures at/after switch use the verified application rollback entry, preserving passwords, auth versions and business writes. Source-database restore is never automatic. The `prepare` and `start` subcommands retain artifact identity checks; default `deploy.sh` behavior remains available.

`MARKETCLAW_DRY_RUN=true` reports PLAN_ONLY and never claims deployment verification. Current tests use temporary local host/HTTP doubles for this shared-host orchestration. The existing isolated Docker first/repeat/failure/backup/restore/role/four-tab evidence remains valid for the fixed application; it does not prove a production cutover or real client acceptance. Run `node --test deployment/shared-host/tests/deploy-one-click.test.js`. The current versioned scope command is `node scripts/rc8-shared-host-gate.js --scope-version v1.1.3-p0-test`; only committed Git-archive inputs are accepted.
