// Local/isolated rehearsal only. Production continues through its approved release flow.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const fail = code => { throw new Error(code); };
function validate(c) {
  if (!c || !['test', 'staging'].includes(c.environment)) fail('NONPRODUCTION_TARGET_REQUIRED');
  if (!/^marketclaw-(test|staging)-[a-z0-9-]{1,32}$/.test(c.project) || !c.project.startsWith(`marketclaw-${c.environment}-`)) fail('ISOLATED_PROJECT_REQUIRED');
  if (!/^[a-f0-9]{40}$/.test(c.commit) || !/^[a-zA-Z0-9._-]{1,80}$/.test(c.version)) fail('FIXED_VERSION_REQUIRED');
  for (const key of ['image', 'postgresImage', 'caddyImage']) if (!/^[a-z0-9./:_-]+@sha256:[a-f0-9]{64}$/.test(c[key]) && !(key === 'image' && /^sha256:[a-f0-9]{64}$/.test(c[key]))) fail('IMMUTABLE_IMAGE_REQUIRED');
  if (!Number.isInteger(c.port) || c.port < 34000 || c.port > 34999) fail('ISOLATED_LOOPBACK_PORT_REQUIRED');
  if (!path.isAbsolute(c.envFile) || !path.isAbsolute(c.stateDirectory)) fail('ABSOLUTE_LOCAL_PATHS_REQUIRED');
  if (!Number.isInteger(c.minimumFreeBytes) || c.minimumFreeBytes < 2 * 1024 ** 3) fail('CAPACITY_THRESHOLD_REQUIRED');
  return c;
}
function checkCompose(spec, c) {
  const services = spec.services;
  if (Object.keys(services).sort().join(',') !== 'app,caddy,postgres') fail('COMPOSE_SERVICE_SCOPE');
  if (services.app.environment.AUTH_MODE !== 'required') fail('AUTH_REQUIRED');
  const pg = services.postgres.environment;
  const db = new URL(services.app.environment.DATABASE_URL);
  if (db.hostname !== 'postgres' || (db.port && db.port !== '5432') || decodeURIComponent(db.pathname.slice(1)) !== pg.POSTGRES_DB || decodeURIComponent(db.username) !== pg.POSTGRES_USER || decodeURIComponent(db.password) !== pg.POSTGRES_PASSWORD) fail('DATABASE_ISOLATION_FAILED');
  if (!/^[a-z][a-z0-9_]{2,40}$/.test(pg.POSTGRES_DB) || !pg.POSTGRES_DB.startsWith('mc_test_') || !pg.POSTGRES_USER.startsWith('mc_test_') || pg.POSTGRES_PASSWORD.length < 24) fail('TEST_DATABASE_IDENTITY_REQUIRED');
  if ((services.app.environment.MARKETCLAW_SESSION_SECRET || '').length < 32) fail('ISOLATED_SESSION_SECRET_REQUIRED');
  // Real WeCom credentials are not imported by this local rehearsal entry.
  for (const [key, value] of Object.entries(services.app.environment)) if (/^WECOM_/.test(key) && value) fail('WECOM_CONFIGURATION_REQUIRES_SEPARATE_VERIFICATION');
  if (services.app.environment.WECOM_APP_ORIGIN) fail('WECOM_CONFIGURATION_REQUIRES_SEPARATE_VERIFICATION');
  const localKeys = new Set(['DATABASE_URL', 'AUTH_MODE', 'MARKETCLAW_SESSION_SECRET', 'MARKETCLAW_RELEASE_ID', 'POSTGRES_DB', 'POSTGRES_USER', 'POSTGRES_PASSWORD', 'MARKETCLAW_LLM_PROVIDER', 'MARKETCLAW_LLM_MODEL', 'MARKETCLAW_LLM_BASE_URL', 'ARK_API_KEY', 'MARKETCLAW_REASONING_ARCHITECTURE', 'MARKETCLAW_V3_CANDIDATE_VALIDATED', 'MARKETCLAW_KNOWLEDGE_V1_ENABLED']);
  for (const key of Object.keys(services.app.environment)) if (!localKeys.has(key)) fail('UNREVIEWED_ENVIRONMENT_KEY');
  for (const volume of Object.values(spec.volumes || {})) {
    if (volume.external) fail('EXTERNAL_VOLUME_FORBIDDEN');
    if (volume.name && !volume.name.startsWith(c.project + '_')) fail('VOLUME_NAMESPACE_MISMATCH');
  }
  for (const network of Object.values(spec.networks || {})) if (network.external || (network.name && !network.name.startsWith(c.project + '_'))) fail('NETWORK_NAMESPACE_MISMATCH');
  services.caddy.ports = [{ target: 80, published: String(c.port), host_ip: '127.0.0.1', protocol: 'tcp' }];
  services.app.ports = []; services.postgres.ports = [];
  services.caddy.environment.MARKETCLAW_PUBLIC_HOST = ':80';
  // config --format json resolves the existing Caddyfile bind; reject additional mounts.
  for (const [name, service] of Object.entries(services)) {
    if (service.privileged || service.network_mode || service.pid || service.devices?.length || service.container_name || service.build) fail('UNSAFE_CONTAINER_CONFIGURATION');
    for (const mount of service.volumes || []) if (mount.type !== 'volume' && !(name === 'caddy' && mount.type === 'bind' && path.resolve(mount.source) === path.join(root, 'Caddyfile') && mount.read_only)) fail('UNAPPROVED_MOUNT');
    service.mem_limit = name === 'app' ? '1g' : '256m';
    service.cpus = name === 'app' ? 1 : 0.5;
  }
  return spec;
}
function execute(c, io) {
  validate(c);
  // Each step must complete successfully before any subsequent mutation.
  io.step('preflight', c);
  io.step('artifact', c);
  io.step('database-start', c);
  io.step('backup', c);
  io.step('restore-probe', c);
  io.step('migration', c);
  io.step('start', c);
  io.step('health-and-identity', c);
  io.step('auth-boundary', c);
  io.step('business-acceptance', c);
  io.step('record', c);
  return { status: 'PASS_LOCAL', businessAcceptance: 'PASS_LOCAL_FIXED_IMAGE', realWecom: 'PENDING_REAL' };
}
function run(config, configPath) {
  const c = validate(config);
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, TEMP: process.env.TEMP,
    APPDATA: process.env.APPDATA, LOCALAPPDATA: process.env.LOCALAPPDATA, ProgramData: process.env.ProgramData, ProgramFiles: process.env.ProgramFiles, 'ProgramFiles(x86)': process.env['ProgramFiles(x86)'], ComSpec: process.env.ComSpec, PATHEXT: process.env.PATHEXT,
    MARKETCLAW_ENV_FILE: c.envFile, MARKETCLAW_IMAGE: c.image, MARKETCLAW_POSTGRES_IMAGE: c.postgresImage, MARKETCLAW_CADDY_IMAGE: c.caddyImage,
    MARKETCLAW_RELEASE_ID: c.version, MARKETCLAW_PUBLIC_HOST: 'http://localhost' };
  let composeText, backup, step = 'configuration';
  function docker(args, input, outputFile) {
    const out = outputFile ? fs.openSync(outputFile, 'wx', 0o600) : 'pipe';
    let result;
    try { result = spawnSync('docker', args, { env, input, encoding: outputFile ? undefined : 'utf8', stdio: ['pipe', out, 'pipe'], timeout: 180000, maxBuffer: 16 * 1024 * 1024, windowsHide: true }); }
    finally { if (typeof out === 'number') fs.closeSync(out); }
    if (result.error || result.status !== 0) fail(`STEP_FAILED_${step.toUpperCase().replaceAll('-', '_')}`); // Never print provider/compose stderr or environment.
    return result.stdout;
  }
  const compose = (args, outputFile) => docker(['compose', '--project-name', c.project, '-f', '-', ...args], composeText, outputFile);
  const isolatedUrl = `http://127.0.0.1:${c.port}`;
  function probe(route) {
    // No host DNS or externally supplied URL; use the exact isolated Caddy instance.
    return JSON.parse(compose(['exec', '-T', 'app', 'node', '-e', `fetch('http://caddy${route}',{redirect:'manual',headers:{host:'localhost'}}).then(async r=>console.log(JSON.stringify({status:r.status,body:await r.text()}))).catch(()=>process.exit(1))`]));
  }
  try {
    return execute(c, { step(name) {
      step = name;
      if (name === 'preflight') {
        step = 'preflight-context';
        if (process.env.DOCKER_HOST || process.env.DOCKER_CONTEXT) fail('REMOTE_DOCKER_OVERRIDE_FORBIDDEN');
        const context = JSON.parse(docker(['context', 'inspect']))[0];
        if (!/^(unix:\/\/\/|npipe:\/\/)/.test(context?.Endpoints?.docker?.Host || '')) fail('LOCAL_DOCKER_REQUIRED');
        docker(['info', '--format', '{{.ServerVersion}}']);
        const occupants = docker(['ps', '--filter', `publish=${c.port}`, '--format', '{{.Label "com.docker.compose.project"}}']).trim();
        if (occupants && occupants.split(/\r?\n/).some(p => p !== c.project)) fail('PORT_ALREADY_IN_USE');
        step = 'preflight-capacity';
        const stat = fs.statfsSync(path.dirname(c.stateDirectory));
        if (stat.bavail * stat.bsize < c.minimumFreeBytes) fail('DISK_CAPACITY_FAILED');
        step = 'preflight-compose';
        const raw = docker(['compose', '--env-file', c.envFile, '--project-name', c.project, '-f', path.join(root, 'compose.yml'), 'config', '--format', 'json']);
        composeText = JSON.stringify(checkCompose(JSON.parse(raw), c));
        step = 'preflight-state';
        fs.mkdirSync(c.stateDirectory, { recursive: true, mode: 0o700 });
        const identityFile = path.join(c.stateDirectory, 'target.json');
        const identity = { project: c.project, port: c.port, envFile: c.envFile };
        if (fs.existsSync(identityFile)) {
          if (JSON.stringify(JSON.parse(fs.readFileSync(identityFile, 'utf8'))) !== JSON.stringify(identity)) fail('TARGET_IDENTITY_CHANGED');
        } else fs.writeFileSync(identityFile, JSON.stringify(identity), { flag: 'wx', mode: 0o600 });
      }
      if (name === 'artifact') {
        // Images must already be locally pulled/imported by the approved artifact flow.
        for (const image of [c.image, c.postgresImage, c.caddyImage]) {
          const details = JSON.parse(docker(['image', 'inspect', image]))[0];
          if (image.startsWith('sha256:') ? details.Id !== image : !details.RepoDigests?.includes(image)) fail('IMAGE_DIGEST_MISMATCH');
          if (image === c.image && (details.Config.Labels?.['org.opencontainers.image.revision'] !== c.commit || details.Config.Labels?.['org.opencontainers.image.version'] !== c.version)) fail('OCI_IDENTITY_MISMATCH');
        }
      }
      if (name === 'restore-probe') {
        const container = compose(['ps', '-q', 'postgres']).trim();
        if (!/^[a-f0-9]{12,64}$/.test(container)) fail('ISOLATED_DATABASE_CONTAINER_MISSING');
        const restoreDb = `mc_restore_${Date.now()}`;
        docker(['exec', container, 'sh', '-eu', '-c', 'createdb -U "$POSTGRES_USER" "$1"', 'restore-probe', restoreDb]);
        docker(['exec', '-i', container, 'sh', '-eu', '-c', 'pg_restore --exit-on-error --no-owner --no-acl -U "$POSTGRES_USER" -d "$1"', 'restore-probe', restoreDb], fs.readFileSync(backup));
        fs.writeFileSync(backup + '.restore.json', JSON.stringify({ database: restoreDb, status: 'PASS_LOCAL', retained: true }), { flag: 'wx', mode: 0o600 });
      }
      if (name === 'database-start') compose(['up', '-d', '--no-build', '--pull', 'never', '--wait', 'postgres']);
      if (name === 'backup') {
        backup = path.join(c.stateDirectory, `database-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.dump`);
        compose(['exec', '-T', 'postgres', 'sh', '-eu', '-c', 'pg_dump -Fc --no-owner --no-acl -U "$POSTGRES_USER" "$POSTGRES_DB"'], backup);
        // Verify archive structure inside the same fixed PostgreSQL image; never restore over source.
        docker(['run', '--rm', '--network', 'none', '-i', '--entrypoint', 'pg_restore', c.postgresImage, '--list'], fs.readFileSync(backup));
        fs.writeFileSync(backup + '.sha256', crypto.createHash('sha256').update(fs.readFileSync(backup)).digest('hex'), { mode: 0o600, flag: 'wx' });
      }
      if (name === 'migration') compose(['run', '--rm', '--no-deps', '--entrypoint', 'node', 'app', 'node_modules/prisma/build/index.js', 'migrate', 'deploy']);
      if (name === 'start') compose(['up', '-d', '--no-build', '--pull', 'never', '--wait', 'app', 'caddy']);
      if (name === 'health-and-identity') {
        const health = probe('/api/health');
        if (health.status !== 200 || JSON.parse(health.body).status !== 'ok') fail('HEALTH_FAILED');
        const container = compose(['ps', '-q', 'app']).trim();
        const running = JSON.parse(docker(['inspect', container]))[0];
        const expected = JSON.parse(docker(['image', 'inspect', c.image]))[0];
        if (running.Image !== expected.Id || running.State.Health?.Status !== 'healthy') fail('RUNNING_IMAGE_MISMATCH');
        const build = JSON.parse(compose(['exec', '-T', 'app', 'node', '-e', "const fs=require('fs');const e=JSON.parse(fs.readFileSync('.next/required-server-files.json','utf8')).config.env;console.log(JSON.stringify({commit:e.MARKETCLAW_BUILD_COMMIT,releaseTag:e.MARKETCLAW_RELEASE_TAG}))"]));
        if (build.commit !== c.commit || build.releaseTag !== c.version) fail('RUNNING_VERSION_MISMATCH');
      }
      if (name === 'auth-boundary') {
        for (const route of ['/api/build-info', '/api/admin', '/api/admin/knowledge', '/api/platform/enterprises']) if (![401, 403].includes(probe(route).status)) fail('UNAUTHENTICATED_ACCESS');
      }
      if (name === 'business-acceptance') {
        const result = spawnSync(process.execPath, [path.join(root, 'scripts/isolated-artifact-acceptance.js'), configPath], { env, encoding: 'utf8', timeout: 120000, windowsHide: true });
        if (result.error || result.status !== 0) fail('FIXED_ARTIFACT_ACCEPTANCE_FAILED');
        const evidence = JSON.parse(result.stdout.trim());
        if (evidence.status !== 'PASS_LOCAL' || evidence.commit !== c.commit) fail('FIXED_ARTIFACT_EVIDENCE_MISMATCH');
      }
      if (name === 'record') fs.writeFileSync(path.join(c.stateDirectory, 'last-success.json'), JSON.stringify({ commit: c.commit, version: c.version, image: c.image, backup, url: isolatedUrl, businessAcceptance: 'PASS_LOCAL_FIXED_IMAGE', realWecom: 'PENDING_REAL' }, null, 2), { mode: 0o600 });
    }});
  } catch (error) {
    // No automatic DB restore: failed migration/start can leave useful new writes.
    console.error(JSON.stringify({ status: 'BLOCKED', step, code: /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'LOCAL_EXECUTION_FAILED', errorType: error.name, systemCode: /^[A-Z0-9_]+$/.test(error.code || '') ? error.code : undefined, backup: backup || null, recovery: 'Keep database and volumes; inspect failure before choosing a compatible previous application image. Database restore requires a separate isolated target.' }));
    throw new Error('DEPLOYMENT_STOPPED');
  } finally { composeText = undefined; }
}
if (require.main === module) {
  try { if (process.argv.length !== 3) fail('USAGE_NODE_DEPLOY_ISOLATED_JSON'); console.log(JSON.stringify(run(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), path.resolve(process.argv[2])))); }
  catch { process.exitCode = 1; }
}
module.exports = { validate, checkCompose, execute };
