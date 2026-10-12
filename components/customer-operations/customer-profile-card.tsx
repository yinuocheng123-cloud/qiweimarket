"use client";

import { FormEvent, useEffect, useState } from "react";
import { useCustomerProfile } from "./use-customer-profile";
import { CustomerWeaponLibrary } from "./customer-weapon-library";
import { CustomerAiAdvice } from "./customer-ai-advice";
import type { CustomerProfile, CustomerProfileResponse } from "./types";
import styles from "./customer-operations.module.css";

function localDateTime(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function readableDate(value: string) {
  return value ? new Date(value).toLocaleString("zh-CN") : "未设置";
}

export function CustomerProfileCard({ customerId, onUpdated }: {
  customerId: string;
  onUpdated?: (customer: CustomerProfile) => void;
}) {
  const { data, setData, loading, error, reload } = useCustomerProfile(customerId);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => { setEditing(false); setMessage(""); }, [customerId]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    setSaving(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const profile = {
      name: form.get("name"),
      contact: form.get("contact"),
      coreNeed: form.get("coreNeed"),
      obstacle: form.get("obstacle"),
      stakeholderRead: form.get("stakeholderRead"),
      lastCommunication: form.get("lastCommunication"),
      risk: form.get("risk"),
      opportunity: form.get("opportunity"),
      nextAction: form.get("nextAction"),
      nextFollowUpAt: form.get("nextFollowUpAt"),
      currentStageId: form.get("currentStageId"),
      tagIds: form.getAll("tagIds")
    };
    const response = await fetch(`/api/customers/${encodeURIComponent(customerId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_profile", profile })
    }).catch(() => null);
    const result = await response?.json().catch(() => null) as CustomerProfileResponse & { error?: string } | null;
    if (!response?.ok || !result?.customer) {
      setMessage(result?.error || "客户档案保存失败，请稍后重试。");
      setSaving(false);
      return;
    }
    setData(result);
    setSaving(false);
    setEditing(false);
    setMessage("客户档案已保存。");
    onUpdated?.(result.customer);
  }

  if (loading) return <section className={styles.panel} aria-busy="true"><p className={styles.muted}>正在加载客户档案…</p></section>;
  if (error || !data) return <section className={styles.panel}><p role="alert" className={`${styles.message} ${styles.error}`}>{error || "客户档案不可用"}</p><button className="secondary-action" type="button" onClick={() => void reload()}>重试</button></section>;

  const { customer, options } = data;
  if (!editing) return <section className={styles.panel} aria-labelledby={`customer-profile-${customer.id}`}>
    <div className={`${styles.heading} ${styles.customerHeading}`}>
      <div><p className={styles.muted}>客户经营</p><div className={styles.customerTitle}><h2 id={`customer-profile-${customer.id}`}>{customer.name}</h2><span className={styles.stageBadge}>{customer.currentStage?.label || "阶段待确认"}</span></div><p className={styles.customerContact}>{customer.contact || "联系人待补充"}</p></div>
      <button className="secondary-action" type="button" onClick={() => { setEditing(true); setMessage(""); }}>编辑档案</button>
    </div>
    <div className={styles.customerFocus}>
      <div className={styles.nextAction}><small>下一步动作</small><strong>{customer.nextAction || "尚未设置下一步动作"}</strong></div>
      <dl className={styles.followUpFacts}>
        <div><dt>下次跟进</dt><dd>{readableDate(customer.nextFollowUpAt)}</dd></div>
        <div><dt>最近正式跟进</dt><dd>{readableDate(customer.lastFollowUpAt)}</dd></div>
      </dl>
    </div>
    <div className={styles.customerDetails}>
      <div><small>核心需求</small><p>{customer.coreNeed || "待确认"}</p></div>
      <div><small>客户标签</small><div className={styles.tags}>{customer.tags.length ? customer.tags.map(tag => <span className={styles.tag} key={tag.id}>{tag.name}{tag.enabled ? "" : " · 已停用"}</span>) : <span className={styles.muted}>暂无标签</span>}</div></div>
    </div>
    <CustomerAiAdvice
      customerId={customer.id}
      fingerprint={data.adviceFingerprint}
      ruleAdvice={data.ruleAdvice}
      cycle={data.adviceCycle}
      defaultFollowUpAt={customer.nextFollowUpAt}
      onChanged={async () => {
        const updated = await reload();
        if (updated?.customer) onUpdated?.(updated.customer);
      }}
    />
    <CustomerWeaponLibrary recommendation={data.recommendation} />
    {message ? <p role="status" className={styles.message}>{message}</p> : null}
  </section>;

  const selectedTagIds = new Set(customer.tags.map(tag => tag.id));
  return <form className={`${styles.panel} ${styles.form}`} onSubmit={event => void save(event)}>
    <div className={styles.heading}><div><p className={styles.muted}>编辑客户档案</p><h2>{customer.name}</h2></div></div>
    <p className={styles.muted}>只保存销售确认的信息；修改客户阶段不会改变企业的阶段定义。</p>
    <fieldset className={styles.grid} disabled={saving}>
      <label>客户名称<input name="name" required maxLength={120} defaultValue={customer.name} /></label>
      <label>联系人或角色<input name="contact" maxLength={120} defaultValue={customer.contact} /></label>
      <label>客户推进阶段<select name="currentStageId" defaultValue={customer.currentStage?.id || ""}><option value="">阶段待确认</option>{options.stages.map(stage => <option key={stage.id} value={stage.id} disabled={!stage.enabled && stage.id !== customer.currentStage?.id}>{stage.label}{stage.enabled ? "" : "（已停用）"}</option>)}</select></label>
      <label>下次跟进时间<input name="nextFollowUpAt" type="datetime-local" defaultValue={localDateTime(customer.nextFollowUpAt)} /></label>
      <label className={styles.wide}>核心需求<textarea name="coreNeed" maxLength={2000} defaultValue={customer.coreNeed} /></label>
      <label>主要障碍<textarea name="obstacle" maxLength={2000} defaultValue={customer.obstacle} /></label>
      <label>关键人物判断<textarea name="stakeholderRead" maxLength={2000} defaultValue={customer.stakeholderRead} /></label>
      <label>风险<textarea name="risk" maxLength={2000} defaultValue={customer.risk} /></label>
      <label>机会<textarea name="opportunity" maxLength={2000} defaultValue={customer.opportunity} /></label>
      <label className={styles.wide}>最近沟通<textarea name="lastCommunication" maxLength={2000} defaultValue={customer.lastCommunication} /></label>
      <label className={styles.wide}>下一步动作<textarea name="nextAction" maxLength={2000} defaultValue={customer.nextAction} /></label>
    </fieldset>
    <fieldset className={styles.tagOptions} disabled={saving}><legend>客户标签</legend>{options.tags.length ? options.tags.map(tag => <label className={styles.tagChoice} key={tag.id}><input type="checkbox" name="tagIds" value={tag.id} defaultChecked={selectedTagIds.has(tag.id)} disabled={!tag.enabled && !selectedTagIds.has(tag.id)} /><span>{tag.name}{tag.enabled ? "" : "（已停用，保留历史关联）"}</span></label>) : <p className={styles.muted}>企业尚未配置客户标签。</p>}</fieldset>
    {message ? <p role="alert" className={`${styles.message} ${styles.error}`}>{message}</p> : null}
    <div className={styles.actions}><button className="primary-action" type="submit" disabled={saving}>{saving ? "正在保存…" : "保存客户档案"}</button><button className="secondary-action" type="button" disabled={saving} onClick={() => { setEditing(false); setMessage(""); }}>取消</button></div>
  </form>;
}
