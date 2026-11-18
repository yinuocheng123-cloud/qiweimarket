#!/usr/bin/env python3
import hashlib
import http.server
import json
import os
import socketserver
import time
import threading
import knowledge_copy

from core import (
    ContractError,
    MAX_SYNC_BATCH,
    build_model_request,
    parse_application_input,
    parse_conversation_event,
    prepare_current_messages,
    require_text,
    analysis_contract,
    source_documents,
    LEGACY_CONTRACT,
    validate_versioned_analysis_result,
)
from wwspecapisdk import (
    ChatDataSDK,
    WWToSpecHTTPReqDecoder,
    WWToSpecHTTPRspConstructor,
    WWToSpecRetryNotifyException,
    spec_gen_notify_id,
    spec_log_error,
    spec_log_info,
    spec_make_internal_error_rsp_data,
)


PORT = 8080
CALL_TYPE_APPLICATION = 1
CALL_TYPE_WECOM = 2
EVENT_DIR = "/mnt/data/marketclaw-events"
EVENT_TTL_SECONDS = 600
LOCKS = [threading.RLock() for _ in range(64)]


def scope_lock(scope):
    return LOCKS[int(hashlib.sha256(json.dumps(scope).encode()).hexdigest()[:8], 16) % len(LOCKS)]


def read_state(key, scope):
    try:
        with open(safe_event_path(key, scope), encoding="utf-8") as handle:
            return json.load(handle)
    except FileNotFoundError:
        return None
    except (OSError, ValueError):
        raise ContractError("STATE_UNAVAILABLE")


def safe_event_path(notify_id, scope):
    digest = hashlib.sha256(json.dumps([scope, notify_id], separators=(",", ":")).encode("utf-8")).hexdigest()
    return os.path.join(EVENT_DIR, digest + ".json")


def clean_expired_events(now=None):
    now = int(now or time.time())
    try:
        names = os.listdir(EVENT_DIR)
    except OSError:
        return
    for name in names:
        path = os.path.join(EVENT_DIR, name)
        try:
            if now - int(os.path.getmtime(path)) > EVENT_TTL_SECONDS:
                os.remove(path)
        except OSError:
            pass


def store_event(notify_id, event, scope):
    os.makedirs(EVENT_DIR, mode=0o700, exist_ok=True)
    clean_expired_events()
    path = safe_event_path(notify_id, scope)
    temporary = path + ".tmp"
    with open(temporary, "w", encoding="utf-8") as handle:
        json.dump(event, handle, ensure_ascii=True, separators=(",", ":"))
    os.chmod(temporary, 0o600)
    os.replace(temporary, path)


def consume_event(notify_id, scope):
    path = safe_event_path(notify_id, scope)
    try:
        with open(path, "r", encoding="utf-8") as handle:
            event = json.load(handle)
    except (OSError, ValueError):
        raise ContractError("EVENT_TOKEN_NOT_FOUND_OR_EXPIRED")
    age = int(time.time()) - int(event.get("timestamp") or 0)
    if age >= EVENT_TTL_SECONDS or age < -60:
        try:
            os.remove(path)
        except OSError:
            pass
        raise ContractError("EVENT_TOKEN_NOT_FOUND_OR_EXPIRED")
    return path, event


def public_result(value):
    return json.dumps({"output": value}, ensure_ascii=False, separators=(",", ":"))


class RequestHandler(http.server.BaseHTTPRequestHandler):
    server_version = "MarketClawDataZone/1"

    def log_message(self, _format, *_args):
        return

    def do_GET(self):
        if self.path != "/health":
            self.send_error(404)
            return
        body = b'{"status":"ok","service":"marketclaw-datazone-program"}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_zone_response(self, data):
        response = WWToSpecHTTPRspConstructor(data)
        body = response.get_encoded_body().encode("utf-8")
        self.send_response(200)
        for key, value in response.get_normal_header().items():
            self.send_header(key, value)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_retry_response(self, status):
        response = WWToSpecHTTPRspConstructor("")
        body = response.get_encoded_body().encode("utf-8")
        self.send_response(200)
        for key, value in response.get_retry_notify_header(status).items():
            self.send_header(key, value)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def sdk(self, decoder):
        sdk = ChatDataSDK(
            decoder.get_corpid(),
            decoder.get_agentid(),
            decoder.get_ability_id(),
            decoder.get_job_info(),
        )
        sdk.set_req_id(decoder.get_req_id())
        return sdk

    def event_scope(self, decoder):
        # Identity comes from the official verified SDK envelope, not input.
        return [require_text(decoder.get_corpid(), "INVALID_CORP_ID", 128),
                require_text(str(decoder.get_agentid()), "INVALID_AGENT_ID", 128)]

    def prepare_current_conversation(self, decoder, value):
        member_userid = require_text(value.get("member_userid"), "INVALID_MEMBER_USERID", 128)
        external_userid = require_text(value.get("external_userid"), "INVALID_EXTERNAL_USERID", 128)
        notify_id = require_text(decoder.get_notify_id(), "MISSING_NOTIFY_ID", 256)
        scope = self.event_scope(decoder)
        _, event = consume_event(notify_id, scope)
        conversation = scope + [member_userid, external_userid]
        # Persist only selected encrypted-key metadata inside the Zone. Bounded
        # calls resume at a saved cursor after timeouts/restarts, never export a
        # partial batch as an empty or latest conversation.
        with scope_lock(conversation):
            state_key = "scan:" + notify_id
            state = read_state(state_key, conversation) or {"cursor": "", "messages": [], "done": False, "seen": []}
            deadline = time.monotonic() + 8
            for _ in range(5):
                if state["done"] or time.monotonic() >= deadline:
                    break
                request = {"token": event["token"], "limit": MAX_SYNC_BATCH, "mode": 0}
                if state["cursor"]:
                    request["cursor"] = state["cursor"]
                response = json.loads(self.sdk(decoder).sync_msg(json.dumps(request, separators=(",", ":"))))
                if not isinstance(response, dict) or response.get("errcode") != 0:
                    raise ContractError("CHATDATA_SYNC_FAILED")
                if response.get("has_more") not in (0, 1):
                    raise ContractError("INVALID_MESSAGE_BATCH")
                cursor = response.get("next_cursor", "")
                if response["has_more"] and (not isinstance(cursor, str) or not cursor or cursor in state["seen"] or cursor == state["cursor"]):
                    raise ContractError("INVALID_MESSAGE_CURSOR")
                selected = prepare_current_messages({**response, "has_more": 0}, member_userid, external_userid)["messages"]
                merged = {item["msgid"]: item for item in state["messages"]}
                for item in selected:
                    if item["msgid"] in merged and merged[item["msgid"]] != item:
                        raise ContractError("CONFLICTING_MESSAGE_BATCH")
                    merged[item["msgid"]] = item
                state["messages"] = sorted(merged.values(), key=lambda item: (item["send_time"], item["msgid"]))[-30:]
                state["done"] = not response["has_more"]
                state["cursor"] = cursor
                state["seen"] = (state["seen"] + [cursor])[-1000:]
                store_event(state_key, state, conversation)
            if not state["done"]:
                return {"status": "SYNCING", "has_more": True}
            messages = state["messages"]
            # Authorize later start calls to this exact verified envelope and
            # conversation; grants are short lived and contain no raw chat.
            store_event("grant", {"timestamp": event["timestamp"], "msgids": [item["msgid"] for item in messages]}, conversation)
            result = {"status": "KEYS_REQUIRED" if messages else "NO_CURRENT_CONVERSATION_MESSAGES",
                      "message_count": len(messages), "messages": messages, "has_more": False,
                      "scope": "EXACT_SINGLE_CONVERSATION"}
        # One notification may cover several customers. Keep until original TTL,
        # including on an empty selection or a downstream model failure.
        spec_log_info("marketclaw prepare_current_conversation result_count=%s" % result["message_count"])
        return result

    def start_analysis(self, decoder, value):
        scope = self.conversation_scope(decoder, value)
        contract = analysis_contract(value)
        documents = source_documents(value) if contract != LEGACY_CONTRACT else None
        request = build_model_request(value)
        operation = require_text(value.get("operation_id"), "INVALID_OPERATION_ID", 128)
        with scope_lock(self.event_scope(decoder)):
            wanted = knowledge_copy.revision(value.get("knowledge_revision"))
            kb_id = self.ready_knowledge(decoder, wanted)
            if request.get("kb_id") != kb_id:
                raise ContractError("KNOWLEDGE_SCOPE_FORBIDDEN")
            previous = read_state("operation:" + operation, scope)
            fingerprint_input = request if contract == LEGACY_CONTRACT else {"contract": contract, "request": request, "documents": documents}
            fingerprint = hashlib.sha256(json.dumps(fingerprint_input, sort_keys=True).encode()).hexdigest()
            if previous:
                if previous.get("fingerprint") != fingerprint:
                    raise ContractError("OPERATION_CONFLICT")
                if previous.get("jobid"):
                    return {"status": "ANALYSIS_STARTED", "jobid": previous["jobid"]}
                # The provider has no idempotency parameter. A lost response is
                # unknown, not permission to create a duplicate model task.
                raise ContractError("MODEL_START_UNKNOWN")
            _, grant = consume_event("grant", scope)
            if any(item["msgid"] not in grant["msgids"] for item in request["msg_list"]):
                raise ContractError("MESSAGE_SCOPE_FORBIDDEN")
            store_event("operation:" + operation, {"fingerprint": fingerprint}, scope)
            response = json.loads(self.sdk(decoder).create_ww_model_task(json.dumps(request, separators=(",", ":"))))
            if response.get("errcode") != 0 or not isinstance(response.get("jobid"), str) or response.get("fail_list"):
                raise ContractError("MODEL_START_FAILED")
            store_event("job:" + response["jobid"], {"timestamp": int(time.time()), "knowledge_revision": wanted, "contract_version": contract, **({"source_documents": documents} if documents is not None else {})}, scope)
            store_event("operation:" + operation, {"fingerprint": fingerprint, "jobid": response["jobid"]}, scope)
        spec_log_info("marketclaw start_analysis accepted")
        return {"status": "ANALYSIS_STARTED", "jobid": response["jobid"]}

    def get_analysis(self, decoder, value):
        contract = analysis_contract(value)
        jobid = require_text(value.get("jobid"), "INVALID_JOB_ID", 256)
        with scope_lock(self.event_scope(decoder)):
            wanted = knowledge_copy.revision(value.get("knowledge_revision"))
            self.ready_knowledge(decoder, wanted)
            _, job = consume_event("job:" + jobid, self.conversation_scope(decoder, value))
            if job.get("contract_version", LEGACY_CONTRACT) != contract:
                raise ContractError("PROTOCOL_MISMATCH")
            if job.get("knowledge_revision") != wanted:
                raise ContractError("KNOWLEDGE_REVISION_CHANGED")
            response = json.loads(self.sdk(decoder).get_ww_model_result(json.dumps({"jobid": jobid}, separators=(",", ":"))))
            result = validate_versioned_analysis_result(response, contract, job.get("source_documents"))
        spec_log_info("marketclaw get_analysis status=%s" % result["status"])
        return result

    def knowledge_path(self, decoder):
        # Durable metadata must not be swept with short-lived conversation events.
        directory = EVENT_DIR + "-knowledge"
        os.makedirs(directory, mode=0o700, exist_ok=True)
        digest = hashlib.sha256(json.dumps(self.event_scope(decoder)).encode()).hexdigest()
        return os.path.join(directory, digest + ".json")

    def load_knowledge(self, decoder):
        try:
            with open(self.knowledge_path(decoder), encoding="utf-8") as handle:
                return json.load(handle)
        except FileNotFoundError:
            return None
        except (OSError, ValueError):
            raise ContractError("KNOWLEDGE_NOT_READY")

    def save_knowledge(self, decoder, state):
        path = self.knowledge_path(decoder)
        with open(path + ".tmp", "w", encoding="utf-8") as handle:
            json.dump(state, handle)
        os.chmod(path + ".tmp", 0o600)
        os.replace(path + ".tmp", path)

    def ready_knowledge(self, decoder, wanted):
        return knowledge_copy.ready(self.sdk(decoder), self.load_knowledge(decoder), wanted)

    def sync_knowledge(self, decoder, value):
        if decoder.get_ability_id() != "marketclaw_knowledge_sync_v1":
            raise ContractError("KNOWLEDGE_SCOPE_FORBIDDEN")
        with scope_lock(self.event_scope(decoder)):
            return knowledge_copy.reconcile(self.sdk(decoder), self.event_scope(decoder), value,
                lambda: self.load_knowledge(decoder), lambda state: self.save_knowledge(decoder, state))

    def conversation_scope(self, decoder, value):
        return self.event_scope(decoder) + [require_text(value.get("member_userid"), "INVALID_MEMBER_USERID", 128),
                                          require_text(value.get("external_userid"), "INVALID_EXTERNAL_USERID", 128)]

    def application_call(self, decoder):
        action, value = parse_application_input(decoder.get_data())
        if action == "prepare_current_conversation":
            result = self.prepare_current_conversation(decoder, value)
        elif action == "start_analysis":
            result = self.start_analysis(decoder, value)
        elif action == "get_analysis":
            result = self.get_analysis(decoder, value)
        elif action == "sync_knowledge":
            result = self.sync_knowledge(decoder, value)
        else:
            raise ContractError("UNSUPPORTED_ACTION")
        self.send_zone_response(public_result(result))

    def wecom_call(self, decoder):
        event = parse_conversation_event(decoder.get_data())
        scope = self.event_scope(decoder)
        age = int(time.time()) - event["timestamp"]
        if age >= EVENT_TTL_SECONDS or age < -60:
            raise ContractError("EVENT_TOKEN_NOT_FOUND_OR_EXPIRED")
        with scope_lock(scope):
            event_key = "event:" + hashlib.sha256(event["token"].encode()).hexdigest()
            previous = read_state(event_key, scope)
            notify_id = previous["notify_id"] if previous else spec_gen_notify_id()
            if not notify_id:
                raise ContractError("NOTIFY_ID_GENERATION_FAILED")
            store_event(notify_id, event, scope)
            store_event(event_key, {"notify_id": notify_id}, scope)
        sdk = self.sdk(decoder)
        response = json.loads(sdk.spec_notify_app(json.dumps({"notify_id": notify_id}, separators=(",", ":"))))
        if response.get("errcode") != 0:
            try:
                os.remove(safe_event_path(notify_id, scope))
            except OSError:
                pass
            raise ContractError("APP_NOTIFICATION_FAILED")
        spec_log_info("marketclaw conversation event queued")
        self.send_zone_response("")

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > 1024 * 1024:
            self.send_error(400)
            return
        encrypted_body = self.rfile.read(length).decode("utf-8")
        try:
            decoder = WWToSpecHTTPReqDecoder(list(self.headers.items()), encrypted_body)
            call_type = decoder.get_call_type()
            if call_type == CALL_TYPE_APPLICATION:
                self.application_call(decoder)
            elif call_type == CALL_TYPE_WECOM:
                self.wecom_call(decoder)
            else:
                raise ContractError("UNSUPPORTED_CALL_TYPE")
        except WWToSpecRetryNotifyException as error:
            spec_log_error("marketclaw retryable zone notification")
            self.send_retry_response(error.GetStatus())
        except ContractError as error:
            spec_log_error("marketclaw contract error code=%s" % error.code)
            self.send_zone_response(public_result({"status": "ERROR", "error_code": error.code}))
        except Exception:
            spec_log_error("marketclaw internal error")
            self.send_zone_response(spec_make_internal_error_rsp_data("INTERNAL_ERROR"))


class ReusableThreadingServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64


def main():
    os.makedirs(EVENT_DIR, mode=0o700, exist_ok=True)
    spec_log_info("marketclaw datazone program starting port=8080")
    with ReusableThreadingServer(("0.0.0.0", PORT), RequestHandler) as server:
        server.serve_forever()


if __name__ == "__main__":
    main()
