# ENTERPRISE_AI_OPERATIONS_V1

- Date: 2026-09-27
- Status: PRODUCTION_DEPLOYED_AND_ACCEPTED
- Modules: administrator AI service status, provider usage ledger, member/feature summaries, recent calls, server-side pricing snapshot
- Source baseline: `8631e97527a841e5c4684150bd49ea15d0fd1db0`
- Production baseline at start: `v1.1.9` / `6ff6de803f0c8fd2a2d354829ea3d02dcc72fbc8`
- Production release: `v1.2.0` / `234bf40dc85c5f0ddb8c9b42959439a08c16a279`
- Production image digest: `sha256:65919bc471592837c7e4ac70a306fefc420bd432db79a57e471e54814d2ed233`

## Objective and fixed scope

Add one administrator area, “AI运营”, with only two tabs: AI service and usage/cost. Record every real call made through the current Volcengine Ark production adapter from this release onward. Preserve the existing provider, model, reasoning runtime, sales behavior, authentication, tenancy and WeCom code.

## Implementation

- Added an additive `AiUsageEvent` table. It stores the server-derived enterprise, member snapshot, role, feature, provider/model, provider-returned Token counts, latency, status, knowledge usage, operation source and actual operator.
- Token fields remain NULL with `tokenStatus=UNAVAILABLE` when the provider does not return usage. The UI renders `--`; it never invents zero or estimates Tokens from characters.
- Instrumented the existing Volcengine Ark adapter after each actual structured/text invocation. Sales routes establish an async server-side actor context; knowledge citation count is attached before the provider call.
- Added a replaceable server-side pricing snapshot for `doubao-seed-2-0-lite-260215`. It supports the official 0–32k, 32–128k and 128–256k input tiers, stores the selected input/output price and estimated CNY cost on each event, and never recalculates historical records.
- Pricing was verified on 2026-09-27 against the official Volcengine pricing page: `https://www.volcengine.com/docs/84458/1585097`. The current production model ID was cross-checked against the official model list.
- Added tenant-derived admin APIs for status and usage. No API accepts a client-selected tenant ID. API keys remain server-only; the response contains only `apiConfigured` and the text “已配置（仅服务端保存）”.
- Added `/admin/ai` to the existing administrator shell. Platform impersonation reuses the same selected-tenant context. Sales users remain denied.
- The usage page supports today, recent seven days and current month; enterprise, member and feature aggregates; and the latest 20 calls without prompt/customer text.

## Verification

- TypeScript and Prisma schema validation: PASS.
- Production Next build (Webpack) and existing Dockerfile build (Turbopack): PASS.
- All 20 migrations from an empty PostgreSQL 16 database: PASS.
- PostgreSQL AI ledger acceptance: available Token/cost snapshot, unavailable Token NULLs, platform impersonation attribution and A/B tenant filter PASS.
- AI operations contract: official tier selection, exact cost arithmetic, one ledger event per provider invocation, no secret response and additive migration PASS.
- Existing knowledge asset/MVP, production-provider contract, fast-sales and platform-impersonation unit regressions: PASS.
- Required-auth browser acceptance with real Next/Prisma containers: desktop, 320px, both tabs, current provider/model, summary/recent rows, no page overflow and sales denial PASS.
- Existing knowledge PostgreSQL/browser, platform impersonation browser/database, auth and tenant attack evidence from `8631e97` remains valid because those implementations are unchanged; the new table was additionally tested with a real A/B PostgreSQL query.

## Risk and rollback

The migration creates one table, three indexes and one restrictive enterprise foreign key. It contains no DROP, rename, destructive update, backfill or existing-row mutation. Application rollback is compatible while retaining the additive table.

## Production release and acceptance

- A fresh pre-deployment database/storage/configuration backup was created at `/opt/marketclaw/backups/knowledge-ai-predeploy-20260926T172813Z`; its manifest SHA-256 is `cf30efc2c733c49c469f7bb8ae2a820a9a2525a80e2eebf0f24043051e0d9e42`. A temporary restore verified 30 tables, five enterprises, seven users and all three existing knowledge records.
- Both additive migrations deployed successfully. Production now reports 20 completed migrations. Active knowledge remained 3 before and after deployment; no existing knowledge row was deleted or overwritten.
- Candidate application and Caddy were healthy with zero restarts before the existing Nginx upstream atomically moved from port 3238 to 3239. The prior `v1.1.9` instance remains healthy on port 3238 as the application rollback target; the pre-switch upstream file is retained under `/opt/marketclaw/nginx-evidence/knowledge-ai-v120-20260926T174932Z`.
- Public health, authenticated build identity, enterprise administrator AI/knowledge pages, sales business access plus AI-admin denial, platform page/API, invalid-session denial and A/B tenant isolation passed through `https://market.zhengmu.cn`.
- One production acceptance knowledge item was uploaded as `sales_material`, retrieved and cited by one real Ark call, then soft-deleted. Active knowledge returned to 3. No test knowledge remains active.
- The real call produced one immutable usage event with 589 input Tokens, 127 output Tokens and 716 total Tokens. Provider/model, enterprise/member attribution, knowledge usage (`true`, count 1), enterprise/member/feature summaries and recent-call presence all matched. Stored cost `CNY 0.00081060` matched the release price snapshot exactly.
- The status/usage responses and acceptance outputs contained no complete API key. WeCom code, authorization and license configuration were unchanged.
- Post-release asset inventory retained the current `v1.2.0` image (1.08 GB), the healthy `v1.1.9` rollback image (1.43 GB), the fresh backup and the pre-switch upstream snapshot. Six older tagged application images remain referenced by 26 historical running containers; they are candidates for a separately authorized dependency/retirement review, not this release. No historical asset was deleted and immediately reclaimable authorized space is 0.

## Related Versions and history actually read

- `ENTERPRISE_KNOWLEDGE_ASSETS_V1`
  - Relationship: immediate source candidate and knowledge retrieval/citation authority.
  - Impact: preserve its additive migration, three production records and all local acceptance evidence.
- `V113_PRODUCTION_RELEASE`
  - Relationship: current provider/model/runtime and established Docker/Compose production path.
  - Impact: keep Volcengine Ark, `doubao-seed-2-0-lite-260215`, V3 and the existing deployment topology.
- `PLATFORM_ENTERPRISE_IMPERSONATION_V1`
  - Relationship: selected-tenant administrator identity authority.
  - Impact: derive AI reads from the server session and preserve platform actor attribution without creating an enterprise member.
- `ADMIN_CONSOLE_V112`
  - Relationship: existing administrator shell and visual system.
  - Impact: add one navigation entry and reuse the same responsive table/card patterns.
- `WECOM_SMART_REPLY_OAUTH_V1`
  - Relationship: current production WeCom baseline.
  - Impact: no WeCom source, authorization, toolbar or license configuration changes.
