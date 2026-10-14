// Versioned Draft scope. These are reviewed paths, not a list generated from git diff.
const assert = require('node:assert/strict');
const VERSION = 'v1.1.3-p0-test';
const BASELINE = '612403ce36784db758926ba2d80d080e603f65fa';
const APPLICATION = 'fbe7e719d35d71ce889c66af5a6883185f53b3c1';
// Each group states why its exact files belong to this delivery. No directory grants.
const GROUPS = {
  'Four internal pages, shared customer context and server-authorized Sales APIs': [
    'app/api/sales/analyze/route.ts', 'app/api/sales/context/route.ts', 'app/api/sales/followups/route.ts',
    'app/wecom-sidebar/action-log/page.tsx', 'app/wecom-sidebar/advisor/page.tsx',
    'app/wecom-sidebar/arsenal/page.tsx', 'app/wecom-sidebar/customer-sandbox/page.tsx',
    'app/wecom-sidebar/reply/page.tsx', 'components/wecom-sales-page.tsx',
    'components/wecom-sales-workspace.module.css', 'components/wecom-sales-workspace.tsx',
    'lib/battle-store.ts', 'lib/sales/api-error.ts', 'lib/sales/context-diagnostics.ts',
    'lib/sales/conversation.ts', 'lib/sales/customer-context.ts', 'lib/sales/followup-store.ts',
    'lib/sales/request.ts', 'lib/sales/wecom-context-client.ts'
  ],
  'Trusted SDK signature, scoped member onboarding and cancellation/session race fixes': [
    'app/api/wecom/js-sdk-signature/route.ts', 'app/api/wecom/oauth/callback/route.ts',
    'lib/wecom/authorization-service.ts', 'lib/wecom/employee-onboarding.ts', 'lib/wecom/provider-client.ts'
  ],
  'Only the reviewed customer-origin and followup-draft schema increments': [
    'prisma/schema.prisma', 'prisma/migrations/20260923110000_sales_followup_drafts/migration.sql',
    'prisma/migrations/20260923140000_wecom_customer_origin/migration.sql'
  ],
  'Local isolated delivery entry, existing Compose integration and targeted tests': [
    'deployment/ISOLATED_ENTRY.md', 'deployment/isolated-entry.example.json',
    'scripts/deploy-isolated.js', 'scripts/deploy-isolated.test.js', 'scripts/isolated-artifact-acceptance.js'
  ],
  'Existing shared-host deployment stages, role/page probes and exact dependency declarations': [
    'deployment/shared-host/scripts/deploy.sh', 'deployment/shared-host/scripts/deploy-one-click.sh',
    'deployment/shared-host/scripts/verify.sh', 'deployment/shared-host/tests/deploy-one-click.test.js',
    'deployment/shared-host/tools/runtime-dependency-lock.js', 'deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties'
  ],
  'P0 test commands and existing CI integration; version-bound scope dispatch': [
    'package.json', '.github/workflows/v1-ci.yml', '.github/workflows/v1-release-gate.yml',
    'scripts/rc8-shared-host-gate.js', 'scripts/wecom-p0-release-scope.js',
    'scripts/wecom-p0-release-scope.test.js', 'scripts/security-patch-contract.test.js'
  ],
  'Acceptance for context, signatures, onboarding, tenant boundaries and existing auth contracts': [
    'scripts/auth-mode-acceptance.js', 'scripts/customer-context-acceptance.js',
    'scripts/rc11-api-state-tenant-contract-acceptance.js', 'scripts/wecom-onboarding-database.js',
    'scripts/wecom-sales-context-browser.js', 'scripts/wecom-sales-context-database.js',
    'scripts/wecom-sales-diagnostics.test.js', 'scripts/wecom-sales-p0-browser.js',
    'scripts/wecom-sales-p0-context.test.js', 'scripts/wecom-sales-p0-database.js',
    'scripts/wecom-sales-p0-faults.test.js', 'scripts/wecom-sales-p0-provider.test.js',
    'scripts/wecom-sales-p0-signature.test.js', 'scripts/wecom-sales-p0-unit.test.js',
    'scripts/wecom-sales-sdk-client.test.js', 'scripts/wecom-third-party-acceptance.js'
  ],
  'Existing redacted local evidence, screenshots, capability probe and the same status records': [
    'docs/acceptance/20260923-context-matched-local.png', 'docs/acceptance/20260923-context-new-local.png',
    'docs/acceptance/20260923-delivery-gitleaks.json', 'docs/acceptance/20260923-isolated-delivery-results.json',
    'docs/acceptance/20260923-native-capability-live.jsonl', 'docs/acceptance/20260923-native-capability-readonly.cjs',
    'docs/acceptance/20260923-p0-changes-gitleaks.json', 'docs/acceptance/20260923-p0-ci-core.json',
    'docs/acceptance/20260923-p0-ci-database.json', 'docs/acceptance/20260923-p0-ci-provider.json',
    'docs/acceptance/20260923-p0-customer-context-baseline.txt', 'docs/acceptance/20260923-p0-npm-audit.json',
    'docs/acceptance/20260923-sales-p0-desktop.png', 'docs/acceptance/20260923-sales-p0-mobile.png',
    'docs/acceptance/20260923-wecom-sales-p0-results.json', 'docs/acceptance/REAL_WECOM_ACCEPTANCE.md',
    'docs/version-history/2026-09-21-v113-production-release.md',
    'docs/version-history/2026-09-23-wecom-sales-p0.md', 'docs/version-history/INDEX.md'
  ]
};
const FILES = Object.values(GROUPS).flat().sort();
// Final application is the owner-approved four-function UI plus the locally accepted
// identity-entry patch. Keep the older test profile and its negatives unchanged.
const FINAL_VERSION = 'v1.1.4';
const FINAL_APPLICATION = 'f12ff2cfd8c61963d69c1334ea13b6e2210f525a';
const FINAL_IDENTITY_FILES = [
  '.gitleaksignore', 'deployment/shared-host/compose.yml',
  'docs/operations/MARKETCLAW_V1_RELEASE_STANDARD.md',
  'scripts/scope-guard.js',
  'app/login/page.tsx', 'app/page.tsx', 'app/platform/layout.tsx',
  'lib/auth/login-target.ts', 'lib/auth/workspace-page-identity.ts',
  'scripts/identity-entry.test.js', 'docs/version-history/2026-09-24-identity-entry-routing.md',
  'docs/version-history/2026-09-24-four-function-release-closeout.md'
];
const FINAL_FILES = [...FILES, ...FINAL_IDENTITY_FILES].sort();
// This patch is compared to the actual production release, not the historical P0.
// Runtime is frozen at the commit that passed independent real-browser acceptance.
const RESET_VERSION = 'v1.4.6';
const RESET_BASELINE = '7dd942af7a26a8b92b8139750a0e0767169daa46';
const RESET_APPLICATION = '18688303d4278ae5fa225ded2eb39794ef50f584';
const RESET_FILES = [
  'package.json', 'package-lock.json',
  '.github/workflows/v1-release-gate.yml',
  'deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties',
  'deployment/shared-host/tools/runtime-dependency-lock.js',
  'app/admin/admin.css', 'app/platform/accounts/page.tsx',
  'components/admin/temporary-credential-fields.tsx',
  'docs/acceptance/20261010-platform-reset-dialog-browser.json',
  'docs/acceptance/20261010-platform-reset-dialog-success.png',
  'docs/version-history/2026-10-10-account-password-management-v1.md',
  'docs/version-history/INDEX.md',
  'scripts/pilot-multi-user-acceptance.js',
  'scripts/identity-entry.test.js',
  'scripts/customer-context-acceptance.js',
  'scripts/rc11-api-state-tenant-contract-acceptance.js',
  'scripts/platform-reset-dialog-browser.js', 'scripts/platform-reset-dialog-test.js',
  'scripts/scope-guard.js', 'scripts/scope-guard-regression.js',
  'scripts/security-patch-contract.test.js',
  'scripts/wecom-p0-release-scope.js', 'scripts/wecom-p0-release-scope.test.js'
].sort();
const TOOLBAR_VERSION = 'v1.4.7';
const TOOLBAR_BASELINE = '3792ea947e083a3b1722e5630903e81a89ffacda';
const TOOLBAR_APPLICATION = '0a01922548323064f42223d622df15d08f81bf5f';
const TOOLBAR_FILES = [
  '.github/workflows/v1-release-gate.yml',
  'app/admin/wecom-toolbar/page.tsx',
  'components/admin/wecom-toolbar-configuration.tsx',
  'docs/version-history/2026-10-10-wecom-toolbar-links-v147.md',
  'docs/version-history/INDEX.md',
  'lib/wecom-toolbar-configuration.ts',
  'marketclaw_master.md',
  'scripts/wecom-p0-release-scope.js',
  'scripts/wecom-p0-release-scope.test.js',
  'scripts/wecom-toolbar-configuration.browser.js',
  'scripts/wecom-toolbar-configuration.test.js'
].sort();
const OAUTH_TOOLBAR_VERSION = 'v1.4.8';
const OAUTH_TOOLBAR_BASELINE = '3792ea947e083a3b1722e5630903e81a89ffacda';
const OAUTH_TOOLBAR_APPLICATION = '835d1b37d3624542b418bf64556988e9ee1d719f';
const OAUTH_TOOLBAR_FILES = [
  '.github/workflows/v1-release-gate.yml',
  'app/admin/wecom-toolbar/page.tsx',
  'app/api/wecom/oauth/callback/route.ts',
  'app/api/wecom/oauth/start/route.ts',
  'app/wecom/page.tsx',
  'app/wecom/status/page.tsx',
  'components/admin/wecom-toolbar-configuration.tsx',
  'docs/version-history/2026-10-10-wecom-toolbar-links-v147.md',
  'docs/version-history/2026-10-10-wecom-toolbar-oauth-v148.md',
  'docs/version-history/INDEX.md',
  'lib/wecom-toolbar-configuration.ts',
  'lib/wecom/browser-state.ts',
  'lib/wecom/oauth-entry.ts',
  'marketclaw_master.md',
  'proxy.ts',
  'scripts/identity-entry.test.js',
  'scripts/wecom-onboarding-database.js',
  'scripts/wecom-p0-release-scope.js',
  'scripts/wecom-p0-release-scope.test.js',
  'scripts/wecom-real-entry-routing.test.js',
  'scripts/wecom-third-party-acceptance.js',
  'scripts/wecom-toolbar-configuration.browser.js',
  'scripts/wecom-toolbar-configuration.test.js'
].sort();
const ENTRY_RECOVERY_VERSION = 'v1.4.9';
const ENTRY_RECOVERY_BASELINE = '3c3d3cdd2604ce6c1bd0ba2d79c0f2aed8f2307e';
const ENTRY_RECOVERY_APPLICATION = 'a1d4a16c716b66103abf653f1379e34722af1b5d';
const ENTRY_RECOVERY_FILES = [
  '.github/workflows/v1-release-gate.yml',
  'app/wecom/status/page.tsx', 'components/wecom-sales-page.tsx',
  'docs/acceptance/20261010-v148-production-results.json',
  'docs/version-history/2026-10-10-wecom-toolbar-oauth-v148.md',
  'docs/version-history/2026-10-10-wecom-entry-recovery-v149.md',
  'docs/version-history/INDEX.md', 'marketclaw_master.md',
  'lib/auth/workspace-page-identity.ts', 'proxy.ts',
  'scripts/identity-entry.test.js', 'scripts/wecom-real-entry-routing.test.js',
  'scripts/wecom-entry-recovery.test.js', 'scripts/wecom-entry-recovery.browser.js',
  'scripts/wecom-p0-release-scope.js', 'scripts/wecom-p0-release-scope.test.js'
].sort();
const DATAZONE_V1410_VERSION = 'v1.4.10';
const DATAZONE_V1410_BASELINE = '744286183ce8d669a6b98e559c8923dd75fa1f56';
const DATAZONE_V1410_APPLICATION = 'fdc0d490d54aca0acabe5eb0035a341734fe6ff4';
const DATAZONE_V1410_FILES = [
  '.github/workflows/v1-release-gate.yml',
  'app/api/sales/current-conversation-reply/send/route.ts',
  'components/smart-reply-panel.tsx',
  'components/wecom-sales-workspace.tsx',
  'deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties',
  'deployment/shared-host/scripts/release-formal-slot.sh',
  'deployment/shared-host/tools/runtime-dependency-lock.js',
  'docs/operations/MARKETCLAW_V1_RELEASE_STANDARD.md',
  'docs/version-history/2026-10-10-mobile-conversation-audit-v1.md',
  'docs/version-history/2026-10-10-wecom-conversation-v1410-phase1.md',
  'docs/version-history/2026-10-10-wecom-entry-recovery-v149.md',
  'docs/version-history/2026-10-11-marketclaw-v1410-production-release.md',
  'docs/version-history/2026-10-11-wecom-datazone-v1410-closure.md',
  'docs/version-history/INDEX.md',
  'integrations/wecom-datazone/Dockerfile',
  'integrations/wecom-datazone/README.md',
  'integrations/wecom-datazone/artifacts/marketclaw-datazone-program-v1.4.10-review.tar.manifest.json',
  'integrations/wecom-datazone/build-artifact.ps1',
  'integrations/wecom-datazone/config/model-prompt.md',
  'integrations/wecom-datazone/config/program-config.json',
  'integrations/wecom-datazone/requirements.lock',
  'integrations/wecom-datazone/src/core.py',
  'integrations/wecom-datazone/src/program.py',
  'integrations/wecom-datazone/tests/test_core.py',
  'integrations/wecom-datazone/tests/test_event_retention.py',
  'lib/sales/current-conversation-reply.ts',
  'lib/sales/wecom-context-client.ts',
  'lib/smart-reply.ts',
  'lib/wecom/datazone-client.ts',
  'lib/wecom/datazone-notification.ts',
  'marketclaw_master.md',
  'prisma/migrations/20261011000100_datazone_conversation_scope/migration.sql',
  'prisma/migrations/20261011000100_datazone_conversation_scope/rollback.sql',
  'prisma/schema.prisma',
  'scripts/current-conversation-p0.test.js',
  'scripts/datazone-database-isolation.js',
  'scripts/datazone-protocol.test.js',
  'scripts/release-production-smoke.cjs',
  'scripts/release-production.ps1',
  'scripts/release-production.test.js',
  'scripts/smart-reply-v131-acceptance.js',
  'scripts/wecom-p0-release-scope.js',
  'scripts/wecom-p0-release-scope.test.js',
  'scripts/wecom-sales-p0-faults.test.js',
  'scripts/wecom-sales-sdk-client.test.js'
].sort();
const MOBILE_V1411_VERSION = 'v1.4.11';
const MOBILE_V1411_APPLICATION = 'fae0af26af260a99b111fd620ed4e471dec11159';
const MOBILE_V1411_FILES = [...DATAZONE_V1410_FILES,
  'components/customer-operations/customer-manual-followup-form.tsx',
  'components/wecom-sales-workspace.module.css',
  'docs/acceptance/v1410-mobile-layout.cjs',
  'docs/acceptance/v1410-mobile-layout/after-advisor.png',
  'docs/acceptance/v1410-mobile-layout/after-arsenal.png',
  'docs/acceptance/v1410-mobile-layout/after-disconnected.png',
  'docs/acceptance/v1410-mobile-layout/after-followup.png',
  'docs/acceptance/v1410-mobile-layout/after-reply.png',
  'docs/acceptance/v1410-mobile-layout/before-advisor.png',
  'docs/acceptance/v1410-mobile-layout/before-arsenal.png',
  'docs/acceptance/v1410-mobile-layout/before-followup.png',
  'docs/acceptance/v1410-mobile-layout/before-reply.png',
  'docs/acceptance/v1410-mobile-layout/comparison.html',
  'docs/acceptance/v1410-mobile-layout/results.json',
  'docs/version-history/2026-10-11-marketclaw-v1411-mobile-release.md'
].sort();
const MOBILE_V1412_FILES = [...MOBILE_V1411_FILES,
  'AGENTS.md',
  'docs/acceptance/v1410-mobile-layout/after-reply-three-levels.jpg',
  'docs/acceptance/v1411-local-operations-saved.jpg',
  'docs/version-history/2026-10-11-mobile-reply-levels-restored.md',
  'docs/version-history/2026-10-11-marketclaw-v1412-release.md'
].sort();
function profileForVersion(version) {
  if (version === 'v1.4.18') return { version, baseline: 'd32201696066a2ffba7e26a86079f0f76ce8344c', application: '573fee70351d84777389b9817694174e4a5b2179', files: [
    '.gitleaksignore',
    '.github/workflows/v1-ci.yml',
    '.github/workflows/v1-release-gate.yml',
    'app/api/admin/wecom/connect/route.ts',
    'app/api/wecom/install/callback/route.ts',
    'app/api/wecom/install/route.ts',
    'docs/version-history/2026-10-14-test-authorization-contract-fix.md',
    'docs/version-history/2026-10-14-test-reauthorization-candidate.md',
    'docs/version-history/INDEX.md',
    'lib/wecom/authorization-service.ts',
    'lib/wecom/browser-state.ts',
    'lib/wecom/provider-client.ts',
    'lib/wecom/tenant-binding-intent.ts',
    'scripts/wecom-p0-release-scope.js',
    'scripts/wecom-p0-release-scope.test.js',
    'scripts/wecom-test-reauthorization.test.js',
    'scripts/wecom-third-party-acceptance.js'
  ].sort() };
  if (version === 'v1.4.17') return { version, baseline: '0dc88fdfaf9acccd97ccefa47418a51d2fbc5fa7', application: '4d56b251de0cb3bf28304591ee1a8cd2e091340e', files: [
  ".github/workflows/v1-ci.yml",
  ".github/workflows/v1-release-gate.yml",
  "docs/version-history/2026-10-14-datazone-runtime-v1417.md",
  "docs/version-history/INDEX.md",
  "lib/sales/current-conversation-reply.ts",
  "lib/wecom/datazone-client.ts",
  "lib/wecom/datazone-knowledge.ts",
  "scripts/current-conversation-p0.test.js",
  "scripts/datazone-protocol.test.js",
  "scripts/datazone-runtime-revision.test.js",
  "scripts/wecom-p0-release-scope.js",
  "scripts/wecom-p0-release-scope.test.js"
] };
  if (version === 'v1.4.16') return { version, baseline: 'b166bf4428b93c7ecc978d1554c2f8c3910e4696', application: '85a6e03c93feacfce399b0192277625d294e1ae7', files: [
    ".github/workflows/v1-ci.yml",
    ".github/workflows/v1-release-gate.yml",
    "components/smart-reply-panel.tsx",
    "components/wecom-sales-workspace.tsx",
    "docs/acceptance/2026-10-13-manual-reply-real-ark.cjs",
    "docs/acceptance/2026-10-13-manual-reply-real-ark.json",
    "docs/version-history/2026-10-13-manual-wecom-reply.md",
    "docs/version-history/INDEX.md",
    "scripts/current-conversation-p0.test.js",
    "scripts/manual-wecom-reply.test.js",
    "scripts/wecom-p0-release-scope.js",
    "scripts/wecom-p0-release-scope.test.js"
].sort() };
  if (version === 'v1.4.15') return { version, baseline: 'c23548013c7e976440a9d3fe9e4c5870ca025399', application: 'fce1f2e0dadd0addc9ce7477437a425d399400e9', files: [
    ".github/workflows/v1-release-gate.yml",
    "app/api/sales/analyze/route.ts",
    "docs/version-history/2026-10-12-marketclaw-v1414-release.md",
    "docs/version-history/2026-10-12-marketclaw-v1415-release.md",
    "docs/version-history/2026-10-12-reply-page-fallback-fix.md",
    "docs/version-history/INDEX.md",
    "lib/ai/fast-sales-runtime.ts",
    "lib/battle-store.ts",
    "lib/knowledge/knowledge-mvp.ts",
    "scripts/fast-sales-compound-question.test.js",
    "scripts/knowledge-faq-retrieval.test.js",
    "scripts/smart-reply-v131-acceptance.js",
    "scripts/wecom-p0-release-scope.js",
    "scripts/wecom-p0-release-scope.test.js",
    "scripts/wecom-sales-p0-faults.test.js"
].sort() };
  if (version === 'v1.4.14') return { version, baseline: 'c23548013c7e976440a9d3fe9e4c5870ca025399', application: '243ae9a75ed7ac14f30b5f16b164722010d46f52', files: [
    ".github/workflows/v1-release-gate.yml",
    "app/api/sales/analyze/route.ts",
    "docs/version-history/2026-10-12-marketclaw-v1414-release.md",
    "docs/version-history/2026-10-12-reply-page-fallback-fix.md",
    "docs/version-history/INDEX.md",
    "lib/ai/fast-sales-runtime.ts",
    "lib/battle-store.ts",
    "lib/knowledge/knowledge-mvp.ts",
    "scripts/fast-sales-compound-question.test.js",
    "scripts/knowledge-faq-retrieval.test.js",
    "scripts/smart-reply-v131-acceptance.js",
    "scripts/wecom-p0-release-scope.js",
    "scripts/wecom-p0-release-scope.test.js",
    "scripts/wecom-sales-p0-faults.test.js"
].sort() };
  if (version === 'v1.4.13') return { version, baseline: '3a40f1fdc461834fd6419afd6792b2cb7192678b', application: '4cf938fa20d6154bc8d864b005fcfb71a5cf94c1', files: [
    '.github/workflows/v1-release-gate.yml', 'deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties',
    'deployment/shared-host/scripts/release-formal-slot.sh', 'docs/version-history/2026-10-12-marketclaw-v1413-release.json',
    'lib/ai/fast-sales-runtime.ts', 'lib/battle-store.ts', 'lib/knowledge/knowledge-mvp.ts',
    'scripts/knowledge-faq-model-input.test.js', 'scripts/knowledge-faq-retrieval.test.js', 'scripts/knowledge-mvp-acceptance.js',
    'scripts/release-production.test.js', 'scripts/wecom-p0-release-scope.js', 'scripts/wecom-p0-release-scope.test.js'
  ].sort() };
  if (version === 'v1.4.12') return { version, baseline: DATAZONE_V1410_BASELINE, application: '0408534a106a746110528a3277620f76f992ec62', files: MOBILE_V1412_FILES };
  if (version === MOBILE_V1411_VERSION) return { version, baseline: DATAZONE_V1410_BASELINE, application: MOBILE_V1411_APPLICATION, files: MOBILE_V1411_FILES };
  if (version === DATAZONE_V1410_VERSION) return { version, baseline: DATAZONE_V1410_BASELINE, application: DATAZONE_V1410_APPLICATION, files: DATAZONE_V1410_FILES };
  if (version === ENTRY_RECOVERY_VERSION) return { version, baseline: ENTRY_RECOVERY_BASELINE, application: ENTRY_RECOVERY_APPLICATION, files: ENTRY_RECOVERY_FILES };
  if (version === OAUTH_TOOLBAR_VERSION) return { version, baseline: OAUTH_TOOLBAR_BASELINE, application: OAUTH_TOOLBAR_APPLICATION, files: OAUTH_TOOLBAR_FILES };
  if (version === TOOLBAR_VERSION) return { version, baseline: TOOLBAR_BASELINE, application: TOOLBAR_APPLICATION, files: TOOLBAR_FILES };
  if (version === RESET_VERSION) return { version, baseline: RESET_BASELINE, application: RESET_APPLICATION, files: RESET_FILES };
  if (version === VERSION) return { version, application: APPLICATION, files: FILES };
  if (version === FINAL_VERSION) return { version, application: FINAL_APPLICATION, files: FINAL_FILES };
  assert.fail('unsupported scope version');
}
function assertScope(actual, version, baseline) {
  const selected = profileForVersion(version);
  assert.equal(baseline, selected.baseline || BASELINE, 'incorrect reviewed baseline');
  assert.equal(new Set(selected.files).size, selected.files.length, 'duplicate scope path');
  for (const file of selected.files) assert.ok(!/[?*]/.test(file) && !file.endsWith('/'), 'exact files only');
  assert.deepEqual([...actual].sort(), selected.files, 'candidate requires the exact reviewed P0 file set');
}
function verifyCommittedCandidate(run, version) {
  const selected = profileForVersion(version);
  const baseline = selected.baseline || BASELINE;
  // This profile verifies the committed Git archive, never an arbitrary Docker build directory.
  // Untracked operator files are not inputs to that archive. Tracked edits may not substitute code.
  assert.equal(run('git', ['diff', '--name-only', 'HEAD']).trim(), '', 'commit tracked changes before artifact scope validation');
  run('git', ['merge-base', '--is-ancestor', baseline, 'HEAD']);
  run('git', ['merge-base', '--is-ancestor', selected.application, 'HEAD']);
  const names = run('git', ['diff', '--name-only', baseline, 'HEAD']).trim().split(/\r?\n/).filter(Boolean);
  assertScope(names, version, baseline);
  // The fixed app image remains usable only while its runtime/build inputs are unchanged.
  assert.equal(run('git', ['diff', '--name-only', selected.application, 'HEAD', '--', 'app', 'components', 'lib', 'prisma',
    'Dockerfile', 'package.json', 'package-lock.json', 'next.config.ts', 'next.config.mjs', 'proxy.ts', 'tsconfig.json']).trim(), '',
  'fixed application changed: review and build a new candidate');
  return { version, baseline, applicationCommit: selected.application, scope: 'COMMITTED_GIT_ARCHIVE', files: names.length };
}
module.exports = { VERSION, BASELINE, APPLICATION, GROUPS, FILES, FINAL_VERSION, FINAL_APPLICATION, FINAL_FILES, RESET_VERSION, RESET_BASELINE, RESET_APPLICATION, RESET_FILES, TOOLBAR_VERSION, TOOLBAR_BASELINE, TOOLBAR_APPLICATION, TOOLBAR_FILES, OAUTH_TOOLBAR_VERSION, OAUTH_TOOLBAR_BASELINE, OAUTH_TOOLBAR_APPLICATION, OAUTH_TOOLBAR_FILES, DATAZONE_V1410_VERSION, DATAZONE_V1410_BASELINE, DATAZONE_V1410_APPLICATION, DATAZONE_V1410_FILES, profileForVersion, assertScope, verifyCommittedCandidate };
