const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),path=require('node:path');
const {loadTypescriptModule}=require('./typescript-module-loader');
class DataZoneError extends Error {constructor(code){super(code);this.code=code;}}
const knowledge=loadTypescriptModule(path.resolve(__dirname,'../lib/wecom/datazone-knowledge.ts'),{
 '@/lib/prisma':{prisma:{}},'@/lib/knowledge/knowledge-mvp':{knowledgeMvpEnabled:()=>true},
 '@/lib/wecom/datazone-client':{DataZoneError},'@/lib/wecom/provider-client':{}
});
const text='企业已审核资料：交付前需要完成技术规格确认。\n正式交付时间以审核后的订单为准，不得虚构承诺。';
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const row={id:'source-a',enterpriseId:'tenant-a',name:'审核后的交付说明',type:'document',normalizedText:text,contentHash:hash(text),updatedAt:new Date('2026-11-12T00:00:00Z')};
const ref={source_id:row.id,content_hash:row.contentHash,excerpt:'交付前需要完成技术规格确认。'};
test('each citation is resolved from an exact current tenant document and excerpt',()=>{
 const result=knowledge.resolveDataZoneCitations([row],[ref],'tenant-a');assert.equal(result[0].name,row.name);assert.equal(result[0].contentHash,row.contentHash);
 for(const [sources,refs,tenant] of [[[row],[ref],'tenant-b'],[[row],[{...ref,content_hash:'b'.repeat(64)}],'tenant-a'],[[row],[{...ref,excerpt:'不存在的交付时间，不可据此承诺。'}],'tenant-a'],[[{...row,normalizedText:'篡改内容'}],[ref],'tenant-a']])assert.throws(()=>knowledge.resolveDataZoneCitations(sources,refs,tenant),/SOURCE_INVALID/);
});
test('every retrieval paragraph carries source and content hash, including long Unicode documents',()=>{
 const long={...row,normalizedText:'😀'.repeat(801)+'\n独立段落内容，用于验证知识出处可追溯。'};long.contentHash=hash(long.normalizedText);
 const bytes=knowledge.knowledgeDocument({revision:'a'.repeat(64),rows:[long]});assert.equal(bytes.readUInt32LE(),0x04034b50);
 const raw=bytes.toString('utf8');assert.equal(raw.split('[source:source-a;sha256:'+long.contentHash+']').length-1,4);assert.equal(raw.split('😀').length-1,801);assert.ok(raw.includes('独立段落内容'));
});
