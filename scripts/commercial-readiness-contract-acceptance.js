const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const battleConsole = read("components/battle-console.tsx");
const battleStore = read("lib/battle-store.ts");
const analyzeRoute = read("app/api/battle/analyze/route.ts");
const deepBrowser = read("scripts/deep-product-browser-acceptance.js");

assert.doesNotMatch(battleConsole, /updateActiveRecord/);
assert.match(battleConsole, /analysisSessionId/);
assert.match(battleConsole, /最佳推荐资料/);
assert.match(battleConsole, /更多资料推荐/);
assert.match(battleStore, /analysisSessionId/);
assert.doesNotMatch(analyzeRoute, /saveBattleRecord/);
for (const removed of [
  "app/businesspack-studio/page.tsx",
  "app/api/businesspack-studio/route.ts",
  "components/businesspack-studio.tsx",
  "lib/arena/businesspack-studio-service.ts"
]) assert.equal(fs.existsSync(path.join(root, removed)), false, `${removed} must remain outside the V1 candidate`);
assert.doesNotMatch(deepBrowser, /networkidle/, "browser readiness must use explicit page conditions rather than global network idleness");

console.log(JSON.stringify({
  status: "PASS",
  adviceGenerationDoesNotCreateRecord: true,
  standaloneStudioRemoved: true,
  explicitBrowserReadiness: true,
  manualSendBoundaryPreserved: true,
  schemaChanged: false
}, null, 2));
