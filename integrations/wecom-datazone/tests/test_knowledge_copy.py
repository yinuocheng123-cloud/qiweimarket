import copy
import hashlib
import json
import unittest
import knowledge_copy as k
from core import ContractError


class SDK:
    def __init__(self):
        self.bases, self.calls, self.next_id = {}, [], 1
        self.lose_create, self.reject = False, False

    def __getattr__(self, method):
        def invoke(raw):
            body = json.loads(raw)
            self.calls.append((method, copy.deepcopy(body)))
            if method == "knowledge_base_list":
                result = {"kb_info_list": [{"kb_id": key, "kb_name": value["name"]} for key, value in self.bases.items()]}
            elif method == "knowledge_base_create":
                kb = "kb-" + str(len(self.bases) + 1)
                self.bases[kb] = {"name": body["kb_name"], "docs": []}
                docs = self.add(kb, body["doc_list"])
                if self.lose_create:
                    self.lose_create = False
                    raise TimeoutError("synthetic lost acknowledgement")
                result = {"kb_id": kb, "doc_list": docs}
            elif method == "knowledge_base_add_doc":
                result = {"doc_list": self.add(body["kb_id"], body["doc_list"])}
                if self.reject:
                    result["rejected_item_list"] = [{"reject_errcode": 710730}]
            elif method == "knowledge_base_detail":
                result = {"doc_list": copy.deepcopy(self.bases[body["kb_id"]]["docs"])}
            elif method == "knowledge_base_remove_doc":
                base = self.bases[body["kb_id"]]
                base["docs"] = [row for row in base["docs"] if row["docid"] not in body["docid_list"]]
                result = {}
            else:
                raise AssertionError(method)
            return json.dumps({"errcode": 0, **result})
        return invoke

    def add(self, kb, docs):
        result = []
        for doc in ([] if self.reject else docs):
            row = {**doc, "docid": self.next_id, "status": 0}
            self.next_id += 1
            self.bases[kb]["docs"].append(row)
            result.append(copy.deepcopy(row))
        return result


class KnowledgeIncrementalTests(unittest.TestCase):
    def setUp(self):
        self.sdk, self.state = SDK(), None
        self.scope = ["synthetic-corp-a", "agent-a"]

    def source(self, source_id, text="original", version="v1"):
        return {"source_id": source_id, "content_hash": hashlib.sha256(text.encode()).hexdigest(), "version": version}

    def sync(self, sources, uploads=None, scope=None, wanted=None):
        def save(state): self.state = copy.deepcopy(state)
        revision = wanted or hashlib.sha256(json.dumps([scope or self.scope, sources], sort_keys=True).encode()).hexdigest()
        return k.reconcile(self.sdk, scope or self.scope, {"knowledge_revision": revision, "sources": sources, "uploads": uploads or []}, lambda: copy.deepcopy(self.state), save)

    def ready(self, sources):
        result = self.sync(sources)
        if result["status"] == "KNOWLEDGE_UPLOAD_REQUIRED":
            result = self.sync(sources, [{"source_id": source, "file_media_id": "synthetic-" + source} for source in result["missing_sources"]])
        self.assertEqual(result["status"], "KNOWLEDGE_READY")
        return result

    def test_only_changed_source_reimports_and_deleted_source_is_removed(self):
        sources = [self.source("a"), self.source("b")]
        first = self.ready(sources)
        original_ids = {key: row["docid"] for key, row in self.state["docs"].items()}
        mutations = lambda: [call for call in self.sdk.calls if call[0] in ("knowledge_base_create", "knowledge_base_add_doc", "knowledge_base_remove_doc")]
        before = len(mutations())
        self.ready(sources)
        self.assertEqual(len(mutations()), before)
        changed = [self.source("a", "revised", "v2"), sources[1]]
        second = self.ready(changed)
        self.assertEqual(first["kb_id"], second["kb_id"])
        self.assertEqual(self.state["docs"]["b"]["docid"], original_ids["b"])
        self.assertNotEqual(self.state["docs"]["a"]["docid"], original_ids["a"])
        self.ready([changed[0]])
        self.assertEqual(set(self.state["docs"]), {"a"})
        self.assertEqual(self.sync([])["status"], "KNOWLEDGE_EMPTY")
        self.assertEqual(self.sdk.bases[first["kb_id"]]["docs"], [])

    def test_unknown_create_recovers_without_duplicate_import(self):
        sources = [self.source("a")]
        self.sync(sources)
        self.sdk.lose_create = True
        with self.assertRaises(TimeoutError):
            self.sync(sources, [{"source_id": "a", "file_media_id": "synthetic"}])
        self.assertEqual(self.state["phase"], "create_unknown")
        self.ready(sources)
        self.assertEqual(len(self.sdk.bases), 1)
        self.assertEqual(len([call for call in self.sdk.calls if call[0] == "knowledge_base_create"]), 1)

    def test_source_revision_tampering_and_foreign_documents_are_rejected(self):
        sources = [self.source("a")]
        result = self.ready(sources)
        with self.assertRaisesRegex(ContractError, "KNOWLEDGE_REVISION_CHANGED"):
            self.sync([self.source("a", "tampered")], wanted=result["knowledge_revision"])
        self.sdk.bases[result["kb_id"]]["docs"].append({"docid": 999, "doc_name": "not-owned.docx", "status": 0})
        before = len(self.sdk.calls)
        with self.assertRaisesRegex(ContractError, "KNOWLEDGE_SCOPE_FORBIDDEN"):
            self.sync([])
        self.assertFalse(any(method == "knowledge_base_remove_doc" for method, _ in self.sdk.calls[before:]))

    def test_pending_and_partial_rejection_never_become_ready(self):
        source = self.source("a")
        result = self.ready([source])
        self.sdk.bases[result["kb_id"]]["docs"][0]["status"] = 2
        self.assertEqual(self.sync([source])["status"], "KNOWLEDGE_PENDING")
        self.sdk.bases[result["kb_id"]]["docs"][0]["status"] = 0
        self.sdk.reject = True
        sources = [source, self.source("b")]
        self.sync(sources)
        with self.assertRaisesRegex(ContractError, "KNOWLEDGE_IMPORT_REJECTED"):
            self.sync(sources, [{"source_id": "b", "file_media_id": "synthetic"}])
        self.assertNotIn("b", self.state["docs"])
        self.assertNotEqual(self.state["phase"], "ready")

    def test_different_enterprises_have_separate_knowledge_and_stale_upload_rejects(self):
        source = self.source("a")
        first = self.ready([source])
        state_a = self.state
        self.state = None
        self.scope = ["synthetic-corp-b", "agent-b"]
        second = self.ready([source])
        self.assertNotEqual(first["kb_id"], second["kb_id"])
        self.assertNotEqual(state_a["revision"], self.state["revision"])
        with self.assertRaisesRegex(ContractError, "KNOWLEDGE_REVISION_CHANGED"):
            self.sync([self.source("a", "new")], [{"source_id": "a", "file_media_id": "late"}])


if __name__ == "__main__":
    unittest.main()
