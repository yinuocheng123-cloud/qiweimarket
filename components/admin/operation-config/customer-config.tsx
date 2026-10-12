"use client";
import { useState, type FormEvent } from "react";
import { ConfigState, OperationPageIntro, SaveMessage } from "./operation-page";
import { useOperationConfig, type CustomerCategoryItem, type CustomerTagItem } from "./use-operation-config";

function CategoryRow({ item, save }: { item: CustomerCategoryItem; save: (body: Record<string, unknown>) => Promise<void> }) {
  const [name, setName] = useState(item.name); const [description, setDescription] = useState(item.description);
  const [focusPoints, setFocusPoints] = useState(item.focusPoints); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(enabled = item.enabled) { setBusy(true); setMessage(""); try { await save({ kind: "customer_category", id: item.id, name, description, focusPoints, enabled }); setMessage("已保存。"); } catch (error) { setMessage(error instanceof Error ? error.message : "保存失败，请重试。"); } finally { setBusy(false); } }
  return <article className="operation-editor-card">
    <div className="operation-form-grid"><label>分类名称<input value={name} maxLength={80} onChange={event => setName(event.target.value)} /></label><label>说明<input value={description} maxLength={500} onChange={event => setDescription(event.target.value)} /></label><label className="operation-wide">重点关注<textarea value={focusPoints} maxLength={1200} onChange={event => setFocusPoints(event.target.value)} /></label></div>
    <div className="operation-row-footer"><span className="admin-badge">{item.enabled ? "已启用" : "已停用"}</span><div><button className="secondary" disabled={busy || !name.trim()} onClick={() => void submit()}>保存</button><button className="secondary" disabled={busy} onClick={() => void submit(!item.enabled)}>{item.enabled ? "停用" : "启用"}</button></div></div><SaveMessage value={message} />
  </article>;
}

function TagRow({ item, save }: { item: CustomerTagItem; save: (body: Record<string, unknown>) => Promise<void> }) {
  const [name, setName] = useState(item.name); const [description, setDescription] = useState(item.description);
  const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(enabled = item.enabled) { setBusy(true); setMessage(""); try { await save({ kind: "customer_tag", id: item.id, name, description, enabled }); setMessage("已保存。"); } catch (error) { setMessage(error instanceof Error ? error.message : "保存失败，请重试。"); } finally { setBusy(false); } }
  return <article className="operation-editor-card compact"><div className="operation-form-grid"><label>标签名称<input value={name} maxLength={80} onChange={event => setName(event.target.value)} /></label><label>说明<input value={description} maxLength={500} onChange={event => setDescription(event.target.value)} /></label></div><div className="operation-row-footer"><span className="admin-badge">{item.enabled ? "已启用" : "已停用"}</span><div><button className="secondary" disabled={busy || !name.trim()} onClick={() => void submit()}>保存</button><button className="secondary" disabled={busy} onClick={() => void submit(!item.enabled)}>{item.enabled ? "停用" : "启用"}</button></div></div><SaveMessage value={message} /></article>;
}

export function CustomerConfig() {
  const { data, error, loading, reload, mutate } = useOperationConfig();
  const [category, setCategory] = useState({ name: "", description: "", focusPoints: "" }); const [tag, setTag] = useState({ name: "", description: "" });
  const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  async function create(event: FormEvent, kind: "customer_category" | "customer_tag") { event.preventDefault(); setBusy(true); setMessage(""); try { await mutate("POST", { kind, ...(kind === "customer_category" ? category : tag) }); kind === "customer_category" ? setCategory({ name: "", description: "", focusPoints: "" }) : setTag({ name: "", description: "" }); setMessage(kind === "customer_category" ? "已添加客户分类。" : "已添加客户标签。"); } catch (reason) { setMessage(reason instanceof Error ? reason.message : "新增失败，请重试。"); } finally { setBusy(false); } }
  return <><OperationPageIntro title="客户管理" description="回答“我们的客户是谁？”，配置企业自己的客户分类和经营标签。" /><ConfigState loading={loading} error={error} retry={() => void reload()} />
    {data ? <><section className="operation-template-bar"><div><strong>企业客户经营模型</strong><p>行业模板提供起点；本企业可以继续编辑、停用或增加客户分类与标签。</p></div></section><SaveMessage value={message} />
      <section className="admin-card operation-section"><div className="operation-section-title"><div><h2>客户分类</h2><p>描述客户类型及销售需要持续关注的信息。</p></div><span>{data.customerCategories.length} 项</span></div>
        <form className="operation-create-form" onSubmit={event => void create(event, "customer_category")}><div className="operation-form-grid"><label>分类名称<input required maxLength={80} value={category.name} onChange={event => setCategory({ ...category, name: event.target.value })} /></label><label>说明<input maxLength={500} value={category.description} onChange={event => setCategory({ ...category, description: event.target.value })} /></label><label className="operation-wide">重点关注<textarea maxLength={1200} value={category.focusPoints} onChange={event => setCategory({ ...category, focusPoints: event.target.value })} /></label></div><button className="primary" disabled={busy || !category.name.trim()}>新增客户分类</button></form>
        <div className="operation-editor-list">{data.customerCategories.length ? data.customerCategories.map(item => <CategoryRow key={item.id} item={item} save={body => mutate("PATCH", body).then(() => undefined)} />) : <p className="empty-hint">暂无客户分类。</p>}</div></section>
      <section className="admin-card operation-section"><div className="operation-section-title"><div><h2>客户标签</h2><p>这里只配置可用标签，不会自动给客户打标签。</p></div><span>{data.customerTags.length} 项</span></div>
        <form className="operation-create-form" onSubmit={event => void create(event, "customer_tag")}><div className="operation-form-grid"><label>标签名称<input required maxLength={80} value={tag.name} onChange={event => setTag({ ...tag, name: event.target.value })} /></label><label>说明<input maxLength={500} value={tag.description} onChange={event => setTag({ ...tag, description: event.target.value })} /></label></div><button className="primary" disabled={busy || !tag.name.trim()}>新增客户标签</button></form>
        <div className="operation-editor-list">{data.customerTags.length ? data.customerTags.map(item => <TagRow key={item.id} item={item} save={body => mutate("PATCH", body).then(() => undefined)} />) : <p className="empty-hint">暂无客户标签。</p>}</div></section></> : null}
  </>;
}
