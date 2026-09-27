"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AdvisorAnalysis } from "@/lib/types";
import { ContextRevision, FOLLOWUP_LABELS, SALES_TABS, type FollowupFields, type SalesTab } from "@/lib/sales/conversation";
import { readCurrentExternalContact } from "@/lib/sales/wecom-context-client";
import styles from "./wecom-sales-workspace.module.css";

type Customer = { id: string; name: string; stage?: string; coreNeed?: string; nextAction?: string };
type Draft = { id: string; fields: FollowupFields };
type History = { pending: Draft[]; confirmed: Array<Draft & { confirmedBy: string; confirmedAt: string; sourceReference: string }>; previousRecords?: Array<{ id: string; operator: string; originalCommunication: string; actionTaken: string; nextAction: string; createdAt: string }> };
type Material = {
  id: string; title: string; category: string; description: string; script: string; sourceAssetId?: string | null; url: string;
  applicableStage?: string; audience?: string; useScenario?: string; nextAction?: string; knowledgeReference?: string;
};
type CustomerStage = { code: string; name: string; goal: string; customerStatusDescription: string; recommendedWeapons: Array<{ id: string; name: string }>; nextStage: null | { code: string; name: string } };
type Context = { status: "LOADING" | "MATCHED" | "NEW_CUSTOMER" | "NO_CURRENT_CUSTOMER"; externalUserId: string; customerId: string; customerName: string };
const emptyContext: Context = { status: "NO_CURRENT_CUSTOMER", externalUserId: "", customerId: "", customerName: "" };
const messages: Record<string, string> = {
  AUTH_INVALID: "登录或企业授权失效，请重新登录或联系管理员。", MEMBER_FORBIDDEN: "当前成员没有访问此客户的权限。",
  LICENSE_INVALID: "接口许可不可用，请联系管理员核对。", CUSTOMER_CONTEXT_FAILED: "当前客户识别失败，可重试或手动选择。",
  AI_UNAVAILABLE: "AI建议暂时无法生成，已有档案和跟进记录仍可查看。", KNOWLEDGE_UNAVAILABLE: "企业知识库暂时不可用，本次建议未引用企业知识。",
  NETWORK_ERROR: "网络异常，请稍后重试。", CONTEXT_CHANGED: "当前客户已切换，请核对客户后再操作。"
};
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
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [manual, setManual] = useState(false);
  const [source, setSource] = useState("");
  const [history, setHistory] = useState<History>({ pending: [], confirmed: [] });
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [analysis, setAnalysis] = useState<AdvisorAnalysis | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [arsenal, setArsenal] = useState<Material[]>([]);
  const [customerStages, setCustomerStages] = useState<CustomerStage[]>([]);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [notice, setNotice] = useState("");
  const [deferred, setDeferred] = useState(false);
  const updateContext = useCallback((next: Context) => {
    currentRevision.current = revisions.current.advance();
    activeContext.current = next; setContext(next);
    setSource(""); setAnalysis(null); setMaterials([]); setReply(""); setHistory({ pending: [], confirmed: [] });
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
    if (tab !== "arsenal" || arsenal.length) return;
    let active = true;
    void api("/api/sales/arsenal").then(result => { if (active) { setArsenal(result.items || []); setCustomerStages(result.customerStages || []); } }).catch(caught => {
      if (active) setError(caught instanceof Error ? caught.message : "NETWORK_ERROR");
    });
    return () => { active = false; };
  }, [tab, arsenal.length]);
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
  async function generate() {
    const communication = source; setAnalysis(null); setMaterials([]); setReply(""); setWarning("");
    await withCustomer(async (id, revision) => {
      // Staging and suggestions fail independently; neither creates an official followup.
      const results = await Promise.allSettled([
        api("/api/sales/followups", { action: "stage", customerId: id, sourceText: communication }).then(() => refreshHistory(id, revision)),
        api("/api/sales/analyze", { customerId: id, communication }).then(result => {
          if (valid(revision)) { setAnalysis(result.analysis); setMaterials(result.materials); setReply(result.analysis.replies.standard); setWarning(result.warning || ""); }
        })
      ]);
      if (valid(revision)) for (const result of results) if (result.status === "rejected") setError(result.reason instanceof Error ? result.reason.message : "NETWORK_ERROR");
    });
  }
  async function resolve(draft: Draft, action: "confirm" | "ignore") {
    await withCustomer(async (id, revision) => {
      const result = await api("/api/sales/followups", { action, id: draft.id, customerId: id, fields: draft.fields });
      await refreshHistory(id, revision);
      if (valid(revision)) { setNotice(result.status === "confirmed" ? "已记入本次跟进。下次生成建议将使用已确认信息。" : "已忽略，相同内容不会再次提醒。"); setAnalysis(null); setMaterials([]); setReply(""); }
    });
  }
  async function copy(text: string) { try { await navigator.clipboard.writeText(text); setNotice("已复制，请核对后自行发送。"); } catch { setNotice("复制不可用，请选中文字复制。"); } }
  const matched = context.status === "MATCHED";
  const visibleMaterials = materials.length ? materials : arsenal;
  return <main className={styles.workspace}>
    <header className={styles.header}><div><span className={styles.eyebrow}>MarketClaw · 销售助手</span><h1>{enterpriseName}</h1></div><a href="/">电脑版</a></header>
    <section className={styles.context} aria-label="当前客户" data-context-status={context.status}>
      <strong>{context.status === "LOADING" ? "正在识别当前客户…" : matched || context.status === "NEW_CUSTOMER" ? `当前客户：${context.customerName || "已识别的企微客户（姓名暂不可用）"}` : "暂未识别当前客户"}</strong>
      {(matched || context.status === "NEW_CUSTOMER") && <small>{context.externalUserId ? "已自动识别当前企业微信客户" : "手动选择 · 当前入口未提供客户身份"}</small>}
      {context.status === "NEW_CUSTOMER" && <><p>状态：尚未建档</p><p>已识别当前企业微信客户，建立档案后即可开始持续跟进。</p>{!deferred ? <div className={styles.actions}><button disabled={busy} onClick={async () => {
        const revision = currentRevision.current; const external = context.externalUserId; setBusy(true);
        try { if (!await probe() || !valid(revision)) return; const result = await api("/api/sales/context", { externalUserId: external, action: "create" }); if (!valid(revision)) return; const latestExternal = await readCurrentExternalContact(); if (!valid(revision)) return; if (latestExternal !== external) { updateContext({ ...emptyContext }); setError("CONTEXT_CHANGED"); return; } activeContext.current = result; setContext(result); await refreshHistory(result.customerId, revision); }
        catch (caught) { if (valid(revision)) setError(caught instanceof Error ? caught.message : "NETWORK_ERROR"); } finally { if (valid(revision)) setBusy(false); }
      }}>建立客户档案</button><button className={styles.secondary} onClick={() => setDeferred(true)}>暂不建档</button></div> : <p>暂不建档，不会保存客户信息。<button className={styles.secondary} onClick={() => setDeferred(false)}>返回</button></p>}</>}
      {context.status === "NO_CURRENT_CUSTOMER" && <div className={styles.actions}><button className={styles.secondary} onClick={() => void probe()}>重试</button><button className={styles.secondary} onClick={async () => { try { const result = await api("/api/sales/context"); setCustomers(result.customers); setManual(true); } catch { setError("NETWORK_ERROR"); } }}>手动选择客户</button></div>}
      {manual && !context.externalUserId && <label>手动选择客户<select aria-label="手动选择客户" value={context.customerId} onChange={event => void chooseManual(event.target.value)}><option value="">选择客户</option>{customers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
    </section>
    <nav className={styles.tabs} aria-label="销售功能">{SALES_TABS.map(item => <button key={item.id} aria-current={tab === item.id ? "page" : undefined} onClick={() => { setTab(item.id); void probe(); }}>{item.label}{item.id === "followup" && history.pending.length > 0 ? ` · ${history.pending.length}` : ""}</button>)}</nav>
    <p className={styles.muted}>尚未开通自动聊天内容分析。客户身份识别不代表已读取聊天正文；手工输入或粘贴仅作为临时补充。</p>
    {error && <p className={styles.error} role="alert" data-error-code={error}>{messages[error] || "操作未完成，请核对输入后重试。"}</p>}
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    {warning && <p role="status" className={styles.notice}>{messages[warning]}</p>}
    {tab === "arsenal" && <><section className={styles.card}><h2>客户推进阶段</h2><p className={styles.muted}>企业管理员配置的推进模型，仅供销售查看和使用。</p>{customerStages.length ? customerStages.map((stage, index) => <article key={stage.code} className={styles.material}><small>阶段 {index + 1} · {stage.code}</small><h3>{stage.name}</h3><p><strong>阶段目标：</strong>{stage.goal}</p><p><strong>客户状态：</strong>{stage.customerStatusDescription}</p><p><strong>推荐销售武器：</strong>{stage.recommendedWeapons.length ? stage.recommendedWeapons.map(item => item.name).join("、") : "暂未关联"}</p><p><strong>下一阶段：</strong>{stage.nextStage?.name ?? "最终阶段"}</p></article>) : <p>当前企业还没有可用的客户推进阶段，请联系企业管理员初始化或维护经营配置。</p>}</section><section className={styles.card}><h2>{materials.length ? "本次沟通推荐武器" : "企业销售武器库"}</h2>{visibleMaterials.length ? <>{visibleMaterials.map(item => <article key={item.id} className={styles.material}>
      <small>{item.category}{item.applicableStage ? ` · 适用推进阶段：${item.applicableStage}` : ""}</small><h3>{item.title}</h3>
      {item.audience ? <p><strong>适用客户：</strong>{item.audience}</p> : null}
      {item.useScenario ? <p><strong>使用场景：</strong>{item.useScenario}</p> : null}
      <p><strong>客户资料：</strong>{item.description}</p>
      {item.script ? <><p><strong>配套讲解话术：</strong>{item.script}</p><button className={styles.secondary} onClick={() => void copy(item.script)}>复制资料话术</button></> : null}
      {item.nextAction ? <p><strong>下一步动作：</strong>{item.nextAction}</p> : null}
      {item.knowledgeReference ? <p><strong>关联知识库内容：</strong>{item.knowledgeReference}</p> : null}
      {materials.length ? <p>推荐原因：{analysis?.recommendedArsenalReasons?.[item.id] || "与本次沟通匹配"}</p> : null}
      {item.url && <a href={item.url} target="_blank" rel="noreferrer">打开资料</a>}{item.sourceAssetId && context.customerId ? <a href={`/?customerId=${encodeURIComponent(context.customerId)}`}>前往来源资产区核对授权并人工复制</a> : null}
    </article>)}</> : <p>当前企业还没有可用的销售武器，请联系企业管理员初始化或维护经营配置。</p>}</section></>}
    {matched && <>
      {tab !== "followup" && <section className={styles.card}><label htmlFor="communication">本次沟通</label><textarea id="communication" rows={5} maxLength={4000} value={source} onChange={event => setSource(event.target.value)} placeholder="粘贴需要分析的客户沟通内容" /><p className={styles.muted}>来源：销售粘贴。本应用当前没有自动读取聊天正文的权限；提交后会保存待确认草稿，确认后才正式入档。</p><button disabled={busy || !source.trim()} onClick={() => void generate()}>{busy ? "正在整理…" : analysis ? "重新生成建议" : "生成建议与待确认信息"}</button></section>}
      {tab === "reply" && <section className={styles.card}><h2>智能回复</h2>{analysis ? <><div className={styles.replyChoices}>{(["short", "standard", "detailed"] as const).map((key, index) => <article key={key}><h3>{["简短回复", "专业回复", "详细回复"][index]}</h3><p>{analysis.replies[key]}</p><button className={styles.secondary} onClick={() => setReply(analysis.replies[key])}>使用{["简短", "专业", "详细"][index]}回复</button></article>)}</div><label htmlFor="reply-draft">编辑回复</label><textarea id="reply-draft" rows={5} value={reply} onChange={event => setReply(event.target.value)} /><button disabled={!reply} onClick={() => void withCustomer(async () => copy(reply))}>复制回复</button><small>不会自动发送客户消息。</small></> : <p className={styles.muted}>提供本次沟通后生成建议，已确认的历史跟进会作为上下文。</p>}</section>}
      {tab === "advisor" && <><section className={styles.card}><h2>已确认事实</h2>{history.confirmed.length ? history.confirmed.slice(0, 3).map(item => <p key={item.id}>{item.fields.summary}</p>) : <p>暂无销售确认的跟进事实。</p>}<details><summary>客户全貌</summary><p>客户：{customer?.name}</p><p>档案需求：{customer?.coreNeed}</p><p>阶段：{customer?.stage}</p><p>下一步：{customer?.nextAction}</p></details></section><section className={styles.card}><h2>分析与建议 · 待销售判断</h2>{analysis ? <><dl>{[["当前需求", analysis.realNeed], ["客户阶段", analysis.cooperationStage], ["关注点", analysis.customerState], ["关键人物 / 关系判断", analysis.relationshipRead], ["建议策略", analysis.strategy], ["下一步建议", analysis.recommendedAction]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "待确认"}</dd></div>)}</dl><h3>风险</h3><ul>{analysis.risks.map((risk, index) => <li key={index}>{risk}</li>)}</ul><h3>待确认信息</h3>{analysis.customerSandboxSignals?.pendingItems?.map((item, index) => <p key={index}>{item}</p>)}<p className={styles.muted}>推断不会自动修改客户事实。项目、承诺等来源信息请在跟进记录中核对。</p></> : <p>填写本次沟通，生成针对当前客户的分析。</p>}</section></>}
      {tab === "followup" && <><section className={styles.card}><h2>待确认信息</h2>{history.pending.length ? history.pending.map(draft => <article key={draft.id} className={styles.draft}><h3>发现新的跟进信息</h3><p className={styles.muted}>以下是从销售提供的内容中提取的候选信息，请核实归属与真实性。</p>{Object.entries(FOLLOWUP_LABELS).map(([key, label]) => <label key={key}>{label}<textarea aria-label={label} rows={key === "summary" ? 3 : 2} maxLength={1500} value={draft.fields[key as keyof FollowupFields]} onChange={event => setHistory(current => ({ ...current, pending: current.pending.map(item => item.id === draft.id ? { ...item, fields: { ...item.fields, [key]: event.target.value } } : item) }))} /></label>)}<div className={styles.actions}><button disabled={busy || !draft.fields.summary.trim()} onClick={() => void resolve(draft, "confirm")}>记入本次跟进</button><button className={styles.secondary} disabled={busy} onClick={() => void resolve(draft, "ignore")}>忽略</button></div><small>可先编辑，再确认。编辑后的内容将被保存。</small></article>) : <p>当前没有需要确认的新跟进信息。</p>}</section><section className={styles.card}><h2>已确认跟进</h2>{history.confirmed.length ? history.confirmed.map(item => <article key={item.id} className={styles.material}><p>{item.fields.summary}</p>{Object.entries(item.fields).filter(([key, value]) => key !== "summary" && value).map(([key, value]) => <p key={key}><strong>{FOLLOWUP_LABELS[key as keyof FollowupFields]}：</strong>{value}</p>)}<small>{item.confirmedBy} · {new Date(item.confirmedAt).toLocaleString("zh-CN")} · 销售确认</small></article>) : <p>这是该客户在此工作区的第一次确认跟进。</p>}<a href="/">查看电脑版历史记录</a></section></>}
      {tab === "followup" && Boolean(history.previousRecords?.length) && <section className={styles.card}><h2>已有作战记录</h2><p className={styles.muted}>保留原记录，不标记为本轮销售确认的事实。</p>{history.previousRecords?.map(record => <article key={record.id} className={styles.material}><p>{record.originalCommunication}</p><p>实际动作：{record.actionTaken}</p><p>下一步：{record.nextAction}</p><small>{record.operator} · {new Date(record.createdAt).toLocaleString("zh-CN")}</small></article>)}</section>}
    </>}
  </main>;
}
