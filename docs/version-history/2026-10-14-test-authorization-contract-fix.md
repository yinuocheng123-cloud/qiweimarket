# v1.4.18 test authorization contract candidate

Date/author: 2026-10-14 / Codex. Parent candidate: d1e74c42f567f930c8822cf5b9190449cbb00bde. Production baseline remains v1.4.17 / d32201696066a2ffba7e26a86079f0f76ce8344c. Branch: codex/test-reauth-v1418. Status: LOCAL_SOURCE_REVIEW_AND_BUILD_PASS_NOT_PUBLISHED.

## Protocol correction

The owner-supplied historical Tencent contract distinguishes website authorization (redirect_uri) from marketplace authorization (create_auth). The referenced mirror was read at https://wdk-docs.github.io/wework-docs/server/basic/application-authorization/callback-notification/authorized-notification-event/ . The official historical URL https://open.work.weixin.qq.com/api/doc/90001/90143/90642 returned a non-retryable retrieval error. This is historical contract evidence, not a newly verified current Tencent response.

The previous audit injected both delivery paths for one authorization. Under that historical contract, this is fault injection, not evidence that Tencent normally delivers both or that a legitimate independent enterprise authorization is an exploit. No real-world cross-enterprise compromise has been established. The previous scenario exchanged the AuthCode once, then reused the locally staged result; it did not require a second successful provider exchange. Tests now explicitly reject repeat redemption and count provider exchange invocations.

## Minimal scope relative to parent candidate

- lib/wecom/tenant-binding-intent.ts: reuse the existing intent outcome field to mark test-browser renewal. Revalidate suite/corp/enterprise and serialize registration with the existing suite/corp advisory lock. Retain test-prefixed outcomes after expiry, completion and failure. This is a durable restriction for the selected installation, not a timer that silently re-enables unrelated credential replacement.
- lib/wecom/authorization-service.ts: unbound entry cannot commit a staged result already associated with a browser intent. An existing installation with a test-browser marker cannot have permanent credentials replaced without the verified test binding. The guard executes inside the existing transaction and suite/corp lock. Successful completed-attempt notifications may return idempotently without writing. Verify session expiry again before commit and reject a persisted attempt from another suite before exchange.
- scripts/wecom-test-reauthorization.test.js: provider single-use semantics, unrelated independent authorization, protected-installation denial, reused staged result, rejection across paths as fault injection, expiry during exchange, wrong suite, change_auth and commit-failure protection.
- scripts/wecom-third-party-acceptance.js: add empty intent lookups to the existing storage double; no weakening of assertions.
- This record and index entry. No schema/migration, dependencies, new service, UI, login, manual reply, knowledge, production configuration or deployment changes. The parent candidate's signed state/Cookie validation remains mandatory.

## Review conclusions

- No create_auth AuthCorpId or State is assumed or used as a trusted website-session association. The existing signature/decryption and SuiteId verification remain unchanged. Corp identity comes from the successful suite-token exchange response.
- A separate enterprise's valid, independently obtained AuthCode continues through its own installation path. The global notification handler is not disabled. Formal first installation and change_auth are covered by existing regression.
- For the selected enterprise, a new test-browser intent permanently marks its existing suite/enterprise installation for verified browser renewal. Subsequent unbound create_auth or legacy unbound browser attempts cannot overwrite its permanent code. change_auth still reads using the existing code and updates agent metadata under its original guards. This is intentional for the requested website-only renewal; no broad formal-installation permission is changed.
- Old test attempts cannot authorize writes after expiry; failed local transactions preserve the valid old local credential. Synthetic 3/30/4/2 business fixtures remain unchanged. A local rollback still cannot reverse Tencent's external authorization state.
- No claim of defending against forged Tencent signatures is made; transport verification was preserved. The artificial same-code notification-first case for a wrong, unrelated enterprise is not treated as a normal website authorization path or a reason to disable its legitimate independent marketplace authorization.

## Validation

- Exact source tree f5a767cfaa880654364ef35b35cbffe7dd4343fa exported only for build-required files to one temporary directory, reusing installed node_modules via a junction. No dirty checkout components, secret env files, copied dependencies, Docker or database were used. A later test-only assertion checks post-transaction-failure notification rejection; runtime source is unchanged from the built tree.
- All 28 targeted tests PASS (previous 21 plus seven contract cases). Existing third-party authorization regression PASS for isolated cases. PostgreSQL cross-process/crash cases were not run; this is not a live database or Tencent acceptance claim.
- Next.js 16.3.8 webpack production-mode compilation, TypeScript, 35 static pages and build tracing PASS, exit 0. Local validation build only, not an official OCI release artifact. Database URL was isolated localhost port 1; no live database/authorization call or server started. No build rerun.
- Independent second source review after tests checked guarded/unguarded branches, completed-attempt no-write return, durable outcome retention, suite/corp lock ordering, expiry at commit, first installation and change_auth preservation. No remaining finding within the bounded website-renewal task.
- Temporary source/build output and dependency junction are removed after verification; installed dependencies and existing worktrees remain intact.

## Release boundary

### Existing release-version binding correction

The subsequent release preparation identified missing v1.4.18 profile selection. The owner authorized only its minimal correction: the two existing workflow selectors now use v1.4.18; the existing exact-scope profile binds baseline d322016 to frozen application 573fee7 and its 16-path cumulative release scope; the existing scope regression checks omissions, unrelated paths and changed frozen runtime. The already-written authorization test is included in the existing Release Gate test command. No business/runtime files change relative to 573fee7, no gate is relaxed and no new workflow is added. The resulting child commit replaces 573fee7 as the release candidate while retaining its exact application source. Production deployment and Tencent authorization remain prohibited in this round.

No push, formal tag, release build, production deployment, DataZone deployment or enterprise authorization submission is authorized or performed here. Proposed patch v1.4.18 must use the new fixed candidate; retain v1.4.17 as N-1 and follow the existing approval/release checks. Current production and rollback assets were not re-read during this source-only task.

After authorized publication: health; old login/manual reply; browser test session; separately confirmed administrator Tencent authorization; original suite/corp/tenant update; actual DataZone permission; then verify 48002 and real chat. A working candidate or build is not real authorization/automatic-chat acceptance. Stop if Tencent requires uninstall or expanded permissions.

## Related original records

### Authorized historical scan correction (2026-10-14)

Starting from b567e163e0dab50357e6687c1b48d840d407499b, the owner authorized four exact historical Gitleaks fingerprints only. The SDK manifest hit is the SHA-256 of vendor/wwspecapisdk.py312.so. The two scope hits resolve to Git commit objects. The browser-test password belongs to a generated example.invalid fixture; its script rejects production and requires a loopback database, creates the synthetic user and cleans it up. None is a production credential in its verified use. Values are not reproduced here. Existing scan rules and dependency audit remain unchanged.

Append those four fingerprints to the existing .gitleaksignore and add that one exact file to the v1.4.18 scope (17 cumulative paths), updating its existing assertion. No runtime, dependencies, database, permission, business data or deployment configuration changes. Reuse the 28 isolated tests and frozen application build evidence; run the existing mandatory cloud gates and require the dependency audit step to actually pass. Prepare one official artifact only after success. Production deployment and administrator authorization still require separate approval. A code/build result is not real-chat acceptance. Related records read: this contract correction, test-reauthorization-candidate and datazone-runtime-v1417; all preserve the frozen application and manual reply baseline.

- 2026-10-14-test-reauthorization-candidate.md: preserve the explicit test-session and Cookie implementation; this record supersedes its incomplete command-path conclusion.
- docs/acceptance/2026-10-14-test-reauth-source-audit.md: supersede the interpretation of both paths as a demonstrated Tencent delivery pattern; preserve its finding as a staged-result fault-injection regression.
- 2026-10-14-datazone-runtime-v1417.md: stable runtime and production approval do not authorize this candidate's publication.
- 2026-10-13-manual-wecom-reply.md and 2026-10-12-marketclaw-v1415-release.md: accepted manual reply/model flow remains unchanged.
- 2026-09-21-v113-production-release.md: reuse one-time exchange staging and local transaction recovery; do not equate local rollback with provider rollback.
