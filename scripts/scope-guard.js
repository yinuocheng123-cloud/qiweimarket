const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(process.env.MARKETCLAW_SCOPE_ROOT || path.join(__dirname, ".."));
const forbidden = [
  "baota",
  "宝塔",
  "kubernetes",
  "redis",
  "messagequeue",
  "message queue",
  "消息队列",
  "微服务",
  "nginx",
  "remote helper",
  "command bundle",
  "plan/apply"
];
const declarationFiles = new Set([
  "AGENTS.md",
  "README.md",
  "docs/MARKETCLAW-CLEAN-REBUILD-CHARTER.md",
  "docs/testing/ROUND6_BUSINESS_REASONING_DEPTH_FAILURE_MAP.json",
  "scripts/scope-guard.js",
  "scripts/scope-guard-regression.js"
]);
const sharedHostNginxExceptionFiles = new Set([
  "docs/version-history/2026-09-29-today-battle-v130.md",
  "docs/version-history/2026-09-28-customer-ai-active-advice-v128.md",
  "docs/version-history/2026-09-27-businesspack-product-model-v123.md",
  "docs/version-history/2026-09-21-v113-production-release.md",
  "docs/version-history/2026-09-26-platform-enterprise-impersonation-v1.md",
  "docs/version-history/2026-09-26-platform-wecom-toolbar-access-v1.md",
  "docs/version-history/2026-09-26-wecom-smart-reply-oauth-v1.md",
  "docs/version-history/2026-09-27-enterprise-ai-operations-v1.md",
  "docs/version-history/2026-09-27-enterprise-operation-config-v1.md",
  "docs/version-history/2026-09-27-enterprise-operation-config-v11-whole-wood-businesspack-v1.md",
  "docs/version-history/2026-09-24-identity-entry-routing.md",
  "docs/version-history/2026-09-24-four-function-release-closeout.md",
  "deployment/shared-host/scripts/nginx-application-auth.sh",
  "deployment/shared-host/tools/nginx-application-auth.js",
  "deployment/shared-host/tests/nginx-application-auth.test.js",
  "deployment/shared-host/tools/nginx-recovery.js",
  "deployment/shared-host/tests/topology-recovery-chain.test.js",
  "docs/version-history/2026-09-09-topology-recovery-chain-v1.md",
  "docs/version-history/2026-09-08-dynamic-topology-state-contract-v1.md",
  "deployment/shared-host/tests/nginx-named-topology.test.js",
  "docs/version-history/2026-09-08-strict-named-topology-gate-v1.md",
  "docs/operations/MARKETCLAW_DEPLOYMENT_PROFILES.md",
  "docs/operations/MARKETCLAW_SHARED_HOST_RC7_RUNBOOK.md",
  "docs/operations/MARKETCLAW_SHARED_HOST_RC8_RUNBOOK.md",
  "docs/operations/MARKETCLAW_SHARED_HOST_RC9_RUNBOOK.md",
  "docs/operations/MARKETCLAW_V1_RELEASE_STANDARD.md",
  "deployment/shared-host/README.md",
  "deployment/shared-host/nginx/market.zhengmu.cn.conf.template",
  "deployment/shared-host/nginx/upstream-rc7.conf",
  "deployment/shared-host/tests/fixtures/market.zhengmu.cn.rc5-inline.conf",
  "deployment/shared-host/tools/nginx-upstream-transform.js",
  "deployment/shared-host/tools/observation-decision.js",
  "deployment/shared-host/scripts/common.sh",
  "deployment/shared-host/scripts/deploy.sh",
  "deployment/shared-host/scripts/health-check.sh",
  "deployment/shared-host/scripts/verify.sh",
  "deployment/shared-host/scripts/backup.sh",
  "deployment/shared-host/scripts/restore.sh",
  "deployment/shared-host/scripts/snapshot.sh",
  "deployment/shared-host/scripts/rollback.sh",
  "deployment/shared-host/scripts/nginx-atomic.sh",
  "deployment/shared-host/scripts/prepare-offline-image.sh",
  "deployment/shared-host/scripts/observe.sh",
  "deployment/shared-host/scripts/security-boundary-acceptance.sh",
  "deployment/shared-host/scripts/api-gate-observable.sh",
  "deployment/shared-host/scripts/execute-cutover.sh",
  "deployment/shared-host/scripts/candidate-transport-preflight.sh",
  "deployment/shared-host/scripts/candidate-transport-orchestrator.sh",
  "deployment/shared-host/tests/final-package-execution-contract.test.js",
  "deployment/shared-host/tests/candidate-transport-orchestrator.test.js",
  "deployment/shared-host/tools/render-candidate-transport-nginx.js",
  "deployment/shared-host/tools/final-package-manifest.js",
  "deployment/shared-host/tools/normalize-final-package.js",
  "deployment/shared-host/tests/observation-decision.test.js",
  "deployment/shared-host/tests/rollback-package.test.js",
  "deployment/shared-host/tests/security-boundary-acceptance.test.js",
  "deployment/shared-host/tests/api-gate-observable.test.js",
  "scripts/rc7-shared-host-gate.js"
  ,"scripts/rc8-shared-host-gate.js"
  ,"docs/operations/SECURITY_BOUNDARY_ROOT_CAUSE.md"
  ,"docs/operations/WECOM_THIRD_PARTY_FIRST_AUTH_NGINX_PLAN.md"
  ,"docs/operations/ROLLBACK_PACKAGE_FIX_EVIDENCE.md"
  ,"docs/operations/FINAL_PACKAGE_EXECUTION_CONTRACT_ROOT_CAUSE.md"
  ,"docs/operations/SCRIPT_CALL_GRAPH.md"
  ,"docs/operations/CLEAN_LINUX_EXTRACTION_TEST.md"
  ,"docs/operations/CANDIDATE_TRANSPORT_ORCHESTRATOR_ROOT_CAUSE.md"
  ,"docs/operations/RC13_CHANGE_WRAPPER_FORENSIC_AND_REBUILD_V1.md"
  ,"docs/operations/RC13_PROVENANCE_AND_FAIL_CLOSED_REPAIR_V1.md"
  ,"docs/version-history/2026-08-31-rc13-security-boundary-and-rollback-package-fix-v1.md"
  ,"docs/version-history/2026-08-31-rc13-production-topology-binding-v1.md"
  ,"docs/version-history/2026-08-31-rc13-hairpin-observation-gate-v1.md"
  ,"docs/version-history/2026-08-31-final-package-execution-contract-v1.md"
  ,"docs/version-history/2026-08-31-candidate-transport-orchestrator-v1.md"
  ,"docs/version-history/2026-08-31-rc13-change-wrapper-forensic-and-rebuild-v1.md"
  ,"docs/version-history/2026-09-01-rc13-provenance-and-fail-closed-repair-v1.md"
  ,"deployment/shared-host/tools/runtime-dependency-lock.js"
  ,"docs/version-history/2026-09-01-rc13-self-contained-fixture-and-runtime-closure-v1.md"
  ,"deployment/shared-host/scripts/execute-package-entry.sh"
  ,"deployment/shared-host/tests/execution-root-contract.test.js"
  ,"docs/operations/RC13_EXECUTION_ROOT_NOEXEC_ROOT_CAUSE.md"
]);
const sharedHostRedisDeclarationFiles = new Set([
  "docs/operations/MARKETCLAW_DEPLOYMENT_PROFILES.md",
  "docs/operations/MARKETCLAW_SHARED_HOST_RC8_RUNBOOK.md",
  "deployment/shared-host/README.md",
  "scripts/rc8-shared-host-gate.js"
]);

function approvedException(relative, word) {
  const normalizedWord = word.toLowerCase();
  if (normalizedWord === "nginx") return sharedHostNginxExceptionFiles.has(relative);
  if (normalizedWord === "redis") return sharedHostRedisDeclarationFiles.has(relative);
  return false;
}

function indexedFiles() {
  const output = execFileSync("git", ["ls-files", "--cached", "-z"], { cwd: root, encoding: "utf8" });
  return output.split("\0").filter(Boolean);
}

function isNginxNarrative(relative, text) {
  // Acceptance/version prose is not an executable deployment asset. Do not
  // exempt code fences, embedded directives, or configuration-shaped JSON.
  if (!/^docs\/(?:version-history|acceptance)\/[^/]+\.(?:md|json)$/.test(relative)) return false;
  if (/```|~~~|\b(?:proxy_pass\s+|upstream\s+[^\s{]+\s*\{|server\s*\{|listen\s+\d)/i.test(text)) return false;
  if (relative.endsWith(".json")) {
    try { JSON.parse(text); } catch { return false; }
    if (/"(?:nginxConfig|proxy_pass|upstream|server|listen)"\s*:/i.test(text)) return false;
  }
  return true;
}

function scanText(relative, text, source) {
  let conflict = false;
  const normalized = text.toLowerCase();
  const nginxConfig = /\.(?:conf|inc)(?:\.template)?$/i.test(relative)
    && (/nginx/i.test(relative) || /\b(?:proxy_pass\s+|upstream\s+[^\s{]+\s*\{|server\s*\{|listen\s+\d)/i.test(text));
  if (nginxConfig && !approvedException(relative, "nginx")) {
    console.error(`SCOPE_CONFLICT ${relative} (${source}) unapproved nginx configuration`);
    conflict = true;
  }
  if (!declarationFiles.has(relative)) {
    for (const word of forbidden) {
      const narrativeMention = word === "nginx" && isNginxNarrative(relative, text);
      if (normalized.includes(word.toLowerCase()) && !approvedException(relative, word) && !narrativeMention) {
        console.error(`SCOPE_CONFLICT ${relative} (${source}) contains ${word}`);
        conflict = true;
      }
    }
  }
  return conflict;
}

let failed = false;
for (const relative of indexedFiles()) {
  if (!/\.(ts|tsx|js|json|md|yml|yaml|example|mjs|css|conf|inc|sh)$|\.conf\.template$/.test(relative)) continue;
  const file = path.join(root, relative);
  const indexedText = execFileSync("git", ["show", `:${relative}`], { cwd: root, encoding: "utf8" });
  failed = scanText(relative, indexedText, "index") || failed;
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
  const workingText = fs.readFileSync(file, "utf8");
  if (workingText !== indexedText) failed = scanText(relative, workingText, "working-tree") || failed;
}

if (failed) process.exit(1);
console.log("scopeGuard=PASS indexedOnly=true deploymentProfiles=STANDARD_DEDICATED_DEPLOYMENT,SHARED_HOST_NGINX_COMPAT nginxException=market.zhengmu.cn_ONLY");
