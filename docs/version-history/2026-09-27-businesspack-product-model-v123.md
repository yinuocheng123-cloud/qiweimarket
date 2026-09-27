# MarketClaw BusinessPack Product Model V1.2.3

## Metadata

- Version ID: `BUSINESSPACK_PRODUCT_MODEL_V123`
- Application version: `v1.2.3`
- Date: `2026-09-27`
- Status: `PASS_PRODUCTION_ACCEPTANCE`
- Modules: whole-wood BusinessPack template, enterprise operation configuration, customer advancement stages, sales read-only stages and weapons.
- Baseline commit/tag/release: `v1.2.2` / `ffc2e9707c858316b7394deab6097fa6ea0df2bc`.
- Result commit/PR/release: `339c36c9a913d59cc5a422061dad9b9600f8e3cd` / Draft PR `#61` / tag `v1.2.3`.
- Author: `Codex`.

## Objective

Rename the product concept from sales stages to customer advancement stages, expose the eight required stage fields, and make the distinction between the immutable whole-wood industry template and each tenant-owned enterprise instance explicit. Preserve login, authorization architecture, tenant isolation, the database schema and the existing modules.

## Baseline Before Change

- Production runs `v1.2.2` and has one initialized tenant-owned whole-wood BusinessPack instance containing 6 categories, 8 tags, 7 stages, 12 communication rules and 20 weapons.
- The application already copies the template into tenant-scoped tables atomically and refuses to mix a template into non-empty configuration.
- The seven stage codes and weapon relations already existed. The labels and product-facing field semantics still used the V1.1 sales-stage model.
- Sales could browse authorized weapons but could not read the enterprise advancement-stage model as a separate read-only surface.

## Changes

- Updated the immutable `整木行业 BusinessPack 1.0` template to the seven customer advancement stages: 认识客户、了解需求、认可价值、沟通方案、开始合作、持续合作、长期经营. Existing stable stage codes remain unchanged.
- Reused existing `StageOption` fields without schema change: name=`label`, code=`value`, stage goal=`goal`, customer status description=`description`, key actions=`recommendedActions`, completion criteria=`aiRules`; recommended weapons and next stage are derived from same-tenant relations and order.
- The administrator API now returns industry-template definitions separately from tenant-owned stage instances. Administrator changes mutate only the enterprise instance and cannot alter the application template.
- Administrator UI exposes all eight required fields, immutable post-create stage codes, stage ordering, enable/disable and associated weapons.
- Sales read-only API and workspace expose enabled enterprise advancement stages, their next stage and authorized recommended weapons. Sales still has no operation-configuration write route.
- Recommended analysis materials now include structured weapon fields and the applicable advancement-stage identity.
- Updated static, database and real-browser acceptance for the new product model and separation contract.
- Authentication, role architecture, tenant derivation, WeCom authorization, AI provider chain, database schema, migrations, dependencies and deployment topology were not changed.

## CHANGE_SCOPE

- Product template and instance DTO: `lib/business-pack/whole-wood-v1.ts`, `lib/enterprise-operation-config.ts`.
- Administrator operation configuration: `app/admin/materials/page.tsx`, `app/api/admin/operation-config/route.ts`, `components/admin/operation-config/*`.
- Sales read-only use: `app/api/sales/arsenal/route.ts`, `app/api/sales/analyze/route.ts`, `components/wecom-sales-workspace.tsx`.
- Acceptance and release records: `scripts/enterprise-operation-config-*`, this record and `docs/version-history/INDEX.md`.
- Release gate maintenance: `scripts/scope-guard.js` adds six already-committed shared-host production records to the existing exact-path Nginx documentation exception after the gate exposed its stale whitelist. The forbidden keywords and application-code policy are unchanged.
- Incidental refactor or unrelated development: none.

## DATABASE_CHANGE

- `ADD`: none.
- `MODIFY`: no schema or migration; production acceptance will update only the current enterprise's seven existing stage business rows through the authenticated administrator API so the existing instance adopts the requested V1.2.3 labels and field content.
- `DELETE`: none.
- Migration count remains 21. No migration file was added, edited or scheduled for production execution.
- The production data update is non-destructive, tenant-scoped and reversible from the required pre-deployment database backup or by restoring the previous seven field values.

## Experiments, Tests, and Performance Results

- `npx tsc --noEmit`: PASS.
- Scope guard: PASS with command-local Git safe-directory context; the initial run was blocked only by the local repository ownership check.
- Scope-guard regression: PASS after the exact-path historical-record whitelist repair; forbidden content outside approved paths remains rejected.
- Static operation-config contract: PASS, including template counts, customer-sendable scripts, tenant-bound API, unchanged AI call chain and unchanged WeCom runtime.
- Production build: PASS with Next.js 16.3.3 Webpack. Turbopack rejected the temporary out-of-root dependency junction; the project source and immutable container build inputs were not changed.
- Fresh local PostgreSQL acceptance: PASS. A task-owned synthetic database received the current 21 migrations once, was seeded only under `AUTH_MODE=test`, and was deleted after acceptance. The local PostgreSQL process was stopped afterward.
- Real browser acceptance: PASS for template initialization and idempotency, 6/8/7/12/20 counts, template/instance separation after an enterprise edit, all eight stage fields, category/rule/weapon editing, sales read-only stages and weapons, sales administrator denial, forged-tenant rejection, desktop and 320px layout.
- Database verification: PASS for the seven stable codes, all required persisted stage values, structured weapons and independent-tenant sentinel preservation.
- GitHub source identity: PASS. Branch `codex/enterprise-operation-config-v1`, application commit `339c36c9a913d59cc5a422061dad9b9600f8e3cd` and tag `v1.2.3` were pushed. Draft PR `#61` contains that exact application commit plus later acceptance-only evidence commits and is mergeable; this repository has no configured PR status checks, so the documented local gates are the release evidence.
- Immutable production image: PASS. `marketclaw-v1@sha256:3b550b1812d2091b16a4cdaa403cf1ac4cf75eb144293c09d4934826d35f9d45` carries OCI version `v1.2.3` and the exact source revision. The exported archive SHA-256 is `c1cbfd92b8e317825d1f3fd17932c81eb9239de8674bb61fab194e73caf48a89`.
- Build-path note: the normal Dockerfile dependency-fetch step failed twice on upstream npm `ECONNRESET`/stall and was stopped under the two-failure rule. The official `.next` output was built once locally from the exact commit, then packaged offline with the unchanged Linux runtime dependency layer from v1.2.2. Image identity and local/server health were verified before candidate startup.
- Production preflight and backup: PASS. The production database remained at 21 completed migrations and 0 failed migrations; no migration command was executed. Backup `/opt/marketclaw/backups/businesspack-v123-predeploy/20260927T083554Z` passed manifest hashes and a 34-table restore verification.
- Candidate and cutover: PASS. Candidate port 3242 used a release-specific unused `10.233.123.0/24` Docker subnet after the host default address pools were exhausted; no existing network was deleted or reused. Atomic Nginx evidence is `/opt/marketclaw/nginx-evidence/businesspack-v123/20260927T085654Z-switch-candidate-k4pjSP`.
- Production browser acceptance: PASS with the real administrator and sales identities. The existing tenant's seven stage rows were updated through the authenticated administrator API; counts are 6/8/7/12/20, all eight stage fields are present, industry-template definitions remain unchanged, sales can read stages and recommended weapons, sales configuration writes are denied, and a forged tenant request is rejected.
- Post-cutover health and rollback: PASS. Public health and candidate 3242 return `{"status":"ok"}`; v1.2.2 remains healthy on 3241 as the verified rollback target. Database connections were 11/30 at final observation.

## Success or Failure Analysis

The minimal-change path succeeded because the existing tenant-owned `StageOption` model and same-tenant `ArsenalItem.relatedStageId` relation already represent the required data. Derived fields avoid a migration and preserve weapon links. The template/instance contract is proven by modifying the tenant stage goal in a real browser session and verifying that the separately returned template goal remains unchanged.

## Current Conclusion

V1.2.3 is deployed and has passed production acceptance. The live route points to the exact audited v1.2.3 image on port 3242; v1.2.2 remains available on port 3241 for rollback. No schema migration, login change, permission-architecture change or tenant-isolation change occurred.

## Known Risks and Open Items

- Known risks: the host Docker default address pools are exhausted. V1.2.3 therefore has an explicit release-specific subnet; future candidates must continue to audit host routes and choose non-overlapping topology rather than weakening the network gate.
- Open items: Draft PR `#61` remains unmerged because production authorization did not authorize merging. Lifecycle inventory identifies v1.2.3 (1.42 GB image, 336 MB release directory) as N and v1.2.2 (1.09 GB image) as N-1. The still-running v1.2.1 instance and eight older MarketClaw images plus historical release archives are retirement candidates; excluding N/N-1, the release archives alone represent about 2.3 GiB, while safe Docker-image reclaim cannot be estimated from virtual sizes because layers are shared and several historical instances remain running. No instance, image or official artifact was stopped or deleted without separate cleanup authorization. Incomplete task-created backup directory `/opt/marketclaw/backups/businesspack-v123-predeploy/20260927T083513Z` is also retained pending explicit deletion authorization; the verified backup is the separate `20260927T083554Z` directory.
- Assumptions requiring confirmation: none.

## Rollback Conditions and Procedure

- Roll back if health/build identity fails, any role or tenant boundary differs, customer-stage or recommended-weapon reads fail, or the production data update changes rows outside the intended enterprise and seven stage codes.
- Switch traffic back to verified `v1.2.2`, keep its exact image running, and restore the pre-deployment database backup only if the seven-row business-data update cannot be safely reversed in place.
- No schema rollback is required because this release adds no migration.

## Related Versions

- `ENTERPRISE_OPERATION_CONFIG_V11_WHOLE_WOOD_BUSINESSPACK_V1`
  - 关系：直接产品与回滚基线。
  - 原因：规定了 6/8/7/12/20 初始化、原子复制、销售只读及当前生产 `v1.2.2` 事实。
- `ENTERPRISE_OPERATION_CONFIG_V1`
  - 关系：相同企业配置模型与数据库基础。
  - 原因：确认现有 additive schema、管理员写边界和生产迁移状态，不得重构或重放 migration。
- `PLATFORM_ENTERPRISE_IMPERSONATION_V1`
  - 关系：管理员代管与审计兼容性。
  - 原因：企业配置写操作必须继续使用服务端租户身份并记录既有审计。
- `ADMIN_CONSOLE_V112`
  - 关系：管理后台 UI 兼容性。
  - 原因：要求复用现有后台壳层、路由和设计语言。
- `MAIN_ALIGNED_SALES_WORKSPACE_CANDIDATE_V1`
  - 关系：销售工作区兼容性。
  - 原因：销售推荐和人工发送边界不得因新增阶段读取而改变。
- `CONTENT_SUPPLY_TO_MARKETCLAW_NONPROD_INTEGRATION_V1`
  - 关系：Arsenal 来源资产权限兼容。
  - 原因：来源资产仍只读并沿用人工授权流程。
- `RC13_BUSINESSPACK_FIXTURE_SHAPE_SURGICAL_REPAIR_V1`
  - 关系：BusinessPack 数据形状兼容。
  - 原因：禁止把新模板元数据写入受保护的 `BusinessPack.configJson` 形状。

## Historical Records Actually Read

### Recent Versions

- `ENTERPRISE_OPERATION_CONFIG_V11_WHOLE_WOOD_BUSINESSPACK_V1` — `docs/version-history/2026-09-27-enterprise-operation-config-v11-whole-wood-businesspack-v1.md`: recovered the production baseline, initialization and rollback facts.
- `ENTERPRISE_OPERATION_CONFIG_V1` — `docs/version-history/2026-09-27-enterprise-operation-config-v1.md`: recovered schema, migration and role/tenant boundaries.
- `ENTERPRISE_AI_OPERATIONS_V1` — `docs/version-history/2026-09-27-enterprise-ai-operations-v1.md`: confirmed that AI operation context remains a server-only preparation surface and the provider chain is out of scope.

### Relevant Historical Versions Followed

- `PLATFORM_ENTERPRISE_IMPERSONATION_V1` — `docs/version-history/2026-09-26-platform-enterprise-impersonation-v1.md`: preserved audited, server-derived enterprise writes.
- `ADMIN_CONSOLE_V112` — `docs/version-history/2026-09-15-admin-console-v112.md`: preserved admin shell and interaction language.
- `MAIN_ALIGNED_SALES_WORKSPACE_CANDIDATE_V1` — `docs/version-history/2026-09-07-main-aligned-sales-workspace-candidate-v1.md`: preserved sales workflow and manual-send boundaries.
- `CONTENT_SUPPLY_TO_MARKETCLAW_NONPROD_INTEGRATION_V1` — `docs/version-history/2026-09-03-content-supply-arsenal-nonprod-integration-v1.md`: preserved source-asset read-only authorization.
- `RC13_BUSINESSPACK_FIXTURE_SHAPE_SURGICAL_REPAIR_V1` — `docs/version-history/2026-09-02-rc13-businesspack-fixture-shape-surgical-repair-v1.md`: preserved BusinessPack JSON compatibility.

## Historical Context Impact on Decisions

- V1.2.2 already copies immutable template constants to enterprise rows, so this release exposes the separation rather than adding a second template datastore.
- The V1.2.1 operation schema already has all persistent stage fields and same-tenant weapon relations, so no migration or database redesign is justified.
- Platform impersonation and tenant history require every read/write filter to continue deriving `enterpriseId` on the server; client tenant identifiers remain rejected.
- Sales and content-supply history require recommendation display to respect existing published/source authorization and never add a sales mutation route.
- The BusinessPack shape repair forbids using `BusinessPack.configJson` as an ungoverned template-instance marker.

## Evidence

- Local command output in this task: type check, scope guard, static acceptance, production build, 21-migration fresh database, fixture verification and real browser acceptance.
- Production evidence: `docs/acceptance/v123-production-customer-stages.png`, `docs/acceptance/v123-production-sales-stages.png`, verified backup `/opt/marketclaw/backups/businesspack-v123-predeploy/20260927T083554Z`, and atomic cutover evidence `/opt/marketclaw/nginx-evidence/businesspack-v123/20260927T085654Z-switch-candidate-k4pjSP`.
- Final release fields: `DEPLOY_STATUS=PASS`, `HEALTH_STATUS=PASS`, `ROLLBACK_READY=YES`, `SCOPE_AUDIT=PASS`, `REGRESSION_STATUS=PASS`, `BLOCKER=NONE`.

## Index Update

- `docs/version-history/INDEX.md` updated: `true`.
