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

test('both active workflows check out and build the same immutable PR93 head and test profile', () => {
  const fs = require('node:fs');
  const identity = '$' + '{{ github.event.pull_request.head.sha || github.sha }}';
  for (const name of ['v1-ci.yml', 'v1-release-gate.yml']) {
    const source = fs.readFileSync(require('node:path').join(__dirname, '../.github/workflows', name), 'utf8').replace(/\r\n/g, '\n');
    const checkouts = source.split('uses: actions/checkout@v6').slice(1);
    assert.ok(checkouts.length > 0);
    for (const checkout of checkouts) assert.ok(checkout.startsWith('\n        with:\n          ref: ' + identity + '\n'));
    assert.ok(source.includes('MARKETCLAW_BUILD_COMMIT: ' + identity));
    assert.ok(source.includes('v1.4.28-release-lifecycle-test'));
    assert.ok(!source.includes('$' + '{{ github.sha }}'));
    assert.match(source, /test:rc8-shared-host -- --scope-version/);
    assert.match(source, /persist-credentials: false/);
  }
});

test('PR93 separates its exact six reviewed files from checker/CI adaptation and the generated runtime lock', () => {
  const p=profileForVersion('v1.4.28-release-lifecycle-test');
  assert.equal(p.baseline,'9199211c02ec3845fa53680e0790b69322243c69');
  assert.equal(p.application,p.baseline);
  assert.equal(p.reviewedRelease,'07dee77526695f3e228ee9ebe075c446922e52be');
  assert.deepEqual(p.releaseFiles,[
    '.github/workflows/release-image.yml','deployment/shared-host/scripts/release-formal-slot.sh',
    'docs/operations/MARKETCLAW_V1_RELEASE_STANDARD.md','docs/version-history/INDEX.md',
    'scripts/release-production.ps1','scripts/release-production.test.js'
  ].sort());
  assert.deepEqual(p.ciFiles,[
    '.github/workflows/v1-ci.yml','.github/workflows/v1-release-gate.yml',
    'deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties',
    'deployment/shared-host/tools/runtime-dependency-lock.js',
    'scripts/security-patch-contract.test.js','scripts/wecom-p0-release-scope.js','scripts/wecom-p0-release-scope.test.js'
  ].sort());
  const actual=require('node:child_process').execFileSync('git',['diff','--name-only',p.baseline,p.reviewedRelease],{encoding:'utf8'}).trim().split(/\r?\n/);
  assert.deepEqual(actual.sort(),p.releaseFiles);
  assert.deepEqual(p.files,[...p.releaseFiles,...p.ciFiles].sort());
  assertScope(p.files,p.version,p.baseline);
  for(const file of p.files) assert.throws(()=>assertScope(p.files.filter(x=>x!==file),p.version,p.baseline),/exact reviewed/);
  for(const extra of ['app/unapproved.ts','lib/wecom/authorization-service.ts','prisma/schema.prisma',
    'package.json','deployment/shared-host/compose.yml','.env.production','scripts/other.js'])
    assert.throws(()=>assertScope([...p.files,extra],p.version,p.baseline),/exact reviewed/);
  assert.throws(()=>assertScope(p.files,p.version,profileForVersion('v1.4.27-wecom-formal-test').baseline),/incorrect reviewed baseline/);
  assert.equal(profileForVersion('v1.4.27-wecom-formal-test').files.length,25);
});

test('PR93 freezes all six reviewed files and merged runtime, refusing dirty or unrelated adaptation', () => {
  const p=profileForVersion('v1.4.28-release-lifecycle-test');
  const frozen=['app','components','lib','prisma','Dockerfile','package.json','package-lock.json',
    'next.config.ts','next.config.mjs','proxy.ts','tsconfig.json','instrumentation.ts','scripts/start.js','scripts/prepare-release-model.cjs'];
  const runner=(change={})=>(_cmd,args)=>{
    if(args[0]==='merge-base'){assert.notEqual(args[2],change.ancestor,'missing reviewed ancestor');return '';}
    if(args.join(' ')==='diff --name-only HEAD')return change.dirty||'';
    if(args.includes('--')){
      if(args[2]===p.reviewedRelease){assert.deepEqual(args.slice(5),p.releaseFiles);return change.release||'';}
      assert.equal(args[2],p.application);assert.deepEqual(args.slice(5),frozen);return change.runtime||'';
    }
    if(args[2]===p.reviewedRelease)return (change.adaptation||p.ciFiles).join('\n');
    assert.equal(args[2],p.baseline);
    return (args[3]===p.reviewedRelease?(change.reviewed||p.releaseFiles):p.files).join('\n');
  };
  assert.equal(verifyCommittedCandidate(runner(),p.version).files,13);
  for(const file of p.releaseFiles)assert.throws(()=>verifyCommittedCandidate(runner({release:file}),p.version),/reviewed release files changed/);
  for(const file of frozen)assert.throws(()=>verifyCommittedCandidate(runner({runtime:file}),p.version),/fixed application changed/);
  for(const ancestor of [p.baseline,p.reviewedRelease])assert.throws(()=>verifyCommittedCandidate(runner({ancestor}),p.version),/missing reviewed ancestor/);
  assert.throws(()=>verifyCommittedCandidate(runner({dirty:'scripts/start.js'}),p.version),/commit tracked/);
  assert.throws(()=>verifyCommittedCandidate(runner({reviewed:p.releaseFiles.slice(1)}),p.version),/exact six/);
  for(const adaptation of [p.ciFiles.slice(1),[...p.ciFiles,p.releaseFiles[0]]])
    assert.throws(()=>verifyCommittedCandidate(runner({adaptation}),p.version),/exact CI adaptation/);
});

test('PR93 and historical PR92 retain exact dependency-lock contracts and all negative probes', () => {
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const file=path.join(__dirname,'security-patch-contract.test.js');
  const source=fs.readFileSync(file,'utf8');
  const checks=source.slice(0,source.indexOf('async function main()'))+'\nverify(currentPackage,currentLock);\n'+
    source.slice(source.indexOf('  const mutations ='),source.indexOf('  const nextVersion ='))+'\nglobalThis.negativeCount=mutations.length;';
  for(const version of ['v1.4.27-wecom-formal-test','v1.4.28-release-lifecycle-test']){
    const context={require:require('node:module').createRequire(file),__dirname,process:{argv:['node',file,'--scope-version',version]}};
    vm.runInNewContext(checks,context);assert.ok(context.negativeCount>=25);
  }
  // The remaining real installed-version/native-codec checks are still run by CI.
  assert.match(source,/isCallbackTest \? '16.4.3'/);
  assert.match(source,/nativePngAvifRoundTrip=true/);
});

test('resource-finalization audit declares only the exact approval input without permitting unknown names',()=>{
  const {classificationForEnvironment,render}=require('../deployment/shared-host/tools/runtime-dependency-lock');
  const input='MARKETCLAW_RESOURCE_FINALIZATION_APPROVED';
  assert.equal(classificationForEnvironment(input),'VERIFIED_PRODUCTION_FACT');
  for(const name of [input+'_BYPASS','MARKETCLAW_RESOURCE_FINALIZATION_SKIP','MARKETCLAW_RESOURCE_UNREVIEWED'])
    assert.equal(classificationForEnvironment(name),null);
  const audit=render(require('node:path').join(__dirname,'../deployment/shared-host'));
  assert.deepEqual(audit.unknown,[]);
  const lock=require('node:fs').readFileSync(require('node:path').join(__dirname,'../deployment/shared-host/RUNTIME_DEPENDENCY_LOCK.properties'),'utf8');
  assert.equal(lock.replace(/\r\n/g,'\n'),audit.content,'committed runtime dependency lock must reproduce exactly');
  const declaration=audit.dependencies.find(d=>d.type==='ENVIRONMENT'&&d.name===input);
  assert.ok(declaration);
  assert.equal(declaration.verification,'exact_owner_business_acceptance_and_itemized_cleanup_approval_required_before_execution');
  assert.match(audit.content,/fail_rule=BLOCKED/);
});
