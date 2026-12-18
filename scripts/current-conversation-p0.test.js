const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const service = read("lib/sales/current-conversation-reply.ts");
const client = read("lib/sales/wecom-context-client.ts");
const panel = read("components/smart-reply-panel.tsx");
const route = read("app/api/sales/current-conversation-reply/route.ts");
const sendRoute = read("app/api/sales/current-conversation-reply/send/route.ts");
const schema = read("prisma/schema.prisma");
const adapter = read("integrations/wecom-datazone/src/core.py");

test("current customer is verified exactly before analysis", () => {
  assert.match(service, /enterpriseId: actor\.enterpriseId, customerId: customer\.id/);
  assert.match(service, /wecomExternalUserId: input\.externalUserId/);
  assert.match(service, /getVerifiedExternalContact\(binding\.corpId, binding\.wecomUserId, input\.externalUserId\)/);
});

test("price, objection and consideration intents are model output fields", () => {
  assert.match(read("lib/wecom/datazone-client.ts"), /intent_label: 40, judgment: 160/);
  assert.match(read("lib/wecom/datazone-client.ts"), /"recommended_reply" in analysis.*"reply_options" in analysis/);
});

test("consecutive inbound messages are bounded and outbound messages are rejected", () => {
  assert.match(adapter, /EXTERNAL_CONTACT = 2/);
  assert.match(adapter, /sender\.get\("type"\) == EXTERNAL_CONTACT/);
  assert.match(adapter, /selected\[-MAX_CURRENT_MESSAGES:\]/);
});

test("same or older message reuses scoped cached result without another model task", () => {
  assert.match(service, /!handled\.has\(item\.msgid\)/);
  assert.match(service, /item\.send_time \* 1000 >= latest\.messageSentAt\.getTime\(\)/);
  assert.match(service, /publish\(latest\.id, latest\.messageId, parseStored/);
});

test("customer switching cannot cross-read another customer's result", () => {
  assert.match(schema, /conversationScope\s+String\?/);
  assert.match(schema, /@@unique\(\[enterpriseId, customerId, conversationScope, messageId\], map: "WecomSmartReplyResult_scope_message_key"\)/);
  assert.match(service, /actor\.userId.*binding\.suiteId.*binding\.corpId.*binding\.wecomUserId.*input\.externalUserId/);
});

test("tenant and member permissions are server-side", () => {
  assert.match(service, /enterpriseId: actor\.enterpriseId, userId: actor\.userId/);
  assert.match(route, /requireApplicationIdentity/);
});

test("DataZone 48002 fails closed", () => {
  assert.match(read("lib/wecom/datazone-client.ts"), /48002.*BLOCKED_DATAZONE_PERMISSION/);
});

test("AI failure remains retryable and does not send", () => {
  assert.match(service, /safeDataZoneError/);
  assert.doesNotMatch(service, /sendChatMessage/);
});

test("reply is editable and duplicate regeneration is rejected", () => {
  assert.match(panel, /onReplyChange/);
  assert.match(service, /input\.regenerate.*REGENERATE_UNAVAILABLE/);
});

test("three reply levels remain available in WeCom and reuse existing selection logic", () => {
  assert.match(panel, /useState<ReplyMode>\("standard"\)/);
  assert.match(panel, /if \(result\?\.analysisSessionId\) setReplyMode\("standard"\)/);
  assert.match(panel, /const nextReply = result\?\.customerReply\[nextMode\]/);
  assert.match(panel, /if \(nextReply !== undefined\) onReplyChange\(nextReply, "selection"\)/);
  assert.match(panel, /aria-label=\{mode === "wecom" \? "回复策略" : "回复详细程度"\}/);
  assert.doesNotMatch(panel, /mode === "manual" \? <div className=\{styles.replyModeTabs\}/);
  for (const label of ["简短", "标准", "详细"]) assert.ok(panel.includes(`label: "${label}"`));
});

test("actual reply component selects distinct values and blocks duplicate DataZone variants", () => {
  const Module = require("node:module");
  const ts = require("typescript");
  const React = require("react");
  const file = path.join(root, "components/smart-reply-panel.tsx");
  const compiled = ts.transpileModule(panel, { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const mod = new Module(file, module);
  mod.filename = file; mod.paths = Module._nodeModulePaths(root);
  mod.require = request => request === "react" ? { ...React, useState: initial => [initial, () => {}], useRef: () => ({ current: null }), useEffect: () => {} } : request.endsWith(".module.css") ? {} : require(request);
  mod._compile(compiled, file);
  const changes = [];
  const props = { status: "ready", mode: "wecom", manualMessage: "", reply: "标准内容", result: { analysisSessionId: "isolated-component-test", customerReply: { short: "简短内容", standard: "标准内容", detailed: "详细内容" }, analysis: {} }, materials: [], busy: false, onReplyChange: value => changes.push(value) };
  function nodes(node) { return Array.isArray(node) ? node.flatMap(nodes) : node && typeof node === "object" && node.props ? [node, ...nodes(node.props.children)] : []; }
  const distinct = nodes(mod.exports.SmartReplyPanel(props));
  const buttons = nodes(distinct.find(node => node.props["aria-label"] === "回复策略")).filter(node => node.type === "button");
  assert.equal(buttons.length, 3);
  assert.deepEqual(buttons.map(node => node.props["aria-pressed"]), [false, true, false]);
  for (const button of buttons) { assert.equal(button.props.disabled, false); button.props.onClick(); }
  assert.deepEqual(changes, ["简短内容", "标准内容", "详细内容"]);
  const single = nodes(mod.exports.SmartReplyPanel({ ...props, result: { ...props.result, customerReply: { short: "一条建议", standard: "一条建议", detailed: "一条建议" } } }));
  const unavailable = nodes(single.find(node => node.props["aria-label"] === "回复策略")).filter(node => node.type === "button");
  assert.deepEqual(unavailable.map(node => node.props.disabled), [true, false, true]);
  unavailable[0].props.onClick(); unavailable[2].props.onClick();
  assert.equal(changes.length, 3);
  assert.equal(single.find(node => node.props.id === "reply-level-status").props.children, "当前三档回复不完整，请等待重新生成。");
});

test("safe copy is the only WeCom reply action", () => {
  assert.match(panel, /复制回复/);
  assert.match(panel, /系统不会自动发送/);
  assert.match(panel, /mode === "wecom" \? onConfirmSend : onCopy/);
  assert.doesNotMatch(panel, /useEffect\([^)]*onConfirmSend\(\)/s);
});

test("native send capability is not registered and server send route is closed", () => {
  assert.doesNotMatch(client, /sendChatMessage/);
  assert.match(client, /jsApiList: \["getContext", "getCurExternalContact"\]/);
  assert.match(sendRoute, /SAFE_COPY_ONLY/);
});

test("manual failure retains reply; DataZone failure explains knowledge block without claiming no message", () => {
  assert.match(panel, /已保留现有回复/);
  assert.match(panel, /尚未收到有效会话通知/);
});

test("manual input is explicit and never populated from DataZone content", () => {
  assert.match(panel, /value=\{manualMessage\}/);
  assert.match(panel, /输入或粘贴客户原话/);
  assert.match(panel, /可补充已核实的进度和客户最新要求，未知状态请注明/);
  assert.match(panel, /不自动记入跟进/);
  assert.doesNotMatch(read("components/wecom-sales-workspace.tsx"), /setManualMessage\((?:result|normalized)\./);
});

test("message plaintext and decrypted keys are not persisted", () => {
  assert.doesNotMatch(schema, /secretKey|messageText|replyText/);
  assert.match(schema, /replyHash\s+String/);
});

test("corp-specific configuration forbids global key and knowledge fallback", () => {
  const zoneClient = read("lib/wecom/datazone-client.ts");
  assert.match(zoneClient, /WECOM_DATAZONE_CORPS_JSON/);
  assert.doesNotMatch(zoneClient, /WECOM_DATAZONE_PRIVATE_KEYS_JSON|WECOM_DATAZONE_PRIVATE_KEY\?\./);
  assert.match(service, /ensureDataZoneKnowledge\(actor\.enterpriseId, binding\.corpId, signal\)/);
  assert.match(service, /knowledge_base_id: knowledge\.kbId/);
  assert.match(service, /assertKnowledgeCurrent\(actor\.enterpriseId, knowledge\.revision\)/);
});

test("mobile reply copy only confirms success after a browser API succeeds", async () => {
  const ts = require("typescript");
  const Module = require("node:module");
  const file = path.join(root, "lib/browser-clipboard.ts");
  const output = ts.transpileModule(read("lib/browser-clipboard.ts"), {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText;
  const mod = new Module(file, module);
  mod.filename = file;
  mod._compile(output, file);

  const saved = new Map(["document", "navigator", "HTMLElement", "HTMLTextAreaElement", "HTMLInputElement"].map(name => [name, Object.getOwnPropertyDescriptor(global, name)]));
  let commandWorks = true;
  let browserWrites = 0;
  let legacyAttempts = 0;
  let apiWorks = true;
  try {
    for (const name of ["HTMLElement", "HTMLTextAreaElement", "HTMLInputElement"]) {
      Object.defineProperty(global, name, { configurable: true, value: class {} });
    }
    Object.defineProperty(global, "document", {
      configurable: true,
      value: {
        activeElement: null,
        body: { appendChild: () => {} },
        createElement: () => ({
          style: {}, value: "", readOnly: false, setAttribute() {}, focus() {},
          select() {}, setSelectionRange() {}, remove() {}
        }),
        execCommand: command => { assert.equal(command, "copy"); legacyAttempts++; return commandWorks; }
      }
    });
    Object.defineProperty(global, "navigator", {
      configurable: true,
      value: { clipboard: { writeText: async () => {
        browserWrites++;
        if (!apiWorks) throw new Error("not allowed");
      } } }
    });

    assert.equal(await mod.exports.copyTextWithFallback("第一次"), true);
    assert.equal(await mod.exports.copyTextWithFallback("第二次"), true);
    assert.equal(legacyAttempts, 2, "each tap must trigger another real copy");
    assert.equal(browserWrites, 0, "successful selection copy needs no asynchronous fallback");

    commandWorks = false;
    assert.equal(await mod.exports.copyTextWithFallback("企业微信兜底"), true);
    assert.equal(browserWrites, 1, "Clipboard API runs when selection copy fails");

    apiWorks = false;
    assert.equal(await mod.exports.copyTextWithFallback("失败"), false);
    assert.equal(await mod.exports.copyTextWithFallback(""), false);
  } finally {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(global, name, descriptor);
      else delete global[name];
    }
  }

  assert.match(panel, /copyFeedback\.result === "success" \? "已复制"/);
  assert.match(panel, /复制失败，请长按上方回复文字手动复制/);
  assert.match(panel, /role="status" aria-live="polite"/);
  assert.match(panel, /window\.setTimeout\(\(\) =>/);
  assert.match(panel, /onClick=\{\(\) => void handleCopy\(\)\}/);
  assert.match(read("components/wecom-sales-workspace.tsx"), /return copied/);
});

// Run the new reply-contract risks under the existing mandatory P0 test entry.
require("./three-tier-current-reply.test.js");
