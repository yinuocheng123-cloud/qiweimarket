# MarketClaw v1.4.12 frozen mobile UI release

## Final production acceptance — 2026-10-11 21:27 CST

- DEPLOY_STATUS=RELEASE_SUCCESS; VERSION=v1.4.12; COMMIT=be40214088b4af0d46fafe0d1dcd13e9dfe5b4f9; HEALTH_STATUS=HTTP_200_APP_AND_PROXY_HEALTHY_ZERO_RESTARTS; ROLLBACK_READY=YES_V149_ACTUALLY_EXERCISED; SCOPE_AUDIT=APPROVED_RUNTIME_UNCHANGED_ONLY_DIRECT_DEPLOYMENT_CHECK_FIXES; REGRESSION_STATUS=53_GITHUB_STEPS_PASS_18_TARGETED_DEPLOY_TESTS_PASS_PRODUCTION_FOUR_ENTRY_SMOKE_PASS; BLOCKER=NONE_FOR_RELEASE.
- Official tag and application image remain exactly `be40214`, built once. Deployment-only helper final commit `7fc1741af2a25d7a6c1386db55278f352cb3f59d` was locally tested, pushed to and resolved from GitHub, then transferred as a hash-verified source artifact. No on-server source editing, tag overwrite, UI/business change or application rebuild.
- Active image `sha256:5271f2ce369d65450f50f5841674817d51719f7452ad80be014ec641eb34c2d2`; actual BUILD_ID `be40214088b4`; public `/api/health` HTTP/2 200, release header v1.4.12, status ok. Compiled production client contains 简短/标准/详细 and the honest single-DataZone-suggestion notice.
- Candidate and public production smoke both PASS: four toolbar entries route to OAuth with their own target, unauthenticated administration is denied and normal login entry remains intact. No employee OAuth code was submitted by automation; physical-phone recheck has NOT been claimed as passed. Prior actual isolated copy/save/customer-switch acceptance and accepted UI evidence remain valid.
- Final data acceptance `29|1|1`: formal tenant knowledge count 29, existing correct Corp authorization active, expected additive migration applied. No tenant/member changes, customer writes, automatic messages or historical chat processing. Scoped-result count at rollback verification was 0.
- Final trusted backup `/opt/marketclaw/backups/1.4.12-be40214-predeploy-20261011T132539Z/`: dump actually restored into isolated PostgreSQL, migration/index compatibility validated, storage/deployment archive and all SHA256SUMS verified. Original pre-migration restored backup `/opt/marketclaw/backups/1.4.12-be40214-predeploy-20261011T132303Z/` also preserved; incomplete earlier attempt backups retained and not labelled restore-verified.
- Rollback image `sha256:07d8c309f882efa4b6702572ce43b923a25b7e79852e3ad2cdf6f7059ef396ce` = v1.4.9/e4c576ff; immutable rollback environment `/opt/marketclaw/release-artifacts/v149-e4c576f/deployment/.active.env` remains available. The first post-check failure actually restored this healthy application version without overwriting production data, before the final successful cutover.
- Existing MarketClaw restore network remains internal and empty. Temporary restore containers removed; candidate stopped after acceptance. Shared six-file configuration hashes all unchanged; unrelated-container identities/state/health comparison PASS.
- Owner next action: open the existing 企业微信 “智能回复” toolbar entry, review the compact layout and 简短/标准/详细 behavior, then check other three modules. Do not interpret this release as DataZone authorization or real conversation E2E success.

### Read-only lifecycle inventory

- Retain N=v1.4.12 and stable rollback v1.4.9, their image identities/env files, verified current and pre-migration backups, and unique release evidence.
- Older loaded v1.4.8/v1.4.6/v1.4.5/v1.4.4/v1.4.3 (plus older v1.4.0 local tag) require dependency/retention approval before retirement. Reported image sizes include shared layers and are NOT reclaimable-space estimates.
- Historical unused v1.4.11 release directory is 1,556,196 KiB (~1.48 GiB); its archive copies are potential retirement candidates only after phone acceptance/retention confirmation. Current downloaded ZIP is another ~0.74 GiB reconstructible transport copy. Potential archive-only reclaimable upper estimate ~2.22 GiB; no deletion performed. Existing v1.4.5/v1.4.6 directories still contain active deployment configuration and must not be bulk deleted.
- Server has 17 GiB free after deployment. Historical backups and all old release assets remain untouched; cleanup is pending scoped authorization/acceptance, not a release blocker.

- Date/author: 2026-10-11, Codex executing owner's explicit v1.4.12 release approval and subsequent metadata/direct-blocker correction authorization.
- Objective: publish the confirmed four-module mobile UI, retaining three reply levels and honest single-suggestion status. Runtime fixed at `0408534a106a746110528a3277620f76f992ec62`; no new business/UI changes.
- Owner acceptance: four final screenshots explicitly confirmed. Actual isolated-app copy, save/reload and customer switching passed; subsequent three-level component-handler tests passed (17 tests). Production phone recheck remains pending; DataZone REAL_E2E_PASS=NO and is outside this release.

## CHANGE_SCOPE

- `.github/workflows/v1-release-gate.yml`: bind existing gate to v1.4.12.
- `scripts/wecom-p0-release-scope.js` and its tests: exact version/file scope, immutable owner-approved application SHA, unchanged runtime enforcement.
- `deployment/shared-host/scripts/release-formal-slot.sh`: allow explicitly selected empty internal MarketClaw restore network, never remove a borrowed network; compare unrelated-container identity/state/health, not changing elapsed uptime.
- `scripts/release-production.test.js`: focused actual shell-path tests for network reuse, isolation rejection and cleanup ownership; stable health snapshot contract.
- `deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties`: regenerate exact deployment-file hash.
- This record, INDEX and original master: authorization, scope and release evidence.
- No incidental refactor, dependency update, interface change, OAuth change, permission change, production-secret change or shared configuration change.

## DATABASE_CHANGE

- No new migration in this correction. Frozen candidate includes the already-reviewed additive nullable conversationScope and short unique index; existing unique index retained for v1.4.9 compatibility. No business rows modified/deleted by migration.
- Before cutover: current production dump + storage/deployment backups, isolated restore and candidate migration validation are mandatory. Preserve v1.4.9 image/env and all existing backups; application rollback does not restore/overwrite live customer data.

## Deployment record

- Candidate metadata correction in progress; GitHub gate/image and production deployment not yet completed at this commit.
- DEPLOY_STATUS=PENDING; VERSION=v1.4.9 (last observed production); COMMIT=e4c576ff2441af3ec661ef214d2cb3c7d88eaeca; HEALTH_STATUS=HEALTHY; ROLLBACK_READY=EXISTING_V149_PRESERVED_NEW_RESTORE_PENDING; SCOPE_AUDIT=RUNTIME_UNCHANGED; REGRESSION_STATUS=PRIOR_VALID_RESULTS_REUSED_TARGETED_CHECKS_PENDING; BLOCKER=NONE_AFTER_TARGETED_FIX_PENDING_VERIFICATION.
- Current production and rollback assets must be inventoried read-only after completion; no cleanup of historical images/backups is authorized.

## Verified release identity / evidence

- First cutover: candidate and public production route/HTTP checks passed; an incorrect post-check SQL field (`status` rather than existing `authorizationStatus`) caused automatic application rollback. Rollback actually completed to healthy v1.4.9 without database restore or business-row changes. Scoped-result count remains 0; additive migration is retained. Only the check's field name is corrected to the actual Prisma/production schema. This is not an authorization/binding repair. Verified backup and original pre-migration dumps remain preserved.

- Second pre-cutover stop was an existing identity-check contract defect, not an incorrect image: GitHub registry index is `132bcd2c...`, while Docker 29 loads the archive's selected Linux platform manifest `5271f2ce369d65450f50f5841674817d51719f7452ad80be014ec641eb34c2d2`. Reassessed the actual OCI archive and Docker output before any retry. The narrow correction verifies the official archive SHA, its single tagged platform descriptor, the descriptor's content hash and the loaded manifest/config identity. Real server read-only proof PASS; 17 targeted tests PASS including substituted hash/tag/image/manifest rejection. Application image/tag unchanged; no production migration or cutover occurred during either pre-cutover stop.

- Release commit: `be40214088b4af0d46fafe0d1dcd13e9dfe5b4f9`; annotated v1.4.12 tag object `d246372fae628f726763f0ba0b3906db22ad0e24`.
- Local targeted tests: 15/15 PASS; exact committed scope 65 paths PASS; runtime diff against approved 0408534 empty; dependency lock 444 entries PASS; secret residue scan all categories zero.
- Existing GitHub Release Gate `38141093588`: 53/53 steps SUCCESS. Official Release Image `38141544949`: SUCCESS (single build attempt).
- Immutable image manifest `sha256:132bcd2c9b265cf3c4e15b33c73f1cdf583d350d0581396a9d80e583415a7254`.
- Official offline TAR SHA-256 `4571282327d3d50cd6f1159b656d7fa1569347f35f47f5c017cd7ceec8132fee`.
- Local metadata: workspace `release-artifacts/v1412-be40214/release-build.json`; server release directory `/opt/marketclaw/release-artifacts/1.4.12-be402140/`.
- Pre-deployment read-only: v1.4.9/e4c576ff app healthy; rollback image and environment available; new migration not applied; shared configuration six-file hashes unchanged. Existing restore network `marketclaw-restore-20260912t110743z` internal=true, containers=0; no network deletion or shared-pool change.

## Related Versions (original records read)

- Direct deployment-tool correction after first isolated restore attempt: official postgres temporary bootstrap server accepts Unix sockets but has `listen_addresses=''`; the old socket-only readiness check admitted the bootstrap shutdown window. Production remained v1.4.9 healthy and migration count stayed zero. Correct readiness to TCP loopback, and timestamp each backup attempt so the first backup remains untouched. This changes only the GitHub-tracked deployment helper and hash/test records; reuse the existing v1.4.12/be40214 official application image without rebuilding or overwriting its tag.

- `MOBILE_REPLY_LEVELS_RESTORED`: same owner-confirmed UI; fixes runtime identity at 0408534 and prevents old v1.4.11 artifact from being presented as the final design.
- `MARKETCLAW_V1411_MOBILE_RELEASE`: direct predecessor and actual isolated copy/save/switch acceptance; preserve valid evidence, existing immutable assets and no-prod-change conclusion after network pool failure.
- `MARKETCLAW_V1410_PRODUCTION_RELEASE`: short index and additive migration compatibility; retain v1.4.9 rollback and do not repeat unrelated development/tests.
- `WECOM_DATAZONE_V1410_CLOSURE`: official permissions remain external pending; do not claim production deployment proves true conversation ingestion.
- `WECOM_ENTRY_RECOVERY_V149`: observed stable production identity and accepted OAuth flow; do not alter employee/tenant bindings or OAuth.
