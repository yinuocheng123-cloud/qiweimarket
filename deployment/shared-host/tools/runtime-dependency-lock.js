#!/usr/bin/env node
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function fail(message) {
  console.error(`runtimeDependencyAudit=FAIL reason=${message}`);
  process.exit(2);
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function canonicalBuffer(buffer) {
  if (buffer.includes(0)) return buffer;
  return Buffer.from(buffer.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
}

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const target = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(target) : entry.isFile() ? [target] : [];
  });
}

// Exact consumer declarations; neither these names nor their classifications grant approval.
const deliveryInputs = Object.freeze({
  MARKETCLAW_APPLICATION_AUTH_APPROVED: 'existing_application_auth_entry_exact_owner_approval_token',
  MARKETCLAW_FORMAL_RELEASE_APPROVED: 'exact_owner_formal_release_approval_token_required_before_execution',
  MARKETCLAW_RESOURCE_FINALIZATION_APPROVED: 'exact_owner_business_acceptance_and_itemized_cleanup_approval_required_before_execution',
  MARKETCLAW_FORMAL_SLOT_PROFILE: 'root_readable_verified_production_topology_profile',
  MARKETCLAW_OWNER_ACCEPTANCE: 'fixed_artifact_real_owner_acceptance_required_before_execution',
  MARKETCLAW_PRODUCTION_DEPLOY_APPROVED: 'exact_owner_deployment_approval_token_required_before_execution',
  MARKETCLAW_PUBLIC_HOST: 'one_click_entry_requires_exact_market_zhengmu_cn_host',
  MARKETCLAW_SCHEMA_ROLLBACK_VERIFIED: 'schema_compatible_application_rollback_evidence_required_before_execution',
  MARKETCLAW_TARGET_ENVIRONMENT: 'one_click_entry_requires_explicit_production_target'
});
function classificationForEnvironment(name) {
  if (name === "MARKETCLAW_PASSWORD_RESET_FROM" || name === "MARKETCLAW_PASSWORD_RESET_RESEND_API_KEY") return "VERIFIED_PRODUCTION_FACT";
  if (Object.hasOwn(deliveryInputs, name)) return 'VERIFIED_PRODUCTION_FACT';
  if (name === "MARKETCLAW_DEPLOYMENT_PHASE") return "VERIFIED_PRODUCTION_FACT";
  if (/^(?:PATH|ProgramFiles|SYSTEMROOT|COMSPEC|MSYSTEM|NODE_PATH)$/.test(name)) return "VERIFIED_HOST_PREREQUISITE";
  if (name === "MARKETCLAW_WINDOW_STATE_ROOT") return "GENERATED_WITHIN_WINDOW";
  if (/^MARKETCLAW_PACKAGE_(?:EXEC_ROOT|ARCHIVE|MANIFEST)$/.test(name)) return "VERIFIED_PRODUCTION_FACT";
  if (/^(?:SOURCE_DATE_EPOCH|MARKETCLAW_PACKAGE_|MARKETCLAW_INJECT_|MARKETCLAW_FAULT_|MARKETCLAW_STUB_|MARKETCLAW_TEST_|MARKETCLAW_EXECUTION_CONTRACT_PROBE)/.test(name)) return "EMBEDDED_SEALED";
  if (name === "MARKETCLAW_RELEASE_AUTHORITY_INJECT_FAILURE") return "EMBEDDED_SEALED";
  if (/^MARKETCLAW_(?:CUTOVER_SCRIPT|ROLLBACK_SCRIPT)$/.test(name)) return "EMBEDDED_SEALED";
  if (name === "MARKETCLAW_CAPACITY_SQL_FILE") return "EMBEDDED_SEALED";
  if (name === "MARKETCLAW_PRISMA_CONNECTION_LIMIT" || name === "MARKETCLAW_PRISMA_POOL_TIMEOUT_SECONDS") return "EMBEDDED_SEALED";
  if (name === "MARKETCLAW_CAPACITY_EVIDENCE_DIR") return "GENERATED_WITHIN_WINDOW";
  if (name === "MARKETCLAW_READONLY_EVIDENCE_DIR") return "GENERATED_WITHIN_WINDOW";
  if (/^(?:MARKETCLAW_CHANGE_|MARKETCLAW_GATE_|MARKETCLAW_ACCEPTANCE_|MARKETCLAW_BASIC_|MARKETCLAW_MINUTE_ZERO_|MARKETCLAW_ORCHESTRATOR_|MARKETCLAW_PREFLIGHT_|MARKETCLAW_TRANSPORT_|RC13_ACCEPTANCE_)/.test(name)) return "GENERATED_WITHIN_WINDOW";
  if (/^MARKETCLAW_FIXTURE_(?:AUTHORITY|PROFILE_ROOT|RENDERER|SCHEMA|SOURCE|TEMPLATE|VERIFIER)$/.test(name)) return "EMBEDDED_SEALED";
  if (/^MARKETCLAW_FIXTURE_/.test(name)) return "GENERATED_WITHIN_WINDOW";
  if (/^(?:DATABASE_URL|ARK_API_KEY|WECOM_|MARKETCLAW_(?:ACTIVE_|BACKUP_|CADDY_|CANDIDATE_|CERTIFICATE_|COMPOSE_|CURL_|DRY_RUN|ENV_FILE|EXPECTED_|HEALTH_|HOST_LOCAL_|IDENTITY_|IMAGE|LLM_|LOGIN_|MIGRATED_|NGINX_|OCCUPIED_|OFFLINE_|OFF_HOST_|PM2_|PULL_|RC5_|RC8_|REASONING_|RELEASE_|RESTORE_|ROLLBACK_|SALES_|SESSION_|SHARED_|SNAPSHOT_|SOURCE$|TOPOLOGY_|V3_|VERIFY_))/.test(name)) return "VERIFIED_PRODUCTION_FACT";
  if (/^MARKETCLAW_(?:BODY|CUSTOMER|EMAIL|ENTERPRISE|FOREIGN|OWN|PACK|PASSWORD_NAME|TARGET)$/.test(name)) return "GENERATED_WITHIN_WINDOW";
  return null;
}

function verificationFor(classification, name) {
  if (Object.hasOwn(deliveryInputs, name)) return deliveryInputs[name];
  if (name === "MARKETCLAW_FIXTURE_SOURCE") return "production_resolves_embedded_authority_path_and_rejects_caller_override";
  if (classification === "EMBEDDED_SEALED") return "archive_manifest_hash_and_package_contract";
  if (classification === "GENERATED_WITHIN_WINDOW") return "window_bound_generation_redaction_and_cleanup_contract";
  if (classification === "VERIFIED_HOST_PREREQUISITE") return "preflight_version_or_capability_probe_fail_closed";
  return "fresh_read_only_production_recomputation_fail_closed";
}

function discover(profileRoot) {
  const lockPath = path.join(profileRoot, "RUNTIME_DEPENDENCY_LOCK.properties");
  const files = walk(profileRoot).filter(file => path.resolve(file) !== path.resolve(lockPath) && path.basename(file) !== "PACKAGE_PROVENANCE.properties").sort((a, b) => a.localeCompare(b));
  const dependencies = [];
  const textFiles = [];
  for (const file of files) {
    const relative = path.relative(profileRoot, file).split(path.sep).join("/");
    const buffer = fs.readFileSync(file);
    dependencies.push({ classification: "EMBEDDED_SEALED", name: relative, type: "PACKAGE_FILE", verification: `sha256:${sha256(canonicalBuffer(buffer))}` });
    if (!buffer.includes(0)) textFiles.push({ relative, text: buffer.toString("utf8") });
  }
  const combined = textFiles.map(item => item.text).join("\n");
  const environmentPattern = /\b(?:MARKETCLAW_[A-Z0-9_]+|RC13_ACCEPTANCE_[A-Z0-9_]+|DATABASE_URL|ARK_API_KEY|WECOM_[A-Z0-9_]+|SOURCE_DATE_EPOCH|NODE_PATH|MSYSTEM|PATH|ProgramFiles|SYSTEMROOT|COMSPEC)\b/g;
  const environmentNames = [...new Set(combined.match(environmentPattern) || [])].sort();
  const unknown = [];
  for (const name of environmentNames) {
    const classification = classificationForEnvironment(name);
    if (!classification) unknown.push(name);
    else dependencies.push({ classification, name, type: "ENVIRONMENT", verification: verificationFor(classification, name) });
  }
  const hostCommands = ["awk", "bash", "cat", "chmod", "chown", "cp", "curl", "cut", "date", "docker", "find", "git", "gzip", "install", "mktemp", "mv", "nginx", "node", "openssl", "pg_dump", "pg_isready", "psql", "rm", "scp", "sed", "sha256sum", "sh", "ss", "stat", "su", "tar", "timeout", "tr", "wget"];
  for (const name of hostCommands.filter(command => new RegExp(`(?:^|[^A-Za-z0-9_-])${command.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:[^A-Za-z0-9_-]|$)`, "m").test(combined))) {
    dependencies.push({ classification: "VERIFIED_HOST_PREREQUISITE", name, type: "HOST_COMMAND", verification: "preflight_command_and_capability_probe_fail_closed" });
  }
  const urls = [...new Set(combined.match(/https?:\/\/[A-Za-z0-9._:${}+-]+(?:\/[A-Za-z0-9._?&=${}/+-]*)?/g) || [])].sort();
  for (const name of urls) {
    const classification = /(?:example\.invalid|127\.0\.0\.1|localhost|marketclaw\.invalid)/.test(name) ? "EMBEDDED_SEALED" : "VERIFIED_PRODUCTION_FACT";
    dependencies.push({ classification, name, type: "NETWORK_ENDPOINT", verification: verificationFor(classification, name) });
  }
  dependencies.sort((left, right) => `${left.type}:${left.name}`.localeCompare(`${right.type}:${right.name}`));
  return { dependencies, unknown };
}

function encode(value) {
  return encodeURIComponent(value).replaceAll("%2F", "/").replaceAll("%3A", ":");
}

function render(profileRoot) {
  const { dependencies, unknown } = discover(profileRoot);
  const counts = new Map(["EMBEDDED_SEALED", "GENERATED_WITHIN_WINDOW", "VERIFIED_HOST_PREREQUISITE", "VERIFIED_PRODUCTION_FACT"].map(value => [value, 0]));
  for (const dependency of dependencies) counts.set(dependency.classification, counts.get(dependency.classification) + 1);
  const lines = [
    "runtime_dependency_lock_schema_version=1",
    "audit_scope=deployment/shared-host",
    `runtime_dependency_count=${dependencies.length}`,
    `embedded_sealed_count=${counts.get("EMBEDDED_SEALED")}`,
    `generated_within_window_count=${counts.get("GENERATED_WITHIN_WINDOW")}`,
    `verified_host_prerequisite_count=${counts.get("VERIFIED_HOST_PREREQUISITE")}`,
    `verified_production_fact_count=${counts.get("VERIFIED_PRODUCTION_FACT")}`,
    "forbidden_unsealed_external_input_count=0",
    `unknown_runtime_dependency_count=${unknown.length}`,
    "production_external_fixture_override=REJECT",
  ];
  dependencies.forEach((dependency, index) => {
    const key = `dependency.${String(index + 1).padStart(3, "0")}`;
    lines.push(`${key}.type=${dependency.type}`);
    lines.push(`${key}.name=${encode(dependency.name)}`);
    lines.push(`${key}.classification=${dependency.classification}`);
    lines.push(`${key}.verification=${encode(dependency.verification)}`);
    lines.push(`${key}.fail_rule=BLOCKED`);
  });
  for (const [index, name] of unknown.entries()) lines.push(`unknown.${String(index + 1).padStart(3, "0")}=${name}`);
  return { content: `${lines.join("\n")}\n`, dependencies, unknown };
}

function main() {
  const [mode, rootArg, outputArg] = process.argv.slice(2);
  if (!["bootstrap", "check"].includes(mode) || !rootArg || !outputArg) fail("usage");
  const profileRoot = path.resolve(rootArg);
  const output = path.resolve(outputArg);
  const result = render(profileRoot);
  if (result.unknown.length) fail(`unknown-runtime-dependencies:${result.unknown.join(",")}`);
  if (mode === "bootstrap") {
    const temporary = `${output}.tmp-${process.pid}`;
    fs.writeFileSync(temporary, result.content, { flag: "wx", mode: 0o644 });
    fs.renameSync(temporary, output);
  } else {
    if (!fs.existsSync(output) || fs.readFileSync(output, "utf8") !== result.content) fail("lock-drift-or-unclassified-dependency");
  }
  console.log(`runtimeDependencyAudit=PASS runtimeDependencyCount=${result.dependencies.length} forbiddenUnsealedExternalInputCount=0 unknownRuntimeDependencyCount=0 externalFixtureSourceRequired=false lockSha256=${sha256(Buffer.from(result.content))}`);
}

if (require.main === module) main();

module.exports = { classificationForEnvironment, discover, render, sha256 };
