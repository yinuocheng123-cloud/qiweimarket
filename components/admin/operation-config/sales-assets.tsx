"use client";
import { useState, type FormEvent } from "react";
import { ConfigState, OperationPageIntro, SaveMessage } from "./operation-page";
import { useOperationConfig, type SalesAssetItem, type SalesStageItem } from "./use-operation-config";

const categories = [["product_weapon", "产品武器"], ["case_weapon", "案例武器"], ["objection_handling", "异议处理"], ["progress_action", "推进动作"]] as const;
type AssetForm = {
  name: string; category: string; relatedStageId: string; audience: string; useScenario: string;
  description: string; talkTrack: string; nextAction: string; knowledgeReference: string;
};
const emptyAsset: AssetForm = { name: "", category: "product_weapon", relatedStageId: "", audience: "", useScenario: "", description: "", talkTrack: "", nextAction: "", knowledgeReference: "" };
function AssetFields({ form, stages, disabled, setForm }: { form: AssetForm; stages: SalesStageItem[]; disabled?: boolean; setForm: (value: AssetForm) => void }) {
  return <div className="operation-form-grid">
    <label>武器名称<input disabled={disabled} required maxLength={120} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
    <label>武器类型<select disabled={disabled} value={form.category} onChange={event => setForm({ ...form, category: event.target.value })}>{categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <label>适用推进阶段<select disabled={disabled} value={form.relatedStageId} onChange={event => setForm({ ...form, relatedStageId: event.target.value })}><option value="">不限定阶段</option>{stages.map(stage => <option key={stage.id} value={stage.id}>{stage.name}</option>)}</select></label>
    <label>适用客户<input disabled={disabled} maxLength={500} value={form.audience} onChange={event => setForm({ ...form, audience: event.target.value })} /></label>
    <label className="operation-wide">使用场景<textarea disabled={disabled} maxLength={1000} value={form.useScenario} onChange={event => setForm({ ...form, useScenario: event.target.value })} /></label>
    <label className="operation-wide">客户资料<textarea disabled={disabled} maxLength={2000} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} /></label>
    <label className="operation-wide">配套讲解话术<textarea disabled={disabled} maxLength={2000} value={form.talkTrack} onChange={event => setForm({ ...form, talkTrack: event.target.value })} /></label>
    <label>下一步动作<textarea disabled={disabled} maxLength={1000} value={form.nextAction} onChange={event => setForm({ ...form, nextAction: event.target.value })} /></label>
    <label>关联知识库内容<textarea disabled={disabled} maxLength={1000} value={form.knowledgeReference} onChange={event => setForm({ ...form, knowledgeReference: event.target.value })} /></label>
  </div>;
}
function AssetRow({ item, stages, save }: { item: SalesAssetItem; stages: SalesStageItem[]; save: (body: Record<string, unknown>) => Promise<void> }) {
  const [form, setForm] = useState({ name: item.title, category: item.category, description: item.description, talkTrack: item.talkTrack, audience: item.audience, useScenario: item.useScenario, nextAction: item.nextAction, knowledgeReference: item.knowledgeReference, relatedStageId: item.relatedStageId || "" }); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false); const enabled = item.status === "published";
  async function submit(nextEnabled = enabled) { setBusy(true); setMessage(""); try { await save({ kind: "arsenal", id: item.id, ...form, enabled: nextEnabled }); setMessage("已保存。"); } catch (error) { setMessage(error instanceof Error ? error.message : "保存失败，请重试。"); } finally { setBusy(false); } }
  return <article className="operation-editor-card"><div className="operation-source-label"><span className="admin-badge">{item.sourceLocked ? "来源资产 · 只读" : enabled ? "已启用" : "已停用"}</span></div><AssetFields form={form} stages={stages} disabled={item.sourceLocked} setForm={setForm} />{!item.sourceLocked ? <div className="operation-row-footer"><span /><div><button className="secondary" disabled={busy || !form.name.trim()} onClick={() => void submit()}>保存</button><button className="secondary" disabled={busy} onClick={() => void submit(!enabled)}>{enabled ? "停用" : "启用"}</button></div></div> : <p className="admin-muted">该资料来自既有内容供应链，需沿用原人工审核流程处理。</p>}<SaveMessage value={message} /></article>;
}
export function SalesAssets() {
  const { data, error, loading, reload, mutate } = useOperationConfig(); const [form, setForm] = useState<AssetForm>(emptyAsset); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  async function create(event: FormEvent) { event.preventDefault(); setBusy(true); setMessage(""); try { await mutate("POST", { kind: "arsenal", ...form }); setForm(emptyAsset); setMessage("已添加销售武器。" ); } catch (error) { setMessage(error instanceof Error ? error.message : "新增失败，请重试。"); } finally { setBusy(false); } }
  return <><OperationPageIntro title="销售武器库" description="销售武器不是文件仓库，而是可在具体客户场景中使用的解决方案单元。" /><ConfigState loading={loading} error={error} retry={() => void reload()} />
    {data ? <><section className="admin-card operation-section"><div className="operation-section-title"><div><h2>新增销售武器</h2><p>把适用推进阶段、客户场景、资料、话术与下一步动作维护在同一单元中。</p></div></div><form className="operation-create-form" onSubmit={create}><AssetFields form={form} stages={data.salesStages} setForm={setForm} /><button className="primary" disabled={busy || !form.name.trim()}>新增销售武器</button></form><SaveMessage value={message} /></section><section className="operation-editor-list" aria-label="销售武器列表">{data.salesAssets.length ? data.salesAssets.map(item => <AssetRow key={item.id} item={item} stages={data.salesStages} save={body => mutate("PATCH", body).then(() => undefined)} />) : <section className="admin-card"><p className="empty-hint">暂无销售武器，可返回企业经营配置选择行业模板。</p></section>}</section></> : null}
  </>;
}
