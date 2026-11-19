"""Offline contract routing; no Tencent or model acceptance claim."""
import unittest
import copy
import hashlib
from core import analysis_contract, ContractError, PILOT_CONTRACT, validate_versioned_analysis_result, source_documents


class ContractVersionTests(unittest.TestCase):
    def test_missing_version_preserves_legacy_and_unknown_rejected(self):
        self.assertEqual(analysis_contract({}), "legacy-v1")
        for value in (None, "", "unknown", 1):
            with self.assertRaisesRegex(ContractError, "PROTOCOL_MISMATCH"):
                analysis_contract({"contract_version": value})

    def test_old_result_only_allowed_for_legacy(self):
        legacy = dict(intent_label="test", judgment="test", recommended_reply="Synthetic legacy reply only for local compatibility validation.", next_action="test", risk="test")
        response = dict(errcode=0, status=1, response_data=legacy)
        self.assertEqual(validate_versioned_analysis_result(response, "legacy-v1")["analysis"], legacy)
        with self.assertRaisesRegex(ContractError, "PROTOCOL_MISMATCH"):
            validate_versioned_analysis_result(response, PILOT_CONTRACT)

    def sample(self):
        docs = [dict(source_id="source_"+str(i), text=text, content_hash=hashlib.sha256(text.encode()).hexdigest()) for i,text in enumerate((
            "仅供内部核对的资料甲完整内容，不得出现在对外结果。",
            "仅供内部核对的资料乙详细信息，必须留在专区内部。",
            "仅供内部核对的资料丙限定条件，禁止对外摘录展示。"))]
        texts = ("我理解您当前的顾虑，请先说明使用场景，我们再逐项核实适用情况。",
                 "建议围绕实际需求评估不同方案，尚未确认的信息可以请相关同事核实。",
                 "可以先梳理关键要求，再约定一次沟通时间，共同确认接下来的安排。")
        analysis = dict(intent_label="需求确认",judgment="需要进一步沟通",next_action="请人工核实",risk="不作越权承诺",
            reply_options=[dict(level=level,text=text,status="ready",source_refs=[dict(source_id=doc["source_id"],content_hash=doc["content_hash"])]) for level,text,doc in zip(("稳妥回应","价值沟通","推进下一步"),texts,docs)])
        return docs, analysis

    def run_pilot(self, analysis, docs, sample_model=None):
        return validate_versioned_analysis_result(
            dict(errcode=0, status=1, response_data=dict(analysis, matte_sample_model=sample_model)),
            PILOT_CONTRACT, docs,
        )

    def test_normal_refs_two_fields_and_no_original_in_public_result(self):
        docs,a=self.sample()
        result=self.run_pilot(a,docs)
        self.assertEqual(result["analysis"],a)
        for option in result["analysis"]["reply_options"]:
            self.assertEqual(set(option["source_refs"][0]),{"source_id","content_hash"})
        for doc in docs: self.assertNotIn(doc["text"],str(result))

    def test_forged_stale_unprovided_and_excerpt_refs_fail_only_their_tier(self):
        docs,original=self.sample()
        for field,value in (("source_id","not-in-task"),("content_hash","0"*64),("excerpt",docs[0]["text"])):
            a=copy.deepcopy(original);a["reply_options"][0]["source_refs"][0][field]=value
            out=self.run_pilot(a,docs)["analysis"]["reply_options"]
            self.assertEqual([o["status"] for o in out],["failed","ready","ready"])
            self.assertEqual(out[0]["source_refs"],[])
        self.assertEqual(self.run_pilot(original,docs[1:])["analysis"]["reply_options"][0]["status"],"failed")

    def test_private_literal_check_blocks_unsupported_claim_and_original_copy(self):
        docs,original=self.sample()
        for text in ("我们保证三天交付，报价100元，您现在确认即可，我们会安排处理。",docs[0]["text"]):
            a=copy.deepcopy(original);a["reply_options"][0]["text"]=text
            out=self.run_pilot(a,docs)["analysis"]["reply_options"]
            self.assertEqual(out[0]["status"],"failed");self.assertEqual(out[0]["text"],"")
        a=copy.deepcopy(original);a["judgment"]=docs[0]["text"]
        with self.assertRaisesRegex(ContractError,"MODEL_OUTPUT_NOT_ALLOWED"): self.run_pilot(a,docs)

    def test_private_documents_hash_required_and_old_trial_version_rejected(self):
        docs,a=self.sample();docs[0]["text"]+="tampered"
        with self.assertRaisesRegex(ContractError,"KNOWLEDGE_SOURCE_INVALID"): source_documents({"source_documents":docs})
        with self.assertRaisesRegex(ContractError,"PROTOCOL_MISMATCH"): analysis_contract({"contract_version":"three-strategy-v1"})
        with self.assertRaisesRegex(ContractError,"PROTOCOL_MISMATCH"): analysis_contract({"contract_version":"three-strategy-v2"})
        with self.assertRaisesRegex(ContractError,"PROTOCOL_MISMATCH"): analysis_contract({"contract_version":"three-strategy-v3"})
        with self.assertRaisesRegex(ContractError,"KNOWLEDGE_SOURCE_REQUIRED"): self.run_pilot(a,None)

    def test_panel_sample_requires_separate_same_model_evidence(self):
        _, analysis = self.sample()
        analysis.update(intent_label="询问A型哑光小样", judgment="客户希望先看看A型的哑光小样。")
        for document, expect_sample in [
            ("A型护墙板可选哑光。企业可提供对应表面效果的小样。", True),
            ("A型护墙板可选哑光。", False),
            ("A型护墙板可选哑光。企业暂不能提供对应表面效果的小样。", False),
            ("B型护墙板可选哑光。企业可提供对应表面效果的小样。", False),
        ]:
            marker = dict(source_id="panel", content_hash=hashlib.sha256(document.encode()).hexdigest())
            for option in analysis["reply_options"]:
                option["source_refs"] = [marker]
            output = self.run_pilot(analysis, [dict(marker, text=document)], sample_model="A")["analysis"]
            self.assertEqual(output["intent_label"], analysis["intent_label"])
            self.assertEqual(output["judgment"], analysis["judgment"])
            self.assertNotIn("matte_sample_model", output)
            self.assertEqual(output["next_action"] == "先核实哑光小样的获取方式", expect_sample)
            self.assertEqual("我们有对应的小样" in output["reply_options"][0]["text"], expect_sample)
            self.assertNotIn("各寄一份", str(output))
            if document.startswith("B型"):
                self.assertTrue(all(not option["source_refs"] for option in output["reply_options"]))

    def test_summary_cannot_trigger_and_old_or_invalid_model_output_is_rejected(self):
        docs, analysis = self.sample()
        analysis.update(intent_label="询问A型护墙板的哑光小样", judgment="请确认哑光小样。")
        self.assertEqual(self.run_pilot(analysis, docs)["analysis"], analysis)
        with self.assertRaisesRegex(ContractError, "INVALID_MODEL_OUTPUT"):
            validate_versioned_analysis_result(dict(errcode=0, status=1, response_data=analysis), PILOT_CONTRACT, docs)
        for model in ("", "A型", ["A", "B"]):
            with self.assertRaisesRegex(ContractError, "INVALID_MODEL_OUTPUT"):
                self.run_pilot(analysis, docs, sample_model=model)
