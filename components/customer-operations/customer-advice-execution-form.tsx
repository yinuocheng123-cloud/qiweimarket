"use client";

import { FormEvent, useState } from "react";
import type { CustomerAdviceCycle, ManualFollowupResult } from "./types";
import styles from "./customer-operations.module.css";

function localDateTime(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function CustomerAdviceExecutionForm({ customerId, cycle, onSaved }: {
  customerId: string;
  cycle: CustomerAdviceCycle;
  onSaved: () => void | Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setMessage("");
    const response = await fetch(`/api/customers/${encodeURIComponent(customerId)}/followups`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        adviceDraftId: cycle.id,
        content: "采用建议后的执行结果",
        actionTaken: form.get("actionTaken"),
        customerResponse: form.get("customerResponse"),
        contextChange: form.get("contextChange"),
        nextAction: form.get("nextAction"),
        followUpAt: form.get("followUpAt"),
        currentStageId: "",
        arsenalIds: []
      })
    }).catch(() => null);
    const result = await response?.json().catch(() => null) as ManualFollowupResult & { error?: string } | null;
    if (!response?.ok || !result?.record) {
      setMessage(result?.error || "执行结果保存失败，客户信息未修改。");
      setSaving(false);
      return;
    }
    await onSaved();
    setSaving(false);
  }

  return <form className={styles.executionForm} onSubmit={event => void save(event)}>
    <fieldset disabled={saving}>
      <legend>记录执行结果</legend>
      <p className={styles.muted}>客户和关联武器沿用本轮已采用建议；保存后才更新正式跟进与客户上下文。</p>
      <label>本次做了什么<textarea name="actionTaken" required maxLength={1500} rows={2} defaultValue={cycle.advice.priorityAction} /></label>
      <label>客户怎么回应<textarea name="customerResponse" required maxLength={2000} rows={3} placeholder="记录客户原话或明确反馈" /></label>
      <label>当前新变化<textarea name="contextChange" required maxLength={2000} rows={2} placeholder="例如：决策人加入评估；如无变化请明确填写暂无新变化" /></label>
      <label>下一步是什么<textarea name="nextAction" required maxLength={2000} rows={2} defaultValue={cycle.advice.nextAction} /></label>
      <label>下次跟进时间<input name="followUpAt" type="datetime-local" defaultValue={localDateTime(cycle.advice.followUpAt)} /></label>
    </fieldset>
    {message ? <p role="alert" className={`${styles.message} ${styles.error}`}>{message}</p> : null}
    <div className={styles.actions}><button className="primary-action" type="submit" disabled={saving}>{saving ? "正在保存…" : "保存执行结果"}</button></div>
  </form>;
}
