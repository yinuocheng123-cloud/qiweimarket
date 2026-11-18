"""Actual program dispatcher/storage with synthetic provider/model/envelope only.
Run against source OR installed image. Never contacts Tencent.
"""
import sys
import copy
import json
import time
import types
import tempfile
import pathlib
import hashlib
import base64
import io
import zipfile

source, fixtures = sys.argv[1:3]
sys.path.insert(0, source)
sdk_module = types.ModuleType("wwspecapisdk")
for name in ("ChatDataSDK", "WWToSpecHTTPReqDecoder", "WWToSpecHTTPRspConstructor", "spec_gen_notify_id", "spec_log_error", "spec_log_info", "spec_make_internal_error_rsp_data"):
    setattr(sdk_module, name, lambda *args: None)
sdk_module.WWToSpecRetryNotifyException = type("Retry", (Exception,), {})
sys.modules["wwspecapisdk"] = sdk_module
import program as p
from core import PILOT_CONTRACT

samples = json.loads(pathlib.Path(fixtures).read_text(encoding="utf-8"))
document = base64.b64decode(samples["knowledge_docx"])
with zipfile.ZipFile(io.BytesIO(document)) as archive:
    xml = archive.read("word/document.xml").decode()
for row in samples["rows"]:
    assert row["normalizedText"] in xml
    assert row["id"] in xml and row["contentHash"] in xml
    assert hashlib.sha256(row["normalizedText"].encode()).hexdigest() == row["contentHash"]
revision = samples["revision"]


class Decoder:
    def __init__(self, value, corp="synthetic-corp", agent="synthetic-agent", ability=None):
        self.value, self.corp, self.agent = value, corp, agent
        self.ability = ability or ("marketclaw_knowledge_sync_v1" if value["action"] == "sync_knowledge" else "marketclaw_smart_reply_result_v1")
    def get_data(self): return json.dumps({"input": self.value})
    def get_corpid(self): return self.corp
    def get_agentid(self): return self.agent
    def get_ability_id(self): return self.ability
    def get_notify_id(self): return "synthetic-notify"


class Provider:
    def __init__(self): self.docs, self.jobs, self.model, self.calls = [], {}, None, []
    def knowledge_base_create(self, raw):
        assert json.loads(raw)["doc_list"][0]["file_media_id"] == "synthetic-upload"
        self.docs = [{"docid": "synthetic-doc", "status": 2}]
        return json.dumps(dict(errcode=0, kb_id="synthetic-kb", doc_list=self.docs))
    def knowledge_base_detail(self, raw):
        assert json.loads(raw)["kb_id"] == "synthetic-kb"
        return json.dumps(dict(errcode=0, doc_list=self.docs))
    def create_ww_model_task(self, raw):
        request = json.loads(raw)
        assert request["kb_id"] == "synthetic-kb"
        if samples.get("panelReplay"):
            replay = samples["panelReplay"]
            ids = [item["msgid"] for item in request["msg_list"]]
            assert [replay["customerMessages"][msgid] for msgid in ids] == ["A 型有哑光的吗？我想先看看小样"]
        self.calls.append(request)
        job = "synthetic-job-" + str(len(self.calls))
        self.jobs[job] = self.model
        return json.dumps(dict(errcode=0, jobid=job))
    def get_ww_model_result(self, raw):
        return json.dumps(dict(errcode=0, status=1, response_data=self.jobs[json.loads(raw)["jobid"]]))

    def sync_msg(self, raw):
        assert json.loads(raw)["token"] == "synthetic-notification"
        def message(msgid, contact):
            return dict(msgid=msgid, msgtype=1, send_time=1,
                        sender=dict(type=2, id=contact), receiver_list=[dict(type=1, id="synthetic-member")],
                        service_encrypt_info=dict(encrypted_secret_key="synthetic-only", public_key_ver=1))
        return json.dumps(dict(errcode=0, has_more=0, msg_list=[
            message("synthetic-message", "synthetic-contact"),
            message("foreign-message", "other-contact"),
        ]))


provider = Provider()
handler = object.__new__(p.RequestHandler)
handler.sdk = lambda _: provider
captured = []
handler.send_zone_response = captured.append
checks, wires = [], {}


def call(value, **identity):
    captured.clear()
    handler.application_call(Decoder(value, **identity))
    return json.loads(captured[-1])["output"]


def rejects(value, code, **identity):
    try: call(value, **identity)
    except p.ContractError as error: assert error.code == code, (error.code, code)
    else: raise AssertionError("Expected " + code)
    checks.append(code)


with tempfile.TemporaryDirectory(prefix="marketclaw-pilot-") as directory:
    p.EVENT_DIR = str(pathlib.Path(directory) / "events")
    sync = dict(action="sync_knowledge", knowledge_revision=revision, empty=False)
    assert call(sync)["status"] == "KNOWLEDGE_UPLOAD_REQUIRED"
    assert call(dict(sync, file_media_id="synthetic-upload"))["status"] == "KNOWLEDGE_PENDING"
    provider.docs[0]["status"] = 0
    assert call(sync)["status"] == "KNOWLEDGE_READY"
    checks.append("sync_knowledge_upload_pending_ready")
    rejects(sync, "KNOWLEDGE_SCOPE_FORBIDDEN", ability="wrong-ability")
    scope = ["synthetic-corp", "synthetic-agent", "synthetic-member", "synthetic-contact"]
    common = dict(member_userid=scope[2], external_userid=scope[3], knowledge_revision=revision)
    panel_replay = samples.get("panelReplay")
    if panel_replay:
        p.store_event("synthetic-notify", dict(timestamp=int(time.time()), token="synthetic-notification"), scope[:2])
        prepared = call(dict(common, action="prepare_current_conversation"))
        assert [item["msgid"] for item in prepared["messages"]] == ["synthetic-message"]
    else:
        p.store_event("grant", dict(timestamp=int(time.time()), msgids=["synthetic-message"]), scope)
    start = dict(common, action="start_analysis", operation_id="synthetic-operation", model_ability_id="synthetic-model", knowledge_base_id="synthetic-kb", messages=[dict(msgid="synthetic-message", secret_key="synthetic-only")])
    rejects(dict(start, contract_version="unknown"), "PROTOCOL_MISMATCH")
    rejects(start, "KNOWLEDGE_NOT_READY", corp="other-corp")
    rejects(start, "KNOWLEDGE_NOT_READY", agent="other-agent")
    rejects(dict(start, knowledge_revision="b" * 64), "KNOWLEDGE_NOT_READY")
    if panel_replay:
        rejects(dict(start, messages=[dict(msgid="foreign-message", secret_key="synthetic-only")]), "MESSAGE_SCOPE_FORBIDDEN")
    for name, version, model in (("legacy", None, samples["legacy"]), ("pilot", PILOT_CONTRACT, samples["newFormat"]), ("pilot_old_output", PILOT_CONTRACT, samples["legacy"])):
        if name == "pilot" and PILOT_CONTRACT == "three-strategy-v4":
            # Simulate the private model field returned from the authorized
            # messages, while preserving the recorded public report verbatim.
            model = dict(model, matte_sample_model=panel_replay["model"] if panel_replay else None)
        provider.model = model
        request = dict(start, operation_id=name)
        if version:
            request["contract_version"] = version
            request["source_documents"] = [dict(source_id=row["id"], content_hash=row["contentHash"], text=row["normalizedText"]) for row in samples["rows"]]
        job = call(request)["jobid"]
        assert call(request)["jobid"] == job
        get = dict(common, action="get_analysis", jobid=job)
        if version: get["contract_version"] = version
        if name == "pilot_old_output": rejects(get, "PROTOCOL_MISMATCH")
        else:
            wires[name] = call(get)
            checks.append(name + "_start_get_idempotent")
            if name == "pilot":
                rejects(get, "KNOWLEDGE_NOT_READY", corp="other-corp")
                for field, forged in (("source_id", "not-provided"), ("content_hash", "0"*64), ("excerpt", samples["rows"][0]["normalizedText"])):
                    mutated = copy.deepcopy(model)
                    mutated["reply_options"][0]["source_refs"][0][field] = forged
                    provider.jobs[job] = mutated
                    output = call(get)
                    assert [o["status"] for o in output["analysis"]["reply_options"]] == ["failed","ready","ready"]
                    assert "excerpt" not in json.dumps(output)
                    checks.append("private_guard_" + field)
                mutated = copy.deepcopy(model)
                mutated["reply_options"][0]["text"] = samples["rows"][0]["normalizedText"]
                provider.jobs[job] = mutated
                assert call(get)["analysis"]["reply_options"][0]["text"] == ""
                checks.append("private_raw_copy_rejected")
                provider.jobs[job] = model
        rejects(dict(get, contract_version="legacy-v1" if version else PILOT_CONTRACT), "PROTOCOL_MISMATCH")
        rejects(dict(get, external_userid="other-contact"), "EVENT_TOKEN_NOT_FOUND_OR_EXPIRED")
    assert wires["legacy"]["analysis"] == samples["legacy"]
    if not panel_replay:
        assert wires["pilot"]["analysis"]["reply_options"] == samples["newFormat"]["reply_options"]
    assert "matte_sample_model" not in wires["pilot"]["analysis"]
    assert len(provider.calls) == 3
    assert all("source_documents" not in request for request in provider.calls)
    assert "excerpt" not in json.dumps(wires["pilot"])
    for row in samples["rows"]:
        assert row["normalizedText"] not in json.dumps(wires["pilot"], ensure_ascii=False)
print(json.dumps(dict(synthetic=True, externalCalls=0, checks=checks, wires=wires, doubles=["verified SDK envelope", "provider upload/import/model", "response encryption"], real=["DOCX serializer input", "sync_knowledge dispatcher and persistent revision", "scope/grant/task guards", "version routing", "output validator"]), ensure_ascii=False))
