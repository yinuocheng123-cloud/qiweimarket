const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const scopeArgs = process.argv.slice(2);
const independent = scopeArgs.length === 2 && scopeArgs[0] === '--oauth-candidate-root';
const handoff = scopeArgs.length === 2 && scopeArgs[0] === '--handoff-candidate-root';
assert.ok(independent || handoff || scopeArgs.length === 0 || (scopeArgs.length === 2 && scopeArgs[0] === '--scope-version'), 'invalid scope arguments');
const root = independent || handoff ? path.resolve(scopeArgs[1]) : path.resolve(__dirname, "..");
const independentScope = independent ? require('./oauth-diagnostics-release-scope') : null;
let isOAuthDiagnosticsMode = false;
if (independentScope) {
  assert.equal(independentScope.profile.version, 'v1.4.40-oauth-diagnostics-independent');
  independentScope.verifyCandidate(root);
  isOAuthDiagnosticsMode = true;
}
// Same-image operations repair: the exact registered candidate is checked first; only then are the
// three historical file-set comparisons replaced by its policy-owned scope. Every other check below runs unchanged.
const handoffScope = handoff ? require('./marketclaw-handoff-gate-scope') : null;
let isHandoffMaintenanceMode = false;
if (handoffScope) {
  assert.equal(handoffScope.profile.version, 'v1.4.40-marketclaw-handoff-maintenance');
  handoffScope.verifyCandidate(root);
  isHandoffMaintenanceMode = true;
}
const policyScope = independentScope || handoffScope;
const { transform, inlineFor, NAMED, EXPECTED_LOCATIONS } = require(path.join(root, 'deployment/shared-host/tools/nginx-upstream-transform'));
const profile = path.join(root, "deployment", "shared-host");
const rc9Baseline = "v1.0.0-rc9";
const p0Scope = !independent && !handoff && scopeArgs.length ? require('./wecom-p0-release-scope') : null;
if (p0Scope) p0Scope.profileForVersion(scopeArgs[1]);
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const count = (text, needle) => text.split(needle).length - 1;
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8", ...options });
  assert.equal(result.status, 0, `${command} ${args.join(" ")} failed\n${result.stdout || ""}\n${result.stderr || ""}`);
  return result.stdout;
}

const compose = read("deployment/shared-host/compose.yml");
assert.match(compose, /^name: \$\{MARKETCLAW_COMPOSE_PROJECT_NAME:-marketclaw-shared-host-candidate\}$/m);
assert.match(compose, /^  app:$/m);
assert.match(compose, /^  caddy:$/m);
assert.doesNotMatch(compose, /^  (?:postgres|redis):$/m, "shared profile must not create a second writable data service");
assert.match(compose, /shared-marketclaw-database:\r?\n    external: true/);
assert.match(compose, /MARKETCLAW_SHARED_DATABASE_NETWORK:\?MARKETCLAW_SHARED_DATABASE_NETWORK is required/);
assert.match(compose, /127\.0\.0\.1:\$\{MARKETCLAW_CANDIDATE_PORT:\?MARKETCLAW_CANDIDATE_PORT is required\}:80/);
assert.match(compose, /MARKETCLAW_SHARED_STORAGE_VOLUME:\?MARKETCLAW_SHARED_STORAGE_VOLUME is required/);
assert.match(compose, /NO_PROXY: app,localhost,127\.0\.0\.1/);
assert.match(compose, /no_proxy: app,localhost,127\.0\.0\.1/);
assert.doesNotMatch(compose, /(?:0\.0\.0\.0:|["'])(?:3000|5432|6379):/);
assert.match(compose, /\/api\/health/);
assert.doesNotMatch(compose, /\/api\/build-info/);
const syntheticDigest = "1".repeat(64);
run("docker", ["compose", "--project-directory", profile, "--file", path.join(profile, "compose.yml"), "config", "--quiet"], { env: {
  ...process.env,
  MARKETCLAW_COMPOSE_PROJECT_NAME: "marketclaw-rc8-gate",
  MARKETCLAW_ENV_FILE: path.join(profile, ".env.example"),
  MARKETCLAW_IMAGE: `ghcr.io/example/marketclaw@sha256:${syntheticDigest}`,
  MARKETCLAW_CADDY_IMAGE: `caddy@sha256:${syntheticDigest}`,
  MARKETCLAW_RELEASE_ID: "v1.0.0-rc8-gate",
  MARKETCLAW_SHARED_DATABASE_NETWORK: "marketclaw-existing-db-gate",
  MARKETCLAW_SHARED_STORAGE_VOLUME: "marketclaw-existing-storage-gate",
  MARKETCLAW_CANDIDATE_PORT: "3213",
} });

const fixture = read("deployment/shared-host/tests/fixtures/market.zhengmu.cn.rc5-inline.conf");
const INLINE = inlineFor(3202);
assert.equal(count(fixture, INLINE), EXPECTED_LOCATIONS);
// Keep the generated include outside the host's global *.conf include glob.
const includePath = "/www/server/panel/vhost/nginx/marketclaw-active-upstream.inc";
const migrated = transform(fixture, includePath, 3202);
assert.equal(count(migrated, INLINE), 0);
assert.equal(count(migrated, NAMED), EXPECTED_LOCATIONS);
assert.equal(transform(migrated, includePath, 3202), migrated, "migration must be idempotent");
assert.throws(() => transform(fixture.replace(INLINE, "proxy_pass http://127.0.0.1:9999;"), includePath, 3202), /unexpected nginx topology/);
assert.throws(() => transform(fixture, includePath, 3210), /unexpected nginx topology/);
assert.equal(fs.existsSync(path.join(profile, "nginx", "upstream-rc5-rollback.conf")), false, "stale fixed rollback template must be removed");
assert.equal(fs.existsSync(path.join(profile, "nginx", "upstream-rc8.conf")), false, "stale fixed candidate template must be removed");

const proxy = read("proxy.ts");
assert.match(proxy, /"\/api\/health"/);
assert.doesNotMatch(proxy, /"\/api\/build-info"/);
assert.match(read("app/api/health/route.ts"), /status: "ok"/);
assert.match(read("deployment/shared-host/scripts/health-check.sh"), /unauth_status/);
assert.match(read("deployment/shared-host/scripts/verify.sh"), /admin\.cookies[\s\S]*\/api\/build-info/);

const snapshot = read("deployment/shared-host/scripts/snapshot.sh");
const backup = read("deployment/shared-host/scripts/backup.sh");
for (const source of ["rc5-current", "rc8-current", "verified-active"]) assert.match(read("deployment/shared-host/scripts/common.sh"), new RegExp(source));
assert.match(snapshot, /environment-variable-names/);
assert.match(backup, /marketclaw_restore_verify_/);
assert.match(backup, /restoredTableCount/);
assert.doesNotMatch(`${snapshot}\n${backup}`, /printenv|set\s+-x|docker\s+system\s+prune/);

const deploy = read("deployment/shared-host/scripts/deploy.sh");
const common = read("deployment/shared-host/scripts/common.sh");
const healthCheck = read("deployment/shared-host/scripts/health-check.sh");
const environmentExample = read("deployment/shared-host/.env.example");
run(process.execPath, ["deployment/shared-host/tests/execution-root-contract.test.js"]);
run(process.execPath, ["deployment/shared-host/tests/readonly-query-contract.test.js"]);
run(process.execPath, ["deployment/shared-host/tests/sealed-readonly-query.test.js"]);
run(process.execPath, ["deployment/shared-host/tests/initial-readonly-preflight.test.js"]);
run(process.execPath, ["scripts/prisma-connection-exhaustion-acceptance.js"]);
for (const token of ["capacity_gate", "verify_sealed_predeploy_topology", "require_shared_database_topology", "MARKETCLAW_SHARED_STORAGE_VOLUME", "pull_with_retry", "offline", "verify_repo_digest"]) assert.match(deploy, new RegExp(token));
for (const token of ["MARKETCLAW_RELEASE_TAG", "MARKETCLAW_IMAGE_DIGEST", "MARKETCLAW_EXPECTED_REVISION", "verify_release_image_identity"]) assert.match(common, new RegExp(token));
for (const token of ["MARKETCLAW_ACTIVE_PORT", "MARKETCLAW_ROLLBACK_PORT", "MARKETCLAW_CANDIDATE_PORT", "MARKETCLAW_OCCUPIED_DARK_PORT", "MARKETCLAW_TOPOLOGY_VHOST_SHA256", "MARKETCLAW_MIGRATED_VHOST_SHA256", "verify_active_rollback_target"]) assert.match(common, new RegExp(token));
assert.match(deploy, /require_release_contract/);
assert.doesNotMatch(deploy, /RC8 tag is required|v1\.0\.0-rc8/);
assert.match(environmentExample, /^MARKETCLAW_RELEASE_TAG=$/m);
assert.match(environmentExample, /^MARKETCLAW_IMAGE_DIGEST=$/m);
assert.match(environmentExample, /^MARKETCLAW_EXPECTED_REVISION=$/m);
assert.match(environmentExample, /^MARKETCLAW_ACTIVE_PORT=$/m);
assert.match(environmentExample, /^MARKETCLAW_ROLLBACK_PORT=$/m);
assert.match(environmentExample, /^MARKETCLAW_CANDIDATE_PORT=$/m);
assert.match(environmentExample, /^MARKETCLAW_OCCUPIED_DARK_PORT=$/m);
assert.doesNotMatch(environmentExample, /MARKETCLAW_EXPECTED_RELEASE_TAG="v1\.0\.0-rc9"/);
assert.match(healthCheck, /prisma_migration_status/);
assert.match(healthCheck, /image_migration_names/);
assert.match(healthCheck, /database_completed_migration_names/);
assert.match(healthCheck, /database_migration_exception_counts/);
assert.match(healthCheck, /validate_migration_sets/);
assert.ok(healthCheck.indexOf("prisma_migration_status") < healthCheck.indexOf("validate_migration_sets"), "Prisma status must pass before migration sets are accepted");
assert.doesNotMatch(healthCheck, /migrationCount=(?:9|10)|expected=(?:9|10)|\[ "\$count" = (?:9|10) \]/);
assert.doesNotMatch(deploy, /compose (?:pull|up)[^\n]*postgres|docker build/);
assert.doesNotMatch(deploy, /nginx -s reload/);
const nginxAtomic = read("deployment/shared-host/scripts/nginx-atomic.sh");
const rollback = read("deployment/shared-host/scripts/rollback.sh");
const observe = read("deployment/shared-host/scripts/observe.sh");
assert.match(nginxAtomic, /restore_previous/);
assert.match(nginxAtomic, /switch-candidate/);
assert.match(nginxAtomic, /rollback-verified/);
assert.match(nginxAtomic, /verify_topology_vhost/);
assert.match(common, /MARKETCLAW_MIGRATED_VHOST_SHA256/);
assert.match(rollback, /SWITCH_MARKETCLAW_ONLY_TO_VERIFIED_ROLLBACK/);
assert.match(observe, /verify_topology_vhost/);
assert.match(observe, /MARKETCLAW_DEPLOYMENT_PHASE=rollback/);
assert.doesNotMatch(`${nginxAtomic}\n${rollback}\n${observe}\n${read("deployment/shared-host/tools/nginx-upstream-transform.js")}`, /3212/, "current production port must not be a permanent gate constant");
assert.doesNotMatch(observe, /continue-on-error|\|\|\s*true/);
assert.doesNotMatch(`${common}\n${deploy}\n${healthCheck}\n${nginxAtomic}\n${rollback}`, /127\.0\.0\.1:(?:3202|3210)/, "active deployment paths must not contain stale fixed ports");
assert.match(read("deployment/shared-host/tools/pm2-expected-services.js"), /classification === "required"/);
assert.doesNotMatch(read("deployment/shared-host/tools/pm2-expected-services.js"), /maxia-market/);

const migrations = fs.readdirSync(path.join(root, "prisma", "migrations"), { withFileTypes: true }).filter((entry) => entry.isDirectory() && fs.existsSync(path.join(root, "prisma", "migrations", entry.name, "migration.sql"))).map((entry) => entry.name).sort();
assert.ok(migrations.length > 0, "the reviewed migration set must not be empty");
assert.equal(new Set(migrations).size, migrations.length, "migration directory names must be unique");
run("git", ["cat-file", "-e", `${rc9Baseline}^{commit}`]);
const acceptedMainBaseline = "aaabe7dc6b7ae794aba38fae922fd7f3c4e883d8";
const splitGitNames = (value) => value.trim().split(/\r?\n/).filter(Boolean);
function protectedScopeNames() {
  const tracked = splitGitNames(run("git", ["diff", "--name-only", rc9Baseline, "--", "app", "components", "lib", "prisma/schema.prisma", "prisma/migrations", "proxy.ts", "Dockerfile"]));
  const untracked = splitGitNames(run("git", ["ls-files", "--others", "--exclude-standard", "--", "app", "components", "lib", "prisma/schema.prisma", "prisma/migrations", "proxy.ts", "Dockerfile"]));
  return [...new Set([...tracked, ...untracked])].sort();
}

function candidateScopeNames() {
  const tracked = splitGitNames(run("git", ["diff", "--name-only", acceptedMainBaseline]));
  const untracked = splitGitNames(run("git", ["ls-files", "--others", "--exclude-standard"]));
  return [...new Set([...tracked, ...untracked])].sort();
}
const RC8_REVIEWED_PROTECTED_FILES = [
  "app/admin/page.tsx",
  "app/api/admin/route.ts",
  "app/api/channel/wecom-context/route.ts",
  "app/api/customers/route.ts",
  "app/api/state/route.ts",
  "app/customers/new/page.tsx",
  "app/globals.css",
  "app/login/page.tsx",
  "app/page.tsx",
  "app/wecom-sidebar/action-log/page.tsx",
  "app/wecom-sidebar/advisor/page.tsx",
  "app/wecom-sidebar/arsenal/page.tsx",
  "app/wecom-sidebar/customer-sandbox/page.tsx",
  "components/battle-console.tsx",
  "components/session-actions.tsx",
  "components/wecom-channel-adapter.tsx",
  "lib/battle-store.ts",
  "lib/types.ts",
  "prisma/migrations/20260828090000_minimum_tenant_entry_flow/migration.sql",
  "prisma/schema.prisma"
];
const COMMERCIAL_READINESS_AUTHORIZED_FILES = [
  // User-authorized non-production content-supply integration. Exact scope, not a wildcard.
  "app/api/integrations/content-supply/v1/assets/route.ts",
  "app/api/arsenal/content-supply/route.ts",
  "components/content-supply-arsenal.tsx",
  "lib/integration/arsenal-envelope-v1.ts",
  "lib/integration/content-supply-intake.ts",
  "lib/integration/arsenal-access.ts",
  "lib/arena/project-arena-repository.ts",
  "prisma/migrations/20260903100000_content_supply_arsenal_intake/migration.sql",
  "proxy.ts",
  // Authorized post-RC8 commercial-readiness hardening: production-mode BusinessPack fixture rejection.
  "lib/arena/businesspack-studio-service.ts",
  // Authorized RC13 container security remediation: exact production Dockerfile only.
  "Dockerfile",
  // Authorized RC13 connection-exhaustion repair: one production singleton and fixed pool policy.
  "lib/prisma.ts",
  "lib/prisma-connection-policy.ts"
];
const ACCEPTED_SALES_WORKSPACE_PROTECTED_FILES = [
  "app/api/battle/analyze/route.ts",
  "app/api/battle/record/route.ts",
  "app/api/businesspack-studio/route.ts",
  "app/api/customers/[id]/route.ts",
  "app/businesspack-studio/page.tsx",
  "app/businesspack-studio/studio.module.css",
  "app/layout.tsx",
  "app/wecom-sidebar/cnas-sales/page.tsx",
  "app/wecom-sidebar/cnas/page.tsx",
  "components/action-log-form.tsx",
  "components/businesspack-studio.tsx",
  "lib/ai/reasoning-v3-shadow.ts",
  "lib/arena/canonical-snapshot.ts",
  "lib/arena/knowledge-storage-contract.ts",
  "lib/arena/release-contract.ts",
  "lib/arena/studio-contract.ts",
  "lib/arena/thin-arena-service.ts",
  "lib/arena/thin-authoring-service.ts",
  "lib/arena/thin-release-service.ts",
  "lib/arena/trusted-gate-report.ts",
  "lib/internal-metadata-guard.ts"
];
const ACCEPTED_MAIN_ALIGNED_CANDIDATE_FILES = [
  "app/api/battle/analyze/route.ts",
  "app/api/battle/record/route.ts",
  "app/api/businesspack-studio/route.ts",
  "app/api/customers/[id]/route.ts",
  "app/businesspack-studio/page.tsx",
  "app/businesspack-studio/studio.module.css",
  "app/customers/new/page.tsx",
  "app/globals.css",
  "app/layout.tsx",
  "app/page.tsx",
  "app/wecom-sidebar/action-log/page.tsx",
  "app/wecom-sidebar/advisor/page.tsx",
  "app/wecom-sidebar/cnas-sales/page.tsx",
  "app/wecom-sidebar/cnas/page.tsx",
  "app/wecom-sidebar/customer-sandbox/page.tsx",
  "components/action-log-form.tsx",
  "components/battle-console.tsx",
  "components/businesspack-studio.tsx",
  "components/session-actions.tsx",
  "components/wecom-channel-adapter.tsx",
  "docs/version-history/2026-09-07-main-aligned-sales-workspace-candidate-v1.md",
  "docs/version-history/INDEX.md",
  "lib/ai/reasoning-v3-shadow.ts",
  "lib/arena/businesspack-studio-service.ts",
  "lib/arena/canonical-snapshot.ts",
  "lib/arena/knowledge-storage-contract.ts",
  "lib/arena/project-arena-repository.ts",
  "lib/arena/release-contract.ts",
  "lib/arena/studio-contract.ts",
  "lib/arena/thin-arena-service.ts",
  "lib/arena/thin-authoring-service.ts",
  "lib/arena/thin-release-service.ts",
  "lib/arena/trusted-gate-report.ts",
  "lib/battle-store.ts",
  "lib/internal-metadata-guard.ts",
  "lib/types.ts",
  "package.json",
  "scripts/anti-overfitting-acceptance.js",
  "scripts/business-pack-grounding-acceptance.js",
  "scripts/cnas-real-sales-issues-acceptance.js",
  "scripts/commercial-readiness-contract-acceptance.js",
  "scripts/content-supply-regression.test.js",
  "scripts/current-turn-binding-browser-acceptance.js",
  "scripts/customer-context-acceptance.js",
  "scripts/deep-product-browser-acceptance.js",
  "scripts/fixtures/arena/original-materials-overview.md",
  "scripts/fixtures/arena/original-materials-pilot.d.ts",
  "scripts/fixtures/arena/original-materials-pilot.js",
  "scripts/fixtures/arena/original-materials-sales-notes.txt",
  "scripts/http-loop-acceptance.js",
  "scripts/local-loop-acceptance.js",
  "scripts/multi-enterprise-browser-isolation-acceptance.js",
  "scripts/p0-internal-metadata-acceptance.js",
  "scripts/pilot-multi-user-acceptance.js",
  "scripts/project-arena-sequence1-acceptance.js",
  "scripts/project-arena-sequence2-acceptance.js",
  "scripts/project-arena-sequence3-acceptance.js",
  "scripts/project-arena-snapshot-acceptance.js",
  "scripts/rc11-api-state-tenant-contract-acceptance.js",
  "scripts/recommendation-copywriting-browser-acceptance.js",
  "scripts/ui-phase1-contract-acceptance.js",
  "scripts/verify-marketclaw.js",
  "tsconfig.json"
];
const CI_GATE_GOVERNANCE_FILES = [
  "docs/version-history/2026-09-07-accepted-sales-workspace-ci-gates-v1.md",
  "scripts/fast-sales-mode-acceptance.js",
  "scripts/rc8-shared-host-gate.js"
];
// Exact user-authorized release-only increment; product baseline remains frozen.
const RELEASE_COMPATIBILITY_BASELINE = "605e5f5a543561d376938945ee3511a5709f5671";
const RELEASE_COMPATIBILITY_FILES = [
  "deployment/shared-host/scripts/common.sh",
  "deployment/shared-host/READONLY_QUERY_AUTHORITY.properties",
  "deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties",
  "scripts/rc8-shared-host-gate.js",
  "docs/version-history/2026-09-08-stable-release-tag-compatibility-v1.md",
  "docs/version-history/INDEX.md"
];
const FORMAL_IDENTITY_FILES = [
  "deployment/shared-host/README.md",
  "deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties",
  "deployment/shared-host/release/EXTERNAL_IDENTITY_OBJECT_LOCK.properties",
  "deployment/shared-host/release/OFFICIAL_ACTIONS_ARTIFACT_9735933644.zip.b64",
  "deployment/shared-host/release/OFFICIAL_RELEASE_MANIFEST.json",
  "deployment/shared-host/release/RC13_APPLICATION_IDENTITY_AUTHORITY.properties",
  "deployment/shared-host/release/RELEASE_MANIFEST_DOWNLOAD_EVIDENCE.json",
  "deployment/shared-host/release/RELEASE_MANIFEST_IDENTITY_AUTHORITY.properties",
  "deployment/shared-host/tests/fixture-runtime-closure.test.js",
  "deployment/shared-host/tests/package-provenance-fail-closed.test.js",
  "deployment/shared-host/tests/release-manifest-identity-authority.test.js",
  "deployment/shared-host/tools/package-provenance.js",
  "deployment/shared-host/tools/verify-final-package.js",
  "deployment/shared-host/tools/verify-release-manifest-authority.js",
  "scripts/rc8-shared-host-gate.js"
];
// Exact accepted sales-assistant polish increment; no directory-wide permission.
const SALES_ASSISTANT_POLISH_FILES = [
  "app/globals.css",
  "components/battle-console.tsx",
  "docs/acceptance/2026-09-12-sales-assistant-polish/REPORT.md",
  "docs/acceptance/2026-09-12-sales-assistant-polish/factual-grounding.json",
  "docs/acceptance/2026-09-12-sales-assistant-polish/fast-sales.json",
  "docs/acceptance/2026-09-12-sales-assistant-polish/output-quality.json",
  "docs/acceptance/2026-09-12-sales-assistant-polish/sales-output.json",
  "docs/acceptance/2026-09-12-sales-assistant-polish/typecheck.json",
  "docs/version-history/2026-09-12-sales-assistant-polish-v1.md",
  "docs/version-history/INDEX.md",
  "lib/battle-store.ts",
  "lib/internal-metadata-guard.ts",
  "scripts/rc-output-quality-acceptance.js",
  "scripts/sales-assistant-polish-acceptance.js"
];
// Exact audited WeCom third-party SaaS authorization increment from d351539f.
const WECOM_THIRD_PARTY_AUTH_FILES = [
  ".github/workflows/v1-ci.yml",
  ".github/workflows/v1-release-gate.yml",
  ".env.example",
  "app/admin/page.tsx",
  "app/api/admin/wecom-bindings/route.ts",
  "app/api/channel/wecom-context/route.ts",
  "app/api/wecom/command/route.ts",
  "app/api/wecom/events/route.ts",
  "app/api/wecom/install/callback/route.ts",
  "app/api/wecom/install/route.ts",
  "app/api/wecom/js-sdk-signature/route.ts",
  "app/api/wecom/oauth/callback/route.ts",
  "app/api/wecom/oauth/start/route.ts",
  "app/customers/new/page.tsx",
  "app/wecom/page.tsx",
  "app/wecom/status/page.tsx",
  "components/wecom-channel-adapter.tsx",
  "deployment/shared-host/.env.example",
  "docs/operations/WECOM_THIRD_PARTY_FIRST_AUTH_NGINX_PLAN.md",
  "docs/version-history/2026-09-14-wecom-third-party-first-auth-v1.md",
  "docs/version-history/2026-09-20-wecom-install-recovery-v1.md",
  "docs/version-history/INDEX.md",
  "lib/wecom/authorization-service.ts",
  "lib/wecom/browser-state.ts",
  "lib/wecom/callback-service-adapter.ts",
  "lib/wecom/configuration.ts",
  "lib/wecom/provider-client.ts",
  "lib/wecom/secret-store.ts",
  "package-lock.json",
  "package.json",
  "prisma/migrations/20260914090000_wecom_third_party_authorization/migration.sql",
  "prisma/migrations/20260920143000_wecom_authorization_attempt/migration.sql",
  "prisma/schema.prisma",
  "proxy.ts",
  "scripts/customer-context-acceptance.js",
  "scripts/scope-guard.js",
  "scripts/verify-marketclaw.js",
  "scripts/wecom-sidebar-acceptance.js",
  "scripts/wecom-authorization-process-worker.js",
  "scripts/wecom-third-party-acceptance.js"
];
const WECOM_THIRD_PARTY_AUTH_PROTECTED_FILES = WECOM_THIRD_PARTY_AUTH_FILES.filter((file) =>
  /^(?:app|components|lib)\//.test(file) ||
  file === "prisma/schema.prisma" ||
  file.startsWith("prisma/migrations/") ||
  file === "proxy.ts" ||
  file === "Dockerfile"
);
// Exact audited v1.1.1 enterprise knowledge increment from PR #44; no directory-wide permission.
const KNOWLEDGE_V1_FILES = [
  ".env.example",
  "app/admin/page.tsx",
  "app/api/admin/knowledge/route.ts",
  "app/api/admin/route.ts",
  "app/globals.css",
  "components/admin-knowledge-panel.tsx",
  "components/battle-console.tsx",
  "docs/acceptance/marketclaw-knowledge-mvp-acceptance.md",
  "docs/acceptance/marketclaw-yuanpei-knowledge-configuration-acceptance.md",
  "docs/version-history/2026-09-15-enterprise-knowledge-mvp-v1.md",
  "docs/version-history/2026-09-15-yuanpei-knowledge-configuration-acceptance-v1.md",
  "docs/version-history/INDEX.md",
  "lib/battle-store.ts",
  "lib/knowledge/knowledge-mvp.ts",
  "lib/types.ts",
  "package.json",
  "scripts/knowledge-mvp-acceptance.js",
  "scripts/knowledge-mvp-browser-acceptance.js",
  "scripts/knowledge-mvp-postgres-acceptance.js"
];
const KNOWLEDGE_V1_PROTECTED_FILES = KNOWLEDGE_V1_FILES.filter((file) => /^(?:app|components|lib)\//.test(file));
// Exact owner-approved v1.1.2 admin UI and its route-aligned acceptance files.
const ADMIN_CONSOLE_V112_FILES = [
  ".gitignore",
  "app/admin/admin.css",
  "app/admin/knowledge/page.tsx",
  "app/admin/layout.tsx",
  "app/admin/materials/page.tsx",
  "app/admin/members/page.tsx",
  "app/admin/page.tsx",
  "app/api/admin/knowledge/route.ts",
  "app/api/admin/route.ts",
  "components/admin-knowledge-panel.tsx",
  "components/admin/admin-shell.tsx",
  "components/session-actions.tsx",
  "docs/acceptance/2026-09-15-admin-console-v112.md",
  "docs/acceptance/2026-09-15-v112-release-preparation.md",
  "docs/version-history/2026-09-15-admin-console-v112.md",
  "docs/version-history/2026-09-15-v112-release-preparation.md",
  "docs/version-history/INDEX.md",
  "scripts/admin-console-acceptance.js",
  "scripts/admin-console-render-preview.js",
  "scripts/auth-mode-acceptance.js",
  "scripts/customer-context-acceptance.js",
  "scripts/pilot-multi-user-acceptance.js",
  "scripts/deep-product-browser-acceptance.js",
  "scripts/knowledge-mvp-browser-acceptance.js",
  "scripts/rc8-shared-host-gate.js"
];
const ADMIN_CONSOLE_V112_PROTECTED_FILES = ADMIN_CONSOLE_V112_FILES.filter(file => /^(?:app|components|lib)\//.test(file));
const WECOM_INSTALL_RECOVERY_FILES = [
  ".github/workflows/v1-ci.yml",
  ".github/workflows/v1-release-gate.yml",
  "app/api/wecom/command/route.ts",
  "app/api/wecom/events/route.ts",
  "app/api/wecom/install/callback/route.ts",
  "app/wecom/status/page.tsx",
  "docs/version-history/2026-09-20-wecom-install-recovery-v1.md",
  "docs/version-history/INDEX.md",
  "lib/wecom/authorization-service.ts",
  "prisma/migrations/20260920143000_wecom_authorization_attempt/migration.sql",
  "prisma/schema.prisma",
  "scripts/rc8-shared-host-gate.js",
  "scripts/wecom-authorization-process-worker.js",
  "scripts/wecom-third-party-acceptance.js"
];
assert.equal(WECOM_INSTALL_RECOVERY_FILES.length, 14, "WeCom install recovery must contain exactly fourteen files");
assert.equal(new Set(WECOM_INSTALL_RECOVERY_FILES).size, 14, "WeCom install recovery allowlist must not contain duplicates");
const V111_RELEASE_BASELINE = "1525c6bdef47e73af5b64138e551ade33a8ebc42";
const V113_RELEASE_BASELINE = "e6d6224b8be3485da8eb47352e1f7bee44916411";
const v113ReleaseChanges = splitGitNames(run("git", ["diff", "--name-only", V111_RELEASE_BASELINE, V113_RELEASE_BASELINE])).sort();
assert.deepEqual(v113ReleaseChanges, [...new Set([...ADMIN_CONSOLE_V112_FILES, ...WECOM_INSTALL_RECOVERY_FILES])].sort(), "v1.1.1 through v1.1.3 must contain only the approved admin UI and exact WeCom install recovery increments");
assert.equal(new Set(ADMIN_CONSOLE_V112_FILES).size, ADMIN_CONSOLE_V112_FILES.length);

// Exact owner-approved v1.1.4 platform/enterprise administration increment from PR #49.
// The baseline includes v1.1.3 and its two read-only production record updates on main.
const PLATFORM_ENTERPRISE_V114_BASELINE = "10a5e215ff5184e83d1ebf447027e9fb433ab392";
const PLATFORM_ENTERPRISE_V114_FILES = [
  "app/admin/admin.css",
  "app/admin/members/page.tsx",
  "app/api/admin/route.ts",
  "app/api/auth/login/route.ts",
  "app/api/platform/enterprises/route.ts",
  "app/login/page.tsx",
  "app/platform/layout.tsx",
  "app/platform/page.tsx",
  "docs/version-history/2026-09-21-v113-production-release.md",
  "docs/version-history/INDEX.md",
  "lib/admin/member-management.ts",
  "lib/auth-mode.ts",
  "lib/auth/session.ts",
  "lib/platform/enterprise-provisioning.ts",
  "package.json",
  "prisma/migrations/20260921143000_platform_enterprise_admin_loop/migration.sql",
  "prisma/schema.prisma",
  "scripts/auth-mode-acceptance.js",
  "scripts/enterprise-platform-loop-acceptance.js",
  "scripts/init-platform-admin.js",
  "scripts/pilot-multi-user-acceptance.js",
  "scripts/rc8-shared-host-gate.js",
  "scripts/security-patch-contract.test.js"
];
assert.equal(PLATFORM_ENTERPRISE_V114_FILES.length, 23, "v1.1.4 platform/enterprise scope must contain exactly twenty-three files");
assert.equal(new Set(PLATFORM_ENTERPRISE_V114_FILES).size, 23, "v1.1.4 platform/enterprise scope must not contain duplicates");
function assertPlatformEnterpriseV114Scope(actual, baseline = PLATFORM_ENTERPRISE_V114_BASELINE) {
  assert.equal(baseline, PLATFORM_ENTERPRISE_V114_BASELINE, "v1.1.4 platform/enterprise scope must use the fixed reviewed main baseline");
  assert.deepEqual(actual, [...PLATFORM_ENTERPRISE_V114_FILES].sort(), "v1.1.4 platform/enterprise scope must contain only the exact owner-approved files");
}
const platformEnterpriseV114Changes = [...new Set([
  ...splitGitNames(run("git", ["diff", "--name-only", PLATFORM_ENTERPRISE_V114_BASELINE])),
  ...splitGitNames(run("git", ["ls-files", "--others", "--exclude-standard"]))
])].sort();
const RECOVERY_RC3_FILES = [...PLATFORM_ENTERPRISE_V114_FILES,
  "app/api/state/route.ts",
  "Dockerfile",
  "prisma/migrations/20260921170000_user_auth_version/migration.sql",
  "scripts/recover-yuanpei-accounts.js",
  "scripts/yuanpei-recovery-acceptance.js",
  "scripts/yuanpei-recovery-postgres.js"
].sort();
function assertRecoveryRc3Scope(actual, baseline = PLATFORM_ENTERPRISE_V114_BASELINE) {
  assert.equal(baseline, PLATFORM_ENTERPRISE_V114_BASELINE, "recovery rc3 requires fixed reviewed main baseline");
  assert.deepEqual(actual, RECOVERY_RC3_FILES, "recovery rc3 requires only the exact owner-approved files");
}
assert.equal(new Set(RECOVERY_RC3_FILES).size, 29);
const hasRecoveryMigration = platformEnterpriseV114Changes.includes("prisma/migrations/20260921170000_user_auth_version/migration.sql");
if (!p0Scope && !isOAuthDiagnosticsMode && !isHandoffMaintenanceMode) {
  if (hasRecoveryMigration) assertRecoveryRc3Scope(platformEnterpriseV114Changes);
  else assertPlatformEnterpriseV114Scope(platformEnterpriseV114Changes);
}
assertPlatformEnterpriseV114Scope([...PLATFORM_ENTERPRISE_V114_FILES].sort());
assert.throws(() => assertPlatformEnterpriseV114Scope([...PLATFORM_ENTERPRISE_V114_FILES, "app/__unauthorized_v114_scope__.ts"].sort()), /only the exact owner-approved files/);
assert.throws(() => assertRecoveryRc3Scope([...RECOVERY_RC3_FILES, "app/__unauthorized_v114_scope__.ts"].sort()), /only the exact owner-approved files/);
assert.throws(() => assertRecoveryRc3Scope([...RECOVERY_RC3_FILES, "prisma/migrations/20990101000000_unapproved/migration.sql"].sort()), /only the exact owner-approved files/);
assert.throws(() => assertRecoveryRc3Scope(RECOVERY_RC3_FILES, V113_RELEASE_BASELINE), /fixed reviewed main baseline/);
const TOPOLOGY_BASELINE = "c773cf7428fccd246103bb00cce76d776b251de7";
const SECURITY_PATCH_FILES = [
  "package.json", "package-lock.json", "scripts/security-patch-contract.test.js",
  "docs/version-history/2026-09-09-next-sharp-security-patch-v1.md"
];
const TOPOLOGY_FILES = [
  "deployment/shared-host/scripts/common.sh", "deployment/shared-host/scripts/backup.sh",
  "deployment/shared-host/scripts/deploy.sh", "deployment/shared-host/scripts/snapshot.sh",
  "deployment/shared-host/scripts/nginx-atomic.sh", "deployment/shared-host/scripts/rollback.sh", "deployment/shared-host/scripts/observe.sh",
  "deployment/shared-host/tools/nginx-upstream-transform.js",
  "deployment/shared-host/tools/nginx-recovery.js",
  "deployment/shared-host/tools/observation-decision.js",
  "deployment/shared-host/tests/topology-recovery-chain.test.js",
  "deployment/shared-host/tools/runtime-dependency-lock.js",
  "deployment/shared-host/tests/nginx-named-topology.test.js",
  "deployment/shared-host/tests/final-package-execution-contract.test.js",
  "deployment/shared-host/tests/rollback-package.test.js",
  "deployment/shared-host/READONLY_QUERY_AUTHORITY.properties", "deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties",
  "deployment/shared-host/README.md", "scripts/rc8-shared-host-gate.js", "scripts/scope-guard.js",
  "docs/version-history/2026-09-08-strict-named-topology-gate-v1.md", "docs/version-history/2026-09-08-dynamic-topology-state-contract-v1.md", "docs/version-history/2026-09-09-topology-recovery-chain-v1.md", "docs/version-history/INDEX.md"
];
if (!p0Scope && !isOAuthDiagnosticsMode && !isHandoffMaintenanceMode) assert.deepEqual([...new Set([
  ...splitGitNames(run("git", ["diff", "--name-only", TOPOLOGY_BASELINE])),
  ...splitGitNames(run("git", ["ls-files", "--others", "--exclude-standard"]))
])].sort(), [...new Set([...TOPOLOGY_FILES, ...SECURITY_PATCH_FILES, ...FORMAL_IDENTITY_FILES, ...SALES_ASSISTANT_POLISH_FILES, ...WECOM_THIRD_PARTY_AUTH_FILES, ...KNOWLEDGE_V1_FILES, ...ADMIN_CONSOLE_V112_FILES, ...PLATFORM_ENTERPRISE_V114_FILES])].sort(), "only the exact reviewed topology, security, identity, sales polish, WeCom authorization, knowledge V1 and platform/enterprise increments may change after merged PR39");
const releaseIncrement = [...new Set([
  ...splitGitNames(run("git", ["diff", "--name-only", RELEASE_COMPATIBILITY_BASELINE])),
  ...splitGitNames(run("git", ["ls-files", "--others", "--exclude-standard"]))
])].sort();
if (!p0Scope && !isOAuthDiagnosticsMode && !isHandoffMaintenanceMode) assert.deepEqual(releaseIncrement, [...new Set([...RELEASE_COMPATIBILITY_FILES, ...TOPOLOGY_FILES, ...SECURITY_PATCH_FILES, ...FORMAL_IDENTITY_FILES, ...SALES_ASSISTANT_POLISH_FILES, ...WECOM_THIRD_PARTY_AUTH_FILES, ...KNOWLEDGE_V1_FILES, ...ADMIN_CONSOLE_V112_FILES, ...PLATFORM_ENTERPRISE_V114_FILES])].sort(), "release compatibility and accepted increments must not change unrelated files");
assert.equal(ACCEPTED_MAIN_ALIGNED_CANDIDATE_FILES.length, 63, "accepted candidate allowlist must contain exactly 63 files");
assert.equal(new Set(ACCEPTED_MAIN_ALIGNED_CANDIDATE_FILES).size, 63, "accepted candidate allowlist must not contain duplicates");
assert.equal(ACCEPTED_SALES_WORKSPACE_PROTECTED_FILES.length, 21, "accepted protected-scope increment must contain exactly 21 files");
assert.equal(CI_GATE_GOVERNANCE_FILES.length, 3, "CI governance increment must contain exactly three files");
assert.equal(WECOM_THIRD_PARTY_AUTH_FILES.length, 40, "audited WeCom authorization increment must contain exactly 40 files");
assert.equal(new Set(WECOM_THIRD_PARTY_AUTH_FILES).size, 40, "audited WeCom authorization increment must not contain duplicates");
assert.equal(WECOM_THIRD_PARTY_AUTH_PROTECTED_FILES.length, 24, "audited WeCom protected-scope increment must contain exactly 24 files");
assert.equal(KNOWLEDGE_V1_FILES.length, 19, "audited knowledge V1 increment must contain exactly 19 files");
assert.equal(new Set(KNOWLEDGE_V1_FILES).size, 19, "audited knowledge V1 increment must not contain duplicates");
assert.equal(KNOWLEDGE_V1_PROTECTED_FILES.length, 9, "audited knowledge V1 protected-scope increment must contain exactly 9 files");
const PLATFORM_ENTERPRISE_V114_PROTECTED_FILES = PLATFORM_ENTERPRISE_V114_FILES.filter((file) =>
  /^(?:app|components|lib)\//.test(file) ||
  file === "prisma/schema.prisma" ||
  file.startsWith("prisma/migrations/") ||
  file === "proxy.ts" ||
  file === "Dockerfile"
);
const EXPECTED_PROTECTED_SCOPE = [...new Set([...RC8_REVIEWED_PROTECTED_FILES, ...COMMERCIAL_READINESS_AUTHORIZED_FILES, ...ACCEPTED_SALES_WORKSPACE_PROTECTED_FILES, ...WECOM_THIRD_PARTY_AUTH_PROTECTED_FILES, ...KNOWLEDGE_V1_PROTECTED_FILES, ...ADMIN_CONSOLE_V112_PROTECTED_FILES, ...PLATFORM_ENTERPRISE_V114_PROTECTED_FILES])].sort();
const EXPECTED_CANDIDATE_SCOPE = [...new Set([...ACCEPTED_MAIN_ALIGNED_CANDIDATE_FILES, ...CI_GATE_GOVERNANCE_FILES, ...RELEASE_COMPATIBILITY_FILES, ...TOPOLOGY_FILES, ...SECURITY_PATCH_FILES, ...FORMAL_IDENTITY_FILES, ...SALES_ASSISTANT_POLISH_FILES, ...WECOM_THIRD_PARTY_AUTH_FILES, ...KNOWLEDGE_V1_FILES, ...ADMIN_CONSOLE_V112_FILES, ...PLATFORM_ENTERPRISE_V114_FILES])].sort();
const FORBIDDEN_CANDIDATE_PATH = /(^|\/)(?:\.env(?:\.|$)|PGDATA(?:\/|$)|node_modules(?:\/|$)|\.next(?:\/|$)|dist(?:\/|$)|build(?:\/|$)|coverage(?:\/|$)|logs?(?:\/|$)|screenshots?(?:\/|$)|acceptance-(?:snapshots?|artifacts?)(?:\/|$))|\.(?:db|sqlite3?|dump|bak|log|png|jpe?g|gif|webp|pem|key|p12|pfx)$|(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$|^prisma\/migrations\/|^deployment\/|^\.github\/workflows\/|^Dockerfile$/i;
function assertProtectedScope(actual) {
  assert.deepEqual(actual, EXPECTED_PROTECTED_SCOPE, "only exact reviewed files may differ from RC9 in protected runtime scope");
}
function assertCandidateScope(actual) {
  assert.equal(actual.find((name) => FORBIDDEN_CANDIDATE_PATH.test(name) && !RELEASE_COMPATIBILITY_FILES.includes(name) && !TOPOLOGY_FILES.includes(name) && !SECURITY_PATCH_FILES.includes(name) && !FORMAL_IDENTITY_FILES.includes(name) && !WECOM_THIRD_PARTY_AUTH_FILES.includes(name) && !KNOWLEDGE_V1_FILES.includes(name) && !PLATFORM_ENTERPRISE_V114_FILES.includes(name)), undefined, "candidate scope contains a forbidden artifact, dependency lock, migration or deployment path");
  assert.deepEqual(actual, EXPECTED_CANDIDATE_SCOPE, "only the accepted 63-file candidate and exact CI governance files may differ from the fixed main baseline");
}
if (policyScope) {
  process.stdout.write(JSON.stringify(policyScope.verifyCandidate(root)) + '\n');
  process.stdout.write(run(process.execPath, ['--test', 'scripts/wecom-p0-release-scope.test.js']));
  process.stdout.write(run(process.execPath, ['--test', 'deployment/shared-host/tests/deploy-one-click.test.js']));
} else if (p0Scope) {
  process.stdout.write(JSON.stringify(p0Scope.verifyCommittedCandidate(run, scopeArgs[1])) + '\n');
  process.stdout.write(run(process.execPath, ['--test', 'scripts/wecom-p0-release-scope.test.js']));
  process.stdout.write(run(process.execPath, ['--test', 'deployment/shared-host/tests/deploy-one-click.test.js']));
} else {
assertProtectedScope(protectedScopeNames());
assertCandidateScope(candidateScopeNames());

const negativeScopeProbe = path.join(root, "app", "__rc9_allowlist_negative_probe__.ts");
assert.equal(fs.existsSync(negativeScopeProbe), false, "negative allowlist probe path must start absent");
try {
  fs.writeFileSync(negativeScopeProbe, "export const unauthorizedScopeProbe = true;\n", "utf8");
  assert.throws(() => assertProtectedScope(protectedScopeNames()), /only exact reviewed files/);
  assert.throws(() => assertCandidateScope(candidateScopeNames()), /only the accepted 63-file candidate/);
} finally {
  fs.rmSync(negativeScopeProbe, { force: true });
}
assertProtectedScope(protectedScopeNames());
assertCandidateScope(candidateScopeNames());

}
process.stdout.write(run(process.execPath, [policyScope ? path.join(__dirname, 'security-patch-contract.test.js') : 'scripts/security-patch-contract.test.js', ...scopeArgs]));

const shell = process.platform === "win32" ? path.join(process.env.ProgramFiles || "C:\\Program Files", "Git", "bin", "sh.exe") : "sh";
const bash = process.platform === "win32" ? path.join(process.env.ProgramFiles || "C:\\Program Files", "Git", "bin", "bash.exe") : "bash";
const toShellPath = (value) => process.platform === "win32" ? value.replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`).replace(/\\/g, "/") : value;
function shellResult(fragment, env = process.env, args = []) {
  return spawnSync(shell, ["-c", fragment, "marketclaw-contract-test", ...args], { cwd: root, encoding: "utf8", env });
}
function assertShellPass(fragment, env, args = []) {
  const result = shellResult(fragment, env, args);
  assert.equal(result.status, 0, `shell contract unexpectedly failed\n${result.stdout || ""}\n${result.stderr || ""}`);
}
function assertShellFailure(fragment, env, args = []) {
  const result = shellResult(fragment, env, args);
  assert.notEqual(result.status, 0, `shell contract unexpectedly passed\n${result.stdout || ""}\n${result.stderr || ""}`);
}
for (const name of fs.readdirSync(path.join(profile, "scripts")).filter((name) => name.endsWith(".sh"))) {
  const declaredInterpreter = read(`deployment/shared-host/scripts/${name}`).startsWith("#!/usr/bin/env bash") ? bash : shell;
  run(declaredInterpreter, ["-n", path.join(profile, "scripts", name)]);
}
run("node", [path.join(profile, "tests", "observation-decision.test.js")]);
run("node", [path.join(profile, "tests", "rollback-package.test.js")]);
run("node", [path.join(profile, "tests", "nginx-named-topology.test.js")]);
run("node", [path.join(profile, "tests", "topology-recovery-chain.test.js")]);
run("node", [path.join(profile, "tests", "security-boundary-acceptance.test.js")]);
run("node", [path.join(profile, "tests", "api-gate-observable.test.js")]);
run("node", [path.join(profile, "tests", "final-package-execution-contract.test.js")]);
run("node", [path.join(profile, "tests", "candidate-transport-orchestrator.test.js")]);
run("node", [path.join(profile, "tests", "fixture-stage-observable.test.js")]);
run("node", [path.join(profile, "tests", "fixture-runtime-closure.test.js")]);
run("node", [path.join(profile, "tests", "fixture-runner-contract.test.js")]);
run("node", [path.join(profile, "tests", "package-provenance-fail-closed.test.js")]);

const syntheticPm2 = JSON.stringify([{ name: "required-service", pm2_env: { status: "online", SECRET: "must-not-leak" } }, { name: "maxia-market", pm2_env: { status: "stopped" } }]);
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "marketclaw-rc8-gate-"));
try {
  const stubBin = path.join(temporary, "bin");
  fs.mkdirSync(stubBin);
  const dockerStub = path.join(stubBin, process.platform === "win32" ? "docker" : "docker");
  fs.writeFileSync(dockerStub, `#!/usr/bin/env sh
set -eu
[ "$1" = image ] && [ "$2" = inspect ] || exit 90
case "$*" in
  *RepoDigests*) printf '["ghcr.io/example/marketclaw@%s"]\\n' "$SYNTHETIC_REGISTRY_DIGEST" ;;
  *org.opencontainers.image.revision*) printf '%s\\n' "$SYNTHETIC_OCI_REVISION" ;;
  *org.opencontainers.image.version*) printf '%s\\n' "$SYNTHETIC_OCI_VERSION" ;;
  *) exit 91 ;;
esac
`);
  fs.chmodSync(dockerStub, 0o755);
  const ssStub = path.join(stubBin, "ss");
  fs.writeFileSync(ssStub, `#!/usr/bin/env sh
set -eu
if [ -n "\${SYNTHETIC_LISTEN_PORT-}" ]; then printf 'LISTEN 0 128 127.0.0.1:%s 0.0.0.0:*\\n' "$SYNTHETIC_LISTEN_PORT"; fi
`);
  fs.chmodSync(ssStub, 0o755);
  const contractFragment = '. "./deployment/shared-host/scripts/common.sh"; require_release_contract';
  const identityFragment = '. "./deployment/shared-host/scripts/common.sh"; verify_release_image_identity';
  const contractTag = "v1.0.0-rc77";
  const contractDigest = `sha256:${syntheticDigest}`;
  const contractRevision = "2".repeat(40);
  const contractEnv = {
    ...process.env,
    PATH: `${stubBin}${path.delimiter}${process.env.PATH || ""}`,
    MARKETCLAW_RELEASE_ID: contractTag,
    MARKETCLAW_RELEASE_TAG: contractTag,
    MARKETCLAW_IMAGE_DIGEST: contractDigest,
    MARKETCLAW_EXPECTED_REVISION: contractRevision,
    MARKETCLAW_IMAGE: `ghcr.io/example/marketclaw@${contractDigest}`,
    SYNTHETIC_REGISTRY_DIGEST: contractDigest,
    SYNTHETIC_OCI_REVISION: contractRevision,
    SYNTHETIC_OCI_VERSION: contractTag
  };
  assertShellPass(contractFragment, contractEnv);
  for (const missing of ["MARKETCLAW_RELEASE_TAG", "MARKETCLAW_IMAGE_DIGEST", "MARKETCLAW_EXPECTED_REVISION"]) {
    const missingEnv = { ...contractEnv };
    delete missingEnv[missing];
    assertShellFailure(contractFragment, missingEnv);
  }
  assertShellFailure(contractFragment, { ...contractEnv, MARKETCLAW_RELEASE_TAG: "latest", MARKETCLAW_RELEASE_ID: "latest" });
  assertShellFailure(contractFragment, { ...contractEnv, MARKETCLAW_IMAGE_DIGEST: "sha256:short" });
  assertShellFailure(contractFragment, { ...contractEnv, MARKETCLAW_EXPECTED_REVISION: "abc123" });
  assertShellFailure(contractFragment, { ...contractEnv, MARKETCLAW_IMAGE: "ghcr.io/example/marketclaw:latest" });
  assertShellPass(identityFragment, contractEnv);
  assertShellFailure(identityFragment, { ...contractEnv, SYNTHETIC_REGISTRY_DIGEST: `sha256:${"3".repeat(64)}` });
  assertShellFailure(identityFragment, { ...contractEnv, SYNTHETIC_OCI_VERSION: "v1.0.0-rc78" });
  assertShellFailure(identityFragment, { ...contractEnv, SYNTHETIC_OCI_REVISION: "4".repeat(40) });

  const { loadTypescriptModule } = require(path.join(root, 'scripts/typescript-module-loader'));
  const { createReleaseIdentity } = loadTypescriptModule(path.join(root, "lib/release-identity.ts"));
  const workflow = read(".github/workflows/release-image.yml");
  const workflowPattern = workflow.match(/if \[\[ ! "\$release_tag" =~ (.+) \]\]; then/)[1];
  for (const [tag, prerelease] of [["v1.0.0", "false"], ["v12.34.56", "false"], ["v1.0.0-rc1", "true"], ["v12.34.56-rc123", "true"]]) {
    const tagEnv = { ...contractEnv, MARKETCLAW_RELEASE_TAG: tag, MARKETCLAW_RELEASE_ID: tag, SYNTHETIC_OCI_VERSION: tag, release_prerelease: prerelease === "true" ? "false" : "true" };
    // Exercise the existing workflow's actual format expression without running Actions.
    run(bash, ["-c", `release_tag="$MARKETCLAW_RELEASE_TAG"; [[ "$release_tag" =~ ${workflowPattern} ]]`], { env: tagEnv });
    const result = shellResult(`${contractFragment}; printf '%s' "$release_prerelease"`, tagEnv);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, prerelease, "classification must derive from the validated tag");
    assertShellPass(identityFragment, tagEnv);
    assert.equal(createReleaseIdentity({ MARKETCLAW_BUILD_COMMIT: contractRevision, MARKETCLAW_RELEASE_TAG: tag }).releaseTag, tag);
    assertShellFailure(identityFragment, { ...tagEnv, SYNTHETIC_OCI_VERSION: tag === "v1.0.0" ? "v1.0.0-rc1" : "v1.0.0" });
    assertShellFailure(identityFragment, { ...tagEnv, SYNTHETIC_OCI_REVISION: "4".repeat(40) });
    assertShellFailure(identityFragment, { ...tagEnv, SYNTHETIC_REGISTRY_DIGEST: `sha256:${"3".repeat(64)}` });
  }
  for (const tag of ["", "latest", "1.0.0", "v1.0", "v1.0.0.1", "v1.0.0-rc0", "v1.0.0-rc01", "v1.0.0-rc", "v1.0.0-rc.1", "v1.0.0-beta1", "v1.0.0-rc1-extra", "v1.0.0+build", " v1.0.0", "v1.0.0 ", "v1.0.0\n", "v1.0.0\nv2.0.0", "v1.0.0\r", "v1.0.0/../../x", "v1.0.0\\x", "v1.0.0;exit 0", "v1.0.0$(exit 0)", "v1.0.0`exit 0`"]) {
    assertShellFailure(contractFragment, { ...contractEnv, MARKETCLAW_RELEASE_TAG: tag, MARKETCLAW_RELEASE_ID: tag });
  }

  const topologyFragment = '. "./deployment/shared-host/scripts/common.sh"; require_topology_contract';
  const topologyEnv = {
    ...contractEnv,
    MARKETCLAW_ACTIVE_PORT: "3212",
    MARKETCLAW_ROLLBACK_PORT: "3212",
    MARKETCLAW_CANDIDATE_PORT: "3213",
    MARKETCLAW_OCCUPIED_DARK_PORT: "3210",
    MARKETCLAW_ACTIVE_APP_CONTAINER: "marketclaw-active-app",
    MARKETCLAW_ACTIVE_CADDY_CONTAINER: "marketclaw-active-caddy",
    MARKETCLAW_OCCUPIED_DARK_CADDY_CONTAINER: "marketclaw-dark-caddy",
    MARKETCLAW_ACTIVE_IMAGE_ID: `sha256:${"5".repeat(64)}`,
    MARKETCLAW_ACTIVE_STORAGE_VOLUME: "marketclaw-storage",
    MARKETCLAW_TOPOLOGY_VHOST_SHA256: "6".repeat(64),
    MARKETCLAW_MIGRATED_VHOST_SHA256: "7".repeat(64)
  };
  assertShellPass(topologyFragment, topologyEnv);
  assertShellFailure(topologyFragment, { ...topologyEnv, MARKETCLAW_CANDIDATE_PORT: "3210" });
  assertShellFailure(topologyFragment, { ...topologyEnv, MARKETCLAW_ROLLBACK_PORT: "3202" });
  assertShellFailure(topologyFragment, { ...topologyEnv, MARKETCLAW_TOPOLOGY_VHOST_SHA256: "short" });
  const portFragment = '. "./deployment/shared-host/scripts/common.sh"; require_loopback_port_free';
  assertShellPass(portFragment, { ...topologyEnv, SYNTHETIC_LISTEN_PORT: "3210" });
  assertShellFailure(portFragment, { ...topologyEnv, SYNTHETIC_LISTEN_PORT: "3213" });

  const expectedMigrations = path.join(temporary, "expected-migrations.txt");
  const databaseMigrations = path.join(temporary, "database-migrations.txt");
  const migrationFragment = '. "./deployment/shared-host/scripts/common.sh"; validate_migration_sets "$1" "$2" "$3" "$4" "$5"';
  const writeNames = (target, names) => fs.writeFileSync(target, `${names.join("\n")}\n`);
  writeNames(expectedMigrations, migrations);
  writeNames(databaseMigrations, migrations);
  const migrationArgs = [toShellPath(expectedMigrations), toShellPath(databaseMigrations), "0", "0", "0"];
  assertShellPass(migrationFragment, process.env, migrationArgs);
  const syntheticFuture = [...migrations, "20990101000000_synthetic_future_migration"].sort();
  writeNames(expectedMigrations, syntheticFuture);
  writeNames(databaseMigrations, syntheticFuture);
  assertShellPass(migrationFragment, process.env, migrationArgs);
  writeNames(databaseMigrations, syntheticFuture.slice(1));
  assertShellFailure(migrationFragment, process.env, migrationArgs);
  writeNames(expectedMigrations, migrations);
  writeNames(databaseMigrations, [...migrations, "20990101000000_unexpected_database_migration"].sort());
  assertShellFailure(migrationFragment, process.env, migrationArgs);
  writeNames(databaseMigrations, migrations);
  assertShellFailure(migrationFragment, process.env, [migrationArgs[0], migrationArgs[1], "1", "0", "0"]);
  assertShellFailure(migrationFragment, process.env, [migrationArgs[0], migrationArgs[1], "0", "1", "0"]);
  assertShellFailure(migrationFragment, process.env, [migrationArgs[0], migrationArgs[1], "0", "0", "1"]);

  const policy = path.join(temporary, "policy.txt");
  fs.writeFileSync(policy, "required=required-service\noptional=optional-service\nremoved=maxia-market\n");
  const pm2Snapshot = run("node", [path.join(profile, "tools", "pm2-expected-services.js"), "snapshot", policy], { input: syntheticPm2 });
  assert.doesNotMatch(pm2Snapshot, /SECRET|must-not-leak/);
  assert.match(pm2Snapshot, /"classification": "required"/);
  const archive = path.join(temporary, "image.tar");
  const manifest = path.join(temporary, "manifest.json");
  fs.writeFileSync(archive, "synthetic archive only");
  const digestImage = `ghcr.io/example/marketclaw@sha256:${"1".repeat(64)}`;
  const labels = JSON.stringify({ "org.opencontainers.image.revision": "2".repeat(40), "org.opencontainers.image.version": "v1.0.0-rc8" });
  run("node", [path.join(profile, "tools", "offline-image-manifest.js"), "create", manifest, archive, digestImage, "2".repeat(40), "v1.0.0-rc8", "sha256:synthetic", labels]);
  run("node", [path.join(profile, "tools", "offline-image-manifest.js"), "verify", manifest, archive, digestImage, "2".repeat(40), "v1.0.0-rc8"]);
  const stableManifest = path.join(temporary, "stable-manifest.json");
  const stableLabels = JSON.stringify({ "org.opencontainers.image.revision": "2".repeat(40), "org.opencontainers.image.version": "v1.0.0" });
  run("node", [path.join(profile, "tools", "offline-image-manifest.js"), "create", stableManifest, archive, digestImage, "2".repeat(40), "v1.0.0", "sha256:synthetic", stableLabels]);
  run("node", [path.join(profile, "tools", "offline-image-manifest.js"), "verify", stableManifest, archive, digestImage, "2".repeat(40), "v1.0.0"]);
} finally { fs.rmSync(temporary, { recursive: true, force: true }); }

const operationFixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), "marketclaw-operation-dryrun-"));
try {
const operationFixture = require(path.join(root, 'deployment/shared-host/tests/nginx-named-topology.test')).createFixture(operationFixtureRoot);
const env = {
  ...process.env,
  MARKETCLAW_DRY_RUN: "true", MARKETCLAW_RELEASE_ID: "v1.0.0-rc77", MARKETCLAW_RELEASE_TAG: "v1.0.0-rc77",
  MARKETCLAW_IMAGE: `ghcr.io/example/marketclaw@sha256:${syntheticDigest}`, MARKETCLAW_IMAGE_DIGEST: `sha256:${syntheticDigest}`,
  MARKETCLAW_CADDY_IMAGE: `caddy@sha256:${syntheticDigest}`, MARKETCLAW_EXPECTED_REVISION: "2".repeat(40),
  MARKETCLAW_SHARED_DATABASE_NETWORK: "marketclaw-existing-db", MARKETCLAW_SHARED_DATABASE_HOST: "postgres", MARKETCLAW_SHARED_DATABASE_CONTAINER: "marketclaw-rc5-postgres-1",
  MARKETCLAW_SHARED_STORAGE_VOLUME: "marketclaw-existing-storage", MARKETCLAW_ACTIVE_STORAGE_VOLUME: "marketclaw-existing-storage",
  MARKETCLAW_ACTIVE_PORT: "3212", MARKETCLAW_ROLLBACK_PORT: "3212", MARKETCLAW_CANDIDATE_PORT: "3213", MARKETCLAW_OCCUPIED_DARK_PORT: "3210",
  MARKETCLAW_ACTIVE_APP_CONTAINER: "marketclaw-active-app", MARKETCLAW_ACTIVE_CADDY_CONTAINER: "marketclaw-active-caddy", MARKETCLAW_OCCUPIED_DARK_CADDY_CONTAINER: "marketclaw-dark-caddy",
  MARKETCLAW_ACTIVE_IMAGE_ID: `sha256:${"5".repeat(64)}`, MARKETCLAW_TOPOLOGY_VHOST_SHA256: "6".repeat(64), MARKETCLAW_MIGRATED_VHOST_SHA256: "7".repeat(64),
  MARKETCLAW_ACTIVE_CONFIG_REFERENCE: "/opt/marketclaw/active-topology.properties", MARKETCLAW_BACKUP_STORAGE_CLASS: "host-local", MARKETCLAW_HOST_LOCAL_BACKUP_APPROVED: "ALLOW_MARKETCLAW_ONLY_HOST_LOCAL_BACKUP",
  MARKETCLAW_RC5_PROJECT_NAME: "marketclaw-rc5", MARKETCLAW_RC5_APP_CONTAINER: "marketclaw-rc5-app-1", MARKETCLAW_RC5_DATABASE_CONTAINER: "marketclaw-rc5-postgres-1",
  MARKETCLAW_RC5_COMPOSE_FILE: "/opt/marketclaw/profile/compose.yml", MARKETCLAW_RC5_ENV_FILE: "/opt/marketclaw/profile/.env", MARKETCLAW_RC5_STORAGE_PATH: "/opt/marketclaw/storage",
  MARKETCLAW_NGINX_VHOST_PATH: "/www/server/panel/vhost/nginx/market.zhengmu.cn.conf", MARKETCLAW_NGINX_UPSTREAM_PATH: "/www/server/panel/vhost/nginx/marketclaw-active-upstream.inc",
  MARKETCLAW_NGINX_EVIDENCE_ROOT: "/opt/marketclaw/evidence", MARKETCLAW_SNAPSHOT_ROOT: "/opt/marketclaw/snapshots", MARKETCLAW_BACKUP_ROOT: "/mnt/offhost/marketclaw",
  MARKETCLAW_OFF_HOST_BACKUP_CONFIRMED: "false", MARKETCLAW_RESTORE_APPROVED: "I_UNDERSTAND_THIS_REPLACES_SHARED_MARKETCLAW_DATA", MARKETCLAW_ROLLBACK_APPROVED: "SWITCH_MARKETCLAW_ONLY_TO_VERIFIED_ROLLBACK",
  MARKETCLAW_VERIFY_ADMIN_EMAIL: "admin@example.invalid", MARKETCLAW_VERIFY_ADMIN_PASSWORD: "synthetic-secret", MARKETCLAW_VERIFY_SALES_EMAIL: "sales@example.invalid", MARKETCLAW_VERIFY_SALES_PASSWORD: "synthetic-secret", MARKETCLAW_VERIFY_CROSS_TENANT_PATH: "/api/state?customerId=test",
  ...operationFixture.env
};
for (const [script, args] of [["snapshot.sh", ["--source", "rc5-current"]], ["snapshot.sh", ["--source", "rc8-current"]], ["snapshot.sh", ["--source", "verified-active"]], ["backup.sh", ["--source", "rc5-current"]], ["backup.sh", ["--source", "rc8-current"]], ["backup.sh", ["--source", "verified-active"]], ["deploy.sh", []], ["health-check.sh", []], ["verify.sh", []], ["restore.sh", ["/mnt/offhost/marketclaw/test"]], ["rollback.sh", []], ["nginx-atomic.sh", ["migrate"]], ["nginx-atomic.sh", ["switch-candidate"]], ["nginx-atomic.sh", ["rollback-verified"]]]) {
  const phase = script === "rollback.sh" || args[0] === "rollback-verified" ? "post-rollback" : args[0] === "switch-candidate" ? "pre-cutover" : "predeploy";
  const operationEnv = { ...env, MARKETCLAW_DEPLOYMENT_PHASE: phase };
  assert.match(run(shell, [path.join(profile, "scripts", script), ...args], { env: operationEnv }), /dryRun=true/);
  assert.match(run(shell, [path.join(profile, "scripts", script), ...args], { env: { ...operationEnv, MARKETCLAW_RELEASE_ID: "v1.0.0", MARKETCLAW_RELEASE_TAG: "v1.0.0" } }), /dryRun=true/);
}
} finally { fs.rmSync(operationFixtureRoot, { recursive: true, force: true }); }

console.log(`rc8SharedHostGate=PASS sharedDatabaseReused=true secondWritableDatabase=false nginxFixtureLocations=22 authBoundary=true dualSourceSnapshot=true pm2SnapshotPolicy=true offlineImage=true migrationCount=${migrations.length} migrationSetDynamic=true releaseIdentityContract=true protectedDiff=true scopeVersion=${policyScope ? policyScope.profile.version : p0Scope ? scopeArgs[1] : "legacy"} scopeBaseline=${policyScope ? policyScope.profile.baseline : p0Scope ? p0Scope.BASELINE : rc9Baseline}`);
