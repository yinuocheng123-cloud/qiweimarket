// Runs the real app parser and reply component against local Zone replay output.
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const harness = fs.readFileSync(path.join(__dirname, "datazone-pilot-integration.cjs"), "utf8");
const setup = harness.slice(0, harness.indexOf("const previous="));
const panel = harness.slice(harness.indexOf("let cursor=0;"), harness.indexOf("const rendered=[];"));
const replay = new Module("datazone-sample-replay");
replay.filename = __filename;
replay.paths = module.paths;
replay._compile(setup + String.raw`
const [phase, programPath] = process.argv.slice(2);
const directory = path.join(repo, "docs/acceptance/2026-11-18-datazone-sample-replay");
const response = JSON.parse(fs.readFileSync(path.join(directory, "wecom-debug-response.json"), "utf8"));
const normalizedText = "测试款 A 型护墙板可选哑光和半哑光。企业可提供对应表面效果的小样。";
const contentHash = sha(normalizedText);
assert.equal(contentHash, response.reply_options[0].source_refs[0].content_hash);
const row = {id:"demo-panel-a",enterpriseId:"synthetic_enterprise",normalizedText,contentHash};
const normal = structuredClone(response);
normal.reply_options[1].text = "可以先看看哑光小样，对比实际表面效果，再判断这款是不是您想要的。";
normal.reply_options[2].text = "如果您想先看哑光小样，我先核实怎么获取，确认后再告诉您。";
normal.next_action = "先核实哑光小样的获取方式";
const cases = {reported: response, normal};
if (phase === "prepare") {
  fs.writeFileSync(path.join(directory,"replay-cases.json"), JSON.stringify({
    cases, documents:[{source_id:row.id,content_hash:contentHash,text:normalizedText}]
  }, null, 2) + "\n");
  process.exit(0);
}
const replayRows = {};
const scopedInputs = {};
let wires;
if (phase === "scoped") {
  const datedRow = {...row, name:"护墙板调试资料", type:"test", updatedAt:new Date("2026-11-18T00:00:00Z")};
  const pickup = JSON.parse(fs.readFileSync(path.join(directory,"wecom-debug-pickup-response.json"),"utf8"));
  const method = "A 型哑光护墙板小样的领取点是企业展厅。";
  const methodRow = {...datedRow, id:"demo-panel-a-sample-method", name:"小样领取须知", normalizedText:method, contentHash:sha(method)};
  const confirmed = structuredClone(normal);
  confirmed.reply_options[2].text = "您可以到企业展厅领取A型哑光小样，我先帮您确认领取详情。";
  confirmed.reply_options[2].source_refs.push({source_id:methodRow.id,content_hash:methodRow.contentHash});
  confirmed.next_action = "与客户确认到企业展厅领取哑光小样的详情。";
  const replayCases = [
    ["reportedShipping", response, [datedRow]],
    ["reportedPickup", pickup, [datedRow]],
    ["confirmedMethod", confirmed, [datedRow, methodRow]],
  ];
  const temp = fs.mkdtempSync(path.join(require("node:os").tmpdir(),"marketclaw-scoped-sample-"));
  try {
    wires = Object.fromEntries(replayCases.map(([name, analysis, rows]) => {
      const message = "A 型有哑光的吗？我想先看看小样";
      const snapshot = {rows,revision:sha(JSON.stringify(rows))};
      const fixture = {
        ...snapshot, knowledge_docx:knowledge.knowledgeDocument(snapshot).toString("base64"),
        legacy:{intent_label:"需求确认",judgment:"客户希望先看看样品。",next_action:"请人工核实。",
          risk:"避免未经确认的承诺。",recommended_reply:"我明白您希望先看看样品，我们先核对现有资料，再由销售确认具体的下一步安排。"},
        newFormat:analysis, panelReplay:{model:"A",customerMessages:{"synthetic-message":message}},
      };
      const fixturePath = path.join(temp,"fixture.json");
      fs.writeFileSync(fixturePath,JSON.stringify(fixture));
      const probe = JSON.parse(cp.execFileSync(python,["-B",repo+"/scripts/datazone-pilot-probe.py",
        repo+"/integrations/wecom-datazone/src",fixturePath],{encoding:"utf8",env:{...process.env,PYTHONUTF8:"1"},timeout:30000}));
      assert.ok(probe.checks.includes("MESSAGE_SCOPE_FORBIDDEN"));
      scopedInputs[name] = analysis;
      replayRows[name] = rows;
      return [name, probe.wires.pilot];
    }));
  } finally {
    fs.rmSync(path.join(temp,"fixture.json"),{force:true});
    fs.rmdirSync(temp);
  }
} else {
  wires = JSON.parse(fs.readFileSync(programPath,"utf8").replace(/^\uFEFF/,""));
}
function renderSales(application) {
` + panel + String.raw`
  const displayed = Object.keys(application.customerReply).map((_, i) => {
    let tree = render();
    tree.filter(node => node.type === "button" && node.props["aria-pressed"] !== undefined)[i].props.onClick();
    tree = render();
    const draft = tree.find(node => node.props.id === "reply-draft");
    return {level:response.reply_options[i].level,text:draft.props.value,editable:!draft.props.disabled};
  });
  return {displayed, visibleNextAction:render().find(node => node.props["data-testid"] === "pilot-next-action")?.props.children ?? null};
}
const results = {};
for (const [name, wire] of Object.entries(wires)) {
  const app = publish(wire.analysis,replayRows[name] ?? [row]);
  const {displayed, visibleNextAction} = renderSales(app);
  const combined = displayed.map(item => item.text).join(" ");
  const checks = {
    threeTiers: displayed.length === 3 && displayed.every(item => item.text && item.editable),
    matteAndSample: /哑光/.test(combined) && /小样/.test(combined),
    unsupportedRemoved: !/划痕|视觉柔和|适合居家|低反光|各寄一份/.test(combined),
    actionCorrect: app.analysis.nextAction === "先核实哑光小样的获取方式",
    twoFields: Object.values(app.optionCitations).every(refs => refs.length && refs.every(ref => Object.keys(ref).sort().join(",") === "content_hash,source_id")),
  };
  if (phase !== "baseline") checks.actionVisible = visibleNextAction === app.analysis.nextAction;
  if (phase === "scoped") {
    checks.unsupportedRemoved = checks.unsupportedRemoved && !/寄送|寄一份|收件|自提|领取|光感柔和|契合空间/.test(combined);
    checks.thirdTierVerifiesMethod = displayed[2].text.includes("先核实哑光小样的获取方式");
    checks.summaryPreserved = app.analysis.intentLabel === scopedInputs[name].intent_label &&
      app.analysis.judgment === scopedInputs[name].judgment;
  }
  results[name] = {checks, displayed, intentLabel:app.analysis.intentLabel, judgment:app.analysis.judgment,
    nextAction:app.analysis.nextAction, visibleNextAction, pass:Object.values(checks).every(Boolean)};
}
const report = {phase, fixture:phase === "scoped" ? "Two reported debug payloads and one synthetic confirmed-method control; private conversation classifier simulated" : "user-provided Tencent debug JSON", results};
fs.writeFileSync(phase === "scoped" && programPath ? programPath : path.join(directory,phase+"-sales.json"),JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report));
if (phase === "scoped") assert.ok(Object.values(results).every(result => result.pass));
else {
  assert.equal(results.reported.pass,phase !== "baseline");
  assert.equal(results.normal.pass,true);
}
`, __filename);
