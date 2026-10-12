"use client";
import { useState, type FormEvent } from "react";
import { ConfigState, OperationPageIntro, SaveMessage } from "./operation-page";
import { useOperationConfig, type SalesStageItem } from "./use-operation-config";

const emptyStage = { code: "", name: "", customerStatusDescription: "", stageGoal: "", keyActions: "", completionCriteria: "" };

function StageRow({ item, index, total, save }: { item: SalesStageItem; index: number; total: number; save: (body: Record<string, unknown>) => Promise<void> }) {
  const [form, setForm] = useState({ name: item.name, customerStatusDescription: item.customerStatusDescription, stageGoal: item.stageGoal, keyActions: item.keyActions, completionCriteria: item.completionCriteria });
  const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  async function run(body: Record<string, unknown>, success = "已保存。") { setBusy(true); setMessage(""); try { await save(body); setMessage(success); } catch (error) { setMessage(error instanceof Error ? error.message : "保存失败，请重试。"); } finally { setBusy(false); } }
  return <article className="operation-editor-card">
    <div className="operation-stage-heading"><strong><span>{index + 1}</span>{item.name}</strong><div><button aria-label={`${item.name}上移`} className="secondary" disabled={busy || index === 0} onClick={() => void run({ kind: "stage", id: item.id, operation: "move", direction: "up" }, "顺序已更新。")}>↑</button><button aria-label={`${item.name}下移`} className="secondary" disabled={busy || index === total - 1} onClick={() => void run({ kind: "stage", id: item.id, operation: "move", direction: "down" }, "顺序已更新。")}>↓</button></div></div>
    <div className="operation-form-grid">
      <label>阶段名称<input value={form.name} maxLength={80} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
      <label>阶段编码<input value={item.code} readOnly aria-readonly="true" /><small>创建后保持不变，确保销售武器关联稳定。</small></label>
      <label>阶段目标<textarea value={form.stageGoal} maxLength={1000} onChange={event => setForm({ ...form, stageGoal: event.target.value })} /></label>
      <label>客户状态描述<textarea value={form.customerStatusDescription} maxLength={500} onChange={event => setForm({ ...form, customerStatusDescription: event.target.value })} /></label>
      <label>关键推进动作<textarea value={form.keyActions} maxLength={1200} onChange={event => setForm({ ...form, keyActions: event.target.value })} /></label>
      <label>完成标准<textarea value={form.completionCriteria} maxLength={1200} onChange={event => setForm({ ...form, completionCriteria: event.target.value })} /></label>
      <div><strong>推荐销售武器</strong>{item.recommendedWeapons.length ? <ul>{item.recommendedWeapons.map(weapon => <li key={weapon.id}>{weapon.name}</li>)}</ul> : <p className="empty-hint">暂未关联销售武器</p>}</div>
      <div><strong>下一阶段</strong><p>{item.nextStage?.name ?? "最终阶段"}</p></div>
    </div>
    <div className="operation-row-footer"><span className="admin-badge">{item.enabled ? "已启用" : "已停用"}</span><div><button className="secondary" disabled={busy || !form.name.trim()} onClick={() => void run({ kind: "stage", id: item.id, ...form, enabled: item.enabled })}>保存</button><button className="secondary" disabled={busy} onClick={() => void run({ kind: "stage", id: item.id, ...form, enabled: !item.enabled })}>{item.enabled ? "停用" : "启用"}</button></div></div><SaveMessage value={message} />
  </article>;
}

export function StageConfig() {
  const { data, error, loading, reload, mutate } = useOperationConfig(); const [form, setForm] = useState(emptyStage);
  const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  async function create(event: FormEvent) { event.preventDefault(); setBusy(true); setMessage(""); try { await mutate("POST", { kind: "stage", ...form }); setForm(emptyStage); setMessage("已添加客户推进阶段。"); } catch (error) { setMessage(error instanceof Error ? error.message : "新增失败，请重试。"); } finally { setBusy(false); } }
  return <><OperationPageIntro title="客户推进阶段" description="配置企业从认识客户到长期经营的推进阶段、完成标准和销售武器。" /><ConfigState loading={loading} error={error} retry={() => void reload()} />
    {data ? <><section className="operation-template-bar"><div><strong>整木行业 BusinessPack 1.0 · 七阶段模型</strong><p>认识客户 → 了解需求 → 认可价值 → 沟通方案 → 开始合作 → 持续合作 → 长期经营</p><small>上方是行业模板参考；下方是本企业独立实例，修改、停用或新增不会影响行业模板。</small></div></section><SaveMessage value={message} />
      <section className="admin-card operation-section"><div className="operation-section-title"><div><h2>新增客户推进阶段</h2><p>阶段编码仅用于稳定关联，建议使用小写字母、数字与下划线。</p></div></div><form className="operation-create-form" onSubmit={create}><div className="operation-form-grid">
        <label>阶段名称<input required maxLength={80} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
        <label>阶段编码<input required pattern="[a-z][a-z0-9_]*" maxLength={80} value={form.code} onChange={event => setForm({ ...form, code: event.target.value })} /></label>
        <label>阶段目标<textarea maxLength={1000} value={form.stageGoal} onChange={event => setForm({ ...form, stageGoal: event.target.value })} /></label>
        <label>客户状态描述<textarea maxLength={500} value={form.customerStatusDescription} onChange={event => setForm({ ...form, customerStatusDescription: event.target.value })} /></label>
        <label>关键推进动作<textarea maxLength={1200} value={form.keyActions} onChange={event => setForm({ ...form, keyActions: event.target.value })} /></label>
        <label>完成标准<textarea maxLength={1200} value={form.completionCriteria} onChange={event => setForm({ ...form, completionCriteria: event.target.value })} /></label>
      </div><button className="primary" disabled={busy || !form.name.trim() || !form.code.trim()}>新增客户推进阶段</button></form></section>
      <section className="operation-editor-list" aria-label="客户推进阶段列表">{data.salesStages.length ? data.salesStages.map((item, index) => <StageRow key={item.id} item={item} index={index} total={data.salesStages.length} save={body => mutate("PATCH", body).then(() => undefined)} />) : <section className="admin-card"><p className="empty-hint">暂无客户推进阶段，可返回企业经营配置选择行业模板，或自行新增。</p></section>}</section></> : null}
  </>;
}
