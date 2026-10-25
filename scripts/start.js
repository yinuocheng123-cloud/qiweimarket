const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const expectedModel = "doubao-seed-2-0-lite-260428";
if (process.argv[2] === "--print-runtime-contract") {
  console.log(JSON.stringify({ model: expectedModel }));
  process.exit(0);
}

function readLocalAuthMode() {
  if (process.env.AUTH_MODE) return process.env.AUTH_MODE;
  const envPath = path.join(__dirname, "..", ".env");
  if (!fs.existsSync(envPath)) return "required";
  const match = fs.readFileSync(envPath, "utf8").match(/^AUTH_MODE\s*=\s*["']?([^"'\r\n]+)["']?/m);
  return match?.[1]?.trim() || "required";
}

const configured = readLocalAuthMode();
const mode = configured === "test" || configured === "disabled" ? configured : "required";
const childAuthMode = mode === "disabled" && process.env.NODE_ENV !== "production" ? "test" : mode;
if (process.env.NODE_ENV === "production" && (mode === "disabled" || mode === "test")) {
  console.error(`AUTH_MODE=${mode} is forbidden in production`);
  process.exit(78);
}
if (process.env.NODE_ENV === "production" && (
  process.env.MARKETCLAW_LLM_PROVIDER !== "volcengine-ark"
  || process.env.MARKETCLAW_LLM_MODEL !== expectedModel
  || process.env.MARKETCLAW_REASONING_ARCHITECTURE !== "v3"
  || process.env.MARKETCLAW_V3_CANDIDATE_VALIDATED !== "true"
)) {
  console.error("MarketClaw V1 production runtime must use the validated V3 Ark candidate");
  process.exit(78);
}

if (process.argv[2] === "--check-runtime") {
  if (process.env.NODE_ENV !== "production") process.exit(78);
  console.log(JSON.stringify({ runtimeConfiguration: "PASS", model: expectedModel }));
  process.exit(0);
}
const next = path.join(__dirname, "..", "node_modules", "next", "dist", "bin", "next");
const child = spawn(process.execPath, [next, "start", ...process.argv.slice(2)], { stdio: "inherit", env: { ...process.env, AUTH_MODE: childAuthMode } });
child.on("exit", code => process.exit(code ?? 1));
