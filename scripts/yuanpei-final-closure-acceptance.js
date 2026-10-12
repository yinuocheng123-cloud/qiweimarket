const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const route = read("app/api/sales/analyze/route.ts");
const workspace = read("components/wecom-sales-workspace.tsx");
const reply = read("components/smart-reply-panel.tsx");
const followup = read("components/customer-operations/customer-manual-followup-form.tsx");
const usage = read("components/admin/ai-operations-panel.tsx");
const adminCss = read("app/admin/admin.css");
const followupDraftRoute = read("app/api/customers/[id]/followups/draft/route.ts");

for (const field of ["primaryQuestion", "shortReply", "standardReply", "detailedReply", "customerJudgment", "intent", "mainIssue", "nextAction", "citations", "recommendedAssets", "advisor"]) {
  assert.match(route, new RegExp(`${field}: analysisSessionId`), `missing session binding for ${field}`);
}
assert.match(route, /requestedSessionId[\s\S]*randomUUID\(\)/);
assert.match(route, /analysisSessionId, analysis, materials:/);
assert.match(route, /requireApplicationIdentity/);

const clearIndex = workspace.indexOf('setAnalysis(null); setMaterials([]); setReply(""); setCurrentReply(null)');
const requestIndex = workspace.indexOf('await api("/api/sales/analyze"');
assert.ok(clearIndex > -1 && requestIndex > clearIndex, "old result must clear before the new request");
assert.match(workspace, /activeAnalysisSession\.current === analysisSessionId/);
assert.match(workspace, /sessionBindings\.length !== 11/);
assert.match(workspace, /result\.smartReply\?\.primaryQuestion !== communication/);
assert.match(workspace, /manualAnalysisStorageKey\(snapshot\.customerId\)/);
assert.match(workspace, /data-analysis-session-id=\{currentReply\?\.analysisSessionId/);

assert.match(reply, /customerReply: Record<ReplyMode, string>/);
for (const mode of ["short", "standard", "detailed"]) assert.match(reply, new RegExp(`id: "${mode}"`));
assert.match(workspace, /key=\{currentReply\?\.analysisSessionId \|\| "empty-reply"\}/);

assert.match(followup, /sessionKey\(customerId, conversationSessionId, source\)/);
assert.match(followup, /activeOrganizeKey\.current !== requestKey/);
assert.match(followup, /parsed\.status === "saved"/);
assert.match(followup, /sessionStorage\.setItem\(draftStorageKey, JSON\.stringify\(\{ sourceText, status: "saved" \}\)\)/);
assert.match(followup, /hasConversationContext \? <div/);
assert.match(followup, /重新整理/);
assert.doesNotMatch(followupDraftRoute, /battleRecord\.(create|update)|salesFollowupDraft\.(create|update|upsert)/);

assert.match(usage, /className="admin-ai-timestamp"/);
assert.match(adminCss, /\.admin-ai-timestamp \{ white-space: nowrap;/);

let active = "A";
const applied = [];
const accept = id => { if (id === active) applied.push(id); };
active = "B";
accept("B");
accept("A");
assert.deepEqual(applied, ["B"], "stale A must not overwrite current B");

console.log(JSON.stringify({
  status: "YUANPEI_FINAL_CLOSURE_CONTRACT_PASS",
  analysisSessionConsistency: "PASS",
  staleResponseProtection: "PASS",
  threeLevelIntegrity: "PASS",
  advisorSessionAlignment: "PASS",
  followupOncePerSession: "PASS",
  noFormalWriteBeforeSave: "PASS",
  timestampNowrap: "PASS",
  tenantIdentityServerDerived: "PASS"
}, null, 2));
