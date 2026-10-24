# YUNMUBAO_AGENTID_MAINTENANCE_20261024

- Date: 2026-10-24; author: Codex, under the owner's explicit single-record maintenance authorization.
- UNIQUE_GOAL: restore ChengDaoAo's original WeCom customer entry by repairing missing application metadata only.
- Status: RESOLVED_OWNER_VERIFIED; single-row maintenance applied; backup/real restore and upstream signature tickets PASS; owner confirms actual employee customer/history access through both original WeCom entries.
- Production remains v1.4.23 / `686d8a460a718087cdd92ffa78bf152c1742cb81`, image `sha256:a641f9abdc2007434c8ccf4aa68c3c50009f6330882bb1d68b72c7a952297777`. PR #87 is not deployed.

## Scope and identity

Fresh read-only observation at 2026-10-24 13:17:43 +08 confirmed ecs-197424, the existing healthy application and database, unchanged other project containers, and root available 13,282,852 KiB / use 89%.

Official `service/v2/get_auth_info` at 2026-10-24T05:18:02.279Z confirmed SuiteID `wwae11000262742fc3`, encrypted CorpID `wpBti9DwAA0wq8iNHnSYXIAF9bcGmq7A`, enterprise 湖州云木宝供应链管理有限公司, exactly one MarketClaw application (AgentID `1000002`), and the verified employee `woBti9DwAAtnGavwOvoIcHYT0lezuFyA` in `allow_user`. Local enterprise `cmvjbl7240006pj0r9vmlhkrd` and authorization are active; stored AgentID is null. Enterprise verification type `unverified` is not an authorization revocation. Existing valid interoperability-license evidence is reused, not queried again.

CHANGE_SCOPE: one standalone maintenance script, its real PostgreSQL tests, one scoped one-time GitHub check, this record and its index entry. No application/dependency/schema/deployment changes. The branch is based on the already checked PR #87 head `119f5cfa2ac74ebd6e60a72607092479965c8d93`; only the standalone reviewed maintenance file is eligible for execution using the existing v1.4.23 image. This does not merge or deploy PR #87.

DATABASE_CHANGE: exactly one existing `WecomAuthorization.agentId`, null to the freshly verified official value. No schema migration; no employee/identity/role/tenant/customer/history/draft/review configuration edits. Original authorization timestamps and all other fields stay byte-for-byte equivalent. No credential values in evidence.

## Safeguards and validation

The candidate does not hardcode AgentID. It obtains fresh official proof, checks exact suite/corporation/company, unique application and member scope, then takes a serializable row-locked transaction. It rechecks the full authorization fingerprint, permanent-credential ciphertext, enterprise and employee identity fingerprint. Active status and unchanged ownership are mandatory. Conflicting values, multiple applications, stale proof or concurrent changes stop. Correct existing values return an idempotent no-op.

Apply requires a fresh verified off-host database-backup receipt matching the exact authorization fingerprint and running image/commit. A root-only, exclusive-create, fsynced metadata snapshot is written before the update. Conditional rollback restores only AgentID to null when the complete post-change fingerprint and related identity state still match; otherwise it stops. Whole-database restore is a disaster-recovery option, never an automatic rollback over newer production data.

Local isolated PostgreSQL acceptance: `node --test scripts/repair-yunmubao-agentid.test.cjs` PASS, 7 tests, 0 failures. Includes official identity mismatch, zero/multiple apps, missing member scope, revoked authorization, expired proof, missing/unverified backup, credential changes, injected database failure, two simultaneous real database clients, exactly one successful write, idempotency and executable rollback. All tables/rows are compared; the synthetic customer, original followup author/history, owner, next due time and private draft remain unchanged. Synthetic official AgentID is 7654321, proving no dependency on 1000002. Syntax check and existing security-residue scan PASS.

## Applicable operational gates

The 35 GiB / 70% deployment threshold currently FAILS. It is not lowered or reported as passed. `MARKETCLAW_DEPLOYMENT_PROFILES.md` applies it to deployment; the RC8 runbook applies it before reload; `MARKETCLAW_V1_RELEASE_STANDARD.md` applies it to the formal artifact/backup/unpack/migration/activation chain. This operation has no deployment, reload, image transfer, migration, traffic switch or application/configuration replacement. Existing `backup.sh` does not itself invoke `capacity_gate`. A bounded one-row maintenance operation follows the existing independently reviewed maintenance precedent, with fresh off-host backup/restore and unchanged immutable application runtime. This is a scope applicability determination, not a capacity exception or permission to release PR #87.

Before mutation: verify the immutable GitHub maintenance candidate and its checks, current runtime identity, production read-only dry-run, bounded backup size, off-host dump checksum and actual isolated local restoration. Do not move large artifacts onto the low-capacity server. Revalidate official identity immediately before apply. Stop on any inconsistent condition.

After mutation: verify the exact changed field and untouched fingerprints, then original authenticated signature request and real employee entry. A successful data write or signature probe alone is not real WeCom customer acceptance. Followup writes are restricted to already authorized isolated test customers. No messages are sent.

## Historical context and Related Versions

Read the three latest original records: `2026-10-23-wecom-entry-recovery-v1424.md` (known null-AgentID signature rejection, valid license and undeployed PR #87), `2026-10-22-customer-handover-v1423-release.md` (actual production identity, backup and capacity incident), `2026-10-22-customer-handover-local.md` (preserve shared visibility, original authors and private drafts).

Also read `2026-10-10-wecom-toolbar-oauth-v148.md` and its maintenance script/tests: independent immutable-runtime data maintenance, exact-row guards, backup restore and restrictive snapshot permissions are reusable principles; the old binding-repair script is not executed. PR #73 remains a historical draft, not evidence of a merged app release. `2026-10-10-wecom-entry-recovery-v149.md` shows why successful data maintenance cannot stand in for the employee's real phone acceptance.

## Immutable maintenance candidate and current execution evidence

- Independent [PR #88](https://github.com/yinuocheng123-cloud/qiweimarket/pull/88), candidate `c9411f0188ae757e5d66e7601bb6bc94834065f4`. No official branch merge, tag move, image build or app deployment.
- [Maintenance check 40066242902](https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/40066242902) PASS: isolated PostgreSQL transaction tests, production dependency audit, secret scan and exact unchanged runtime/deployment diff. Existing PR #87 application CI and Release Gate cover the unchanged base only; they do not mean PR #87 is live.
- Production read-only dry-run PASS, expectedChangedRows=1, actualChangedRows=0, official AgentID=1000002. Authorization fingerprint `fa22068ccb27334cb51b0a68a5e0c1df3b7fa778055acfc6407b2c7a24ed55d5`; related identity fingerprint `9c338cadbc5d222f663daafd8f6a231c20256235a658c638bd3c377461aecffc`. These fingerprints contain no credential values.
- Production database size observation: 12,743,139 bytes. Backup is planned as a direct SSH stream to restricted off-host storage, followed by a real loopback-only restore. No full data content will be displayed.
- Automatic approval review rejected the attempted full-database export before execution because the precise local destination had not been explicitly approved. No dump was created and no production data changed. Owner confirmation requested for `secure-backups/yunmubao-agentid-20261024` under the existing project workspace, isolated local restoration and retention of the protected backup. This access control is not bypassed using a different export route.

## Authorized execution, 2026-10-24 13:32–13:35 +08

The owner explicitly approved the exact local backup destination and isolated restore, followed by the already authorized one-field maintenance. The earlier automatic-review boundary is resolved; no export workaround was used. The current documentation head `9fe2a2ee454f96c22a7e563eaf8a571ffcc71ba6` also passed [maintenance check 40066388476](https://github.com/yinuocheng123-cloud/qiweimarket/actions/runs/40066388476). The executed script is unchanged from fixed candidate `c9411f0188ae757e5d66e7601bb6bc94834065f4`.

- Full database dump: 275,312 bytes; SHA-256 `6852b247b8cdb3682bed0a891d91bc3dfdc5844b59c11b3166132a6dd2f413a7`. Stored only in the owner-approved restricted local `secure-backups/yunmubao-agentid-20261024` directory. ACL inheritance removed; Administrator and SYSTEM retain full access. No dump, credential or customer contents enter GitHub/chat/screenshots.
- Actual `pg_restore --exit-on-error --no-owner --no-acl` into loopback-only PostgreSQL temporary database `yunmubao_agentid_restore_20261024`: exit 0, empty error log, 47 restored tables. Restored exact authorization is active, AgentID null, and its full fingerprint matches the production preview. File checksum was recomputed after storage. The backup receipt was generated only after these checks.
- The temporary restored database was deleted after verification; the local PostgreSQL started for this work was stopped. The original handover test database and protected backup remain.
- A first one-off container preview stopped with `OFFICIAL_REQUEST_FAILED` because the existing database network is internal-only. No production row changed. The corrected execution reused the active application's network namespace without changing any existing network/container configuration; the repeated read-only preview passed.
- Production apply at **2026-10-24T05:34:32.415Z**: `APPLIED`, **changedRows=1**, AgentID **1000002**. Before fingerprint `fa22068ccb27334cb51b0a68a5e0c1df3b7fa778055acfc6407b2c7a24ed55d5`; after fingerprint `20dfeb04811b621a143e85669001c736287b90461e5b04ffcd1ae9d1b30e43b9`. Full row matches the prior row with only AgentID changed; original timestamps and permanent credential preserved. Related enterprise/member/identity fingerprint unchanged.
- Independent official-proof/dry-run afterward: `ALREADY_CORRECT`, changedRows=0. No second write occurred.
- Root-only recovery directory: `/opt/marketclaw/backups/yunmubao-agentid-20261024-c9411f0`, containing the fixed script, verified backup receipt, exclusive-create rollback snapshot and safe apply result. Snapshot and result were copied to the protected off-host directory. Snapshot SHA-256 `7d68d7e204425f4ae248cb9956565943bff5f15ed999e8bda8d996fee8492559`.
- At 05:35:23Z, official suite-token, corp-token, config-ticket and agent-ticket calls all returned HTTP 200 / upstream code 0; both signature tickets were present. Tokens/tickets were neither printed nor persisted. This is **upstream signature verification**, not a captured authenticated `/api/wecom/js-sdk-signature` response from the employee's phone. No diagnostic employee session was fabricated.
- Public health returned `{"status":"ok"}`. Current app and Caddy IDs unchanged; all previously observed MarketClaw and digital-store containers remain healthy with unchanged IDs. No restart, image change, app deploy, proxy/review/license setting change, paid resource or customer message.

### Exact rollback

If this maintenance must be reversed, use the same existing v1.4.23 image and fixed read-only script, existing app network namespace and environment, with the root-only directory mounted at `/maintenance`, `NODE_PATH=/app/node_modules`, and `MARKETCLAW_AGENTID_MAINTENANCE=YUNMUBAO_AGENTID_ONLY`. Invoke `node /maintenance/repair-yunmubao-agentid.cjs rollback`. This restores only the single AgentID to null if the complete post-change authorization fingerprint and related identity state still match. Any reauthorization, credential/identity change or different value stops rollback. Do not perform an unconditional SQL update or overwrite the live database from the dump. This exact rollback was executed successfully against the isolated synthetic database; production rollback is available but was not needed or run.

### Acceptance boundary and release status

On **2026-10-24 (Asia/Shanghai)**, after the request for ChengDaoAo to close the old page and reopen the previously failing customer/history, the owner reported: **“从工作台／客户聊天工具栏进入，客户和历史都能打开。”** This is actual owner-reported WeCom business acceptance through both the workbench and customer-chat toolbar, not a browser simulation. The original customer/history access incident is resolved for the specified employee and enterprise; OWNER_ACCEPTANCE=PASS.

Evidence limits remain explicit: the employee's authenticated `/api/wecom/js-sdk-signature` HTTP response was not separately captured; upstream signature tickets were independently verified, and the actual customer/history flow is confirmed by the owner. Real phone followup saving was not repeated this round. Unchanged CRM history/author/owner/draft protections retain prior local and isolated-production acceptance; no new real-customer writes or customer messages were performed. Tencent review and DataZone remain unverified. This result does not certify every customer, employee or enterprise.

DEPLOY_STATUS=DATA_MAINTENANCE_ONLY; VERSION=v1.4.23; COMMIT=686d8a460a718087cdd92ffa78bf152c1742cb81; HEALTH_STATUS=PASS (post-maintenance observation); ROLLBACK_READY=verified backup plus guarded one-field rollback; SCOPE_AUDIT=exactly one existing field, no unrelated changes; REGRESSION_STATUS=maintenance, upstream signature and owner-confirmed real WeCom customer/history PASS. PR #87 features/security upgrades remain undeployed. The deployment capacity gate still fails (13:33 snapshot: 13,276,676 KiB available, 89% used); no capacity waiver or deployment took place.

The executed maintenance candidate and subsequent evidence archive passed GitHub runs 40066242902, 40066388476 and 40066977508. This final change only records the owner's acceptance and updates the index; no production operation or repeated application build is required.

UNIQUE_GOAL=restore original employee customer entry. DEVIATION_VALUE=0; DEVIATION_STATUS=NONE. GOAL_PROGRESS=COMPLETE for ChengDaoAo's original customer/history access. PROGRESS_DELTA=owner confirms both original WeCom entries now open the customer and history. 已完成=backup/restore, guarded update, independent readback, health checks, temporary restore cleanup and actual owner acceptance. BLOCKER=NONE for this incident; independent app-release capacity/security work remains outside this maintenance closure. NEXT_SINGLE_ACTION=archive this acceptance and stop; no further production change.
