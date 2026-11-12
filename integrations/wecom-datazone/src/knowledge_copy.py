"""Incremental copy of approved MarketClaw documents, scoped by SDK corp/agent."""
import hashlib
import json
import re
from core import ContractError


def revision(value):
    if not isinstance(value, str) or not re.fullmatch(r"[a-f0-9]{64}", value):
        raise ContractError("KNOWLEDGE_REVISION_INVALID")
    return value


def call(sdk, method, body):
    value = json.loads(getattr(sdk, method)(json.dumps(body, separators=(",", ":"))))
    if not isinstance(value, dict) or value.get("errcode") != 0:
        raise ContractError("KNOWLEDGE_SYNC_FAILED")
    return value


def manifest(value):
    if not isinstance(value, list) or len(value) > 1000:
        raise ContractError("KNOWLEDGE_REVISION_INVALID")
    result = {}
    for row in value:
        if not isinstance(row, dict) or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", str(row.get("source_id", ""))):
            raise ContractError("KNOWLEDGE_SOURCE_INVALID")
        source = row["source_id"]
        if source in result or not isinstance(row.get("version"), str) or not 1 <= len(row["version"]) <= 64:
            raise ContractError("KNOWLEDGE_SOURCE_INVALID")
        result[source] = {"hash": revision(row.get("content_hash")), "version": row["version"]}
    return result


def document_name(source, item):
    identity = hashlib.sha256((source + ":" + item["hash"] + ":" + item["version"]).encode()).hexdigest()
    return "mc-" + identity + ".docx"


def documents(sdk, kb_id):
    rows = call(sdk, "knowledge_base_detail", {"kb_id": kb_id}).get("doc_list")
    if not isinstance(rows, list) or any(not isinstance(row, dict) or "docid" not in row for row in rows):
        raise ContractError("KNOWLEDGE_SYNC_FAILED")
    return rows


def ready(sdk, state, wanted):
    if not state or state.get("schema") != 2 or state.get("revision") != wanted or state.get("phase") != "ready":
        raise ContractError("KNOWLEDGE_NOT_READY")
    rows = documents(sdk, state["kb_id"])
    expected = {str(row["docid"]): row["doc_name"] for row in state["docs"].values()}
    if len(rows) != len(expected) or any(str(row["docid"]) not in expected or row.get("doc_name") != expected[str(row["docid"])] or row.get("status") != 0 for row in rows):
        raise ContractError("KNOWLEDGE_NOT_READY")
    return state["kb_id"]


def reconcile(sdk, scope, value, load, save):
    wanted, desired = revision(value.get("knowledge_revision")), manifest(value.get("sources"))
    state = load() or {"schema": 2, "docs": {}, "phase": "new"}
    if state.get("schema") != 2:
        raise ContractError("KNOWLEDGE_NOT_READY")
    name = "MC-" + hashlib.sha256(json.dumps(scope).encode()).hexdigest()[:12]
    uploads = value.get("uploads", [])
    if not isinstance(uploads, list) or len(uploads) > 5:
        raise ContractError("KNOWLEDGE_SOURCE_INVALID")
    if uploads and (state.get("revision") != wanted or state.get("manifest") != desired):
        raise ContractError("KNOWLEDGE_REVISION_CHANGED")
    # Resolve an uncertain provider mutation before changing the desired revision.
    if state.get("phase") in ("create_unknown", "add_unknown"):
        if state["phase"] == "create_unknown":
            candidates = [item for item in call(sdk, "knowledge_base_list", {}).get("kb_info_list", []) if item.get("kb_name") == name]
            if len(candidates) != 1 or not candidates[0].get("kb_id"):
                raise ContractError("KNOWLEDGE_SYNC_UNKNOWN")
            state["kb_id"] = candidates[0]["kb_id"]
        rows = documents(sdk, state["kb_id"])
        pending = state.get("pending", {})
        for source, item in pending.items():
            matched = [row for row in rows if row.get("doc_name") == item["doc_name"]]
            if len(matched) != 1:
                raise ContractError("KNOWLEDGE_SYNC_UNKNOWN")
            state["docs"][source] = {**item, "docid": matched[0]["docid"]}
        state.update(phase="reconcile", pending={})
        save(state)
    if state.get("revision") != wanted:
        state.update(revision=wanted, manifest=desired, phase="reconcile")
        save(state)  # invalidate old model tasks before changing provider contents
    elif state.get("manifest") != desired:
        raise ContractError("KNOWLEDGE_REVISION_CHANGED")
    stale = {source: item for source, item in state["docs"].items() if source not in desired or any(item.get(k) != desired[source][k] for k in ("hash", "version"))}
    if state.get("kb_id"):
        rows = documents(sdk, state["kb_id"])
        known_ids = {str(item["docid"]) for item in state["docs"].values()}
        if any(str(row["docid"]) not in known_ids for row in rows):
            raise ContractError("KNOWLEDGE_SCOPE_FORBIDDEN")
        if stale:
            current_ids = {str(row["docid"]) for row in rows}
            removals = [item["docid"] for item in stale.values() if str(item["docid"]) in current_ids]
            if removals:
                call(sdk, "knowledge_base_remove_doc", {"kb_id": state["kb_id"], "docid_list": removals})
            remaining = {str(row["docid"]) for row in documents(sdk, state["kb_id"])}
            if any(str(item["docid"]) in remaining for item in stale.values()):
                raise ContractError("KNOWLEDGE_REMOVAL_PENDING")
            for source in stale:
                del state["docs"][source]
            save(state)
    missing = [source for source in desired if source not in state["docs"]]
    if uploads:
        pending, provider_docs = {}, []
        for item in uploads:
            source = item.get("source_id") if isinstance(item, dict) else None
            media = item.get("file_media_id") if isinstance(item, dict) else None
            if source not in missing or source in pending or not isinstance(media, str) or not 1 <= len(media) <= 1024:
                raise ContractError("KNOWLEDGE_SOURCE_INVALID")
            pending[source] = {**desired[source], "doc_name": document_name(source, desired[source])}
            provider_docs.append({"doc_name": pending[source]["doc_name"], "type": 6, "file_media_id": media})
        creating = not state.get("kb_id")
        if creating and any(row.get("kb_name") == name for row in call(sdk, "knowledge_base_list", {}).get("kb_info_list", [])):
            raise ContractError("KNOWLEDGE_SCOPE_FORBIDDEN")
        state.update(phase="create_unknown" if creating else "add_unknown", pending=pending)
        save(state)
        result = call(sdk, "knowledge_base_create" if creating else "knowledge_base_add_doc", {("kb_name" if creating else "kb_id"): name if creating else state["kb_id"], "doc_list": provider_docs})
        if creating:
            if not isinstance(result.get("kb_id"), str) or not result["kb_id"]:
                raise ContractError("KNOWLEDGE_SYNC_UNKNOWN")
            state["kb_id"] = result["kb_id"]
        accepted = result.get("doc_list", [])
        # Record all acknowledged owned documents, even on partial rejection.
        for source, item in pending.items():
            matched = [row for row in accepted if row.get("doc_name") == item["doc_name"] and "docid" in row]
            if len(matched) == 1:
                state["docs"][source] = {**item, "docid": matched[0]["docid"]}
        state.update(phase="reconcile", pending={})
        save(state)
        if result.get("rejected_item_list") or len(accepted) != len(pending):
            raise ContractError("KNOWLEDGE_IMPORT_REJECTED")
        missing = [source for source in desired if source not in state["docs"]]
    if missing:
        return {"status": "KNOWLEDGE_UPLOAD_REQUIRED", "knowledge_revision": wanted, "missing_sources": missing[:5]}
    if not desired:
        state["phase"] = "empty"
        save(state)
        return {"status": "KNOWLEDGE_EMPTY", "knowledge_revision": wanted}
    rows = documents(sdk, state["kb_id"])
    if any(row.get("status") == 2 for row in rows):
        return {"status": "KNOWLEDGE_PENDING", "knowledge_revision": wanted}
    if any(row.get("status") != 0 for row in rows):
        raise ContractError("KNOWLEDGE_IMPORT_REJECTED")
    state["phase"] = "ready"
    save(state)
    return {"status": "KNOWLEDGE_READY", "knowledge_revision": wanted, "kb_id": ready(sdk, state, wanted)}
