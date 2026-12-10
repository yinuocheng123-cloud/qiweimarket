const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const root = path.resolve(__dirname, "..");
function load(file, overrides = {}) {
  delete require.cache[require.resolve("./typescript-module-loader")];
  return require("./typescript-module-loader").loadTypescriptModule(path.join(root, file), overrides);
}
const core = load("lib/wecom/debug-mode-diagnostic.ts");
const { isSameOriginRequest } = load("lib/auth/same-origin-request.ts");
const pilot = { enterpriseId: "test-enterprise", userId: "test-user", suiteId: "test-suite", corpId: "test-corp", agentId: "test-agent", wecomUserId: "test-employee" };
const record = { ...core.DEBUG_PROGRAM_RECORD, programId: "progSYNTHETIC",
  scopeSha256: createHash("sha256").update(JSON.stringify([pilot.suiteId, pilot.corpId, pilot.agentId])).digest("hex") };
const safeFields = ["API_ERRCODE", "API_ERRMSG_SAFE", "DEBUG_MODE_LABEL", "DEBUG_MODE_STATUS", "PROGRAM_ID_SOURCE", "QUERY_TIME"];
const sensitive = "SYNTHETIC_SECRET_MUST_NOT_ESCAPE";
function request(options = {}) {
  return new Request("https://diagnostic.invalid/api/admin/wecom-debug-mode", {
    method: "POST", headers: { origin: "https://diagnostic.invalid", host: "diagnostic.invalid" }, ...options
  });
}
function fixture(overrides = {}, source = record) {
  const calls = { token: 0, query: 0, binding: 0 };
  const deps = {
    authenticate: async () => ({ role: "platform_admin" }),
    sameOrigin: isSameOriginRequest,
    configuration: () => ({ pilot: JSON.stringify([pilot]), suiteId: pilot.suiteId }),
    bindingMatches: async () => { calls.binding++; return true; },
    getToken: async id => { calls.token++; assert.equal(id, pilot.corpId); return sensitive; },
    fetcher: async (url, init) => {
      calls.query++;
      assert.equal(new URL(url).pathname, "/cgi-bin/chatdata/check_debug_mode");
      assert.equal(new URL(url).searchParams.get("access_token"), sensitive);
      assert.equal(init.method, "POST");
      assert.equal(init.redirect, "error");
      assert.equal(init.cache, "no-store");
      assert.deepEqual(JSON.parse(init.body), { program_id: record.programId });
      assert.ok(init.signal instanceof AbortSignal);
      return Response.json({ errcode: 0, debug_mode_status: 1 });
    },
    ...overrides
  };
  return { check: core.createDebugModeCheck(deps, source), calls };
}
async function result(response, expectedStatus) {
  assert.equal(response.status, expectedStatus);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const value = await response.json();
  assert.deepEqual(Object.keys(value).sort(), safeFields);
  assert.ok(!JSON.stringify(value).includes(sensitive));
  assert.ok(!JSON.stringify(value).includes("access_token"));
  assert.ok(Number.isFinite(Date.parse(value.QUERY_TIME)));
  return value;
}
test("rejects non-platform administrators before binding, token or API", async () => {
  const f = fixture({ authenticate: async () => { throw new Error(sensitive); } });
  assert.equal((await result(await f.check(request()), 403)).API_ERRMSG_SAFE, "PLATFORM_ADMIN_REQUIRED");
  assert.deepEqual(f.calls, { token: 0, query: 0, binding: 0 });
});
test("rejects absent and cross-origin headers", async () => {
  for (const headers of [{}, { origin: "https://other.invalid", host: "diagnostic.invalid" }]) {
    const f = fixture(); await result(await f.check(request({ headers })), 403);
    assert.equal(f.calls.token + f.calls.query + f.calls.binding, 0);
  }
});
test("only POST, no caller body or query parameters", async () => {
  const f = fixture();
  await result(await f.check(request({ method: "GET" })), 405);
  await result(await f.check(request({ body: JSON.stringify({ corpId: "attacker", programId: "attacker", token: sensitive }) })), 400);
  const q = new Request(request().url + "?program_id=attacker", request());
  await result(await f.check(q), 400);
  assert.equal(f.calls.token + f.calls.query + f.calls.binding, 0);
});
test("strict single pilot rejects missing, malformed, extra fields and multiple grants", async () => {
  for (const raw of [undefined, "invalid", "null", "[]", JSON.stringify([pilot,pilot]), JSON.stringify({...pilot, extra:"x"}), JSON.stringify({...pilot,userId:" "})]) {
    const f = fixture({ configuration: () => ({ pilot: raw, suiteId: pilot.suiteId }) });
    await result(await f.check(request()), 403);
    assert.equal(f.calls.token + f.calls.query + f.calls.binding, 0);
  }
});
test("rejects mismatched corp, suite and agent without acquiring tokens", async () => {
  for (const field of ["corpId","suiteId","agentId"]) {
    const f = fixture({ configuration: () => ({ pilot: JSON.stringify({...pilot,[field]:"other"}), suiteId: pilot.suiteId }) });
    await result(await f.check(request()),403); assert.equal(f.calls.token+f.calls.query,0);
  }
});
test("missing trusted ProgramID stops before token", async () => {
  for (const source of [null, {...record,programId:""}]) {
    const f=fixture({},source);
    assert.equal((await result(await f.check(request()),503)).API_ERRMSG_SAFE,"PROGRAM_RECORD_MISSING");
    assert.equal(f.calls.token+f.calls.query,0);
  }
});
test("invalid provenance or Suite configuration fails closed", async () => {
  const f=fixture({}, {...record,sourceSha256:"invalid"});
  await result(await f.check(request()),403);
  const g=fixture({configuration:()=>({pilot:JSON.stringify(pilot),suiteId:"wrong-suite"})});
  await result(await g.check(request()),403);
  assert.equal(f.calls.token+g.calls.token,0);
});
test("employee/authorization mismatch and database error stop without token", async () => {
  for(const bindingMatches of [async()=>false,async()=>{throw new Error(sensitive);}]) {
    const f=fixture({bindingMatches}); const r=await f.check(request());
    assert.ok([403,503].includes(r.status)); await result(r,r.status);
    assert.equal(f.calls.token+f.calls.query,0);
  }
});
test("token failure is safe and consumed once, without Tencent query", async () => {
  let count=0;
  const f=fixture({getToken:async()=>{count++;throw new Error(sensitive);}});
  for(let i=0;i<2;i++) assert.equal((await result(await f.check(request()),502)).API_ERRMSG_SAFE,"TOKEN_ACQUISITION_FAILED");
  assert.equal(count,1); assert.equal(f.calls.query,0);
});
test("status 1 CLOSED; concurrent/repeated requests reuse one token and one API result", async () => {
  const f=fixture(); const replies=await Promise.all([f.check(request()),f.check(request()),f.check(request())]);
  for(const r of replies) assert.equal((await result(r,200)).DEBUG_MODE_STATUS,"CLOSED");
  assert.equal(f.calls.token,1); assert.equal(f.calls.query,1);
});
test("status 2 OPEN", async () => {
  const f=fixture({fetcher:async()=>Response.json({errcode:0,debug_mode_status:2})});
  assert.equal((await result(await f.check(request()),200)).DEBUG_MODE_STATUS,"OPEN");
});
test("invalid statuses and nonzero errcodes cannot be misclassified", async () => {
  for(const debug_mode_status of [undefined,null,0,3,"1","2",true,{}]) {
    const f=fixture({fetcher:async()=>Response.json({errcode:0,debug_mode_status})});
    assert.equal((await result(await f.check(request()),200)).DEBUG_MODE_STATUS,"UNVERIFIED");
  }
  const f=fixture({fetcher:async()=>Response.json({errcode:40014,debug_mode_status:2,errmsg:sensitive})});
  const r=await result(await f.check(request()),502);
  assert.equal(r.DEBUG_MODE_STATUS,"UNVERIFIED");assert.equal(r.API_ERRCODE,40014);
});
test("HTTP, malformed JSON, invalid errcode and thrown URL errors never leak", async () => {
  for(const fetcher of [
    async()=>new Response(sensitive,{status:500}),
    async()=>new Response(sensitive),
    async()=>Response.json({errcode:"0",errmsg:sensitive}),
    async()=>Response.json([sensitive]),
    async()=>{throw new Error("https://invalid/?access_token="+sensitive);}
  ]) {
    const f=fixture({fetcher});const r=await result(await f.check(request()),502);
    assert.equal(r.DEBUG_MODE_STATUS,"UNVERIFIED");
  }
});
test("Tencent query aborts at ten seconds without retry or credential leakage", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  let entered; const ready=new Promise(resolve=>entered=resolve);
  let count=0;
  const f=fixture({fetcher:async(_url,init)=>{count++; entered();return new Promise((_resolve,reject)=>{
    init.signal.addEventListener("abort",()=>reject(new Error(sensitive)),{once:true});
  });}});
  const pending=f.check(request()); await ready;
  t.mock.timers.tick(9999);assert.equal(count,1);
  t.mock.timers.tick(1);
  assert.equal((await result(await pending,502)).API_ERRMSG_SAFE,"TENCENT_TIMEOUT");
  assert.equal(count,1);
});
test("route uses real guards and exact read-only authorization/binding checks", async () => {
  const saved={pilot:process.env.WECOM_DATAZONE_PILOT_JSON,suite:process.env.WECOM_SUITE_ID};
  process.env.WECOM_DATAZONE_PILOT_JSON=JSON.stringify(pilot);process.env.WECOM_SUITE_ID=pilot.suiteId;
  const valid={corpId:pilot.corpId,wecomUserId:pilot.wecomUserId,
    user:{enabled:true,role:"sales",identity:{enabled:true}},
    authorization:{suiteId:pilot.suiteId,corpId:pilot.corpId,enterpriseId:pilot.enterpriseId,agentId:pilot.agentId,
      authorizationStatus:"active",cancelledAt:null,enterprise:{enterpriseStatus:"active"}}};
  let rows=[valid], authCalls=0, queryOptions, captured;
  const forbidden=new Proxy({}, {get(){throw new Error("Database write or unrelated read attempted");}});
  try {
    const route=load("app/api/admin/wecom-debug-mode/route.ts",{
      "@/lib/auth-mode":{requirePlatformAdminIdentity:async()=>{authCalls++;}},
      "@/lib/auth/same-origin-request":{isSameOriginRequest},
      "@/lib/prisma":{prisma:new Proxy({wecomEmployeeBinding:{findMany:async options=>{queryOptions=options;return rows;}}},{get(t,k){return k in t?t[k]:forbidden;}})},
      "@/lib/wecom/provider-client":{getCorpAccessToken:async()=>sensitive},
      "@/lib/wecom/debug-mode-diagnostic":{createDebugModeCheck:deps=>{captured=deps;return core.createDebugModeCheck(deps,record);}}
    });
    assert.deepEqual(Object.keys(route).sort(),["POST","dynamic","runtime"]);
    assert.equal(await captured.bindingMatches(pilot),true);
    assert.deepEqual(queryOptions.where,{suiteId:pilot.suiteId,enterpriseId:pilot.enterpriseId,userId:pilot.userId});
    assert.equal(queryOptions.take,2);
    for(const mutate of [
      r=>{r.corpId="other";},r=>{r.wecomUserId="other";},r=>{r.user.enabled=false;},
      r=>{r.user.role="admin";},r=>{r.user.identity.enabled=false;},
      r=>{r.authorization.suiteId="other";},r=>{r.authorization.corpId="other";},
      r=>{r.authorization.agentId="other";},r=>{r.authorization.enterpriseId="other";},
      r=>{r.authorization.authorizationStatus="inactive";},
      r=>{r.authorization.cancelledAt=new Date();},r=>{r.authorization.enterprise.enterpriseStatus="disabled";}
    ]){const r=structuredClone(valid);mutate(r);rows=[r];assert.equal(await captured.bindingMatches(pilot),false);}
    for(const r of [[],[valid,valid]]){rows=r;assert.equal(await captured.bindingMatches(pilot),false);}
    rows=[];await result(await route.POST(request()),403);assert.equal(authCalls,1);
  }finally{
    for(const [key,value] of [["WECOM_DATAZONE_PILOT_JSON",saved.pilot],["WECOM_SUITE_ID",saved.suite]]) {
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }
  }
});
test("temporary UI, page and API preserve navigation, no writes or debug state changes", () => {
  const helper=fs.readFileSync(path.join(root,"lib/wecom/debug-mode-diagnostic.ts"),"utf8");
  const route=fs.readFileSync(path.join(root,"app/api/admin/wecom-debug-mode/route.ts"),"utf8");
  const page=fs.readFileSync(path.join(root,"app/(diagnostic)/admin/wecom-debug-mode/page.tsx"),"utf8");
  const ui=fs.readFileSync(path.join(root,"components/admin/wecom-debug-mode-check.tsx"),"utf8");
  assert.match(page,/requirePlatformAdminIdentity/);
  assert.match(ui,/执行一次调试状态只读查询/);
  assert.match(ui,/disabled=\{pending \|\| finished\}/);
  assert.match(ui,/if \(started.current\) return/);
  assert.doesNotMatch(fs.readFileSync(path.join(root,"components/admin/admin-shell.tsx"),"utf8"),/wecom-debug-mode/);
  assert.doesNotMatch(helper+route,/(?:spec_)?open_debug_mode|close_debug_mode|prisma\.[\w.]+\.(?:create|update|delete|upsert|executeRaw)\s*\(/);
  assert.doesNotMatch(helper+route,/console\.|writeFile|process\.env\.[A-Z_]+\s*=/);
});
