"use client";

import { FormEvent, useEffect, useState } from "react";

export default function NewCustomerPage() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [wecomExternalUserId, setWecomExternalUserId] = useState("");

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("wecomExternalUserId") || "";
    if (/^[A-Za-z0-9_@.-]{1,128}$/.test(value)) setWecomExternalUserId(value);
  }, []);

  async function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: form.get("name"), contact: form.get("contact"), customerSource: form.get("customerSource"), currentConcern: form.get("currentConcern"), wecomExternalUserId })
    }).catch(() => null);
    const result = await response?.json().catch(() => null);
    if (!response?.ok || !result?.customer) {
      setSubmitting(false);
      setError(result?.error || "客户创建失败，请稍后重试。");
      return;
    }
    const params = new URLSearchParams({ businessPackId: result.customer.businessPackId, customerId: result.customer.id });
    window.location.href = `/wecom-sidebar/customer-sandbox?${params.toString()}`;
  }

  return <main className="shell tenant-entry-form-shell">
    <section className="hero compact-hero">
      <p className="eyebrow">客户档案补录</p>
      <h1>手工录入客户</h1>
      <p>用于录入尚未通过企业微信自动进入的客户，例如展会、电话、转介绍或老客户补录。</p>
      {wecomExternalUserId ? <small className="context-confirmation">已识别当前企微客户，保存后将自动关联。</small> : null}
    </section>
    <form className="card tenant-entry-form" onSubmit={event => void createCustomer(event)}>
      <label>客户名称<input name="name" required maxLength={120} autoFocus placeholder="例如：某某公司" /></label>
      <label>联系人 / 角色（选填）<input name="contact" maxLength={120} placeholder="例如：采购负责人" /></label>
      <label>客户来源（选填）<select name="customerSource" defaultValue=""><option value="">请选择</option><option value="exhibition">展会</option><option value="phone">电话</option><option value="referral">转介绍</option><option value="existing">老客户</option><option value="other">其他</option></select></label>
      <label>当前关注点 / 客户原话（选填）<textarea name="currentConcern" maxLength={1000} placeholder="仅填写客户已经明确表达的内容；没有则留空。" /></label>
      <p className="tenant-entry-owner"><strong>销售负责人</strong><span>当前登录销售</span></p>
      {error ? <p role="alert" className="state-message error">{error}</p> : null}
      <div className="action-row"><a className="secondary-action" href="/">返回</a><button className="primary-action" disabled={submitting} type="submit">{submitting ? "正在保存…" : "保存客户"}</button></div>
      <small>系统只保存你确认提交的信息，不会自动发送消息。</small>
    </form>
  </main>;
}
