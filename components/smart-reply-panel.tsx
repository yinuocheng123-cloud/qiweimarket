"use client";

import { useEffect, useRef, useState } from "react";
import type { ReplyMode } from "@/lib/types";
import styles from "./wecom-sales-workspace.module.css";

type ReplyMaterial = { id: string; title: string; description?: string; recommendationReason?: string; url?: string };
type ReplyCitation = { sourceId: string; name: string; type: string; contentHash: string; location: string; excerpt: string; score: number };
type SourceMarker = { source_id: string; content_hash: string };
type ResultCitation = ReplyCitation | SourceMarker;
type CitationSource = { id: string; name: string; type: string; contentHash: string; normalizedText: string; updatedAt: string; sourceUpdated: boolean };
type CitationReader = { citation: ReplyCitation; status: "loading" | "ready" | "error"; source?: CitationSource; error?: string };

export type CurrentReply = {
  smartReplyId: string;
  messageId: string;
  analysisSessionId: string;
  primaryQuestion: string;
  generationMode?: "STANDARD" | "RULE_FALLBACK";
  fallbackReason?: string | null;
  reused: boolean;
  customerReply: Record<ReplyMode, string>;
  optionStatus?: Record<ReplyMode, "ready" | "failed" | "insufficient_evidence">;
  replyContract?: string;
  optionCitations?: Record<ReplyMode, ResultCitation[]>;
  analysis: {
    intentLabel: string;
    judgment: string;
    nextAction: string;
    risk: string;
    possibility?: string;
    knowledgeCitations?: ResultCitation[];
  };
};

const replyModes: Array<{ id: ReplyMode; label: string; hint: string }> = [
  { id: "short", label: "简短", hint: "快速回应" },
  { id: "standard", label: "标准", hint: "信息完整" },
  { id: "detailed", label: "详细", hint: "解释更充分" }
];

function readableCitationName(name: string) {
  return name.replace(/^\[[^\]]+\]\s*/, "").replace(/^原配精材[｜|]\s*/, "").trim() || "企业知识资料";
}

export function SmartReplyPanel({ status, reply, result, errorCode, busy, onReplyChange, onRegenerate, onDiscard, onConfirmSend, mode, manualMessage, onManualMessageChange, onGenerateManual, onCopy, materials, customerStage, customerNeed }: {
  status: "loading" | "waiting" | "ready" | "blocked" | "disconnected" | "error";
  reply: string;
  result: CurrentReply | null;
  errorCode: string;
  busy: boolean;
  onReplyChange: (value: string, source?: "selection") => void;
  onRegenerate: () => void;
  onDiscard: () => void;
  onConfirmSend: () => Promise<boolean>;
  mode: "wecom" | "manual";
  manualMessage: string;
  onManualMessageChange: (value: string) => void;
  onGenerateManual: () => void;
  onCopy: () => Promise<boolean>;
  materials: ReplyMaterial[];
  customerStage: string;
  customerNeed: string;
}) {
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const citationTriggerRef = useRef<HTMLButtonElement | null>(null);
  const citationCloseRef = useRef<HTMLButtonElement>(null);
  const citationRequestId = useRef(0);
  const citationController = useRef<AbortController | null>(null);
  const citationScrollY = useRef(0);
  const [replyMode, setReplyMode] = useState<ReplyMode>("standard");
  const [citationReader, setCitationReader] = useState<CitationReader | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<{ result: "success" | "error"; attempt: number } | null>(null);
  const copyAttempt = useRef(0);
  const bestMaterials = materials.slice(0, 3);
  const visibleModes = mode === "wecom" ? [{ id: "short" as const, label: "稳妥回应", hint: "先确认理解" }, { id: "standard" as const, label: "价值沟通", hint: "说明有据价值" }, { id: "detailed" as const, label: "推进下一步", hint: "约定具体行动" }] : replyModes;
  const tierStatus = result?.optionStatus?.[replyMode] ?? "ready";
  const showPilotAction = result?.replyContract === "three-strategy-v4" || result?.replyContract === "three-strategy-v3";
  const sourceMarkerOnly = showPilotAction || result?.replyContract === "three-strategy-v2";
  const selectedCitations = result?.optionCitations?.[replyMode] ?? result?.analysis.knowledgeCitations ?? [];
  const sourceMarkers = sourceMarkerOnly ? selectedCitations.filter((item): item is SourceMarker => "source_id" in item && typeof item.source_id === "string" && typeof item.content_hash === "string") : [];
  const activeCitations = sourceMarkerOnly ? [] : selectedCitations.filter((item): item is ReplyCitation => "sourceId" in item);
  const singleReplyOnly = !result?.optionStatus && mode === "wecom" && !!result && new Set(replyModes.map(item => result.customerReply[item.id].trim())).size === 1;
  // Safety boundary: no native send or draft API; salesperson copies, reviews and sends.

  useEffect(() => {
    function fitEditors() {
      for (const [editor, maximum] of [[messageRef.current, 240], [replyRef.current, 420]] as const) {
        if (!editor) continue;
        editor.style.height = "auto";
        editor.style.height = `${Math.min(editor.scrollHeight + 2, maximum)}px`;
      }
    }
    fitEditors();
    window.addEventListener("resize", fitEditors);
    return () => window.removeEventListener("resize", fitEditors);
  }, [manualMessage, reply, result?.analysisSessionId]);

  useEffect(() => {
    if (result?.analysisSessionId) setReplyMode("standard");
    citationController.current?.abort();
    citationRequestId.current += 1;
    setCitationReader(null);
  }, [result?.analysisSessionId]);

  useEffect(() => {
    copyAttempt.current += 1;
    setCopyFeedback(null);
  }, [reply, result?.analysisSessionId]);

  useEffect(() => {
    if (!copyFeedback) return;
    const timeout = window.setTimeout(() => {
      setCopyFeedback(latest => latest?.attempt === copyFeedback.attempt ? null : latest);
    }, 2400);
    return () => window.clearTimeout(timeout);
  }, [copyFeedback]);

  async function handleCopy() {
    const attempt = ++copyAttempt.current;
    if (tierStatus !== "ready" || !reply.trim()) return;
    const succeeded = await (mode === "wecom" ? onConfirmSend : onCopy)();
    if (attempt === copyAttempt.current) setCopyFeedback({ result: succeeded ? "success" : "error", attempt });
  }

  function chooseMode(nextMode: ReplyMode) {
    if (singleReplyOnly && nextMode !== "standard") return;
    setReplyMode(nextMode);
    const nextReply = result?.customerReply[nextMode];
    if (nextReply !== undefined) onReplyChange(nextReply, "selection");
    citationController.current?.abort();
    citationRequestId.current += 1;
    setCitationReader(null);
  }

  function closeCitation() {
    citationController.current?.abort();
    citationRequestId.current += 1;
    setCitationReader(null);
    requestAnimationFrame(() => {
      window.scrollTo({ top: citationScrollY.current, behavior: "instant" });
      citationTriggerRef.current?.focus();
    });
  }

  async function openCitation(citation: ReplyCitation, trigger: HTMLButtonElement) {
    if (sourceMarkerOnly) return;
    citationTriggerRef.current = trigger;
    citationScrollY.current = window.scrollY;
    citationController.current?.abort();
    const controller = new AbortController();
    citationController.current = controller;
    const requestId = ++citationRequestId.current;
    setCitationReader({ citation, status: "loading" });
    try {
      const response = await fetch(`/api/knowledge/citations/${encodeURIComponent(citation.sourceId)}?contentHash=${encodeURIComponent(citation.contentHash)}`, { cache: "no-store", signal: controller.signal });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "引用资料暂时无法读取");
      if (citationRequestId.current === requestId) setCitationReader({ citation, status: "ready", source: body });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (citationRequestId.current === requestId) setCitationReader({ citation, status: "error", error: error instanceof Error ? error.message : "引用资料暂时无法读取" });
    }
  }

  useEffect(() => {
    if (!citationReader) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") closeCitation(); };
    window.addEventListener("keydown", onKeyDown);
    requestAnimationFrame(() => citationCloseRef.current?.focus());
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", onKeyDown); };
  }, [citationReader?.citation.sourceId]);

  const citationMatch = citationReader?.status === "ready" && citationReader.source && !citationReader.source.sourceUpdated
    ? citationReader.source.normalizedText.indexOf(citationReader.citation.excerpt)
    : -1;

  return <section className={`${styles.card} ${styles.smartReply}`} aria-labelledby="smart-reply-heading" aria-busy={status === "loading" || busy} data-analysis-session-id={result?.analysisSessionId || undefined} data-final-response-source={result?.generationMode === "RULE_FALLBACK" ? "RULE_FALLBACK" : result ? "ARK" : undefined} data-fallback-reason={result?.fallbackReason || undefined}>
    <div className={styles.sectionHeading}>
      <div>{mode === "manual" ? <small>主动输入</small> : null}<h2 id="smart-reply-heading">智能回复</h2></div>
    </div>

    <section className={styles.customerMessage} aria-labelledby="customer-message-heading">
      <h3 id="customer-message-heading">{mode === "wecom" ? "客户问题" : "客户消息"}</h3>
      <div className={styles.manualReplyInput}><label htmlFor="manual-customer-message">输入或粘贴客户原话</label><textarea ref={messageRef} id="manual-customer-message" rows={3} maxLength={4000} value={manualMessage} onChange={event => onManualMessageChange(event.target.value)} placeholder="客户原话：保留本次问题。前文 / 当前情况：可补充已核实的进度和客户最新要求，未知状态请注明。" /><button type="button" disabled={!manualMessage.trim()} onClick={onGenerateManual}>{busy ? "正在生成，可提交新问题" : "生成推荐回复"}</button><small>可在原话后补充前文和当前情况，不自动记入跟进。</small></div>
      {mode === "wecom" && result ? <p className={styles.muted}>{result.primaryQuestion ? `专区摘要：${result.primaryQuestion}` : "专区未返回可展示的问题摘要，不展示原始聊天。"}</p> : null}
    </section>

    {mode === "wecom" && status === "loading" && <div className={styles.chatReadStatus} role="status"><strong>正在分析客户最新消息…</strong><span>正在结合客户档案与企业知识生成回复。</span></div>}
    {mode === "wecom" && status === "waiting" && <div className={styles.chatReadStatus} role="status"><strong>当前批次没有可用的新消息</strong><span>已完成本批次检查；稍后可重新打开或刷新。</span></div>}
    {mode === "wecom" && status === "disconnected" && <div className={styles.error} role="alert" data-error-code={errorCode}><strong>自动读取暂未就绪</strong><span>尚未收到有效会话通知。</span></div>}
    {mode === "wecom" && status === "blocked" && <div className={styles.error} role="alert" data-error-code={errorCode}><strong>当前会话暂时无法自动读取</strong><span>{errorCode === "DATAZONE_PILOT_MEMBER_FORBIDDEN" ? "自动读取仅对已授权的指定试点销售账号开放。" : errorCode === "BLOCKED_DATAZONE_PERMISSION" ? "当前企业尚未开通所需会话权限。" : "请从企业微信外部单聊工具栏打开，并确认当前客户身份可验证。"}</span></div>}
    {status === "error" && <div className={styles.error} role="alert" data-error-code={errorCode}><strong>智能回复暂时不可用</strong><span>已保留现有回复（如有），请稍后重试；系统不会自动发送。</span></div>}

    {result && <div className={styles.smartReplyResult} data-analysis-session-id={result.analysisSessionId}>
      <section className={styles.replyPrimary} aria-labelledby="recommended-reply-heading" data-analysis-session-id={result.analysisSessionId}>
        <div className={styles.sectionHeading}><h3 id="recommended-reply-heading">推荐回复</h3><span>可直接编辑</span></div>
        <div className={styles.replyModeTabs} role="group" aria-label={mode === "wecom" ? "回复策略" : "回复详细程度"} aria-describedby={singleReplyOnly ? "reply-level-status" : undefined}>{visibleModes.map(item => <button key={item.id} type="button" className={replyMode === item.id ? styles.activeReplyMode : styles.secondary} aria-pressed={replyMode === item.id} disabled={singleReplyOnly && item.id !== "standard"} onClick={() => chooseMode(item.id)}><strong>{item.label}</strong><small>{item.hint}</small></button>)}</div>
        {singleReplyOnly ? <p id="reply-level-status" className={styles.muted} role="status">当前三档回复不完整，请等待重新生成。</p> : null}
        {tierStatus !== "ready" ? <p role="status">{tierStatus === "insufficient_evidence" ? "本档知识依据不足，待补充资料后生成。" : "本档生成或校验失败，未提供可发送内容。"}</p> : null}
        <label className={styles.srOnly} htmlFor="reply-draft">可编辑的推荐回复</label>
        <textarea ref={replyRef} id="reply-draft" disabled={tierStatus !== "ready"} rows={3} maxLength={1400} value={reply} onChange={event => onReplyChange(event.target.value)} />
        <div className={styles.actions}>
          <button type="button" disabled={busy || tierStatus !== "ready" || !reply.trim()} onClick={() => void handleCopy()}>复制回复</button>
          {mode === "manual" ? <button className={styles.secondary} type="button" disabled={busy} onClick={() => replyRef.current?.focus()}>修改</button> : null}
          {mode === "manual" ? <button className={styles.secondary} type="button" disabled={busy || !manualMessage.trim()} onClick={onGenerateManual}>重新生成</button> : null}
          {mode === "manual" ? <button className={styles.secondary} type="button" disabled={busy} onClick={onDiscard}>放弃</button> : null}
        </div>
        {copyFeedback ? <small role="status" aria-live="polite">{copyFeedback.result === "success" ? "已复制" : "复制失败，请长按上方回复文字手动复制"}</small> : null}
        <small>核对后手动发送，系统不会自动发送。</small>
      </section>

      {mode === "manual" ? <><section className={styles.replySection} aria-labelledby="best-material-heading" data-analysis-session-id={result.analysisSessionId}>
        <div className={styles.sectionHeading}><div><small>3 · 要不要顺手发资料</small><h3 id="best-material-heading">最佳推荐资料</h3></div><span>{bestMaterials.length ? `${bestMaterials.length} 条` : "0 条"}</span></div>
        {bestMaterials.length ? <div className={styles.replyMaterials}>{bestMaterials.map(item => <article key={item.id}><strong>{item.title}</strong><p>{item.recommendationReason || item.description || "请先核对资料内容，再决定是否发送。"}</p>{item.url ? <a href={item.url} target="_blank" rel="noreferrer">查看资料</a> : null}</article>)}</div> : <p className={styles.smartReplyEmpty}>本次暂无合适资料</p>}
      </section>

      <section className={styles.replySection} aria-labelledby="customer-judgment-heading" data-analysis-session-id={result.analysisSessionId}>
        <div className={styles.sectionHeading}><div><small>4 · 我怎么看这个客户</small><h3 id="customer-judgment-heading">AI判断 · 待核实</h3></div></div>
        <dl className={styles.replyJudgmentGrid}>
          <div><dt>客户阶段</dt><dd>{customerStage || "待确认"}</dd></div>
          <div><dt>当前意图</dt><dd>{result.analysis.intentLabel}</dd></div>
          <div><dt>主要问题</dt><dd>{result.analysis.judgment}</dd></div>
          <div><dt>成交判断</dt><dd>{result.analysis.possibility || "信息不足，暂不下结论"}</dd></div>
          <div><dt>风险 / 机会</dt><dd>{result.analysis.risk || customerNeed || "发送前结合客户情况核对"}</dd></div>
        </dl>
      </section>

      <section className={`${styles.replySection} ${styles.nextAction}`} aria-labelledby="next-action-heading" data-analysis-session-id={result.analysisSessionId}>
        <div className={styles.sectionHeading}><div><small>5 · 下一步到底干什么</small><h3 id="next-action-heading">下一步行动</h3></div></div>
        <p>{result.analysis.nextAction || "下一步：先确认客户的关键需求和时间安排。"}</p>
      </section></> : null}

      {mode === "wecom" && showPilotAction && result.analysis.nextAction ? <section className={styles.nextAction} aria-labelledby="pilot-next-action-heading">
        <h3 id="pilot-next-action-heading">下一步建议</h3>
        <p data-testid="pilot-next-action">{result.analysis.nextAction}</p>
      </section> : null}
      <details className={styles.replyGrounding} data-analysis-session-id={result.analysisSessionId}>
        <summary>{sourceMarkerOnly ? "来源标记 · 仅核对来源与版本" : mode === "wecom" ? `知识依据 · ${activeCitations.length ? `${activeCitations.length} 条引用` : "未返回可核验引用"}` : "6 · 查看判断依据与知识引用"}</summary>
        {mode === "manual" ? <><p><strong>客户意图：</strong>{result.analysis.intentLabel}</p>
        <p><strong>当前判断：</strong>{result.analysis.judgment}</p>
        <p><strong>风险：</strong>{result.analysis.risk}</p></> : null}
        {sourceMarkerOnly ? <div><p>来源及版本匹配不代表回复内容已被资料证实，请人工核实后使用。此试点不展示知识原文。</p><ul className={styles.citationList}>{sourceMarkers.map(item => <li key={item.source_id}><span>来源：{item.source_id}</span><small>SHA256：{item.content_hash}</small></li>)}</ul>{!sourceMarkers.length ? <p>本档未返回有效来源标记，事实待核实。</p> : null}</div> : activeCitations.length ? <div><strong>知识引用：</strong><ul className={styles.citationList}>{activeCitations.map(item => <li key={item.sourceId}><button type="button" className={styles.citationLink} onClick={event => void openCitation(item, event.currentTarget)}><span>{readableCitationName(item.name)} · {item.location}</span><small>查看原文</small></button></li>)}</ul></div> : <p>本档回复缺少可核验知识依据，相关事实待核实。</p>}
      </details>
    </div>}

    {!sourceMarkerOnly && citationReader ? <div className={styles.citationBackdrop} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) closeCitation(); }}>
      <section className={styles.citationReader} role="dialog" aria-modal="true" aria-labelledby="citation-reader-title" aria-describedby="citation-reader-status">
        <header><div><small>企业知识库 · 只读原文</small><h2 id="citation-reader-title">{readableCitationName(citationReader.citation.name)}</h2><p>{citationReader.citation.location}</p></div><button ref={citationCloseRef} type="button" className={styles.secondary} onClick={closeCitation} aria-label="关闭引用原文">关闭</button></header>
        {citationReader.status === "loading" ? <div className={styles.citationReaderStatus} id="citation-reader-status" role="status">正在读取引用原文…</div> : null}
        {citationReader.status === "error" ? <div className={styles.citationReaderError} id="citation-reader-status" role="alert"><strong>暂时无法打开这条引用</strong><p>{citationReader.error}</p></div> : null}
        {citationReader.status === "ready" && citationReader.source ? <div className={styles.citationReaderBody} id="citation-reader-status">
          {citationReader.source.sourceUpdated ? <p className={styles.citationReaderNotice}>这份资料在回复生成后已更新。以下展示当前版本，原引用片段不再自动高亮，请重新核对内容。</p> : citationMatch < 0 ? <p className={styles.citationReaderNotice}>已打开正确资料，但暂时无法定位原引用片段，请结合“{citationReader.citation.location}”核对上下文。</p> : <p className={styles.citationReaderNotice}>已定位并高亮本次回复实际引用的片段。</p>}
          <article className={styles.citationDocument} aria-label="知识资料原文">{citationMatch >= 0 ? <>{citationReader.source.normalizedText.slice(0, citationMatch)}<mark data-testid="citation-highlight">{citationReader.citation.excerpt}</mark>{citationReader.source.normalizedText.slice(citationMatch + citationReader.citation.excerpt.length)}</> : citationReader.source.normalizedText}</article>
          <footer><span>更新时间：{new Date(citationReader.source.updatedAt).toLocaleString("zh-CN")}</span><span>资料状态：已生效</span></footer>
        </div> : null}
      </section>
    </div> : null}
  </section>;
}
