"use client";
import { useState, type FormEvent } from "react";
import { ConfigState, OperationPageIntro, SaveMessage } from "./operation-page";
import { useOperationConfig, type SalesRuleItem } from "./use-operation-config";

const ruleTypes = [["brand_expression", "品牌表达"], ["communication_style", "沟通风格"], ["prohibited", "禁止事项"]] as const;
function RuleFields({ form, setForm }: { form: { ruleType: string; content: string; priority: number }; setForm: (value: { ruleType: string; content: string; priority: number }) => void }) {
  return <div className="operation-form-grid"><label>规则类型<select value={form.ruleType} onChange={event => setForm({ ...form, ruleType: event.target.value })}>{ruleTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>优先级<input type="number" min={1} max={999} value={form.priority} onChange={event => setForm({ ...form, priority: Number(event.target.value) })} /></label><label className="operation-wide">规则内容<textarea required maxLength={2000} value={form.content} onChange={event => setForm({ ...form, content: event.target.value })} /></label></div>;
}
function RuleRow({ item, save }: { item: SalesRuleItem; save: (body: Record<string, unknown>) => Promise<void> }) {
  const [form, setForm] = useState({ ruleType: item.ruleType, content: item.content, priority: item.priority }); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(enabled = item.enabled) { setBusy(true); setMessage(""); try { await save({ kind: "rule", id: item.id, ...form, enabled }); setMessage("已保存。"); } catch (error) { setMessage(error instanceof Error ? error.message : "保存失败，请重试。"); } finally { setBusy(false); } }
  return <article className="operation-editor-card"><RuleFields form={form} setForm={setForm} /><div className="operation-row-footer"><span className="admin-badge">{item.enabled ? "已启用" : "已停用"}</span><div><button className="secondary" disabled={busy || !form.content.trim()} onClick={() => void submit()}>保存</button><button className="secondary" disabled={busy} onClick={() => void submit(!item.enabled)}>{item.enabled ? "停用" : "启用"}</button></div></div><SaveMessage value={message} /></article>;
}
export function CommunicationRules() {
  const { data, error, loading, reload, mutate } = useOperationConfig(); const [form, setForm] = useState({ ruleType: "brand_expression", content: "", priority: 100 }); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  async function create(event: FormEvent) { event.preventDefault(); setBusy(true); setMessage(""); try { await mutate("POST", { kind: "rule", ...form }); setForm({ ruleType: "brand_expression", content: "", priority: 100 }); setMessage("已添加沟通规则。"); } catch (error) { setMessage(error instanceof Error ? error.message : "新增失败，请重试。"); } finally { setBusy(false); } }
  return <><OperationPageIntro title="沟通策略" description="维护销售沟通规则，统一价值表达、客户教育与下一步推进方式。" /><ConfigState loading={loading} error={error} retry={() => void reload()} />
    {data ? <><section className="admin-card operation-section"><div className="operation-section-title"><div><h2>新增沟通规则</h2><p>数字越小优先级越高；这里只维护规则，不改变现有 AI 调用链。</p></div></div><form className="operation-create-form" onSubmit={create}><RuleFields form={form} setForm={setForm} /><button className="primary" disabled={busy || !form.content.trim()}>新增沟通规则</button></form><SaveMessage value={message} /></section><section className="operation-editor-list" aria-label="沟通规则列表">{data.communicationRules.length ? data.communicationRules.map(item => <RuleRow key={item.id} item={item} save={body => mutate("PATCH", body).then(() => undefined)} />) : <section className="admin-card"><p className="empty-hint">暂无沟通规则。</p></section>}</section></> : null}
  </>;
}
