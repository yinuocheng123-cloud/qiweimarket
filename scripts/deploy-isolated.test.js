const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { validate, checkCompose, execute } = require('./deploy-isolated');
const config = () => ({ environment: 'test', project: 'marketclaw-test-delivery', commit: 'a'.repeat(40), version: 'p0-test', image: 'sha256:' + 'a'.repeat(64), postgresImage: 'postgres@sha256:' + 'b'.repeat(64), caddyImage: 'caddy@sha256:' + 'c'.repeat(64), port: 34447, envFile: path.resolve('test.env'), stateDirectory: path.resolve('test-state'), minimumFreeBytes: 2 * 1024 ** 3 });
const spec = () => ({ services: { app: { environment: { AUTH_MODE: 'required', DATABASE_URL: 'postgresql://mc_test_user:abcdefghijklmnopqrstuvwx@postgres/mc_test_db', MARKETCLAW_SESSION_SECRET: 's'.repeat(48) } }, postgres: { environment: { POSTGRES_USER: 'mc_test_user', POSTGRES_DB: 'mc_test_db', POSTGRES_PASSWORD: 'abcdefghijklmnopqrstuvwx' } }, caddy: { environment: {} } }, volumes: { data: { name: 'marketclaw-test-delivery_data' } }, networks: { default: { name: 'marketclaw-test-delivery_default' } } });
test('production, moving tags, ambiguous target and unsafe port rejected before execution', () => {
  for (const patch of [{ environment: 'production' }, { project: 'marketclaw-production' }, { image: 'app:latest' }, { port: 3227 }, { commit: 'main' }]) assert.throws(() => validate({ ...config(), ...patch }));
});
test('compose isolates network, storage, database, session and published ports', () => {
  const result = checkCompose(spec(), config());
  assert.equal(result.services.caddy.ports[0].host_ip, '127.0.0.1');
  assert.deepEqual(result.services.postgres.ports, []);
  for (const alter of [s => s.services.app.environment.DATABASE_URL = 'postgresql://x:y@production/prod', s => s.volumes.data.external = true, s => s.networks.default.external = true, s => s.services.app.environment.WECOM_SUITE_SECRET = 'must-not-copy', s => s.services.app.environment.AUTH_MODE = 'test', s => s.services.app.privileged = true]) {
    const s = spec(); alter(s); assert.throws(() => checkCompose(s, config()));
  }
});
test('first/repeated orchestration and failure stop are simulations, not Docker acceptance', () => {
  let calls = [];
  const io = { step: s => calls.push(s) };
  const result = execute(config(), io); const first = [...calls];
  calls = []; execute(config(), io); assert.deepEqual(calls, first);
  assert.equal(result.businessAcceptance, 'PASS_LOCAL_FIXED_IMAGE');
  assert.equal(result.realWecom, 'PENDING_REAL');
  assert.ok(first.indexOf('business-acceptance') < first.indexOf('record'));
  assert.ok(first.indexOf('restore-probe') < first.indexOf('migration'));
  for (const stop of first) {
    const observed = [];
    assert.throws(() => execute(config(), { step(s) { observed.push(s); if (s === stop) throw Error('injected'); } }));
    assert.equal(observed.at(-1), stop);
  }
});
