const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const safeDirectory = root.replaceAll("\\", "/");
const patterns = [
  /AKLT[A-Za-z0-9_-]{20,}/g,
  /\b(?:ARK_API_KEY|VOLCENGINE_API_KEY)\s*[:=]\s*["']?([A-Za-z0-9._-]{20,})/gi,
  /\bAuthorization\s*:\s*Bearer\s+[A-Za-z0-9._-]{20,}/gi
];
const allowedMarkers = /test|fake|placeholder|example|redacted|your[_-]?key|dummy|synthetic|release[_-]?gate/i;

function containsCredential(text) {
  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(text))) {
      const candidate = match[1] || match[0];
      if (!allowedMarkers.test(candidate)) return true;
    }
  }
  return false;
}

function git(args, encoding = "buffer") {
  return execFileSync("git", ["-c", `safe.directory=${safeDirectory}`, ...args], { cwd: root, encoding });
}

function names(args) {
  return git(args).toString("utf8").split("\0").filter(Boolean);
}

function readable(buffer) {
  return buffer.length <= 5 * 1024 * 1024 && !buffer.includes(0);
}

const tracked = names(["ls-files", "-z"]);
const worktree = names(["ls-files", "-co", "--exclude-standard", "-z"]);
const excluded = new Set(["scripts/security-residue-scan.js"]);

const gitMatches = [];
for (const file of tracked) {
  if (excluded.has(file)) continue;
  const absolute = path.join(root, file);
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) continue;
  const content = fs.readFileSync(absolute);
  if (readable(content) && containsCredential(content.toString("utf8"))) gitMatches.push(file);
}

const worktreeMatches = [];
for (const file of worktree) {
  if (excluded.has(file)) continue;
  const absolute = path.join(root, file);
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) continue;
  const content = fs.readFileSync(absolute);
  if (readable(content) && containsCredential(content.toString("utf8"))) worktreeMatches.push(file);
}

const projectLogs = worktree.filter(file => file.toLowerCase().endsWith(".log"));
const runtimeLogs = fs.readdirSync(os.tmpdir())
  .filter(file => /^marketclaw-yuanpei-3224-.*\.log$/i.test(file))
  .map(file => path.join(os.tmpdir(), file));
const logMatches = [];
for (const file of [...projectLogs.map(file => path.join(root, file)), ...runtimeLogs]) {
  if (!fs.existsSync(file)) continue;
  const content = fs.readFileSync(file);
  if (readable(content) && containsCredential(content.toString("utf8"))) {
    logMatches.push(path.isAbsolute(file) && file.startsWith(root) ? path.relative(root, file) : path.basename(file));
  }
}

const fixtureMatches = worktreeMatches.filter(file => /(?:^|[\\/])(?:fixtures?|testdata|__tests__)(?:[\\/]|$)|fixture/i.test(file));
const artifactMatches = worktreeMatches.filter(file => file.replaceAll("\\", "/").startsWith("docs/acceptance/"));

const result = {
  status: gitMatches.length || worktreeMatches.length || logMatches.length ? "FAIL" : "PASS",
  SECRET_IN_GIT: gitMatches.length,
  SECRET_IN_WORKTREE: worktreeMatches.length,
  SECRET_IN_LOGS: logMatches.length,
  SECRET_IN_FIXTURES: fixtureMatches.length,
  SECRET_IN_ACCEPTANCE_ARTIFACTS: artifactMatches.length
};
console.log(JSON.stringify(result));
for (const [scope, files] of Object.entries({ GIT: gitMatches, WORKTREE: worktreeMatches, LOGS: logMatches, FIXTURES: fixtureMatches, ARTIFACTS: artifactMatches })) {
  for (const file of files) console.log(`${scope}_LOCATION=${file}`);
}
if (result.status !== "PASS") process.exitCode = 1;
