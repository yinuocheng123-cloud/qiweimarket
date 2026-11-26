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

function readPilotScope(): PilotScope | null {
  try {
    const value = JSON.parse(process.env.WECOM_DATAZONE_PILOT_JSON || "null");
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== pilotFields.length) return null;
    if (!pilotFields.every(key => Object.hasOwn(value, key) && typeof value[key] === "string" && /^[^\s]{1,128}$/u.test(value[key]))) return null;
    return value;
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

export async function currentConversationReply(actor: Actor, input: { customerId: string; externalUserId: string; regenerate?: boolean }) {
  let claimedNotificationId = "";
  try {
    const pilot = readPilotScope();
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
    const customer = await prisma.customer.findFirst({
      where: { id: input.customerId, enterpriseId: actor.enterpriseId, wecomExternalUserId: input.externalUserId, businessPack: { enabled: true } },
      select: { id: true }
    });
    if (!customer) throw new SalesFlowError("CONTEXT_CHANGED", 409, "当前企业微信客户与 MarketClaw 客户不一致");
    // Reuse official follow_user verification; browser IDs alone grant nothing.
    await getVerifiedExternalContact(binding.corpId, binding.wecomUserId, input.externalUserId);
    await assertDataZoneAvailable(binding.corpId);
    const configuration = dataZoneConfiguration(binding.corpId);
    const knowledge = await ensureDataZoneKnowledge(actor.enterpriseId, binding.corpId);
    const publish = async (id: string, messageId: string, analysis: DataZoneAnalysis, reused: boolean) => {
      await assertKnowledgeCurrent(actor.enterpriseId, knowledge.revision);
      return publicAnalysis(id, messageId, analysis, reused, knowledge.sources, actor.enterpriseId);
    };
    // Keep message identity stable across knowledge edits so an existing task cannot be duplicated.
    const conversationScope = opaqueHash(JSON.stringify([DATAZONE_REPLY_CONTRACT, actor.enterpriseId, actor.userId, binding.suiteId, binding.corpId, binding.wecomUserId, input.externalUserId]));
    const scope = { enterpriseId: actor.enterpriseId, customerId: customer.id, conversationScope };
    const zoneScope = { member_userid: binding.wecomUserId, external_userid: input.externalUserId };
    const latest = await prisma.wecomSmartReplyResult.findFirst({ where: scope, orderBy: [{ messageSentAt: "desc" }, { createdAt: "desc" }] });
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
      const result = parseAnalysis(await callDataZoneProgram(binding.corpId, DATAZONE_ABILITIES.result, { action: "get_analysis", contract_version: DATAZONE_REPLY_CONTRACT, knowledge_revision: taskRevision, jobid: latest.jobId, ...zoneScope }));
      if (result.status === "pending") return progress();
      await assertKnowledgeCurrent(actor.enterpriseId, taskRevision);
      await prisma.wecomSmartReplyResult.updateMany({ where: { id: latest.id, ...scope, status: "pending" }, data: { status: "ready", analysisJson: JSON.stringify({ ...result.analysis, knowledge_revision: taskRevision }) } });
      return await publish(latest.id, latest.messageId, result.analysis, false);
    }
    // Recover only expired claims; preserve the original notification TTL.
    await prisma.wecomDataZoneNotification.updateMany({
      where: { enterpriseId: actor.enterpriseId, corpId: binding.corpId, status: "processing", claimedAt: { lt: new Date(Date.now() - LEASE_MS) } },
      data: { status: "pending" }
    });
    const notification = await prisma.wecomDataZoneNotification.findFirst({
      where: { enterpriseId: actor.enterpriseId, corpId: binding.corpId, status: "pending", receivedAt: { gt: new Date(Date.now() - WINDOW_MS) } },
      orderBy: [{ claimedAt: { sort: "asc", nulls: "first" } }, { receivedAt: "desc" }]
    });
    if (!notification) {
      if (latest?.status === "ready") return await publish(latest.id, latest.messageId, parseStored(latest.analysisJson, knowledge.revision), true);
      throw new DataZoneError(latest?.status === "failed" ? "DATAZONE_ANALYSIS_FAILED" : "DATAZONE_NO_NOTIFICATION");
    }
    const claimed = await prisma.wecomDataZoneNotification.updateMany({ where: { id: notification.id, status: "pending" }, data: { status: "processing", claimedAt: new Date(), errorCode: null } });
    if (claimed.count !== 1) return progress();
    claimedNotificationId = notification.id;
    const raw = await callDataZoneProgram(binding.corpId, DATAZONE_ABILITIES.prepare,
      { action: "prepare_current_conversation", ...zoneScope }, decryptWecomCredential(notification.notifyIdCiphertext));
    if (raw.status === "SYNCING") return progress();
    const prepared = parsePreparedMessages(raw);
    if (!prepared.length) return latest?.status === "ready"
      ? await publish(latest.id, latest.messageId, parseStored(latest.analysisJson, knowledge.revision), true)
      : { status: "WAITING_FOR_CUSTOMER_MESSAGE" as const, autoChatReadStatus: "VERIFIED_BATCH_EMPTY", manualPasteRequired: false, autoSend: false };
    const newest = prepared[prepared.length - 1];
    if (latest?.status === "ready" && (latest.messageId === newest.msgid || (latest.messageSentAt && latest.messageSentAt.getTime() > newest.send_time * 1000))) {
      return await publish(latest.id, latest.messageId, parseStored(latest.analysisJson, knowledge.revision), true);
    }
    // Verify every message key before creating an analysis record or calling the model.
    const messages = prepared.map(item => ({
      msgid: item.msgid,
      secret_key: decryptDataZoneSecretKey(item, binding.corpId)
    }));
    const unique = { ...scope, messageId: newest.msgid };
    const result = await prisma.wecomSmartReplyResult.upsert({
      where: { enterpriseId_customerId_conversationScope_messageId: unique }, update: {},
      create: { ...unique, messageSentAt: new Date(newest.send_time * 1000), status: "queued", analysisJson: JSON.stringify({ knowledge_revision: knowledge.revision }) }
    });
    taskKnowledgeRevision(result.analysisJson, knowledge.revision);
    if (result.status === "ready") return await publish(result.id, result.messageId, parseStored(result.analysisJson, knowledge.revision), true);
    if (result.status === "failed") throw new DataZoneError("DATAZONE_ANALYSIS_FAILED");
    // CAS prevents duplicate tasks. Decrypted keys remain only in this request.
    const acquired = await prisma.wecomSmartReplyResult.updateMany({ where: { id: result.id, ...scope, status: "queued" }, data: { status: "pending" } });
    if (acquired.count !== 1) return progress();
    try {
      const started = await callDataZoneProgram(binding.corpId, DATAZONE_ABILITIES.start, {
        action: "start_analysis", contract_version: DATAZONE_REPLY_CONTRACT, ...zoneScope, operation_id: result.id,
        model_ability_id: configuration.modelAbilityId, model_id: configuration.modelId,
        knowledge_base_id: knowledge.kbId, knowledge_revision: knowledge.revision,
        source_documents: knowledge.sources.map(row => ({ source_id: row.id, content_hash: row.contentHash, text: row.normalizedText })),
        messages
      });
      if (started.status !== "ANALYSIS_STARTED" || typeof started.jobid !== "string") throw new DataZoneError("DATAZONE_START_FAILED");
      await prisma.wecomSmartReplyResult.updateMany({ where: { id: result.id, ...scope, status: "pending" }, data: { jobId: started.jobid } });
      return progress();
    } catch (error) {
      await prisma.wecomSmartReplyResult.updateMany({ where: { id: result.id, ...scope, status: "pending" }, data: { status: "failed" } });
      throw error;
    }
  } catch (error) {
    if (error instanceof SalesFlowError) throw error;
    const code = safeDataZoneError(error);
    console.warn("[datazone] current_conversation", code);
    if (claimedNotificationId) await prisma.wecomDataZoneNotification.updateMany({ where: { id: claimedNotificationId, status: "processing" }, data: { errorCode: code } }).catch(() => undefined);
    throw new SalesFlowError(code, code === "BLOCKED_DATAZONE_PERMISSION" || code === "MEMBER_FORBIDDEN" ? 403 : 503,
      code === "DATAZONE_PROTOCOL_MISMATCH" ? "专区返回协议不匹配：试点要求三档独立回复及逐档引用，不能使用旧单条结果" : code.startsWith("DATAZONE_KNOWLEDGE_") ? "当前企业专区知识未就绪（" + code + "），已暂停专区回复；不会使用旧知识，请在同步完成后重试" : code === "DATAZONE_NO_NOTIFICATION" ? "尚无有效会话通知，链路接通状态未确认" : "当前会话分析不可用，请按错误状态核对接入配置");
  } finally {
    if (claimedNotificationId) await prisma.wecomDataZoneNotification.updateMany({ where: { id: claimedNotificationId, status: "processing" }, data: { status: "pending", consumedAt: null } });
  }
}
