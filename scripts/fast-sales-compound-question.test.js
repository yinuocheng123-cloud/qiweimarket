const test = require('node:test');
const assert = require('node:assert/strict');
const { loadTypescriptModule } = require('./typescript-module-loader');
const { safeReply, prepareFastSalesContract } = loadTypescriptModule(require('node:path').join(__dirname, '../lib/ai/fast-sales-runtime.ts'), { '@/lib/prisma': { prisma: {} } });
const context = { businessPackId: 'test-pack', customerId: 'test-customer' };
function prepared(question) {
  return prepareFastSalesContract({ facts: [], communication: question, intent: 'general', nextAction: '确认使用场景', replies: { short: '', standard: '', detailed: '' } });
}
test('first sentence may answer company question before the product question', () => {
  // Synthetic guard fixture, not enterprise knowledge or generated AI output.
  const reply = '原配精材提供实木材料配套服务。精配料会按后续工序需要配置尺寸，具体比较要看材料和规格。';
  assert.ok(safeReply(reply, 'standard', prepared('原配精材是做什么的？精配料和别的材料有什么区别？'), context));
});
test('product-first questions still require a relevant first answer', () => {
  const reply = '您好，很高兴为您服务。精配料会按工序需要配置尺寸。';
  assert.equal(safeReply(reply, 'standard', prepared('精配料是什么？原配精材是做什么的？'), context), null);
});
test('compound question does not relax unsupported promises or numeric facts', () => {
  const input = prepared('原配精材是做什么的？精配料和别的材料有什么区别？');
  assert.equal(safeReply('原配精材提供材料，保证三天交付。', 'standard', input, context), null);
  assert.equal(safeReply('原配精材的精配料价格是50元。', 'standard', input, context), null);
});

test('definition opening uses supplied tenant evidence instead of a product-name condition', () => {
 const p=prepared('云签盒是什么？');
 p.approvedFacts=[{sourceId:'tenant-b-faq',excerpt:'云签盒是用于文档签署的企业工具，提供签署记录查询。'}];
 assert.ok(safeReply('云签盒是用于文档签署的企业工具。可查询签署记录。','standard',p,context));
 assert.equal(safeReply('您好，很高兴为您服务。云签盒支持签署。','standard',p,context),null);
 assert.equal(safeReply('精配料先处理宽厚，供后续加工使用。','standard',p,context),null);
});
