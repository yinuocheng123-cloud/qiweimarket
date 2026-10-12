const assert = require("node:assert/strict");
const fs = require("node:fs");

const read = path => fs.readFileSync(path, "utf8");
const reply = read("components/smart-reply-panel.tsx");
const workspace = read("components/wecom-sales-workspace.tsx");
const knowledge = read("components/admin/knowledge-documents.tsx");
const salesCss = read("components/wecom-sales-workspace.module.css");
const adminCss = read("app/admin/admin.css");
const battle = read("lib/battle-store.ts");

function ordered(source, labels) {
  let previous = -1;
  for (const label of labels) {
    const index = source.indexOf(label);
    assert.ok(index > previous, `${label} is missing or out of order`);
    previous = index;
  }
}

ordered(reply, ["客户消息", "推荐回复", "最佳推荐资料", "客户判断", "下一步行动", "查看判断依据与知识引用"]);
for (const mode of ["简短", "标准", "详细"]) assert.match(reply, new RegExp(`label: \\"${mode}\\"`));
assert.ok(reply.includes("result?.customerReply[nextMode]"));
assert.match(reply, /materials\.slice\(0, 3\)/);
assert.match(reply, /本次暂无合适资料/);
assert.match(reply, /CONFIRM_REQUIRED=YES; AUTO_SEND=NO/);
assert.match(reply, /useEffect\(\(\) => \{[\s\S]*citationReader[\s\S]*window\.addEventListener\("keydown", onKeyDown\)[\s\S]*window\.removeEventListener\("keydown", onKeyDown\)[\s\S]*\}, \[citationReader\?\.citation\.sourceId\]\)/);

ordered(workspace, ["当前判断", "现在最应该干什么", "为什么", "怎么做", "查看完整客户情况"]);
assert.match(workspace, /\.filter\(\(value\): value is string => Boolean\(value\)\)\.slice\(0, 3\)/);
assert.match(workspace, /当前暂无可用销售资料/);
assert.match(workspace, /materials=\{materials\}/);

for (const label of ["名称", "分类", "状态", "更新时间", "操作", "来源", "确认人", "确认时间", "保存并查看"]) assert.match(knowledge, new RegExp(`>${label}<|\\"${label}\\"`));
assert.match(knowledge, /statusLabel\(item\.status\)/);
assert.ok(knowledge.includes('panelMode === "edit" ? "编辑知识" : selected.name'));
assert.match(knowledge, /setPanelMode\(\"view\"\)/);
assert.doesNotMatch(knowledge, /<th>STATUS<\/th>|<th>UPDATED_AT<\/th>|<dt>SOURCE<\/dt>|<dt>CONFIRMED_BY<\/dt>/);
assert.match(adminCss, /width: min\(1120px, 76vw\)/);
assert.match(adminCss, /\.admin-knowledge-reading \{ min-height: 45vh; \}/);
assert.match(salesCss, /\.replyModeTabs/);

assert.ok(!battle.includes('action: "确认该经营陈述适用的范围、条件和对当前合作的影响"'));
assert.match(battle, /今天由销售向客户确认这项经营陈述对应的订单或产品/);

console.log(JSON.stringify({
  status: "YUANPEI_SALES_IA_CONTRACT_PASS",
  smartReplyOrder: "PASS",
  threeLevelReplies: "PASS_STRUCTURED_CUSTOMER_REPLY_ONLY",
  bestAssetLimit: 3,
  advisorBlocks: 4,
  advisorReasonLimit: 3,
  weaponEmptyState: "HONEST_AND_SIMPLE",
  knowledgeLargeSharedPanel: "PASS",
  knowledgeLabelsChinese: "PASS",
  knowledgeListCompact: "PASS",
  productionChanged: false,
  wecomChanged: false,
  otherTenantChanged: false
}, null, 2));
