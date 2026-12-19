const test = require('node:test');
const assert = require('node:assert/strict');
const { VERSION, BASELINE, FILES, assertScope, verifyCommittedCandidate } = require('./wecom-p0-release-scope');
const { FINAL_VERSION, FINAL_APPLICATION, FINAL_FILES, profileForVersion } = require('./wecom-p0-release-scope');
const { RESET_VERSION, RESET_BASELINE, RESET_APPLICATION, RESET_FILES } = require('./wecom-p0-release-scope');
const { TOOLBAR_VERSION, TOOLBAR_BASELINE, TOOLBAR_APPLICATION, TOOLBAR_FILES } = require('./wecom-p0-release-scope');
const { OAUTH_TOOLBAR_VERSION, OAUTH_TOOLBAR_BASELINE, OAUTH_TOOLBAR_APPLICATION, OAUTH_TOOLBAR_FILES } = require('./wecom-p0-release-scope');
const { DATAZONE_V1410_VERSION, DATAZONE_V1410_BASELINE, DATAZONE_V1410_APPLICATION, DATAZONE_V1410_FILES } = require('./wecom-p0-release-scope');

test('PR115 pins the live baseline and independently accepted customer-loop runtime', () => {
  const version = 'v1.4.38-pr115-staging-test';
  const profile = profileForVersion(version);
  assert.equal(profile.baseline, '54d0bf8cd7f065847394150aba3ab5ab0df16a4a');
  assert.equal(profile.application, 'e1687f4214718fd3a186f1e8772676ac1cd8c11d');
  assertScope(profile.files, version, profile.baseline);
  for (const file of profile.files) assert.throws(() => assertScope(profile.files.filter(path => path !== file), version, profile.baseline), /exact reviewed/);
  for (const path of ['prisma/schema.prisma', 'Dockerfile', 'lib/wecom/authorization-service.ts', 'deployment/shared-host/compose.yml', '.env.production']) {
    assert.throws(() => assertScope([...profile.files, path], version, profile.baseline), /exact reviewed/);
  }
  const runner = (dirty = '', runtime = '') => (_cmd, args) => {
    if (args.join(' ') === 'diff --name-only HEAD') return dirty;
    if (args[0] === 'merge-base') { assert.ok(args.includes(profile.baseline) || args.includes(profile.application)); return ''; }
    if (args.includes('--')) { assert.ok(args.includes(profile.application)); return runtime; }
    assert.ok(args.includes(profile.baseline));
    return profile.files.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner(), version).applicationCommit, profile.application);
  assert.throws(() => verifyCommittedCandidate(runner('package-lock.json'), version), /commit tracked/);
  assert.throws(() => verifyCommittedCandidate(runner('', 'app/api/sales/analyze/route.ts'), version), /fixed application changed/);
});

test('phone identity pins accepted runtime and exact scope while preserving recovery and employees', () => {
  const p = profileForVersion('v1.4.30-admin-phone-test');
  assert.equal(p.baseline, 'dd136406f867ab5a66d59cffc6a658a63d093652');
  assert.equal(p.application, '038f419cdff4e78cc17a6a252f51acc9fd35e1da');
  assert.equal(p.files.length, 23); assertScope(p.files, p.version, p.baseline);
  for (const file of p.files) assert.throws(() => assertScope(p.files.filter(f => f !== file), p.version, p.baseline));
  for (const file of ['lib/wecom/installed-recovery.ts', 'app/api/wecom/oauth/callback/route.ts', 'prisma/schema.prisma', 'package-lock.json', 'scripts/release-capacity-exception.cjs'])
    assert.throws(() => assertScope([...p.files, file], p.version, p.baseline));
});

test('v1430 offline deployment pins the released runtime and exact thirteen-file scope', () => {
  const p = profileForVersion('v1.4.30-deployment-test');
  assert.equal(p.baseline, 'c7b0ba4538904d3e6e090b0b36ee9e287b74d82a');
  assert.equal(p.application, p.baseline); assert.equal(p.files.length, 13);
  assertScope(p.files, p.version, p.baseline);
  for (const f of ['app/api/wecom/oauth/callback/route.ts', 'prisma/schema.prisma', 'package-lock.json', 'deployment/shared-host/scripts/release-formal-slot.sh']) assert.throws(() => assertScope([...p.files, f], p.version, p.baseline), /exact reviewed/);
  for (const f of p.files) assert.throws(() => assertScope(p.files.filter(x => x !== f), p.version, p.baseline), /exact reviewed/);
});

test('administrator recovery pins its reviewed runtime without changing production or normal login', () => {
  const version = 'v1.4.29-admin-recovery-test', profile = profileForVersion(version);
  assert.equal(profile.baseline, '8d535fb615d99c6ffdfc0b6ae6ed65c0e0a21791');
  assert.equal(profile.application, 'e314ef599d3287b1e519365a52b99542df2dd3fd');
  assert.equal(profile.files.length, 24);
  assertScope(profile.files, version, profile.baseline);
  for (const path of ['prisma/schema.prisma', 'app/api/wecom/oauth/callback/route.ts', 'deployment/shared-host/Caddyfile', 'package-lock.json']) {
    assert.throws(() => assertScope([...profile.files, path], version, profile.baseline), /exact reviewed/);
  }
  assert.throws(() => assertScope(profile.files.slice(1), version, profile.baseline), /exact reviewed/);
});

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

test('formal v1.4.27 preserves the frozen callback app and rejects unrelated release inputs', () => {
  const p = profileForVersion('v1.4.27');
  assert.equal(p.application, 'e514dde7eb646854df79fff4b1c347074e60b0dc');
  assert.equal(p.baseline, '66279b2082e923f51992b299101609847b6c8840');
  assert.equal(p.files.length, 27);
  assertScope(p.files, p.version, p.baseline);
  assert.throws(() => assertScope([...p.files, 'proxy.ts'], p.version, p.baseline), /exact reviewed/);
  const runner = (changed = '') => (_command, args) => {
    if (args[0] === 'merge-base' || args.join(' ') === 'diff --name-only HEAD') return '';
    if (args.includes('--')) {
      assert.ok(args.includes('scripts/prepare-release-model.cjs'));
      return changed;
    }
    return p.files.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner(), p.version).applicationCommit, p.application);
  assert.throws(() => verifyCommittedCandidate(runner('scripts/start.js'), p.version), /fixed application changed/);
});

test('integrated callback candidate preserves the accepted release lineage and configuration inputs', () => {
  const selected = profileForVersion('v1.4.26-wecom-callback-test');
  assert.equal(selected.baseline, '66279b2082e923f51992b299101609847b6c8840');
  assert.equal(selected.application, 'e514dde7eb646854df79fff4b1c347074e60b0dc');
  assert.deepEqual(selected.files, profileForVersion('v1.4.23-wecom-callback-test').files);
  assertScope(selected.files, selected.version, selected.baseline);
  assert.throws(() => assertScope(selected.files.slice(1), selected.version, selected.baseline), /exact reviewed/);
  assert.throws(() => assertScope([...selected.files, 'lib/auth-mode.ts'], selected.version, selected.baseline), /exact reviewed/);
  const runner = (changed = '') => (_command, args) => {
    if (args[0] === 'merge-base' || args.join(' ') === 'diff --name-only HEAD') return '';
    if (args.includes('--')) {
      for (const input of ['instrumentation.ts', 'scripts/start.js', 'scripts/prepare-release-model.cjs', 'scripts/release-production.ps1', 'deployment/shared-host/scripts/release-formal-slot.sh']) assert.ok(args.includes(input));
      return changed;
    }
    return selected.files.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner(), selected.version).applicationCommit, selected.application);
  assert.throws(() => verifyCommittedCandidate(runner('scripts/start.js'), selected.version), /fixed application changed/);
});

test('callback recovery uses its own exact test identity, baseline and 25 reviewed files', () => {
  const selected = profileForVersion('v1.4.23-wecom-callback-test');
  assert.equal(selected.baseline, '35a7ab2882f7e35c57474b47bde467e2c6563c3f');
  assert.equal(selected.application, '3254acb1843e4848982193c97baf1a687c95f4e7');
  assert.equal(selected.files.length, 25);
  assertScope(selected.files, selected.version, selected.baseline);
  for (const required of ['instrumentation.ts', 'scripts/start.js', 'package-lock.json',
    'app/api/wecom/command/route.ts', 'app/api/wecom/events/route.ts',
    'lib/wecom/authorization-notifications.ts', 'lib/wecom/callback-observability.ts',
    'prisma/migrations/20261028000100_wecom_authorization_notification/migration.sql']) {
    assert.ok(selected.files.includes(required));
  }
  assert.throws(() => assertScope(selected.files.slice(1), selected.version, selected.baseline), /exact reviewed/);
  for (const extra of ['lib/auth/session.ts', '.env.production', 'deployment/shared-host/compose.yml',
    'prisma/migrations/20990101000000_unreviewed/migration.sql', 'scripts/unreviewed.js']) {
    assert.throws(() => assertScope([...selected.files, extra], selected.version, selected.baseline), /exact reviewed/);
  }
  assert.throws(() => assertScope(selected.files, selected.version, '0'.repeat(40)), /incorrect reviewed baseline/);
  assert.throws(() => profileForVersion('v1.4.23-wecom-callback-test-unreviewed'), /unsupported/);
  const previous = profileForVersion('v1.4.23');
  assert.equal(previous.baseline, '96c2e64efe03e2f17b76beeb463fc4c346def64e');
  assert.equal(previous.application, 'eb76a46ecdb224edfdbb49aa96f82ba176b2f49c');
  assert.throws(() => assertScope(selected.files, previous.version, previous.baseline), /exact reviewed/);
});

test('callback test artifact freezes startup hooks and package inputs as well as application directories', () => {
  const selected = profileForVersion('v1.4.23-wecom-callback-test');
  const runner = (dirty = '', changed = []) => (_command, args) => {
    if (args.join(' ') === 'diff --name-only HEAD') return dirty;
    if (args[0] === 'merge-base') {
      assert.ok(args.includes(selected.baseline) || args.includes(selected.application));
      return '';
    }
    if (args.includes('--')) {
      assert.ok(args.includes(selected.application));
      const inputs = args.slice(args.indexOf('--') + 1);
      for (const required of ['instrumentation.ts', 'scripts/start.js', 'package.json', 'package-lock.json']) {
        assert.ok(inputs.includes(required), `immutable runtime inputs must include ${required}`);
      }
      return changed.filter(file => inputs.some(input => file === input || file.startsWith(input + '/'))).join('\n');
    }
    assert.ok(args.includes(selected.baseline));
    return selected.files.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner(), selected.version).applicationCommit, selected.application);
  assert.equal(verifyCommittedCandidate(runner('', ['docs/version-history/2026-10-28-wecom-callback-ack-recovery.md']), selected.version).files, 25);
  assert.throws(() => verifyCommittedCandidate(runner('scripts/start.js'), selected.version), /commit tracked/);
  for (const changed of ['instrumentation.ts', 'scripts/start.js', 'app/api/wecom/command/route.ts',
    'lib/wecom/authorization-service.ts', 'package.json', 'package-lock.json']) {
    assert.throws(() => verifyCommittedCandidate(runner('', [changed]), selected.version), /fixed application changed/);
  }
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


test('PR92 uses the merged PR91 baseline and exactly the authorized delta plus CI repair', () => {
  const p = profileForVersion('v1.4.27-wecom-formal-test');
  assert.equal(p.baseline, 'efa020a98949833c5de4f17ba27b56e77490f9c9');
  assert.equal(p.application, '0badde312cb2c95079d2c43cfbc1a41addab3abd');
  const original = require('node:child_process').execFileSync('git', ['diff', '--name-only', p.baseline, p.application], { encoding: 'utf8' }).trim().split(/\r?\n/);
  assert.equal(original.length, 19);
  assert.deepEqual(p.files, [...original,
    '.github/workflows/v1-ci.yml', '.github/workflows/v1-release-gate.yml',
    'scripts/wecom-p0-release-scope.js', 'scripts/wecom-p0-release-scope.test.js',
    'scripts/security-patch-contract.test.js', 'docs/version-history/2026-11-01-pr92-ci-scope.md'
  ].sort());
  assertScope(p.files, p.version, p.baseline);
  for (const missing of p.files) assert.throws(() => assertScope(p.files.filter(f => f !== missing), p.version, p.baseline), /exact reviewed/);
  for (const extra of ['proxy.ts', '.env.production', 'package.json', 'prisma/schema.prisma',
    'prisma/migrations/unreviewed/migration.sql', 'deployment/shared-host/compose.yml', 'scripts/unreviewed.js']) {
    assert.throws(() => assertScope([...p.files, extra], p.version, p.baseline), /exact reviewed/);
  }
  assert.throws(() => assertScope(p.files, p.version, profileForVersion('v1.4.27').baseline), /incorrect reviewed baseline/);
  assert.throws(() => assertScope(p.files, 'v1.4.27', profileForVersion('v1.4.27').baseline), /exact reviewed/);
});

test('PR92 freezes reviewed runtime, migration, dependency and release inputs', () => {
  const p = profileForVersion('v1.4.27-wecom-formal-test');
  const frozen = ['app', 'components', 'lib', 'prisma', 'Dockerfile', 'package.json', 'package-lock.json',
    'next.config.ts', 'next.config.mjs', 'proxy.ts', 'tsconfig.json', 'instrumentation.ts', 'scripts/start.js',
    'scripts/prepare-release-model.cjs', 'scripts/release-production.ps1', 'deployment/shared-host/scripts/release-formal-slot.sh'];
  const runner = (changed = '', dirty = '', rejectedAncestor = '') => (_command, args) => {
    if (args[0] === 'merge-base') { assert.notEqual(args[2], rejectedAncestor, 'missing reviewed ancestor'); return ''; }
    if (args.join(' ') === 'diff --name-only HEAD') return dirty;
    if (args.includes('--')) {
      assert.equal(args[2], p.application);
      assert.deepEqual(args.slice(args.indexOf('--') + 1), frozen);
      return changed;
    }
    assert.equal(args[2], p.baseline);
    return p.files.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner(), p.version).files, 25);
  for (const file of frozen) assert.throws(() => verifyCommittedCandidate(runner(file), p.version), /fixed application changed/);
  assert.throws(() => verifyCommittedCandidate(runner('', 'lib/wecom/authorization-service.ts'), p.version), /commit tracked changes/);
  for (const ancestor of [p.baseline, p.application]) assert.throws(() => verifyCommittedCandidate(runner('', '', ancestor), p.version), /missing reviewed ancestor/);
});

test('current deployment workflows check out and build the same immutable PR head and exact scope', () => {
  const fs = require('node:fs');
  const identity = '$' + '{{ github.event.pull_request.head.sha || github.sha }}';
  for (const name of ['v1-ci.yml', 'v1-release-gate.yml']) {
    const source = fs.readFileSync(require('node:path').join(__dirname, '../.github/workflows', name), 'utf8').replace(/\r\n/g, '\n');
    const checkouts = source.split('uses: actions/checkout@v6').slice(1);
    assert.ok(checkouts.length > 0);
    for (const checkout of checkouts) assert.ok(checkout.startsWith('\n        with:\n          ref: ' + identity + '\n'));
    assert.ok(source.includes('MARKETCLAW_BUILD_COMMIT: ' + identity));
    assert.ok(source.includes('v1.4.32-unified-entry-test'));
    assert.ok(!source.includes('v1.4.31-deployment-test'));
    assert.ok(!source.includes('v1.4.30-admin-phone-test'));
    assert.ok(!source.includes('v1.4.30-deployment-test'));
    assert.ok(!source.includes('v1.4.29-admin-recovery-test'));
    assert.ok(!source.includes('v1.4.27-wecom-formal-test'));
    assert.ok(!source.includes('$' + '{{ github.sha }}'));
    assert.match(source, /test:rc8-shared-host -- --scope-version/);
    assert.match(source, /persist-credentials: false/);
  }
});

test('v1429 deployment binding preserves the released application and exact tool-only scope', () => {
  const p = profileForVersion('v1.4.29-deployment-test');
  assert.equal(p.baseline, 'f641be5ab6a0de74b2572ce7b72044d5426457a5');
  assert.equal(p.application, p.baseline);
  assert.equal(p.files.length, 9);
  assertScope(p.files, p.version, p.baseline);
  for (const file of p.files) assert.throws(() => assertScope(p.files.filter(x => x !== file), p.version, p.baseline));
  for (const file of ['lib/auth-mode.ts', 'app/api/wecom/events/route.ts', 'prisma/schema.prisma', 'deployment/shared-host/scripts/common.sh']) {
    assert.throws(() => assertScope([...p.files, file], p.version, p.baseline));
  }
  const run = changed => (_cmd, args) => {
    if (args[0] === 'merge-base' || args.join(' ') === 'diff --name-only HEAD') return '';
    return args.includes('--') ? changed : p.files.join('\n');
  };
  assert.equal(verifyCommittedCandidate(run(''), p.version).files, 9);
  assert.throws(() => verifyCommittedCandidate(run('lib/auth-mode.ts'), p.version), /fixed application changed/);
});

test('v1429 callback logs freeze the verified runtime and allow only the eleven reviewed files', () => {
  const p = profileForVersion('v1.4.29');
  assert.equal(p.baseline, '77cce8a38b52766683277b16c1f394d693bebb4e');
  assert.equal(p.application, '45707c5711024ad66b70f9a3ec75dd8f452db1ad');
  assert.equal(p.files.length, 11);
  assertScope(p.files, p.version, p.baseline);
  for (const file of p.files) assert.throws(() => assertScope(p.files.filter(x => x !== file), p.version, p.baseline));
  for (const file of ['lib/wecom/callback-service-adapter.ts', 'lib/wecom/authorization-service.ts', 'prisma/schema.prisma', 'lib/auth-mode.ts', 'deployment/shared-host/Caddyfile', 'package-lock.json']) {
    assert.throws(() => assertScope([...p.files, file], p.version, p.baseline));
  }
  const run = changed => (_cmd, args) => {
    if (args[0] === 'merge-base' || args.join(' ') === 'diff --name-only HEAD') return '';
    if (args.includes('--')) { assert.ok(args.includes(p.application)); return changed; }
    return p.files.join('\n');
  };
  assert.equal(verifyCommittedCandidate(run(''), p.version).files, 11);
  assert.throws(() => verifyCommittedCandidate(run('app/api/wecom/events/route.ts'), p.version), /fixed application changed/);
});


test('v1428 deployment repair has an exact separate scope and freezes every application input', () => {
 const p=profileForVersion('v1.4.28-deployment-test');
 assert.equal(p.baseline,'9199211c02ec3845fa53680e0790b69322243c69');
 assert.equal(p.application,p.baseline); assert.equal(p.files.length,15);
 assertScope(p.files,p.version,p.baseline);
 for(const file of p.files) assert.throws(()=>assertScope(p.files.filter(x=>x!==file),p.version,p.baseline));
 for(const file of ['app/api/wecom/command/route.ts','lib/auth-mode.ts','prisma/schema.prisma','package-lock.json','deployment/shared-host/compose.yml']) assert.throws(()=>assertScope([...p.files,file],p.version,p.baseline));
 const run=changed=>(_cmd,args)=>{
  if(args[0]==='merge-base'||args.join(' ')==='diff --name-only HEAD')return '';
  if(args.includes('--')) { for(const file of ['app','lib','prisma','package.json','package-lock.json','instrumentation.ts','scripts/start.js'])assert.ok(args.includes(file)); return changed; }
  return p.files.join('\n');
 };
 assert.equal(verifyCommittedCandidate(run(''),p.version).files,15);
 assert.throws(()=>verifyCommittedCandidate(run('lib/auth-mode.ts'),p.version),/fixed application changed/);
});

test('v1431 deployment pins all released runtime and exact sixteen-file tool/evidence scope', () => {
  const p = profileForVersion('v1.4.31-deployment-test');
  assert.equal(p.baseline, 'c750f9e2ec62d037587dda34680777576f67f561');
  assert.equal(p.application, p.baseline); assert.equal(p.files.length, 16);
  assertScope(p.files, p.version, p.baseline);
  for (const f of p.files) assert.throws(() => assertScope(p.files.filter(x=>x!==f), p.version, p.baseline));
  for (const f of ['app/api/wecom/admin-identity/confirm/route.ts','lib/wecom/installed-recovery.ts','prisma/schema.prisma','package-lock.json','deployment/shared-host/scripts/release-formal-slot.sh']) assert.throws(() => assertScope([...p.files,f],p.version,p.baseline));
});


test('Yuanpei foundation candidate freezes its application and admits only its exact PR files', () => {
  const p = profileForVersion('v1.4.34-yuanpei-customer-foundation-test');
  assert.equal(p.baseline, '54d0bf8cd7f065847394150aba3ab5ab0df16a4a');
  assert.equal(p.application, 'ed39c4de3be934c9d27caf1713f4aa618644ef2c');
  assertScope(p.files, p.version, p.baseline);
  assert.throws(() => assertScope(p.files.slice(1), p.version, p.baseline), /exact reviewed/);
  assert.throws(() => assertScope([...p.files, 'prisma/schema.prisma'], p.version, p.baseline), /exact reviewed/);
  assert.throws(() => assertScope(p.files, p.version, p.application), /incorrect reviewed baseline/);
  const run = (_cmd, args) => {
    if (args[0] === 'merge-base') {
      assert.ok([p.application, p.baseline].includes(args[2]));
      return '';
    }
    if (args.includes('--')) return 'lib/customer-operations.ts';
    return args[2] === p.baseline ? p.files.join('\n') : '';
  };
  assert.throws(() => verifyCommittedCandidate(run, p.version), /fixed application changed/);
});

test('unified entry candidate preserves the accepted application and exact reviewed file set', () => {
  const p = profileForVersion('v1.4.32-unified-entry-test');
  assert.equal(p.baseline, '6ffa8784c3cc6c8c6d4f715a99d0d95a4e0191b4');
  assert.equal(p.application, '0ee1d23bccde8691913a34e7a8e850796184fd4f');
  const { execFileSync } = require('node:child_process');
  const original = execFileSync('git', ['diff', '--name-only', p.baseline, p.application], { cwd: require('node:path').resolve(__dirname, '..'), encoding: 'utf8' }).trim().split(/\r?\n/);
  assert.equal(original.length, 36);
  assert.deepEqual(p.files, [...original, '.github/workflows/v1-ci.yml', '.github/workflows/v1-release-gate.yml', 'scripts/wecom-p0-release-scope.js', 'scripts/wecom-p0-release-scope.test.js', 'scripts/security-patch-contract.test.js', 'scripts/manual-wecom-reply.test.js'].sort());
  assert.equal(p.files.length, 42);
  assertScope(p.files, p.version, p.baseline);
  for (const file of p.files) assert.throws(() => assertScope(p.files.filter(f => f !== file), p.version, p.baseline), /exact reviewed/);
  for (const file of ['app/unreviewed.ts', 'lib/auth/session.ts', 'prisma/schema.prisma', 'package-lock.json', 'deployment/shared-host/compose.yml']) {
    assert.throws(() => assertScope([...p.files, file], p.version, p.baseline), /exact reviewed/);
  }
  assert.throws(() => assertScope([...p.files, p.files[0]], p.version, p.baseline), /exact reviewed/);
  assert.throws(() => assertScope(p.files, p.version, '0'.repeat(40)), /incorrect reviewed baseline/);
  assert.throws(() => profileForVersion(p.version + '-unreviewed'), /unsupported/);
  const frozen = ['app', 'components', 'lib', 'prisma', 'Dockerfile', 'package.json', 'package-lock.json', 'next.config.ts', 'next.config.mjs', 'proxy.ts', 'tsconfig.json', 'instrumentation.ts', 'scripts/start.js'];
  const runner = (changed = '', dirty = '', missing = '') => (command, args) => {
    assert.equal(command, 'git');
    if (args.join(' ') === 'diff --name-only HEAD') return dirty;
    if (args[0] === 'merge-base') { assert.equal(args[1], '--is-ancestor'); if (args.includes(missing)) throw Error('missing reviewed ancestor'); return ''; }
    if (args.includes('--')) { assert.ok(args.includes(p.application)); for (const file of frozen) assert.ok(args.includes(file)); return changed; }
    assert.equal(args[2], p.baseline); return p.files.join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner(), p.version).files, 42);
  for (const file of frozen) assert.throws(() => verifyCommittedCandidate(runner(file), p.version), /fixed application changed/);
  assert.throws(() => verifyCommittedCandidate(runner('', 'marketclaw_master.md'), p.version), /commit tracked changes/);
  for (const ancestor of [p.baseline, p.application]) assert.throws(() => verifyCommittedCandidate(runner('', '', ancestor), p.version), /missing reviewed ancestor/);
});

test('Zhengmu configuration pins the live parent and separates the four reviewed paths from gate registration', () => {
  const git = (...args) => require('node:child_process').execFileSync('git', args, { encoding: 'utf8' });
  const p = profileForVersion('v1.4.41-zhengmu-config-test');
  assert.equal(p.baseline, 'c82003a79d247e2bdf5bdafa3591206ed958cca1');
  assert.equal(p.application, '724816fd97cb36620f86976a2d452ce5463cca23');
  assert.equal(git('rev-parse', p.application + '^@').trim(), p.baseline);
  const files = git('diff', '--no-renames', '--name-only', p.baseline, p.application).trim().split(/\r?\n/);
  assert.equal(files.length, 4);
  assertScope(files, p.version, p.baseline);
  assert.throws(() => assertScope(files.slice(1), p.version, p.baseline));
  assert.throws(() => assertScope([...files, 'app/page.tsx'], p.version, p.baseline));
  assert.throws(() => assertScope(files, p.version, p.application), /incorrect reviewed baseline/);

  const registration = [
    '.github/workflows/v1-ci.yml',
    '.github/workflows/v1-release-gate.yml',
    '.gitleaksignore',
    'docs/version-history/2026-12-19-zhengmu-config-gate.md',
    'docs/version-history/INDEX.md',
    'scripts/security-patch-contract.test.js',
    'scripts/wecom-p0-release-scope.js',
    'scripts/wecom-p0-release-scope.test.js',
  ];
  const index = git('show', p.application + ':docs/version-history/INDEX.md');
  const correction = [
    'deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties',
    'docs/version-history/2026-12-19-zhengmu-config-gate.md',
    'docs/version-history/INDEX.md',
    'scripts/wecom-p0-release-scope.js',
    'scripts/wecom-p0-release-scope.test.js',
  ];
  assert.equal(p.registration, 'ad3082d66d624a4a24860983174439bdd11d5451');
  const inventory = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', correction[0]), 'utf8');
  assert.equal(p.correction, '1d8c6127a6f05668c43742f47a8afffd9a71a992');
  const sidebar = [
    'docs/version-history/2026-12-19-zhengmu-config-gate.md',
    'docs/version-history/INDEX.md',
    'scripts/customer-context-acceptance.js',
    'scripts/rc11-api-state-tenant-contract-acceptance.js',
    'scripts/wecom-p0-release-scope.js',
    'scripts/wecom-p0-release-scope.test.js',
  ];
  const runner = ({ parent = p.correction, delta = registration, patch = correction, contract = sidebar, lock = inventory, original = index } = {}) => (cmd, args) => {
    assert.equal(cmd, 'git');
    if (args[1] === 'HEAD^@') return parent;
    if (args.includes('--no-renames')) {
      if (args.at(-1) === 'HEAD') return contract.join('\n');
      return (args.at(-1) === p.correction ? patch : delta).join('\n');
    }
    if (args[1] === 'HEAD:' + correction[0]) return lock;
    if (args[1] === 'HEAD:docs/version-history/INDEX.md') return '- [ZHENGMU_CONFIG_GATE_20261219](2026-12-19-zhengmu-config-gate.md) 本地精确绑定现网基线和四文件变更，九条历史指纹已逐项核对。\n' + original;
    if (args.includes('HEAD')) return '';
    return git(...args);
  };
  assert.equal(verifyCommittedCandidate(runner(), p.version).files, 4);
  assert.throws(() => verifyCommittedCandidate(runner({ parent: p.registration }), p.version), /directly follow/);
  for (const contract of [sidebar.slice(1), [...sidebar, 'app/wecom-sidebar/customer-sandbox/page.tsx'], [...sidebar, correction[0]]]) {
    assert.throws(() => verifyCommittedCandidate(runner({ contract }), p.version), /sidebar contract files/);
  }
  assert.throws(() => verifyCommittedCandidate(runner({ lock: git('show', p.registration + ':' + correction[0]) }), p.version), /unexpected shared-host inventory/);
  assert.throws(() => verifyCommittedCandidate(runner({ lock: inventory.replace('431.name=', '431.name=extra-') }), p.version), /unexpected shared-host inventory/);
  for (const patch of [correction.slice(1), [...correction, files[0]], [...correction, '.gitleaksignore'], [...correction, registration[0]]]) {
    assert.throws(() => verifyCommittedCandidate(runner({ patch }), p.version), /lock correction files/);
  }
  for (const delta of [registration.slice(1), [...registration, files[0]], [...registration, 'prisma/schema.prisma']]) {
    assert.throws(() => verifyCommittedCandidate(runner({ delta }), p.version), /gate registration files/);
  }
  assert.throws(() => verifyCommittedCandidate(runner({ original: index + 'changed' }), p.version), /index content changed/);
});

test('Zhengmu configuration selects only the dedicated dispatch and nine reviewed fingerprints', () => {
  const git = (...args) => require('node:child_process').execFileSync('git', args, { encoding: 'utf8' });
  const reviewed = '724816fd97cb36620f86976a2d452ce5463cca23';
  const selector = "(github.event_name == 'workflow_dispatch' && github.repository == 'yinuocheng123-cloud/qiweimarket' && github.ref == 'refs/heads/codex/zhengmu-v1441-config-gate') && 'v1.4.41-zhengmu-config-test' || ";
  const read = f => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
  for (const [name, count] of [['v1-ci.yml', 2], ['v1-release-gate.yml', 1]]) {
    const path = '.github/workflows/' + name;
    const parts = read(path).split(selector);
    assert.equal(parts.length - 1, count);
    assert.ok(parts.slice(0, -1).every(s => s.endsWith('$' + '{{ ')));
    assert.equal(parts.join(''), git('show', reviewed + ':' + path).replace(/\r\n/g, '\n'));
  }
  const original = git('show', reviewed + ':.gitleaksignore').replace(/\r\n/g, '\n');
  const current = read('.gitleaksignore');
  assert.ok(current.startsWith(original));
  const added = current.slice(original.length).split('\n').filter(line => line && !line.startsWith('#'));
  assert.equal(added.length, 9);
  assert.equal(new Set(added).size, 9);
  for (const line of added) assert.match(line, /^[0-9a-f]{40}:[\w./-]+:generic-api-key:[1-9]\d*$/);
  assert.equal(require('node:crypto').createHash('sha256').update(added.join('\n')).digest('hex'),
    '7c90ba2689bc9aba8abdbb3e85216fb394ebd3b44f5bd53ecdfb3919c24ecf9b');
});
