const test = require("node:test");
const assert = require("node:assert/strict");
const { loadConversationAnalysis } = require("./conversation-center-test-loader");
const { ConversationAnalysisService, deriveReplyStatus, privacyFilter, isPublicKnowledgeSafe, stableKey } = loadConversationAnalysis();

const service = new ConversationAnalysisService();
const at = "2026-10-05T02:00:00.000Z";
const message = (content, direction = "INBOUND", messageRef = content.slice(0, 8)) => ({ messageRef, senderType: direction === "INBOUND" ? "customer" : "staff", sentAt: at, direction, content });
const analyze = (content, type = "CUSTOMER_SINGLE", direction = "INBOUND") => service.analyze({ conversationType: type, messages: [message(content, direction)], customerName: "张先生", customerEnterprise: "优势文化" });

test("1 customer message waits for reply", () => assert.equal(deriveReplyStatus({ latestCustomerMessageAt: new Date(at), replyRequired: true, now: new Date("2026-10-05T02:20:00Z") }).status, "WAITING_REPLY"));
test("2 staff reply closes queue", () => assert.equal(deriveReplyStatus({ latestCustomerMessageAt: new Date(at), latestStaffReplyAt: new Date("2026-10-05T02:05:00Z"), replyRequired: true }).status, "REPLIED"));
test("3 reply becomes overdue", () => assert.equal(deriveReplyStatus({ latestCustomerMessageAt: new Date(at), replyRequired: true, now: new Date("2026-10-05T05:00:00Z") }).status, "OVERDUE"));
test("4 price objection classified", () => assert.match(analyze("你们报价太贵了，我们还在比较").objections[0], /太贵/));
test("5 delivery concern becomes memory", () => assert.equal(analyze("我们更在意交期稳定，担心延期").memoryCandidates[0].memoryType, "PREFERENCE"));
test("6 explicit need extracted", () => assert.match(analyze("我们需要一份樱桃木产品规格").needs[0], /需要/));
test("7 customer next-week commitment extracted", () => assert.match(analyze("我们下周会确认是否合作").commitments[0].taskTitle, /下周/));
test("8 staff tomorrow quote commitment extracted", () => assert.equal(analyze("我明天给您报价", "CUSTOMER_SINGLE", "OUTBOUND").commitments[0].assignee, "当前责任人"));
test("9 customer group question requires reply", () => assert.equal(analyze("群里想问怎么安排安装？", "CUSTOMER_GROUP").replyRequired, true));
test("10 group decision extracted", () => assert.match(analyze("大家决定就按第二版图纸", "CUSTOMER_GROUP").decisions[0], /决定/));
test("11 group task extracted", () => assert.match(analyze("设计师今天把图纸补一下", "CUSTOMER_GROUP", "INTERNAL").commitments[0].taskTitle, /图纸/));
test("12 group risk extracted", () => assert.match(analyze("排期延期有风险，可能来不及", "CUSTOMER_GROUP").risks[0], /风险/));
test("13 group opportunity extracted", () => assert.match(analyze("老板同意合作，下周准备签约", "CUSTOMER_GROUP").opportunities[0], /合作/));
test("14 internal group task extracted", () => assert.equal(analyze("财务今天再核一下价格", "INTERNAL_GROUP", "INTERNAL").commitments[0].assignee, "财务"));
test("15 assignee and due time extracted", () => { const task = analyze("设计师周五确认图纸", "INTERNAL_GROUP", "INTERNAL").commitments[0]; assert.equal(task.assignee, "设计师"); assert.ok(task.dueAt); });
test("16 SOP becomes knowledge candidate", () => assert.equal(analyze("标准流程是先复核图纸再报价", "INTERNAL_GROUP", "INTERNAL").knowledgeCandidates[0].candidateType, "PROCESS_SOP"));
test("17 private data removed from public knowledge", () => { const result = privacyFilter("张先生手机号 13800138000，微信 wx:zhang123，报价 8888元", ["张先生"]); assert.equal(result.content.includes("13800138000"), false); assert.equal(result.content.includes("zhang123"), false); assert.equal(result.content.includes("8888"), false); });
test("18 duplicate knowledge has stable key", () => assert.equal(stableKey("  标准 流程 "), stableKey("标准 流程")));
test("19 group analysis never creates customer memory", () => assert.equal(analyze("客户更在意交期", "CUSTOMER_GROUP").memoryCandidates.length, 0));
test("20 outbound-only message does not require reply", () => assert.equal(analyze("我明天给您报价", "CUSTOMER_SINGLE", "OUTBOUND").replyRequired, false));
test("21 analysis output is bounded", () => { const result = service.analyze({ conversationType: "CUSTOMER_SINGLE", messages: Array.from({ length: 20 }, (_, i) => message(`我们需要样品 ${i}`, "INBOUND", `m${i}`)) }); assert.ok(result.needs.length <= 10); });
test("22 analysis fingerprint changes with effective content", () => assert.notEqual(analyze("需要样品").fingerprint, analyze("需要报价").fingerprint));
test("23 outbound latest is REPLIED even when analyzer says no reply required", () => assert.equal(deriveReplyStatus({ latestCustomerMessageAt: new Date(at), latestStaffReplyAt: new Date("2026-10-05T02:05:00Z"), replyRequired: false }).status, "REPLIED"));
test("24 several inbound messages remain waiting", () => assert.equal(deriveReplyStatus({ latestCustomerMessageAt: new Date("2026-10-05T02:10:00Z"), latestStaffReplyAt: new Date("2026-10-05T01:00:00Z"), replyRequired: true, now: new Date("2026-10-05T02:20:00Z") }).status, "WAITING_REPLY"));
test("25 cross-day customer message becomes overdue", () => assert.equal(deriveReplyStatus({ latestCustomerMessageAt: new Date(at), replyRequired: true, now: new Date("2026-10-06T03:00:00Z") }).status, "OVERDUE"));
test("26 new inbound after a staff reply waits again", () => assert.equal(deriveReplyStatus({ latestCustomerMessageAt: new Date("2026-10-05T03:00:00Z"), latestStaffReplyAt: new Date("2026-10-05T02:05:00Z"), replyRequired: true, now: new Date("2026-10-05T03:10:00Z") }).status, "WAITING_REPLY"));
test("27 no customer message requires no reply", () => assert.equal(deriveReplyStatus({ latestStaffReplyAt: new Date(at), replyRequired: false }).status, "NO_REPLY_REQUIRED"));
test("28 adversarial privacy corpus is redacted or blocked", () => {
  const corpus = [
    "邮箱 sales.private@example.com", "地址：杭州市西湖区文三路88号", "身份证 330106199001011234",
    "银行卡号 6222020202020202020", "合同编号：HT-2026-009并约定保密", "个人背景：已婚有两个孩子",
    "token: very-private-token", "客户今年利润下滑且现金流紧张", "张先生微信 wx:private001，报价 8888元"
  ];
  for (const text of corpus) {
    const filtered = privacyFilter(text, ["张先生"]);
    assert.equal(filtered.content.includes("example.com"), false);
    assert.equal(filtered.content.includes("6222020202020202020"), false);
    assert.equal(isPublicKnowledgeSafe(text, ["张先生"]), false);
  }
});
test("29 customer memory never becomes public knowledge candidate", () => assert.equal(analyze("客户需要樱桃木产品规格，预算已内部确认").knowledgeCandidates.length, 0));
test("30 generic internal SOP remains eligible after privacy gate", () => assert.equal(analyze("标准流程是先复核图纸再安排生产", "INTERNAL_GROUP", "INTERNAL").knowledgeCandidates[0].privacyChecked, true));
