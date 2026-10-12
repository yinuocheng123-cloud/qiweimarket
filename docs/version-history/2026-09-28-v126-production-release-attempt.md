# MarketClaw v1.2.6 Production Release Attempt

## Metadata

- Version ID: `V126_PRODUCTION_RELEASE_ATTEMPT`
- Date: `2026-09-28`
- Status: `FAILED_ROLLED_BACK_TO_V124`
- Target version/commit: `v1.2.6` / `8889a5e13099aa12285c24059c77854feb62f41d`
- Restored production version/commit: `v1.2.4` / `1a8c649eff00d75db7ba472cb9e02673b1a72dfe`
- Author: `Codex`

## Objective and Scope

Publish only the already technically accepted v1.2.6 artifact to `https://market.zhengmu.cn`, preserve v1.2.4 as N-1, apply the single approved additive migration only if absent, avoid all AI calls and WeCom authorization changes, and leave every other site unchanged.

## CHANGE_SCOPE

- GitHub: annotated tag `v1.2.6` created for exact commit `8889a5e13099aa12285c24059c77854feb62f41d`.
- Artifact: one clean image was built from the immutable tag because the GitHub-hosted image job failed before any step started.
- Production image identity: `sha256:bdc692b91aa0c78ec43347dfe508dc5006dea01bb5b91a202b01de9e86c30ad3`; archive SHA-256 `7ce122fcf54159fe2cca6510efc3fe9a802fd959b857cbc3ec890d277a3aef78` matched after transfer.
- Database: only `20260928010000_customer_operations_minimal_loop` was applied, from completed count 0 to exactly 1.
- Candidate: v1.2.6 started healthy on loopback port 3244 with the existing shared MarketClaw database and storage boundaries.
- Traffic: MarketClaw-only upstream was switched from 3243 to 3244 and immediately restored to 3243 after the first public post-switch health request failed with an HTTP/2 framing error.
- Other vhosts, WeCom authorization, `WECOM_LICENSE_PENDING`, AI configuration, application source and business logic: unchanged.
- Incidental refactoring or unrelated development: none.

## DATABASE_CHANGE

- `ADD ONLY`: migration `20260928010000_customer_operations_minimal_loop` completed exactly once.
- `MODIFY`: no destructive modification.
- `DELETE`: none.
- Current schema state: 23 migrations found and database up to date.
- Rollback compatibility: v1.2.4 remains healthy with the additive schema in place; verified pre-deployment backup `/opt/marketclaw/backups/customer-operations-v126-predeploy/20260928T034418Z` remains available and its hashes passed.

## Result

- Preflight: PASS for exact source/tag/image identity, backup hashes, isolated restore record, v1.2.4 health and rollback mapping.
- Migration: PASS, applied once.
- Candidate: PASS on port 3244.
- Cutover: FAIL at the first public post-switch health request with `curl: (16) Error in the HTTP2 framing layer`.
- Automatic rollback: PASS; active include returned to `127.0.0.1:3243`.
- Final production: v1.2.4, public health 200, release header `v1.2.4`, app and Caddy healthy with zero restarts.
- Failed candidate: stopped after rollback.
- Production business regression: not run because rollback occurred before the authorized post-release regression stage.
- AI calls caused by this release operation: 0.
- Other sites: `bopoform.com` 200 and `admin.bopoform.com` 200 after rollback.

## Current Conclusion

v1.2.6 was not released. Production is stably restored to v1.2.4. The precise failure point was the first public HTTP/2 health check after switching to 3244; no retry, live code repair or further optimization was performed.

## Risks and Next Action

- The additive v1.2.6 migration remains applied exactly once. Current v1.2.4 health confirms compatibility, and the verified pre-deployment backup remains the restoration path if a data anomaly is later found.
- The v1.2.6 image and stopped candidate evidence remain on the server for an explicitly authorized future diagnosis or release attempt.
- Next action requires a new authorization: diagnose the HTTP/2 framing failure without production mutation before considering another cutover.

## Related Versions

- `PLATFORM_ENTERPRISE_LIFECYCLE_V11`
  - Relationship: production and rollback authority.
  - Reason: establishes exact v1.2.4 image, commit, port 3243 and additive-schema rollback compatibility.
- `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`
  - Relationship: migration authority.
  - Reason: defines the only v1.2.6 production migration and its additive boundary.
- `WEAPON_LIBRARY_SCENARIO_V126`
  - Relationship: v1.2.6 functional release scope.
  - Reason: confirms the weapon-library increment creates no additional migration or AI requirement.
- `ADMIN_UI_PRODUCTIZATION_ROUND2_DENSITY_V126`
  - Relationship: final v1.2.6 source scope.
  - Reason: confirms the last candidate increment is presentation-only and leaves APIs, permissions, tenant isolation and WeCom unchanged.

## Historical Records Actually Read and Decision Impact

- Recent context: `ADMIN_UI_PRODUCTIZATION_ROUND2_DENSITY_V126`, `ADMIN_UI_PRODUCTIZATION_ROUND2_V126`, `UI_PRODUCTIZATION_ROUND1_V126`.
  - Impact: fixed the release source to the already accepted v1.2.6 commit and prohibited new product changes or repeated acceptance.
- Related context: `WEAPON_LIBRARY_SCENARIO_V126`, `CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125`, `PLATFORM_ENTERPRISE_LIFECYCLE_V11`.
  - Impact: limited database work to one additive migration, preserved zero AI calls, and fixed v1.2.4/3243 as rollback.

## Index Update

- `docs/version-history/INDEX.md` updated: `true`.
