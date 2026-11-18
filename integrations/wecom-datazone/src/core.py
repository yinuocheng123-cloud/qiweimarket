import json
import hashlib
import re
import time


MAX_SYNC_BATCH = 200
MAX_CURRENT_MESSAGES = 30
SUPPORTED_MESSAGE_TYPES = {1, 6, 21}
# Official sync_msg identities: employee=1, external contact=2, robot=3.
EMPLOYEE = 1
EXTERNAL_CONTACT = 2
ANALYSIS_LIMITS = {
    "intent_label": 40,
    "judgment": 160,
    "next_action": 160,
    "risk": 160,
}


class ContractError(ValueError):
    def __init__(self, code):
        super().__init__(code)
        self.code = code


def require_text(value, code, maximum=128):
    if not isinstance(value, str):
        raise ContractError(code)
    value = value.strip()
    if not value or len(value.encode("utf-8")) > maximum:
        raise ContractError(code)
    return value


def parse_application_input(raw):
    try:
        parsed = json.loads(raw)
    except (TypeError, ValueError):
        raise ContractError("INVALID_JSON")
    value = parsed.get("input") if isinstance(parsed, dict) else None
    if not isinstance(value, dict):
        raise ContractError("INVALID_INPUT")
    action = require_text(value.get("action"), "INVALID_ACTION", 64)
    return action, value


def is_exact_single_conversation(message, member_userid, external_userid):
    if not isinstance(message, dict) or message.get("chatid"):
        return False
    sender = message.get("sender")
    receivers = message.get("receiver_list")
    if not isinstance(sender, dict) or not isinstance(receivers, list):
        return False
    return (sender.get("type") == EXTERNAL_CONTACT and sender.get("id") == external_userid
            and len(receivers) == 1 and isinstance(receivers[0], dict)
            and receivers[0].get("type") == EMPLOYEE and receivers[0].get("id") == member_userid)


def prepare_current_messages(sync_response, member_userid, external_userid):
    if not isinstance(sync_response, dict) or sync_response.get("errcode") != 0:
        raise ContractError("CHATDATA_SYNC_FAILED")
    raw_messages = sync_response.get("msg_list")
    if not isinstance(raw_messages, list):
        raise ContractError("INVALID_MESSAGE_BATCH")
    # A token is a rate-limit credential, not a cursor. A partial first batch
    # cannot prove that the current customer's latest message has been found.
    if sync_response.get("has_more") not in (0, 1, False, True):
        raise ContractError("INVALID_MESSAGE_BATCH")
    if sync_response.get("has_more"):
        raise ContractError("MESSAGE_BATCH_INCOMPLETE")
    selected = []
    for message in raw_messages:
        if not is_exact_single_conversation(message, member_userid, external_userid):
            continue
        if message.get("msgtype") not in SUPPORTED_MESSAGE_TYPES:
            continue
        encrypt_info = message.get("service_encrypt_info")
        if not isinstance(encrypt_info, dict):
            raise ContractError("INVALID_MESSAGE_KEYS")
        msgid = message.get("msgid")
        encrypted_key = encrypt_info.get("encrypted_secret_key")
        public_key_ver = encrypt_info.get("public_key_ver")
        if not isinstance(msgid, str) or not msgid or not isinstance(encrypted_key, str) or not encrypted_key:
            raise ContractError("INVALID_MESSAGE_KEYS")
        if not isinstance(message.get("send_time"), int) or message["send_time"] <= 0 or not isinstance(public_key_ver, int) or public_key_ver <= 0:
            raise ContractError("INVALID_MESSAGE_KEYS")
        selected.append({
            "msgid": msgid,
            "send_time": int(message.get("send_time") or 0),
            "msgtype": int(message.get("msgtype") or 0),
            "sender_type": int((message.get("sender") or {}).get("type") or 0),
            "encrypted_secret_key": encrypted_key,
            "public_key_ver": int(public_key_ver or 0),
        })
    selected = list({item["msgid"]: item for item in selected}.values())
    selected.sort(key=lambda item: (item["send_time"], item["msgid"]))
    selected = selected[-MAX_CURRENT_MESSAGES:]
    return {
        "status": "KEYS_REQUIRED" if selected else "NO_CURRENT_CONVERSATION_MESSAGES",
        "message_count": len(selected),
        "messages": selected,
        "has_more": bool(sync_response.get("has_more")),
        "scope": "EXACT_SINGLE_CONVERSATION",
    }


def build_model_request(value):
    model_ability_id = require_text(value.get("model_ability_id"), "INVALID_MODEL_ABILITY_ID", 128)
    messages = value.get("messages")
    if not isinstance(messages, list) or not 1 <= len(messages) <= MAX_CURRENT_MESSAGES:
        raise ContractError("INVALID_MESSAGE_KEYS")
    normalized = []
    seen = set()
    for item in messages:
        if not isinstance(item, dict):
            raise ContractError("INVALID_MESSAGE_KEYS")
        msgid = require_text(item.get("msgid"), "INVALID_MESSAGE_KEYS", 256)
        secret_key = require_text(item.get("secret_key"), "INVALID_MESSAGE_KEYS", 2048)
        if msgid in seen:
            continue
        seen.add(msgid)
        normalized.append({"msgid": msgid, "encrypt_info": {"secret_key": secret_key}})
    request = {
        "ability_id": model_ability_id,
        "msg_list": normalized,
        "need_think_result": False,
    }
    retrieved = value.get("retrieved_knowledge_list", [])
    if not isinstance(retrieved, list) or len(retrieved) > 30:
        raise ContractError("INVALID_RETRIEVED_KNOWLEDGE")
    normalized_knowledge = []
    for item in retrieved:
        if not isinstance(item, dict):
            raise ContractError("INVALID_RETRIEVED_KNOWLEDGE")
        normalized_knowledge.append({
            "fragment": require_text(item.get("fragment"), "INVALID_RETRIEVED_KNOWLEDGE", 16000),
            "ref_id": require_text(item.get("ref_id"), "INVALID_RETRIEVED_KNOWLEDGE", 256),
        })
    if normalized_knowledge:
        if sum(len(item["fragment"]) for item in normalized_knowledge) > 20000:
            raise ContractError("KNOWLEDGE_INPUT_TOO_LARGE")
        context = value.get("document_context")
        if not isinstance(context, dict):
            raise ContractError("KNOWLEDGE_CONTEXT_REQUIRED")
        request["doc_retrieval_params"] = {
            "oper_userid": require_text(context.get("oper_userid"), "KNOWLEDGE_CONTEXT_REQUIRED", 128),
            "user_doc_ticket": require_text(context.get("user_doc_ticket"), "KNOWLEDGE_CONTEXT_REQUIRED", 2048),
            "retrieved_knowledge_list": normalized_knowledge,
        }
    model_id = value.get("model_id")
    if model_id is not None:
        request["model_id"] = require_text(model_id, "INVALID_MODEL_ID", 128)
    kb_id = value.get("knowledge_base_id")
    if kb_id is not None:
        request["kb_id"] = require_text(kb_id, "INVALID_KNOWLEDGE_BASE_ID", 128)
    if not normalized_knowledge and not kb_id:
        raise ContractError("KNOWLEDGE_SOURCE_REQUIRED")
    return request


def validate_analysis_result(model_response):
    if not isinstance(model_response, dict) or model_response.get("errcode") != 0 or model_response.get("fail_list") or model_response.get("filtered_doc_list") or model_response.get("filtered_content_list"):
        raise ContractError("MODEL_RESULT_FAILED")
    status = model_response.get("status")
    if status == 0:
        return {"status": "ANALYSIS_PENDING"}
    if status != 1:
        raise ContractError("MODEL_RESULT_FAILED")
    response_data = model_response.get("response_data")
    try:
        analysis = json.loads(response_data) if isinstance(response_data, str) else response_data
    except ValueError:
        raise ContractError("INVALID_MODEL_OUTPUT")
    if not isinstance(analysis, dict) or set(analysis.keys()) != set(ANALYSIS_LIMITS.keys()) | {"reply_options"}:
        raise ContractError("INVALID_MODEL_OUTPUT")
    safe = {}
    for key, maximum in ANALYSIS_LIMITS.items():
        safe[key] = require_text(analysis.get(key), "INVALID_MODEL_OUTPUT", maximum * 4)
        if len(safe[key]) > maximum:
            raise ContractError("INVALID_MODEL_OUTPUT")
    options = analysis.get("reply_options")
    if not isinstance(options, list) or len(options) != 3:
        raise ContractError("INVALID_MODEL_OUTPUT")
    normalized = []
    for option, level in zip(options, ("稳妥回应", "价值沟通", "推进下一步")):
        failed = {"level": level, "text": "", "source_refs": [], "status": "failed"}
        try:
            if not isinstance(option, dict) or set(option) - {"level", "text", "source_refs", "status"} or option.get("level") != level:
                raise ContractError("INVALID_MODEL_OUTPUT")
            status = option.get("status", "ready")
            if status in ("failed", "insufficient_evidence"):
                normalized.append(dict(failed, status=status))
                continue
            if status != "ready":
                raise ContractError("INVALID_MODEL_OUTPUT")
            text = require_text(option.get("text"), "INVALID_MODEL_OUTPUT", 1200)
            if not 20 <= len(text) <= 300:
                raise ContractError("INVALID_MODEL_OUTPUT")
            refs = option.get("source_refs")
            if not isinstance(refs, list) or len(refs) > 5:
                raise ContractError("INVALID_MODEL_OUTPUT")
            if not refs:
                normalized.append(dict(failed, status="insufficient_evidence"))
                continue
            clean_refs = []
            for ref in refs:
                if not isinstance(ref, dict) or set(ref) != {"source_id", "content_hash"}:
                    raise ContractError("INVALID_MODEL_OUTPUT")
                source_id = require_text(ref.get("source_id"), "INVALID_MODEL_OUTPUT", 128)
                content_hash = require_text(ref.get("content_hash"), "INVALID_MODEL_OUTPUT", 64)
                if len(content_hash) != 64 or any(c not in "0123456789abcdef" for c in content_hash):
                    raise ContractError("INVALID_MODEL_OUTPUT")
                # Source identity/version are checked separately; never proof of factual support.
                clean_refs.append({"source_id": source_id, "content_hash": content_hash})
            normalized.append({"level": level, "text": text, "source_refs": clean_refs, "status": "ready"})
        except ContractError:
            normalized.append(failed)
    for i, option in enumerate(normalized):
        if option["text"] and any(i != j and option["text"] == other["text"] for j, other in enumerate(normalized)):
            option["status"] = "failed"
    for option in normalized:
        if option["status"] != "ready":
            option["text"], option["source_refs"] = "", []
    safe["reply_options"] = normalized
    return {"status": "ANALYSIS_READY", "analysis": safe}


def parse_conversation_event(raw):
    try:
        event = json.loads(raw)
    except (TypeError, ValueError):
        raise ContractError("INVALID_EVENT")
    if not isinstance(event, dict) or event.get("event_type") != "conversation_new_message":
        raise ContractError("UNSUPPORTED_EVENT")
    detail = event.get("conversation_new_message")
    if not isinstance(detail, dict):
        raise ContractError("INVALID_EVENT")
    token = require_text(detail.get("token"), "INVALID_EVENT", 128)
    timestamp = event.get("timestamp")
    if not isinstance(timestamp, int) or isinstance(timestamp, bool) or timestamp <= 0:
        raise ContractError("INVALID_EVENT")
    return {"event_type": "conversation_new_message", "timestamp": timestamp, "token": token}


LEGACY_ANALYSIS_LIMITS = {
    "intent_label": 40,
    "judgment": 160,
    "recommended_reply": 150,
    "next_action": 160,
    "risk": 160,
}

def validate_legacy_analysis_result(model_response):
    if not isinstance(model_response, dict) or model_response.get("errcode") != 0 or model_response.get("fail_list") or model_response.get("filtered_doc_list") or model_response.get("filtered_content_list"):
        raise ContractError("MODEL_RESULT_FAILED")
    status = model_response.get("status")
    if status == 0:
        return {"status": "ANALYSIS_PENDING"}
    if status != 1:
        raise ContractError("MODEL_RESULT_FAILED")
    response_data = model_response.get("response_data")
    try:
        analysis = json.loads(response_data) if isinstance(response_data, str) else response_data
    except ValueError:
        raise ContractError("INVALID_MODEL_OUTPUT")
    if not isinstance(analysis, dict) or set(analysis.keys()) != set(LEGACY_ANALYSIS_LIMITS.keys()):
        raise ContractError("INVALID_MODEL_OUTPUT")
    safe = {}
    for key, maximum in LEGACY_ANALYSIS_LIMITS.items():
        safe[key] = require_text(analysis.get(key), "INVALID_MODEL_OUTPUT", maximum * 4)
        if len(safe[key]) > maximum:
            raise ContractError("INVALID_MODEL_OUTPUT")
        if key == "recommended_reply" and len(safe[key]) < 30:
            raise ContractError("INVALID_MODEL_OUTPUT")
    return {"status": "ANALYSIS_READY", "analysis": safe}


LEGACY_CONTRACT = "legacy-v1"
PILOT_CONTRACT = "three-strategy-v4"


def analysis_contract(value):
    contract = value.get("contract_version", LEGACY_CONTRACT)
    if contract not in (LEGACY_CONTRACT, PILOT_CONTRACT):
        raise ContractError("PROTOCOL_MISMATCH")
    return contract


def validate_versioned_analysis_result(response, contract, documents=None):
    if contract == LEGACY_CONTRACT:
        return validate_legacy_analysis_result(response)
    if contract != PILOT_CONTRACT:
        raise ContractError("PROTOCOL_MISMATCH")
    sample_model = None
    if isinstance(response, dict) and response.get("errcode") == 0 and response.get("status") == 1:
        data = response.get("response_data")
        try:
            data = json.loads(data) if isinstance(data, str) else data
        except ValueError:
            raise ContractError("INVALID_MODEL_OUTPUT")
        if isinstance(data, dict) and ("recommended_reply" in data or "reply_options" not in data):
            raise ContractError("PROTOCOL_MISMATCH")
        if not isinstance(data, dict) or "matte_sample_model" not in data:
            raise ContractError("INVALID_MODEL_OUTPUT")
        # The pilot model receives the job's grant-checked customer messages.
        # Keep its bounded intent signal private and independent of sales copy.
        data = dict(data)
        sample_model = data.pop("matte_sample_model")
        if sample_model is not None and (
            not isinstance(sample_model, str) or not re.fullmatch(r"[A-Z][A-Z0-9-]{0,15}", sample_model)
        ):
            raise ContractError("INVALID_MODEL_OUTPUT")
        response = dict(response, response_data=data)
    result = validate_analysis_result(response)
    return guard_private_sources(result, documents, sample_model)

def source_documents(value):
    """Private request context from the verified application, never public output."""
    rows = value.get("source_documents")
    if not isinstance(rows, list) or not 1 <= len(rows) <= 1000:
        raise ContractError("KNOWLEDGE_SOURCE_REQUIRED")
    result, seen, size = [], set(), 0
    for row in rows:
        if not isinstance(row, dict) or set(row) != {"source_id", "content_hash", "text"}:
            raise ContractError("KNOWLEDGE_SOURCE_INVALID")
        ident, digest, text = row["source_id"], row["content_hash"], row["text"]
        if not isinstance(ident, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", ident) or ident in seen:
            raise ContractError("KNOWLEDGE_SOURCE_INVALID")
        if not isinstance(text, str) or not text.strip() or not isinstance(digest, str) or hashlib.sha256(text.encode()).hexdigest() != digest:
            raise ContractError("KNOWLEDGE_SOURCE_INVALID")
        size += len(text.encode())
        if size > 700000:
            raise ContractError("KNOWLEDGE_INPUT_TOO_LARGE")
        seen.add(ident)
        result.append(dict(row))
    return result


def guard_private_sources(result, documents, sample_model):
    """Source/raw-copy/risky-literal checks stay inside Zone; not semantic proof."""
    if result["status"] != "ANALYSIS_READY":
        return result
    documents = source_documents({"source_documents": documents})
    by_id = {row["source_id"]: row for row in documents}
    # Conservative contiguous-copy guard. It does not prove absence of all forms
    # of leakage or semantic fidelity; human review and real acceptance remain.
    snippets = {row["text"][i:i+12] for row in documents for i in range(max(0, len(row["text"])-11))}
    def copied(text):
        return any(row["text"] in text for row in documents) or any(text[i:i+12] in snippets for i in range(max(0, len(text)-11)))
    analysis = result["analysis"]
    if any(copied(analysis[key]) for key in ANALYSIS_LIMITS):
        raise ContractError("MODEL_OUTPUT_NOT_ALLOWED")
    has_matte_sample = False
    for option in analysis["reply_options"]:
        if option["status"] != "ready":
            continue
        refs = option["source_refs"]
        matched = [by_id.get(ref["source_id"]) for ref in refs]
        valid = all(row and row["content_hash"] == ref["content_hash"] for row, ref in zip(matched, refs))
        evidence = "\n".join(row["text"] for row in matched if row)
        claims = [claim.strip() for claim in re.split(r"[。！？!?\n]", option["text"]) if claim.strip()]
        unsupported = any(re.search(r"[0-9０-９]|报价|折扣|库存|交期|保证|承诺|认证|检测结果|产品参数", claim) and claim not in evidence for claim in claims)
        if not valid or unsupported or copied(option["text"]):
            option.update(text="", source_refs=[], status="failed")
        elif sample_model is not None:
            has_matte_sample |= ground_panel_sample(option, sample_model, matched, copied)
    if sample_model is not None:
        analysis.update(
            next_action="先核实哑光小样的获取方式" if has_matte_sample else "先核实哑光选项及能否提供对应小样",
            risk="确认获取方式前，避免承诺寄送、自提、费用或时效。",
        )
        if any(copied(analysis[key]) for key in ANALYSIS_LIMITS):
            raise ContractError("MODEL_OUTPUT_NOT_ALLOWED")
    return result


# The conversation supplies a model code only. Each draft must establish that
# it is a panel and verify its surface/sample facts from the task's sources.
def ground_panel_sample(option, panel, matched, copied):
    selected = []
    surfaces = set()
    sample = False
    for row in matched:
        document = re.sub(r"\s+", "", row["text"])
        fact = re.fullmatch(
            rf"(?:测试款)?{re.escape(panel)}型护墙板可选(哑光和半哑光|哑光|半哑光)。"
            r"(企业可提供对应表面效果的小样。)?",
            document,
        )
        if not fact:
            continue
        selected.append({"source_id": row["source_id"], "content_hash": row["content_hash"]})
        surfaces.update(fact[1].split("和"))
        sample |= "哑光" in fact[1].split("和") and bool(fact[2])
    if "哑光" not in surfaces:
        option.update(text="", source_refs=[], status="insufficient_evidence")
        return False

    surface_reply = f"{panel}型护墙板有哑光可选"
    if "半哑光" in surfaces:
        surface_reply += "，也可以选半哑光"
    if sample:
        drafts = {
            "稳妥回应": surface_reply + "。我们有对应的小样，可以先看实物。",
            "价值沟通": "可以先看看哑光小样，再根据实物判断表面效果是否符合您的预期。",
            "推进下一步": "我先核实哑光小样的获取方式，确认后再告诉您怎么拿到小样。",
        }
    else:
        drafts = {
            "稳妥回应": surface_reply + "。我先确认是否有对应的小样可以看。",
            "价值沟通": surface_reply + "。如果能拿到小样，您可以先看实物效果再决定。",
            "推进下一步": surface_reply + "。我先核实能否提供小样，再确认获取方式。",
        }
    draft = drafts[option["level"]]
    if copied(draft):
        option.update(text="", source_refs=[], status="failed")
        return False
    option.update(text=draft, source_refs=selected)
    return sample
