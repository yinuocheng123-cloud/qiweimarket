# WECOM_SALES_P0

- Date: 2026-09-23
- Status: CURRENT_CUSTOMER_LOCAL_CHECKS_PASS_REAL_WECOM_PENDING; Draft PR, no production deployment authorized.
- Branch: codex/v1.1.3-wecom-sales-p0
- Development base: main 612403ce36784db758926ba2d80d080e603f65fa.
- The request calls this work v1.1.3, but that release already exists. No official version/tag is assigned or overwritten. Actual production remains v1.1.4-rc3, with the existing session-revocation-compatible rollback; v1.1.2 is historical, not a safe direct rollback after account recovery.

## Current decision — single native entry and customer identity (Owner, 2026-09-23)

### Continuous readiness pass from 5cf8e12 (2026-09-23)

Scope: no production/server/config/authorization changes, no new product features, no real scan tonight. Read/reused the recent P0, ongoing Master and install-recovery records plus the original third-party authorization record; they preserve session-derived tenant identity, exact member binding and the distinction between synthetic tests and real client evidence. Production version references in the instruction are historical; no downgrade or production query was performed.

Code revision `ef6629e8ea157beffc92085531be26d34d19240d`:

- Closed focus-only resume gap: a native client may focus the webview without visibility/bfcache events; clear old customer data before awaiting SDK rather than leaving A visible while B resolves. Added a delayed bridge regression, passed.
- Added opt-in acceptance diagnostics, default off: only after verified server resolution, log timestamp/action/status and tenant-scoped SHA256 references (16 hex characters) for tenant/member/external/customer. No names, original IDs, bodies, provider payloads, tokens, passwords or permanent codes. This is correlation evidence, not proof of a native client by itself. No production ENV changed.
- Extended browser matrix with refresh, missing ID, labelled fallback, unsupported context exit/re-entry, URL/native precedence, history separation, focus-only delay, ordinary browser login/logout. SDK adapter unit test covers PC/mobile user agents and official `userId`; all are explicitly synthetic native boundaries.
- Updated the existing customer-context source contract to its new shared authenticated page, retaining all legacy DB tests. Unmodified runner passed on main `612403ce36784db758926ba2d80d080e603f65fa` but expected removed page-local JSX on this branch. This was an affected test requiring adaptation, not an unrelated baseline failure. New assertions preserve session auth, tenant/pack checks, foreign-ID rejection and no automatic first-customer selection; real browser foreign-ID denial also passes. Updated runner PASS_LOCAL with fixture counts restored.
- Browser admin regression initially raced URL navigation against page rendering (`ERR_ABORTED`). It now waits for the enterprise overview heading before further navigation; rerun all eight extended checks PASS_LOCAL. No application navigation logic changed.

#### Fourteen-case matrix

| Case | Evidence | Result (not real WeCom) |
| --- | --- | --- |
| 1 first A | actual SDK package/component, synthetic native bridge | PASS_SIMULATION |
| 2 existing A | mapped DB history + reopen without creation | PASS_LOCAL / PASS_SIMULATION |
| 3 new A | named NEW_CUSTOMER, explicit creation only | PASS_LOCAL / PASS_SIMULATION |
| 4 A→B | identity and actual local history both replace A | PASS_SIMULATION |
| 5 A→B→A | A history restored, B absent; stale request rejection | PASS_SIMULATION |
| 6 refresh | reacquire SDK ID, same mapping, no duplicate | PASS_SIMULATION |
| 7 missing external ID | clear automatic identity, never infer from URL/last customer | PASS_SIMULATION |
| 8 no mapping | explicit unfiled name/action, no implicit customer | PASS_LOCAL / PASS_SIMULATION |
| 9 similar tenants | separate same-name/external-ID rows, FK/API denial | PASS_LOCAL |
| 10 fallback | usable selector, labelled manual, hides after native recovery | PASS_LOCAL / PASS_SIMULATION |
| 11 four tabs | same identity and history, one shared component | PASS_SIMULATION |
| 12 exit/re-entry | unsupported context, bfcache and focus-only delay | PASS_SIMULATION |
| 13 ordinary browsers | desktop/mobile viewport real password login, manual-only identity, logout | PASS_LOCAL |
| 14 datazone unavailable | no datazone dependency in SDK/resolve; explicit blocked text, usable sales input; existing AI-fault fallback tested | PASS_LOCAL (no live datazone call) |

Commands: `npm run test:wecom-sales-p0` (27/27); `node scripts/wecom-sales-p0-browser.js --context-only` (13 groups + real local login); `--extended` (8/8). Targeted DB 4 groups and existing followup DB 14 cases from the unchanged store/schema at 5cf8e12 are reused. No migration added this pass. Screenshots remain explicitly synthetic/local. Actual PC and current-identity mobile acceptance stay NOT_TESTED_REAL; owner native-entry PASS_REAL remains valid.

#### GitHub jobs mapped to local evidence

| GitHub job | Local coverage | Gap / outcome |
| --- | --- | --- |
| build | optimized Next webpack build on final application revision | PASS_LOCAL, Windows/Node24 rather than Linux/Node22 |
| typecheck | route types/TS and 27 unit/provider/SDK/diagnostic contracts | PASS_LOCAL |
| lint | indexed scope guard; scope regression; build identity | PASS_LOCAL |
| shared-host release chain | pool/connection regression, callback security, scope contracts; full runner attempted | FAIL: first Windows temp permissions; bounded retry passed that phase then rejected current diff against historical rc3 exact scope. No allowlist/rules changed |
| prisma validate | schema validate/generate and 17 migrations on isolated local PG17 | PASS_LOCAL; GitHub uses PG16 |
| database tenant isolation | DB attack, app tenant isolation, third-party recovery (independent processes), pilot roles, two-client shared test DB, content-supply 20 cases; followup 14 reused | PASS_LOCAL; no production DB |
| security scan | npm audit: zero reported vulnerabilities; Gitleaks 8.30.1, archive checksum verified, 280 commits scanned; current code diff clean | History scanner EXIT=1 with two reviewed noncredential matches (fixed config hash, status enum), not raw PASS; version differs from action-default pin |
| Fast Sales acceptance | Fast Sales + fresh holdout | PASS_LOCAL |
| Deep contract safety | commercial, reasoning, provider transport/faults, offline safety, reference isolation, live-runner contract | PASS_LOCAL |
| release-gate | above shared checks; customer context/fixture isolation pass; previous auth-mode/rc11 baseline failures retained | NOT_FULL_PASS: shared-host scope, historical contracts, history scanner and Linux Docker/image integration remain unsatisfied. No release image constructed |

Initial fixture-isolation attempt omitted DATABASE_URL and failed safely; corrected explicit loopback test database run PASS. Initial SDK test mock did not intercept its deferred module import; corrected test-only loader lifetime, then PC/mobile adapter test PASS. These test-environment corrections did not alter runtime permissions or weaken assertions.

`LOCAL_CI_EQUIVALENT=FAIL` means the entire ten-job set is not equivalent/green; it does not negate the bounded P0 passes. `GITHUB_CI=BLOCKED_QUOTA` remains separate, never PASS. Do not expand P0 into release governance, rewrite history or recharge. Gitleaks/current diff and npm outputs, batch summaries and baseline result are under docs/acceptance; raw history findings retained locally fully redacted. The temporary scanner is local-only under ignored `.local-postgres/gitleaks-8.30.1` (official archive SHA256 `d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e`), not an installed service or shipped runtime dependency.

#### Real entry and closeout

[Five-minute owner procedure](../acceptance/REAL_WECOM_ACCEPTANCE.md) is ready, but **REAL_ACCEPTANCE_READY=false** until an independent reachable, trusted test entry and lawful identity/configuration are established. Repository audit found no PR-preview workflow. Shared candidate compose deliberately reuses the production DB/storage; historical localhost:33225 is a production-candidate tunnel, not an isolated developer environment. Local required-auth test at 127.0.0.1:33447 with isolated DB is executable and tested, but cannot be handed to a phone as a real SDK entry.

Prepared solution: independent development environment and DB, exact branch source, reachable HTTPS and verified allowed origin/WeCom app entry, lawful test authorization/member binding. Requires a separately approved test-entry/configuration/credential scope when none already exists; do not alter production or copy live credentials tonight. No new public domain, tunnel, app setting or tenant was provisioned. Entry plan: local executable / real entry BLOCKED; production change=false; new WeCom test-entry configuration assumed required until existing coverage is verified; real ready-to-execute=false.

Remaining owner-facing dependency is **approve/establish that isolated real entry**, then the executor verifies it and the owner performs A→B→A once. The owner is not asked to debug or provide details tonight. No statement that all tomorrow's work is already reduced to a phone test. Release CI gaps are separate from this entry dependency.

Code review: no hardcoded runtime tenant/contact, test account, debug route, identity bypass, automatic sending or chat-body access added. Only controlled diagnostic output is present; opt-in/default-off/redaction tests pass. Native-focus invalidation deliberately discards unsaved per-customer input on returning to the native page, prioritizing no cross-chat carryover. No schema changes this pass; preserve earlier additive fields/drafts and authVersion on future rollback. Local services stopped at closeout; task-only data/build/scanner files retained pending acceptance, no production cleanup.

`V1_1_3_P0_STATUS=LOCAL_READY_REAL_ENTRY_BLOCKED`; `DEVIATION_VALUE=1` (real-entry / real-context acceptance dependency); production/auth/toolbar unchanged. Stop when safe local work is done, not after an artificial five-hour wait.

This supersedes the four-native-entry requirement and the earlier read-only-menu next action below. Owner reports opening MarketClaw from 张宇@地板's mobile chat and seeing four internal tabs. Duplicate native entries open the same homepage. `THIRD_PARTY_NATIVE_ENTRY=PASS_REAL` is owner evidence of entry only, not proof of SDK external ID or this branch being deployed.

- `FOUR_NATIVE_ENTRIES=NO_LONGER_REQUIRED`.
- `TARGET_ENTRY_MODEL=SINGLE_NATIVE_MARKETCLAW_ENTRY_WITH_FOUR_INTERNAL_TABS`.
- Sole P0: official `getCurExternalContact().userId` → server session tenant and bound member → official contact relationship → tenant/external-ID mapping → one customer shared by all tabs.
- Name/title/DOM/URL/last customer are never identity evidence. In WeCom, URL-supplied initial customer cannot replace missing native identity; ordinary website deep links remain supported.
- New contact: named identity + 尚未建档 + 建立客户档案; manual selection absent after successful identification. Missing optional official name is explicitly labelled unavailable; no invented name.
- Explicit creation saves `source=wecom`, `createdAt`, and `createdByUserId` (server actor mapped to verified member), in addition to existing tenant/external ID and legally available name. Nullable additive migration `20260923140000_wecom_customer_origin` preserves unknown provenance on old rows; same-tenant creator FK and existing tenant/external-ID unique key apply.
- Native page hide/bfcache restoration invalidates customer-dependent UI and in-flight work. Resolve/create responses re-read SDK identity before display. Old BattleRecord history loads within the mapped tenant/customer, separately from sales-confirmed facts.
- Four tabs retain existing reply/advisor/material/followup behavior. No automatic message access, sending, application reinstall, toolbar changes or production writes.

### Targeted verification for this revision

- Prisma validate/generate: PASS_LOCAL. Full 17-migration chain applied to isolated `127.0.0.1:55441/sales_p0`, never production.
- TypeScript, scope guard and optimized Next.js webpack build: PASS_LOCAL. Build output is local validation, not a release image or deployment.
- 24 unit/provider/route/signature contracts: PASS_LOCAL. Includes missing optional name, distinct IDs with identical names and disabled pack denial.
- `node scripts/wecom-sales-context-database.js`: 4 groups PASS_LOCAL: no implicit creation / six concurrent requests deduplicate and preserve provenance; tenant separation and cross-tenant creator FK; legacy customer history isolation; transactional DDL reversal probe with original customer preserved and provenance restored on abort. This is not a production database restore exercise.
- Existing `node scripts/wecom-sales-p0-database.js`: 14/14 PASS_LOCAL after history query change (separate-process staging/confirmation, faults, tenant boundaries, legacy knowledge behavior).
- `node scripts/wecom-sales-p0-browser.js --context-only`: 5 groups PASS_LOCAL, plus real local password login. Actual component and installed SDK package run in Chrome with an explicit synthetic native bridge/provider context response. New contact → explicit creation → four tabs; synthetic A→B→A; delayed A rejected after B; widths 320/768/1024/1440 without overflow or runtime errors. Authenticated history uses isolated real HTTP/DB. This does NOT prove real external ID, official signatures, native client or real A→B→A.
- Screenshots: `docs/acceptance/20260923-context-new-local.png`, `docs/acceptance/20260923-context-matched-local.png`; labels say 模拟客户 and 本地验收企业.
- Existing unaffected local business evidence below is reused. GitHub remains blocked before execution by billing/spending limit; never reported PASS.

### Real-client acceptance readiness and remaining boundary

`CURRENT_EXTERNAL_USER_ID=NOT_VERIFIED_REAL`; `A_B_A_CONTEXT_SWITCH=PENDING_REAL`; mobile native entry PASS_REAL, new implementation pending; PC NOT_TESTED. An actual external ID must come from the SDK, not from these synthetic tests. No customer ID values are guessed or printed in public evidence.

Prepared steps on a separately approved, reachable test origin using this branch and an isolated test database: authenticate the actual bound member; open 张宇 chat → single MarketClaw entry → verify displayed name and 尚未建档 without manual selection; explicitly create once; visit all four tabs; open different customer B → verify B; return to 张宇 → same stored customer/history, no B data. Record platform, timestamp, masked/hash external-ID evidence, internal mapping and screenshots without chat body or credentials. Existing-contact and new-contact cases both required. PC repeats when available. No new scan/install or visibility change is needed just to perform the planned checks.

Current production is still rc3, and the exact URL of the owner's observed four-tab screen / independent reachable test origin has not been supplied. Asked for domain/path only, no OAuth query secrets. Do not point mobile at localhost, alter production, or call an undeployed branch real-tested. The next dependency is identifying that authorized test entry; then Owner performs one real mobile A→B→A. Stop before merge/release.

Local Postgres and Next test processes are temporary, isolated test resources; retain files until this P0 acceptance is decided, stop processes after local checks. No production asset cleanup.

`AUTO_CHAT_CONTEXT=BLOCKED_DATAZONE_PERMISSION`; manual communication remains `FALLBACK_MANUAL_CONTEXT`, not the formal automatic-chat target. Deviation count for this P0: 1 unresolved real-client acceptance boundary, not a quality score. No production/config/auth/toolbar changes.

## Capability audit (historical, before implementation; superseded where noted above)

| Requirement | Official capability and implementation boundary |
| --- | --- |
| Four native chat-bottom buttons | Use configured official customer chat toolbar entries opening four views of the same application. The application cannot inject buttons into the native chat composer. Four in-page tabs are not evidence that the provider toolbar is configured. |
| Current customer | `getCurExternalContact` is supported at `contact_profile` / `single_chat_tools` with application registration, customer-basic-information permission, and a member enabled for customer contact. It returns an external user identifier, not chat text. Server lookup stays under the signed-in tenant and provider binding. |
| Customer switching | Re-read official context on foreground/resume and before actions; invalidate earlier asynchronous work. A→B→A must not revive A's earlier in-flight request. |
| Automatic chat content | BLOCKED_CURRENT_CAPABILITY. Existing OAuth/JS-SDK integration has no conversation-content authorization/SDK. Do not scrape clients or pretend the current-customer identifier contains messages. |
| Authorized content API | Current official data/intelligence-zone documentation requires separate application permission, authorized conversation members, public-key setup, the zone SDK, and consent handling. No new paid service, credentials, customer-message collection or production configuration is authorized here. |
| Sending | Copy and edit only in this iteration. `sendChatMessage` sends a message; it is not a safe assumption that it merely fills the composer. Never invoke it automatically. |
| Desktop/mobile | Official entry/context checks determine availability, not user-agent simulation. Responsive browser checks and synthetic SDK tests are local evidence only; both real clients remain owner acceptance items. |

Sources fetched directly from official documentation on 2026-09-23:

- https://developer.work.weixin.qq.com/document/path/100732 (current external contact and required permissions/entries)
- https://developer.work.weixin.qq.com/document/path/100735 (chat-toolbar message sending, including client-specific limitations)
- https://developer.work.weixin.qq.com/document/path/101365 (current conversation-content API requirements)
- https://developer.work.weixin.qq.com/document/path/99826 (external participant consent)
- https://developer.work.weixin.qq.com/document/path/95652 (interface licenses; authorization is not a license)

## Scope and acceptance

One sales loop: current customer → salesperson-provided communication → suggestions/extracted draft → explicit edit/confirm or ignore → durable follow-up → next analysis uses confirmed history. Separate generated suggestions from official follow-up records. Reuse current authentication, knowledge retrieval, analysis, and data models where safe. Preserve the existing desktop flow. No deployment, application reinstall, Suite credential change or production test data.

DESIRED_UX=four native entries and automatic authorized chat context.
ACTUAL_WECOM_CAPABILITY=official configured chat toolbar plus conditional external-contact identity; no ordinary JS-SDK chat-body reader.
IMPLEMENTED_UX=four in-page tabs at official-compatible toolbar URLs; verified external-contact mapping when authorized; explicit manual-customer fallback and salesperson-pasted communication.
REAL_ACCEPTANCE=BLOCKED_OWNER_ACCEPTANCE_MISSING.

## Related Versions and records read

- V113_PRODUCTION_RELEASE (2026-09-21, ongoing Master): preserves current production identity, account/session recovery and the real installed enterprise. No historical downgrade.
- WECOM_INSTALL_RECOVERY_V1 (2026-09-20): preserves active-only login, durable authorization and exact tenant keys.
- V112_RELEASE_PREPARATION (2026-09-15): preserves desktop administration and knowledge scope.
- WECOM_THIRD_PARTY_FIRST_AUTH_V1 (2026-09-14): reuses official SDK and tenant-bound customer identity; prior synthetic tests never proved real chat access.

## Validation and rollback

Local results below. The incremental schema change was checked with existing data, legacy writes and a transactionally reversed DDL probe in a local-only database. Production rollback assets are untouched. A draft PR and local tests do not authorize merge or deployment; external capability blockers remain explicit.

## Implemented path and precise limitations

- Entries: `/wecom-sidebar/reply`, `/wecom-sidebar/advisor`, `/wecom-sidebar/arsenal`, `/wecom-sidebar/action-log`. The old `/wecom-sidebar/customer-sandbox` entry now opens the advisor. Existing tenant-scoped customer deep links remain supported; foreign customer/pack identifiers return 404. The SDK identity takes priority over a manual deep link when available.
- Context: one component owns all four tabs. Foreground/resume, periodic visible-page inspection and pre-action SDK inspection clear prior context; monotonically increasing revisions reject stale responses, including A→B→A. No browser-supplied tenant identity is trusted. The server independently checks the active suite/corp/member binding and official external-contact/follower relationship. No contact is created before the explicit add action; the existing tenant/external-ID unique key deduplicates creation.
- Content: no automatic chat capture. Sales supplies up to 4,000 characters; deterministic extraction preserves source spans (including questions/conditions), labels them as proposals, and skips greetings with no structured information. This is not a claim of model-powered autonomous chat extraction. Fields cover summary, project/place, requirements, quantity, budget, time, commitments, objections, stakeholders, decisions and next action. Sales must check conflicting or repeated source spans before confirming.
- Confirmation: drafts are separate from `BattleRecord`. Per-member/customer/source uniqueness prevents repeated reminders. Confirm/ignore use a database transaction and transaction-scoped lock across processes. Confirmation saves the edited fields, confirmer, timestamp and source reference, then updates confirmed customer context atomically. Ignored/confirmed items cannot be revived by repeated input. Other members' pending drafts are not exposed.
- Suggestions: reuse the existing analysis and tenant knowledge retrieval. The new path supplies only sales-confirmed history and never invokes the legacy auto-record endpoint. Three suggestions support edit/copy; no SDK sending call is present. Knowledge failure has an explicit warning and opt-in citation-free fallback; the old desktop default is unchanged. Imported source assets retain their existing live authorization/human-copy workflow, not a generic copy shortcut.
- SDK errors distinguish missing login, inactive authorization, missing/ambiguous member binding, license failure and customer-context failure. Tokens, provider bodies and chat text are not logged. Source data is rendered as text; ordinary material links use the existing HTTP(S)-only URL sanitizer.
- Existing desktop historical suggestions remain intact and available via the desktop history link. They are not retroactively relabelled as sales-confirmed facts. Website/member auth, authVersion, WeCom install/recovery and production tenant data are unchanged.

## Local evidence

Environment: Windows, Node 24.14.1, installed Chrome (Playwright), dedicated PostgreSQL 17 on `127.0.0.1:55441/sales_p0`. Only synthetic enterprises/users/customers were created. `AUTH_MODE=required`; credentials generated in process memory; no production credentials. Local analysis used existing v2 reasoning; no paid model invocation. GitHub uses Linux/Node 22.18.0/PostgreSQL 16; local evidence is not labelled GitHub CI.

| Evidence | Result |
| --- | --- |
| Five `wecom-sales-p0-*.test.js` files | 22 Node test cases PASS_LOCAL: extraction, input boundaries, context mapping, provider pagination and member matching, errors, source-asset restrictions, SDK signature origin/auth/license classification |
| `wecom-sales-p0-database.js` | 14 scenarios PASS_LOCAL: independent-process staging/confirmation deduplication, no unconfirmed official writes, tenant constraints, edit provenance, ignore/retry, transaction failure/recovery, additive migration rollback probe, real knowledge-query fault with legacy default preserved |
| Browser + HTTP main loop | 12 scenarios PASS_LOCAL: real password roles, API isolation, knowledge upload/retrieval, four entries, editable suggestions, confirmation, refresh, A/B switch, mobile width, logout, re-login persistence, disabled old session |
| Extended browser cases | 4 additional scenarios PASS_LOCAL: delayed A response after A→B→A, persistent ignore, AI failure with usable followups, safe old deep links |
| Admin browser regression | PASS_LOCAL: overview/members/knowledge/materials plus enterprise identity |
| Legacy Sales HTTP | PASS_LOCAL: real employee session, old analysis endpoint, existing record persisted, no new-workspace draft inserted |
| Prisma schema / migration | validate PASS_LOCAL; all 16 migrations applied successfully to dedicated empty database |
| Build / TypeScript | final optimized local build and TypeScript PASS_LOCAL, including SDK error classification |
| Existing knowledge, WeCom third-party, sidebar contracts | PASS_LOCAL; third-party suite run without its separate database-recovery subcases, those marked NOT_RUN |
| Existing multi-tenant application regression | PASS_LOCAL, cross-tenant leakage 0; its own synthetic fixtures cleaned |
| Real PC / mobile WeCom | NOT_TESTED; browser viewport and mocked provider transport are not substitutes |

Browser evidence: `docs/acceptance/20260923-sales-p0-desktop.png`, `docs/acceptance/20260923-sales-p0-mobile.png`. Captured before a small header-spacing correction; functional evidence comes from requests and database assertions, not screenshots alone.

### Baseline failures preserved

Compared with main `612403ce36784db758926ba2d80d080e603f65fa` under the same local runtime. Baseline source reads were supplied directly from `git show` into the existing runners, without another repository copy or editing assertions. Both baseline and current tree fail:

1. `test:auth-mode`: stale source regex expects `createMarketClawSession(authenticatedEmail, subject)` exactly; current main already passes authVersion arguments. Real required-mode/password/session behavior was separately checked.
2. `test:rc11-api-state-tenant`: old mock omits an error constructor used by `instanceof`, producing `TypeError: Right-hand side of instanceof is not an object` instead of its expected authentication error.
3. `test:local-loop`: old source-string expectation `下一步怎么做` is absent in the unchanged desktop component. Later source contracts also assume all WeCom pages directly render BattleConsole; this iteration intentionally uses a shared confirmation workspace with separate real HTTP/browser boundary tests. Do not describe this legacy script as passing.

These are not silently waived for release, assertions were not deleted, and branch protection/required checks were not modified. A release-scope rule for a future unique official version has not been authorized or invented by reusing v1.1.3.

## Migration compatibility and rollback

`20260923110000_sales_followup_drafts` adds only a draft table, its indices, status/transition checks and composite tenant/pack/customer/user foreign keys. Existing tables and authVersion values are not rewritten. Confirmed records continue to use existing BattleRecord fields. The local rollback probe dropped the new table only inside an intentionally aborted transaction and verified existing customer data plus restored drafts afterwards; no production rollback was attempted.

For application rollback, retain the new table and any new business writes. Do not restore an old database over live writes or remove password/session revocation state. Only an unused isolated database can reverse the additive table after explicitly checking no drafts were written. Production rollback remains the current session-revocation-compatible version, not historical v1.1.2. No official image or release version was created.

## Owner/platform gates and next action

CHAT_CONTEXT=BLOCKED_CURRENT_CAPABILITY. Required permissions/consents/configuration for lawful automatic chat content are absent from the current proven integration. Do not buy or enable a new service, scrape messages, reinstall, or change the active authorization to claim completion.

PC_WECOM=NOT_TESTED; MOBILE_WECOM=NOT_TESTED; WECOM_SALES_LOOP=BLOCKED_OWNER_ACCEPTANCE_MISSING. The actual installed enterprise's OAuth login was still pending before this development task; this local work does not resolve or claim that acceptance.

Superseded by the owner's native-capability investigation instruction: paste is FALLBACK_MANUAL_CONTEXT only, never the final target and never an owner-acceptance prerequisite. First verify the third-party native toolbar and the official automatic-context route. A separately approved real-client PoC still needs its actual entry, eligible member and trusted origin. No merge/deployment is authorized by local results.

Additional official source: https://developer.work.weixin.qq.com/document/path/92114 (customer detail: customer-basic-information permission, visible follower scope, pagination; checked 2026-09-23).
Final local inventory: 54 distinct new acceptance scenarios passed (22 unit/contract, 14 database, 18 unique browser/HTTP). Scope guard PASS_LOCAL with all 37 intended files staged; targeted credential-pattern scan PASS. Existing unrelated untracked operational files were not staged.

## GitHub delivery and final stop

- Code commit: `80d6879f9d801681afb58bf8814ebd93497995b5`.
- Draft PR: https://github.com/yinuocheng123-cloud/qiweimarket/pull/58 . No merge or production release.
- CI_STATUS=CI_BLOCKED_NOT_RUN. All 10 checks reported failure before executing any steps. Both workflow annotations explicitly report recent account-payment failure or spending-limit restriction. Do not call these code-test failures or passes; no recharge, forced success, protection change, or manual rerun was attempted.
- Observed runs: https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/35864472266 and https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/35864472252 . These refer to the code commit above. The subsequent documentation-only commit records this outcome without changing runtime/test implementation.
- Final build PASS_LOCAL includes the SDK error distinction. The original generated `tsconfig.json` / `next-env.d.ts` changes caused by isolated build directories were restored, not committed.
- Temporary-resource closeout: local test server and Chrome contexts stopped; dedicated PostgreSQL PID/data directory verified before stopping. Removed only this task's `.local-postgres/wecom-sales-p0` (68,488,727 bytes), `.next-sales-p0-test` (64,375,890 bytes) and `.next-sales-p0-build` (160,006,113 bytes), total 292,870,730 bytes. Synthetic data was disposable; evidence/screenshots/source retained. Existing operational files, shared caches, Docker assets, credentials, databases and production resources were untouched.
- DEPLOY_TEST_ENV=PASS_LOCAL_EPHEMERAL_ENDED. No persistent/public WeCom test origin was configured. Reproduction: create the dedicated loopback test database named `sales_p0` on port `55441`, apply migrations, generate Prisma client, then run the three `test:wecom-sales-p0*` scripts with that DATABASE_URL. Browser tests require installed Chrome (or PLAYWRIGHT_CHANNEL). Never point fixture scripts at a business database.
- Historical next action superseded: the owner requires a native-capability audit, not acceptance of paste as the final product. See the dated supplement below.

## 2026-09-23 native-capability audit supplement

Status: OFFICIAL_RESEARCH_AND_LIVE_PERMISSION_PROBE_COMPLETE; REAL_CLIENT_POC_BLOCKED. No runtime change, new release, production configuration/data write, purchase, reinstall, or PR push/merge. PR #58 read-only rechecked: OPEN, isDraft=true, head `dc59b5374af1a33d5794c143de168b8a7533ef18`. Previous local tests remain unchanged and are not rerun or relabelled as native WeCom evidence.

### Historical context actually checked

The recent three records are this P0 record, the ongoing `2026-09-21-v113-production-release.md` Master, and `2026-09-20-wecom-install-recovery-v1.md`. Related original `2026-09-14-wecom-third-party-first-auth-v1.md` confirms the existing Suite/member/tenant binding and that real OAuth/SDK acceptance was not completed by its synthetic tests. This investigation preserves those boundaries. The old read-only repository is `../marketclaw-d924-hotfix-git` at `79d86acb24468d22311e319b5aa5f8b6da3dd431`; it is evidence, not another development line.

### 1. Hangyu self-built reference: what the four entries actually were

- Owner correction: the native four-entry screenshot belonged to Hangyu's self-built application, not the installed third-party MarketClaw. Historical code does not independently identify the screenshot's corporation/AgentId; attribution to Hangyu is owner-provided.
- Source commit `cd315e709c45a094322e3917b8da26798586cefc`, `custom/notes/v5.51-marketclaw-v01011-wecom-chat-toolbar-four-entries.md`, explicitly records four manually configured **customer chat toolbar application pages**. The older `custom/notes/v5.45-marketclaw-v105-deploy-v104-wecom-chat-toolbar-config-confirmation.md` records the admin path, but also states that the agent did not operate the WeCom console then. Thus code/history proves intended configuration and routes; actual historical configuration values beyond the owner's screenshot remain unverified.
- Routes and historical URLs: `/wecom-sidebar/advisor?t=v1011` (参谋部), `/wecom-sidebar/arsenal?t=v1011` (武器库), `/wecom-sidebar/customer-sandbox?t=v1011` (客户沙盘), `/wecom-sidebar/action-log?t=v1011` (作战记录), all under `https://market.zhengmu.cn`. The `t` field was a version/cache marker, not a customer identifier.
- At that commit, corresponding `app/wecom-sidebar/*/page.tsx` modules render `CnasSalesAssistant` from `app/wecom-sidebar/cnas-sales-assistant.tsx`, passing `entryPath` and `mode=advisor/arsenal/customer/record`; full mode remains `/wecom-sidebar/cnas-sales`. Four routes/shared UI can be reused conceptually. The record explicitly says no real WeCom API or automatic chat reading was integrated in that version.
- Subsequent bridge commit `2d8187b4a90089a2613f87a38d3be616d2752ecf`, `app/wecom-sidebar/wecom-bridge.ts`, `inspectWeComConversation`: old jweixin `config/agentConfig`, `getContext`, `getCurExternalContact`, `getCurExternalChat`; separate `sendChatMessage` sender. This later bridge does not prove the original screenshot had automatic customer context. Its permissive alternative field/name reads are not proof of official returned fields.
- Old `app/api/wecom/js-sdk-signature/route.ts` uses `WECOM_CORP_ID`, `WECOM_AGENT_ID`, `WECOM_JSAPI_TICKET`, `WECOM_AGENT_JSAPI_TICKET`. Actual Hangyu AgentId is **UNVERIFIED**: original v0.9.8 notes expressly leave it pending. No secret/environment file was read to guess it. Current installed third-party AgentId 1000005 must not be assigned to the historical self-built app.
- Official configuration path: enterprise admin **客户与上下游 → 客户联系 → 聊天工具 → 聊天工具栏管理**. Self-built alternative: **应用管理 → 自建应用 → 配置到聊天工具栏**. Mobile: **工作台 → 客户联系 → 工具 → 聊天工具栏**. Source: [如何设置聊天工具栏](https://open.work.weixin.qq.com/help2/pc/14694). Per-page name/content URL and owning application need enterprise configuration; shared UI code does not configure native entries.

### 2. Capability difference and native UX

| Capability | Self-built | Third-party SaaS | Current MarketClaw / evidence boundary |
| --- | --- | --- | --- |
| Native customer chat toolbar | Enterprise-configured H5/application pages | Supported, independently evidenced by third-party permissions in official customer-context JSAPI | Official toolbar capability confirmed; current enterprise toolbar configuration not inspected |
| Four independent pages | Historical four routes and owner-confirmed self-built screenshot | Keep A as preferred configuration experiment; official docs support toolbar pages but do not explicitly guarantee four same-app items simultaneously visible on every client | **Four native entries NOT_TESTED**, not impossible and not proven by PR's four tabs |
| One native application entry then four tabs | Supported page model | B is the minimum implementation path if A's configuration cannot be established | PR #58 has four tabs locally; not deployed, so current production URL is not claimed to contain them |
| Customer identity | Client SDK + appropriate customer-contact app configuration | SDK application identity + customer-basic-information permission + enabled member | Live API prerequisite check passed, actual SDK still NOT_TESTED |
| Raw chat via ordinary customer API / toolbar JSAPI | Not provided by those interfaces | Not provided by those interfaces | No chat-content reader in current integration |
| Data & intelligence zone analysis | Separate enterprise configuration | Separate provider admission/application permissions and enterprise secondary authorization | No datazone permission; provider returns 48002 |
| Conventional local archive SDK | Dedicated corporate archive credential/configuration | Not an API that accepts Suite token as a substitute for archive Secret | A separate enterprise-delegated integration, not covered by current SaaS installation/credentials |

Official entry sources: [聊天工具栏接口](https://developer.work.weixin.qq.com/document/path/92676), [ww.getCurExternalContact](https://developer.work.weixin.qq.com/document/path/100732), [ww.getContext](https://developer.work.weixin.qq.com/document/path/94326), [如何设置聊天工具栏](https://open.work.weixin.qq.com/help2/pc/14694). They prove third-party support without relying on the Hangyu screenshot. The help page documents enterprise/personal toolbar configuration and visibility restrictions. It does not promise installation will automatically install four desired native items. No documented automatic four-entry configuration API was established in this audit; do not silently use `agent/set` or alter the installed app.

PC and mobile have toolbar entry paths, but their presentation differs: desktop sidebar vs mobile toolbar/page. The official help specifies a 360px recommended desktop width and client-specific exceptions; it does not promise four items simultaneously fit on mobile. Workbench multi-tabs ([17137](https://open.work.weixin.qq.com/help2/pc/17137), PC only) are **not** four chat toolbar buttons. SDK context support does not prove current Windows/macOS/iOS/Android devices pass. Real PC and mobile outcomes both remain NOT_TESTED. Test installation is permitted by [服务商注册应用](https://developer.work.weixin.qq.com/document/path/90595); no official basis was found for claiming these SDK interfaces universally require public listing. Test membership, visibility, trusted-domain and license restrictions still apply.

Provider configuration is the current Suite's web/OAuth/JS-SDK domain and permissions; enterprise configuration is its installed application's native toolbar pages/visibility. Do not reuse Hangyu CorpID, AgentId, secrets, ticket, or toolbar settings for 整木智库. Current `lib/wecom/provider-client.ts` already follows Suite ticket → suite token → authorized corporation token → corporate/application jsapi_ticket. Business APIs use the authorized corporation token, not suite_access_token indiscriminately. `lib/sales/wecom-context-client.ts` registers corpId/suiteId/installed agentId and requests `getContext`/`getCurExternalContact`.

UX priority retained: A four configured native pages → B one native MarketClaw entry plus four tabs → C another documented native customer context entry → D page-only tabs as last fallback. A is pending real configuration proof; D is not accepted as the final target.

### 3. Current customer identifiers and live prerequisite probe

| Field | Meaning / source | Not equivalent to |
| --- | --- | --- |
| `entry: string` | `ww.getContext`, e.g. `single_chat_tools` / `contact_profile`; normal workbench/link is `normal` | Customer ID or message text |
| `userId: string` from `getCurExternalContact` | Current external customer identifier; used as external_userid for the corresponding authorized application | Employee userid/open_userid |
| `userid` / `open_userid` | Internal member identifiers in their documented namespace; trusted OAuth/member binding selects employee | Current customer |
| `chatId: string` | `getCurExternalChat` for customer-group context; group API `chat_id` / zone `chatid` have their documented contracts | Single-chat customer ID |
| `conversation_id` | Not returned by these two context JSAPIs | Do not invent it or infer it from a query string |
| URL query | App-defined route/version/customer keys, not proof of trusted platform injection | Server-side enterprise identity or verified external contact |

Group source: [ww.getCurExternalChat](https://developer.work.weixin.qq.com/document/path/100733). Ordinary customer details source: [获取客户详情](https://developer.work.weixin.qq.com/document/path/92114): profiles/followers/visibility, not message bodies. Cross-provider/self-built identifiers must not be joined by display name or assumed identical.

Read-only production prerequisite probe at **2026-09-23T13:34:51.557Z**: fixed Suite `wwae11000262742fc3`, installed AgentId `1000005`, enterprise row `cmudwfh820001lm0ri2r5d0a2`, canonical provider CorpID `wpBti9DwAAIl5TZJ5Kggk0NjCoyQ_qAw`. Owner's wwfa24a4e1df33d34a identity remains associated by prior evidence; exact plain-ww to provider-wp conversion is still not directly proven. No name-based join performed.

- Existing container was healthy; no app/DB/configuration changes. The existing active authorization and encrypted credentials were used only inside the existing container to call qyapi.weixin.qq.com; no secret was sent back over SSH, logged or saved. No AuthCode was consumed.
- `agent/get_permissions`: errcode=0, includes **externalcontact:base:base**, no `datazone:*`, timedPermissions=[] (not confused with the visible-member list).
- `externalcontact/get_follow_user_list`: errcode=0, 5 enabled members, exact bound installer is included; only count/boolean saved.
- `chatdata/get_corp_auth_info`: **errcode=48002**. Empty `editions` in the diagnostic is a default for the error response, **not** a successful query proving the enterprise never enabled archive. What is proven: this application presently cannot obtain its zone authorization data. Whether the enterprise separately has conventional archive or a zone entitlement remains UNVERIFIED, not “definitely absent”.
- Source and safe output: `docs/acceptance/20260923-native-capability-readonly.cjs`, `docs/acceptance/20260923-native-capability-live.jsonl`. The program selects only fixed authorization/binding keys within a read-only DB transaction; it is streamed to `docker exec node`, not saved into the server/image. It does not pull messages or change permissions.
- Real client P0-A/P0-B cannot run in this turn: no operational native WeCom client automation/session, no verified current toolbar setup, no published independent PoC origin, and real OAuth remains pending. Prior known browser connection failure was not retried. The old production adapter reads context on mount only; it cannot be cited as proof of in-place A→B→A switching. PR #58's revision guards remain local evidence only.

Required eventual redacted PoC output is `entry:string`, `userId:string` mapped to an in-memory pseudonym, and timestamp; A1≠B and A1=A2, with stale requests rejected. Never log raw customer IDs, browser tokens or chats. No fabricated output produced; **A_B_SWITCH_TEST=NOT_TESTED**.

### 4. Automatic chat content: actual supported path

| Official document | Supported claim | Current condition / gap |
| --- | --- | --- |
| [数据与智能专区概述 99864](https://developer.work.weixin.qq.com/document/path/99864) | Raw data stays inside zone; analysis executes there; only desensitized results/message IDs leave; original text cannot be exfiltrated even encoded/encrypted | Current external LLM input must not simply receive captured zone raw chat |
| [接入指引 99866](https://developer.work.weixin.qq.com/document/path/99866) | Provider uploads program, obtains gray-rollout access if needed, enables app zone permission; enterprise secondary authorizes, enables conversation storage, provider sets per-enterprise public key and zone callback | None is proven configured for MarketClaw; live permissions explicitly absent; no zone program code found in app/lib/components/package |
| [数据API概述 101439](https://developer.work.weixin.qq.com/document/path/101439) and [定期授权 101545](https://developer.work.weixin.qq.com/document/path/101545) | Data purpose/scene evidence and review; installation ≠ data permission; periodic secondary authorization lasts 90 days | Current active install/7-day edition trial proves neither zone authorization nor its validity |
| [获取会话记录 101365](https://developer.work.weixin.qq.com/document/path/101365) | `sync_msg` retrieves up to 5-day message metadata, at most 1000/page; public key required before archiving; participant must be in scope | No raw-text REST endpoint; cannot retroactively capture unarchived conversations |
| [产生会话回调 99853](https://developer.work.weixin.qq.com/document/path/99853) | New messages trigger zone event with 10-minute token for incremental retrieval | Event-driven/near-real-time design; no hard end-to-end latency SLA verified, not synchronous composer interception |
| [话术推荐模型 99834](https://developer.work.weixin.qq.com/document/path/99834) | Third-party supported; message IDs/keys + zone knowledge set → asynchronous reply recommendations | Official intelligent-reply route; no automatic customer sending required |
| [通用模型 100289](https://developer.work.weixin.qq.com/document/path/100289) | Current interface explicitly supports third-party application with approved ability_id; zone models process chat placeholders | Guide 99866 still contains an older “自建 only” summary; do not propagate it as a blanket ban. Specific current interface plus actual ability review required |
| [自有模型分析 99835](https://developer.work.weixin.qq.com/document/path/99835) | Custom model deployed inside zone; controlled input/output | Existing external model credentials are not zone-model deployment and cannot bypass zone restrictions |
| [会话同意情况 99826](https://developer.work.weixin.qq.com/document/path/99826) | Query external participant consent for single/group chats in authorized scope | Need consent checks and employee notification; no production consent/contents tested |
| [企业侧数据与智能专区 21537](https://open.work.weixin.qq.com/help2/pc/21537) | Certified enterprise, confirmation letter/service agreement, employee notice, storage scope; standard local archive vs zone explicitly distinct | Enterprise confirmation/activation evidence unavailable; do not claim five visible app users equals five archive-authorized users |
| [传统获取会话内容 91774](https://developer.work.weixin.qq.com/document/path/91774) and [使用前帮助 91361](https://developer.work.weixin.qq.com/document/path/91361) | FinanceSDK with enterprise archive Secret, IP/public key and consent permits enterprise-local plaintext storage | Separate delegated enterprise integration and credentials, not granted by SaaS install; this task does not activate it or collect such credentials |

**Recommendation:** retain automatic context as the target. Use official customer identity to select the exact tenant/member/customer conversation, process authorized messages inside the zone using its recommendation or reviewed custom capability, return permitted analysis/recommendation results to MarketClaw, let salesperson confirm. If raw messages must be displayed, use the official display component. PoC C should show `CONTEXT_AVAILABLE`, message count and permitted redacted analysis, not raw exported text. Automatic chat understanding is officially feasible with conditions; arbitrary raw chat retrieval by current SaaS backend is not authorized/supported by ordinary SDK.

**Costs and time limits (not purchased):** provider-specific guide 99866 states a 30-day free conversation-data period after zone authorization, then 150 CNY/account/year for internal+external chat, 300 with voice calls; current zone compute is described as limited-time free. Five included accounts would arithmetically be 750/1500 CNY/year before any vendor service charges. Actual checkout/contract must be verified before purchase. Enterprise help 21537 describes zone use as free; that does not cancel the provider-specific data-interface tariff. Traditional local archive's current price/eligibility was not verified and must not be equated with this tariff. Standard app edition seven-day trial, test-install/ordinary API-license limits ([95652](https://developer.work.weixin.qq.com/document/path/95652)), zone 30-day trial and data permission 90-day renewal are different clocks.

**Testing:** [开启专区调试模式 100083](https://developer.work.weixin.qq.com/document/path/100083) explicitly supports third-party test-installed enterprises with zone permissions; this is not a public-listing prerequisite. Its model debug_info substitutes supplied content ([99835](https://developer.work.weixin.qq.com/document/path/99835)); successful debug data would not prove real automatic conversation retrieval. No debug-mode setting/model call was executed. Do not reinstall to pursue this.

### 5. Minimum PoC/configuration boundary and stop

Completed PoC-level work: real official read-only permission/member-scope probe, historical source trace, capability contract verification. NOT completed: native UI entry, actual customer JSAPI fields, A→B→A, automatic message/analysis. No simulated provider or browser result relabelled as platform success.

Before any enterprise setting change, the exact proposed narrow action is: in **整木智库 → 管理后台 → 客户与上下游 → 客户联系 → 聊天工具 → 聊天工具栏管理 → 配置应用页面**, inspect whether the **third-party MarketClaw (AgentId 1000005)** can be selected and custom page name/URL configured. This first action is **read-only, do not save**. It resolves the current four-same-app-entry configuration uncertainty without another install or extension-debug loop. If the actual page exposes a different control, capture that rather than invent a menu.

For subsequent separately confirmed settings: add one existing-page native entry named “MarketClaw只读核验” pointing at `https://market.zhengmu.cn/wecom-sidebar/customer-sandbox`, without changing original entries or application visibility. Impact: a toolbar entry visible only according to existing client/app scope; enterprise-wide toolbar placement may affect all five visible users, so prefer the installer's personal toolbar where supported. Existing OAuth must first be established by the actual installer, not a fabricated session; this production page proves neither #58's four-tab UI nor masked diagnostic output. A proper local diagnostic origin requires trusted-domain/OAuth/signature setup before real A→B→A; no localhost-only demo or production hot-patch substitutes. These changes were **not executed**.

Automatic-context next-stage actions would expand data authorization and involve eventual fees: provider gray-access/application permission and program/ability review, enterprise confirmation letter + limited staff/data secondary authorization, consent, per-enterprise key/callback and free-trial entitlement verification. This audit enumerates them only; it does not authorize enabling or purchasing. Precise provider path: **服务商后台 → 应用管理 → 数据专区 → 数据与智能专区**, application **权限详情 → 数据与智能专区权限**. Enterprise path: **应用管理 → MarketClaw → 授权信息**; storage activation **安全与管理 → 管理工具 → 数据与智能专区 → 会话内容**. Sources 99866/101439/21537; not claimed as current console screenshots.

DEVIATION_VALUE=2_UNRESOLVED_PRODUCT_TARGETS (native four-entry real acceptance; automatic chat context). This is a count, not a computed quality score. Customer A/B real-client verification is also pending. Correction applied: no reuse of the Hangyu screenshot as third-party proof; no request to accept manual paste as final target.

CHAT_CONTEXT=BLOCKED; FALLBACK_MANUAL_CONTEXT=AVAILABLE; PR_58_STATUS=DRAFT_UNMERGED; PRODUCTION_CHANGED=false. Current root cause for auto-context: missing application datazone permission (direct 48002 evidence) and absent zone processing integration; native PoC remains limited by unverified toolbar/client entry. Stop here before unapproved settings/permissions/payment. NEXT_SINGLE_ACTION=read-only inspect the installed MarketClaw option/custom-page controls in 整木智库's chat-toolbar configuration, then determine the single-entry PoC configuration, not another scan.

## 2026-09-23 独立交付分支更新

独立 Draft PR #59（base=#58）：补本地单命令隔离部署、官方客户联系范围内成员首次登录开通、会话撤销及 change/cancel 竞态。固定候选应用提交 0404ffbfc5d603aca9826c20578db1a42f3530bd；本地制品/真实密码登录四页面/重复执行/隔离恢复通过，真实企微仍 PENDING_REAL。#58 未变更或合并。完整范围门禁仍失败，GitHub 不记 PASS；详见同一 Master 最新独立交付段落和 docs/acceptance/20260923-isolated-delivery-results.json。

最终本地候选更新为 fbe7e719d35d71ce889c66af5a6883185f53b3c1（OAuth 取消/签发竞态修复），固定镜像单命令验收通过；12项开通数据库用例通过。真实入口与完整范围门禁仍阻塞，详见 Master 最终候选段落。

### 2026-09-24 连续执行收尾：候选锁定与范围门禁

- 沿用本轮已消耗时间；保守按 2026-09-23 22:50 CST 作为执行起点，最迟 03:50 收尾，03:20 后不启动代码修改。该起点只作为更严格的时间上限，不宣称精确起始日志。
- 唯一应用候选仍为 fbe7e719d35d71ce889c66af5a6883185f53b3c1 / v1.1.3-p0-test；本机 RepoDigest 为 marketclaw-isolated-local@sha256:4193901f815f598572cb6f776ebe3762500b34986880fea35d1a12c54f7120f2，与本地 OCI 索引及运行镜像身份一致；没有 GHCR 发布或远端 registry 验证。
- PR58 HEAD 197f08670383950a0f7b48426a5c33424f3de98a，PR59 修订前 HEAD e275ecd75ab0d6341887e07ea230a9ac47f3f763，均为 Draft；PR59 依赖 PR58。公网仍为已核实的 v1.1.4-rc3 / 4ba254ecbe096a169babfa2a049938f616c0b14d，v1.1.2 仅保留容器。
- 根因：rc8 shared-host gate 将最新工作目录从历史平台基线产生的全部差异及 untracked 文件，套入历史 recovery rc3 的精确29文件范围；当前 P0、正式后续治理及运维草稿均不属于该旧版本。
- 最小修订：增加显式 --scope-version v1.1.3-p0-test，使用固定 main 612403ce36784db758926ba2d80d080e603f65fa 与已提交 HEAD 的完整精确文件集合；每个路径及用途写在 scripts/wecom-p0-release-scope.js。旧版本规则与负向检查保留；全部其他 shared-host 检查继续执行。两处 CI 调用明确版本，不更改触发器/required checks。
- 本次范围是 committed Git archive，而不是任意本地目录；受跟踪改动必须先提交，后续运行时/构建输入不得偏离固定应用提交。历史 untracked 不进入 git archive，不加入允许集合。正式构建禁止使用脏目录 docker build . 代替此证据。
- 针对性负向单测 PASS_LOCAL；完整链待本次提交后执行，不预记通过。生产、服务器测试资源与企微配置均未修改。
- Related Versions：复读 2026-09-23-wecom-sales-p0（固定候选与已通过证据）、2026-09-21-v113-production-release（公网/回滚与发布边界）、2026-09-20-wecom-install-recovery-v1（授权落库/恢复与租户规则）；沿用本轮先前已读首次授权记录，不改变其约束。

### 2026-09-24 发布门禁与一键链补齐（本地验证完成）

- 应用候选及镜像不变：fbe7e719d35d71ce889c66af5a6883185f53b3c1；本机容器只读核对 healthy、health ok、内嵌提交及版本一致。没有重建镜像。
- 版本化范围已从历史 rc3 规则中独立：80 个手工审查精确路径（含本轮必要治理文件），负向拒绝额外路径、迁移、错误版本/基线、脏受跟踪文件及固定应用变化。禁止把本机 untracked 运维文件带入制品。
- 第二个历史契约缺口是 package.json 中已存在的四条 P0 测试命令；仅在明确 P0 版本下逐条匹配，依赖锁定及原有规则不变；18 个负向用例和图片编解码通过。
- 完整 shared-host 运行已越过拓扑状态转换、恢复链、安全/执行/fixture 检查，在 package provenance 的未知运行依赖处失败。具体包含 main 已有 APPLICATION_AUTH_APPROVED 和当前一键入口五项显式输入。现增加六个精确消费者声明与验证要求，不增加通配规则；近似未知名称仍被拒绝。哈希清单重新生成，按语义核对无删除：新增条目只对应本轮入口、既有 main 应用认证代码和相关参数/端点。声明不代表真实生产事实已经验证。
- 一键入口：sh deployment/shared-host/scripts/deploy.sh one-click。复用现有 backup/restore probe、Compose、不可变制品/拓扑检查、verify、切流与应用回滚；prepare/start 分段均保持身份校验。只支持已批准的当前共享主机模式，不新建平台。
- 新增生产编排测试6组 PASS_SIMULATION/本地契约：阶段顺序、重复复核、不重复迁移、每阶段失败停止、回滚前后正确状态、回滚失败保留主因、禁止测试版本用于生产；实际 verify.sh 对本机 HTTP 双重模拟的重定向、缺少标签、员工越权、知识库失败均拒绝。不是生产验收，也没有操作生产。
- 固定 Docker 制品的本地真实密码登录、四功能、租户权限、首次/重复部署、备份另库恢复证据复用。应用、schema、认证业务与模型没有新增修改。
- 最终完整 shared-host 门禁于 2026-09-24 01:51 CST 在已推送的 93063eaad8b576b03d68a9aadb6140133a6abf1e 上退出 0：rc8SharedHostGate=PASS，scopeVersion=v1.1.3-p0-test，migrationCount=17；拓扑/认证边界/双源快照/离线制品/迁移集合/版本身份及完整打包链通过。package provenance 的19项故障用例及六组编排测试通过。该结果为 PASS_LOCAL，不是生产或真实企微验收。历史 Gitleaks 两处非凭据命中仍保留原始 FAIL，GitHub 未执行状态不变，完整发布条件仍未全部满足。
- 真实入口、可信域/回调/独立合法授权及撤销路径未核实；今晚不请求扫码、截图、密码、额外授权或人工确认。PR58/59 继续 Draft；无生产/服务器测试资源/企微配置变更。

### 本轮安全收尾（2026-09-24 01:51 CST）

- 唯一应用候选 fbe7e719d35d71ce889c66af5a6883185f53b3c1 的隔离 Docker 验收复用；完整门禁测试提交 93063eaad8b576b03d68a9aadb6140133a6abf1e。收尾提交仅更新本记录、P0记录、索引和已有结果 JSON，不改变测试过的代码，不重建制品。镜像 RepoDigest 为本地 OCI 身份，不冒充 GHCR digest。
- PR58=197f08670383950a0f7b48426a5c33424f3de98a；PR59 叠加其上，两者保留 Draft。P0 未进入生产，公网沿用已核实 v1.1.4-rc3 / 4ba254ecbe096a169babfa2a049938f616c0b14d。补充约束后没有再次连接生产、复制凭据或建立服务器测试资源。
- LOCAL_RELEASE_GATE=PARTIAL：本次范围及完整 shared-host 链 PASS_LOCAL；全历史扫描 FAIL 未豁免。GitHub：#58 BLOCKED_QUOTA，#59 NOT_RUN_BASE_BRANCH_FILTER。早期无数据库的 fixture 失败有后续数据库套件通过证据，旧原始报告保留；不把本地结果写成 GitHub PASS。
- ONE_CLICK_DEPLOY_IMPLEMENTATION=IMPLEMENTED_DRAFT；独立 Compose 固定制品首次/重复、备份另库恢复、真实密码角色登录、四功能与租户隔离 PASS_LOCAL，复用已有证据；新增共享主机编排/故障注入 PASS_SIMULATION。生产一键链未实际执行，测试版本仍被正式版本门禁拒绝。
- REAL_ENTRY_STATUS=BLOCKED_CONFIG_UNVERIFIED；REAL_ACCEPTANCE_READY=false；RELEASE_READY=false。独立合法授权、可信域/回调作用范围与撤销路径尚未核实；禁止复制生产永久码、借生产库或覆盖正式入口。真实 A→B→A、新候选扫码开通及成员登录继续 PENDING_REAL。
- PRODUCTION_APP_CHANGED=false；SERVER_TEST_RESOURCES_CHANGED=false；WECOM_CONFIG_CHANGED=false。现有本地环境及审查资产保留，不清理历史资产，今晚不请求 Owner 配合。
- DEVIATION_VALUE=3，原三组计数不变：①生产一键链及完整门禁缺真实执行/扫描与 GitHub 条件；②真实企微入口及 A→B→A 未完成；③新候选真实扫码开通未完成。工程实现/模拟通过不代表交付组归零。
- 还有不依赖扫码但尚未完成的工作：独立公网 HTTPS/合法测试配置建立，受配置影响范围、撤销与外部授权证据阻塞；GitHub 受额度/触发条件限制；历史扫描两处命中的正式处置未获批准；生产一键执行不在本轮授权内。当前边界内无剩余可独立完成的代码任务，不扩展范围等待人工。
- NEXT_SINGLE_ACTION=取得可用的只读服务商配置证据后，一次核实独立测试可信域、回调、合法授权和撤销方案，必要外部配置统一审批；入口技术就绪后才安排手机验收。今晚安全停止，不要求盲目扫码。

### 2026-09-24 正式检查发现的并发草稿缺陷（尚未发布）

- GitHub CI 35972453174 attempt 2 / job 107594879290 的原定跨进程测试实际失败：三个进程同时生成同一来源草稿时，Prisma empty-update upsert 可能先读后建，触发 userId/customerId/sourceHash 唯一键 P2002。不是 runner 或账单问题。旧候选检查停止，保留失败日志。
- 最小修复仅在 stageFollowup 捕获该三个字段的真实 Prisma P2002，使用原用户、客户、来源摘要且附加 enterpriseId/businessPackId 重新读取已存在草稿；不重写其内容，不复活 ignored/confirmed。其他数据库错误、其他唯一键、找不到同范围赢家均原样抛出。无界面、认证、迁移或 PR60 改动。
- 本地现有隔离库只读确认 PostgreSQL 17.4 / 127.0.0.1:55441 / sales_p0，使用合成数据；不是 CI 指定 PostgreSQL 16.10 的替代结果。node --test scripts/wecom-sales-p0-faults.test.js：7/7；npm run test:wecom-sales-p0：29/29；显式本地 DATABASE_URL 下 node scripts/wecom-sales-p0-database.js：14/14（包括三进程生成/确认、跨租户拒绝、持久化、事务失败及恢复）；npx tsc --noEmit：exit 0。
- 需将修复提交设为最终范围的应用 pin，随后由 GitHub 对最终候选执行十项检查；未生成正式制品、未迁移、未修改生产。旧截图与身份回归仅覆盖未改变部分，不能冒充此修复已在生产验收。
- Related Versions：2026-09-24-identity-entry-routing（当前身份与临时 runner 授权）；本记录原 P0 事务/租户合约；2026-09-21-v113-production-release（生产及回滚基线）。不扩展功能或部署体系。
