"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AdvisorAnalysis } from "@/lib/types";
import { ContextRevision, FOLLOWUP_LABELS, SALES_TABS, type FollowupFields, type SalesTab } from "@/lib/sales/conversation";
import { readCurrentExternalContact, readCurrentWecomContext } from "@/lib/sales/wecom-context-client";
import { CustomerManualFollowupForm } from "@/components/customer-operations/customer-manual-followup-form";
import { SALES_SCENES, type SalesSceneTag } from "@/lib/arsenal-recommendation";
import { SmartReplyPanel, type CurrentReply } from "@/components/smart-reply-panel";
import styles from "./wecom-sales-workspace.module.css";

type Customer = { id: string; name: string; stage?: string; stageLabel?: string; currentStageId?: string; coreNeed?: string; nextAction?: string; nextFollowUpAt?: string; lastFollowUpAt?: string };
type Draft = { id: string; fields: FollowupFields };
type History = { pending: Draft[]; confirmed: Array<Draft & { confirmedBy: string; confirmedAt: string; sourceReference: string }>; previousRecords?: Array<{ id: string; operator: string; originalCommunication: string; actionTaken: string; nextAction: string; createdAt: string; usedWeapons: Array<{ id: string; title: string }> }> };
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
  AUTH_INVALID: "登录或企业授权失效，请重新登录或联系管理员。", MEMBER_FORBIDDEN: "当前成员没有访问此客户的权限。",
  LICENSE_INVALID: "接口许可不可用，请联系管理员核对。", CUSTOMER_CONTEXT_FAILED: "当前客户识别失败，可重试或手动选择。",
  AI_UNAVAILABLE: "AI建议暂时无法生成，已有档案和跟进记录仍可查看。", KNOWLEDGE_UNAVAILABLE: "企业知识库暂时不可用，本次建议未引用企业知识。",
  AI_FALLBACK: "AI 暂时不可用，已切换为规则型安全回复。",
  NETWORK_ERROR: "网络异常，请稍后重试。", CONTEXT_CHANGED: "当前客户已切换，请核对客户后再操作。",
  WECOM_CHAT_CONTEXT_REQUIRED: "请从企业微信外部单聊工具栏打开当前客户会话。",
  BLOCKED_DATAZONE_PERMISSION: "DataZone 权限尚未开通（48002）。",
  DUPLICATE_SEND_BLOCKED: "本条回复已发送或正在发送，已阻止重复操作。",
  SEND_CHAT_MESSAGE_FAILED: "发送失败，回复内容已保留，可重试。"
};

function wait(milliseconds: number) { return new Promise(resolve => window.setTimeout(resolve, milliseconds)); }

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
function manualAnalysisStorageKey(customerId: string) {
  return `marketclaw:analysis-session:${customerId}`;
}
async function api(path: string, body?: unknown) {
  const response = await fetch(path, body === undefined ? { cache: "no-store", signal: AbortSignal.timeout(35000) } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(35000) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.code || (response.status === 401 ? "AUTH_INVALID" : response.status === 403 ? "MEMBER_FORBIDDEN" : "NETWORK_ERROR"));
  return result;
}
export function WecomSalesWorkspace({ initialTab, enterpriseName, initialCustomer }: { initialTab: SalesTab; enterpriseName: string; initialCustomer?: Customer }) {
  const [tab, setTab] = useState(initialTab);
  const [context, setContext] = useState<Context>({ ...emptyContext, status: "LOADING" });
  const activeContext = useRef(context);
  const revisions = useRef(new ContextRevision());
  const currentRevision = useRef(0);
  const probing = useRef<Promise<boolean> | null>(null);
  const mounted = useRef(true);
  const activeAnalysisSession = useRef("");
  const [customers, setCustomers] = useState<Customer[]>([]);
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
    activeContext.current = next; setContext(next);
    setAnalysis(null); setMaterials([]); setReply(""); setManualMessage(""); setCurrentReply(null); setReplyStatus("loading"); setReplyError(""); setHistory({ pending: [], confirmed: [] });
    setCustomerRecommendation(null);
    setCustomer(null); setError(""); setWarning(""); setNotice(""); setBusy(false); setDeferred(false);
    return currentRevision.current;
  }, []);
  const valid = useCallback((revision: number) => mounted.current && revisions.current.current(revision), []);
  const refreshHistory = useCallback(async (id: string, revision: number) => {
    const result = await api(`/api/sales/followups?customerId=${encodeURIComponent(id)}`);
    if (valid(revision)) { setHistory(result); setCustomer(result.customer); }
  }, [valid]);
  const probe = useCallback((): Promise<boolean> => {
    if (probing.current) return probing.current;
    const original = activeContext.current;
    const before = currentRevision.current;
    let requestRevision = before;
    const operation = (async () => {
      try {
        const external = await readCurrentExternalContact();
        if (!valid(before)) return false;
        if (!external) {
          if (!/wxwork/i.test(navigator.userAgent) && original.status === "LOADING" && !original.externalUserId && initialCustomer) {
            const revision = updateContext({ ...emptyContext, status: "MATCHED", customerId: initialCustomer.id, customerName: initialCustomer.name });
            await refreshHistory(initialCustomer.id, revision);
          } else if (original.externalUserId || original.status === "LOADING") updateContext({ ...emptyContext });
          return !original.externalUserId;
        }
        if (original.externalUserId === external && original.status !== "LOADING") return true;
        const revision = updateContext({ ...emptyContext, externalUserId: external, status: "LOADING" });
        requestRevision = revision;
        const result = await api("/api/sales/context", { externalUserId: external, action: "resolve" });
        if (!valid(revision)) return false;
        // The native conversation can change while the server is resolving the first ID.
        if (await readCurrentExternalContact() !== external) throw new Error("CONTEXT_CHANGED");
        if (!valid(revision)) return false;
        activeContext.current = result; setContext(result); setManual(false);
        if (result.customerId) await refreshHistory(result.customerId, revision);
        return false;
      } catch (caught) {
        if (valid(requestRevision)) {
          if (activeContext.current.externalUserId || activeContext.current.status === "LOADING") updateContext({ ...emptyContext });
          setError(caught instanceof Error ? caught.message : "CUSTOMER_CONTEXT_FAILED");
        }
        return !original.externalUserId && original.status === "MATCHED";
      }
    })();
    probing.current = operation;
    void operation.finally(() => { if (probing.current === operation) probing.current = null; });
    return operation;
  }, [refreshHistory, updateContext, valid, initialCustomer]);
  const loadCurrentReply = useCallback(async (regenerate = false) => {
    const snapshot = activeContext.current;
    const revision = currentRevision.current;
    if (snapshot.status !== "MATCHED" || !snapshot.customerId || !snapshot.externalUserId) return;
    setReplyStatus("loading"); setReplyError(""); setCurrentReply(null); setReply("");
    try {
      const native = await readCurrentWecomContext();
      if (native.entry !== "single_chat_tools" || native.externalUserId !== snapshot.externalUserId) throw new Error("WECOM_CHAT_CONTEXT_REQUIRED");
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const result = await api("/api/sales/current-conversation-reply", {
          customerId: snapshot.customerId,
          externalUserId: snapshot.externalUserId,
          regenerate: regenerate && attempt === 0
        });
        if (!valid(revision)) return;
        if (result.status === "READY") {
          const standard = result.analysis.recommendedReply;
          const analysisSessionId = result.analysisSessionId || result.messageId;
          const normalized = { ...result, analysisSessionId, primaryQuestion: result.primaryQuestion || result.analysis.summary || "", customerReply: result.customerReply ?? { short: standard, standard, detailed: standard } };
          setCurrentReply(normalized); setReply(normalized.customerReply.standard); setReplyStatus("ready"); return;
        }
        if (result.status === "WAITING_FOR_CUSTOMER_MESSAGE") { setReplyStatus("waiting"); return; }
        await wait(1200);
      }
      throw new Error("DATAZONE_UNAVAILABLE");
    } catch (caught) {
      if (!valid(revision)) return;
      const code = caught instanceof Error ? caught.message : "DATAZONE_UNAVAILABLE";
      setReplyError(code);
      setReplyStatus(code === "BLOCKED_DATAZONE_PERMISSION" || code === "WECOM_CHAT_CONTEXT_REQUIRED" ? "blocked" : code === "DATAZONE_NO_NOTIFICATION" || code === "DATAZONE_NOT_CONFIGURED" ? "disconnected" : "error");
    }
  }, [valid]);
  const loadManualReply = useCallback(async () => {
    const snapshot = activeContext.current;
    const revision = currentRevision.current;
    const communication = manualMessage.trim();
    if (snapshot.status !== "MATCHED" || !snapshot.customerId || snapshot.externalUserId || !communication) return;
    const analysisSessionId = crypto.randomUUID();
    activeAnalysisSession.current = analysisSessionId;
    sessionStorage.removeItem(manualAnalysisStorageKey(snapshot.customerId));
    setAnalysis(null); setMaterials([]); setReply(""); setCurrentReply(null); setWarning("");
    setBusy(true); setReplyStatus("loading"); setReplyError(""); setNotice("");
    const requestIsCurrent = () => valid(revision) && activeAnalysisSession.current === analysisSessionId;
    try {
      const result = await api("/api/sales/analyze", {
        customerId: snapshot.customerId,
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
      sessionStorage.setItem(manualAnalysisStorageKey(snapshot.customerId), JSON.stringify({ communication, analysis: result.analysis, materials: result.materials || [], currentReply: nextReply, reply: result.smartReply.customerReply.standard } satisfies PersistedManualAnalysis));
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
  }, [manualMessage, valid]);
  useEffect(() => {
    mounted.current = true; void probe();
    const foreground = () => { if (document.visibilityState === "visible") void probe(); };
    const visibility = () => {
      if (document.visibilityState !== "visible" && /wxwork/i.test(navigator.userAgent)) {
        updateContext({ ...emptyContext, status: "LOADING" });
        probing.current = null;
      } else foreground();
    };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) { updateContext({ ...emptyContext, status: "LOADING" }); probing.current = null; foreground(); } };
    const focus = () => {
      // Some native clients only deliver focus when returning from another chat.
      // Hide the old customer's data before waiting for the native bridge.
      if (/wxwork/i.test(navigator.userAgent)) { updateContext({ ...emptyContext, status: "LOADING" }); probing.current = null; }
      foreground();
    };
    window.addEventListener("pageshow", restore);
    window.addEventListener("focus", focus); document.addEventListener("visibilitychange", visibility);
    const timer = window.setInterval(foreground, 2500);
    return () => { mounted.current = false; currentRevision.current = revisions.current.advance(); window.clearInterval(timer); window.removeEventListener("focus", focus); document.removeEventListener("visibilitychange", visibility); window.removeEventListener("pageshow", restore); };
  }, [probe, updateContext]);
  useEffect(() => {
    if (tab === "reply" && context.status === "MATCHED" && context.externalUserId) void loadCurrentReply();
  }, [tab, context.status, context.customerId, context.externalUserId, loadCurrentReply]);
  useEffect(() => {
    if (context.status !== "MATCHED" || !context.customerId || context.externalUserId) return;
    const stored = sessionStorage.getItem(manualAnalysisStorageKey(context.customerId));
    if (!stored) return;
    try {
      const restored = JSON.parse(stored) as PersistedManualAnalysis;
      if (!restored.communication || !restored.analysis || !restored.currentReply?.analysisSessionId || restored.currentReply.analysisSessionId !== restored.currentReply.messageId) throw new Error("invalid persisted analysis session");
      activeAnalysisSession.current = restored.currentReply.analysisSessionId;
      setManualMessage(restored.communication); setAnalysis(restored.analysis); setMaterials(restored.materials || []); setCurrentReply(restored.currentReply); setReply(restored.reply || restored.currentReply.customerReply.standard); setReplyStatus("ready");
    } catch { sessionStorage.removeItem(manualAnalysisStorageKey(context.customerId)); }
  }, [context.status, context.customerId, context.externalUserId]);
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
      const result = await api("/api/sales/followups", { action, id: draft.id, customerId: id, fields: draft.fields });
      await refreshHistory(id, revision);
      if (valid(revision)) { setNotice(result.status === "confirmed" ? "已记入本次跟进。下次生成建议将使用已确认信息。" : "已忽略，相同内容不会再次提醒。"); setAnalysis(null); setMaterials([]); }
    });
  }
  async function copy(text: string) { try { await navigator.clipboard.writeText(text); setNotice("已复制，请核对后自行发送。"); } catch { setNotice("复制不可用，请选中文字复制。"); } }
  const matched = context.status === "MATCHED";
  const manualReplyMode = matched && !context.externalUserId;
  const recommendedMaterials = customerRecommendation?.weapons ?? (materials.length ? materials : []);
  const followupConversationContext = currentReply && analysis && currentReply.analysisSessionId
    ? [`客户问题：${currentReply.primaryQuestion}`, `AI判断：${analysis.summary}`, `下一步：${analysis.recommendedAction}`, `建议回复：${currentReply.customerReply.standard}`].filter(Boolean).join("\n")
    : "";
  const weaponTypes = Array.from(new Set(arsenal.map(item => item.category))).sort((left, right) => weaponCategoryLabel(left).localeCompare(weaponCategoryLabel(right), "zh-CN"));
  const filteredArsenal = arsenal.filter(item => (
    (sceneFilter === "all" || item.salesScenes?.some(scene => scene.id === sceneFilter))
    && (stageFilter === "all" || item.applicableStageCode === stageFilter)
    && (typeFilter === "all" || item.category === typeFilter)
  ));
  const currentStageName = customer?.stageLabel || "阶段待确认";
  return <main className={styles.workspace}>
    <header className={styles.header}><h1>{enterpriseName}</h1><a href="/">工作台</a></header>
    <section className={styles.context} aria-label="当前客户" data-context-status={context.status}>
      <div className={styles.contextIdentity}><small>当前客户</small><strong>{context.status === "LOADING" ? "正在识别…" : matched || context.status === "NEW_CUSTOMER" ? context.customerName || "已识别客户" : "暂未识别"}</strong>{matched && customer ? <span>{currentStageName}</span> : null}</div>
      {(matched || context.status === "NEW_CUSTOMER") && !context.externalUserId && <small>手动选择 · 当前入口未提供客户身份</small>}
      {context.status === "NEW_CUSTOMER" && <><p>状态：尚未建档</p><p>已识别当前企业微信客户，建立档案后即可开始持续跟进。</p>{!deferred ? <div className={styles.actions}><button disabled={busy} onClick={async () => {
        const revision = currentRevision.current; const external = context.externalUserId; setBusy(true);
        try { if (!await probe() || !valid(revision)) return; const result = await api("/api/sales/context", { externalUserId: external, action: "create" }); if (!valid(revision)) return; const latestExternal = await readCurrentExternalContact(); if (!valid(revision)) return; if (latestExternal !== external) { updateContext({ ...emptyContext }); setError("CONTEXT_CHANGED"); return; } activeContext.current = result; setContext(result); await refreshHistory(result.customerId, revision); }
        catch (caught) { if (valid(revision)) setError(caught instanceof Error ? caught.message : "NETWORK_ERROR"); } finally { if (valid(revision)) setBusy(false); }
      }}>建立客户档案</button><button className={styles.secondary} onClick={() => setDeferred(true)}>暂不建档</button></div> : <p>暂不建档，不会保存客户信息。<button className={styles.secondary} onClick={() => setDeferred(false)}>返回</button></p>}</>}
      {context.status === "NO_CURRENT_CUSTOMER" && <div className={styles.actions}><button className={styles.secondary} onClick={() => void probe()}>重试</button><button className={styles.secondary} onClick={async () => { try { const result = await api("/api/sales/context"); setCustomers(result.customers); setManual(true); } catch { setError("NETWORK_ERROR"); } }}>手动选择客户</button></div>}
      {manual && !context.externalUserId && <label>手动选择客户<select aria-label="手动选择客户" value={context.customerId} onChange={event => void chooseManual(event.target.value)}><option value="">选择客户</option>{customers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
    </section>
    <nav className={styles.tabs} aria-label="销售功能">{SALES_TABS.map(item => <button key={item.id} aria-current={tab === item.id ? "page" : undefined} onClick={() => { setTab(item.id); void probe(); }}>{item.label}{item.id === "followup" && history.pending.length > 0 ? ` · ${history.pending.length}` : ""}</button>)}</nav>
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
    {matched && <>
      {tab === "reply" && <SmartReplyPanel
        key={currentReply?.analysisSessionId || "empty-reply"}
        status={replyStatus}
        reply={reply}
        result={currentReply}
        errorCode={replyError}
        busy={busy}
        onReplyChange={setReply}
        onRegenerate={() => void loadCurrentReply(true)}
        onDiscard={() => { activeAnalysisSession.current = ""; if (context.customerId) sessionStorage.removeItem(manualAnalysisStorageKey(context.customerId)); setAnalysis(null); setMaterials([]); setCurrentReply(null); setReply(""); setReplyStatus("waiting"); setReplyError(""); }}
        onConfirmSend={() => void copy(reply)}
        mode={manualReplyMode ? "manual" : "wecom"}
        manualMessage={manualMessage}
        onManualMessageChange={setManualMessage}
        onGenerateManual={() => void loadManualReply()}
        onCopy={() => void copy(reply)}
        materials={materials}
        customerStage={currentStageName}
        customerNeed={customer?.coreNeed || ""}
      />}
      {tab === "advisor" && <div className={styles.customerOperations} data-analysis-session-id={currentReply?.analysisSessionId || undefined}>
        <section className={styles.card}><h2>客户判断</h2><p>{currentReply?.analysis.judgment || analysis?.realNeed || customer?.coreNeed || "暂无足够信息，待确认客户需求。"}</p></section>
        <section className={`${styles.card} ${styles.advisorPriority}`}><h2>优先行动</h2><p>{currentReply?.analysis.nextAction || analysis?.recommendedAction || customer?.nextAction || "先确认客户当前最关心的问题。"}</p></section>
      </div>}
      {tab === "followup" && <>
        <CustomerManualFollowupForm compact key={`manual-${context.customerId}`} customerId={context.customerId} conversationContext={followupConversationContext} conversationSessionId={currentReply?.analysisSessionId || ""} onSaved={() => refreshHistory(context.customerId, currentRevision.current)} />
        {history.pending.length > 0 && <details className={styles.card}><summary>待确认信息 · {history.pending.length} 条</summary>
          {history.pending.map(draft => <article key={draft.id} className={styles.draft}><p className={styles.muted}>仅在核实后记入跟进。</p>{Object.entries(FOLLOWUP_LABELS).map(([key, label]) => <label key={key}>{label}<textarea aria-label={label} rows={key === "summary" ? 3 : 2} maxLength={1500} value={draft.fields[key as keyof FollowupFields]} onChange={event => setHistory(current => ({ ...current, pending: current.pending.map(item => item.id === draft.id ? { ...item, fields: { ...item.fields, [key]: event.target.value } } : item) }))} /></label>)}<div className={styles.actions}><button disabled={busy || !draft.fields.summary.trim()} onClick={() => void resolve(draft, "confirm")}>记入本次跟进</button><button className={styles.secondary} disabled={busy} onClick={() => void resolve(draft, "ignore")}>忽略</button></div></article>)}
        </details>}
        <details className={styles.card}><summary>已确认跟进 · {history.confirmed.length} 条</summary>
          {history.confirmed.length ? history.confirmed.map(item => <article key={item.id} className={styles.material}><p>{item.fields.summary}</p>{Object.entries(item.fields).filter(([key, value]) => key !== "summary" && value).map(([key, value]) => <p key={key}><strong>{FOLLOWUP_LABELS[key as keyof FollowupFields]}：</strong>{value}</p>)}<small>{item.confirmedBy} · {new Date(item.confirmedAt).toLocaleString("zh-CN")} · 销售确认</small></article>) : <p>暂无已确认跟进。</p>}
          <a href="/">查看电脑版历史记录</a>
        </details>
      </>}
      {tab === "followup" && Boolean(history.previousRecords?.length) && <details className={styles.card}><summary>历史作战记录 · {history.previousRecords?.length} 条</summary>{history.previousRecords?.map(record => <article key={record.id} className={styles.material}><p>{record.originalCommunication}</p><p>实际动作：{record.actionTaken.replace(/；?已人工引用武器/g, "")}</p>{record.actionTaken.includes("已人工引用武器") && record.usedWeapons.length ? <p>使用武器：{record.usedWeapons.map(weapon => weapon.title).join("、")}</p> : null}<p>下一步：{record.nextAction}</p><small>{record.operator} · {new Date(record.createdAt).toLocaleString("zh-CN")}</small></article>)}</details>}
    </>}
  </main>;
}
