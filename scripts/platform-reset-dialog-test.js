"use strict";
// Component-handler tests only; not a replacement for real browser acceptance.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { randomBytes } = require("node:crypto");
const source = fs.readFileSync(path.join(__dirname, "../app/platform/accounts/page.tsx"), "utf8");
const member = { id: "test-member", name: "验收专用", email: "test@acceptance.invalid", enabled: true, role: "sales", identity: { id: "test-identity" } };
const listing = { enterprises: [{ id: "isolated-tenant", name: "隔离验收", users: [member] }], platformAdministrators: [] };
const fieldsType = Symbol("TemporaryCredentialFields");
function harness() {
  let cursor = 0, tree, mode = "success", calls = 0, changed = false, shown = 0, focused = 0;
  const slots = [], effects = [], refSlots = [];
  const dialog = { open: false, showModal() { this.open = true; shown++; }, close() { this.open = false; }, querySelector() { return { focus() { focused++; } }; } };
  const react = {
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = value; }]; },
    useRef(initial) { const i = cursor++; if (!(i in slots)) { slots[i] = { current: initial }; refSlots.push(slots[i]); } return slots[i]; },
    useEffect(fn, deps) { const i = cursor++; const old = slots[i]; if (!old || deps.some((d, j) => d !== old.deps[j])) { effects.push(() => { old?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; }); } }
  };
  class Element { focus() {} }
  const context = { module: { exports: {} }, exports: {}, document: { activeElement: new Element() }, HTMLElement: Element,
    fetch: async (_url, options) => {
      if (!options?.method) return { ok: mode !== "reload-failure" || !changed, json: async () => listing };
      calls++;
      if (mode === "network") throw new Error("simulated transport failure");
      if (mode === "denied") return { ok: false, status: 403, json: async () => ({ error: "无权重置该测试账号" }) };
      if (mode === "invalid-json") return { ok: false, status: 502, json: async () => { throw new Error("invalid JSON"); } };
      const body = JSON.parse(options.body);
      assert.equal(body.enterpriseId, "isolated-tenant"); assert.equal(body.memberId, member.id);
      assert.equal(body.action, "reset_password"); assert.equal(body.temporaryCredential, body.confirmTemporaryCredential);
      changed = true; return { ok: true, json: async () => ({}) };
    }, require(name) {
      if (name === "react") return react;
      if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
      if (name.includes("platform-shell")) return { PlatformShell: Symbol("shell") };
      if (name.includes("temporary-credential-fields")) return { TemporaryCredentialFields: fieldsType };
      throw new Error(`Unexpected dependency: ${name}`);
    }
  };
  context.exports = context.module.exports;
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  function nodes(node = tree) { return !node || typeof node !== "object" ? [] : Array.isArray(node) ? node.flatMap(n => nodes(n ?? null)) : [node, ...nodes(node.props?.children ?? null)]; }
  function text(node) { return node == null || typeof node === "boolean" ? "" : typeof node !== "object" ? String(node) : Array.isArray(node) ? node.map(text).join("") : text(node.props?.children); }
  function render() { cursor = 0; tree = context.module.exports.default(); for (const n of nodes()) if (n.type === "dialog") n.props.ref.current = dialog; while (effects.length) effects.shift()(); }
  async function settle() { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)); render(); }
  function button(label) { const n = nodes().find(n => n.type === "button" && text(n) === label); assert.ok(n, label); return n; }
  function fill(password, confirmation = password) { const n = nodes().find(n => n.type === fieldsType && n.props.passwordLabel === "新密码"); assert.ok(n); n.props.onPasswordChange(password); n.props.onConfirmationChange(confirmation); render(); }
  async function submit() { const d = nodes().find(n => n.type === "dialog"); const form = nodes(d).find(n => n.type === "form"); form.props.onSubmit({ preventDefault() {} }); await settle(); }
  return { render, settle, button, fill, submit, mode(value) { mode = value; }, nodes, text: () => text(tree), calls: () => calls, dialog, shown: () => shown, focused: () => focused, refs: refSlots };
}
async function main() {
  const password = `Aa!${randomBytes(18).toString("hex")}`;
  for (const mode of ["success", "network", "denied", "invalid-json", "reload-failure"]) {
    const h = harness(); h.render(); await h.settle(); h.button("重置密码").props.onClick(); h.render();
    assert.equal(h.dialog.open, true); assert.equal(h.shown(), 1); assert.equal(h.focused(), 1);
    assert.equal(h.calls(), 0, "opening must not reset anything");
    h.fill(password, "mismatch"); await h.submit(); assert.equal(h.calls(), 0); assert.match(h.text(), /两次输入/);
    h.fill("short"); await h.submit(); assert.equal(h.calls(), 0); assert.match(h.text(), /12–512/);
    h.mode(mode); h.fill(password); await h.submit(); assert.equal(h.calls(), 1);
    if (mode === "success" || mode === "reload-failure") {
      assert.equal(h.dialog.open, false); assert.match(h.text(), /重置密码成功/);
      if (mode === "reload-failure") assert.match(h.text(), /勿重复重置/);
      h.button("重置密码").props.onClick(); h.render();
      const f = h.nodes().find(n => n.type === fieldsType && n.props.passwordLabel);
      assert.equal(f.props.password, ""); assert.equal(f.props.confirmation, "");
    } else {
      assert.equal(h.dialog.open, true); assert.equal(h.button("确认重置").props.disabled, false);
      assert.match(h.text(), mode === "network" ? /结果尚未确认/ : mode === "denied" ? /无权重置/ : /HTTP 502/);
    }
    assert.equal(h.text().includes(password), false, "no visible plaintext");
    h.button("取消").props.onClick(); h.render(); assert.equal(h.dialog.open, false); assert.equal(h.calls(), 1);
  }
  assert.doesNotMatch(source.slice(source.indexOf("async function submitReset"), source.indexOf("async function rescueRequest")), /window\.confirm/);
  console.log(JSON.stringify({ status: "PASS_COMPONENT_HANDLERS", scenarios: 5, openingWithoutWrite: "PASS", manualValidation: "PASS", successAndFailureFeedback: "PASS", credentialClear: "PASS", browserAcceptance: "NOT_RUN" }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
