const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

const root = path.resolve(__dirname, "..");
const { productionCredentialConfigurationStatus } = loadTypescriptModule(path.join(root, "lib/auth/production-credentials.ts"));
const { productionSessionConfigurationReady } = loadTypescriptModule(path.join(root, "lib/auth/session.ts"));
const { productionLLMRuntimeConfigurationStatus } = loadTypescriptModule(path.join(root, "lib/ai/production-llm-runtime-config.ts"));
const diagnostic = {
  failedCheck: "startup",
  host: "",
  port: 0,
  database: "",
  user: ""
};

function setCheck(failedCheck, context = {}) {
  diagnostic.failedCheck = failedCheck;
  if (typeof context.host === "string") diagnostic.host = context.host;
  if (typeof context.port === "number") diagnostic.port = context.port;
  if (typeof context.database === "string") diagnostic.database = context.database;
  if (typeof context.user === "string") diagnostic.user = context.user;
}

function loadDatabaseUrl() {
  setCheck("env-load");
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.join(root, ".env");
  const definitions = fs.readFileSync(envPath, "utf8").split(/\r?\n/).filter(line => /^\s*DATABASE_URL\s*=/.test(line) && !/^\s*#/.test(line));
  if (definitions.length !== 1) throw new Error(`DATABASE_URL definition count must be 1, received ${definitions.length}`);
  let value = definitions[0].slice(definitions[0].indexOf("=") + 1).trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
  if (!value) throw new Error("DATABASE_URL is empty");
  process.env.DATABASE_URL = value;
  return value;
}

function loadAuthMode() {
  if (process.env.AUTH_MODE) return process.env.AUTH_MODE === "test" || process.env.AUTH_MODE === "disabled" ? "test" : "required";
  const envPath = path.join(root, ".env");
  if (!fs.existsSync(envPath)) return "required";
  const match = fs.readFileSync(envPath, "utf8").match(/^\s*AUTH_MODE\s*=\s*["']?([^"'\r\n]+)["']?/m);
  const configured = match?.[1]?.trim();
  return configured === "test" || configured === "disabled" ? "test" : "required";
}

function safeFailure(error) {
  const category = (() => {
    if (diagnostic.failedCheck === "env-load") {
      if (error && error.code === "ENOENT") return "DATABASE_URL_SOURCE_MISSING";
      if (/definition count/i.test(error?.message || "")) return "DATABASE_URL_DEFINITION_COUNT";
      if (/empty/i.test(error?.message || "")) return "DATABASE_URL_EMPTY";
      return "DATABASE_URL_LOAD_FAILED";
    }
    if (diagnostic.failedCheck === "database-url-parse") return "DATABASE_URL_PARSE_FAILED";
    if (diagnostic.failedCheck === "listener") {
      if (error && error.code === "ECONNREFUSED") return "CONNECTION_REFUSED";
      if (/timeout/i.test(error?.message || "")) return "LISTENER_TIMEOUT";
      return "LISTENER_UNAVAILABLE";
    }
    if (diagnostic.failedCheck === "database-identity") return error?.code || "DATABASE_IDENTITY_QUERY_FAILED";
    if (diagnostic.failedCheck === "v1-data-boundary") return "V1_DATA_BOUNDARY_UNAVAILABLE";
    if (diagnostic.failedCheck === "auth-production-guard") return "PRODUCTION_AUTH_BYPASS_GUARD_MISSING";
    if (diagnostic.failedCheck === "auth-production-config") return "PRODUCTION_AUTH_CONFIGURATION_MISSING";
    if (diagnostic.failedCheck === "provider-config") return "PROVIDER_CONFIGURATION_MISSING";
    if (diagnostic.failedCheck === "runtime-config") return "V3_RUNTIME_CONFIGURATION_MISSING";
    return "PREFLIGHT_FAILED";
  })();
  const details = (() => {
    if (diagnostic.failedCheck === "env-load") return "DATABASE_URL could not be safely loaded";
    if (diagnostic.failedCheck === "database-url-parse") return "DATABASE_URL could not be parsed as a supported PostgreSQL URL";
    if (diagnostic.failedCheck === "listener") return `PostgreSQL listener unavailable at ${diagnostic.host}:${diagnostic.port}`;
    if (diagnostic.failedCheck === "database-identity") return "PostgreSQL identity query failed";
    if (diagnostic.failedCheck === "v1-data-boundary") return "V1 enterprise, user, or enabled BusinessPack is unavailable";
    if (diagnostic.failedCheck === "auth-production-guard") return "Production auth bypass guard is missing";
    if (diagnostic.failedCheck === "auth-production-config") return "Production authentication environment is incomplete";
    if (diagnostic.failedCheck === "provider-config") return "Volcengine Ark environment is incomplete or endpoint is invalid";
    if (diagnostic.failedCheck === "runtime-config") return "Validated MarketClaw V1 V3 runtime is not active";
    return "Preflight failed before a specific check completed";
  })();
  return {
    preflight: "FAIL",
    failedCheck: diagnostic.failedCheck,
    category,
    details,
    host: diagnostic.host || undefined,
    port: diagnostic.port || undefined,
    database: diagnostic.database || undefined,
    user: diagnostic.user || undefined,
    fullConnectionStringExposed: false,
    secretExposed: false
  };
}

function listener(host, port) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(3000);
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("timeout", () => { socket.destroy(); reject(new Error(`PostgreSQL listener timeout at ${host}:${port}`)); });
    socket.once("error", reject);
  });
}

async function main() {
  setCheck("database-url-parse");
  const parsed = new URL(loadDatabaseUrl());
  const scheme = parsed.protocol.replace(/:$/, "");
  if (scheme !== "postgresql" && scheme !== "postgres") throw new Error(`unsupported database scheme: ${scheme}`);
  const host = parsed.hostname;
  const port = Number(parsed.port || 5432);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  const user = decodeURIComponent(parsed.username);
  setCheck("listener", { host, port, database, user });
  await listener(host, port);
  const prisma = new PrismaClient();
  try {
    setCheck("database-identity", { host, port, database, user });
    const [identity] = await prisma.$queryRaw`SELECT current_database() AS database, current_user AS "user", current_setting('server_version') AS version, current_setting('port') AS port`;
    setCheck("v1-data-boundary", { host, port, database, user });
    const [enterpriseCount, enabledUserCount, enabledPackCount] = await Promise.all([
      prisma.enterprise.count(),
      prisma.user.count({ where: { enabled: true, role: { in: ["sales", "admin"] } } }),
      prisma.businessPack.count({ where: { enabled: true } })
    ]);
    if (!enterpriseCount || !enabledUserCount || !enabledPackCount) throw new Error("V1 data boundary unavailable");
    setCheck("auth-production-guard", { host, port, database, user });
    const authSource = fs.readFileSync(path.join(root, "lib", "auth-mode.ts"), "utf8");
    const startSource = fs.readFileSync(path.join(root, "scripts", "start.js"), "utf8");
    const productionBypassBlocked = /NODE_ENV === "production"/.test(authSource) && /mode === "test"/.test(authSource) && /mode === "disabled"/.test(authSource) && /NODE_ENV === "production"/.test(startSource) && /mode === "test"/.test(startSource);
    if (!productionBypassBlocked) throw new Error("Production auth bypass guard is missing");
    setCheck("auth-production-config", { host, port, database, user });
    const credentialStatus = productionCredentialConfigurationStatus();
    const authConfigured = loadAuthMode() === "required"
      && credentialStatus.emailConfigured
      && credentialStatus.passwordHashConfigured
      && productionSessionConfigurationReady();
    if (!authConfigured) throw new Error("Production authentication environment is incomplete");
    setCheck("provider-config", { host, port, database, user });
    const providerStatus = productionLLMRuntimeConfigurationStatus();
    const providerConfigured = providerStatus.complete;
    if (!providerConfigured) throw new Error("Volcengine Ark environment is incomplete or endpoint is invalid");
    setCheck("runtime-config", { host, port, database, user });
    const runtimeConfigured = process.env.MARKETCLAW_REASONING_ARCHITECTURE === "v3"
      && process.env.MARKETCLAW_V3_CANDIDATE_VALIDATED === "true"
      && process.env.MARKETCLAW_LLM_PROVIDER === "volcengine-ark"
      && process.env.MARKETCLAW_LLM_MODEL === "doubao-seed-2-0-lite-260428";
    if (!runtimeConfigured) throw new Error("Validated MarketClaw V1 V3 runtime is not active");
    console.log(JSON.stringify({ status: "PASS", node: process.version, scheme, host, port, database, user, listener: true, connectedDatabase: identity.database, connectedUser: identity.user, postgresVersion: identity.version, connectedPort: Number(identity.port), enterpriseCount, enabledUserCount, enabledPackCount, authMode: loadAuthMode(), authConfigured, productionBypassBlocked, provider: "volcengine-ark", model: "doubao-seed-2-0-lite-260428", runtime: "v3", providerConfigured, runtimeConfigured, fullConnectionStringExposed: false, secretExposed: false }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  // Never forward driver/parser error text: it can contain connection material.
  // Preserve only safe, actionable categories and non-secret connection targets.
  console.error(JSON.stringify(safeFailure(error)));
  process.exitCode = 1;
});
