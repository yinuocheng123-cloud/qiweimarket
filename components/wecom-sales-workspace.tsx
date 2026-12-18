"use client";
import { CustomerProfileCard } from "./customer-operations/customer-profile-card";
import { CustomerHistory } from "./customer-operations/customer-history";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AdvisorAnalysis } from "@/lib/types";
import { ContextRevision, FOLLOWUP_LABELS, SALES_TABS, type FollowupFields, type SalesTab } from "@/lib/sales/conversation";
import { readCurrentExternalContact, readCurrentWecomContext } from "@/lib/sales/wecom-context-client";
import { CustomerManualFollowupForm } from "@/components/customer-operations/customer-manual-followup-form";
import { FollowupPlanFields } from "@/components/customer-operations/followup-plan-fields";
import type { FollowupPlanMode } from "@/lib/followup-confirmation";
import { SALES_SCENES, type SalesSceneTag } from "@/lib/arsenal-recommendation";
import { SmartReplyPanel, type CurrentReply } from "@/components/smart-reply-panel";
import { copyTextWithFallback } from "@/lib/browser-clipboard";
import styles from "./wecom-sales-workspace.module.css";

type Customer = { id: string; name: string; stage?: string; stageLabel?: string; currentStageId?: string; coreNeed?: string; nextAction?: string; nextFollowUpAt?: string; lastFollowUpAt?: string; owner?: { id: string; name: string } | null };
type Draft = { id: string; fields: FollowupFields; actualAction?: string; actualResult?: string; customerResponse?: string; followUpAt?: string; planMode?: FollowupPlanMode };
type History = { pending: Draft[]; confirmed: Array<Draft & { confirmedBy: string; confirmedAt: string; sourceReference: string }>; previousRecords?: Array<{ id: string; operator: string; originalCommunication: string; actionTaken: string; nextAction: string; createdAt: string; usedWeapons: Array<{ id: string; title: string }> }> };
type HistoryResult = History & { customer: Customer | null };
type Material = {
  id: string; title: string; category: string; description: string; script: string; sourceAssetId?: string | null; url: string;
  applicableStage?: string; applicableStageCode?: string; audience?: string; useScenario?: string; nextAction?: string; knowledgeReference?: string;
  salesScenes?: SalesSceneTag[]; recommendationReason?: string;
};
type CustomerStage = { code: string; name: string; goal: string; customerStatusDescription: string; recommendedWeapons: Array<{ id: string; name: string }>; nextStage: null | { code: string; name: string } };
type CustomerRecommendation = { scene: SalesSceneTag; judgment: string; informationSufficient: boolean; weapons: Material[] };
type Context = { status: "LOADING" | "MATCHED" | "NEW_CUSTOMER" | "NO_CURRENT_CUSTOMER"; externalUserId: string; customerId: string; customerName: string };
type PersistedManualAnalysis = { communication: string; analysis: AdvisorAnalysis; materials: Material[]; currentReply: CurrentReply; reply: string };
const emptyContext: Context = { status: "NO_CURRENT_CUSTOMER", externalUserId: "", customerId: "", customerName: "" };
const messages: Record<string, string> = {
  AUTH_INVALID: "登录已失效，请重新登录。", MEMBER_FORBIDDEN: "当前成员无权执行此操作，请核对账号及企业权限。",
  WECOM_AUTH_INVALID: "企业微信授权失效，请联系管理员核对授权。",
  CUSTOMER_FORBIDDEN: "当前成员不在该企微客户的可访问范围。",
  WECOM_IDENTITY_INVALID: "企微成员绑定信息不完整，请重新从企微应用进入或联系管理员。",
  WECOM_APP_UNAVAILABLE: "企微应用信息暂不可用，可手动选择本企业客户；请管理员核对应用授权。",
  SDK_SIGNATURE_REJECTED: "当前页面无法取得企微签名，可手动选择本企业客户。",
  SDK_UNAVAILABLE: "企微签名暂不可用，可手动选择本企业客户。",
  LICENSE_INVALID: "接口许可不可用，请联系管理员核对。", CUSTOMER_CONTEXT_FAILED: "当前客户识别失败，可重试或手动选择。",
  AI_UNAVAILABLE: "AI建议暂时无法生成，已有档案和跟进记录仍可查看。", KNOWLEDGE_UNAVAILABLE: "企业知识库暂时不可用，本次建议未引用企业知识。",
  AI_FALLBACK: "AI 暂时不可用，已切换为规则型安全回复。",
  FOLLOWUP_REQUEST_CONFLICT: "原跟进记录已保存，本次修改未保存。请查看原记录。",
  NETWORK_ERROR: "网络异常，请稍后重试。", CONTEXT_CHANGED: "当前客户已切换，请核对客户后再操作。",
  WECOM_CHAT_CONTEXT_REQUIRED: "请从企业微信外部单聊工具栏打开当前客户会话。",
  BLOCKED_DATAZONE_PERMISSION: "DataZone 权限尚未开通（48002）。",
  DATAZONE_PROTOCOL_MISMATCH: "专区返回协议不匹配。当前试点需要三档独立回复及逐档引用，请核对已发布模型和程序版本。",
  DUPLICATE_SEND_BLOCKED: "本条回复已发送或正在发送，已阻止重复操作。",
  SEND_CHAT_MESSAGE_FAILED: "发送失败，回复内容已保留，可重试。"
};

function SalesTabIcon({ tab }: { tab: SalesTab }) {
  return <svg className={styles.tabIcon} viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {tab === "reply" && <><path d="M21 14a3 3 0 0 1-3 3H8l-5 4V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3Z" /><path d="M7 7h10M7 11h7" /></>}
    {tab === "advisor" && <><path d="M12 18V5a3 3 0 0 0-5.8-1A4 4 0 0 0 3 10a4 4 0 0 0 1 7.5A4 4 0 0 0 12 18ZM7 4v3M3 10h4l2 2M4 17.5 7 16" /><path d="M12 8h4l2-3M12 15h6M16 15v5" /><circle cx="19" cy="4" r="2" /><circle cx="20" cy="15" r="2" /><circle cx="16" cy="21" r="1" /></>}
    {tab === "arsenal" && <><rect x="3" y="3" width="4" height="18" rx="1" /><rect x="7" y="3" width="5" height="18" rx="1" /><path d="m15 3 6 17-4 1-6-17ZM3 7h9M3 17h9" /></>}
    {tab === "followup" && <><path d="M9 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3" /><rect x="9" y="2" width="6" height="4" rx="1" /><path d="m8 13 3 3 5-6" /></>}
  </svg>;
}


const weaponCategoryLabels: Record<string, string> = {
  product_weapon: "产品资料",
  case_weapon: "客户案例",
  knowledge_weapon: "企业知识",
  script_weapon: "销售话术",
  solution_weapon: "解决方案资料",
  objection_handling: "销售话术",
  progress_action: "解决方案",
  enterprise_knowledge: "企业知识"
};

function weaponCategoryLabel(category: string) {
  return weaponCategoryLabels[category] || category || "销售武器";
}

function weaponName(title: string) {
  return title.replace(/\.(pdf|docx|xlsx|pptx)$/i, "");
}

function WeaponCards({ items, copy, customerId = "" }: { items: Material[]; copy: (value: string) => void; customerId?: string }) {
  return <div className={styles.weaponList}>{items.map(item => <details key={item.id} className={styles.weaponCard}>
    <summary>
      <span className={styles.weaponMeta}>{item.salesScenes?.map(scene => scene.label).join(" · ") || weaponCategoryLabel(item.category)}{item.applicableStage ? ` · ${item.applicableStage}` : ""}</span>
      <h3>{weaponName(item.title)}</h3>
      <p className={styles.weaponReason}>{item.recommendationReason || item.useScenario || item.description || "展开核对资料内容"}</p>
      <span className={styles.weaponOpen}>展开资料</span>
    </summary>
    <div className={styles.weaponDetails}>
      {item.applicableStage ? <p><strong>适用推进阶段：</strong><span>{item.applicableStage}</span></p> : null}
      {item.audience ? <p><strong>适用客户：</strong><span>{item.audience}</span></p> : null}
      <p><strong>客户资料：</strong><span>{item.description || (item.url ? "已配置资料入口" : "暂无独立资料")}</span></p>
      {item.script ? <p><strong>配套讲解话术：</strong><span>{item.script}</span></p> : null}
      {item.knowledgeReference ? <p><strong>关联知识库内容：</strong><span>{item.knowledgeReference}</span></p> : null}
      <div className={styles.weaponActions}>{item.script ? <button onClick={() => copy(item.script)}>复制建议说法</button> : null}{item.url ? <a className={styles.secondary} href={item.url} target="_blank" rel="noreferrer">查看资料</a> : null}{item.sourceAssetId && customerId ? <a className={styles.secondary} href={`/?customerId=${encodeURIComponent(customerId)}`}>核对来源授权</a> : null}</div>
    </div>
  </details>)}</div>;
}
function manualAnalysisStorageKey(memberId: string, customerId: string) {
  return `marketclaw:analysis-session:${memberId}:${customerId}`;
}
async function api(path: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch(path, body === undefined ? { cache: "no-store", signal: signal ?? AbortSignal.timeout(35000) } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: signal ?? AbortSignal.timeout(35000) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.code || (response.status === 401 ? "AUTH_INVALID" : response.status === 403 ? "MEMBER_FORBIDDEN" : "NETWORK_ERROR"));
  return result;
}
async function probeApi(path: string, body: unknown, controller: AbortController) {
  const timeout = window.setTimeout(() => controller.abort(new Error("NETWORK_ERROR")), 35000);
  try { return await api(path, body, controller.signal); }
  finally { window.clearTimeout(timeout); }
}
// One history request for manual refreshes and native probes. It only reads;
// the caller decides when the result may be shown.
function fetchHistory(id: string, controller?: AbortController): Promise<HistoryResult> {
  const url = `/api/sales/followups?customerId=${encodeURIComponent(id)}`;
  return controller ? probeApi(url, undefined, controller) : api(url);
}
export function WecomSalesWorkspace({ initialTab, enterpriseName, memberId, initialCustomer, initialManual = false }: { initialTab: SalesTab; enterpriseName: string; memberId: string; initialCustomer?: Customer; initialManual?: boolean }) {
  const [tab, setTab] = useState(initialTab);
  const [context, setContext] = useState<Context>({ ...emptyContext, status: "LOADING" });
  const [contextChecking, setContextChecking] = useState(false);
  const activeContext = useRef(context);
  const revisions = useRef(new ContextRevision());
  const currentRevision = useRef(0);
  const probing = useRef<{ promise: Promise<boolean>; controller: AbortController } | null>(null);
  const mounted = useRef(true);
  const sidebarVisible = useRef(true);
  const activeAnalysisSession = useRef("");
  const userOwnsReply = useRef(false);
  const replyRequestVersion = useRef(0);
  const replyFlight = useRef<AbortController | null>(null);
  const replyFailures = useRef(0);
  const publishedReply = useRef("");
  const observedWork = useRef("");
  const pendingWork = useRef({ key: "", since: 0 });
  const replyCheck = useRef<((regenerate?: boolean) => void) | null>(null);
  const [manualInputActive, setManualInputActive] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [manual, setManual] = useState(false);
  const [history, setHistory] = useState<History>({ pending: [], confirmed: [] });
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [analysis, setAnalysis] = useState<AdvisorAnalysis | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [arsenal, setArsenal] = useState<Material[]>([]);
  const [customerStages, setCustomerStages] = useState<CustomerStage[]>([]);
  const [customerRecommendation, setCustomerRecommendation] = useState<CustomerRecommendation | null>(null);
  const [sceneFilter, setSceneFilter] = useState("all");
  const [stageFilter, setStageFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [reply, setReply] = useState("");
  const [manualMessage, setManualMessage] = useState("");
  const [currentReply, setCurrentReply] = useState<CurrentReply | null>(null);
  const [replyStatus, setReplyStatus] = useState<"loading" | "waiting" | "ready" | "blocked" | "disconnected" | "error">("loading");
  const [replyError, setReplyError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [notice, setNotice] = useState("");
  const [deferred, setDeferred] = useState(false);
  const updateContext = useCallback((next: Context) => {
    currentRevision.current = revisions.current.advance();
    activeAnalysisSession.current = "";
    userOwnsReply.current = false; setManualInputActive(false);
    replyRequestVersion.current += 1;
    replyFlight.current?.abort();
    replyFailures.current = 0;
    publishedReply.current = "";
    observedWork.current = "";
    pendingWork.current = { key: "", since: 0 };
    activeContext.current = next; setContext(next);
    setAnalysis(null); setMaterials([]); setReply(""); setManualMessage(""); setCurrentReply(null); setReplyStatus("loading"); setReplyError(""); setHistory({ pending: [], confirmed: [] });
    setCustomerRecommendation(null);
    setCustomer(null); setError(""); setWarning(""); setNotice(""); setBusy(false); setDeferred(false);
    return currentRevision.current;
  }, []);
  const valid = useCallback((revision: number) => mounted.current && revisions.current.current(revision), []);
  const refreshHistory = useCallback(async (id: string, revision: number) => {
    const result = await fetchHistory(id);
    if (valid(revision)) { setHistory(result); setCustomer(result.customer); }
  }, [valid]);
  const cancelProbe = useCallback(() => {
    probing.current?.controller.abort();
    probing.current = null;
  }, []);
  const probe = useCallback((): Promise<boolean> => {
    if (!sidebarVisible.current || document.visibilityState !== "visible") return Promise.resolve(false);
    // An explicitly selected local customer is an offline record context. Native
    // SDK probes must not replace it or import another chat's communication.
    if (activeContext.current.status === "MATCHED" && !activeContext.current.externalUserId) return Promise.resolve(true);
    if (probing.current) return probing.current.promise;
    const controller = new AbortController();
    const current = (revision: number) => valid(revision) && !controller.signal.aborted;
    const original = activeContext.current;
    const before = currentRevision.current;
    let requestRevision = before;
    const operation = (async () => {
      try {
        const external = await readCurrentExternalContact();
        if (!current(before)) return false;
        if (!external) {
          if (original.status === "LOADING" && !original.externalUserId && initialCustomer && !/wxwork/i.test(navigator.userAgent)) {
            const revision = updateContext({ ...emptyContext, status: "MATCHED", customerId: initialCustomer.id, customerName: initialCustomer.name });
            await refreshHistory(initialCustomer.id, revision);
          } else if (original.externalUserId || original.status === "LOADING") updateContext({ ...emptyContext });
          return !original.externalUserId;
        }
        if (original.externalUserId === external && original.status !== "LOADING") return true;
        const revision = updateContext({ ...emptyContext, externalUserId: external, status: "LOADING" });
        requestRevision = revision;
        const result = await probeApi("/api/sales/context", { externalUserId: external, action: "resolve" }, controller);
        if (!current(revision)) return false;
        // The native conversation can change while the server is resolving the first ID.
        if (await readCurrentExternalContact() !== external) throw new Error("CONTEXT_CHANGED");
        if (!current(revision)) return false;
        // Keep the history in a local until the visible chat is verified again:
        // it can switch to another customer while this request is in flight.
        let loaded: HistoryResult | null = null;
        if (result.customerId) {
          loaded = await fetchHistory(result.customerId, controller);
          if (!current(revision)) return false;
          if (await readCurrentExternalContact() !== external) throw new Error("CONTEXT_CHANGED");
          if (!current(revision)) return false;
        }
        // No await below: context, history and customer are shown together.
        activeContext.current = result; setContext(result); setManual(false);
        if (loaded) { setHistory(loaded); setCustomer(loaded.customer); }
        return false;
      } catch (caught) {
        if (valid(requestRevision) && probing.current?.controller === controller) {
          if (activeContext.current.externalUserId || activeContext.current.status === "LOADING") updateContext({ ...emptyContext });
          setError(caught instanceof Error ? caught.message : "CUSTOMER_CONTEXT_FAILED");
        }
        return !original.externalUserId && original.status === "MATCHED";
      }
    })();
    probing.current = { promise: operation, controller };
    void operation.finally(() => { if (probing.current?.controller === controller) probing.current = null; });
    return operation;
  }, [refreshHistory, updateContext, valid, initialCustomer]);
  // One bounded request per check; the effect owns the next check and its lifecycle.
  const loadCurrentReply = useCallback(async (regenerate = false): Promise<number | null> => {
    const snapshot = activeContext.current;
    const revision = currentRevision.current;
    if (!sidebarVisible.current || document.visibilityState !== "visible" || snapshot.status !== "MATCHED" || !snapshot.customerId || !snapshot.externalUserId) return null;
    if (userOwnsReply.current) return null; // Human ownership pauses work until this draft is copied successfully or discarded.
    if (replyFlight.current) return 1200;
    const controller = new AbortController();
    replyFlight.current = controller;
    const requestVersion = ++replyRequestVersion.current;
    const requestIsCurrent = () => document.visibilityState === "visible" && valid(revision) && !controller.signal.aborted && !userOwnsReply.current && replyRequestVersion.current === requestVersion;
    const timeout = window.setTimeout(() => controller.abort(new Error("NETWORK_ERROR")), 35000);
    let observedKey = "";
    if (!publishedReply.current) setReplyStatus("loading");
    setReplyError("");
    try {
      const native = await readCurrentWecomContext();
      if (!requestIsCurrent()) return 5000;
      if (native.entry !== "single_chat_tools" || native.externalUserId !== snapshot.externalUserId) throw new Error("WECOM_CHAT_CONTEXT_REQUIRED");
      const observed = await api("/api/sales/current-conversation-reply", {
        customerId: snapshot.customerId, externalUserId: snapshot.externalUserId, observeOnly: true
      }, controller.signal);
      if (!requestIsCurrent()) return null;
      if (observed.status !== "OBSERVED" || typeof observed.workKey !== "string") throw new Error("DATAZONE_PROTOCOL_MISMATCH");
      if (!observed.workKey) {
        if (!publishedReply.current) setReplyStatus("waiting");
        return 5000;
      }
      if (!regenerate && !observed.pending && observed.workKey === observedWork.current) return 5000;
      observedKey = observed.workKey;
      // Wait for a short quiet period, then analyze the latest complete state.
      // Repeated notifications only change this cursor; they do not create AI jobs.
      if (!observed.pending) {
        if (pendingWork.current.key !== observed.workKey) pendingWork.current = { key: observed.workKey, since: Date.now() };
        if (Date.now() - pendingWork.current.since < 750) return 750;
      }
      if (await readCurrentExternalContact() !== snapshot.externalUserId) { void probe(); return null; }
      if (!requestIsCurrent()) return null;
      const result = await api("/api/sales/current-conversation-reply", {
        customerId: snapshot.customerId, externalUserId: snapshot.externalUserId, regenerate
      }, controller.signal);
      if (!requestIsCurrent()) return 5000;
      // A native chat may change before the periodic identity probe resolves.
      if (await readCurrentExternalContact() !== snapshot.externalUserId) { void probe(); return 5000; }
      if (!requestIsCurrent()) return 5000;
      replyFailures.current = 0;
      if (result.status === "READY") {
        const analysisSessionId = result.analysisSessionId || result.messageId;
        const modes = ["short", "standard", "detailed"] as const;
        if (result.replyContract !== "three-strategy-v4" || !result.optionStatus || !result.optionCitations) throw new Error("DATAZONE_PROTOCOL_MISMATCH");
        if (!result.customerReply || modes.some(key => typeof result.customerReply[key] !== "string")) throw new Error("DATAZONE_RESULT_FAILED");
        const readyTexts = modes.filter(key => result.optionStatus[key] === "ready").map(key => result.customerReply[key].trim());
        if (readyTexts.some(text => !text) || new Set(readyTexts).size !== readyTexts.length) throw new Error("DATAZONE_RESULT_FAILED");
        const normalized = { ...result, analysisSessionId, primaryQuestion: result.primaryQuestion || result.analysis.summary || "" };
        if (publishedReply.current !== analysisSessionId) {
          publishedReply.current = analysisSessionId;
          setCurrentReply(normalized); setReply(normalized.customerReply.standard);
        }
        setReplyStatus("ready");
        observedWork.current = observed.workKey;
        return 5000;
      }
      if (result.status === "WAITING_FOR_CUSTOMER_MESSAGE") {
        if (!publishedReply.current) setReplyStatus("waiting");
        observedWork.current = observed.workKey;
        return 5000;
      }
      if (result.status === "ANALYZING") return 1200;
      throw new Error("DATAZONE_RESULT_FAILED");
    } catch (caught) {
      if (!valid(revision) || userOwnsReply.current || replyRequestVersion.current !== requestVersion) return 5000;
      // Lifecycle cancellation is silent; a deadline is a retryable network failure.
      if (controller.signal.aborted && controller.signal.reason?.message !== "NETWORK_ERROR") return 5000;
      const code = controller.signal.aborted || caught instanceof TypeError ? "NETWORK_ERROR" : caught instanceof Error ? caught.message : "DATAZONE_UNAVAILABLE";
      setReplyError(code);
      setReplyStatus(["BLOCKED_DATAZONE_PERMISSION", "WECOM_CHAT_CONTEXT_REQUIRED", "DATAZONE_PILOT_MEMBER_FORBIDDEN"].includes(code) ? "blocked" : code === "DATAZONE_NO_NOTIFICATION" || code === "DATAZONE_NOT_CONFIGURED" ? "disconnected" : "error");
      if (code === "DATAZONE_NO_NOTIFICATION") return 5000;
      // A terminal failure must not stop observation or resubmit the failed message.
      if (observedKey && ["DATAZONE_MODEL_RESULT_FAILED", "DATAZONE_RESULT_FAILED", "DATAZONE_ANALYSIS_FAILED", "DATAZONE_ANALYSIS_TIMEOUT", "DATAZONE_MODEL_OUTPUT_NOT_ALLOWED"].includes(code)) {
        observedWork.current = observedKey;
        return 5000;
      }
      // Unknown/safety errors stop. Only known temporary failures are retried.
      if (!["NETWORK_ERROR", "DATAZONE_UNAVAILABLE", "DATAZONE_KNOWLEDGE_PENDING", "DATAZONE_HTTP_429", "DATAZONE_HTTP_502", "DATAZONE_HTTP_503", "DATAZONE_HTTP_504"].includes(code)) return null;
      replyFailures.current = Math.min(replyFailures.current + 1, 4);
      return Math.min(5000 * 2 ** (replyFailures.current - 1), 30000);
    } finally {
      window.clearTimeout(timeout);
      if (replyFlight.current === controller) replyFlight.current = null;
    }
  }, [probe, valid]);
  const loadManualReply = useCallback(async () => {
    const snapshot = activeContext.current;
    const revision = currentRevision.current;
    const communication = manualMessage.trim();
    if (snapshot.status === "LOADING" || !communication) return;
    userOwnsReply.current = true; setManualInputActive(true);
    const analysisSessionId = crypto.randomUUID();
    activeAnalysisSession.current = analysisSessionId;
    if (snapshot.customerId) sessionStorage.removeItem(manualAnalysisStorageKey(memberId, snapshot.customerId));
    setAnalysis(null); setMaterials([]); setReply(""); setCurrentReply(null); setWarning("");
    setBusy(true); setReplyStatus("loading"); setReplyError(""); setNotice("");
    const requestIsCurrent = () => valid(revision) && activeAnalysisSession.current === analysisSessionId;
    try {
      // Verify the current customer, but never use DataZone output as manual text.
      if (!await probe() || !requestIsCurrent()) return;
      const result = await api("/api/sales/analyze", {
        customerId: snapshot.status === "MATCHED" ? snapshot.customerId : null,
        communication,
        analysisSessionId,
        localAcceptance: false
      });
      if (!requestIsCurrent()) return;
      const sessionBindings = Object.values(result.smartReply?.sessionBindings || {});
      if (result.analysisSessionId !== analysisSessionId || result.smartReply?.analysisSessionId !== analysisSessionId || result.smartReply?.primaryQuestion !== communication || sessionBindings.length !== 11 || sessionBindings.some(value => value !== analysisSessionId)) throw new Error("ANALYSIS_SESSION_MISMATCH");
      const nextReply: CurrentReply = {
        smartReplyId: "",
        messageId: analysisSessionId,
        analysisSessionId,
        primaryQuestion: result.smartReply.primaryQuestion,
        generationMode: result.smartReply.generationMode,
        fallbackReason: result.smartReply.fallbackReason,
        reused: false,
        customerReply: result.smartReply.customerReply,
        analysis: {
          intentLabel: result.smartReply?.intentLabel || "客户咨询",
          judgment: result.smartReply?.judgment || result.analysis.customerState || "已形成回复建议",
          nextAction: result.analysis.recommendedAction,
          risk: (result.analysis.risks || []).join("；") || "发送前请结合当前客户情况核对",
          possibility: result.analysis.possibility,
          knowledgeCitations: result.analysis.knowledgeCitations || []
        }
      };
      setAnalysis(result.analysis);
      setMaterials(result.materials || []);
      setReply(result.smartReply.customerReply.standard);
      setCurrentReply(nextReply);
      if (snapshot.customerId && !snapshot.externalUserId) sessionStorage.setItem(manualAnalysisStorageKey(memberId, snapshot.customerId), JSON.stringify({ communication, analysis: result.analysis, materials: result.materials || [], currentReply: nextReply, reply: result.smartReply.customerReply.standard } satisfies PersistedManualAnalysis));
      setReplyStatus("ready");
      setWarning(result.warning || "");
      setNotice("推荐回复已生成，尚未形成真实跟进记录。");
    } catch (caught) {
      if (!requestIsCurrent()) return;
      const code = caught instanceof Error ? caught.message : "AI_UNAVAILABLE";
      setReplyError(code); setReplyStatus("error");
    } finally {
      if (requestIsCurrent()) setBusy(false);
    }
  }, [manualMessage, memberId, probe, valid]);
  function editManualMessage(value: string) {
    replyRequestVersion.current += 1;
    replyFlight.current?.abort();
    userOwnsReply.current = true; setManualInputActive(true);
    activeAnalysisSession.current = "";
    setManualMessage(value); setBusy(false); setAnalysis(null); setMaterials([]);
    setCurrentReply(null); setReply(""); setReplyStatus("waiting"); setReplyError("");
  }
  useEffect(() => {
    mounted.current = true;
    sidebarVisible.current = document.visibilityState === "visible";
    if (initialCustomer && (initialManual || !/wxwork/i.test(navigator.userAgent)) && activeContext.current.status === "LOADING" && !activeContext.current.externalUserId) {
      const revision = updateContext({ ...emptyContext, status: "MATCHED", customerId: initialCustomer.id, customerName: initialCustomer.name });
      void refreshHistory(initialCustomer.id, revision).catch(caught => { if (valid(revision)) setError(caught instanceof Error ? caught.message : "NETWORK_ERROR"); });
    } else void probe();
    const nativeContext = () => Boolean(activeContext.current.externalUserId) || activeContext.current.status === "LOADING";
    const foreground = () => { if (sidebarVisible.current && document.visibilityState === "visible") void probe(); };
    let contextTimer: number | undefined;
    const startContextChecks = () => {
      window.clearInterval(contextTimer);
      if (sidebarVisible.current && document.visibilityState === "visible") contextTimer = window.setInterval(foreground, 2500);
    };
    let check = 0;
    const focus = () => {
      if (!sidebarVisible.current || document.visibilityState !== "visible") return;
      const currentCheck = ++check;
      if (/wxwork/i.test(navigator.userAgent) && nativeContext()) {
        // Conceal the previous customer's view during native revalidation, but
        // retain a human draft when the verified customer has not changed.
        setContextChecking(true); replyFlight.current?.abort(); replyRequestVersion.current += 1;
      }
      void probe().finally(() => { if (mounted.current && currentCheck === check) setContextChecking(false); });
    };
    const hide = () => {
      sidebarVisible.current = false;
      check += 1;
      cancelProbe();
      window.clearInterval(contextTimer);
      replyFlight.current?.abort();
      replyRequestVersion.current += 1;
    };
    const visibility = () => { if (document.visibilityState === "visible") { sidebarVisible.current = true; startContextChecks(); focus(); } else hide(); };
    const restore = () => { sidebarVisible.current = document.visibilityState === "visible"; startContextChecks(); if (nativeContext()) focus(); };
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    window.addEventListener("focus", focus); document.addEventListener("visibilitychange", visibility);
    startContextChecks();
    return () => { mounted.current = false; hide(); currentRevision.current = revisions.current.advance(); window.removeEventListener("pagehide", hide); window.removeEventListener("focus", focus); document.removeEventListener("visibilitychange", visibility); window.removeEventListener("pageshow", restore); };
  }, [probe, cancelProbe, updateContext, initialCustomer, initialManual, refreshHistory, valid]);
  useEffect(() => {
    if (tab !== "reply" || context.status !== "MATCHED" || !context.externalUserId) return;
    let active = true, suspended = false, running = false, pending = false, regenerateNext = false;
    let timer: number | undefined;
    const schedule = (delay: number) => {
      window.clearTimeout(timer);
      if (active && !suspended && document.visibilityState === "visible") timer = window.setTimeout(() => void run(), delay);
    };
    const run = async (regenerate = false) => {
      if (!active || suspended || !sidebarVisible.current || document.visibilityState !== "visible") return;
      regenerateNext ||= regenerate;
      if (running) { pending = true; return; }
      window.clearTimeout(timer);
      running = true; pending = false;
      const requestedRegeneration = regenerateNext; regenerateNext = false;
      const delay = await loadCurrentReply(requestedRegeneration);
      running = false;
      if (delay !== null) schedule(pending ? Math.min(delay, 1200) : delay);
    };
    const pause = () => {
      suspended = true;
      window.clearTimeout(timer);
      replyFlight.current?.abort();
    };
    const resume = () => { suspended = false; observedWork.current = ""; void run(); };
    const visibility = () => { if (document.visibilityState === "visible") resume(); else pause(); };
    replyCheck.current = run;
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", resume);
    void run();
    return () => {
      active = false; pause();
      if (replyCheck.current === run) replyCheck.current = null;
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", pause);
      window.removeEventListener("pageshow", resume);
    };
  }, [tab, context.status, context.customerId, context.externalUserId, loadCurrentReply]);
  useEffect(() => {
    if (context.status !== "MATCHED" || !context.customerId || context.externalUserId) return;
    const stored = sessionStorage.getItem(manualAnalysisStorageKey(memberId, context.customerId));
    if (!stored) return;
    try {
      const restored = JSON.parse(stored) as PersistedManualAnalysis;
      if (!restored.communication || !restored.analysis || !restored.currentReply?.analysisSessionId || restored.currentReply.analysisSessionId !== restored.currentReply.messageId) throw new Error("invalid persisted analysis session");
      activeAnalysisSession.current = restored.currentReply.analysisSessionId;
      setManualMessage(restored.communication); setAnalysis(restored.analysis); setMaterials(restored.materials || []); setCurrentReply(restored.currentReply); setReply(restored.reply || restored.currentReply.customerReply.standard); setReplyStatus("ready");
    } catch { sessionStorage.removeItem(manualAnalysisStorageKey(memberId, context.customerId)); }
  }, [context.status, context.customerId, context.externalUserId, memberId]);
  useEffect(() => {
    if (tab !== "arsenal" || arsenal.length) return;
    let active = true;
    void api("/api/sales/arsenal").then(result => { if (active) { setArsenal(result.items || []); setCustomerStages(result.customerStages || []); } }).catch(caught => {
      if (active) setError(caught instanceof Error ? caught.message : "NETWORK_ERROR");
    });
    return () => { active = false; };
  }, [tab, arsenal.length]);
  useEffect(() => {
    if (tab !== "arsenal" || !context.customerId) {
      setCustomerRecommendation(null);
      return;
    }
    let active = true;
    void api(`/api/customers/${encodeURIComponent(context.customerId)}`).then(result => {
      if (active) setCustomerRecommendation(result.recommendation || null);
    }).catch(caught => {
      if (active) setError(caught instanceof Error ? caught.message : "NETWORK_ERROR");
    });
    return () => { active = false; };
  }, [tab, context.customerId]);
  async function chooseManual(id: string) {
    const item = customers.find(value => value.id === id);
    const revision = updateContext(item ? { ...emptyContext, status: "MATCHED", customerId: item.id, customerName: item.name } : { ...emptyContext });
    if (item) try { await refreshHistory(item.id, revision); } catch (caught) { if (valid(revision)) setError(caught instanceof Error ? caught.message : "NETWORK_ERROR"); }
  }
  async function openManualCustomers() {
    const revision = currentRevision.current;
    try {
      const result = await api("/api/sales/context");
      if (valid(revision)) { setCustomers(result.customers); setManual(true); }
    } catch (caught) { if (valid(revision)) setError(caught instanceof Error ? caught.message : "NETWORK_ERROR"); }
  }
  async function withCustomer(action: (id: string, revision: number) => Promise<void>) {
    const snapshot = activeContext.current; const revision = currentRevision.current;
    setError(""); setNotice(""); setBusy(true);
    try {
      if (!await probe() || !valid(revision) || !snapshot.customerId) { if (mounted.current) setNotice(messages.CONTEXT_CHANGED); return; }
      await action(snapshot.customerId, revision);
    } catch (caught) { if (valid(revision)) setError(caught instanceof Error ? caught.message : "NETWORK_ERROR"); }
    finally { if (valid(revision)) setBusy(false); }
  }
  async function resolve(draft: Draft, action: "confirm" | "ignore") {
    await withCustomer(async (id, revision) => {
      const result = await api("/api/sales/followups", { action, id: draft.id, customerId: id, fields: draft.fields,
        ...(action === "confirm" ? { actualAction: draft.actualAction, actualResult: draft.actualResult, customerResponse: draft.customerResponse,
          planMode: draft.planMode ?? "keep", followUpAt: draft.planMode === "update" ? draft.followUpAt ?? "" : "",
          expectedOwnerUserId: customer?.owner?.id ?? null } : {}) });
      await refreshHistory(id, revision);
      if (valid(revision)) { setNotice(result.status === "confirmed" ? "已记入本次跟进。" : "已忽略，相同内容不会再次提醒。"); setHistoryRevision(value => value + 1); setAnalysis(null); setMaterials([]); }
    });
  }
  function updatePendingDraft(id: string, update: Partial<Draft>) {
    setHistory(current => ({ ...current, pending: current.pending.map(item => item.id === id ? { ...item, ...update } : item) }));
  }
  async function copy(text: string): Promise<boolean> {
    const copied = await copyTextWithFallback(text);
    setNotice(copied ? "已复制" : "复制失败，请长按文字手动复制。");
    return copied;
  }
  async function copyCurrentReply(): Promise<boolean> {
    const revision = currentRevision.current;
    const draftVersion = replyRequestVersion.current;
    const copied = await copy(reply);
    // A late clipboard completion must not release a newer draft or another customer.
    if (copied && valid(revision) && draftVersion === replyRequestVersion.current && userOwnsReply.current) {
      userOwnsReply.current = false;
      replyCheck.current?.();
    }
    return copied;
  }
  const matched = context.status === "MATCHED";
  const manualReplyMode = !matched || !context.externalUserId || manualInputActive;
  const recommendedMaterials = analysis ? materials : (customerRecommendation?.weapons ?? []);
  const followupConversationContext = currentReply?.analysisSessionId ? currentReply.primaryQuestion : "";
  const weaponTypes = Array.from(new Set(arsenal.map(item => item.category))).sort((left, right) => weaponCategoryLabel(left).localeCompare(weaponCategoryLabel(right), "zh-CN"));
  const filteredArsenal = arsenal.filter(item => (
    (sceneFilter === "all" || item.salesScenes?.some(scene => scene.id === sceneFilter))
    && (stageFilter === "all" || item.applicableStageCode === stageFilter)
    && (typeFilter === "all" || item.category === typeFilter)
  ));
  const currentStageName = customer?.stageLabel || "阶段待确认";
  if (contextChecking) return <main className={styles.workspace}><p role="status">正在识别当前客户…</p></main>;
  return <main className={styles.workspace}>
    <header className={styles.header}><h1>{enterpriseName}</h1><a href={matched && !context.externalUserId ? `/?customerId=${encodeURIComponent(context.customerId)}` : "/"}>工作台</a></header>
    <section className={styles.context} aria-label="当前客户" data-context-status={context.status}>
      <div className={styles.contextIdentity}><small>当前客户</small><strong>{context.status === "LOADING" ? "正在识别…" : matched || context.status === "NEW_CUSTOMER" ? context.customerName || "已识别客户" : "暂未识别"}</strong>{matched && customer ? <span>{currentStageName}</span> : null}</div>
      {matched && !context.externalUserId && <><small>手动选客模式 · 记录仅关联上方客户，不自动读取企微会话</small><div className={styles.actions}><button className={styles.secondary} onClick={() => void openManualCustomers()}>更换客户</button><button className={styles.secondary} onClick={() => { updateContext({ ...emptyContext }); cancelProbe(); setManual(false); void probe(); }}>识别当前企微会话</button></div></>}
      {context.status === "NEW_CUSTOMER" && <><p>状态：尚未建档</p><p>已识别当前企业微信客户，建立档案后即可开始持续跟进。</p>{!deferred ? <div className={styles.actions}><button disabled={busy} onClick={async () => {
        const revision = currentRevision.current; const external = context.externalUserId; setBusy(true);
        try { if (!await probe() || !valid(revision)) return; const result = await api("/api/sales/context", { externalUserId: external, action: "create" }); if (!valid(revision)) return; const latestExternal = await readCurrentExternalContact(); if (!valid(revision)) return; if (latestExternal !== external) { updateContext({ ...emptyContext }); setError("CONTEXT_CHANGED"); return; } activeContext.current = result; setContext(result); await refreshHistory(result.customerId, revision); }
        catch (caught) { if (valid(revision)) setError(caught instanceof Error ? caught.message : "NETWORK_ERROR"); } finally { if (valid(revision)) setBusy(false); }
      }}>建立客户档案</button><button className={styles.secondary} onClick={() => setDeferred(true)}>暂不建档</button></div> : <p>暂不建档，不会保存客户信息。<button className={styles.secondary} onClick={() => setDeferred(false)}>返回</button></p>}</>}
      {context.status === "NO_CURRENT_CUSTOMER" && <div className={styles.actions}><button className={styles.secondary} onClick={() => void probe()}>重试识别</button><button className={styles.secondary} onClick={() => void openManualCustomers()}>手动选择客户</button></div>}
      {manual && !context.externalUserId && <label>手动选择客户 · 企业共享范围<select aria-label="手动选择客户" value={context.customerId} onChange={event => void chooseManual(event.target.value)}><option value="">选择客户</option>{customers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
    </section>
    <nav className={styles.tabs} aria-label="销售功能">{SALES_TABS.map(item => <button type="button" key={item.id} aria-current={tab === item.id ? "page" : undefined} onClick={() => { setTab(item.id); void probe(); }}>
      <span className={styles.tabIconWrap}><SalesTabIcon tab={item.id} />{item.id === "followup" && history.pending.length > 0 && <span className={styles.tabBadge} aria-label={`${history.pending.length} 条待确认`}>{history.pending.length > 99 ? "99+" : history.pending.length}</span>}</span>
      <span className={styles.tabLabel}>{item.label}</span>
    </button>)}</nav>
    {error && <p className={styles.error} role="alert" data-error-code={error}>{messages[error] || "操作未完成，请核对输入后重试。"}</p>}
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    {warning && <p role="status" className={styles.notice}>{messages[warning]}</p>}
    {tab === "arsenal" && <div className={styles.weaponPage}>
      {context.customerId ? <section className={`${styles.card} ${styles.weaponCatalog}`} aria-labelledby="customer-recommendations-heading">
        <h2 id="customer-recommendations-heading">适用资料</h2>
        {recommendedMaterials.length ? <WeaponCards items={recommendedMaterials.slice(0, 3)} copy={text => void copy(text)} customerId={context.customerId} /> : <p className={styles.weaponEmpty}>本次暂无合适资料</p>}
      </section> : null}
      <details className={`${styles.card} ${styles.weaponCatalog}`} open={!matched}>
        <summary>全部资料与筛选 · {arsenal.length} 项</summary>
        <div className={styles.weaponFilters}>
          <div className={styles.sceneFilters} role="group" aria-label="销售场景筛选">
            <button className={sceneFilter === "all" ? styles.activeFilter : styles.secondary} type="button" onClick={() => setSceneFilter("all")}>全部场景</button>
            {SALES_SCENES.map(scene => <button className={sceneFilter === scene.id ? styles.activeFilter : styles.secondary} type="button" key={scene.id} aria-pressed={sceneFilter === scene.id} onClick={() => setSceneFilter(scene.id)}>{scene.label}</button>)}
          </div>
          <div className={styles.selectFilters}>
            <label>客户阶段<select value={stageFilter} onChange={event => setStageFilter(event.target.value)}><option value="all">全部阶段</option>{customerStages.map(stage => <option key={stage.code} value={stage.code}>{stage.name}</option>)}</select></label>
            <label>武器类型<select value={typeFilter} onChange={event => setTypeFilter(event.target.value)}><option value="all">全部类型</option>{weaponTypes.map(type => <option key={type} value={type}>{weaponCategoryLabel(type)}</option>)}</select></label>
          </div>
        </div>
        {filteredArsenal.length ? <WeaponCards items={filteredArsenal} copy={text => void copy(text)} customerId={context.customerId} /> : <div className={styles.weaponEmpty} role="status"><p>{arsenal.length ? "当前筛选没有匹配资料，请换一个场景、阶段或类型。" : "当前暂无可用销售资料。"}</p>{arsenal.length ? <button className={styles.secondary} type="button" onClick={() => { setSceneFilter("all"); setStageFilter("all"); setTypeFilter("all"); }}>清除筛选</button> : <div className={styles.weaponActions}><button className={styles.secondary} type="button" onClick={() => setTab("reply")}>返回智能回复</button><a href="/admin/knowledge">查看企业知识</a></div>}</div>}
      </details>
    </div>}
    {context.status !== "LOADING" && <>
      {tab === "reply" && <SmartReplyPanel
        key={context.customerId}
        status={replyStatus}
        reply={reply}
        result={currentReply}
        errorCode={replyError}
        busy={busy}
        onReplyChange={(value, source) => { if (source !== "selection") userOwnsReply.current = true; replyRequestVersion.current += 1; replyFlight.current?.abort(); setReply(value); }}
        onRegenerate={() => replyCheck.current?.(true)}
        onDiscard={() => { activeAnalysisSession.current = ""; userOwnsReply.current = false; setManualInputActive(false); setManualMessage(""); if (context.customerId) sessionStorage.removeItem(manualAnalysisStorageKey(memberId, context.customerId)); setAnalysis(null); setMaterials([]); setCurrentReply(null); setReply(""); setReplyStatus("waiting"); setReplyError(""); if (context.externalUserId) { publishedReply.current = ""; observedWork.current = ""; replyCheck.current?.(); } }}
        onConfirmSend={copyCurrentReply}
        mode={manualReplyMode ? "manual" : "wecom"}
        manualMessage={manualMessage}
        onManualMessageChange={editManualMessage}
        onGenerateManual={() => void loadManualReply()}
        onCopy={() => copy(reply)}
        materials={materials}
        customerStage={currentStageName}
        customerNeed={customer?.coreNeed || ""}
      />}
      {tab === "advisor" && <div className={styles.customerOperations} data-analysis-session-id={currentReply?.analysisSessionId || undefined}>
        {matched && <CustomerProfileCard key={context.customerId} customerId={context.customerId} showAdvice={false} onUpdated={updated => {
          if (activeContext.current.customerId === updated.id) setCustomer(current => current?.id === updated.id
            ? { ...current, name: updated.name, stageLabel: updated.stageLabel, currentStageId: updated.currentStage?.id, nextAction: updated.nextAction, nextFollowUpAt: updated.nextFollowUpAt }
            : current);
        }} />}
        {!matched && !analysis && !currentReply && <p role="status">尚未选择客户。请先手动选择本企业客户，或从客户会话识别后查看档案。</p>}
        {(currentReply || analysis) && <><section className={styles.card}><h2>AI判断 · 待核实</h2><p>{currentReply?.analysis.judgment || analysis?.realNeed}</p></section>
        <section className={`${styles.card} ${styles.advisorPriority}`}><h2>建议行动 · 待确认</h2><p>{currentReply?.analysis.nextAction || analysis?.recommendedAction}</p></section></>}
      </div>}
      {tab === "followup" && !matched && <p role="status">请先明确选择客户，再记录实际沟通结果。当前回复未关联客户。</p>}
      {tab === "followup" && matched && <>
        <CustomerManualFollowupForm compact key={`manual-${context.customerId}`} memberId={memberId} customerId={context.customerId} customerMessage={currentReply?.primaryQuestion || ""} conversationContext={followupConversationContext} conversationSessionId={currentReply?.analysisSessionId || ""} onSaved={async result => {
          if (activeContext.current.customerId !== result.record.customerId) return;
          const revision = currentRevision.current;
          await refreshHistory(result.record.customerId, revision);
          if (valid(revision)) setHistoryRevision(value => value + 1);
        }} />
        {history.pending.length > 0 && <details className={styles.card}><summary>待确认信息 · {history.pending.length} 条</summary>
          {history.pending.map(draft => <article key={draft.id} className={styles.draft}>
            <p className={styles.muted}>记录客户：{context.customerName} · 下次负责人：{customer?.owner?.name || "待管理员分配"}</p>
            {Object.entries(FOLLOWUP_LABELS).filter(([key]) => key !== "nextAction").map(([key, label]) => <label key={key}>{label}<textarea rows={key === "summary" ? 3 : 2} maxLength={1500} value={draft.fields[key as keyof FollowupFields]} onChange={event => updatePendingDraft(draft.id, { fields: { ...draft.fields, [key]: event.target.value } })} /></label>)}
            <label>实际动作<textarea maxLength={1500} value={draft.actualAction || ""} onChange={event => updatePendingDraft(draft.id, { actualAction: event.target.value })} /></label>
            <label>本次实际结果<textarea maxLength={1500} value={draft.actualResult || ""} onChange={event => updatePendingDraft(draft.id, { actualResult: event.target.value })} /></label>
            <label>客户反馈<textarea maxLength={2000} placeholder="如尚未反馈，请填写未反馈" value={draft.customerResponse || ""} onChange={event => updatePendingDraft(draft.id, { customerResponse: event.target.value })} /></label>
            <FollowupPlanFields mode={draft.planMode ?? "keep"} nextAction={draft.fields.nextAction} followUpAt={draft.followUpAt ?? ""}
              currentAction={customer?.nextAction} currentTime={customer?.nextFollowUpAt} maxLength={1500}
              onModeChange={value => updatePendingDraft(draft.id, { planMode: value })}
              onActionChange={value => updatePendingDraft(draft.id, { fields: { ...draft.fields, nextAction: value } })}
              onTimeChange={value => updatePendingDraft(draft.id, { followUpAt: value })} />
            <div className={styles.actions}><button disabled={busy || !draft.fields.summary.trim() || !draft.actualAction?.trim() || !draft.actualResult?.trim() || !draft.customerResponse?.trim() || (draft.planMode === "update" && !draft.fields.nextAction.trim())} onClick={() => void resolve(draft, "confirm")}>记入本次跟进</button><button className={styles.secondary} disabled={busy} onClick={() => void resolve(draft, "ignore")}>忽略</button></div>
          </article>)}
        </details>}
        <CustomerHistory key={context.customerId} customerId={context.customerId} revision={historyRevision} />
      </>}

    </>}
  </main>;
}
