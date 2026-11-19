"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { FollowupChampionDraft } from "@/lib/knowledge/champion-contract";
import styles from "./followup-champion-card.module.css";

const statusText: Record<string, string> = { PENDING: "已提交审核，等待审核人处理", PUBLISHED: "已发布", WITHDRAWN: "已下架" };
type DraftAction = "prepare_followup" | "save_followup" | "submit_followup";
type EditableField = "question" | "reply" | "scene" | "evidence" | "conditions" | "feedback";

export function FollowupChampionCard({ customerId, recordId }: { customerId: string; recordId: string }) {
  const id = useId();
  const launcher = useRef<HTMLButtonElement>(null);
  const question = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState<FollowupChampionDraft>();
  const [terms, setTerms] = useState("");
  const [privateNames, setPrivateNames] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const editable = Boolean(draft && (!draft.saved || ["DRAFT", "REJECTED"].includes(draft.saved.status)));
  const replyMissing = !draft?.fields.reply.trim();

  useEffect(() => {
    if (editable) question.current?.focus();
  }, [editable]);

  function updateField(field: EditableField, value: string) {
    setDraft(current => current && { ...current, fields: { ...current.fields, [field]: value } });
    setNotice("");
  }

  async function request(action: DraftAction) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = action === "prepare_followup" ? {} : {
        revision: draft?.saved?.revision, title: draft?.title, privateNames, privacyConfirmed: confirmed,
        fields: { ...draft?.fields, matchTerms: terms },
      };
      const response = await fetch("/api/knowledge/champion", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, customerId, recordId, ...payload }),
      });
      const { result, error: apiError, message } = await response.json();
      if (!response.ok) throw new Error(message || apiError || "话术草稿操作失败，请重试");
      const data = result as FollowupChampionDraft;
      setDraft(data);
      setTerms(data.fields.matchTerms.join("，"));
      if (action === "save_followup") setNotice("草稿已保存");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "话术草稿操作失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  function close() {
    setDraft(undefined);
    setError("");
    setNotice("");
    setConfirmed(false);
    setPrivateNames("");
    requestAnimationFrame(() => launcher.current?.focus());
  }

  return <div className={styles.root}>
    {!draft && <button ref={launcher} type="button" className="secondary-action" disabled={busy}
      onClick={() => void request("prepare_followup")}>{busy ? "正在整理…" : "沉淀为话术"}</button>}
    {draft && <section className={styles.card} aria-labelledby={id + "-title"} aria-busy={busy}>
      <div className={styles.header}><h4 id={id + "-title"}>话术草稿</h4><button className="secondary-action" type="button" onClick={close} disabled={busy}>关闭</button></div>
      {editable && <form onSubmit={event => { event.preventDefault(); void request("save_followup"); }} className={styles.form}>
        <label>客户问了什么<textarea aria-label="客户问了什么" ref={question} rows={3} maxLength={3000} value={draft.fields.question}
          onChange={event => updateField("question", event.target.value)} /></label>
        <label>销售实际怎么回<textarea aria-label="销售实际怎么回" rows={4} maxLength={3000} value={draft.fields.reply}
          aria-describedby={replyMissing ? id + "-reply" : undefined} onChange={event => updateField("reply", event.target.value)} /></label>
        {replyMissing && <p id={id + "-reply"} className={styles.muted}>原记录没有明确的实际回复，请补充销售当时的回复。补充前可以先保存草稿。</p>}
        {draft.needsRedaction && <p className={styles.muted}>原记录中有需要脱敏的内容已省略，请补充脱敏后的文字。</p>}
        <details className={styles.details}>
          <summary>话术详情</summary>
          <div className={styles.form}>
            <label>建议标题<input maxLength={160} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
            <label>沟通场景<input maxLength={3000} value={draft.fields.scene} onChange={event => updateField("scene", event.target.value)} /></label>
            <label>匹配词<input value={terms} onChange={event => setTerms(event.target.value)} placeholder="用逗号分隔" /></label>
            {([["evidence", "事实依据"], ["conditions", "承诺边界"], ["feedback", "实际反馈"]] as const).map(([key, label]) =>
              <label key={key}>{label}<textarea aria-label={label} rows={2} maxLength={3000} value={draft.fields[key]}
                onChange={event => updateField(key, event.target.value)} /></label>)}
            <label>其他需要隐去的名称<input value={privateNames} maxLength={500}
              onChange={event => setPrivateNames(event.target.value)} placeholder="用逗号分隔" /></label>
          </div>
        </details>
        <label className={styles.confirmation}><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />已确认授权并核对脱敏</label>
        <div className={styles.actions}>
          <button type="submit" className="secondary-action" disabled={busy || !confirmed}>保存草稿</button>
          <button type="button" className="primary-action" disabled={busy || !confirmed || !draft.fields.question.trim() || replyMissing}
            onClick={() => void request("submit_followup")}>提交审核</button>
        </div>
      </form>}
      {!editable && draft.saved && <p><span role="status">{statusText[draft.saved.status] || "当前案例已进入审核流程"}</span> <a href={`/knowledge/champion?case=${encodeURIComponent(draft.saved.id)}`}>查看销冠案例</a></p>}
      {notice && <p className={styles.muted} role="status">{notice}</p>}
    </section>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </div>;
}
