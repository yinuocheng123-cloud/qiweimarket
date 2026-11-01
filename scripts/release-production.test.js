const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const ps = path.join(root, "scripts/release-production.ps1");
const psSource = fs.readFileSync(ps, "utf8").replace(/\r/g, '');
const remote = fs.readFileSync(path.join(root, "deployment/shared-host/scripts/release-formal-slot.sh"), "utf8").replace(/\r/g, '');

test("one-click entry exposes the complete ordered plan without external writes", () => {
  const declaration = psSource.match(/\$stages\s*=\s*@\(([^)]+)\)/);
  assert.ok(declaration, "ordered stage declaration missing");
  const stages = [...declaration[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(stages, ['fixed-artifact-identity','server-capacity-before-transfer','artifact-acquire','server-backup-and-restore','candidate','production','technical-acceptance','owner-business-acceptance','approved-resource-finalization']);
  assert.match(psSource, /if \(\$PlanOnly\) \{ Write-Output \('oneClickPlan=' \+ \(\$stages -join ' -> '\)\); exit 0 \}/);
});

test('formal entry actually rejects low capacity before any operation; exact thresholds continue', () => {
  const os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketclaw-capacity-gate-'));
  const shell = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/sh';
  try {
    const common = fs.readFileSync(path.join(root, 'deployment/shared-host/scripts/common.sh'), 'utf8').replace(/\r/g, '');
    fs.writeFileSync(path.join(dir, 'common.sh'), common);
    fs.writeFileSync(path.join(dir, 'release-formal-slot.sh'), remote.replace(/\r/g, ''));
    const prefix = 'Filesystem 1024-blocks Used Available Capacity Mounted on\n';
    function run(available, percent, failure = false) {
      const script = `df() { printf '%s\\n' '${prefix}/dev/mock 200000000 100000000 ${available} ${percent}% /'; return ${failure ? 1 : 0}; }\n. ./release-formal-slot.sh\n`;
      return spawnSync(shell, ['-c', script, './release-formal-slot.sh'], { cwd: dir, encoding: 'utf8' });
    }
    for (const [free, use, failure] of [[36700159, 70], [36700160, 71], [13377804, 89], ['bad', 60], [40000000, 60, true]]) {
      const denied = run(free, use, failure);
      assert.equal(denied.status, 1, denied.stderr); assert.match(denied.stderr, /capacityGate=FAIL/);
      assert.doesNotMatch(denied.stderr, /usage:|missing release input/);
    }
    const accepted = run(36700160, 70);
    assert.equal(accepted.status, 2, accepted.stderr); assert.match(accepted.stdout, /capacityGate=PASS/);
    assert.match(accepted.stderr, /usage: release-formal-slot/);
    for (const target of ['docker compose --env-file "$release/.candidate.env" -f "$MC_CANDIDATE_ROOT/compose.yml" -f "$MC_CANDIDATE_ROOT/compose.network.yml" run --rm --no-deps --entrypoint node app node_modules/prisma/build/index.js migrate deploy', 'if ! docker compose --env-file "$release/.active.env"']) {
      const at = remote.indexOf(target); assert.ok(at > 0); assert.ok(remote.slice(0, at).trimEnd().endsWith('capacity_gate'));
      const guarded = remote.slice(remote.lastIndexOf('capacity_gate', at), at) + 'printf NEXT_OPERATION';
      for (const [free, use, pass] of [[36700159, 70, false], [40000000, 71, false], [36700160, 70, true]]) {
        const result = spawnSync(shell, ['-s'], { cwd: dir, input: `set -eu\n. ./common.sh\ndf() { printf '%s\\n' '${prefix}/dev/mock 200000000 100000000 ${free} ${use}% /'; }\n${guarded}`, encoding: 'utf8' });
        assert.equal(result.status, pass ? 0 : 1); assert.equal(result.stdout.includes('NEXT_OPERATION'), pass);
      }
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('PowerShell transport invokes the actual capacity preflight and halts downstream on rejection', () => {
  const os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketclaw-transport-gate-'));
  const pwsh = process.platform === 'win32' ? 'powershell.exe' : 'pwsh';
  const shell = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/sh';
  const func = psSource.slice(psSource.indexOf('function Assert-ServerCapacity {'), psSource.indexOf('# End reusable capacity preflight.'));
  assert.ok(psSource.indexOf('\nAssert-ServerCapacity\n') < psSource.indexOf('$temporary ='));
  assert.match(psSource, /Join-Path \$root 'deployment\/shared-host\/scripts\/common.sh'/);
  assert.match(func, /StrictHostKeyChecking=yes/);
  try {
    for (const [free, use, pass] of [[13377804, 89, false], [40000000, 71, false], [36700160, 70, true]]) {
      const mock = `df() { printf '%s\\n' 'Filesystem 1024-blocks Used Available Capacity Mounted on' '/dev/mock 200000000 100000000 ${free} ${use}% /'; }\n`;
      const source = `$ErrorActionPreference='Stop'\n$root='${root.replace(/'/g,"''")}'\n$SshIdentity='mock'\n$ServerTarget='mock'\n` +
        `function ssh { $script = ($input | Out-String); ('${mock.replace(/'/g,"''")}' + $script) | & '${shell}' -s; $global:LASTEXITCODE=$LASTEXITCODE }\n` + func + '\nAssert-ServerCapacity\nWrite-Output TRANSFER_ALLOWED\n';
      const result = spawnSync(pwsh, ['-NoProfile', '-EncodedCommand', Buffer.from(source, 'utf16le').toString('base64')], { encoding: 'utf8', cwd: root });
      assert.ifError(result.error); assert.equal(result.status === 0, pass, result.stderr);
      assert.equal(result.stdout.includes('TRANSFER_ALLOWED'), pass, result.stdout);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("remote entry is fail-closed, restores backup, and rolls back only the MarketClaw app", () => {
  for (const marker of ["FORMAL_RELEASE_APPROVED", "database.dump", "pg_restore", "migrate deploy", "old_index", "new_index", "rollback()", "sourceDatabaseRestored=false", "$knowledge_count_before|1|1"]) assert.match(remote, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(remote, /docker system prune|docker volume rm|DROP TABLE|git pull|git clone/);
});

test("release inputs reject traversal and unsupported versions before operations", () => {
  assert.match(remote, /\^v\[0-9\]\+\\\.\[0-9\]\+\\\.\[0-9\]\+\$/);
  assert.match(remote, /\/opt\/marketclaw\/\*/);
  assert.match(remote, /metadata is not in exact release directory/);
});

test("actual restore-network shell path rejects unsafe reuse and preserves borrowed networks", () => {
  const segment = remote.slice(remote.indexOf('restore_name='), remote.indexOf('docker run -d --name "$restore_name"'));
  const shell = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/sh';
  function run(network, facts = 'true|0', existing = false) {
    const script = `set -eu\nexec 3>&2\nversion=v1.4.12\nMC_RESTORE_NETWORK='${network}'\n` +
      `docker() { printf 'CALL:%s\\n' "$*" >&3; case "$*" in inspect*) return ${existing ? 0 : 1};; 'network inspect'*) printf '%s\\n' '${facts}';; esac; }\n` + segment;
    return spawnSync(shell, ['-s'], { input: script.replace(/\r/g, ''), encoding: 'utf8' });
  }
  const borrowed = run('marketclaw-restore-existing');
  assert.equal(borrowed.status, 0, borrowed.stderr);
  assert.match(borrowed.stderr, /CALL:rm -f marketclaw-1.4.12-restore-check/);
  assert.doesNotMatch(borrowed.stderr, /CALL:network (create|rm)/);
  const created = run('');
  assert.equal(created.status, 0, created.stderr);
  assert.match(created.stderr, /CALL:network create --internal marketclaw-1.4.12-restore-check-network/);
  assert.match(created.stderr, /CALL:network rm marketclaw-1.4.12-restore-check-network/);
  for (const [network, facts, existing] of [['shared', 'true|0', false], ['marketclaw-restore-existing', 'false|0', false], ['marketclaw-restore-existing', 'true|1', false], ['marketclaw-restore-existing', 'true|0', true]]) {
    const denied = run(network, facts, existing);
    assert.equal(denied.status, 1, denied.stderr);
    assert.doesNotMatch(denied.stderr, /CALL:(rm|network (create|rm))/);
  }
});

test("other project snapshots compare stable identity and health rather than elapsed uptime", () => {
  assert.match(remote, /\{\{\.State.Status\}\}/);
  assert.match(remote, /\{\{\.State.Health.Status\}\}/);
  assert.doesNotMatch(remote, /\{\{\.Status\}\}/);
  assert.match(remote, /cmp -s "\$backup\/unrelated-before.txt" "\$backup\/unrelated-after.txt"/);
});

test("restore waits for final TCP server, and separate attempts never overwrite backups", () => {
  assert.match(remote, /pg_isready -h 127\.0\.0\.1 -U postgres -d restore_check/);
  assert.match(remote, /-predeploy-\$\(date -u \+%Y%m%dT%H%M%SZ\)/);
  assert.match(remote, /\[ ! -e "\$backup" \]/);
});

test("production acceptance uses the existing authorization schema field", () => {
  const schema = fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf8');
  assert.match(schema, /model WecomAuthorization \{[\s\S]*?authorizationStatus\s+String/);
  assert.match(remote, /AND "authorizationStatus"='active'/);
  assert.doesNotMatch(remote, /AND status='active'/);
});

test("official archive identity accepts platform/config IDs but rejects substituted artifacts", () => {
  const vm = require('node:vm');
  const crypto = require('node:crypto');
  const body = remote.split("<<'ARCHIVE_IDENTITY'\n")[1].split('\nARCHIVE_IDENTITY')[0];
  const config = 'sha256:' + '1'.repeat(64);
  const bytes = Buffer.from(JSON.stringify({ config: { digest: config } }));
  const digest = 'sha256:' + crypto.createHash('sha256').update(bytes).digest('hex');
  const tag = 'ghcr.io/yinuocheng123-cloud/marketclaw:v1.4.12';
  const hash = '2'.repeat(64);
  function run(loaded = digest, suppliedHash = hash, corrupt = false, declaredTag = tag) {
    const index = { manifests: [{ digest, annotations: { 'io.containerd.image.name': declaredTag } }] };
    vm.runInNewContext(body, {
      process: { argv: ['node', '-', 'metadata', 'archive', loaded, suppliedHash] }, console: { log() {} },
      require(name) {
        if (name === 'node:fs') return { readFileSync: () => JSON.stringify({ offlineArchiveSHA256: hash, imageTag: tag }) };
        if (name === 'node:child_process') return { execFileSync(cmd, args) { assert.equal(cmd, 'tar'); assert.equal(args[1], 'archive'); return args[2] === 'index.json' ? Buffer.from(JSON.stringify(index)) : corrupt ? Buffer.from('{}') : bytes; } };
        return require(name);
      }
    });
  }
  run(); run(config);
  assert.throws(() => run('sha256:' + '3'.repeat(64)), /loaded image differs/);
  assert.throws(() => run(digest, '4'.repeat(64)), /archive SHA mismatch/);
  assert.throws(() => run(digest, hash, true));
  assert.throws(() => run(digest, hash, false, 'another-project:v1'));
});

test('model preparation preserves original envs and fails closed on ambiguous or stale Compose values', () => {
  const os = require('node:os');
  const vm = require('node:vm');
  const helper = fs.readFileSync(path.join(__dirname, 'prepare-release-model.cjs'), 'utf8');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketclaw-model-env-'));
  const module = {exports:{}};
  const runtimeProcess={env:{}};
  // Only filesystem location is adapted in this Windows-compatible unit test.
  vm.runInNewContext(helper, {module, process:runtimeProcess, require: id => id === 'node:fs' ? {...fs, realpathSync: () => '/opt/marketclaw/test/runtime.env'} : require(id)});
  const {prepare, replaceOne, validateResolved} = module.exports;
  const image = 'sha256:' + '1'.repeat(64), model = 'doubao-seed-2-0-lite-260428';
  try {
    const source=path.join(dir,'source.env'), runtime=path.join(dir,'old-runtime.env').replaceAll('\\','/');
    const original='MARKETCLAW_IMAGE=old\nMARKETCLAW_RELEASE_ID=v1.4.23\nMARKETCLAW_ENV_FILE='+runtime+'\nOTHER_SETTING=retain\n';
    const oldRuntime='MARKETCLAW_LLM_MODEL=doubao-seed-2-0-lite-260215\nARK_API_KEY=synthetic-only\nUNCHANGED="a$literal#value"\n';
    fs.writeFileSync(source,original);fs.writeFileSync(runtime,oldRuntime);
    const output=path.join(dir,'new.env'), target=path.join(dir,'new-runtime.env').replaceAll('\\','/');
    const config={services:{app:{env_file:[{path:'${MARKETCLAW_ENV_FILE:-.env}'}]}}};
    prepare(config,source,output,target,image,'v1.4.25',model);
    assert.equal(fs.readFileSync(source,'utf8'),original);assert.equal(fs.readFileSync(runtime,'utf8'),oldRuntime);
    assert.equal(fs.readFileSync(target,'utf8'),oldRuntime.replace('260215','260428'));
    assert.equal(fs.readFileSync(output,'utf8'),original.replace('=old\n','='+image+'\n').replace('v1.4.23','v1.4.25').replace(runtime,target));
    const rollback=path.join(dir,'rollback.env'),rollbackRuntime=path.join(dir,'rollback.runtime.env').replaceAll('\\','/');
    prepare({services:{app:{env_file:['${MARKETCLAW_ENV_FILE}']}}},source,rollback,rollbackRuntime,'sha256:'+'2'.repeat(64),'v1.4.23','doubao-seed-2-0-lite-260215');
    assert.equal(fs.readFileSync(rollbackRuntime,'utf8'),oldRuntime);
    runtimeProcess.env.MARKETCLAW_ENV_FILE='/other-project/runtime.env';
    assert.throws(()=>prepare(config,source,output,target,image,'v1.4.25',model),/conflicting runtime source override/);
    delete runtimeProcess.env.MARKETCLAW_ENV_FILE;
    assert.throws(()=>prepare({services:{app:{env_file:[runtime]}}},source,output,target,image,'v1.4.25',model),/unsupported runtime source template/);
    assert.throws(()=>prepare(config,source,output,target,image,'v1.4.25',model),/already exists/);
    assert.throws(()=>prepare({services:{app:{env_file:[runtime,runtime]}}},source,output,target,image,'v1.4.25',model),/one explicit/);
    for(const text of ['OTHER=x', 'MARKETCLAW_LLM_MODEL=a\nMARKETCLAW_LLM_MODEL=b', 'MARKETCLAW_LLM_MODEL=a\n export MARKETCLAW_LLM_MODEL=b']) assert.throws(()=>replaceOne(text,'MARKETCLAW_LLM_MODEL',model));
    const resolved={services:{app:{image,environment:{MARKETCLAW_LLM_MODEL:model}}}};
    validateResolved(resolved,image,model);
    assert.throws(()=>validateResolved(resolved,'sha256:'+'2'.repeat(64),model),/image mismatch/);
    assert.throws(()=>validateResolved(resolved,image,'doubao-seed-2-0-lite-260215'),/model mismatch/);
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('formal release validates both effective slot configurations before production actions and snapshots rollback', () => {
  const beforeMigration=remote.slice(0,remote.indexOf('capacity_gate\ndocker compose --env-file "$release/.candidate.env"'));
  for(const slot of ['candidate','active']) {
    assert.ok(beforeMigration.includes(`verify_slot_config "$release/.${slot}.env"`));
    assert.ok(beforeMigration.includes(`--env-file "$release/.${slot}.env" -f "$MC_${slot.toUpperCase()}_ROOT/compose.yml" -f "$MC_${slot.toUpperCase()}_ROOT/compose.network.yml" run --rm --no-deps --entrypoint node app scripts/start.js --check-runtime`));
  }
  assert.match(remote,/--network none --read-only "\$image_id" node scripts\/start.js --print-runtime-contract/);
  assert.match(remote,/rollback\(\) \{\s+docker compose --env-file "\$backup\/rollback.env"/);
  assert.match(remote,/aiRollback=UNAVAILABLE retiredModel=260215/);
  assert.match(psSource,/scripts\/prepare-release-model.cjs/);
});


const workflowSource=fs.readFileSync(path.join(root,'.github/workflows/release-image.yml'),'utf8').replace(/\r/g,'');
const bash=process.platform==='win32'?'C:/Program Files/Git/bin/bash.exe':'/bin/bash';
test('same-version events share one lock, builds skip reused artifacts and tar export is opt-in',()=>{
  assert.match(workflowSource,/group: marketclaw-v1-release-image-\$\{\{ github.event_name == 'push' && github.ref_name \|\| inputs.release_tag \}\}/);
  assert.match(workflowSource,/cancel-in-progress: false/);
  assert.match(workflowSource,/id: build\n\s+if: steps.existing.outputs.reused == 'false'/);
  assert.match(workflowSource,/id: offline\n\s+if: github.event_name == 'workflow_dispatch' && inputs.export_offline/);
  assert.match(workflowSource,/docker tag "\$REGISTRY\/\$IMAGE_NAME@\$IMAGE_DIGEST" "\$IMAGE_REF"/);
  assert.match(workflowSource,/\.Config.Labels\["org.opencontainers.image.revision"\] == \$sha/);
  assert.match(workflowSource,/\.Config.Labels\["org.opencontainers.image.version"\] == \$version/);
  assert.doesNotMatch(psSource,/Run (?:git|gh|npm\.cmd|npx\.cmd)|docker build/);
});
test('actual workflow resolution shell reuses exact digest and rejects mismatch, missing delivered image and auth errors',()=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'marketclaw-image-reuse-'));
  const digest='sha256:'+'1'.repeat(64),ref='ghcr.io/yinuocheng123-cloud/marketclaw:v1.4.28';
  const part=workflowSource.split('      - name: Resolve existing release without rebuilding\n')[1];
  const body=part.split('        run: |\n')[1].split('\n      - name:')[0].split('\n').map(l=>l.replace(/^          /,'')).join('\n');
  try {
    for(const [status,output,expected,pass,reused] of [
      [0,'Digest: '+digest,digest,true,true],[0,'Digest: '+digest,digest,true,true],
      [0,'Digest: '+digest,'sha256:'+'2'.repeat(64),false],[0,'Digest: '+digest,'',false],
      [1,'manifest unknown','',true,false],[1,'ERROR: '+ref+': not found','',true,false],
      [1,'manifest unknown',digest,false],[1,'401 Unauthorized','',false],
      [1,'connection failed: not found','',false],[0,'Digest: '+digest,'invalid',false]
    ]) {
      const file=path.join(dir,'outputs');fs.writeFileSync(file,'');
      const r=spawnSync(bash,['-s'],{input:'docker() { printf "%s\\n" "$MOCK_OUTPUT"; return "$MOCK_STATUS"; }\n'+body,
        encoding:'utf8',env:{...process.env,IMAGE_REF:ref,EXPECTED_DIGEST:expected,MOCK_STATUS:String(status),MOCK_OUTPUT:output,GITHUB_OUTPUT:file.replaceAll('\\','/')}});
      assert.equal(r.status===0,pass,r.stderr);
      const values=fs.readFileSync(file,'utf8');
      if(pass)assert.match(values,new RegExp('reused='+reused));else assert.equal(values,'');
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
function finalizeFixture(change=()=>{}) {
  const vm=require('node:vm'),crypto=require('node:crypto');
  const hash=s=>crypto.createHash('sha256').update(s).digest('hex'),image=n=>'sha256:'+n.repeat(64),cid=n=>n.repeat(64);
  const version='v1.4.29',commit='a'.repeat(40),digest=image('9'),release='/opt/marketclaw/release-artifacts/1.4.29-aaaaaaaa';
  const current=image('1'),previous=image('2'),old=image('3'),foreign=image('4'),repo='https://github.com/yinuocheng123-cloud/qiweimarket';
  function im(id,ver,source=repo){return {Id:id,RepoTags:['ghcr.io/yinuocheng123-cloud/marketclaw:'+ver],RepoDigests:[],
    Config:{Labels:{'org.opencontainers.image.source':source}},RootFS:{Layers:['shared-base',id]}};}
  const images=new Map([[current,im(current,version)],[previous,im(previous,'v1.4.25')],[old,im(old,'v1.4.20')],[foreign,im(foreign,'foreign','other-project')]]);
  function container(id,name,img,running,project){return {Id:id,Name:'/'+name,Image:img,State:{Running:running,Health:{Status:'healthy'}},
    Config:{Labels:{'org.opencontainers.image.version':version,'org.opencontainers.image.revision':commit,
      'com.docker.compose.project':project,'com.docker.compose.service':'app'}}};}
  const containers=new Map([[cid('a'),container(cid('a'),'mc-active',current,true,'mc-active')],
    [cid('b'),container(cid('b'),'mc-candidate',current,false,'mc-candidate')],[cid('c'),container(cid('c'),'other-app',foreign,true,'other-project')]]);
  const c=containers.get(cid('b'));
  const receipt={version,commit,digest,image:current,previousImage:previous,previousVersion:'v1.4.25',activeApp:'mc-active',
    candidates:[{Id:c.Id,Name:c.Name,Image:c.Image,project:'mc-candidate',service:'app'}],
    completedAt:'2026-11-01T00:00:00Z',archive:release+'/image.tar',archiveSHA256:hash('synthetic archive')};
  const receiptText=JSON.stringify(receipt),planFile=release+'/acceptance-test.json';
  const plan={version,commit,digest,receiptSHA256:hash(receiptText),previousStableImage:previous,
    businessAcceptance:{passed:true,approvedBy:'owner',acceptedAt:'2026-11-01T01:00:00Z',evidence:'synthetic owner receipt'},
    removeContainers:[cid('b')],removeImages:[old],removeArchives:[]};
  const files=new Map([[release+'/release-completed.json',receiptText],[receipt.archive,'synthetic archive'],
    ['/opt/marketclaw/backups/retained/manifest.txt','previousImage='+previous],
    ['/opt/marketclaw/release-runner/current-active.env','MARKETCLAW_IMAGE='+current]]);
  const mutations=[],ctx={images,containers,files,plan,receipt,planFile,current,previous,old,foreign,release,cid,image,mutations,
    sealReceipt(){const s=JSON.stringify(receipt);files.set(release+'/release-completed.json',s);plan.receiptSHA256=hash(s);}};
  change(ctx);files.set(planFile,JSON.stringify(plan));
  const fakeFs={
    readFileSync(file,enc){assert.ok(files.has(file),'missing '+file);return enc?files.get(file):Buffer.from(files.get(file));},
    realpathSync:file=>file,lstatSync:()=>({isFile:()=>true}),existsSync:file=>files.has(file),
    readdirSync(dir){const names=new Map();for(const file of files.keys())if(file.startsWith(dir+'/')){
      const rest=file.slice(dir.length+1),name=rest.split('/')[0],isDir=rest.includes('/');
      names.set(name,{name,isSymbolicLink:()=>false,isDirectory:()=>isDir});}return [...names.values()];},
    writeFileSync(file,data){files.set(file,data);mutations.push(['write',file]);},
    appendFileSync(file,data){files.set(file,(files.get(file)||'')+data);},
    renameSync(from,to){files.set(to,files.get(from));files.delete(from);},
    unlinkSync(file){files.delete(file);mutations.push(['unlink',file]);}
  };
  function exec(cmd,args){
    if(cmd==='sha256sum')return hash(files.get(args[0]))+'  '+args[0];
    assert.equal(cmd,'docker');ctx.onDocker?.(args);
    if(args[0]==='ps')return [...containers.keys()].join('\n');
    if(['image','container'].includes(args[0])&&args[1]==='inspect')return JSON.stringify(args.slice(2).map(id=>{
      const obj=args[0]==='image'?images.get(id):(containers.get(id)||[...containers.values()].find(c=>c.Name==='/'+id));
      assert.ok(obj,'missing docker '+id);return obj;}));
    if(args[0]==='manifest'){
      assert.deepEqual(Array.from(args),['manifest','inspect','ghcr.io/yinuocheng123-cloud/marketclaw@'+digest]);
      if(ctx.registryUnavailable)throw Error('registry unavailable');
      return JSON.stringify(ctx.registryManifest||{schemaVersion:2,manifests:[{digest:image('5')}]});
    }
    if(args[1]==='rm'){assert.equal(args.length,3);mutations.push(args);(args[0]==='container'?containers:images).delete(args[2]);return args[2];}
    throw Error('unexpected docker '+args);
  }
  const body=remote.split("<<'FINALIZE_RESOURCES'\n")[1].split('\nFINALIZE_RESOURCES')[0];
  try{vm.runInNewContext(body,{process:{argv:['node','-',version,commit,digest,planFile]},console:{log(){}},
    require:id=>id==='node:fs'?fakeFs:id==='node:path'?path.posix:id==='node:child_process'?{execFileSync:exec}:require(id)});ctx.ok=true;
  }catch(error){ctx.error=error;ctx.ok=false;}return ctx;
}
test('accepted exact plan cleans its candidate and image, retaining N/N-1, shared layers and other projects',()=>{
  const r=finalizeFixture();assert.equal(r.ok,true,r.error?.stack);
  for(const id of [r.current,r.previous,r.foreign])assert.ok(r.images.has(id));
  for(const id of [r.cid('a'),r.cid('c')])assert.ok(r.containers.has(id));
  assert.ok(!r.containers.has(r.cid('b')));assert.ok(!r.images.has(r.old));
  const record=JSON.parse(r.files.get('/opt/marketclaw/release-runner/stable-releases.json'));
  assert.equal(record.current.image,r.current);assert.equal(record.previous.image,r.previous);
  assert.equal(record.audit.find(x=>x.image).sharedLayersRetained,1);
});
test('invalid approval, retained/referenced/foreign images and unrelated containers fail before any removal',()=>{
  for(const change of [
    r=>r.plan.businessAcceptance.passed=false,r=>r.plan.businessAcceptance.acceptedAt='2026-10-31T00:00:00Z',
    r=>r.plan.receiptSHA256='0'.repeat(64),r=>r.plan.previousStableImage=r.old,
    r=>r.plan.removeImages.push(r.current),r=>r.plan.removeImages.push(r.previous),
    r=>r.plan.removeImages=[r.foreign],r=>r.images.get(r.old).RepoTags.push('another-project:stable'),
    r=>r.files.set('/opt/marketclaw/backups/unique/rollback.env','MARKETCLAW_IMAGE='+r.old),
    r=>r.containers.get(r.cid('c')).Image=r.old,r=>r.plan.removeContainers=[r.cid('c')],
    r=>r.containers.get(r.cid('b')).State.Running=true,
    r=>r.containers.get(r.cid('b')).Config.Labels['com.docker.compose.project']='other-project',
    r=>r.plan.removeArchives=['/opt/other-project/image.tar'],
    r=>r.files.set('/opt/marketclaw/release-runner/stable-releases.json',JSON.stringify({current:{image:r.old},previous:{image:r.previous}}))
  ]){const r=finalizeFixture(change);assert.equal(r.ok,false);assert.deepEqual(r.mutations,[]);
    assert.ok(r.images.has(r.current));assert.ok(r.images.has(r.previous));}
});
test('only exact archive with unchanged hash and verified registry recovery source can be removed',()=>{
  const good=finalizeFixture(r=>r.plan.removeArchives=[r.receipt.archive]);
  assert.equal(good.ok,true,good.error?.stack);assert.ok(!good.files.has(good.receipt.archive));
  for(const change of [r=>{r.plan.removeArchives=[r.receipt.archive];r.files.set(r.receipt.archive,'corrupt');},
    r=>{r.plan.removeArchives=[r.receipt.archive];r.registryManifest={schemaVersion:1};},
    r=>{r.plan.removeArchives=[r.receipt.archive];r.registryUnavailable=true;}]){
    const r=finalizeFixture(change);assert.equal(r.ok,false);assert.deepEqual(r.mutations,[]);
  }
});
test('new container reference after preflight still blocks image deletion',()=>{
  const r=finalizeFixture(r=>{let n=0;r.onDocker=args=>{
    if(args[0]==='image'&&args[1]==='inspect'&&args[2]===r.old&&++n===2)r.containers.get(r.cid('c')).Image=r.old;};});
  assert.equal(r.ok,false);assert.ok(r.images.has(r.old));assert.ok(r.images.has(r.current));assert.ok(r.images.has(r.previous));
});
test('actual activation failure invokes existing application rollback without restoring production database',()=>{
  const rollback=remote.slice(remote.indexOf('rollback() {'),remote.indexOf('\ncapacity_gate',remote.indexOf('rollback() {')));
  const activation=remote.slice(remote.indexOf('if ! docker compose --env-file "$release/.active.env"'),remote.indexOf('\ndb_facts='));
  const setup=[
    'set -eu','version=v1.4.29; commit=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'release=/synthetic/release; backup=/synthetic/backup; MC_ACTIVE_ROOT=/synthetic/root; MC_ACTIVE_APP=mc-active',
    'MC_PUBLIC_URL=https://invalid.example; current_image=old-image; image_id=new-image',
    'current_version=v1.4.25; current_commit=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb; model=expected-model; previous_model=expected-model; smoke=smoke; rolled=false',
    'docker() { case "$*" in',
    "'compose --env-file /synthetic/backup/rollback.env'*) rolled=true; printf 'ROLLBACK_APP_ONLY\\n' >&2;;",
    "'compose --env-file /synthetic/release/.active.env'*) if [ \"$FAIL\" = up ]; then return 1; fi;;",
    'inspect*) if [ "$rolled" = true ]; then printf old-image; else printf new-image; fi;;',
    'exec*) case "$*" in *BUILD_ID*) printf aaaaaaaaaaaa;; *) printf expected-model;; esac;;',
    '*) return 99;; esac; }','node() { [ "$FAIL" != smoke ]; }','curl() { return 0; }'
  ].join('\n');
  for(const fail of ['up','smoke','none']){
    const r=spawnSync(bash,['-s'],{input:setup+'\n'+rollback+'\n'+activation,encoding:'utf8',env:{...process.env,FAIL:fail}});
    assert.equal(r.status,fail==='none'?0:1,r.stderr);
    assert.equal(r.stderr.includes('ROLLBACK_APP_ONLY'),fail!=='none');
    if(fail!=='none')assert.match(r.stdout,/sourceDatabaseRestored=false/);
  }
});

test('actual PowerShell delivered-artifact entry validates identity before transport and selects registry or offline explicitly',()=>{
  const shell=spawnSync('pwsh',['-NoProfile','-Version']).status===0?'pwsh':'powershell.exe';
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'marketclaw-artifact-entry-'));
  const quote=s=>"'"+s.replace(/'/g,"''")+"'";
  const version='v1.4.29',commit='a'.repeat(40),digest='sha256:'+'b'.repeat(64);
  const key=path.join(dir,'synthetic-key'),metadata=path.join(dir,'metadata.json'),archive=path.join(dir,'synthetic.tar');
  const log=path.join(dir,'calls.jsonl'),wrapper=path.join(dir,'wrapper.ps1');
  fs.writeFileSync(key,'not a real key');fs.writeFileSync(archive,'synthetic image bytes');
  const identity={releaseTag:version,commitSHA:commit,imageDigest:digest,
    immutableImage:'ghcr.io/yinuocheng123-cloud/marketclaw@'+digest,imageTag:'ghcr.io/yinuocheng123-cloud/marketclaw:'+version,
    offlineArchiveSHA256:require('node:crypto').createHash('sha256').update('synthetic image bytes').digest('hex')};
  try {
    for(const scenario of ['registry','offline','wrong-sha','wrong-version','wrong-digest','wrong-archive','no-approval','dirty-runner','git-error']){
      const data={...identity};
      if(scenario==='wrong-sha')data.commitSHA='c'.repeat(40);
      if(scenario==='wrong-version')data.releaseTag='v1.4.20';
      if(scenario==='wrong-digest')data.imageDigest='sha256:'+'c'.repeat(64);
      if(scenario==='wrong-archive')data.offlineArchiveSHA256='c'.repeat(64);
      fs.writeFileSync(metadata,JSON.stringify(data));fs.writeFileSync(log,'');
      const offline=scenario==='offline'||scenario==='wrong-archive';
      const source=["$ErrorActionPreference='Stop'",'$log='+quote(log),
        'function git { if (($args -join " ") -ne "diff --name-only HEAD") { throw "unexpected git operation" }; '+
          (scenario==='dirty-runner'?'Write-Output changed.ps1; ':'')+'$global:LASTEXITCODE='+(scenario==='git-error'?'1':'0')+' }',
        'function ssh { Add-Content -LiteralPath $log -Value (ConvertTo-Json -Compress -InputObject (@("ssh") + $args)); $global:LASTEXITCODE=0 }',
        'function scp { Add-Content -LiteralPath $log -Value (ConvertTo-Json -Compress -InputObject (@("scp") + $args)); $global:LASTEXITCODE=0 }',
        '& '+quote(ps)+' -Version '+version+' -Commit '+commit+' -ImageDigest '+digest+' -MetadataPath '+quote(metadata)+
        ' -ServerTarget synthetic@invalid.example -SshIdentity '+quote(key)+
        (scenario==='no-approval'?'':' -ApproveDeployment')+(offline?' -ImageSource Offline -ArchivePath '+quote(archive):'')
      ].join('\n');
      fs.writeFileSync(wrapper,source);
      const r=spawnSync(shell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',wrapper],{encoding:'utf8'});
      const calls=fs.readFileSync(log,'utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(Boolean).map(s=>JSON.parse(s));
      const pass=scenario==='registry'||scenario==='offline';
      assert.equal(r.status===0,pass,scenario+': '+r.stderr);
      if(!pass){assert.deepEqual(calls,[]);continue;}
      assert.match(r.stdout,/BUSINESS_ACCEPTANCE=PENDING RETENTION_UNCHANGED/);
      const tarTransfers=calls.filter(c=>c[0]==='scp'&&c.includes(archive));
      assert.equal(tarTransfers.length,offline?1:0);
      const command=calls.at(-1).at(-1);
      assert.ok(command.includes(digest));
      assert.equal(command.includes("'-' '-'"),!offline);
      assert.ok(calls.every(c=>c[0]==='ssh'||c[0]==='scp'));
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('saved rollback tag references protect images even when metadata does not contain their local ID',()=>{
  const r=finalizeFixture(r=>r.files.set('/opt/marketclaw/backups/older/rollback.env',
    'MARKETCLAW_IMAGE=ghcr.io/yinuocheng123-cloud/marketclaw:v1.4.20'));
  assert.equal(r.ok,false);assert.deepEqual(r.mutations,[]);
});

test('all existing workflow shell blocks and the formal runner parse without executing external commands',()=>{
  const blocks=[...workflowSource.matchAll(/^        run: \|\n((?:(?:          [^\n]*)?\n)+)/gm)];
  assert.ok(blocks.length>=6,'workflow run blocks were not extracted');
  for(const body of [remote,...blocks.map(m=>m[1].replace(/^          /gm,''))]){
    const r=spawnSync(bash,['-n'],{input:body,encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
  }
  assert.match(workflowSource,/artifactReused: \$artifactReused/);
  assert.match(workflowSource,/registryPush: \(\$artifactReused \| not\)/);
});

test('review: digest-only MarketClaw images are eligible but unclassified and foreign digests remain protected',()=>{
  const good=finalizeFixture(r=>{r.images.get(r.old).RepoTags=[];r.images.get(r.old).RepoDigests=['ghcr.io/yinuocheng123-cloud/marketclaw@'+r.image('5')];});
  assert.equal(good.ok,true,good.error?.message);assert.ok(!good.images.has(good.old));
  for(const refs of [[],['ghcr.io/another/app@sha256:'+'5'.repeat(64)]]){
    const r=finalizeFixture(r=>{r.images.get(r.old).RepoTags=[];r.images.get(r.old).RepoDigests=refs;});
    assert.equal(r.ok,false);assert.deepEqual(r.mutations,[]);
  }
});

test('review: next accepted release after rollback requires an explicit match to the old retention record',()=>{
  for(const approved of [true,false]){
    const r=finalizeFixture(r=>{
      r.files.set('/opt/marketclaw/release-runner/stable-releases.json',JSON.stringify({current:{image:r.old},previous:{image:r.previous}}));
      r.plan.removeImages=[];
      if(approved)r.plan.rollbackFromImage=r.old;
    });
    assert.equal(r.ok,approved,r.error?.message);
    if(!approved)assert.deepEqual(r.mutations,[]);
    for(const id of [r.current,r.previous,r.old])assert.ok(r.images.has(id));
  }
});

test('review: newly created rollback metadata between preflight and deletion protects the image',()=>{
  const r=finalizeFixture(r=>{r.onDocker=args=>{
    if(args[0]==='container'&&args[1]==='rm')r.files.set('/opt/marketclaw/backups/new/rollback.env','MARKETCLAW_IMAGE='+r.old);
  };});
  assert.equal(r.ok,false);assert.ok(r.images.has(r.old));
  assert.ok(!r.files.has('/opt/marketclaw/release-runner/stable-releases.json'));
});

test('review: unknown candidate ownership and a rollback during finalization both preserve resources',()=>{
  for(const change of [
    r=>{delete r.receipt.candidates[0].project;delete r.containers.get(r.cid('b')).Config.Labels['com.docker.compose.project'];r.sealReceipt();},
    r=>{r.plan.removeImages=[];let count=0;r.onDocker=args=>{
      if(args[0]==='container'&&args[1]==='inspect'&&args[2]==='mc-active'&&++count===2)r.containers.get(r.cid('a')).Image=r.previous;
    };}
  ]){const r=finalizeFixture(change);assert.equal(r.ok,false);assert.deepEqual(r.mutations,[]);}
});

test('review: actual registry acquisition rejects pull or identity failure without loading a fallback image',()=>{
  const begin=remote.indexOf('if [ "$image_source" = registry ]; then');
  const body=remote.slice(begin,remote.indexOf('# Read the contract',begin));
  const setup=[
    'set -eu', 'image_source=registry; version=v1.4.28; commit=9199211c02ec3845fa53680e0790b69322243c69',
    'immutable_image=ghcr.io/yinuocheng123-cloud/marketclaw@sha256:da50dd84506ad28a7346dfb19c64c32cefde146d2f4fdfaf16f43d79e0afea24',
    'node() { command "'+process.execPath.replaceAll('\\','/')+'" "$@"; }',
    'docker() { printf "CALL:%s\\n" "$*" >&2; case "$1" in',
    'pull) [ "$2" = "$immutable_image" ]; [ "$FAIL" != pull ];;',
    'image) [ "$2" = inspect ]; case "$*" in',
    '*RepoDigests*) if [ "$FAIL" = digest ]; then printf "[]"; else printf \'["%s"]\' "$immutable_image"; fi;;',
    '*image.version*) if [ "$FAIL" = version ]; then printf v1.4.25; else printf "$version"; fi;;',
    '*image.revision*) if [ "$FAIL" = sha ]; then printf wrong; else printf "$commit"; fi;;',
    '*\'{{.Id}}\'*) printf exact-local-image;;',
    '*) return 98;; esac;;',
    'run) if [ "$FAIL" = build ]; then printf wrong; else printf 9199211c02ec; fi;;',
    '*) return 99;; esac; }'
  ].join('\n');
  for(const fail of ['none','pull','digest','sha','version','build']){
    const r=spawnSync(bash,['-s'],{input:setup+'\n'+body+'\nprintf VERIFIED',encoding:'utf8',env:{...process.env,FAIL:fail}});
    assert.equal(r.status===0,fail==='none',r.stderr);
    assert.equal(r.stdout.includes('VERIFIED'),fail==='none');
    assert.doesNotMatch(r.stderr,/CALL:load|CALL:build/);
    if(fail==='pull')assert.doesNotMatch(r.stderr,/CALL:image|CALL:run/);
  }
});

test('review: missing approval list, missing rollback image, failed release and changed retention fail closed',()=>{
  for(const change of [
    r=>delete r.plan.removeImages,
    r=>r.files.delete(r.release+'/release-completed.json'),
    r=>r.images.delete(r.previous),
    r=>r.containers.get(r.cid('a')).Image=r.previous,
    r=>{let count=0;r.onDocker=args=>{
      if(args[0]==='container'&&args[1]==='inspect'&&args[2]===r.cid('b')&&++count===1)
        r.files.set('/opt/marketclaw/release-runner/stable-releases.json','{}');
    };}
  ]){const r=finalizeFixture(change);assert.equal(r.ok,false);assert.deepEqual(r.mutations,[]);}
});
