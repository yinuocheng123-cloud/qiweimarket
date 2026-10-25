const test = require('node:test');
const assert = require('node:assert/strict');
const { VERSION, BASELINE, FILES, assertScope, verifyCommittedCandidate } = require('./wecom-p0-release-scope');
const { FINAL_VERSION, FINAL_APPLICATION, FINAL_FILES, profileForVersion } = require('./wecom-p0-release-scope');
const { RESET_VERSION, RESET_BASELINE, RESET_APPLICATION, RESET_FILES } = require('./wecom-p0-release-scope');
const { TOOLBAR_VERSION, TOOLBAR_BASELINE, TOOLBAR_APPLICATION, TOOLBAR_FILES } = require('./wecom-p0-release-scope');
const { OAUTH_TOOLBAR_VERSION, OAUTH_TOOLBAR_BASELINE, OAUTH_TOOLBAR_APPLICATION, OAUTH_TOOLBAR_FILES } = require('./wecom-p0-release-scope');
const { DATAZONE_V1410_VERSION, DATAZONE_V1410_BASELINE, DATAZONE_V1410_APPLICATION, DATAZONE_V1410_FILES } = require('./wecom-p0-release-scope');

test('OAuth toolbar patch includes the complete undeployed toolbar UI and exact four-entry OAuth runtime', () => {
  assertScope(OAUTH_TOOLBAR_FILES, OAUTH_TOOLBAR_VERSION, OAUTH_TOOLBAR_BASELINE);
  assert.equal(profileForVersion(OAUTH_TOOLBAR_VERSION).application, OAUTH_TOOLBAR_APPLICATION);
  assert.equal(OAUTH_TOOLBAR_FILES.length, 23);
  assert.throws(() => assertScope(OAUTH_TOOLBAR_FILES.slice(1), OAUTH_TOOLBAR_VERSION, OAUTH_TOOLBAR_BASELINE), /exact reviewed/);
  for (const extra of ['lib/auth/session.ts', 'prisma/schema.prisma', 'lib/wecom/authorization-service.ts', '.env.production']) {
    assert.throws(() => assertScope([...OAUTH_TOOLBAR_FILES, extra], OAUTH_TOOLBAR_VERSION, OAUTH_TOOLBAR_BASELINE), /exact reviewed/);
  }
  const runner = (dirty = '', runtime = '') => (_cmd, args) => {
    if (args.join(' ') === 'diff --name-only HEAD') return dirty;
    if (args[0] === 'merge-base') { assert.ok(args.includes(OAUTH_TOOLBAR_BASELINE) || args.includes(OAUTH_TOOLBAR_APPLICATION)); return ''; }
    if (args.includes('--')) { assert.ok(args.includes(OAUTH_TOOLBAR_APPLICATION)); return runtime; }
    assert.ok(args.includes(OAUTH_TOOLBAR_BASELINE)); return OAUTH_TOOLBAR_FILES.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner(), OAUTH_TOOLBAR_VERSION).applicationCommit, OAUTH_TOOLBAR_APPLICATION);
  assert.throws(() => verifyCommittedCandidate(runner('proxy.ts'), OAUTH_TOOLBAR_VERSION), /commit tracked/);
  assert.throws(() => verifyCommittedCandidate(runner('', 'lib/wecom/oauth-entry.ts'), OAUTH_TOOLBAR_VERSION), /fixed application changed/);
});

test('toolbar patch requires the exact v1.4.6 repository baseline and browser-accepted application', () => {
  assertScope(TOOLBAR_FILES, TOOLBAR_VERSION, TOOLBAR_BASELINE);
  assert.equal(profileForVersion(TOOLBAR_VERSION).application, TOOLBAR_APPLICATION);
  assert.throws(() => assertScope(TOOLBAR_FILES.slice(1), TOOLBAR_VERSION, TOOLBAR_BASELINE), /exact reviewed/);
  for (const extra of ['lib/auth/session.ts', 'prisma/schema.prisma', 'app/api/wecom/oauth/start/route.ts', '.env.production']) {
    assert.throws(() => assertScope([...TOOLBAR_FILES, extra], TOOLBAR_VERSION, TOOLBAR_BASELINE), /exact reviewed/);
  }
  const runner = (dirty = '', runtime = '') => (_cmd, args) => {
    if (args.join(' ') === 'diff --name-only HEAD') return dirty;
    if (args[0] === 'merge-base') { assert.ok(args.includes(TOOLBAR_BASELINE) || args.includes(TOOLBAR_APPLICATION)); return ''; }
    if (args.includes('--')) { assert.ok(args.includes(TOOLBAR_APPLICATION)); return runtime; }
    assert.ok(args.includes(TOOLBAR_BASELINE)); return TOOLBAR_FILES.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner(), TOOLBAR_VERSION).baseline, TOOLBAR_BASELINE);
  assert.throws(() => verifyCommittedCandidate(runner('app/admin/wecom-toolbar/page.tsx'), TOOLBAR_VERSION), /commit tracked/);
  assert.throws(() => verifyCommittedCandidate(runner('', 'lib/wecom-toolbar-configuration.ts'), TOOLBAR_VERSION), /fixed application changed/);
});

test('reset patch requires exact production baseline, scoped paths and browser-accepted runtime', () => {
  assertScope(RESET_FILES, RESET_VERSION, RESET_BASELINE);
  assert.throws(() => assertScope(RESET_FILES, RESET_VERSION, BASELINE), /incorrect reviewed/);
  assert.throws(() => assertScope(RESET_FILES.slice(1), RESET_VERSION, RESET_BASELINE), /exact reviewed/);
  for (const extra of ['lib/auth/session.ts', 'prisma/schema.prisma', '.env.production',
    'deployment/shared-host/compose.yml', 'scripts/delete-tenant001.js']) {
    assert.throws(() => assertScope([...RESET_FILES, extra], RESET_VERSION, RESET_BASELINE), /exact reviewed/);
  }
  const runner = (dirty = '', runtime = '') => (_cmd, args) => {
    if (args.join(' ') === 'diff --name-only HEAD') return dirty;
    if (args[0] === 'merge-base') { assert.ok(args.includes(RESET_BASELINE) || args.includes(RESET_APPLICATION)); return ''; }
    if (args.includes('--')) { assert.ok(args.includes(RESET_APPLICATION)); return runtime; }
    assert.ok(args.includes(RESET_BASELINE)); return RESET_FILES.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner(), RESET_VERSION).baseline, RESET_BASELINE);
  assert.throws(() => verifyCommittedCandidate(runner('app/platform/accounts/page.tsx'), RESET_VERSION), /commit tracked/);
  assert.throws(() => verifyCommittedCandidate(runner('', 'app/platform/accounts/page.tsx'), RESET_VERSION), /fixed application changed/);
  assert.throws(() => profileForVersion('v1.4.9-unreviewed'), /unsupported/);
});
test('exact version and complete reviewed scope; additional or missing paths fail', () => {
  assertScope(FILES, VERSION, BASELINE);
  for (const file of ['app/unapproved.ts', 'prisma/migrations/20990101000000_unapproved/migration.sql',
    'deployment/other.sh', '.env.production', 'scripts/unapproved.js']) {
    assert.throws(() => assertScope([...FILES, file], VERSION, BASELINE), /exact reviewed/);
  }
  assert.throws(() => assertScope(FILES.slice(1), VERSION, BASELINE), /exact reviewed/);
  for (const version of ['v1.1.4-rc3', 'v1.1.3', '', 'latest']) assert.throws(() => assertScope(FILES, version, BASELINE), /unsupported/);
  assert.throws(() => assertScope(FILES, VERSION, '0'.repeat(40)), /incorrect reviewed/);
});
test('final identity candidate is a separate exact scope, not a relaxation of the old profile', () => {
  assertScope(FINAL_FILES, FINAL_VERSION, BASELINE);
  assert.equal(FINAL_FILES.length, FILES.length + 12);
  assert.equal(profileForVersion(FINAL_VERSION).application, FINAL_APPLICATION);
  assert.throws(() => assertScope(FINAL_FILES, VERSION, BASELINE), /exact reviewed/);
  assert.throws(() => assertScope(FILES, FINAL_VERSION, BASELINE), /exact reviewed/);
  for (const extra of ['app/unapproved.ts', 'lib/auth/session.ts', 'prisma/migrations/20990101000000_new/migration.sql', '.env.production']) {
    assert.throws(() => assertScope([...FINAL_FILES, extra], FINAL_VERSION, BASELINE), /exact reviewed/);
  }
  assert.throws(() => profileForVersion('v1.1.4-unreviewed'), /unsupported/);
  const runner = (dirty, runtime) => (_cmd, args) => {
    if (args.join(' ') === 'diff --name-only HEAD') return dirty;
    if (args[0] === 'merge-base') return '';
    if (args.includes('--')) { assert.ok(args.includes(FINAL_APPLICATION)); return runtime; }
    return FINAL_FILES.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner('', ''), FINAL_VERSION).applicationCommit, FINAL_APPLICATION);
  assert.throws(() => verifyCommittedCandidate(runner('app/page.tsx', ''), FINAL_VERSION), /commit tracked/);
  assert.throws(() => verifyCommittedCandidate(runner('', 'app/page.tsx'), FINAL_VERSION), /fixed application changed/);
});
test('committed artifact scope rejects dirty tracked files and changed runtime even on an allowed path', () => {
  const runner = (dirty, runtime) => (_cmd, args) => {
    if (args.join(' ') === 'diff --name-only HEAD') return dirty;
    if (args[0] === 'merge-base') return '';
    if (args.includes('--')) return runtime;
    return FILES.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner('', ''), VERSION).scope, 'COMMITTED_GIT_ARCHIVE');
  assert.throws(() => verifyCommittedCandidate(runner('lib/auth-mode.ts', ''), VERSION), /commit tracked/);
  assert.throws(() => verifyCommittedCandidate(runner('', 'lib/wecom/provider-client.ts'), VERSION), /fixed application changed/);
});

test('entry recovery freezes the browser-accepted runtime and excludes database, provider and shared configuration changes', () => {
  const selected = profileForVersion('v1.4.9');
  assert.equal(selected.baseline, '3c3d3cdd2604ce6c1bd0ba2d79c0f2aed8f2307e');
  assert.equal(selected.application, 'a1d4a16c716b66103abf653f1379e34722af1b5d');
  assert.equal(selected.files.length, 16);
  assertScope(selected.files, selected.version, selected.baseline);
  assert.throws(() => assertScope(selected.files.slice(1), selected.version, selected.baseline), /exact reviewed/);
  assert.throws(() => assertScope(selected.files, selected.version, OAUTH_TOOLBAR_BASELINE), /incorrect reviewed/);
  for (const extra of ['lib/auth/session.ts', 'lib/auth-mode.ts', 'prisma/schema.prisma',
    'lib/wecom/provider-client.ts', 'lib/wecom/employee-onboarding.ts', 'deployment/shared-host/compose.yml']) {
    assert.throws(() => assertScope([...selected.files, extra], selected.version, selected.baseline), /exact reviewed/);
  }
  const runner = (dirty = '', runtime = '') => (_cmd, args) => {
    if (args.join(' ') === 'diff --name-only HEAD') return dirty;
    if (args[0] === 'merge-base') { assert.ok(args.includes(selected.baseline) || args.includes(selected.application)); return ''; }
    if (args.includes('--')) { assert.ok(args.includes(selected.application)); return runtime; }
    assert.ok(args.includes(selected.baseline)); return selected.files.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner(), selected.version).applicationCommit, selected.application);
  assert.throws(() => verifyCommittedCandidate(runner('proxy.ts'), selected.version), /commit tracked/);
  assert.throws(() => verifyCommittedCandidate(runner('', 'proxy.ts'), selected.version), /fixed application changed/);
});

test('v1.4.12 freezes owner-approved three-level UI and retains strict runtime scope', () => {
  const selected = profileForVersion('v1.4.12');
  assert.equal(selected.application, '0408534a106a746110528a3277620f76f992ec62');
  assertScope(selected.files, selected.version, selected.baseline);
  const runner = (runtime = '') => (_cmd, args) => {
    if (args.join(' ') === 'diff --name-only HEAD' || args[0] === 'merge-base') return '';
    if (args.includes('--')) return runtime;
    return selected.files.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner(), selected.version).applicationCommit, selected.application);
  assert.throws(() => verifyCommittedCandidate(runner('components/smart-reply-panel.tsx'), selected.version), /fixed application changed/);
  assert.throws(() => assertScope([...selected.files, '.env.production'], selected.version, selected.baseline), /exact reviewed/);
});

test('v1.4.11 freezes the compact mobile UI without replacing the immutable v1.4.10 identity', () => {
  const selected = profileForVersion('v1.4.11');
  assert.equal(selected.application, 'fae0af26af260a99b111fd620ed4e471dec11159');
  assertScope(selected.files, selected.version, selected.baseline);
  for (const file of ['components/customer-operations/customer-manual-followup-form.tsx', 'components/wecom-sales-workspace.module.css', 'docs/acceptance/v1410-mobile-layout/results.json']) assert.ok(selected.files.includes(file));
  for (const extra of ['.env.production', 'proxy.ts', 'lib/auth/session.ts', 'deployment/shared-host/compose.yml']) assert.throws(() => assertScope([...selected.files, extra], selected.version, selected.baseline), /exact reviewed/);
  assert.notEqual(profileForVersion('v1.4.10').application, selected.application);
});

test('v1.4.10 freezes the reviewed DataZone runtime, additive rollback-compatible schema and one-click release entry', () => {
  const selected = profileForVersion(DATAZONE_V1410_VERSION);
  assert.equal(selected.baseline, DATAZONE_V1410_BASELINE);
  assert.equal(selected.application, DATAZONE_V1410_APPLICATION);
  assertScope(DATAZONE_V1410_FILES, DATAZONE_V1410_VERSION, DATAZONE_V1410_BASELINE);
  for (const required of ['lib/wecom/datazone-notification.ts', 'prisma/schema.prisma', 'deployment/shared-host/scripts/release-formal-slot.sh', 'scripts/release-production.ps1']) assert.ok(selected.files.includes(required));
  for (const extra of ['.env.production', 'lib/auth/session.ts', 'lib/wecom/provider-client.ts', 'deployment/shared-host/compose.yml']) {
    assert.throws(() => assertScope([...selected.files, extra], selected.version, selected.baseline), /exact reviewed/);
  }
});

test('v1.4.13 confines release to reviewed FAQ runtime and existing release metadata', () => {
 const p=profileForVersion('v1.4.13'); assertScope(p.files,p.version,p.baseline);
 assert.equal(p.application,'4cf938fa20d6154bc8d864b005fcfb71a5cf94c1');
 for(const extra of ['components/smart-reply-panel.tsx','prisma/schema.prisma','lib/wecom/provider-client.ts']) assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
});

test('v1.4.14 freezes accepted real-page Ark runtime and excludes unrelated edits', () => {
 const p=profileForVersion('v1.4.14'); assertScope(p.files,p.version,p.baseline);
 assert.equal(p.application,'243ae9a75ed7ac14f30b5f16b164722010d46f52'); assert.equal(p.files.length,14);
 for(const extra of ['components/smart-reply-panel.tsx','prisma/schema.prisma','lib/wecom/provider-client.ts','scripts/import-yuanpei-knowledge-package.js']) assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
});

test('v1.4.15 only corrects tenant-generic reply validation on the frozen page repair', () => { const p=profileForVersion('v1.4.15');assertScope(p.files,p.version,p.baseline);assert.equal(p.application,'fce1f2e0dadd0addc9ce7477437a425d399400e9');assert.equal(p.files.length,15);assert.notEqual(p.application,profileForVersion('v1.4.14').application); });

test('v1.4.16 accepts only frozen manual reply fix and required release declarations', () => {
 const p=profileForVersion('v1.4.16'); assert.equal(p.baseline,'b166bf4428b93c7ecc978d1554c2f8c3910e4696'); assert.equal(p.application,'85a6e03c93feacfce399b0192277625d294e1ae7'); assert.equal(p.files.length,12); assertScope(p.files,p.version,p.baseline);
 assert.throws(()=>assertScope(p.files.slice(1),p.version,p.baseline),/exact reviewed/);
 for(const extra of ['prisma/schema.prisma','lib/wecom/datazone-client.ts','.env.production','lib/auth/session.ts']) assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
 const runner=(runtime='')=>(_cmd,args)=>args[0]==='merge-base'||args.join(' ')==='diff --name-only HEAD'?'':args.includes('--')?runtime:p.files.join('\n');
 assert.equal(verifyCommittedCandidate(runner(),p.version).applicationCommit,p.application);
 assert.throws(()=>verifyCommittedCandidate(runner('components/wecom-sales-workspace.tsx'),p.version),/fixed application changed/);
});

test('v1.4.19 binds the approved origin fix and exact release declarations', () => {
 const p=profileForVersion('v1.4.19');
 assert.equal(p.baseline,'979470d9e13091d7074d9e1965443231c1ae762a');
 assert.equal(p.application,'fe832d1c6157a06716c13d35d9ea629fe938e0a8');
 assert.equal(p.files.length,10); assertScope(p.files,p.version,p.baseline);
 assert.throws(()=>assertScope(p.files.slice(1),p.version,p.baseline),/exact reviewed/);
 for(const extra of ['prisma/schema.prisma','components/smart-reply-panel.tsx','lib/wecom/datazone-client.ts','.env.production']) assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
 const runner=(runtime='')=>(_cmd,args)=>args[0]==='merge-base'||args.join(' ')==='diff --name-only HEAD'?'':args.includes('--')?runtime:p.files.join('\n');
 assert.equal(verifyCommittedCandidate(runner(),p.version).applicationCommit,p.application);
 assert.throws(()=>verifyCommittedCandidate(runner('app/api/admin/wecom/connect/route.ts'),p.version),/fixed application changed/);
});

test('v1.4.18 binds the frozen authorization candidate and exact release declarations', () => {
 const p=profileForVersion('v1.4.18');
 assert.equal(p.baseline,'d32201696066a2ffba7e26a86079f0f76ce8344c');
 assert.equal(p.application,'573fee70351d84777389b9817694174e4a5b2179');
 assert.equal(p.files.length,17); assert.ok(p.files.includes('.gitleaksignore')); assertScope(p.files,p.version,p.baseline);
 assert.throws(()=>assertScope(p.files.slice(1),p.version,p.baseline),/exact reviewed/);
 for(const extra of ['prisma/schema.prisma','components/smart-reply-panel.tsx','lib/wecom/datazone-client.ts','.env.production']) assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
 const runner=(runtime='')=>(_cmd,args)=>args[0]==='merge-base'||args.join(' ')==='diff --name-only HEAD'?'':args.includes('--')?runtime:p.files.join('\n');
 assert.equal(verifyCommittedCandidate(runner(),p.version).applicationCommit,p.application);
 assert.throws(()=>verifyCommittedCandidate(runner('lib/wecom/authorization-service.ts'),p.version),/fixed application changed/);
});

test('v1.4.17 only accepts the frozen knowledge runtime scope', () => {
 const p=profileForVersion('v1.4.17'); assert.equal(p.application,'4d56b251de0cb3bf28304591ee1a8cd2e091340e'); assert.equal(p.baseline,'0dc88fdfaf9acccd97ccefa47418a51d2fbc5fa7'); assertScope(p.files,p.version,p.baseline);
 assert.throws(()=>assertScope(p.files.slice(1),p.version,p.baseline),/exact reviewed/);
 for(const extra of ['prisma/schema.prisma','components/smart-reply-panel.tsx','integrations/wecom-datazone/src/program.py','.env.production']) assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
});

test('v1.4.20 binds accepted office import with unchanged runtime and exact release scope', () => {
 const p=profileForVersion('v1.4.20'); assert.equal(p.baseline,'a9abb5229a4c05a76bcc709789df770761217877'); assert.equal(p.application,'b62768aa2c065b3106199e86103cdb07442bb209'); assertScope(p.files,p.version,p.baseline);
 assert.throws(()=>assertScope(p.files.slice(1),p.version,p.baseline),/exact reviewed/);
 for(const extra of ['prisma/schema.prisma','lib/wecom/datazone-client.ts','.env.production','lib/auth/session.ts']) assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
 const runner=(runtime='')=>(_cmd,args)=>args[0]==='merge-base'||args.join(' ')==='diff --name-only HEAD'?'':args.includes('--')?runtime:p.files.join('\n');
 assert.equal(verifyCommittedCandidate(runner(),p.version).applicationCommit,p.application);
 assert.throws(()=>verifyCommittedCandidate(runner('lib/knowledge/document-import.ts'),p.version),/fixed application changed/);
});

test('v1.4.21 integrates the accepted reply, UI and password candidate without runtime drift', () => {
 const p=profileForVersion('v1.4.21');
 assert.equal(p.baseline,'c298444173631ccfeeebc3f75bb47fc525c3db32');
 assert.equal(p.application,'c4cf73a06e0e67a4a9e8a799b7cc69474a7c7e4a');
 assertScope(p.files,p.version,p.baseline);
 assert.throws(()=>assertScope(p.files.slice(1),p.version,p.baseline),/exact reviewed/);
 for(const extra of ['prisma/schema.prisma','package.json','lib/wecom/datazone-client.ts','.env.production','lib/auth/session.ts']) assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
 const runner=(runtime='')=>(_cmd,args)=>args[0]==='merge-base'||args.join(' ')==='diff --name-only HEAD'?'':args.includes('--')?runtime:p.files.join('\n');
 assert.equal(verifyCommittedCandidate(runner(),p.version).applicationCommit,p.application);
 assert.throws(()=>verifyCommittedCandidate(runner('lib/ai/fast-sales-runtime.ts'),p.version),/fixed application changed/);
});

test('v1.4.22 is an isolated production-based WeCom identity patch with no AI or data migration', () => {
 const p=profileForVersion('v1.4.22');
 assert.equal(p.baseline,'82598a04b20add3eccda1e642342a73661d9ba5f');
 assert.equal(p.application,'c9fe87af14b55220fc6d8780c4b935bb21fc5d21');
 assertScope(p.files,p.version,p.baseline);
 assert.throws(()=>assertScope(p.files.slice(1),p.version,p.baseline),/exact reviewed/);
 for(const extra of ['lib/ai/fast-sales-runtime.ts','lib/knowledge/knowledge-mvp.ts','prisma/schema.prisma','package.json','lib/wecom/datazone-client.ts','.env.production']) assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
 const runner=(runtime='')=>(_cmd,args)=>args[0]==='merge-base'||args.join(' ')==='diff --name-only HEAD'?'':args.includes('--')?runtime:p.files.join('\n');
 assert.equal(verifyCommittedCandidate(runner(),p.version).applicationCommit,p.application);
 assert.throws(()=>verifyCommittedCandidate(runner('lib/auth-mode.ts'),p.version),/fixed application changed/);
});

 test('v1.4.23 binds only customer handover and additive migration to the frozen application', () => {
 const p=profileForVersion('v1.4.23');
 assert.equal(p.baseline,'96c2e64efe03e2f17b76beeb463fc4c346def64e'); assert.equal(p.application,'eb76a46ecdb224edfdbb49aa96f82ba176b2f49c');
 assertScope(p.files,p.version,p.baseline);
 assert.throws(()=>assertScope(p.files.slice(1),p.version,p.baseline),/exact reviewed/);
 for(const extra of ['lib/auth/session.ts','lib/wecom/authorization-service.ts','package.json','.env.production']) assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
 const runner=(runtime='')=>(_cmd,args)=>args[0]==='merge-base'||args.join(' ')==='diff --name-only HEAD'?'':args.includes('--')?runtime:p.files.join('\n');
 assert.equal(verifyCommittedCandidate(runner(),p.version).applicationCommit,p.application);
 assert.throws(()=>verifyCommittedCandidate(runner('lib/customer-handover.ts'),p.version),/fixed application changed/);
 });

test('v1.4.25 binds only the approved Ark migration and empty-evidence reply correction', () => {
 const p=profileForVersion('v1.4.25');
 assert.equal(p.baseline,'4b565e406cb4e51a708705961edb87fe515c8124');
 assert.equal(p.application,'5882331c86dbefa0dbe8dc1b535d53b607d97fe4');
 assert.equal(p.files.length,28); assertScope(p.files,p.version,p.baseline);
 verifyCommittedCandidate((_cmd,args)=>{
   if(args[0]==='merge-base'||args.join(' ')==='diff --name-only HEAD')return '';
   if(args.includes('--')) {for(const file of ['scripts/start.js','scripts/prepare-release-model.cjs','scripts/release-production.ps1','deployment/shared-host/scripts/release-formal-slot.sh']) assert.ok(args.includes(file));return '';}
   return p.files.join('\n');
 },p.version);
 assert.throws(()=>assertScope(p.files.slice(1),p.version,p.baseline),/exact reviewed/);
 for(const extra of ['lib/auth/session.ts','lib/auth-mode.ts','lib/wecom/authorization-service.ts','prisma/schema.prisma','package.json','lib/wecom/datazone-client.ts','.env.production']) assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
 const runner=(runtime='')=>(_cmd,args)=>args[0]==='merge-base'||args.join(' ')==='diff --name-only HEAD'?'':args.includes('--')?runtime:p.files.join('\n');
 assert.equal(verifyCommittedCandidate(runner(),p.version).applicationCommit,p.application);
 assert.throws(()=>verifyCommittedCandidate(runner('lib/ai/fast-sales-runtime.ts'),p.version),/fixed application changed/);
});

test('v1.4.24 permits only the reviewed entry/security/capacity repair and preserves runtime identity', () => {
 const p=profileForVersion('v1.4.24');
 assert.equal(p.baseline,'35a7ab2882f7e35c57474b47bde467e2c6563c3f');
 assert.equal(p.application,'54a5c0230c85caf9db2b56eb2a6e1af9b7fbeb23');
 assertScope(p.files,p.version,p.baseline);
 assert.throws(()=>assertScope(p.files.slice(1),p.version,p.baseline),/exact reviewed/);
 for(const extra of ['lib/auth/session.ts','lib/auth-mode.ts','lib/wecom/authorization-service.ts','prisma/schema.prisma','lib/wecom/datazone-client.ts','.env.production']) assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
 const runner=(runtime='')=>(_cmd,args)=>args[0]==='merge-base'||args.join(' ')==='diff --name-only HEAD'?'':args.includes('--')?runtime:p.files.join('\n');
 assert.equal(verifyCommittedCandidate(runner(),p.version).applicationCommit,p.application);
 assert.throws(()=>verifyCommittedCandidate(runner('components/wecom-sales-workspace.tsx'),p.version),/fixed application changed/);
});

test('v1.4.26 freezes the existing mobile-copy repair without model or data changes', () => {
 const p=profileForVersion('v1.4.26');
 assert.equal(p.baseline,'6733c3ccca064274598c0f7cc06c151df1c64a29');
 assert.equal(p.application,'b32f8c000d9bb35a03854663ca953d96a5847b54');
 assertScope(p.files,p.version,p.baseline);
 for(const extra of ['prisma/schema.prisma','package.json','lib/ai/fast-sales-runtime.ts','lib/auth-mode.ts','deployment/shared-host/scripts/common.sh']) assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
 assert.throws(()=>assertScope(p.files.slice(1),p.version,p.baseline),/exact reviewed/);
 const runner=(runtime='')=>(_cmd,args)=>args[0]==='merge-base'||args.join(' ')==='diff --name-only HEAD'?'':args.includes('--')?runtime:p.files.join('\n');
 assert.equal(verifyCommittedCandidate(runner(),p.version).applicationCommit,p.application);
 assert.throws(()=>verifyCommittedCandidate(runner('lib/browser-clipboard.ts'),p.version),/fixed application changed/);
});
