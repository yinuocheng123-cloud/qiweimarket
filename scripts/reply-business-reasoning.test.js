// Offline replay only: no provider, credentials or network.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {loadTypescriptModule}=require('./typescript-module-loader');
const fast=loadTypescriptModule(path.resolve('lib/ai/fast-sales-runtime.ts'),{'@/lib/prisma':{prisma:{}}});
const metadata=loadTypescriptModule(path.resolve('lib/internal-metadata-guard.ts'));
const run=require('../docs/acceptance/2026-10-16-reply-final-three-real-ark.json').runs[0];
const context={businessPackId:'offline',customerId:''};
function prepare(i){return fast.prepareFastSalesContract({facts:[],communication:run.results[i].question,intent:'general',nextAction:'核实',replies:run.modelCalls[i].replies,approvedFacts:run.modelCalls[i].evidence,unconfirmedDelivery:i===1});}
test('recorded conditional delivery replies are usable with order context; original question is unchanged',()=>{
 const p=prepare(1),before=JSON.stringify(p);
 for(const mode of ['short','standard','detailed']) assert.ok(fast.safeReply(p.replyDrafts[mode],mode,p,context),mode);
 assert.equal(JSON.stringify(p),before);
});
test('certification replies permit future coordination and reject unsupported absence',()=>{
 const p=prepare(2);
 for(const mode of ['short','detailed']) assert.ok(fast.safeReply(p.replyDrafts[mode],mode,p,context),mode);
 assert.equal(fast.replyQualityFailure(p.replyDrafts.standard,'standard',p),'UNSUPPORTED_ABSENCE');
 assert.equal(fast.safeReply(p.replyDrafts.standard,'standard',p,context),null);
 assert.ok(fast.safeReply('认证情况还需要核实，我帮您联系负责的同事，确认后再回复您。','standard',p,context));
});
test('contextual inference still rejects guaranteed or asserted delivery and unsupported price',()=>{
 const p=prepare(1);
 for(const reply of ['保证三天交货。','肯定三天交付。','三天能否交货需要核实。三天交货。','价格是999999元。']) assert.equal(fast.safeReply(reply,'standard',p,context),null,reply);
 p.primaryQuestion='三天可以见过吗？';
 assert.equal(fast.safeReply(p.replyDrafts.short,'short',p,context),null);
});
test('service willingness allowed; completed arrangements and unapproved onsite service blocked',()=>{
 const p=prepare(2);
 for(const reply of ['认证尚需核实，我帮您联系负责的同事。','认证尚需核实，我们尽快安排人员确认。','认证尚需核实，这件事我先帮您核实，确认后我尽快回复您。']) assert.ok(fast.safeReply(reply,'standard',p,context),reply);
 assert.equal(fast.replyQualityFailure('已经安排人员对接。','standard',p),'UNCONFIRMED_COMPLETED_ACTION');
 assert.equal(fast.replyQualityFailure('我们会安排上门服务。','standard',p),'UNCONFIRMED_SERVICE');
 assert.equal(fast.replyQualityFailure('目前没有已经安排的人员。','standard',p),null);
 assert.equal(fast.replyQualityFailure('是否已经安排人员，需要先核实。','standard',p),null);
 assert.equal(fast.replyQualityFailure('目前不会安排上门服务。','standard',p),null);
 assert.equal(fast.replyQualityFailure('是否可以安排上门服务，需要先核实。','standard',p),null);
});
test('as soon as possible is service intent, not a fabricated calendar deadline',()=>{
 assert.match(metadata.sanitizeCustomerReplyCommitments('确认后我尽快回复您。'),/尽快/);
 assert.doesNotMatch(metadata.sanitizeCustomerReplyCommitments('明天下午前回复您。'),/明天/);
});
