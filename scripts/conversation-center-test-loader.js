const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

module.exports.loadConversationAnalysis = function loadConversationAnalysis() {
  const source = fs.readFileSync(path.join(process.cwd(), "lib/conversation-analysis.ts"), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", compiled)(require, module, module.exports);
  return module.exports;
};
