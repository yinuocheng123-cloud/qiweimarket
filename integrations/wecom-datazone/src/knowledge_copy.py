"""One application-owned runtime copy per verified corp/agent. No chat input."""
import hashlib
import json
import re

from core import ContractError


def revision(value):
    if not isinstance(value, str) or not re.fullmatch(r"[a-f0-9]{64}", value):
        raise ContractError("KNOWLEDGE_REVISION_INVALID")
    return value


def call(sdk, method, body):
    result = json.loads(getattr(sdk, method)(json.dumps(body, separators=(",", ":"))))
    if not isinstance(result, dict) or result.get("errcode") != 0:
        raise ContractError("KNOWLEDGE_SYNC_FAILED")
    return result


def documents(sdk, kb_id):
    result = call(sdk, "knowledge_base_detail", {"kb_id": kb_id})
    rows = result.get("doc_list")
    if not isinstance(rows, list) or any(not isinstance(row, dict) or "docid" not in row for row in rows):
        raise ContractError("KNOWLEDGE_SYNC_FAILED")
    return rows


def ready(sdk, state, wanted):
    if not state or state.get("revision") != wanted or state.get("phase") != "ready":
        raise ContractError("KNOWLEDGE_NOT_READY")
    rows = documents(sdk, state["kb_id"])
    if len(rows) != 1 or str(rows[0]["docid"]) != str(state.get("docid")) or rows[0].get("status") != 0:
        raise ContractError("KNOWLEDGE_NOT_READY")
    return state["kb_id"]


def reconcile(sdk, scope, value, load, save):
    wanted = revision(value.get("knowledge_revision"))
    empty = value.get("empty")
    if not isinstance(empty, bool):
        raise ContractError("KNOWLEDGE_REVISION_INVALID")
    state = load() or {}
    name = "MC-" + hashlib.sha256(json.dumps(scope).encode()).hexdigest()[:12]
    if state.get("phase") == "create_unknown":
        # Recover a lost create response without creating another KB.
        matches = [row for row in call(sdk, "knowledge_base_list", {}).get("kb_info_list", []) if row.get("kb_name") == name]
        if len(matches) != 1 or not matches[0].get("kb_id"):
            raise ContractError("KNOWLEDGE_SYNC_UNKNOWN")
        state.update(kb_id=matches[0]["kb_id"], phase="recover")
        save(state)
    # A delayed upload must not replace a newer reconcile operation.
    media = value.get("file_media_id")
    if media and (state.get("revision") != wanted or state.get("phase") != "upload"):
        raise ContractError("KNOWLEDGE_REVISION_CHANGED")
    if state.get("revision") != wanted:
        if media:
            raise ContractError("KNOWLEDGE_REVISION_CHANGED")
        state = {**state, "revision": wanted, "phase": "remove", "empty": empty}
        save(state)  # invalidate before any provider mutation
    if state.get("empty") != empty:
        raise ContractError("KNOWLEDGE_REVISION_CHANGED")
    if state.get("phase") in ("remove", "recover"):
        if state.get("kb_id"):
            rows = documents(sdk, state["kb_id"])
            if rows:
                call(sdk, "knowledge_base_remove_doc", {"kb_id": state["kb_id"], "docid_list": [row["docid"] for row in rows]})
            if documents(sdk, state["kb_id"]):
                raise ContractError("KNOWLEDGE_REMOVAL_PENDING")
        state.update(phase="empty" if empty else "upload", docid=None)
        save(state)
    if state.get("phase") == "empty":
        if state.get("kb_id") and documents(sdk, state["kb_id"]):
            raise ContractError("KNOWLEDGE_NOT_READY")
        return {"status": "KNOWLEDGE_EMPTY", "knowledge_revision": wanted}
    if state.get("phase") == "upload":
        if not media:
            return {"status": "KNOWLEDGE_UPLOAD_REQUIRED", "knowledge_revision": wanted}
        if not isinstance(media, str) or not 1 <= len(media) <= 1024:
            raise ContractError("KNOWLEDGE_SYNC_FAILED")
        doc = {"doc_name": "marketclaw-effective.docx", "type": 6, "file_media_id": media}
        if state.get("kb_id"):
            state["phase"] = "add_unknown"
            save(state)
            result = call(sdk, "knowledge_base_add_doc", {"kb_id": state["kb_id"], "doc_list": [doc]})
        else:
            state["phase"] = "create_unknown"
            save(state)
            result = call(sdk, "knowledge_base_create", {"kb_name": name, "doc_list": [doc]})
            if not isinstance(result.get("kb_id"), str) or not result["kb_id"]:
                raise ContractError("KNOWLEDGE_SYNC_FAILED")
            state["kb_id"] = result["kb_id"]
        rows = result.get("doc_list", [])
        if result.get("rejected_item_list") or len(rows) != 1 or "docid" not in rows[0]:
            state["phase"] = "remove"
            save(state)
            raise ContractError("KNOWLEDGE_IMPORT_REJECTED")
        state.update(docid=rows[0]["docid"], phase="pending")
        save(state)
    if state.get("phase") == "add_unknown":
        # Do not retry a mutation whose result is unknown. Remove possible partial
        # content before permitting another upload on the next call.
        state["phase"] = "remove"
        save(state)
        raise ContractError("KNOWLEDGE_SYNC_UNKNOWN")
    if state.get("phase") == "pending":
        rows = documents(sdk, state["kb_id"])
        if len(rows) != 1 or str(rows[0]["docid"]) != str(state.get("docid")):
            raise ContractError("KNOWLEDGE_NOT_READY")
        if rows[0].get("status") == 2:
            return {"status": "KNOWLEDGE_PENDING", "knowledge_revision": wanted}
        if rows[0].get("status") != 0:
            state["phase"] = "remove"
            save(state)
            raise ContractError("KNOWLEDGE_IMPORT_REJECTED")
        state["phase"] = "ready"
        save(state)
    kb_id = ready(sdk, state, wanted)
    return {"status": "KNOWLEDGE_READY", "knowledge_revision": wanted, "kb_id": kb_id}
