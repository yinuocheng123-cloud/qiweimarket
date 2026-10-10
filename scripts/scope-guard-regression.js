const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const guard = path.join(__dirname, "scope-guard.js");

function git(root, ...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
}

function write(root, relative, content) {
  const target = path.join(root, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, "utf8");
}

function repository() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "marketclaw-scope-"));
  git(root, "init", "--quiet");
  git(root, "config", "user.email", "scope-guard@marketclaw.invalid");
  git(root, "config", "user.name", "MarketClaw Scope Guard");
  write(root, "app/route.ts", "export const safe = true;\n");
  git(root, "add", "app/route.ts");
  git(root, "commit", "--quiet", "-m", "baseline");
  return root;
}

function run(root) {
  return spawnSync(process.execPath, [guard], {
    cwd: root,
    env: { ...process.env, MARKETCLAW_SCOPE_ROOT: root },
    encoding: "utf8"
  });
}

function expectFailure(label, root) {
  const result = run(root);
  assert.notEqual(result.status, 0, `${label} unexpectedly passed\n${result.stdout}`);
  assert.match(result.stderr, /SCOPE_CONFLICT/, label);
}

function expectPass(label, root) {
  const result = run(root);
  assert.equal(result.status, 0, `${label} failed\n${result.stderr}`);
  assert.match(result.stdout, /scopeGuard=PASS/, label);
}

{
  const root = repository();
  write(root, "app/route.ts", "export const cache = 'redis';\n");
  expectFailure("tracked protected file", root);
}

{
  const root = repository();
  write(root, "components/staged.tsx", "export const queue = 'message queue';\n");
  git(root, "add", "components/staged.tsx");
  expectFailure("staged new file", root);
}

{
  const root = repository();
  write(root, "components/index-only.tsx", "export const queue = 'message queue';\n");
  git(root, "add", "components/index-only.tsx");
  write(root, "components/index-only.tsx", "export const safe = true;\n");
  expectFailure("staged content remains protected after working-tree edit", root);
}

{
  const root = repository();
  write(root, "docs/operations/evidence/untracked-history.md", "redis historical test output\n");
  expectPass("untracked evidence", root);
}

{
  const root = repository();
  write(root, "deployment/shared-host/nginx/market.zhengmu.cn.conf.template", "# Nginx compatibility for market.zhengmu.cn only\n");
  git(root, "add", "deployment/shared-host/nginx/market.zhengmu.cn.conf.template");
  expectPass("approved target-vhost Nginx template", root);
}

{
  const root = repository();
  write(root, "docs/operations/MARKETCLAW_SHARED_HOST_RC9_RUNBOOK.md", "# RC9 Nginx compatibility for market.zhengmu.cn only\n");
  git(root, "add", "docs/operations/MARKETCLAW_SHARED_HOST_RC9_RUNBOOK.md");
  expectPass("approved RC9 shared-host runbook", root);
}

{
  const root = repository();
  write(root, "deployment/another-site/nginx.conf", "# Nginx production entry\n");
  git(root, "add", "deployment/another-site/nginx.conf");
  expectFailure("unapproved Nginx path", root);
}

{
  const root = repository();
  write(root, "deployment/shared-host/nginx/other.example.conf", "# Nginx production entry\n");
  git(root, "add", "deployment/shared-host/nginx/other.example.conf");
  expectFailure("exception cannot expand within its own directory", root);
}

{
  const root = repository();
  write(root, "docs/operations/unapproved-shared-host.md", "Nginx production entry\n");
  git(root, "add", "docs/operations/unapproved-shared-host.md");
  expectFailure("exception is exact-file only", root);
}

{
  const root = repository();
  write(root, "docs/rogue-platform.md", "introduce kubernetes\n");
  git(root, "add", "docs/rogue-platform.md");
  expectFailure("docs remain protected", root);
}

console.log("scopeGuardRegression=PASS tracked=true staged=true indexBlob=true untrackedIgnored=true approvedNginxExactFile=true rogueNginxRejected=true docsProtected=true");

for (const [label, relative, content, pass] of [
  ["version narrative", "docs/version-history/test.md", "Production is healthy; no Nginx configuration changed.\n", true],
  ["acceptance JSON narrative", "docs/acceptance/test.json", JSON.stringify({ scopeGuard: "historical nginx mention" }), true],
  ["embedded document configuration", "docs/version-history/test.md", "```nginx\nserver { listen 80; }\n```\n", false],
  ["configuration JSON", "docs/acceptance/test.json", JSON.stringify({ nginxConfig: "nginx" }), false],
  ["other prohibitions in version prose", "docs/version-history/test.md", "introduce redis\n", false],
  ["configuration without product keyword", "deployment/another-site/site.conf", "server { listen 80; }\n", false],
  ["upstream include", "deployment/another-site/active.inc", "upstream live { server 127.0.0.1:9999; }\n", false],
  ["configuration inside docs", "docs/acceptance/nginx.conf", "server { listen 80; }\n", false]
]) {
  const root = repository();
  write(root, relative, content);
  git(root, "add", relative);
  (pass ? expectPass : expectFailure)(label, root);
}
console.log("scopeGuardNarrativeRegression=PASS proseOnly=true actualConfigurationsProtected=true otherScopeRulesPreserved=true");
