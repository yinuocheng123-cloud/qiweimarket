"""Offline real program dispatcher; only SDK, persistence and crypto boundary are doubles."""
import importlib.util
import json
import pathlib
import sys
import types

sys.dont_write_bytecode = True
repo, fixture_path, mode = sys.argv[1:]
source = pathlib.Path(repo) / "integrations/wecom-datazone/src"
sys.path.insert(0, str(source))
sdk = types.ModuleType("wwspecapisdk")
for name in ("ChatDataSDK", "WWToSpecHTTPReqDecoder", "WWToSpecHTTPRspConstructor"):
    setattr(sdk, name, type(name, (), {}))
sdk.WWToSpecRetryNotifyException = type("Retry", (Exception,), {})
for name in ("spec_gen_notify_id", "spec_log_error", "spec_log_info", "spec_make_internal_error_rsp_data"):
    setattr(sdk, name, lambda *args, **kwargs: None)
sys.modules["wwspecapisdk"] = sdk
spec = importlib.util.spec_from_file_location("local_probe_program", source / "program.py")
program = importlib.util.module_from_spec(spec)
spec.loader.exec_module(program)
fixtures = json.loads(pathlib.Path(fixture_path).read_text(encoding="utf-8"))
revision = "a" * 64
calls = []

class Decoder:
    def __init__(self, action="get_analysis"):
        self.action = action
    def get_data(self):
        return json.dumps({"input": {"action": self.action, "jobid": "synthetic-job", "member_userid": "synthetic-member", "external_userid": "synthetic-external", "knowledge_revision": revision}})
    def get_corpid(self):
        return "synthetic-corp"
    def get_agentid(self):
        return "synthetic-agent"

def consume(key, scope):
    assert key == "job:synthetic-job"
    assert scope == ["synthetic-corp", "synthetic-agent", "synthetic-member", "synthetic-external"]
    return "not-a-real-file", {"knowledge_revision": revision}

program.consume_event = consume
handler = program.RequestHandler.__new__(program.RequestHandler)
handler.ready_knowledge = lambda decoder, wanted: None
results = []
for name, analysis in [("three_tier", fixtures["newFormat"]), ("legacy", fixtures["legacy"]), ("no_refs", fixtures["noRefs"]), ("partial_failure", fixtures["partialFailure"])]:
    captured = []
    class Model:
        def get_ww_model_result(self, raw):
            assert json.loads(raw) == {"jobid": "synthetic-job"}
            calls.append(name)
            return json.dumps({"errcode": 0, "status": 1, "response_data": json.dumps(analysis, ensure_ascii=False)}, ensure_ascii=False)
    handler.sdk = lambda decoder: Model()
    handler.send_zone_response = captured.append
    try:
        handler.application_call(Decoder())
        assert len(captured) == 1
        results.append({"case": name, "wire": json.loads(captured[0])})
    except program.ContractError as exc:
        results.append({"case": name, "error": exc.code})
if mode == "candidate":
    try:
        handler.application_call(Decoder("sync_knowledge"))
        results.append({"case": "knowledge_action", "accepted": True})
    except program.ContractError as exc:
        results.append({"case": "knowledge_action", "error": exc.code})
print(json.dumps({"python": sys.version.split()[0], "mode": mode, "realFunctions": ["application_call", "get_analysis", "validate_analysis_result", "public_result"], "doubles": ["verified SDK identity envelope", "model RPC", "job persistence", "knowledge readiness", "response encryption boundary"], "externalCalls": 0, "modelDoubleCalls": len(calls), "results": results}, ensure_ascii=False))
