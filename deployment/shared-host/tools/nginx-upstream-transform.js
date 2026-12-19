#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const NAMED = "proxy_pass http://marketclaw_active;";
const EXPECTED_LOCATIONS = 22;

// NAMED_RC11_V1: complete, independently observed production source identities.
// A fresh caller-supplied hash cannot authorize a different route set or include.
const NAMED_VHOST_SHA256 = "4857a9898a8b8abc10eb7f6067c7b6efbae9dcf7a0c493f28c65b648f5d2ea4b";
// Same complete route set; only the historical server-level test challenge is off.
const APPLICATION_AUTH_VHOST_SHA256 = "c434b388e3264802476e1b6fd768056c072c8f8b59e9f29bd013282476751f9e";
const DATAZONE_VHOST_SHA256 = "c937d50a21c5d11b542c1ee1c4fc583a66392875f0e1a8e62ed8a2b5d233ff11";
const VHOST_PROFILES = Object.freeze({
  [NAMED_VHOST_SHA256]: "NAMED_RC11_V1",
  [APPLICATION_AUTH_VHOST_SHA256]: "APPLICATION_AUTH_V1",
  [DATAZONE_VHOST_SHA256]: "DATAZONE_V1",
});
const NAMED_INCLUDES = Object.freeze({
  "marketclaw-preprod-cnas-63883d14.conf": "dc7eaa4181b5cd41f0b066c79e9fdb2b1619a350f6cd5be264944dc099539fac",
  "marketclaw-preprod-v0140-rc3-137b924.conf": "cf0a1e627a95b8c0dc153948b54fa699ab8af457a53cb88257e1eb553b2d6882",
});

// The third include belongs only to this exact reviewed vhost.
const DATAZONE_INCLUDES = Object.freeze({
  ...NAMED_INCLUDES,
  "marketclaw-datazone-debug.conf": "bb51c738f19cec488244bc710d3973934dee811d7d092bc74df78bf73ab83373",
});

function readExactFile(file) {
  const absolute = path.resolve(file);
  const real = fs.realpathSync(absolute);
  const equal = process.platform === "win32" ? real.toLowerCase() === absolute.toLowerCase() : real === absolute;
  if (!equal || !fs.lstatSync(absolute).isFile()) throw new Error("unsafe topology source");
  return fs.readFileSync(absolute);
}

// Ports are supplied by the independently verified deployment context, never read
// from the file under test. ACTIVE_PORT remains the round's original current target.
function requireTopologyState(current, candidate, rollback, dark, phase, expected) {
  for (const port of [current, candidate, rollback, dark, expected]) {
    if (typeof port !== "string" || !/^[1-9][0-9]*$/.test(port) || String(Number(port)) !== port || Number(port) < 1024 || Number(port) > 65535) {
      throw new Error("topology state requires canonical unprivileged TCP ports");
    }
  }
  if (current !== rollback || new Set([current, candidate, dark]).size !== 3) throw new Error("topology context port identity mismatch");
  const stages = Object.freeze({
    predeploy: current, "candidate-started": current, "pre-cutover": current,
    "post-cutover": candidate, acceptance: candidate, rollback: candidate,
    "post-rollback": rollback,
  });
  if (!Object.hasOwn(stages, phase) || expected !== stages[phase]) throw new Error("topology phase expected-port mismatch");
  return expected;
}

function verifyNamed(vhost, upstream, activePort, expectedHash, migratedHash, candidate, rollback, dark, phase, expected) {
  const port = requireTopologyState(activePort, candidate, rollback, dark, phase, expected);
  verifyNamedSources(vhost, upstream, expectedHash, migratedHash);
  const upstreamText = readExactFile(upstream).toString("utf8");
  if (upstreamText !== `upstream marketclaw_active {\n    server 127.0.0.1:${port};\n    keepalive 32;\n}\n`) {
    const error = new Error("NAMED_RC11_V1 upstream identity mismatch");
    error.code = "TOPOLOGY_UPSTREAM_INVALID";
    throw error;
  }
  return `namedTopology=PASS profile=${VHOST_PROFILES[expectedHash]} phase=${phase} expectedActivePort=${port} httpReferences=8 httpsReferences=14 completeSources=true`;
}

function verifyNamedSources(vhost, upstream, expectedHash, migratedHash) {
  if (!vhost || !upstream || !Object.hasOwn(VHOST_PROFILES, expectedHash) || migratedHash !== expectedHash) {
    throw new Error("NAMED_RC11_V1 identity mismatch");
  }
  const directory = path.dirname(path.resolve(vhost));
  if (path.basename(vhost) !== "market.zhengmu.cn.conf" || path.resolve(upstream) !== path.join(directory, "marketclaw-active-upstream.inc")) {
    throw new Error("NAMED_RC11_V1 source path mismatch");
  }
  const hash = buffer => crypto.createHash("sha256").update(buffer).digest("hex");
  // Byte identity binds all 8 HTTP + 14 HTTPS route positions, modifiers, names,
  // duplicate absence, literal include origins, and unrelated preserved routes.
  // No whitespace normalization, count-only check, parser fallback or auto-detect.
  if (hash(readExactFile(vhost)) !== expectedHash) throw new Error("NAMED_RC11_V1 complete vhost contract mismatch");
  const includes = expectedHash === DATAZONE_VHOST_SHA256 ? DATAZONE_INCLUDES : NAMED_INCLUDES;
  for (const [name, digest] of Object.entries(includes)) {
    if (hash(readExactFile(path.join(directory, "includes", name))) !== digest) throw new Error("NAMED_RC11_V1 include contract mismatch");
  }
}

function count(text, needle) {
  return text.split(needle).length - 1;
}

function requirePort(value) {
  if (!/^[0-9]{2,5}$/.test(String(value)) || Number(value) < 1024 || Number(value) > 65535) {
    throw new Error("active port must be an unprivileged TCP port");
  }
  return String(value);
}

function inlineFor(port) {
  return `proxy_pass http://127.0.0.1:${requirePort(port)};`;
}

function transform(text, includePath, activePort) {
  if (!/^\/[A-Za-z0-9_./-]+$/.test(includePath) || !includePath.includes("marketclaw")) {
    throw new Error("include path must be an absolute MarketClaw-only path");
  }
  const inline = inlineFor(activePort);
  const includeLine = `include ${includePath};`;
  const inlineCount = count(text, inline);
  const namedCount = count(text, NAMED);
  const includeCount = count(text, includeLine);
  if (inlineCount === 0 && namedCount === EXPECTED_LOCATIONS && includeCount === 1) return text;
  if (inlineCount !== EXPECTED_LOCATIONS || namedCount !== 0 || includeCount !== 0) {
    throw new Error(`unexpected nginx topology: activeInline=${inlineCount} named=${namedCount} include=${includeCount}`);
  }
  return `${includeLine}\n${text.replaceAll(inline, NAMED)}`;
}

if (require.main === module) {
  if (process.argv[2] === "verify-named") {
    try {
      if (process.argv.length !== 13) throw new Error("verify-named requires vhost, upstream, current port, both hashes, candidate, rollback, dark, phase and expected port");
      console.log(verifyNamed(...process.argv.slice(3)));
    } catch (error) {
      console.error(String(error.message || error));
      // Only this typed, fully source-validated failure can enter recovery.
      process.exitCode = error.code === "TOPOLOGY_UPSTREAM_INVALID" ? 42 : 1;
    }
  } else {
  const [input, output, includePath, activePort] = process.argv.slice(2);
  if (!input || !output || !includePath || !activePort) {
    console.error("usage: nginx-upstream-transform.js <input> <output> <absolute-include-path> <active-port>");
    process.exit(2);
  }
  try {
    const original = fs.readFileSync(input, "utf8");
    const result = transform(original, includePath, activePort);
    fs.writeFileSync(output, result, { mode: 0o600, flag: "wx" });
  } catch (error) {
    console.error(String(error.message || error));
    process.exit(1);
  }
  }
}

module.exports = { transform, inlineFor, NAMED, EXPECTED_LOCATIONS, verifyNamed, verifyNamedSources, readExactFile, requireTopologyState, NAMED_VHOST_SHA256, APPLICATION_AUTH_VHOST_SHA256, DATAZONE_VHOST_SHA256, NAMED_INCLUDES };
