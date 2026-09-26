# FOUR_FUNCTION_RELEASE_CLOSEOUT_V1

- Date: 2026-09-24
- Status: PRODUCTION_RELEASED_REAL_WECOM_ACCEPTANCE_PENDING
- Modules: shared-host Compose, release-gate integration, Gitleaks historical review, SARIF upload
- Final release commit: `7320007b9bf35d547f42acf1618406cb76f1fa57`
- Production changed: true

## Objective and fixed scope

Close only the two remaining GitHub failures for the approved four-function release: the shared Compose 502 and the security-scan/SARIF pair. Do not add an independent WeCom HTTPS entry, test Suite, domain, server, UI work, production database use, Nginx change, or deployment-platform redesign. Stop after the required checks pass and the already-authorized release/acceptance flow completes.

## Baseline and evidence

GitHub CI run 35997534657 on `7b09141` passed eight jobs and failed the security job. Release Gate run 35997539258 attempt 4 passed its preceding checks and image build, then all Caddy health requests returned 502 while the app reported Next.js ready. The exact Gitleaks finding is fingerprint `818fea7c5ed6cde7be7f78ecbec3cb38c224cf8a:deployment/shared-host/tools/nginx-upstream-transform.js:generic-api-key:15`; the preserved redacted result identifies a fixed SHA-256 configuration checksum, not a credential. SARIF upload independently failed because the pinned action used `/root` as artifact root while `results.sarif` was under the runner workspace.

## Root cause and minimal changes

The exact `7b09141` image was rebuilt from a detached clean worktree. With the original Compose topology, the app listened on `0.0.0.0:3000`, the app health check passed, Caddy resolved `app` on the shared edge network, direct Caddy-container access to `http://app:3000/api/health` returned 200, and host access through Caddy returned 200. Injecting a synthetic unusable `HTTP_PROXY` into the same Caddy container produced a deterministic 502 because Caddy's reverse proxy honors the proxy environment. Keeping that proxy and adding only `NO_PROXY/no_proxy=app,localhost,127.0.0.1` restored HTTP 200. This matches the failed runner's documented temporary HTTP proxy relay and Caddy EOF; application listen address, service name/port, Docker DNS/network, health path, readiness ordering and process lifetime are not defective.

The shared-host Caddy service now declares the exact internal bypass in uppercase and lowercase. The existing release contract asserts both values. No app source, public port, production Nginx, database topology, or health success condition changed.

The exact historical Gitleaks fingerprint is recorded in `.gitleaksignore`. No rule, directory, commit, path pattern or global allowlist is excluded; the original redacted finding and commit remain. Review disposition is one scan match, zero true secrets, one reviewed false positive.

The pinned Gitleaks action now receives `HOME=${{ github.workspace }}` only for its scan step, aligning its hard-coded SARIF artifact root with the actual report path. The scan and SARIF upload remain enabled.

## Verification so far

- Exact locked image build: PASS_LOCAL.
- Original Compose without injected proxy: HTTP through Caddy 200.
- Synthetic proxy fault: deterministic Caddy 502.
- Same fault plus exact internal `NO_PROXY/no_proxy`: HTTP through Caddy 200.
- Versioned scope negative tests: 3/3 PASS_LOCAL.
- `v1-ci.yml` actionlint: PASS_LOCAL; unrelated existing workflow shellcheck findings are not changed.
- Through the original Caddy service, `/api/health` and `/login` returned 200; synthetic admin and sales logins returned 200; authenticated build identity reported commit `7b09141`, build ID `7b09141c9294`, release tag `v1.1.4` and `source=release-artifact` for both roles; `/reply`, `/advisor`, `/arsenal` and `/action-log` returned 200 for both roles. An invalid signed-session value reached the login URL in one redirect with final 200, without 5xx or a loop. GitHub rerun and release remain pending at this record stage.

## Rollback and risks

Before release, rollback is reverting this configuration/workflow commit. After release, application rollback remains the verified previous official image; both pending migrations are additive and are retained rather than destructively reversed. The proxy bypass is limited to the Compose-internal app hostname and loopback. A future service-name change must update the exact bypass and its contract together.

## Related Versions and history actually read

- `IDENTITY_ENTRY_ROUTING_V1` — direct predecessor; fixes the accepted role routing and records the exact failed GitHub runs and temporary-runner proxy environment.
- `WECOM_SALES_P0` — preserves the four-function UI, concurrent follow-up fix, tenant checks and two additive migrations.
- `V113_PRODUCTION_RELEASE` — preserves current production/rollback identity, shared-host boundary and prohibition on direct server source edits.
- `WECOM_INSTALL_RECOVERY_V1` — preserves verified CorpID authorization, active-state issuance and tenant isolation; this closeout does not alter provider configuration or identity logic.

These records require the smallest configuration/security correction, a fresh formal image only after GitHub passes, a current backup/restore point, and application rollback verification. They prohibit using older image acceptance as evidence for the changed candidate or treating local tests as real WeCom acceptance.

## Current conclusion

Local root causes are closed with exact, reversible changes. GitHub results and production/real-WeCom outcomes must be appended after actual execution; no PASS is inferred in advance.

## Owner-approved ordinary-risk release rule update

The owner has classified GitHub-hosted Actions as an unavailable external condition and explicitly prohibited billing recovery, self-hosted runners, and replacement CI. This release may continue only if the exact final candidate remains light/ordinary risk and completes the applicable isolated local equivalents for build, typecheck, lint/scope, Prisma and both additive migrations, tenant isolation, authentication boundaries, four-function critical paths, security scan, and Compose integration. GitHub Actions remains `BLOCKED_EXTERNAL`, never PASS. High-risk findings still stop release.

The two reviewed migrations remain additive: one creates `SalesFollowupDraft` with constraints/indexes/foreign keys; the other adds nullable provenance columns plus a same-tenant creator foreign key. Neither contains `DROP`, irreversible data transformation, authentication redesign, tenant-boundary relaxation, or WeCom authorization-scope expansion. Backup, application rollback, production smoke, and real WeCom acceptance requirements are unchanged.

This rule is recorded in the existing release standard and current production Master without adding a new CI platform, image publication system, server, domain, Suite, or deployment architecture. The exact release-standard path is added to the v1.1.4 reviewed file set; no wildcard or directory allowance is introduced.

History re-read for this update: `FOUR_FUNCTION_RELEASE_CLOSEOUT_V1` for the exact Compose/security fixes; `IDENTITY_ENTRY_ROUTING_V1` for unchanged auth and additive migration boundaries; `WECOM_SALES_P0` for the accepted four-function/tenant evidence; and `V113_PRODUCTION_RELEASE` for current production, backup, rollback, and shared-host constraints.

## 2026-09-25 production result

The final candidate is ordinary risk. Exact local equivalents passed for production build and embedded TypeScript, explicit typecheck, lint/scope and scope regression, Prisma validation, all 17 migrations on a fresh isolated database, reused tenant-isolation and authentication evidence for unchanged runtime boundaries, real three-role/four-function Compose access through Caddy, invalid-session handling, and a full-history Gitleaks scan of 263 commits with zero findings after the exact reviewed historical fingerprint disposition. GitHub Actions remains `BLOCKED_EXTERNAL`; it is not reported as PASS and no self-hosted runner remains registered.

Release commit `7320007b9bf35d547f42acf1618406cb76f1fa57` was pushed to the existing `codex/isolated-entry-onboarding` branch and recorded by Draft PR #59. The only production image is Docker Image ID `sha256:539e1669e5f2db02d3e746bc09b11ead5a71c7f9f481301b64294ec771a03a3a`; its embedded release identity is `v1.1.4` at the exact final commit. The image was transferred through the existing encrypted SSH path, and the 265321984-byte archive SHA-256 `357d544f0c1eb095f1b3b2aa5e4ac6fe14c95a83cc9f780bd20e8a01c96130d8` and imported Image ID matched. No registry, signature, or new image-management system was added.

Migration-before backup `four-functions-predeploy-20260924T160149Z` is retained at `/opt/marketclaw/backups/four-functions-predeploy-20260924T160149Z`. Database, storage and required configuration checksums passed; an isolated restore database matched the source counts and was removed. `SHA256SUMS` hashes to `70d64a16e83a828562e95cfc0b5f6281ffa7fe7ec31e6e1ecaa7e2ffe979b755`. The two reviewed additive migrations applied cleanly from 15 to 17; failed or rolled-back migration count is zero.

The fixed candidate started healthy on loopback 3229 and passed platform, enterprise-admin and sales login, exact build identity, all four function routes, tenant-selection and role boundaries, and invalid-session handling before cutover. The existing application-auth-compatible atomic upstream tool switched only `market.zhengmu.cn` from 3227 to 3229. Rollback snapshot `20260924T161435Z-switch-candidate-qlVnNv` has SHA-256 `66d016c20bf2a63adfdafa8891f59e0bc8b87a11bc6028d230edf325bb4e7c77`; the former `v1.1.4-rc3` application on 3227 remains healthy and its rollback dry-run passed.

After cutover, public HTTPS health, platform/admin/sales login and routing, exact running identity, the four functions, tenant/role boundaries, a unique follow-up confirm followed by a fresh persisted read, and invalid-session redirect all passed. The active container is healthy with zero restarts and no matching fatal, unhandled, Prisma, or 500 errors in the release window. Production now runs commit `7320007b9bf35d547f42acf1618406cb76f1fa57` and the fixed Image ID above.

Real enterprise-WeChat A→B→A remains the only acceptance item not executable without a responsible colleague in the legitimate enterprise-WeChat client. No independent entry, domain, Suite, authorization-scope change, or shared WeCom configuration was created. Lifecycle inventory: N is the 3229 v1.1.4 image; N-1 is the healthy 3227 v1.1.4-rc3 application rollback plus the verified migration-before backup. Older retained assets were not deleted or reclassified in this release.
