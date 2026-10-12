"use client";

import { useEffect, useRef, useState } from "react";
import { CustomerAdviceExecutionForm } from "./customer-advice-execution-form";
import type { CustomerActiveAdvice, CustomerAdviceCycle } from "./types";
import styles from "./customer-operations.module.css";

function storageKey(customerId: string, fingerprint: string) {
  return `marketclaw:customer-advice:${customerId}:${fingerprint}`;
}

function cachedAdvice(key: string, fingerprint: string) {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(key) || "null") as CustomerActiveAdvice | null;
    return parsed?.contextFingerprint === fingerprint ? parsed : null;
  } catch { return null; }
}

function localDateTime(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function CustomerAiAdvice({ customerId, fingerprint, ruleAdvice, cycle, defaultFollowUpAt, onChanged }: {
  customerId: string;
  fingerprint: string;
  ruleAdvice: CustomerActiveAdvice;
  cycle: CustomerAdviceCycle | null;
  defaultFollowUpAt: string;
  onChanged: () => void | Promise<void>;
}) {
  const [advice, setAdvice] = useState(ruleAdvice);
  const [loading, setLoading] = useState(false);
  const [adopting, setAdopting] = useState(false);
  const [showExecution, setShowExecution] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [followUpAt, setFollowUpAt] = useState(localDateTime(defaultFollowUpAt));
  const requestedKey = useRef("");
  const activeCycle = cycle?.status === "adopted" ? cycle : null;
  const visibleAdvice = activeCycle?.advice ?? advice;

  async function load(refresh = false) {
    if (activeCycle) return;
    const key = storageKey(customerId, fingerprint);
    if (!refresh) {
      const cached = cachedAdvice(key, fingerprint);
      if (cached) { setAdvice(cached); return; }
      if (requestedKey.current === key) return;
      requestedKey.current = key;
    }
    setLoading(true);
    setMessage("");
    const response = await fetch(`/api/customers/${encodeURIComponent(customerId)}/advice`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }), signal: AbortSignal.timeout(25_000)
    }).catch(() => null);
    const result = await response?.json().catch(() => null) as CustomerActiveAdvice & { error?: string } | null;
    if (!response?.ok || !result?.contextFingerprint) {
      setAdvice(ruleAdvice);
      setMessage(result?.error || "AI 建议暂时不可用，已保留规则建议。");
      setLoading(false);
      return;
    }
    setAdvice(result);
    try { sessionStorage.setItem(key, JSON.stringify(result)); } catch { /* optional cache */ }
    setMessage(result.mode === "ai" ? "AI 建议已更新。" : "AI 暂时不可用，当前为规则建议。");
    setLoading(false);
  }

  useEffect(() => {
    setAdvice(ruleAdvice); setMessage(""); setCopied(false); setShowExecution(false);
    setFollowUpAt(localDateTime(defaultFollowUpAt));
    if (!activeCycle) void load(false);
    // One automatic request is allowed only for a new server-derived context fingerprint.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId, fingerprint, activeCycle?.id]);

  async function adopt() {
    if (!followUpAt) { setMessage("请先填写计划跟进时间。"); return; }
    setAdopting(true); setMessage("");
    const response = await fetch(`/api/customers/${encodeURIComponent(customerId)}/advice/adopt`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contextFingerprint: fingerprint, followUpAt })
    }).catch(() => null);
    const result = await response?.json().catch(() => null) as { status?: string; error?: string } | null;
    if (!response?.ok || result?.status !== "adopted") {
      setMessage(result?.error || "采用建议失败，客户信息未修改。"); setAdopting(false); return;
    }
    await onChanged(); setAdopting(false);
  }

  async function copyWording() {
    try { await navigator.clipboard.writeText(visibleAdvice.suggestedWording); setCopied(true); setMessage("建议说法已复制，请核对后自行发送。"); }
    catch { setCopied(false); setMessage("复制失败，请手动选择文本。"); }
  }

  return <section className={styles.adviceSection} aria-labelledby="customer-ai-advice-heading" aria-busy={loading || adopting}>
    <div className={styles.heading}>
      <div><p className={styles.muted}>主动建议 · 采用后进入执行</p><h3 id="customer-ai-advice-heading">AI 建议</h3></div>
      <span className={`${styles.adviceMode} ${activeCycle ? styles.adviceModeAdopted : visibleAdvice.mode === "ai" ? styles.adviceModeAi : ""}`}>{activeCycle ? "已采用" : visibleAdvice.mode === "ai" ? "AI 建议" : "当前为规则建议"}</span>
    </div>
    {cycle?.status === "completed" ? <p className={styles.contextNotice}>上一轮建议已执行，当前建议已读取最新客户信息和执行结果。</p> : null}
    {visibleAdvice.missingFields.length ? <p className={styles.contextNotice}>信息仍可补充：{visibleAdvice.missingFields.join("、")}。当前建议已按现有阶段生成。</p> : null}
    <dl className={styles.adviceGrid}>
      <div><dt>当前判断</dt><dd>{visibleAdvice.currentJudgment}</dd></div><div><dt>优先动作</dt><dd>{visibleAdvice.priorityAction}</dd></div>
      <div><dt>为什么</dt><dd>{visibleAdvice.reason}</dd></div><div><dt>下一步</dt><dd>{visibleAdvice.nextAction}</dd></div>
    </dl>
    <div className={styles.wordingBox}><small>建议说法</small><p>{visibleAdvice.suggestedWording}</p></div>
    <div className={styles.adviceWeapons}><small>建议使用的武器</small>{visibleAdvice.weapons.length ? <div>{visibleAdvice.weapons.map(weapon => <a key={weapon.id} href={`#customer-weapon-${encodeURIComponent(weapon.id)}`}>查看武器：{weapon.title}</a>)}</div> : <p className={styles.muted}>当前企业暂无可关联武器，建议仍可直接使用。</p>}</div>
    {activeCycle ? <>
      <p className={styles.contextNotice}>建议已采用，客户下一步和计划跟进时间已更新；不会自动发送消息或改变客户阶段。</p>
      <div className={styles.weaponActions}><button className="secondary-action" type="button" onClick={() => void copyWording()}>{copied ? "已复制" : "复制建议说法"}</button><button className="primary-action" type="button" onClick={() => setShowExecution(value => !value)}>{showExecution ? "收起执行记录" : "记录执行结果"}</button></div>
      {showExecution ? <CustomerAdviceExecutionForm customerId={customerId} cycle={activeCycle} onSaved={onChanged} /> : null}
    </> : <>
      <label className={styles.adoptionTime}>计划跟进时间<input type="datetime-local" required value={followUpAt} onChange={event => setFollowUpAt(event.target.value)} /></label>
      <div className={styles.weaponActions}><button className="secondary-action" type="button" onClick={() => void copyWording()}>{copied ? "已复制" : "复制建议说法"}</button><button className="primary-action" type="button" disabled={loading || adopting} onClick={() => void adopt()}>{adopting ? "正在采用…" : "采用建议"}</button><button className="secondary-action" type="button" disabled={loading || adopting} onClick={() => void load(true)}>{loading ? "正在判断…" : "重新判断"}</button></div>
    </>}
    <p className={styles.muted} role="status" aria-live="polite">{message || (loading ? "正在结合当前客户信息生成建议；规则建议仍可直接使用。" : "建议仅供销售判断，不会自动发送、成交或修改客户阶段。")}</p>
  </section>;
}
