# ENTERPRISE_KNOWLEDGE_ASSETS_V1

- Date: 2026-09-27
- Status: LOCAL_BUILD_BROWSER_DATABASE_AND_SCOPE_PASS_PENDING_GITHUB_AND_RELEASE
- Modules: enterprise knowledge home, knowledge categories, source-document management, additive `KnowledgeSource` metadata, administrator navigation and targeted acceptance
- Source baseline: `2c5a0d1a165882223c2277d1607debd66796ad76`
- Production baseline at start: `v1.1.9` / `6ff6de803f0c8fd2a2d354829ea3d02dcc72fbc8`

## Objective and fixed scope

Unify enterprise knowledge, uploaded source material and the old administrator label “销售资料” into one clear enterprise knowledge-asset experience. The existing tenant-scoped upload, deterministic retrieval and citations remain the runtime authority. This version does not change WeCom OAuth, authorization, interface licensing, toolbar entries, customer identification, AI providers/models/call chain, advisor logic, Arsenal ranking, follow-up records or CRM behavior.

## Read-only inventory before implementation

- `KnowledgeSource` is the only uploaded enterprise-knowledge model. It stores normalized UTF-8 text inline, SHA-256 identity, source name/type/size and tenant/project binding. Retrieval ranks paragraphs by deterministic Chinese/keyword fragments and returns at most three citations.
- The old “销售资料” administrator page is not an independent sales-document table. It aggregates `ArsenalItem`, `ReplyPhrase`, `StageOption` and `ActionOption`; Arsenal and phrases are still consumed by the sales/BusinessPack flow and remain intact.
- Read-only production totals at the start: `KnowledgeSource=3`; `ArsenalItem=0`; `ReplyPhrase=0`; `StageOption=0`; `ActionOption=0`. No tenant names or record contents were read.
- Therefore no sales-data migration is required. Existing three knowledge records require only additive defaults and must remain unchanged.

## Implementation

- Added seven flat categories: product, craft, sales material, customer case, FAQ/objection handling, enterprise rule and other.
- Replaced the upload-first knowledge page with a management home: total searchable knowledge, source count, latest update, categories, source-aware knowledge list, “新增知识” and “资料管理”.
- Moved the existing TXT/Markdown/pasted-text upload form to `/admin/knowledge/new`; kept UTF-8, 256KB, duplicate rejection and tenant derivation.
- Added `/admin/knowledge/documents` for view, category change, enable/disable and soft deletion. Soft-deleted/disabled sources no longer participate in retrieval; records are retained.
- Renamed the old navigation/page from “销售资料” to “销售配置”, preserving Arsenal, phrase, stage and action APIs and behavior. “销售资料” now exists as a knowledge category.
- Added only `category`, `createdByName`, `updatedAt` and a tenant/category/lifecycle index to `KnowledgeSource`. The migration contains no `DROP`, destructive update, data transformation or existing-row deletion. Existing rows default to `category=other`, retain original content/hash/tenant/created time, and show “历史导入” when no uploader name exists.
- Platform impersonation continues to use the same admin pages and server-derived tenant. Knowledge create/update/soft-delete operations retain the platform actor/tenant/session audit source.

## Verification

- TypeScript: PASS.
- Prisma schema and all 19 migrations on a disposable PostgreSQL 16 database: PASS.
- Production build: PASS with Next Webpack mode; Turbopack was not used because the isolated worktree reused dependencies through a Windows junction outside the project root.
- Knowledge asset contract, category normalization, additive migration and scope assertions: PASS.
- Existing knowledge MVP unit flow: upload, retrieval, citation, duplicate rejection and tenant A/B isolation PASS.
- Real PostgreSQL knowledge flow: insert, retrieval, citation and tenant isolation PASS.
- Browser flow: knowledge home, no homepage upload form, category/source management, Markdown upload, advisor retrieval, source-grounded reply and citation display PASS.
- Desktop and 320px knowledge pages: no page-level horizontal overflow; primary controls remain available.
- Authentication boundary: enterprise administrator PASS; sales denied from admin PASS.
- Platform impersonation real browser/database acceptance: A and B read/write, cross-tenant denial, exit, ended-session replay denial, audit source and 320px banner PASS.
- Multi-tenant and database attack suites: cross-tenant customer/record/Arsenal/phrase mutations rejected; zero residue.
- Existing sales regression exercised by the browser knowledge flow and current sales workspace; no AI call-chain source was modified.
- Temporary local Next server, dependency junction and PostgreSQL QA container were stopped/removed after verification.

## Risk, rollback and release state

Risk is low-to-moderate because the UI is reorganized and one additive migration is introduced, while retrieval/citation and tenant predicates remain unchanged. Before production migration, create and verify a database backup and record the three-row knowledge count. After migration, require the same row count and unchanged content hashes. Application rollback remains compatible because the new columns/index are additive; retain them rather than dropping them.

GitHub push, production backup/migration/deployment and production smoke tests are pending at this record revision. No production change has occurred from this version yet.

## Related Versions and history actually read

- `WECOM_SMART_REPLY_OAUTH_V1`
  - Relationship: latest production and frozen WeCom baseline.
  - Impact: no WeCom/OAuth/toolbar/license file or behavior may change.
- `PLATFORM_ENTERPRISE_IMPERSONATION_V1`
  - Relationship: selected-tenant administrator reuse and audit source.
  - Impact: reuse the same `/admin` shell, server-derived tenant and platform audit context for knowledge operations.
- `PLATFORM_WECOM_TOOLBAR_ACCESS_V1`
  - Relationship: immediate platform navigation predecessor.
  - Impact: preserve current platform/tenant separation and existing toolbar page.
- `ENTERPRISE_KNOWLEDGE_MVP_V1`
  - Relationship: existing upload, retrieval and citation implementation.
  - Impact: preserve TXT/Markdown, UTF-8, 256KB, SHA-256 duplicate rejection, paragraph retrieval and citations.
- `ADMIN_CONSOLE_V112`
  - Relationship: existing administrator shell and original knowledge/sales-material pages.
  - Impact: retain the design system, server-derived identity and existing page reuse rather than build another backend.
- `MAIN_ALIGNED_SALES_WORKSPACE_CANDIDATE_V1`
  - Relationship: sales and BusinessPack runtime consuming Arsenal and knowledge evidence.
  - Impact: keep manual-send, customer context and BusinessPack behavior unchanged.
- `CONTENT_SUPPLY_TO_MARKETCLAW_NONPROD_INTEGRATION_V1`
  - Relationship: Arsenal lifecycle and source-asset safety.
  - Impact: do not migrate, delete or reinterpret Arsenal records as uploaded knowledge sources.

