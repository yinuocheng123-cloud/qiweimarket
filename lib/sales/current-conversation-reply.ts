import { beginGate2Trace, gate2Enabled } from "@/lib/wecom/callback-observability";
import { ensureDataZoneKnowledge, assertKnowledgeCurrent, resolveDataZoneCitations, type KnowledgeSnapshot } from "@/lib/wecom/datazone-knowledge";
import { prisma } from "@/lib/prisma";
import { configuredSuiteId } from "@/lib/wecom/configuration";
import { getVerifiedExternalContact } from "@/lib/wecom/provider-client";
import { decryptWecomCredential } from "@/lib/wecom/secret-store";
import {
  assertDataZoneAvailable, dataZoneConfiguration, callDataZoneProgram, DATAZONE_ABILITIES, DATAZONE_REPLY_CONTRACT,
  DataZoneError, decryptDataZoneSecretKey, parseAnalysis, parsePreparedMessages,
  safeDataZoneError, opaqueHash, type DataZoneAnalysis
} from "@/lib/wecom/datazone-client";
import { SalesFlowError } from "@/lib/sales/api-error";

type Actor = { enterpriseId: string; userId: string; role: string };
const pilotFields = ["enterpriseId", "userId", "suiteId", "corpId", "agentId", "wecomUserId"] as const;
type PilotScope = Record<typeof pilotFields[number], string>;

function readPilotScope(actor: Actor): PilotScope | null {
  try {
    const value = JSON.parse(process.env.WECOM_DATAZONE_PILOT_JSON || "null");
    // The existing explicit grants admit callers to the same shared engine.
    // A legacy single grant remains valid; no tenant gets implicit access.
    const grants = Array.isArray(value) ? value : [value];
    if (!grants.length || !grants.every(grant => grant && typeof grant === "object" && !Array.isArray(grant)
      && Object.keys(grant).length === pilotFields.length
      && pilotFields.every(key => Object.hasOwn(grant, key) && typeof grant[key] === "string" && /^[^\s]{1,128}$/u.test(grant[key])))) return null;
    const matches = grants.filter(grant => grant.enterpriseId === actor.enterpriseId && grant.userId === actor.userId);
    return matches.length === 1 ? matches[0] : null;
  } catch {
    return null;
  }
}

function pilotDenied() {
  return new SalesFlowError("DATAZONE_PILOT_MEMBER_FORBIDDEN", 403, "自动读取仅对已授权的指定试点销售账号开放");
}

const WINDOW_MS = 10 * 60_000;
const LEASE_MS = 60_000;
const progress = () => ({ status: "ANALYZING" as const, autoChatReadStatus: "PROCESSING", manualPasteRequired: false, autoSend: false });

export function publicAnalysis(id: string, messageId: string, analysis: DataZoneAnalysis, reused: boolean, sources: KnowledgeSnapshot["rows"], enterpriseId: string) {
  const modes = ["short", "standard", "detailed"] as const;
  const checked = analysis.reply_options.map(option => {
    if (option.status !== "ready") return { ...option, citations: [] };
    try {
      const citations = resolveDataZoneCitations(sources, option.source_refs, enterpriseId);
      return { ...option, citations };
    } catch { return { ...option, text: "", source_refs: [], status: "failed" as const, citations: [] }; }
  });
  const customerReply = Object.fromEntries(checked.map((option, index) => [modes[index], option.text]));
  const optionCitations = Object.fromEntries(checked.map((option, index) => [modes[index], option.citations]));
  const optionStatus = Object.fromEntries(checked.map((option, index) => [modes[index], option.status]));
  return {
    customerReply, optionCitations, optionStatus, replyContract: DATAZONE_REPLY_CONTRACT,
    status: "READY" as const, smartReplyId: id, messageId, reused,
    analysis: { intentLabel: analysis.intent_label, judgment: analysis.judgment,
      recommendedReply: customerReply.standard, knowledgeCitations: optionCitations.standard, nextAction: analysis.next_action, risk: analysis.risk },
    knowledgeCitationStatus: checked.every(option => option.status === "ready") ? "SOURCE_VERSION_MATCHED_NOT_CONTENT_VERIFIED" : "PARTIAL_OR_UNVERIFIED",
    autoChatReadStatus: "GENERATED", manualPasteRequired: false, autoSend: false
  };
}

function taskKnowledgeRevision(value: string, current: string) {
  let revision: unknown;
  try { revision = JSON.parse(value).knowledge_revision; } catch { /* Legacy/unbound tasks fail closed. */ }
  if (revision !== current) throw new DataZoneError("DATAZONE_KNOWLEDGE_REVISION_CHANGED");
  return current;
}

function parseStored(value: string, current: string) {
  taskKnowledgeRevision(value, current);
  const parsed = parseAnalysis({ status: "ANALYSIS_READY", analysis: JSON.parse(value) });
  if (parsed.status !== "ready") throw new DataZoneError("DATAZONE_RESULT_FAILED");
  return parsed.analysis;
}

export async function currentConversationReply(actor: Actor, input: { customerId: string; externalUserId: string; regenerate?: boolean; observeOnly?: boolean }, signal?: AbortSignal) {
  const assertOpen = () => { if (signal?.aborted) throw new DataZoneError("DATAZONE_CONVERSATION_CLOSED"); };
  const gate2 = beginGate2Trace();
  const modelResponse: {httpStatus?: number; tencentCode?: number} = {};
  let jobReported = false;
  let receiptId = "";
  let receiptStatus = "prepare_failed";
  try {
    assertOpen();
    const pilot = readPilotScope(actor);
    const suiteId = configuredSuiteId();
    if (!pilot || actor.role !== "sales" || actor.enterpriseId !== pilot.enterpriseId || actor.userId !== pilot.userId || suiteId !== pilot.suiteId) {
      throw pilotDenied();
    }
    const bindings = await prisma.wecomEmployeeBinding.findMany({
      where: { suiteId, enterpriseId: actor.enterpriseId, userId: actor.userId,
        authorization: { authorizationStatus: "active", cancelledAt: null, agentId: pilot.agentId, enterprise: { enterpriseStatus: "active" } } }, take: 2
    });
    if (bindings.length !== 1) throw pilotDenied();
    const binding = bindings[0];
    if (binding.corpId !== pilot.corpId || binding.wecomUserId !== pilot.wecomUserId) throw pilotDenied();
    gate2.scope(binding.corpId);
    const customer = await prisma.customer.findFirst({
      where: { id: input.customerId, enterpriseId: actor.enterpriseId, wecomExternalUserId: input.externalUserId, businessPack: { enabled: true } },
      select: { id: true }
    });
    if (!customer) throw new SalesFlowError("CONTEXT_CHANGED", 409, "当前企业微信客户与 MarketClaw 客户不一致");
    // Reuse official follow_user verification; browser IDs alone grant nothing.
    assertOpen();
    await getVerifiedExternalContact(binding.corpId, binding.wecomUserId, input.externalUserId);
    assertOpen();
    // Keep message identity stable across knowledge edits so an existing task cannot be duplicated.
    const conversationScope = opaqueHash(JSON.stringify([DATAZONE_REPLY_CONTRACT, actor.enterpriseId, actor.userId, binding.suiteId, binding.corpId, binding.wecomUserId, input.externalUserId]));
    const scope = { enterpriseId: actor.enterpriseId, customerId: customer.id, conversationScope };
    const zoneScope = { member_userid: binding.wecomUserId, external_userid: input.externalUserId };
    const latest = await prisma.wecomSmartReplyResult.findFirst({ where: scope, orderBy: [{ messageSentAt: "desc" }, { createdAt: "desc" }] });
    const prepareScope = { ...scope, conversationScope: `prepare:${conversationScope}` };
    // A notification token is a rate-limit credential, not a message cursor.
    // The existing Zone adapter scans to has_more=false, so a burst needs only
    // the newest valid token. The actual message IDs below decide AI work.
    const notification = latest?.status === "pending" && !input.observeOnly ? null : await prisma.wecomDataZoneNotification.findFirst({
      where: { enterpriseId: actor.enterpriseId, suiteId, corpId: binding.corpId, receivedAt: { gt: new Date(Date.now() - WINDOW_MS) } },
      orderBy: [{ receivedAt: "desc" }, { id: "desc" }]
    });
    if (notification && gate2Enabled()) {
      try { gate2.bind(binding.corpId, decryptWecomCredential(notification.notifyIdCiphertext)); }
      catch { gate2.emit("EMPLOYEE_MAPPING_RESULT", "ERROR", {errorCode: "NOTIFICATION_BIND_FAILED"}); }
    }
    const prepareMessageId = notification ? `prepare:${opaqueHash(`${conversationScope}:${notification.notifyIdHash}`)}` : "";
    const receipt = notification ? await prisma.wecomSmartReplyResult.findFirst({ where: { ...prepareScope, messageId: prepareMessageId } }) : null;
    if (input.observeOnly) {
      // Read-only eligibility check: never sync knowledge, prepare, or call AI.
      const pending = latest?.status === "pending" || receipt?.status === "syncing" || receipt?.status === "preparing";
      // Completing an older job must not acknowledge a newer notification that
      // arrived during that job; its own cursor must still wake the next pass.
      const workKey = latest?.status === "pending" ? `analysis:${latest.id}` : notification ? prepareMessageId : latest?.id || "";
      return { status: "OBSERVED" as const, workKey, pending, autoSend: false };
    }
    assertOpen();
    await assertDataZoneAvailable(binding.corpId);
    assertOpen();
    const configuration = dataZoneConfiguration(binding.corpId);
    const knowledge = await ensureDataZoneKnowledge(actor.enterpriseId, binding.corpId, signal);
    assertOpen();
    const publish = async (id: string, messageId: string, analysis: DataZoneAnalysis, reused: boolean) => {
      await assertKnowledgeCurrent(actor.enterpriseId, knowledge.revision);
      assertOpen();
      return publicAnalysis(id, messageId, analysis, reused, knowledge.sources, actor.enterpriseId);
    };
    if (input.regenerate) throw new SalesFlowError("REGENERATE_UNAVAILABLE", 409, "本轮仅自动处理新消息，不重复提交已生成的模型任务");
    if (latest?.status === "pending") {
      let taskRevision: string;
      try { taskRevision = taskKnowledgeRevision(latest.analysisJson, knowledge.revision); }
      catch (error) {
        await prisma.wecomSmartReplyResult.updateMany({ where: { id: latest.id, ...scope, status: "pending" }, data: { status: "failed" } });
        throw error;
      }
      if (Date.now() - latest.createdAt.getTime() >= WINDOW_MS) {
        await prisma.wecomSmartReplyResult.updateMany({ where: { id: latest.id, ...scope, status: "pending" }, data: { status: "failed" } });
        throw new DataZoneError("DATAZONE_ANALYSIS_TIMEOUT");
      }
      if (!latest.jobId) return progress();
      gate2.emit("ANALYSIS_JOB_OBSERVED", "RECEIVED", {jobId: latest.jobId});
      const result = parseAnalysis(await callDataZoneProgram(binding.corpId, DATAZONE_ABILITIES.result, { action: "get_analysis", contract_version: DATAZONE_REPLY_CONTRACT, knowledge_revision: taskRevision, jobid: latest.jobId, ...zoneScope }, "", undefined, signal));
      if (result.status === "pending") return progress();
      await assertKnowledgeCurrent(actor.enterpriseId, taskRevision);
      await prisma.wecomSmartReplyResult.updateMany({ where: { id: latest.id, ...scope, status: "pending" }, data: { status: "ready", analysisJson: JSON.stringify({ ...result.analysis, knowledge_revision: taskRevision }) } });
      return await publish(latest.id, latest.messageId, result.analysis, false);
    }
    if (!notification || receipt?.status === "prepared") {
      if (latest?.status === "ready") return await publish(latest.id, latest.messageId, parseStored(latest.analysisJson, knowledge.revision), true);
      if (receipt?.status === "prepared" && !latest) return { status: "WAITING_FOR_CUSTOMER_MESSAGE" as const, autoSend: false };
      throw new DataZoneError(latest?.status === "failed" ? "DATAZONE_ANALYSIS_FAILED" : "DATAZONE_NO_NOTIFICATION");
    }
    // Reuse the existing result ledger for a separate, per-conversation prepare
    // receipt. A short row lock serializes claims across tabs and app processes;
    // provider calls never run inside this transaction. Other customers retain
    // access to the same notification, whose global row is never consumed.
    const claimed = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "Customer" WHERE "id" = ${customer.id} AND "enterpriseId" = ${actor.enterpriseId} FOR UPDATE`;
      assertOpen();
      const active = await tx.wecomSmartReplyResult.findFirst({ where: { ...prepareScope, status: "preparing" } });
      if (active) {
        if (Date.now() - active.updatedAt.getTime() >= LEASE_MS) throw new DataZoneError("DATAZONE_PREPARE_UNCERTAIN");
        return null;
      }
      if (await tx.wecomSmartReplyResult.findFirst({ where: { ...scope, status: "pending" } })) return null;
      const unique = { ...prepareScope, messageId: prepareMessageId };
      const existing = await tx.wecomSmartReplyResult.findFirst({ where: unique });
      if (existing?.status === "prepared") return null;
      if (existing?.status === "prepare_failed") throw new DataZoneError("DATAZONE_PREPARE_UNCERTAIN");
      if (existing) return tx.wecomSmartReplyResult.update({ where: { id: existing.id }, data: { status: "preparing" } });
      return tx.wecomSmartReplyResult.create({ data: { ...unique, status: "preparing", analysisJson: "{}" } });
    });
    if (!claimed) return progress();
    receiptId = claimed.id;
    assertOpen();
    const cached = JSON.parse(claimed.analysisJson) as { prepared?: Record<string, unknown> };
    const raw = cached.prepared || await callDataZoneProgram(binding.corpId, DATAZONE_ABILITIES.prepare,
      { action: "prepare_current_conversation", ...zoneScope }, decryptWecomCredential(notification.notifyIdCiphertext), undefined, signal);
    if (raw.status === "SYNCING") { receiptStatus = "syncing"; return progress(); }
    const prepared = parsePreparedMessages(raw);
    // Only the encrypted message envelope is retained, never plaintext or
    // decrypted keys. Reopening after cancellation resumes without re-prepare.
    const envelope = { status: prepared.length ? "KEYS_REQUIRED" : "NO_CURRENT_CONVERSATION_MESSAGES", has_more: false,
      messages: prepared.map(item => ({ msgid: item.msgid, send_time: item.send_time, msgtype: item.msgtype,
        sender_type: item.sender_type, public_key_ver: item.public_key_ver, encrypted_secret_key: item.encrypted_secret_key })) };
    await prisma.wecomSmartReplyResult.update({ where: { id: receiptId }, data: { analysisJson: JSON.stringify({ prepared: envelope }) } });
    receiptStatus = "prepared_cached";
    assertOpen();
    if (!prepared.length) {
      receiptStatus = "prepared";
      return latest?.status === "ready"
        ? await publish(latest.id, latest.messageId, parseStored(latest.analysisJson, knowledge.revision), true)
        : { status: "WAITING_FOR_CUSTOMER_MESSAGE" as const, autoChatReadStatus: "VERIFIED_BATCH_EMPTY", manualPasteRequired: false, autoSend: false };
    }
    const newest = prepared[prepared.length - 1];
    if (latest?.status === "ready" && (latest.messageId === newest.msgid || (latest.messageSentAt && latest.messageSentAt.getTime() > newest.send_time * 1000))) {
      receiptStatus = "prepared";
      return await publish(latest.id, latest.messageId, parseStored(latest.analysisJson, knowledge.revision), true);
    }
    // Verify every message key before creating an analysis record or calling the model.
    const messages = prepared.map(item => {
      try {
        const secret_key = decryptDataZoneSecretKey(item, binding.corpId, (matched, errorCode) => {
          gate2.emit("RSA_VERSION_DETECTED", matched ? "PASS" : "FAIL", {version: item.public_key_ver,
            versionMatch: matched ? "MATCH" : errorCode === "DATAZONE_SECRET_KEY_DECRYPT_FAILED" ? "UNVERIFIED" : "MISMATCH", errorCode});
        });
        gate2.emit("RSA_DECRYPT_RESULT", "PASS", {version: item.public_key_ver});
        return {msgid: item.msgid, secret_key};
      } catch (error) {
        gate2.emit("RSA_DECRYPT_RESULT", "FAIL", {version: item.public_key_ver, errorCode: safeDataZoneError(error)});
        throw error;
      }
    });
    const unique = { ...scope, messageId: newest.msgid };
    assertOpen();
    const result = await prisma.wecomSmartReplyResult.upsert({
      where: { enterpriseId_customerId_conversationScope_messageId: unique }, update: {},
      create: { ...unique, messageSentAt: new Date(newest.send_time * 1000), status: "queued", analysisJson: JSON.stringify({ knowledge_revision: knowledge.revision }) }
    }).catch(error => {
      gate2.emit("DATABASE_INSERT_RESULT", "ERROR", {operation: "analysis_record", errorCode: "DATABASE_WRITE_FAILED"});
      throw error;
    });
    gate2.emit("DATABASE_INSERT_RESULT", "PASS", {operation: "analysis_record"});
    taskKnowledgeRevision(result.analysisJson, knowledge.revision);
    if (result.status === "ready") { receiptStatus = "prepared"; return await publish(result.id, result.messageId, parseStored(result.analysisJson, knowledge.revision), true); }
    if (result.status === "failed") throw new DataZoneError("DATAZONE_ANALYSIS_FAILED");
    // CAS prevents duplicate tasks. Decrypted keys remain only in this request.
    const acquired = await prisma.wecomSmartReplyResult.updateMany({ where: { id: result.id, ...scope, status: "queued" }, data: { status: "pending" } });
    if (acquired.count !== 1) return progress();
    try {
      assertOpen();
      const started = await callDataZoneProgram(binding.corpId, DATAZONE_ABILITIES.start, {
        action: "start_analysis", contract_version: DATAZONE_REPLY_CONTRACT, ...zoneScope, operation_id: result.id,
        model_ability_id: configuration.modelAbilityId, model_id: configuration.modelId,
        knowledge_base_id: knowledge.kbId, knowledge_revision: knowledge.revision,
        source_documents: knowledge.sources.map(row => ({ source_id: row.id, content_hash: row.contentHash, text: row.normalizedText })),
        messages
      }, "", undefined, signal, (httpStatus, tencentCode) => {
        modelResponse.httpStatus = httpStatus; modelResponse.tencentCode = tencentCode ?? undefined;
      });
      if (started.status !== "ANALYSIS_STARTED" || typeof started.jobid !== "string") throw new DataZoneError("DATAZONE_START_FAILED");
      // Preserve the deployed jobid contract; diagnostics do not change validation.
      gate2.emit("ANALYSIS_JOB_CREATED", started.jobid.trim() ? "CREATED" : "ERROR",
        {...modelResponse, jobId: started.jobid, errorCode: started.jobid.trim() ? undefined : "DATAZONE_START_FAILED"});
      jobReported = true;
      try {
        const saved = await prisma.wecomSmartReplyResult.updateMany({ where: { id: result.id, ...scope, status: "pending" }, data: { jobId: started.jobid } });
        gate2.emit("DATABASE_INSERT_RESULT", saved.count === 1 ? "PASS" : "FAIL", {operation: "job_id_persistence",
          errorCode: saved.count === 1 ? undefined : "DATABASE_WRITE_FAILED"});
      } catch (error) {
        gate2.emit("DATABASE_INSERT_RESULT", "ERROR", {operation: "job_id_persistence", errorCode: "DATABASE_WRITE_FAILED"});
        throw error;
      }
      receiptStatus = "prepared";
      return progress();
    } catch (error) {
      if (!jobReported) gate2.emit("ANALYSIS_JOB_CREATED", "ERROR", {...modelResponse, errorCode: safeDataZoneError(error)});
      if (signal?.aborted && error instanceof DataZoneError && error.code === "DATAZONE_CONVERSATION_CLOSED") {
        await prisma.wecomSmartReplyResult.updateMany({ where: { id: result.id, ...scope, status: "pending", jobId: null }, data: { status: "queued" } });
        throw error;
      }
      await prisma.wecomSmartReplyResult.updateMany({ where: { id: result.id, ...scope, status: "pending" }, data: { status: "failed" } });
      throw error;
    }
  } catch (error) {
    if (error instanceof SalesFlowError) throw error;
    const code = safeDataZoneError(error);
    try { console.warn("[datazone] current_conversation", code); }
    catch { gate2.emit("DIAGNOSTIC_SINK_UNAVAILABLE", "ERROR", {errorCode: "STDOUT_WRITE_FAILED"}); }
    throw new SalesFlowError(code, code === "BLOCKED_DATAZONE_PERMISSION" || code === "MEMBER_FORBIDDEN" ? 403 : 503,
      code === "DATAZONE_PROTOCOL_MISMATCH" ? "专区返回协议不匹配：试点要求三档独立回复及逐档引用，不能使用旧单条结果" : code.startsWith("DATAZONE_KNOWLEDGE_") ? "当前企业专区知识未就绪（" + code + "），已暂停专区回复；不会使用旧知识，请在同步完成后重试" : code === "DATAZONE_NO_NOTIFICATION" ? "尚无有效会话通知，链路接通状态未确认" : "当前会话分析不可用，请按错误状态核对接入配置");
  } finally {
    if (receiptId) await prisma.wecomSmartReplyResult.updateMany({ where: { id: receiptId, status: "preparing" }, data: { status: receiptStatus } });
  }
}
