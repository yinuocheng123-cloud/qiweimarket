"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { isDeepStrictEqual } = require("node:util");

const root = path.resolve(__dirname, "..");
const scopeArgs = process.argv.slice(2);
assert.ok(scopeArgs.length === 0 || (scopeArgs.length === 2 && scopeArgs[0] === '--scope-version'), 'unsupported scope version');
if (scopeArgs.length) require('./wecom-p0-release-scope').profileForVersion(scopeArgs[1]);
const p0Scripts = scopeArgs.length ? Object.freeze({
  'test:wecom-sales-p0': 'node --test scripts/wecom-sales-p0-unit.test.js scripts/wecom-sales-p0-context.test.js scripts/wecom-sales-p0-faults.test.js scripts/wecom-sales-p0-provider.test.js scripts/wecom-sales-p0-signature.test.js scripts/wecom-sales-diagnostics.test.js scripts/wecom-sales-sdk-client.test.js',
  'test:wecom-sales-p0:database': 'node scripts/wecom-sales-p0-database.js',
  'test:wecom-sales-p0:browser': 'node scripts/wecom-sales-p0-browser.js',
  'test:wecom-sales-p0:context': 'node scripts/wecom-sales-context-database.js && node scripts/wecom-sales-p0-browser.js --context-only'
}) : {};
const stagingVersion = 'v1.4.36-marketclaw-staging-test';
const followupVersion = 'v1.4.37-followup-champion-staging-test';
const selectedVersion = scopeArgs[1] || (process.env.NODE_TEST_CONTEXT ? followupVersion : null);
const selectedScope = selectedVersion ? require('./wecom-p0-release-scope').profileForVersion(selectedVersion) : null;
const isStaging = selectedScope?.version === stagingVersion;
const isFollowup = selectedScope?.version === followupVersion;
const isConversationWriteP0 = selectedScope?.version === 'v1.4.32-conversation-write-p0-test';
const isYuanpeiFoundation = selectedScope?.version === 'v1.4.34-yuanpei-customer-foundation-test';
const isThreeTierReply = selectedScope?.version === 'v1.4.35-three-tier-reply-test';
const callbackTestVersion = 'v1.4.23-wecom-callback-test';
const integratedCallbackVersion = 'v1.4.26-wecom-callback-test';
const formalTestVersion = 'v1.4.27-wecom-formal-test';
const isCallbackTest = [callbackTestVersion, integratedCallbackVersion, 'v1.4.27', formalTestVersion, 'v1.4.28-deployment-test', 'v1.4.29', 'v1.4.29-deployment-test', 'v1.4.29-admin-recovery-test', 'v1.4.30-deployment-test', 'v1.4.30-admin-phone-test', 'v1.4.31-deployment-test', 'v1.4.32-unified-entry-test', 'v1.4.32-integration-test'].includes(selectedScope?.version);
const callbackTestScripts = isCallbackTest ? Object.freeze({
  'test:wecom-authorization-notifications': 'node scripts/wecom-authorization-notification.test.js && node --test scripts/wecom-authorization-runtime.test.js',
  'test:wecom-authorization-notifications:database': 'node scripts/wecom-authorization-notification-database.js'
}) : {};
const productionFreeze = selectedScope?.baseline;
const baseline = productionFreeze || "ec578a8e9c6d1a21254806e12e01525a4e806ef1";
const readBaseline = name => JSON.parse(execFileSync("git", ["show", `${baseline}:${name}`], {cwd: root, encoding: "utf8"}));
const previousPackage = readBaseline("package.json");
const previousLock = readBaseline("package-lock.json");
const currentPackage = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const currentLock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
const clone = value => JSON.parse(JSON.stringify(value));
const wecomSdk = Object.freeze({
  name: "@wecom/jssdk",
  version: "2.4.4",
  location: "node_modules/@wecom/jssdk",
  scriptName: "test:wecom-third-party",
  scriptCommand: "node scripts/wecom-third-party-acceptance.js",
  packageRecord: Object.freeze({
    version: "2.4.4",
    resolved: "https://registry.npmjs.org/@wecom/jssdk/-/jssdk-2.4.4.tgz",
    integrity: "sha512-CoMxyTvlpR2sz+KC+0kfnbdJj19EjJg7HAU/52LUW6dPUDEvW3NV40LNhWUnvqFg49y3zJswyGVFeraDcKc0Kw==",
    license: "MIT"
  })
});
const knowledgeV1Scripts = Object.freeze({
  "test:knowledge-mvp": "node scripts/knowledge-mvp-acceptance.js",
  "test:knowledge-mvp:postgres": "node scripts/knowledge-mvp-postgres-acceptance.js",
  "test:knowledge-mvp:browser": "node scripts/knowledge-mvp-browser-acceptance.js"
});
const platformEnterpriseV114Scripts = Object.freeze({
  "platform-admin:init": "node scripts/init-platform-admin.js",
  "test:enterprise-platform-loop": "node scripts/enterprise-platform-loop-acceptance.js"
});
const versions = new Map();
for (const name of Object.keys(previousLock.packages)) {
  const pkg = name.replace(/^node_modules\//, "");
  if (pkg === "next" || pkg.startsWith("@next/")) versions.set(pkg, "16.3.3");
  else if (pkg === "sharp" || pkg.startsWith("@img/sharp-")) versions.set(pkg, pkg.startsWith("@img/sharp-libvips-") ? "1.3.3" : "0.35.4");
}

function verify(pkg, lock) {
  if (isFollowup) {
    assert.equal(selectedScope.baseline, '54d0bf8cd7f065847394150aba3ab5ab0df16a4a');
    assert.equal(selectedScope.application, '5ccf5f7ae7e72ea395625367bd1548ef6e18616d');
    const expected = clone(previousPackage);
    expected.dependencies.next = '16.4.6';
    assert.deepEqual(pkg, expected, 'only the reviewed Next.js patch may change in the package manifest');
    const reviewedLock = JSON.parse(execFileSync('git', ['show', selectedScope.application + ':package-lock.json'], { cwd: root, encoding: 'utf8' }));
    assert.deepEqual(lock, reviewedLock, 'candidate requires the exact security-reviewed lock');
    const reviewedLocations = [
      '', 'node_modules/@next/env', 'node_modules/@next/swc-darwin-arm64', 'node_modules/@next/swc-darwin-x64',
      'node_modules/@next/swc-linux-arm64-gnu', 'node_modules/@next/swc-linux-arm64-musl',
      'node_modules/@next/swc-linux-x64-gnu', 'node_modules/@next/swc-linux-x64-musl',
      'node_modules/@next/swc-win32-arm64-msvc', 'node_modules/@next/swc-win32-x64-msvc', 'node_modules/next',
    ];
    const locations = [...new Set([...Object.keys(previousLock.packages), ...Object.keys(lock.packages)])];
    assert.deepEqual(locations.filter(location => !isDeepStrictEqual(previousLock.packages[location], lock.packages[location])).sort(), reviewedLocations);
    for (const location of reviewedLocations.slice(1)) {
      const { version, resolved, integrity } = lock.packages[location];
      const name = location.slice('node_modules/'.length);
      assert.equal(version, '16.4.6');
      assert.equal(resolved, 'https://registry.npmjs.org/' + name + '/-/' + name.split('/').at(-1) + '-16.4.6.tgz');
      assert.match(integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
    }
    return;
  }
  if (isStaging) {
    assert.equal(selectedScope.baseline, '54d0bf8cd7f065847394150aba3ab5ab0df16a4a');
    assert.equal(selectedScope.application, 'ed2586ab995103b877932b2b129e900f4f16cb51');
    assert.deepEqual(pkg, previousPackage, 'staging must preserve the released package manifest');
    assert.deepEqual(lock, previousLock, 'staging must preserve the released dependency lock');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (isThreeTierReply) {
    assert.equal(selectedScope.baseline, '717ca010aa02269d3c1d48fcc4e9c3d060800a22');
    assert.equal(selectedScope.application, '0a0a9c266cec2d965b4846bd0bd7c7b1befd56ba');
    assert.deepEqual(pkg, previousPackage, 'three-tier reply must preserve all baseline dependencies and test commands');
    assert.deepEqual(lock, previousLock, 'three-tier reply must preserve the exact baseline dependency lock');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (isYuanpeiFoundation) {
    assert.equal(selectedScope.baseline, '54d0bf8cd7f065847394150aba3ab5ab0df16a4a');
    assert.deepEqual(pkg, previousPackage, 'Yuanpei foundation must preserve the released package manifest');
    assert.deepEqual(lock, previousLock, 'Yuanpei foundation must preserve the released dependency lock');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (isConversationWriteP0) {
    assert.equal(selectedScope.baseline, '453b2ac5708e288ba8180fb708cd5635b0ce10af');
    assert.equal(selectedScope.application, 'a18e39c54b65e1d452f092f61074803dcdd990cf');
    const expected = clone(previousPackage);
    expected.scripts['test:conversation-write:http'] = 'node scripts/conversation-write-http-acceptance.js';
    assert.deepEqual(pkg, expected, 'conversation write P0 only adds the reviewed HTTP test command');
    assert.deepEqual(lock, previousLock, 'conversation write P0 must preserve the baseline dependency lock');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (selectedScope?.version === 'v1.4.32-integration-test') {
    assert.equal(selectedScope.baseline, '6ffa8784c3cc6c8c6d4f715a99d0d95a4e0191b4');
    assert.equal(selectedScope.application, '9c8107cea3a79b76e3b4e2024c551bd753155624');
    const accepted = 'faa72efabc76e2ea485be3a00cd697a730373c6b';
    assert.deepEqual(pkg, JSON.parse(execFileSync('git', ['show', accepted + ':package.json'], {cwd:root,encoding:'utf8'})));
    assert.deepEqual(lock, previousLock, 'integration must preserve the existing dependency lock');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (selectedScope?.version === 'v1.4.32-unified-entry-test') {
    assert.equal(selectedScope.baseline, '6ffa8784c3cc6c8c6d4f715a99d0d95a4e0191b4');
    assert.equal(selectedScope.application, '0ee1d23bccde8691913a34e7a8e850796184fd4f');
    const acceptedPackage = JSON.parse(execFileSync('git', ['show', selectedScope.application + ':package.json'], { cwd: root, encoding: 'utf8' }));
    const acceptedLock = JSON.parse(execFileSync('git', ['show', selectedScope.application + ':package-lock.json'], { cwd: root, encoding: 'utf8' }));
    assert.deepEqual(pkg, acceptedPackage, 'unified entry must preserve accepted dependencies and exact test command');
    assert.deepEqual(lock, previousLock, 'unified entry must preserve baseline dependency lock');
    assert.deepEqual(lock, acceptedLock, 'unified entry must preserve accepted dependency lock');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (selectedScope?.version === 'v1.4.31-deployment-test') {
    assert.equal(selectedScope.baseline, 'c750f9e2ec62d037587dda34680777576f67f561');
    assert.equal(selectedScope.application, selectedScope.baseline);
    assert.deepEqual(pkg, previousPackage, 'deployment must preserve released package');
    assert.deepEqual(lock, previousLock, 'deployment must preserve released lock');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (selectedScope?.version === 'v1.4.30-admin-phone-test') {
    assert.equal(selectedScope.baseline, 'dd136406f867ab5a66d59cffc6a658a63d093652');
    assert.equal(selectedScope.application, '038f419cdff4e78cc17a6a252f51acc9fd35e1da');
    assert.deepEqual(pkg, previousPackage, 'phone identity must preserve dependencies and scripts');
    assert.deepEqual(lock, previousLock, 'phone identity must preserve the exact dependency lock');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (selectedScope?.version === 'v1.4.30-deployment-test') {
    assert.equal(selectedScope.baseline, 'c7b0ba4538904d3e6e090b0b36ee9e287b74d82a');
    assert.equal(selectedScope.application, selectedScope.baseline);
    assert.deepEqual(pkg, previousPackage, 'offline deployment cannot change released dependencies or scripts');
    assert.deepEqual(lock, previousLock, 'retain the exact v1.4.30 lock');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (selectedScope?.version === 'v1.4.29-admin-recovery-test') {
    assert.equal(selectedScope.baseline, '8d535fb615d99c6ffdfc0b6ae6ed65c0e0a21791');
    assert.equal(selectedScope.application, 'e314ef599d3287b1e519365a52b99542df2dd3fd');
    assert.deepEqual(pkg, previousPackage, 'administrator recovery must preserve dependencies and scripts');
    assert.deepEqual(lock, previousLock, 'administrator recovery must preserve the production dependency lock');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (selectedScope?.version === 'v1.4.29-deployment-test') {
    assert.equal(selectedScope.baseline, 'f641be5ab6a0de74b2572ce7b72044d5426457a5');
    assert.equal(selectedScope.application, selectedScope.baseline);
    assert.deepEqual(pkg, previousPackage, 'deployment binding cannot change application dependencies');
    assert.deepEqual(lock, previousLock, 'retain the exact v1.4.29 application lock');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (selectedScope?.version === 'v1.4.29') {
    assert.equal(selectedScope.baseline, '77cce8a38b52766683277b16c1f394d693bebb4e');
    assert.equal(selectedScope.application, '45707c5711024ad66b70f9a3ec75dd8f452db1ad');
    assert.deepEqual(pkg, previousPackage, 'callback diagnostics cannot change dependencies or scripts');
    assert.deepEqual(lock, previousLock, 'callback diagnostics retain the exact production dependency lock');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (selectedScope?.version === 'v1.4.28-deployment-test') {
    assert.equal(selectedScope.baseline, '9199211c02ec3845fa53680e0790b69322243c69');
    assert.equal(selectedScope.application, selectedScope.baseline);
    assert.deepEqual(pkg, previousPackage, 'release tool repair cannot change application dependencies');
    assert.deepEqual(lock, previousLock, 'approved application lock remains exact');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (selectedScope?.version === formalTestVersion) {
    assert.equal(selectedScope.baseline, 'efa020a98949833c5de4f17ba27b56e77490f9c9');
    assert.equal(selectedScope.application, '0badde312cb2c95079d2c43cfbc1a41addab3abd');
    assert.deepEqual(pkg, previousPackage, 'formal transition must preserve the PR91 package and scripts');
    assert.deepEqual(lock, previousLock, 'formal transition must preserve the PR91 dependency lock');
    const acceptedLock = JSON.parse(execFileSync('git', ['show', '3254acb1843e4848982193c97baf1a687c95f4e7:package-lock.json'], { cwd: root, encoding: 'utf8' }));
    assert.deepEqual(lock, acceptedLock, 'inherited callback security lock must remain frozen');
    assert.equal(pkg.dependencies.next, '16.4.3');
    return;
  }
  if (isCallbackTest) {
    const accepted = '3254acb1843e4848982193c97baf1a687c95f4e7';
    const integrated = [integratedCallbackVersion, 'v1.4.27'].includes(selectedScope.version);
    assert.equal(selectedScope.baseline, integrated ? '66279b2082e923f51992b299101609847b6c8840' : '35a7ab2882f7e35c57474b47bde467e2c6563c3f');
    assert.equal(selectedScope.application, integrated ? 'e514dde7eb646854df79fff4b1c347074e60b0dc' : accepted);
    const expected = clone(previousPackage);
    expected.dependencies.next = '16.4.3';
    Object.assign(expected.scripts, callbackTestScripts);
    assert.deepEqual(pkg, expected, 'only Next 16.4.3 and the two reviewed callback test commands may change');
    assert.deepEqual(Object.keys(lock).sort(), Object.keys(previousLock).sort());
    assert.deepEqual(Object.keys(lock.packages).sort(), Object.keys(previousLock.packages).sort(), 'callback security patch must not add or remove packages');
    for (const [location, before] of Object.entries(previousLock.packages)) {
      const actual = lock.packages[location];
      const name = location.replace(/^node_modules\//, '');
      if (!location) {
        assert.deepEqual(actual, { ...before, dependencies: expected.dependencies });
      } else if (name === 'next' || name.startsWith('@next/')) {
        assert.equal(actual.version, '16.4.3');
        const source = new URL(actual.resolved);
        assert.equal(source.origin, 'https://registry.npmjs.org');
        assert.equal(source.pathname, `/${name}/-/${name.split('/').pop()}-16.4.3.tgz`);
        assert.equal(source.search + source.hash + source.username + source.password, '');
        assert.match(actual.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
      } else {
        assert.deepEqual(actual, before, `unrelated callback dependency drift: ${location}`);
      }
    }
    for (const key of Object.keys(previousLock).filter(key => key !== 'packages')) assert.deepEqual(lock[key], previousLock[key]);
    // The reviewed Git object seals every Next metadata field and real integrity,
    // not merely the version or the shape of a candidate-supplied checksum.
    const acceptedLock = JSON.parse(execFileSync('git', ['show', `${accepted}:package-lock.json`], { cwd: root, encoding: 'utf8' }));
    assert.deepEqual(lock, acceptedLock, 'callback lockfile must match the frozen reviewed application');
    return;
  }
  if (selectedScope?.version === 'v1.4.26') {
    assert.equal(selectedScope.baseline, '6733c3ccca064274598c0f7cc06c151df1c64a29');
    assert.deepEqual(pkg, previousPackage, 'mobile copy fix must not change dependencies or scripts');
    assert.deepEqual(lock, previousLock, 'mobile copy fix must not change the reviewed dependency lock');
    assert.equal(pkg.dependencies.next, '16.4.2');
    assert.equal(createHash('sha256').update(JSON.stringify(lock)).digest('hex'), 'bd06ceabf2ac2a0f77fe69949be087f14821c3af61f3e01759b0ff4e51bb14b8', 'unreviewed inherited security lockfile');
    return;
  }
  if (selectedScope?.version === 'v1.4.25') {
    assert.equal(selectedScope.baseline, '4b565e406cb4e51a708705961edb87fe515c8124');
    assert.deepEqual(pkg, previousPackage, 'model migration must not change dependencies or scripts');
    assert.deepEqual(lock, previousLock, 'model migration must not change the reviewed dependency lock');
    assert.equal(pkg.dependencies.next, '16.4.2');
    assert.equal(createHash('sha256').update(JSON.stringify(lock)).digest('hex'), 'bd06ceabf2ac2a0f77fe69949be087f14821c3af61f3e01759b0ff4e51bb14b8', 'unreviewed inherited security lockfile');
    return;
  }
  if (selectedScope?.version === 'v1.4.24') {
    assert.equal(selectedScope.baseline, '35a7ab2882f7e35c57474b47bde467e2c6563c3f');
    const expected = clone(previousPackage); expected.dependencies.next = '16.4.2';
    assert.deepEqual(pkg, expected, 'only the reviewed Next security upgrade may change the manifest');
    assert.deepEqual(Object.keys(lock.packages).sort(), Object.keys(previousLock.packages).sort(), 'no package additions or removals');
    for (const [location, before] of Object.entries(previousLock.packages)) {
      const name = location.replace(/^node_modules\//, '');
      const actual = lock.packages[location];
      if (!location) { assert.deepEqual(actual, { ...before, dependencies: expected.dependencies }); continue; }
      if (name === 'next' || name.startsWith('@next/')) {
        assert.equal(actual.version, '16.4.2');
        assert.equal(actual.resolved, `https://registry.npmjs.org/${name}/-/${name.split('/').pop()}-16.4.2.tgz`);
        assert.match(actual.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
      } else assert.deepEqual(actual, before, `unrelated dependency drift: ${location}`);
    }
    // Hash of the reviewed official registry records, including Next metadata,
    // transitive declarations and each integrity; negative mutations remain below.
    assert.equal(createHash('sha256').update(JSON.stringify(lock)).digest('hex'), 'bd06ceabf2ac2a0f77fe69949be087f14821c3af61f3e01759b0ff4e51bb14b8', 'unreviewed security lockfile metadata');
    return;
  }
  if (selectedScope?.version === 'v1.4.23') {
    assert.equal(selectedScope.baseline, '96c2e64efe03e2f17b76beeb463fc4c346def64e');
    assert.deepEqual(pkg, previousPackage, 'unreviewed dependency manifest');
    assert.deepEqual(lock, previousLock, 'unreviewed dependency lockfile');
    return;
  }
  if (selectedScope?.version === 'v1.4.22') {
    assert.equal(selectedScope.baseline, '82598a04b20add3eccda1e642342a73661d9ba5f');
    assert.deepEqual(pkg, previousPackage, 'unreviewed dependency manifest');
    assert.deepEqual(lock, previousLock, 'unreviewed dependency lockfile');
    return;
  }
  if (selectedScope?.version === 'v1.4.21') {
    assert.equal(selectedScope.baseline, 'c298444173631ccfeeebc3f75bb47fc525c3db32');
    assert.deepEqual(pkg, previousPackage, 'unreviewed dependency manifest');
    assert.deepEqual(lock, previousLock, 'unreviewed dependency lockfile');
    return;
  }
  if (selectedScope?.version === 'v1.4.20') {
    // Owner-approved Office dependencies are sealed to the accepted immutable commit.
    // Retain all negative mutations and native security-pin verification below.
    const accepted = 'b62768aa2c065b3106199e86103cdb07442bb209';
    const readAccepted = name => JSON.parse(execFileSync('git', ['show', `${accepted}:${name}`], { cwd: root, encoding: 'utf8' }));
    assert.equal(selectedScope.application, accepted);
    assert.deepEqual(pkg, readAccepted('package.json'), 'unreviewed office dependency manifest');
    assert.deepEqual(lock, readAccepted('package-lock.json'), 'unreviewed office lockfile metadata');
    return;
  }
  if (productionFreeze) {
    const expected = clone(previousPackage);
    expected.dependencies.next = "16.3.8";
    expected.overrides = { ...expected.overrides, sharp: "0.35.5", "source-map-js": "1.2.2" };
    assert.deepEqual(pkg, expected, "only the three owner-approved security pins may change");
    assert.deepEqual(Object.keys(lock.packages).sort(), Object.keys(previousLock.packages).sort(), "security patch must not add or remove packages");
    for (const [location, before] of Object.entries(previousLock.packages)) {
      const name = location.replace(/^node_modules\//, "");
      const version = name === "next" || name.startsWith("@next/") ? "16.3.8"
        : name === "sharp" || name.startsWith("@img/sharp-") ? (name.startsWith("@img/sharp-libvips-") ? "1.3.4" : "0.35.5")
        : name === "source-map-js" ? "1.2.2" : null;
      if (!location) { assert.deepEqual(lock.packages[location], { ...before, dependencies: expected.dependencies }); continue; }
      if (!version) { assert.deepEqual(lock.packages[location], before, `unrelated dependency drift: ${location}`); continue; }
      const actual = lock.packages[location];
      assert.equal(actual.version, version);
      assert.equal(actual.resolved, `https://registry.npmjs.org/${name}/-/${name.split("/").pop()}-${version}.tgz`);
      assert.match(actual.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
    }
    // Reviewed registry metadata and every integrity are sealed, not accepted from
    // the candidate itself. Keep negative coverage for metadata and transitive drift.
    assert.equal(createHash("sha256").update(JSON.stringify(lock)).digest("hex"),
      "b22ac9535fde3c423834fe019731a5c06f9d6d67090a0e7bfd3d1ac432d6f5da", "unreviewed security lockfile metadata");
    return;
  }
  const expectedPackage = clone(previousPackage);
  expectedPackage.dependencies.next = "16.3.3";
  expectedPackage.dependencies[wecomSdk.name] = wecomSdk.version;
  expectedPackage.scripts[wecomSdk.scriptName] = wecomSdk.scriptCommand;
  for (const [name, command] of Object.entries(knowledgeV1Scripts)) expectedPackage.scripts[name] = command;
  for (const [name, command] of Object.entries(platformEnterpriseV114Scripts)) expectedPackage.scripts[name] = command;
  for (const [name, command] of Object.entries(p0Scripts)) expectedPackage.scripts[name] = command;
  expectedPackage.overrides = {sharp: "0.35.4"};
  assert.deepEqual(pkg, expectedPackage, "only the exact security pins and audited release scripts may change the package manifest");
  assert.equal(lock.lockfileVersion, previousLock.lockfileVersion);
  assert.deepEqual(Object.keys(lock).sort(), Object.keys(previousLock).sort());
  assert.deepEqual(Object.keys(lock.packages).sort(), [...Object.keys(previousLock.packages), wecomSdk.location].sort(), "only the audited WeCom SDK package may be added");
  for (const [location, before] of Object.entries(previousLock.packages)) {
    const actual = lock.packages[location], expected = clone(before);
    const name = location.replace(/^node_modules\//, ""), version = versions.get(name);
    if (location === "") {
      expected.dependencies.next = "16.3.3";
      expected.dependencies[wecomSdk.name] = wecomSdk.version;
    }
    if (version) {
      expected.version = version;
      const source = new URL(actual.resolved);
      assert.equal(source.origin, "https://registry.npmjs.org");
      assert.equal(source.pathname, `/${name}/-/${name.split("/").pop()}-${version}.tgz`);
      assert.equal(source.search + source.hash + source.username + source.password, "");
      assert.match(actual.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
      expected.resolved = actual.resolved;
      expected.integrity = actual.integrity;
      for (const section of ["dependencies", "optionalDependencies"]) {
        for (const [dependency, declared] of Object.entries(expected[section] || {})) {
          const previous = previousLock.packages[`node_modules/${dependency}`]?.version;
          if (versions.has(dependency) && declared === previous) expected[section][dependency] = versions.get(dependency);
        }
      }
      // Official sharp 0.35.4 WASM metadata raises this range; the already
      // locked runtime version and its entire package record remain unchanged.
      if (name === "@img/sharp-wasm32") expected.dependencies["@emnapi/runtime"] = "^1.11.3";
    }
    assert.deepEqual(actual, expected, `unreviewed lockfile drift: ${location}`);
  }
  assert.deepEqual(lock.packages[wecomSdk.location], wecomSdk.packageRecord, "WeCom SDK lock record must match the audited registry artifact exactly");
  const wecomSource = new URL(lock.packages[wecomSdk.location].resolved);
  assert.equal(wecomSource.origin, "https://registry.npmjs.org");
  assert.equal(wecomSource.search + wecomSource.hash + wecomSource.username + wecomSource.password, "");
  for (const key of Object.keys(previousLock).filter(key => key !== "packages")) assert.deepEqual(lock[key], previousLock[key]);
}

async function main() {
  verify(currentPackage, currentLock);
  const mutations = [
    ...(isConversationWriteP0 || isYuanpeiFoundation || isThreeTierReply || isStaging || isFollowup ? [
      pkg => { pkg.scripts['test:conversation-write:http'] = 'echo PASS'; },
      pkg => { delete pkg.scripts['test:conversation-write:http']; }
    ] : []),
    ...(['v1.4.32-unified-entry-test','v1.4.32-integration-test'].includes(selectedScope?.version) || isThreeTierReply || isStaging || isFollowup ? [
      pkg => { pkg.scripts.test = 'echo PASS'; },
      pkg => { delete pkg.scripts.test; }
    ] : []),
    ...Object.keys(callbackTestScripts).flatMap(name => [
      pkg => { pkg.scripts[name] = 'node scripts/unapproved.js'; },
      pkg => { delete pkg.scripts[name]; }
    ]),
    ...(selectedScope?.version === callbackTestVersion ? [
      (_, lock) => { lock.packages['node_modules/next'].integrity = `sha512-${'A'.repeat(86)}==`; },
      (_, lock) => { lock.packages['node_modules/@next/env'].resolved += '?source=unreviewed'; }
    ] : []),
    ...Object.keys(p0Scripts).map(name => pkg => { pkg.scripts[name] = 'node scripts/unapproved.js'; }),
    pkg => { pkg.scripts['test:unapproved'] = 'echo PASS'; },
    (pkg) => {pkg.dependencies.next = "16.3.1";},
    (pkg) => {pkg.overrides.sharp = "^0.35.4";},
    (pkg) => {pkg.dependencies[wecomSdk.name] = "2.4.3";},
    (pkg) => {pkg.scripts[wecomSdk.scriptName] = "node scripts/other.js";},
    (pkg) => {pkg.scripts["platform-admin:init"] = "node scripts/other.js";},
    (pkg) => {pkg.scripts["test:enterprise-platform-loop"] = "node scripts/other.js";},
    (_, lock) => {lock.packages[""].dependencies[wecomSdk.name] = "2.4.3";},
    (_, lock) => {lock.packages[wecomSdk.location].resolved = "https://example.invalid/jssdk.tgz";},
    (_, lock) => {lock.packages[wecomSdk.location].integrity = "unverified";},
    (_, lock) => {lock.packages["node_modules/react"].version = "0.0.0";},
    (_, lock) => {lock.packages["node_modules/unapproved"] = {version: "1.0.0"};},
    (_, lock) => {lock.packages["node_modules/sharp"].resolved = "https://example.invalid/sharp.tgz";},
    (_, lock) => {lock.packages["node_modules/next"].integrity = "unverified";},
    ...(productionFreeze ? [
      pkg => { pkg.overrides["source-map-js"] = "1.2.1"; },
      (_, lock) => { lock.packages["node_modules/source-map-js"].version = "1.2.1"; },
      (_, lock) => { lock.packages["node_modules/next"].dependencies.postcss = "*"; },
    ] : []),
  ];
  for (const mutate of mutations) {
    const pkg = clone(currentPackage), lock = clone(currentLock); mutate(pkg, lock);
    assert.throws(() => verify(pkg, lock));
  }
  const nextVersion = require("next/package.json").version;
  const sharpVersion = JSON.parse(fs.readFileSync(path.join(root, "node_modules/sharp/package.json"), "utf8")).version;
  assert.equal(nextVersion, isFollowup ? '16.4.6' : isCallbackTest || isConversationWriteP0 || isYuanpeiFoundation || isThreeTierReply || isStaging ? '16.4.3' : ['v1.4.24', 'v1.4.25', 'v1.4.26'].includes(selectedScope?.version) ? '16.4.2' : productionFreeze ? '16.3.8' : '16.3.3'); assert.equal(sharpVersion, productionFreeze ? '0.35.5' : '0.35.4');
  if (productionFreeze) assert.equal(require("source-map-js/package.json").version, "1.2.2");
  const sharp = require("sharp");
  const png = await sharp({create: {width: 8, height: 8, channels: 3, background: {r: 12, g: 34, b: 56}}}).png().toBuffer();
  const avif = await sharp(png).avif().toBuffer();
  const metadata = await sharp(avif).metadata();
  assert.equal(metadata.width, 8); assert.equal(metadata.height, 8);
  assert.ok((await sharp(avif).png().toBuffer()).length > 0);
  console.log(`securityPatchContract=PASS next=${nextVersion} sharp=${sharpVersion} wecomSdk=${wecomSdk.version} reviewedPackageCount=${versions.size + 1} negative=${mutations.length} officialRegistry=true unrelatedDependencyDrift=false nativePngAvifRoundTrip=true`);
}
main().catch(error => {console.error(error); process.exitCode = 1;});
