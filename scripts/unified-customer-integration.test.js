const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const {execFileSync}=require('node:child_process');
const scope=require('./wecom-p0-release-scope');
const profile=scope.profileForVersion('v1.4.32-integration-test');
const accepted=['faa72efabc76e2ea485be3a00cd697a730373c6b','5b2b1b842acc71e41ead8e7b62ecf28c60611475'];
const git=args=>execFileSync('git',args,{encoding:'utf8'}).trim();
test('both accepted parents are retained and the historical integration preserves their exact runtime',()=>{
 for(const sha of accepted){git(['merge-base','--is-ancestor',sha,'HEAD']);const files=git(['diff','--name-only',profile.baseline,sha,'--','app','components','lib','package.json','package-lock.json']).split(/\r?\n/).filter(Boolean);for(const file of files)assert.equal(git(['rev-parse',profile.application+':'+file]),git(['rev-parse',sha+':'+file]),file);}
 assert.equal(git(['diff','--name-only',profile.baseline,profile.application,'--','prisma','lib/auth','lib/auth-mode.ts','lib/wecom','proxy.ts','integrations/wecom-datazone','package-lock.json','deployment']), '');
});
test('independent exact integration scope rejects missing extra duplicate and wrong baseline',()=>{
 scope.assertScope(profile.files,profile.version,profile.baseline);
 for(const files of [profile.files.slice(1),[...profile.files,'prisma/schema.prisma'],[...profile.files,profile.files[0]]])assert.throws(()=>scope.assertScope(files,profile.version,profile.baseline));
 assert.throws(()=>scope.assertScope(profile.files,profile.version,'0'.repeat(40)));
 for(const version of ['v1.4.31-deployment-test','v1.4.32-unified-entry-test'])assert.throws(()=>scope.assertScope(profile.files,version,profile.baseline));
 assert.equal(scope.profileForVersion('v1.4.31-deployment-test').files.length,16);
 assert.equal(scope.profileForVersion('v1.4.32-unified-entry-test').files.length,42);
});
test('integration retains dirty tree ancestry and runtime freeze rejection',()=>{
 const runner=(dirty='',changed='',missing='')=>(cmd,args)=>{if(args[0]==='merge-base'){assert.ok(!args.includes(missing)||!missing,'missing accepted ancestor');return '';}if(args.join(' ')==='diff --name-only HEAD')return dirty;if(args.includes('--'))return changed;return profile.files.join('\n');};
 assert.equal(scope.verifyCommittedCandidate(runner(),profile.version).applicationCommit,profile.application);
 assert.throws(()=>scope.verifyCommittedCandidate(runner('app/page.tsx'),profile.version));
 assert.throws(()=>scope.verifyCommittedCandidate(runner('','lib/auth-mode.ts'),profile.version));
 for(const sha of [profile.baseline,profile.application])assert.throws(()=>scope.verifyCommittedCandidate(runner('','',sha),profile.version));
});
test('one combined gate retains actual image and Compose verification plus both modules',()=>{
 const workflow=fs.readFileSync('.github/workflows/v1-release-gate.yml','utf8');
 for(const token of ['v1.4.32-integration-test','scripts/customer-reports-acceptance.js','scripts/wecom-unified-entry.test.js','docker build --build-arg','up -d --no-build app caddy','npm run test:auth-mode','127.0.0.1:55449:5432','CREATE DATABASE customer_operations_v1'])assert.ok(workflow.includes(token),token);
 assert.equal((workflow.match(/run: docker build /g)||[]).length,1);
});
