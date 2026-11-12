import json
import unittest

from core import (
    ContractError,
    build_model_request,
    parse_conversation_event,
    prepare_current_messages,
    validate_analysis_result,
)


class DataZoneCoreTests(unittest.TestCase):
    def message(self, msgid, employee, external, send_time=1, msgtype=1, chatid=None):
        value = {
            "msgid": msgid,
            "sender": {"type": 2, "id": external},
            "receiver_list": [{"type": 1, "id": employee}],
            "send_time": send_time,
            "msgtype": msgtype,
            "service_encrypt_info": {"encrypted_secret_key": "encrypted-" + msgid, "public_key_ver": 1},
        }
        if chatid:
            value["chatid"] = chatid
        return value

    def test_prepare_keeps_only_exact_single_current_conversation(self):
        response = {
            "errcode": 0,
            "has_more": 0,
            "msg_list": [
                self.message("wanted", "member-a", "external-a", 3),
                self.message("other-customer", "member-a", "external-b", 4),
                self.message("other-member", "member-b", "external-a", 5),
                self.message("group", "member-a", "external-a", 6, chatid="room-a"),
                self.message("unsupported", "member-a", "external-a", 7, msgtype=2),
            ],
        }
        result = prepare_current_messages(response, "member-a", "external-a")
        self.assertEqual(result["status"], "KEYS_REQUIRED")
        self.assertEqual(result["message_count"], 1)
        self.assertEqual(result["messages"][0]["msgid"], "wanted")
        self.assertNotIn("content", json.dumps(result))
        self.assertFalse(result["has_more"])

    def test_prepare_rejects_employee_outbound_and_keeps_consecutive_customer_messages(self):
        inbound_one = self.message("inbound-1", "member-a", "external-a", 1)
        inbound_two = self.message("inbound-2", "member-a", "external-a", 2)
        outbound = self.message("outbound", "member-a", "external-a", 3)
        outbound["sender"] = {"type": 1, "id": "member-a"}
        outbound["receiver_list"] = [{"type": 2, "id": "external-a"}]
        result = prepare_current_messages({"errcode": 0, "has_more": 0, "msg_list": [inbound_one, outbound, inbound_two]}, "member-a", "external-a")
        self.assertEqual([item["msgid"] for item in result["messages"]], ["inbound-1", "inbound-2"])

    def test_model_request_is_bounded_and_disables_thinking_output(self):
        request = build_model_request({
            "model_ability_id": "ability-a",
            "messages": [{"msgid": "message-a", "secret_key": "secret-a"}],
            "retrieved_knowledge_list": [{"fragment": "approved tenant context", "ref_id": "context-a"}],
            "document_context": {"oper_userid": "member-a", "user_doc_ticket": "synthetic-ticket"},
        })
        self.assertEqual(request["ability_id"], "ability-a")
        self.assertFalse(request["need_think_result"])
        self.assertEqual(len(request["msg_list"]), 1)
        self.assertNotIn("retrieved_knowledge_list", request)
        self.assertEqual(request["doc_retrieval_params"]["retrieved_knowledge_list"][0]["ref_id"], "context-a")

    def test_knowledge_missing_context_fails_closed_and_kb_uses_official_field(self):
        value = {"model_ability_id": "ability-a", "messages": [{"msgid": "m", "secret_key": "synthetic"}]}
        with self.assertRaisesRegex(ContractError, "KNOWLEDGE_SOURCE_REQUIRED"):
            build_model_request(value)
        self.assertEqual(build_model_request(dict(value, knowledge_base_id="test-kb"))["kb_id"], "test-kb")
        with self.assertRaisesRegex(ContractError, "KNOWLEDGE_CONTEXT_REQUIRED"):
            build_model_request(dict(value, retrieved_knowledge_list=[{"fragment": "fact", "ref_id": "ref"}]))

    def test_incomplete_batch_is_not_reported_as_empty_or_ready(self):
        with self.assertRaisesRegex(ContractError, "MESSAGE_BATCH_INCOMPLETE"):
            prepare_current_messages({"errcode": 0, "has_more": 1, "msg_list": []}, "a", "b")
        with self.assertRaisesRegex(ContractError, "INVALID_MESSAGE_BATCH"):
            prepare_current_messages({"errcode": 0, "has_more": 0}, "a", "b")

    def test_robot_unknown_parties_and_extra_receivers_are_rejected(self):
        for role in (1, 3, 4):
            message = self.message("m", "a", "b")
            message["sender"]["type"] = role
            result = prepare_current_messages({"errcode": 0, "has_more": 0, "msg_list": [message]}, "a", "b")
            self.assertEqual(result["message_count"], 0)
        message = self.message("m", "a", "b")
        message["receiver_list"].append({"type": 3, "id": "bot"})
        self.assertEqual(prepare_current_messages({"errcode": 0, "has_more": 0, "msg_list": [message]}, "a", "b")["message_count"], 0)

    def analysis(self, length=30):
        return dict(intent_label="意图", judgment="判断", next_action="行动", risk="风险", reply_options=[
            {"level": level, "text": "待核实" + str(index) + "答" * (length - 4), "source_refs": []}
            for index, level in enumerate(("稳妥回应", "价值沟通", "推进下一步"))])

    def test_three_strategies_lengths_and_partial_model_failure(self):
        for length in (19, 20, 300, 301):
            response = {"errcode": 0, "status": 1, "response_data": self.analysis(length)}
            if 20 <= length <= 300:
                self.assertEqual(validate_analysis_result(response)["status"], "ANALYSIS_READY")
            else:
                with self.assertRaises(ContractError):
                    validate_analysis_result(response)
        with self.assertRaises(ContractError):
            validate_analysis_result({"errcode": 0, "status": 1, "fail_list": [{"errcode": 1}]})

    def test_analysis_rejects_raw_extra_duplicate_and_forged_refs(self):
        valid = self.analysis()
        self.assertEqual(validate_analysis_result({"errcode": 0, "status": 1, "response_data": valid})["status"], "ANALYSIS_READY")
        for invalid in (dict(valid, raw_chat="forbidden"), dict(valid, recommended_reply="legacy")):
            with self.assertRaises(ContractError):
                validate_analysis_result({"errcode": 0, "status": 1, "response_data": invalid})
        valid["reply_options"][1]["text"] = valid["reply_options"][0]["text"]
        with self.assertRaises(ContractError):
            validate_analysis_result({"errcode": 0, "status": 1, "response_data": valid})
        valid = self.analysis()
        valid["reply_options"][0]["source_refs"] = [{"source_id": "other-tenant", "content_hash": "a" * 64, "excerpt": "未经授权的文档内容" * 3}]
        with self.assertRaisesRegex(ContractError, "KNOWLEDGE_SOURCE_INVALID"):
            validate_analysis_result({"errcode": 0, "status": 1, "response_data": valid}, {"current-source": {"hash": "a" * 64}})

    def test_customer_profile_uses_bounded_official_variables(self):
        value = {"model_ability_id": "ability", "knowledge_base_id": "kb", "messages": [{"msgid": "m", "secret_key": "k"}], "customer_profile": {"need": "设备材料"}}
        self.assertEqual(build_model_request(value)["var_args"][1], {"name": "customer_need", "value": "设备材料"})
        for invalid in ({"need": "x" * 129}, {"corp_id": "other"}):
            with self.assertRaises(ContractError):
                build_model_request(dict(value, customer_profile=invalid))

    def test_only_conversation_event_is_accepted(self):
        event = parse_conversation_event(json.dumps({
            "event_type": "conversation_new_message",
            "timestamp": 123,
            "conversation_new_message": {"token": "short-lived-token"},
        }))
        self.assertEqual(event["timestamp"], 123)
        with self.assertRaises(ContractError):
            parse_conversation_event(json.dumps({"event_type": "other"}))


if __name__ == "__main__":
    unittest.main()
