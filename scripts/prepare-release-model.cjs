'use strict';
// Invoked by the existing formal-slot runner. Never log environment contents.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
let phase = 'input';

function replaceOne(source, key, value) {
  const pattern = new RegExp(`^${key}=([^\\r\\n]*)`, 'gm');
  const assignments = new RegExp(`^[ \\t]*(?:export[ \\t]+)?${key}[ \\t]*=`, 'gm');
  assert.equal([...source.matchAll(assignments)].length, 1, `ambiguous ${key}`);
  assert.equal([...source.matchAll(pattern)].length, 1, `expected one ${key}`);
  assert.ok(!/[\r\n$'"\\]/.test(value), 'unsafe replacement');
  return source.replace(pattern, () => `${key}=${value}`);
}
function validateResolved(config, image, model) {
  assert.equal(config.services.app.image, image, 'resolved image mismatch');
  assert.equal(config.services.app.environment.MARKETCLAW_LLM_MODEL, model, 'resolved model mismatch');
}
function prepare(config, sourceFile, outputFile, runtimeFile, image, version, model) {
  phase = 'identity';
  assert.match(image, /^sha256:[0-9a-f]{64}$/);
  assert.match(version, /^v\d+\.\d+\.\d+$/);
  assert.match(model, /^[a-z0-9][a-z0-9.-]+$/);
  phase = 'runtime-source-count';
  const entries = config.services.app.env_file;
  assert.equal(entries?.length, 1, 'expected one explicit runtime env file');
  phase = 'runtime-source-absolute';
  const reference = typeof entries[0] === 'string' ? entries[0] : entries[0].path;
  assert.ok(['${MARKETCLAW_ENV_FILE}', '${MARKETCLAW_ENV_FILE:-.env}'].includes(reference), 'unsupported runtime source template');
  let interpolation = fs.readFileSync(sourceFile, 'utf8');
  replaceOne(interpolation, 'MARKETCLAW_ENV_FILE', 'validated');
  const declared = interpolation.match(/^MARKETCLAW_ENV_FILE=([^\r\n]*)/m)[1].trim();
  const original = /^(["']).*\1$/.test(declared) ? declared.slice(1, -1) : declared;
  assert.ok(!/[\r\n$'"\\]/.test(original), 'runtime source must be a literal path');
  assert.ok(!process.env.MARKETCLAW_ENV_FILE || process.env.MARKETCLAW_ENV_FILE === original, 'conflicting runtime source override');
  assert.ok(path.isAbsolute(original), 'runtime source must be absolute');
  phase = 'runtime-source-boundary';
  assert.ok(fs.realpathSync(original).replaceAll('\\', '/').startsWith('/opt/marketclaw/'), 'runtime source outside MarketClaw');
  phase = 'runtime-model-key';
  const runtime = replaceOne(fs.readFileSync(original, 'utf8'), 'MARKETCLAW_LLM_MODEL', model);
  for (const [key, value] of Object.entries({ MARKETCLAW_IMAGE: image, MARKETCLAW_RELEASE_ID: version, MARKETCLAW_ENV_FILE: runtimeFile })) {
    phase = key;
    interpolation = replaceOne(interpolation, key, value);
  }
  phase = 'exclusive-snapshot-write';
  // wx refuses retries over an existing release/rollback snapshot.
  assert.ok(!fs.existsSync(outputFile) && !fs.existsSync(runtimeFile), 'configuration snapshot already exists');
  fs.writeFileSync(runtimeFile, runtime, { flag: 'wx', mode: 0o600 });
  fs.writeFileSync(outputFile, interpolation, { flag: 'wx', mode: 0o600 });
}
if (require.main === module) {
  try {
    const [mode, ...args] = process.argv.slice(2);
    const config = JSON.parse(fs.readFileSync(0, 'utf8'));
    if (mode === 'prepare' && args.length === 6) prepare(config, ...args);
    else if (mode === 'verify' && args.length === 2) validateResolved(config, ...args);
    else throw new Error('invalid invocation');
    console.log('releaseModelConfiguration=PASS');
  } catch {
    // Assertions may contain source data; emit no raw exception or config.
    console.error(`releaseModelConfiguration=FAIL phase=${phase}`);
    process.exit(1);
  }
}
module.exports = { prepare, replaceOne, validateResolved };
