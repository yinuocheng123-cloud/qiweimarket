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
const CONFIG_GATE = 'v1.4.41-zhengmu-config-test';
const CONFIG_LOCK = 'deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties';
// Resolve the exact reviewed tool from the sealed package inventory, never from the candidate diff.
function configTool(lock) {
  assert.equal(require('node:crypto').createHash('sha256').update(lock).digest('hex'),
    '226bfc7c305b8848fda7de04670a66de852ced92ee9bd1ddc6f4e0b27323ae7e', 'unexpected shared-host inventory');
  const entry = lock.match(/^dependency\.431\.name=(tools\/[\w-]+\.js)$/m);
  assert.ok(entry, 'missing reviewed transformation tool');
  return 'deployment/shared-host/' + entry[1];
}
function profileForVersion(version) {
  if (version === CONFIG_GATE) return {
    version,
    baseline: 'c82003a79d247e2bdf5bdafa3591206ed958cca1',
    application: '724816fd97cb36620f86976a2d452ce5463cca23',
    files: [
      'deployment/shared-host/tests/topology-recovery-chain.test.js',
      configTool(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', CONFIG_LOCK), 'utf8')),
      'docs/version-history/2026-12-19-zhengmu-same-image.md',
      'docs/version-history/INDEX.md',
    ],
    registration: 'ad3082d66d624a4a24860983174439bdd11d5451',
    correction: '1d8c6127a6f05668c43742f47a8afffd9a71a992',
    contractFiles: [
      'docs/version-history/2026-12-19-zhengmu-config-gate.md',
      'docs/version-history/INDEX.md',
      'scripts/customer-context-acceptance.js',
      'scripts/rc11-api-state-tenant-contract-acceptance.js',
      'scripts/wecom-p0-release-scope.js',
      'scripts/wecom-p0-release-scope.test.js',
    ],
    correctionFiles: [
      CONFIG_LOCK,
      'docs/version-history/2026-12-19-zhengmu-config-gate.md',
      'docs/version-history/INDEX.md',
      'scripts/wecom-p0-release-scope.js',
      'scripts/wecom-p0-release-scope.test.js',
    ],
    registrationFiles: [
      '.github/workflows/v1-ci.yml',
      '.github/workflows/v1-release-gate.yml',
      '.gitleaksignore',
      'docs/version-history/2026-12-19-zhengmu-config-gate.md',
      'docs/version-history/INDEX.md',
      'scripts/security-patch-contract.test.js',
      'scripts/wecom-p0-release-scope.js',
      'scripts/wecom-p0-release-scope.test.js',
    ],
  };
  if (version === 'v1.4.39-yuanpei-current-reply-test') return require("./yuanpei-current-reply-release-scope.json");
  if (version === 'v1.4.38-pr115-staging-test') return require('./pr115-customer-loop-scope.json');
  if (version === 'v1.4.34-yuanpei-customer-foundation-test') return require('./yuanpei-customer-foundation-scope.json');
  if (version === 'v1.4.32-conversation-write-p0-test') return {
    version,
    baseline: '453b2ac5708e288ba8180fb708cd5635b0ce10af',
    application: 'a18e39c54b65e1d452f092f61074803dcdd990cf',
    files: [
      '.github/workflows/v1-ci.yml',
      '.github/workflows/v1-release-gate.yml',
      'app/api/conversations/[id]/analyze/route.ts',
      'app/api/conversations/[id]/extract-actions/route.ts',
      'docs/acceptance/2026-11-10-conversation-write-p0/README.md',
      'docs/acceptance/2026-11-10-conversation-write-p0/after-http.json',
      'docs/acceptance/2026-11-10-conversation-write-p0/before-http.json',
      'docs/acceptance/2026-11-10-conversation-write-p0/results.json',
      'docs/version-history/2026-11-10-conversation-write-authorization.md',
      'docs/version-history/INDEX.md',
      'lib/conversation-center.ts',
      'package.json',
      'scripts/conversation-center-p0-database.js',
      'scripts/conversation-center-v01-contract.test.js',
      'scripts/conversation-write-http-acceptance.js',
      'scripts/security-patch-contract.test.js',
      'scripts/wecom-p0-release-scope.js',
    ]
  };
  if (version === 'v1.4.32-integration-test') return require('./unified-customer-release-scope.json');
  if (version === 'v1.4.32-unified-entry-test') return {
    version, baseline: '6ffa8784c3cc6c8c6d4f715a99d0d95a4e0191b4', application: '0ee1d23bccde8691913a34e7a8e850796184fd4f',
    files: [
      ".github/workflows/v1-ci.yml",
      ".github/workflows/v1-release-gate.yml",
      "app/platform/wecom-toolbar/page.tsx",
      "components/admin/wecom-toolbar-configuration.tsx",
      "components/wecom-sales-workspace.module.css",
      "components/wecom-sales-workspace.tsx",
      "docs/acceptance/2026-11-09-unified-entry/advisor-1280.png",
      "docs/acceptance/2026-11-09-unified-entry/advisor-320.png",
      "docs/acceptance/2026-11-09-unified-entry/advisor-390.png",
      "docs/acceptance/2026-11-09-unified-entry/arsenal-1280.png",
      "docs/acceptance/2026-11-09-unified-entry/arsenal-320.png",
      "docs/acceptance/2026-11-09-unified-entry/arsenal-390.png",
      "docs/acceptance/2026-11-09-unified-entry/browser-results.json",
      "docs/acceptance/2026-11-09-unified-entry/cleanup.json",
      "docs/acceptance/2026-11-09-unified-entry/enterprise-1280.png",
      "docs/acceptance/2026-11-09-unified-entry/enterprise-320.png",
      "docs/acceptance/2026-11-09-unified-entry/enterprise-390.png",
      "docs/acceptance/2026-11-09-unified-entry/followup-1280.png",
      "docs/acceptance/2026-11-09-unified-entry/followup-320.png",
      "docs/acceptance/2026-11-09-unified-entry/followup-390.png",
      "docs/acceptance/2026-11-09-unified-entry/platform-1280.png",
      "docs/acceptance/2026-11-09-unified-entry/platform-320.png",
      "docs/acceptance/2026-11-09-unified-entry/platform-390.png",
      "docs/acceptance/2026-11-09-unified-entry/protected-scope.json",
      "docs/acceptance/2026-11-09-unified-entry/reply-1280.png",
      "docs/acceptance/2026-11-09-unified-entry/reply-320.png",
      "docs/acceptance/2026-11-09-unified-entry/reply-390.png",
      "docs/version-history/2026-11-09-wecom-unified-entry-v1.md",
      "docs/version-history/INDEX.md",
      "lib/wecom-toolbar-configuration.ts",
      "marketclaw_master.md",
      "package.json",
      "scripts/manual-wecom-reply.test.js",
      "scripts/scope-guard-regression.js",
      "scripts/scope-guard.js",
      "scripts/security-patch-contract.test.js",
      "scripts/wecom-p0-release-scope.js",
      "scripts/wecom-p0-release-scope.test.js",
      "scripts/wecom-toolbar-configuration.browser.js",
      "scripts/wecom-toolbar-configuration.test.js",
      "scripts/wecom-unified-entry.browser.js",
      "scripts/wecom-unified-entry.test.js"
    ]
  };

  if (version === 'v1.4.31-deployment-test') return {
    version, baseline: 'c750f9e2ec62d037587dda34680777576f67f561', application: 'c750f9e2ec62d037587dda34680777576f67f561',
    files: [
      ".github/workflows/v1-ci.yml",
      ".github/workflows/v1-release-gate.yml",
      "docs/acceptance/2026-11-07-pr100-https-preview.png",
      "docs/acceptance/2026-11-07-pr100-preview-network.json",
      "docs/acceptance/2026-11-07-pr100-preview-proxy-fixed.json",
      "docs/acceptance/2026-11-07-pr100-preview-proxy-fixed.png",
      "docs/acceptance/2026-11-07-v1431-formal-artifact.json",
      "docs/acceptance/2026-11-07-v1431-production-confirmation.md",
      "docs/version-history/2026-11-07-admin-phone-handoff.md",
      "docs/version-history/INDEX.md",
      "marketclaw_master.md",
      "scripts/release-capacity-exception.cjs",
      "scripts/release-capacity-exception.test.js",
      "scripts/security-patch-contract.test.js",
      "scripts/wecom-p0-release-scope.js",
      "scripts/wecom-p0-release-scope.test.js"
]
  };
  if (version === 'v1.4.30-admin-phone-test') return {
    version, baseline: 'dd136406f867ab5a66d59cffc6a658a63d093652', application: '038f419cdff4e78cc17a6a252f51acc9fd35e1da',
    files: [
      '.github/workflows/v1-ci.yml', '.github/workflows/v1-release-gate.yml',
      'app/admin/wecom-identity/page.tsx', 'app/api/wecom/admin-identity/start/route.ts',
      'app/api/wecom/admin-identity/mobile/start/route.ts', 'app/api/wecom/admin-identity/mobile/callback/route.ts',
      'app/wecom/admin-identity/page.tsx', 'components/session-actions.tsx', 'components/wecom-admin-phone-start.tsx',
      'lib/wecom/admin-phone-verification.ts', 'lib/wecom/admin-verification-session.ts', 'proxy.ts',
      'scripts/wecom-admin-verification.test.js', 'scripts/wecom-admin-verification-browser.js', 'scripts/wecom-real-entry-routing.test.js',
      'scripts/security-patch-contract.test.js', 'scripts/wecom-p0-release-scope.js', 'scripts/wecom-p0-release-scope.test.js',
      'docs/version-history/2026-11-07-admin-phone-handoff.md', 'docs/version-history/INDEX.md', 'marketclaw_master.md',
      'docs/acceptance/2026-11-07-admin-phone-handoff.json', 'docs/acceptance/2026-11-07-admin-phone-mobile.png'
    ].sort()
  };
  if (version === 'v1.4.30-deployment-test') return {
    version, baseline: 'c7b0ba4538904d3e6e090b0b36ee9e287b74d82a', application: 'c7b0ba4538904d3e6e090b0b36ee9e287b74d82a',
    files: [
      '.github/workflows/v1-ci.yml', '.github/workflows/v1-release-gate.yml',
      'docs/acceptance/2026-11-07-v1430-preview-and-switch-confirmation.md',
      'docs/acceptance/2026-11-07-v1430-server-preview-evidence.json',
      'docs/acceptance/2026-11-07-v1430-server-preview-mobile.png',
      'docs/version-history/2026-11-07-admin-identity-recovery.md', 'docs/version-history/INDEX.md', 'marketclaw_master.md',
      'scripts/release-capacity-exception.cjs', 'scripts/release-capacity-exception.test.js',
      'scripts/security-patch-contract.test.js', 'scripts/wecom-p0-release-scope.js', 'scripts/wecom-p0-release-scope.test.js'
    ].sort()
  };
  if (version === 'v1.4.29-admin-recovery-test') return {
    version, baseline: '8d535fb615d99c6ffdfc0b6ae6ed65c0e0a21791', application: 'e314ef599d3287b1e519365a52b99542df2dd3fd',
    files: [
      '.github/workflows/v1-ci.yml', '.github/workflows/v1-release-gate.yml',
      'app/admin/wecom-identity/page.tsx',
      'app/api/wecom/admin-identity/callback/route.ts',
      'app/api/wecom/admin-identity/confirm/route.ts',
      'app/api/wecom/admin-identity/start/route.ts',
      'docs/acceptance/2026-11-07-admin-identity-mobile.png',
      'docs/acceptance/2026-11-07-admin-identity-recovery.json',
      'docs/version-history/2026-11-07-admin-identity-recovery.md',
      'docs/version-history/2026-11-07-installed-authorization-handoff.md',
      'docs/version-history/INDEX.md',
      'lib/wecom/admin-verification-http.ts', 'lib/wecom/admin-verification-provider.ts',
      'lib/wecom/admin-verification-session.ts', 'lib/wecom/authorization-service.ts',
      'lib/wecom/installed-recovery.ts', 'lib/wecom/provider-client.ts', 'marketclaw_master.md',
      'scripts/wecom-admin-verification-browser.js', 'scripts/wecom-admin-verification.test.js',
      'scripts/wecom-installed-recovery-database.js', 'scripts/security-patch-contract.test.js',
      'scripts/wecom-p0-release-scope.js', 'scripts/wecom-p0-release-scope.test.js'
    ].sort()
  };
  if (version === 'v1.4.29-deployment-test') return {
    version, baseline: 'f641be5ab6a0de74b2572ce7b72044d5426457a5', application: 'f641be5ab6a0de74b2572ce7b72044d5426457a5',
    files: [
      '.github/workflows/v1-ci.yml', '.github/workflows/v1-release-gate.yml',
      'docs/version-history/2026-11-06-v1429-deployment-binding.md', 'docs/version-history/INDEX.md',
      'scripts/release-capacity-exception.cjs', 'scripts/release-capacity-exception.test.js',
      'scripts/security-patch-contract.test.js', 'scripts/wecom-p0-release-scope.js',
      'scripts/wecom-p0-release-scope.test.js'
    ].sort()
  };
  if (version === 'v1.4.29') return {
    version, baseline: '77cce8a38b52766683277b16c1f394d693bebb4e', application: '45707c5711024ad66b70f9a3ec75dd8f452db1ad',
    files: [
      '.github/workflows/v1-ci.yml',
      '.github/workflows/v1-release-gate.yml',
      'app/api/wecom/command/route.ts',
      'app/api/wecom/events/route.ts',
      'docs/version-history/2026-11-05-wecom-callback-observation.md',
      'docs/version-history/INDEX.md',
      'lib/wecom/callback-observability.ts',
      'scripts/security-patch-contract.test.js',
      'scripts/wecom-callback-protocol-acceptance.js',
      'scripts/wecom-p0-release-scope.js',
      'scripts/wecom-p0-release-scope.test.js'
    ].sort()
  };
  // Release tooling only; the approved v1.4.28 application and historical profiles stay frozen.
  if (version === 'v1.4.28-deployment-test') return {
    version, baseline: '9199211c02ec3845fa53680e0790b69322243c69', application: '9199211c02ec3845fa53680e0790b69322243c69',
    files: [
    ".github/workflows/v1-ci.yml",
    ".github/workflows/v1-release-gate.yml",
    "deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties",
    "deployment/shared-host/scripts/release-formal-slot.sh",
    "deployment/shared-host/tools/runtime-dependency-lock.js",
    "docs/operations/MARKETCLAW_V1_RELEASE_STANDARD.md",
    "docs/version-history/2026-11-05-v1428-deployment-repair.md",
    "docs/version-history/INDEX.md",
    "scripts/release-capacity-exception.cjs",
    "scripts/release-capacity-exception.test.js",
    "scripts/release-production.ps1",
    "scripts/release-production.test.js",
    "scripts/security-patch-contract.test.js",
    "scripts/wecom-p0-release-scope.js",
    "scripts/wecom-p0-release-scope.test.js"
]
  };
  // PR92 is a nonproduction candidate on the merged PR91 baseline.
  // Historical releases remain immutable; the reviewed auth implementation is frozen.
  if (version === 'v1.4.27-wecom-formal-test') return {
    version,
    baseline: 'efa020a98949833c5de4f17ba27b56e77490f9c9',
    application: '0badde312cb2c95079d2c43cfbc1a41addab3abd',
    files: [
      '.github/workflows/v1-ci.yml',
      '.github/workflows/v1-release-gate.yml',
      'app/admin/wecom-toolbar/page.tsx',
      'app/api/admin/wecom/connect/route.ts',
      'app/api/wecom/install/callback/route.ts',
      'components/admin/wecom-toolbar-configuration.tsx',
      'docs/acceptance/2026-11-01-wecom-formal-transition-database.json',
      'docs/acceptance/2026-11-01-wecom-formal-transition-database.log',
      'docs/acceptance/2026-11-01-wecom-formal-transition-tests.log',
      'docs/version-history/2026-11-01-pr92-ci-scope.md',
      'docs/version-history/2026-11-01-wecom-formal-transition-database.md',
      'docs/version-history/2026-11-01-wecom-formal-transition.md',
      'docs/version-history/INDEX.md',
      'lib/wecom/authorization-service.ts',
      'lib/wecom/browser-state.ts',
      'lib/wecom/provider-client.ts',
      'lib/wecom/tenant-binding-intent.ts',
      'scripts/security-patch-contract.test.js',
      'scripts/wecom-authorization-notification-database.js',
      'scripts/wecom-existing-tenant-binding-database.js',
      'scripts/wecom-formal-transition-database.js',
      'scripts/wecom-p0-release-scope.js',
      'scripts/wecom-p0-release-scope.test.js',
      'scripts/wecom-test-reauthorization.test.js',
      'scripts/wecom-toolbar-configuration.test.js',
    ].sort()
  };
  if (version === 'v1.4.27') return {
    ...profileForVersion('v1.4.26-wecom-callback-test'), version,
    files: [...profileForVersion('v1.4.26-wecom-callback-test').files,
      '.github/workflows/release-image.yml',
      'docs/version-history/2026-10-31-pr91-formal-delivery.md'].sort()
  };
  // Integrated test candidate retains the accepted model, entry and copy lineage.
  if (version === 'v1.4.26-wecom-callback-test') return {
    version,
    baseline: '66279b2082e923f51992b299101609847b6c8840',
    application: 'e514dde7eb646854df79fff4b1c347074e60b0dc',
    files: profileForVersion('v1.4.23-wecom-callback-test').files
  };
  // A separate nonproduction test identity; historical release profiles remain fixed.
  if (version === 'v1.4.23-wecom-callback-test') return {
    version,
    baseline: '35a7ab2882f7e35c57474b47bde467e2c6563c3f',
    application: '3254acb1843e4848982193c97baf1a687c95f4e7',
    files: [
      '.github/workflows/v1-ci.yml',
      '.github/workflows/v1-release-gate.yml',
      'app/api/wecom/command/route.ts',
      'app/api/wecom/events/route.ts',
      'docs/version-history/2026-10-28-wecom-callback-ack-recovery.md',
      'docs/version-history/INDEX.md',
      'instrumentation.ts',
      'lib/wecom/authorization-notifications.ts',
      'lib/wecom/authorization-service.ts',
      'lib/wecom/callback-observability.ts',
      'package-lock.json',
      'package.json',
      'prisma/migrations/20261028000100_wecom_authorization_notification/migration.sql',
      'prisma/schema.prisma',
      'scripts/security-patch-contract.test.js',
      'scripts/start.js',
      'scripts/wecom-authorization-notification-database.js',
      'scripts/wecom-authorization-notification.test.js',
      'scripts/wecom-authorization-runtime.test.js',
      'scripts/wecom-callback-protocol-acceptance.js',
      'scripts/wecom-p0-release-scope.js',
      'scripts/wecom-p0-release-scope.test.js',
      'scripts/wecom-test-reauthorization.test.js',
      'scripts/wecom-third-party-acceptance.js',
      'scripts/wecom-unified-identity-database.js',
    ].sort()
  };
  if (version === 'v1.4.26') return { version, baseline: '6733c3ccca064274598c0f7cc06c151df1c64a29', application: 'b32f8c000d9bb35a03854663ca953d96a5847b54', files: [
    '.github/workflows/v1-ci.yml', '.github/workflows/v1-release-gate.yml',
    'components/smart-reply-panel.tsx', 'components/wecom-sales-workspace.tsx',
    'lib/browser-clipboard.ts', 'scripts/current-conversation-p0.test.js',
    'scripts/manual-wecom-reply.test.js',
    'scripts/smart-reply-v131-acceptance.js', 'scripts/security-patch-contract.test.js',
    'scripts/wecom-p0-release-scope.js', 'scripts/wecom-p0-release-scope.test.js',
    'docs/version-history/2026-10-25-mobile-reply-copy-feedback.md', 'docs/version-history/INDEX.md'
  ].sort() };
  if (version === 'v1.4.25') return { version, baseline: '4b565e406cb4e51a708705961edb87fe515c8124', application: '5882331c86dbefa0dbe8dc1b535d53b607d97fe4', files: [
    '.env.example', '.github/workflows/v1-ci.yml', '.github/workflows/v1-release-gate.yml',
    'deployment/shared-host/.env.example', 'deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties',
    'deployment/shared-host/scripts/release-formal-slot.sh',
    'docs/operations/MARKETCLAW_V1_RELEASE_STANDARD.md',
    'docs/acceptance/2026-10-24-ark-model-eos.jpg', 'docs/acceptance/2026-10-24-yunmubao-model-migration.json',
    'docs/version-history/2026-10-24-yunmubao-smart-reply-incident.md', 'docs/version-history/INDEX.md',
    'lib/ai/fast-sales-runtime.ts', 'lib/ai/pricing.ts', 'lib/ai/reasoning-v3-runtime.ts',
    'scripts/ai-operations-acceptance.js', 'scripts/ark-model-version.test.js',
    'scripts/fast-sales-live-acceptance.js', 'scripts/preflight.js', 'scripts/reasoning-v3-contract-acceptance.js',
    'scripts/reply-knowledge-absence.test.js', 'scripts/start.js', 'scripts/yunmubao-model-migration-acceptance.cjs',
    'scripts/security-patch-contract.test.js',
    'scripts/prepare-release-model.cjs', 'scripts/release-production.ps1', 'scripts/release-production.test.js',
    'scripts/wecom-p0-release-scope.js', 'scripts/wecom-p0-release-scope.test.js'
  ].sort() };
  if (version === 'v1.4.24') return { version, baseline: '35a7ab2882f7e35c57474b47bde467e2c6563c3f', application: '54a5c0230c85caf9db2b56eb2a6e1af9b7fbeb23', files: [
    '.github/workflows/v1-ci.yml', '.github/workflows/v1-release-gate.yml',
    'app/api/sales/context/route.ts', 'app/api/wecom/js-sdk-signature/route.ts',
    'components/wecom-sales-page.tsx', 'components/wecom-sales-workspace.tsx',
    'deployment/shared-host/READONLY_QUERY_AUTHORITY.properties', 'deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties',
    'deployment/shared-host/scripts/common.sh', 'deployment/shared-host/scripts/release-formal-slot.sh',
    'docs/acceptance/2026-10-23-wecom-entry-1440.png', 'docs/acceptance/2026-10-23-wecom-entry-390.png',
    'docs/acceptance/2026-10-23-wecom-entry-sdk-fallback.png',
    'docs/acceptance/2026-10-23-wecom-entry-browser.json', 'docs/acceptance/2026-10-23-wecom-entry-diagnosis.json',
    'docs/acceptance/2026-10-23-wecom-entry-build.txt', 'docs/acceptance/2026-10-23-wecom-entry-typecheck.txt',
    'docs/acceptance/2026-10-23-wecom-entry-unit.txt', 'docs/acceptance/2026-10-23-wecom-entry-capacity-gate.txt',
    'docs/operations/MARKETCLAW_V1_RELEASE_STANDARD.md',
    'docs/version-history/2026-10-23-wecom-entry-recovery-v1424.md', 'docs/version-history/INDEX.md',
    'lib/sales/api-error.ts', 'lib/sales/customer-context.ts', 'lib/sales/wecom-context-client.ts', 'lib/wecom/provider-client.ts',
    'package.json', 'package-lock.json',
    'scripts/customer-context-acceptance.js',
    'scripts/manual-wecom-reply.test.js', 'scripts/release-production.ps1', 'scripts/release-production.test.js',
    'scripts/wecom-entry-recovery-browser.js', 'scripts/wecom-sales-p0-context.test.js',
    'scripts/wecom-sales-p0-provider.test.js', 'scripts/wecom-sales-p0-signature.test.js', 'scripts/wecom-sales-p0-unit.test.js',
    'scripts/security-patch-contract.test.js', 'scripts/wecom-p0-release-scope.js', 'scripts/wecom-p0-release-scope.test.js'
  ].sort() };
  if (version === 'v1.4.23') return { version, baseline: '96c2e64efe03e2f17b76beeb463fc4c346def64e', application: 'eb76a46ecdb224edfdbb49aa96f82ba176b2f49c', files: [
  ".github/workflows/v1-ci.yml",
  ".github/workflows/v1-release-gate.yml",
  ".gitignore",
  "app/api/battle/record/route.ts",
  "app/api/customers/[id]/assignment/route.ts",
  "app/api/customers/[id]/followups/route.ts",
  "app/api/customers/route.ts",
  "app/api/sales/today-battle/route.ts",
  "app/page.tsx",
  "components/customer-operations/customer-assignment.tsx",
  "components/customer-operations/customer-history.tsx",
  "components/customer-operations/customer-manual-followup-form.tsx",
  "components/customer-operations/customer-operations.module.css",
  "components/customer-operations/customer-profile-card.tsx",
  "components/customer-operations/my-customers.tsx",
  "components/today-battle-board.tsx",
  "components/wecom-sales-workspace.tsx",
  "docs/acceptance/2026-10-22-customer-handover-browser.json",
  "docs/acceptance/2026-10-22-customer-handover-database.json",
  "docs/acceptance/2026-10-22-customer-handover-desktop.png",
  "docs/acceptance/2026-10-22-customer-handover-local-build.txt",
  "docs/acceptance/2026-10-22-customer-handover-mobile.png",
  "docs/acceptance/2026-10-22-customer-handover-restored-preview.json",
  "docs/acceptance/2026-10-22-customer-handover-technical-typecheck.txt",
  "docs/version-history/2026-10-22-customer-handover-local.md",
  "docs/version-history/2026-10-22-customer-handover-v1423-release.md",
  "docs/version-history/INDEX.md",
  "lib/battle-store.ts",
  "lib/customer-handover.ts",
  "lib/customer-operations.ts",
  "lib/sales/customer-context.ts",
  "lib/sales/followup-store.ts",
  "lib/today-battle.ts",
  "prisma/migrations/20261022090000_customer_handover/migration.sql",
  "prisma/schema.prisma",
  "scripts/customer-handover-browser.js",
  "scripts/customer-handover-database.js",
  "scripts/customer-operations-database.js",
  "scripts/manual-wecom-reply.test.js",
  "scripts/security-patch-contract.test.js",
  "scripts/wecom-p0-release-scope.js",
  "scripts/wecom-p0-release-scope.test.js"
] };
  if (version === 'v1.4.22') return { version, baseline: '82598a04b20add3eccda1e642342a73661d9ba5f', application: 'c9fe87af14b55220fc6d8780c4b935bb21fc5d21', files: [
    '.github/workflows/v1-ci.yml', '.github/workflows/v1-release-gate.yml',
    'app/api/account/route.ts', 'app/api/wecom/oauth/callback/route.ts',
    'lib/auth-mode.ts', 'lib/auth/session.ts', 'lib/wecom/authorization-service.ts',
    'lib/wecom/employee-onboarding.ts', 'lib/wecom/member-identity.ts',
    'scripts/identity-entry.test.js', 'scripts/wecom-third-party-acceptance.js',
    'scripts/wecom-session-context.test.js', 'scripts/wecom-unified-identity-database.js',
    'scripts/security-patch-contract.test.js',
    'scripts/wecom-p0-release-scope.js', 'scripts/wecom-p0-release-scope.test.js',
    'docs/acceptance/2026-10-22-wecom-unified-identity.json',
    'docs/version-history/2026-10-22-wecom-unified-identity-v1422.md', 'docs/version-history/INDEX.md'
  ].sort() };
  if (version === 'v1.4.21') return { version, baseline: 'c298444173631ccfeeebc3f75bb47fc525c3db32', application: 'c4cf73a06e0e67a4a9e8a799b7cc69474a7c7e4a', files: [
    // Accepted shared reply/context, evidence boundaries, UI and password inputs.
    'app/account/password/page.tsx', 'app/account/reset-password/page.tsx',
    'app/api/sales/analyze/route.ts', 'app/globals.css', 'app/login/page.tsx',
    'components/admin/temporary-credential-fields.tsx',
    'components/customer-operations/customer-manual-followup-form.tsx',
    'components/password-input.module.css', 'components/password-input.tsx',
    'components/session-actions.tsx', 'components/smart-reply-panel.tsx',
    'components/wecom-sales-workspace.module.css', 'components/wecom-sales-workspace.tsx',
    'lib/ai/fast-sales-runtime.ts', 'lib/battle-store.ts', 'lib/customer-operations.ts',
    'lib/internal-metadata-guard.ts', 'lib/knowledge/knowledge-mvp.ts', 'lib/smart-reply.ts', 'lib/types.ts',
    // Existing targeted acceptance, with the obsolete absence assertion aligned to the accepted guard.
    'scripts/current-conversation-p0.test.js', 'scripts/smart-reply-v131-acceptance.js',
    'scripts/followup-fact-boundary.test.js', 'scripts/knowledge-faq-model-input.test.js',
    'scripts/knowledge-faq-retrieval.test.js', 'scripts/knowledge-outline-retrieval.test.js',
    'scripts/knowledge-relevance-ranking.test.js',
    'scripts/manual-wecom-reply.test.js', 'scripts/price-clarification-real-output.test.js',
    'scripts/reply-action-facts.test.js', 'scripts/reply-business-reasoning.test.js',
    'scripts/reply-customer-context.test.js', 'scripts/reply-input-boundary.test.js', 'scripts/reply-fact-fidelity.test.js',
    'scripts/reply-knowledge-absence.test.js', 'scripts/reply-semantic-quality.test.js',
    'scripts/sales-fact-clarity.test.js', 'scripts/smart-reply-recorded-output.test.js',
    'scripts/tax-payment-generation-input.test.js', 'scripts/unassigned-sales-isolation.test.js',
    'scripts/wecom-sales-p0-faults.test.js',
    // Existing source-linked evidence; raw customer screenshots are not repository inputs.
    'docs/acceptance/2026-10-15-sales-fact-clarity-real-ark.cjs',
    'docs/acceptance/2026-10-15-sales-fact-clarity-real-ark.json',
    'docs/acceptance/2026-10-16-knowledge-ranking-live.cjs',
    'docs/acceptance/2026-10-16-knowledge-ranking-readonly.json',
    'docs/version-history/2026-10-16-knowledge-relevance-ranking.md',
    'docs/acceptance/2026-10-16-jingxiu/.gitignore',
    'docs/acceptance/2026-10-16-jingxiu/after-1440-advisor.png',
    'docs/acceptance/2026-10-16-jingxiu/after-1440-arsenal.png',
    'docs/acceptance/2026-10-16-jingxiu/after-1440-followup.png',
    'docs/acceptance/2026-10-16-jingxiu/after-1440-reply.png',
    'docs/acceptance/2026-10-16-jingxiu/after-390-advisor.png',
    'docs/acceptance/2026-10-16-jingxiu/after-390-arsenal.png',
    'docs/acceptance/2026-10-16-jingxiu/after-390-followup.png',
    'docs/acceptance/2026-10-16-jingxiu/after-390-reply.png',
    'docs/acceptance/2026-10-16-jingxiu/before-1440-advisor.png',
    'docs/acceptance/2026-10-16-jingxiu/before-1440-arsenal.png',
    'docs/acceptance/2026-10-16-jingxiu/before-1440-followup.png',
    'docs/acceptance/2026-10-16-jingxiu/before-1440-reply.png',
    'docs/acceptance/2026-10-16-jingxiu/before-390-advisor.png',
    'docs/acceptance/2026-10-16-jingxiu/before-390-arsenal.png',
    'docs/acceptance/2026-10-16-jingxiu/before-390-followup.png',
    'docs/acceptance/2026-10-16-jingxiu/before-390-reply.png',
    'docs/acceptance/2026-10-16-jingxiu/comparison.html',
    'docs/acceptance/2026-10-16-jingxiu/no-citation-1440.png',
    'docs/acceptance/2026-10-16-jingxiu/no-citation-390.png',
    'docs/acceptance/2026-10-16-jingxiu/no-citation.html',
    'docs/acceptance/2026-10-16-jingxiu/results.json',
    'docs/acceptance/2026-10-16-jingxiu/ui-browser.cjs',
    'docs/acceptance/2026-10-16-jingxiu/verification.json',
    'docs/acceptance/2026-10-16-jingxiu/with-citation-1440.png',
    'docs/acceptance/2026-10-16-jingxiu/with-citation-390.png',
    'docs/acceptance/2026-10-16-jingxiu/with-citation.html',
    'docs/acceptance/2026-10-16-password-admin-mobile.png',
    'docs/acceptance/2026-10-16-password-desktop.png',
    'docs/acceptance/2026-10-16-password-mobile.png',
    'docs/acceptance/2026-10-16-password-visibility-preview.cjs',
    'docs/acceptance/2026-10-16-password-visibility.json',
    'docs/acceptance/2026-10-16-reply-action-final-one-real-ark.json',
    'docs/acceptance/2026-10-16-reply-business-final-two-real-ark.json',
    'docs/acceptance/2026-10-16-reply-final-four-real-ark.json',
    'docs/acceptance/2026-10-16-reply-final-three-real-ark.json',
    'docs/acceptance/2026-10-16-reply-mechanism-preflight.json',
    'docs/acceptance/2026-10-16-reply-mechanism-real-ark.json',
    'docs/acceptance/2026-10-16-three-stage-diagnostic.json',
    'docs/acceptance/2026-10-16-three-stage-retrieval-after.json',
    'docs/version-history/2026-10-15-sales-fact-clarity.md',
    'docs/version-history/2026-10-16-password-visibility.md',
    'docs/version-history/2026-10-16-reply-fact-fidelity.md',
    'docs/version-history/2026-10-16-three-customer-cases.md',
    // Fixed release binding only; no runtime, migration or dependency changes.
    '.github/workflows/v1-ci.yml', '.github/workflows/v1-release-gate.yml',
    'scripts/security-patch-contract.test.js', 'scripts/wecom-p0-release-scope.js',
    'scripts/wecom-p0-release-scope.test.js',
    'docs/version-history/2026-10-16-v1421-release.md', 'docs/version-history/INDEX.md'
  ].sort() };
  if (version === 'v1.4.20') return { version, baseline: 'a9abb5229a4c05a76bcc709789df770761217877', application: 'b62768aa2c065b3106199e86103cdb07442bb209', files: [
    ".gitattributes",
    ".github/workflows/v1-ci.yml",
    ".github/workflows/v1-release-gate.yml",
    ".gitignore",
    "app/admin/knowledge/new/page.tsx",
    "app/api/admin/knowledge/route.ts",
    "components/admin-knowledge-panel.tsx",
    "components/admin/knowledge-documents.tsx",
    "docs/acceptance/office-import-fixtures/browser.docx",
    "docs/acceptance/office-import-fixtures/chinese.pdf",
    "docs/acceptance/office-import-fixtures/encrypted.pdf",
    "docs/acceptance/office-import-fixtures/image-only.pdf",
    "docs/acceptance/office-import-fixtures/sample.csv",
    "docs/acceptance/office-import-fixtures/sample.docx",
    "docs/acceptance/office-import-fixtures/sample.md",
    "docs/acceptance/office-import-fixtures/sample.pdf",
    "docs/acceptance/office-import-fixtures/sample.pptx",
    "docs/acceptance/office-import-fixtures/sample.txt",
    "docs/acceptance/office-import-fixtures/sample.xls",
    "docs/acceptance/office-import-fixtures/sample.xlsx",
    "docs/acceptance/office-import-http-results.json",
    "docs/acceptance/office-import-model-results.json",
    "docs/acceptance/office-import-preview.png",
    "docs/version-history/2026-10-15-knowledge-office-import.md",
    "docs/version-history/INDEX.md",
    "lib/knowledge/document-import.ts",
    "lib/knowledge/knowledge-mvp.ts",
    "lib/knowledge/pdf-text.ts",
    "next.config.mjs",
    "package-lock.json",
    "package.json",
    "scripts/knowledge-assets-acceptance.js",
    "scripts/knowledge-mvp-acceptance.js",
    "scripts/knowledge-mvp-browser-acceptance.js",
    "scripts/knowledge-office-acceptance.js",
    "scripts/knowledge-office-model-acceptance.cjs",
    "scripts/knowledge-office-parser.test.js",
    "scripts/security-patch-contract.test.js",
    "scripts/wecom-p0-release-scope.js",
    "scripts/wecom-p0-release-scope.test.js"
] };
  if (version === 'v1.4.19') return { version, baseline: '979470d9e13091d7074d9e1965443231c1ae762a', application: 'fe832d1c6157a06716c13d35d9ea629fe938e0a8', files: [
    '.github/workflows/v1-ci.yml', '.github/workflows/v1-release-gate.yml',
    'app/api/admin/wecom/connect/route.ts',
    'docs/version-history/2026-10-15-test-authorization-origin-fix.md',
    'docs/version-history/2026-10-15-v1419-release.md', 'docs/version-history/INDEX.md',
    'scripts/platform-impersonation.test.js', 'scripts/wecom-p0-release-scope.js',
    'scripts/wecom-p0-release-scope.test.js', 'scripts/wecom-test-reauthorization.test.js'
  ].sort() };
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
  // Verify the original four files and each subsequent gate-only commit independently.
  const reviewed = version === CONFIG_GATE ? selected.application : 'HEAD';
  const names = run('git', ['diff', '--name-only', baseline, reviewed]).trim().split(/\r?\n/).filter(Boolean);
  assertScope(names, version, baseline);
  if (version === CONFIG_GATE) {
    assert.equal(run('git', ['rev-parse', reviewed + '^@']).trim(), baseline, 'unexpected parent of the reviewed change');
    assert.equal(run('git', ['rev-parse', selected.registration + '^@']).trim(), reviewed, 'registration must directly follow the reviewed change');
    assert.equal(run('git', ['rev-parse', selected.correction + '^@']).trim(), selected.registration, 'correction must directly follow registration');
    assert.equal(run('git', ['rev-parse', 'HEAD^@']).trim(), selected.correction, 'contract must directly follow correction');
    const registration = run('git', ['diff', '--no-renames', '--name-only', reviewed, selected.registration]).trim().split(/\r?\n/);
    assert.deepEqual(registration.sort(), selected.registrationFiles, 'unexpected gate registration files');
    const correction = run('git', ['diff', '--no-renames', '--name-only', selected.registration, selected.correction]).trim().split(/\r?\n/);
    assert.deepEqual(correction.sort(), selected.correctionFiles, 'unexpected lock correction files');
    const contract = run('git', ['diff', '--no-renames', '--name-only', selected.correction, 'HEAD']).trim().split(/\r?\n/);
    assert.deepEqual(contract.sort(), selected.contractFiles, 'unexpected sidebar contract files');
    configTool(run('git', ['show', 'HEAD:' + CONFIG_LOCK]));
    // Only the first index entry may differ from the reviewed four-file commit.
    const index = ':docs/version-history/INDEX.md';
    const previous = run('git', ['show', reviewed + index]);
    const current = run('git', ['show', 'HEAD' + index]);
    assert.match(current.split('\n')[0], /^- \[ZHENGMU_CONFIG_GATE_20261219\]\(2026-12-19-zhengmu-config-gate\.md\) [^\r\n]+$/);
    assert.equal(current.slice(current.indexOf('\n') + 1), previous, 'reviewed index content changed');
  }
  // The fixed app image remains usable only while its runtime/build inputs are unchanged.
  assert.equal(run('git', ['diff', '--name-only', selected.application, 'HEAD', '--', 'app', 'components', 'lib', 'prisma',
    'Dockerfile', 'package.json', 'package-lock.json', 'next.config.ts', 'next.config.mjs', 'proxy.ts', 'tsconfig.json',
    'instrumentation.ts', 'scripts/start.js',
    ...(['v1.4.25', 'v1.4.26', 'v1.4.27', 'v1.4.26-wecom-callback-test', 'v1.4.27-wecom-formal-test'].includes(version) ? ['scripts/prepare-release-model.cjs', 'scripts/release-production.ps1', 'deployment/shared-host/scripts/release-formal-slot.sh'] : [])]).trim(), '',
  'fixed application changed: review and build a new candidate');
  return { version, baseline, applicationCommit: selected.application, scope: 'COMMITTED_GIT_ARCHIVE', files: names.length };
}
module.exports = { VERSION, BASELINE, APPLICATION, GROUPS, FILES, FINAL_VERSION, FINAL_APPLICATION, FINAL_FILES, RESET_VERSION, RESET_BASELINE, RESET_APPLICATION, RESET_FILES, TOOLBAR_VERSION, TOOLBAR_BASELINE, TOOLBAR_APPLICATION, TOOLBAR_FILES, OAUTH_TOOLBAR_VERSION, OAUTH_TOOLBAR_BASELINE, OAUTH_TOOLBAR_APPLICATION, OAUTH_TOOLBAR_FILES, DATAZONE_V1410_VERSION, DATAZONE_V1410_BASELINE, DATAZONE_V1410_APPLICATION, DATAZONE_V1410_FILES, profileForVersion, assertScope, verifyCommittedCandidate };

