"""Isolated official-SDK doubles; NOT official ingestion/model acceptance."""
import copy
import json
import unittest

import knowledge_copy as k
from core import ContractError


class SDK:
    def __init__(self):
        self.docs = []
        self.name = None
        self.created = 0
        self.rejected = False
        self.remove_fails = False
        self.lost_create = False

    def knowledge_base_list(self, raw):
        return json.dumps({'errcode': 0, 'kb_info_list': [{'kb_name': self.name, 'kb_id': 'own-kb'}] if self.name else []})

    def knowledge_base_create(self, raw):
        self.created += 1
        self.name = json.loads(raw)['kb_name']
        result = json.loads(self.knowledge_base_add_doc(raw))
        result['kb_id'] = 'own-kb'
        if self.lost_create:
            raise TimeoutError('synthetic lost response')
        return json.dumps(result)

    def knowledge_base_add_doc(self, raw):
        self.docs = [{'docid': json.loads(raw)['doc_list'][0]['file_media_id'], 'status': 2}]
        return json.dumps({'errcode': 0, 'doc_list': self.docs, 'rejected_item_list': [{}] if self.rejected else []})

    def knowledge_base_detail(self, raw):
        assert json.loads(raw)['kb_id'] == 'own-kb'
        return json.dumps({'errcode': 0, 'doc_list': self.docs})

    def knowledge_base_remove_doc(self, raw):
        if self.remove_fails:
            return json.dumps({'errcode': 42})
        self.docs = []
        return json.dumps({'errcode': 0})


class KnowledgeCopyTests(unittest.TestCase):
    def setUp(self):
        self.sdk, self.state = SDK(), None

    def save(self, state):
        self.state = copy.deepcopy(state)

    def run_sync(self, revision='a', empty=False, media=None):
        return k.reconcile(self.sdk, ['synthetic-corp', 'app'], {
            'knowledge_revision': revision * 64, 'empty': empty, 'file_media_id': media
        }, lambda: copy.deepcopy(self.state), self.save)

    def ingest(self, revision='a'):
        self.assertEqual(self.run_sync(revision)['status'], 'KNOWLEDGE_UPLOAD_REQUIRED')
        self.assertEqual(self.run_sync(revision, media=revision)['status'], 'KNOWLEDGE_PENDING')
        self.sdk.docs[0]['status'] = 0
        self.assertEqual(self.run_sync(revision)['status'], 'KNOWLEDGE_READY')

    def test_initial_update_disable(self):
        self.ingest()
        self.assertEqual(k.ready(self.sdk, self.state, 'a' * 64), 'own-kb')
        self.assertEqual(self.run_sync('b')['status'], 'KNOWLEDGE_UPLOAD_REQUIRED')
        self.assertEqual(self.sdk.docs, [])
        with self.assertRaises(ContractError):
            k.ready(self.sdk, self.state, 'a' * 64)
        self.ingest('b')
        self.assertEqual(self.sdk.docs[0]['docid'], 'b')
        self.assertEqual(self.sdk.created, 1)
        self.assertEqual(self.run_sync('c', empty=True)['status'], 'KNOWLEDGE_EMPTY')
        self.assertEqual(self.sdk.docs, [])
        with self.assertRaises(ContractError):
            k.ready(self.sdk, self.state, 'b' * 64)

    def test_removal_failure_blocks_old_and_new(self):
        self.ingest()
        self.sdk.remove_fails = True
        with self.assertRaises(ContractError):
            self.run_sync('b')
        for revision in ('a', 'b'):
            with self.assertRaises(ContractError):
                k.ready(self.sdk, self.state, revision * 64)

    def test_partial_import_and_delayed_old_upload_rejected(self):
        self.run_sync()
        self.sdk.rejected = True
        with self.assertRaises(ContractError):
            self.run_sync(media='a')
        self.assertNotEqual(self.state['phase'], 'ready')
        self.run_sync('b')
        with self.assertRaises(ContractError):
            self.run_sync('a', media='a')

    def test_lost_create_recovers_even_after_revision_changes(self):
        self.run_sync()
        self.sdk.lost_create = True
        with self.assertRaises(TimeoutError):
            self.run_sync(media='a')
        self.assertEqual(self.run_sync('b')['status'], 'KNOWLEDGE_UPLOAD_REQUIRED')
        self.assertEqual(self.sdk.docs, [])
        self.assertEqual(self.state['kb_id'], 'own-kb')
        self.sdk.lost_create = False
        self.ingest('b')
        self.assertEqual(self.sdk.created, 1)

    def test_external_doc_change_and_other_tenant_no_ready_state(self):
        self.ingest()
        with self.assertRaises(ContractError):
            k.ready(self.sdk, None, 'a' * 64)
        self.sdk.docs.append({'docid': 'unexpected', 'status': 0})
        with self.assertRaises(ContractError):
            k.ready(self.sdk, self.state, 'a' * 64)
