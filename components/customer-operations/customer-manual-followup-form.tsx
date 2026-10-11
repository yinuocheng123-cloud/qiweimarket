"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useCustomerProfile } from "./use-customer-profile";
import { CustomerWeaponSelector } from "./customer-weapon-library";
import type { ManualFollowupResult } from "./types";
import type { FollowupDraft } from "@/lib/sales/followup-draft";
import styles from "./customer-operations.module.css";

function localDateTime(value: string) {
  if (!value) return "";
  const date = new Date(value); if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function manualDraft(sourceText: string, currentStageId: string): FollowupDraft {
  return { summary: sourceText, customerConcern: "", result: "", actionTaken: "", suggestedStageId: currentStageId, nextAction: "", followUpAt: "", pendingFacts: "", mode: "manual_fallback", provider: "", model: "" };
}

function sessionKey(customerId: string, sessionId: string, sourceText: string) {
  let hash = 2166136261;
  for (const character of `${customerId}|${sessionId}|${sourceText}`) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return `marketclaw:followup-draft:${customerId}:${(hash >>> 0).toString(36)}`;
}

export function CustomerManualFollowupForm({ customerId, conversationContext = "", conversationSessionId = "", compact = false, onSaved }: { customerId: string; conversationContext?: string; conversationSessionId?: string; compact?: boolean; onSaved?: (result: ManualFollowupResult) => void | Promise<void> }) {
  const { data, loading, error, reload } = useCustomerProfile(customerId);
  const [sourceText, setSourceText] = useState("");
  const [draft, setDraft] = useState<FollowupDraft | null>(null);
  const [organizing, setOrganizing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [formKey, setFormKey] = useState(0);
  const [draftStorageKey, setDraftStorageKey] = useState("");
  const autoStarted = useRef("");
  const activeOrganizeKey = useRef("");
  useEffect(() => { setSourceText(""); setDraft(null); setMessage(""); setDraftStorageKey(""); autoStarted.current = ""; activeOrganizeKey.current = ""; setFormKey(value => value + 1); }, [customerId]);

  async function organize(sourceOverride?: string, storageKeyOverride?: string) {
    const source = (sourceOverride ?? sourceText).trim();
    if (!source) return;
    const requestKey = storageKeyOverride || draftStorageKey || `manual:${Date.now()}`;
    activeOrganizeKey.current = requestKey;
    setSourceText(source);
    setOrganizing(true); setMessage("");
    const response = await fetch(`/api/customers/${encodeURIComponent(customerId)}/followups/draft`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sourceText: source }) }).catch(() => null);
    const result = await response?.json().catch(() => null) as { draft?: FollowupDraft; error?: string } | null;
    if (activeOrganizeKey.current !== requestKey) return;
    const key = storageKeyOverride || draftStorageKey;
    let nextDraft: FollowupDraft;
    if (!response?.ok || !result?.draft) {
      nextDraft = manualDraft(source, data?.customer.currentStage?.id || "");
      setMessage("AI整理暂不可用，可以直接人工记录。");
    } else {
      nextDraft = result.draft;
      setMessage(result.draft.mode === "ai" ? "AI已根据本次沟通整理，请确认后保存。" : "AI整理暂不可用，可以直接人工记录。");
    }
    setDraft(nextDraft);
    if (key) {
      setDraftStorageKey(key);
      sessionStorage.setItem(key, JSON.stringify({ sourceText: source, draft: nextDraft }));
    }
    setOrganizing(false);
  }

  useEffect(() => {
    const source = conversationContext.trim();
    if (!data || !source) return;
    const key = sessionKey(customerId, conversationSessionId, source);
    if (autoStarted.current === key) return;
    autoStarted.current = key;
    activeOrganizeKey.current = key;
    setSourceText(source);
    setDraft(null);
    setMessage("AI正在根据当前会话整理跟进草稿…");
    setOrganizing(true);
    setDraftStorageKey(key);
    const stored = sessionStorage.getItem(key);
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as { sourceText?: string; draft?: FollowupDraft; status?: string };
        if (parsed.draft) {
          setSourceText(parsed.sourceText || source);
          setDraft(parsed.draft);
          setMessage("AI已根据本次沟通整理，请确认后保存。");
          setOrganizing(false);
          return;
        }
        if (parsed.status === "saved") {
          setMessage("本会话跟进已保存，无需重复整理。");
          setOrganizing(false);
          return;
        }
      } catch { sessionStorage.removeItem(key); }
    }
    sessionStorage.setItem(key, JSON.stringify({ sourceText: source, status: "organizing" }));
    void organize(source, key);
  }, [conversationContext, conversationSessionId, customerId, data]);

  function update<K extends keyof FollowupDraft>(key: K, value: FollowupDraft[K]) { setDraft(current => {
    if (!current) return current;
    const next = { ...current, [key]: value };
    if (draftStorageKey) sessionStorage.setItem(draftStorageKey, JSON.stringify({ sourceText, draft: next }));
    return next;
  }); }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!draft) return;
    const form = new FormData(event.currentTarget);
    setSaving(true); setMessage("");
    const response = await fetch(`/api/customers/${encodeURIComponent(customerId)}/followups`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      content: sourceText,
      summary: draft.summary,
      customerConcern: draft.customerConcern,
      result: draft.result,
      actionTaken: draft.actionTaken,
      nextAction: draft.nextAction,
      followUpAt: draft.followUpAt,
      currentStageId: draft.suggestedStageId,
      pendingFacts: draft.pendingFacts,
      organizedDraftMode: draft.mode,
      arsenalIds: form.getAll("arsenalIds")
    }) }).catch(() => null);
    const result = await response?.json().catch(() => null) as ManualFollowupResult & { error?: string } | null;
    if (!response?.ok || !result?.record) { setMessage(result?.error || "跟进记录保存失败，请稍后重试。"); setSaving(false); return; }
    await onSaved?.(result); await reload(); if (draftStorageKey) sessionStorage.setItem(draftStorageKey, JSON.stringify({ sourceText, status: "saved" })); setSaving(false); setSourceText(""); setDraft(null); setFormKey(value => value + 1); setMessage("跟进记录已保存，客户下一步已同步更新。");
  }

  if (loading) return <section className={styles.panel} aria-busy="true"><p className={styles.muted}>正在准备跟进记录…</p></section>;
  if (error || !data) return <section className={styles.panel}><p role="alert" className={`${styles.message} ${styles.error}`}>{error || "跟进表单不可用"}</p><button className="secondary-action" type="button" onClick={() => void reload()}>重试</button></section>;

  const { customer, options } = data;
  const hasConversationContext = Boolean(conversationContext.trim() && conversationSessionId);
  return <section className={styles.panel}>
    <div className={styles.heading}><div>{!compact && <p className={styles.muted}>先整理草稿 · 确认后才正式保存</p>}<h2>记录本次跟进</h2></div></div>
    {!draft ? hasConversationContext ? <div className={styles.form} aria-busy={organizing}><p className={styles.muted}>{organizing ? "AI正在根据当前会话整理跟进草稿…" : "本会话跟进已保存，无需重复整理。"}</p></div> : <div className={styles.form}>
      <label>{compact ? "已发生的沟通内容" : "输入或粘贴本次沟通内容"}<textarea aria-label={compact ? "已发生的沟通内容" : "输入或粘贴本次沟通内容"} rows={compact ? 4 : 7} maxLength={4000} value={sourceText} onChange={event => setSourceText(event.target.value)} placeholder="只记录真实沟通，不将 AI 建议记为事实" /></label>
      <p className={styles.muted}>{compact ? "人工确认后才保存，不自动记录。" : "AI整理只生成可编辑草稿，不会新增正式跟进，也不会改变客户阶段。"}</p>
      <div className={styles.actions}><button className="primary-action" type="button" disabled={organizing || !sourceText.trim()} onClick={() => void organize()}>{organizing ? "正在整理…" : "AI整理"}</button><button className="secondary-action" type="button" disabled={!sourceText.trim()} onClick={() => { setDraft(manualDraft(sourceText.trim(), customer.currentStage?.id || "")); setMessage("已进入人工记录，可以直接填写并保存。"); }}>直接人工记录</button></div>
    </div> : <form key={`${customerId}-${formKey}`} className={styles.form} onSubmit={event => void save(event)}>
      <p className={styles.muted}>{draft.mode === "ai" ? "AI整理草稿" : "人工记录草稿"} · 保存前可修改全部内容</p>
      <label>本次沟通摘要<textarea required rows={compact ? 3 : 4} maxLength={1500} value={draft.summary} onChange={event => update("summary", event.target.value)} /></label>
      <div className={styles.grid}>
        {!compact && <label>客户当前关注点<textarea rows={3} maxLength={1500} value={draft.customerConcern} onChange={event => update("customerConcern", event.target.value)} /></label>}
        <label>本次结果<textarea rows={3} maxLength={1500} value={draft.result} onChange={event => update("result", event.target.value)} /></label>
        {!compact && <label>实际动作<textarea rows={3} maxLength={1500} value={draft.actionTaken} onChange={event => update("actionTaken", event.target.value)} placeholder="只填写确实发生的动作" /></label>}
        {!compact && <label>建议客户阶段<select value={draft.suggestedStageId} onChange={event => update("suggestedStageId", event.target.value)}><option value="">保持当前阶段</option>{options.stages.map(stage => <option key={stage.id} value={stage.id} disabled={!stage.enabled && stage.id !== customer.currentStage?.id}>{stage.label}{stage.enabled ? "" : "（已停用）"}</option>)}</select></label>}
        <label className={styles.wide}>下一步动作<textarea required rows={3} maxLength={2000} value={draft.nextAction} onChange={event => update("nextAction", event.target.value)} placeholder="写清谁在什么时候完成什么动作" /></label>
        <label>下次跟进时间<input type="datetime-local" value={localDateTime(draft.followUpAt)} onChange={event => update("followUpAt", event.target.value)} /></label>
        {!compact && <label>待确认事实<textarea rows={3} maxLength={1500} value={draft.pendingFacts} onChange={event => update("pendingFacts", event.target.value)} /></label>}
      </div>
      {compact ? <details open={draft.mode === "ai" || Boolean(draft.customerConcern || draft.actionTaken || draft.pendingFacts) || draft.suggestedStageId !== (customer.currentStage?.id || "")}><summary>核对其他记录字段</summary>
        <label>客户当前关注点<textarea rows={2} maxLength={1500} value={draft.customerConcern} onChange={event => update("customerConcern", event.target.value)} /></label>
        <label>实际动作<textarea rows={2} maxLength={1500} value={draft.actionTaken} onChange={event => update("actionTaken", event.target.value)} /></label>
        <label>建议客户阶段<select value={draft.suggestedStageId} onChange={event => update("suggestedStageId", event.target.value)}><option value="">保持当前阶段</option>{options.stages.map(stage => <option key={stage.id} value={stage.id} disabled={!stage.enabled && stage.id !== customer.currentStage?.id}>{stage.label}{stage.enabled ? "" : "（已停用）"}</option>)}</select></label>
        <label>待确认事实<textarea rows={2} maxLength={1500} value={draft.pendingFacts} onChange={event => update("pendingFacts", event.target.value)} /></label>
        <CustomerWeaponSelector weapons={options.weapons} currentStageId={draft.suggestedStageId || customer.currentStage?.id || ""} />
      </details> : <CustomerWeaponSelector weapons={options.weapons} currentStageId={draft.suggestedStageId || customer.currentStage?.id || ""} />}
      <div className={styles.actions}><button className="primary-action" type="submit" disabled={saving || organizing || !draft.summary.trim() || !draft.nextAction.trim()}>{saving ? "正在保存…" : "保存跟进记录"}</button><button className="secondary-action" type="button" disabled={saving || organizing} onClick={() => void organize(sourceText, draftStorageKey)}>{organizing ? "正在整理…" : "重新整理"}</button><button className="secondary-action" type="button" disabled={saving || organizing} onClick={() => { setDraft(null); setMessage(""); }}>返回修改原文</button></div>
    </form>}
    {message ? <p role={message.startsWith("跟进记录已") || message.startsWith("AI已") || message.startsWith("AI正在") || message.startsWith("本会话") ? "status" : "alert"} className={`${styles.message} ${message.includes("暂不可用") ? styles.error : ""}`}>{message}</p> : null}
  </section>;
}
