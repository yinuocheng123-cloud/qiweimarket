"""Offline SDK double: validates storage/selection only, never live WeCom."""
import importlib
import json
import sys
import tempfile
import time
import types
import unittest
from unittest.mock import patch


class EventRetentionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sdk = types.ModuleType("wwspecapisdk")
        for name in ("ChatDataSDK", "WWToSpecHTTPReqDecoder", "WWToSpecHTTPRspConstructor",
                     "spec_gen_notify_id", "spec_log_error", "spec_log_info", "spec_make_internal_error_rsp_data"):
            setattr(sdk, name, lambda *args: None)
        sdk.WWToSpecRetryNotifyException = type("Retry", (Exception,), {})
        with patch.dict(sys.modules, {"wwspecapisdk": sdk}):
            cls.program = importlib.import_module("program")

    def test_event_survives_two_customers_and_rejects_other_tenant_and_expiry(self):
        p = self.program
        with tempfile.TemporaryDirectory(prefix="marketclaw-zone-test-") as directory, patch.object(p, "EVENT_DIR", directory):
            scope = ["test-corp", "test-agent"]
            p.store_event("test-notify", {"timestamp": int(time.time()), "token": "synthetic"}, scope)
            handler = object.__new__(p.RequestHandler)
            decoder = types.SimpleNamespace(get_corpid=lambda: scope[0], get_agentid=lambda: scope[1], get_notify_id=lambda: "test-notify")
            def message(customer):
                return {"msgid": customer, "sender": {"type": 2, "id": customer}, "receiver_list": [{"type": 1, "id": "member"}],
                        "msgtype": 1, "send_time": 1, "service_encrypt_info": {"encrypted_secret_key": "synthetic", "public_key_ver": 1}}
            sdk = types.SimpleNamespace(sync_msg=lambda request: json.dumps({"errcode": 0, "has_more": 0, "msg_list": [message("a"), message("b")]}))
            with patch.object(handler, "sdk", return_value=sdk):
                for customer, count in (("missing", 0), ("a", 1), ("b", 1), ("a", 1)):
                    self.assertEqual(handler.prepare_current_conversation(decoder, {"member_userid": "member", "external_userid": customer})["message_count"], count)
            with self.assertRaises(p.ContractError):
                p.consume_event("test-notify", ["other-corp", "test-agent"])
            with self.assertRaises(p.ContractError):
                p.consume_event("test-notify", ["test-corp", "other-agent"])
            p.store_event("expired", {"timestamp": int(time.time()) - 600, "token": "synthetic"}, scope)
            with self.assertRaises(p.ContractError):
                p.consume_event("expired", scope)

    def test_pagination_resumes_after_deadline_and_deduplicates_out_of_order(self):
        p = self.program
        with tempfile.TemporaryDirectory(prefix="marketclaw-zone-test-") as directory, patch.object(p, "EVENT_DIR", directory):
            scope = ["test-corp", "test-agent"]
            p.store_event("notify", {"timestamp": int(time.time()), "token": "synthetic"}, scope)
            handler = object.__new__(p.RequestHandler)
            decoder = types.SimpleNamespace(get_corpid=lambda: scope[0], get_agentid=lambda: scope[1], get_notify_id=lambda: "notify")
            def message(msgid, sent):
                return {"msgid": msgid, "sender": {"type": 2, "id": "customer"}, "receiver_list": [{"type": 1, "id": "member"}],
                        "msgtype": 1, "send_time": sent, "service_encrypt_info": {"encrypted_secret_key": "synthetic", "public_key_ver": 1}}
            requests = []
            def sync_msg(raw):
                request = json.loads(raw); requests.append(request)
                if not request.get("cursor"):
                    return json.dumps({"errcode": 0, "has_more": 1, "next_cursor": "page-2", "msg_list": [message("m2", 2), message("m1", 1)]})
                return json.dumps({"errcode": 0, "has_more": 0, "next_cursor": "", "msg_list": [message("m2", 2), message("m3", 3)]})
            with patch.object(handler, "sdk", return_value=types.SimpleNamespace(sync_msg=sync_msg)):
                with patch.object(p.time, "monotonic", side_effect=[0, 9]):
                    self.assertEqual(handler.prepare_current_conversation(decoder, {"member_userid": "member", "external_userid": "customer"})["status"], "SYNCING")
                result = handler.prepare_current_conversation(decoder, {"member_userid": "member", "external_userid": "customer"})
            self.assertEqual([item["msgid"] for item in result["messages"]], ["m1", "m2", "m3"])
            self.assertEqual(requests[1]["cursor"], "page-2")

    def test_repeated_notification_and_model_operation_are_idempotent_and_scoped(self):
        p = self.program
        with tempfile.TemporaryDirectory(prefix="marketclaw-zone-test-") as directory, patch.object(p, "EVENT_DIR", directory):
            scope = ["test-corp", "test-agent", "member", "customer"]
            p.store_event("grant", {"timestamp": int(time.time()), "msgids": ["m1"]}, scope)
            handler = object.__new__(p.RequestHandler)
            decoder = types.SimpleNamespace(get_corpid=lambda: scope[0], get_agentid=lambda: scope[1])
            calls = []
            sdk = types.SimpleNamespace(create_ww_model_task=lambda raw: calls.append(raw) or json.dumps({"errcode": 0, "jobid": "job-1", "fail_list": []}))
            value = {"member_userid": "member", "external_userid": "customer", "operation_id": "operation-1",
                     "knowledge_revision": "a" * 64, "model_ability_id": "model-ability", "knowledge_base_id": "kb-approved",
                     "messages": [{"msgid": "m1", "secret_key": "synthetic-key"}]}
            with patch.object(handler, "sdk", return_value=sdk), patch.object(handler, "ready_knowledge", return_value="kb-approved"):
                self.assertEqual(handler.start_analysis(decoder, value)["jobid"], "job-1")
                self.assertEqual(handler.start_analysis(decoder, value)["jobid"], "job-1")
                with self.assertRaises(p.ContractError):
                    handler.start_analysis(decoder, {**value, "model_id": "different"})
            self.assertEqual(len(calls), 1)
            with self.assertRaises(p.ContractError):
                p.consume_event("job:job-1", ["test-corp", "test-agent", "other-member", "customer"])

    def test_duplicate_wecom_event_reuses_one_application_notification_id(self):
        p = self.program
        with tempfile.TemporaryDirectory(prefix="marketclaw-zone-test-") as directory, patch.object(p, "EVENT_DIR", directory):
            now = int(time.time())
            decoder = types.SimpleNamespace(get_corpid=lambda: "test-corp", get_agentid=lambda: "test-agent",
                                            get_data=lambda: json.dumps({"event_type": "conversation_new_message", "timestamp": now,
                                                                        "conversation_new_message": {"token": "same-token"}}))
            handler = object.__new__(p.RequestHandler)
            notifications = []
            handler.send_zone_response = lambda _value: None
            handler.sdk = lambda _decoder: types.SimpleNamespace(spec_notify_app=lambda raw: notifications.append(json.loads(raw)) or json.dumps({"errcode": 0}))
            generated = []
            with patch.object(p, "spec_gen_notify_id", side_effect=lambda: generated.append(True) or "notify-once"):
                handler.wecom_call(decoder)
                handler.wecom_call(decoder)
            self.assertEqual(len(generated), 1)
            self.assertEqual(notifications, [{"notify_id": "notify-once"}, {"notify_id": "notify-once"}])

    def test_knowledge_scope_uses_official_decoder_and_rejects_other_ability(self):
        from test_knowledge_copy import SDK
        p = self.program
        with tempfile.TemporaryDirectory(prefix="marketclaw-zone-knowledge-") as directory, patch.object(p, "EVENT_DIR", directory + "/events"):
            handler = object.__new__(p.RequestHandler)
            sdk = SDK()
            handler.sdk = lambda decoder: sdk
            decoder = types.SimpleNamespace(get_corpid=lambda: "corp-A", get_agentid=lambda: "app",
                get_ability_id=lambda: "marketclaw_knowledge_sync_v1")
            other = types.SimpleNamespace(get_corpid=lambda: "corp-B", get_agentid=lambda: "app",
                get_ability_id=lambda: "marketclaw_knowledge_sync_v1")
            value = {"knowledge_revision": "a" * 64, "empty": False}
            handler.sync_knowledge(decoder, value)
            handler.sync_knowledge(decoder, {**value, "file_media_id": "test"})
            sdk.docs[0]["status"] = 0
            handler.sync_knowledge(decoder, value)
            self.assertEqual(handler.ready_knowledge(decoder, "a" * 64), "own-kb")
            with self.assertRaises(p.ContractError):
                handler.ready_knowledge(other, "a" * 64)
            decoder.get_ability_id = lambda: "other-ability"
            with self.assertRaises(p.ContractError):
                handler.sync_knowledge(decoder, value)
