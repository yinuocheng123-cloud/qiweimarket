"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { KNOWLEDGE_CATEGORIES, knowledgeCategoryLabel, normalizeKnowledgeCategory } from "@/lib/knowledge/categories";
import { useKnowledgeAssets, type KnowledgeAsset } from "@/components/admin/use-knowledge-assets";

type EditorDraft = { name: string; category: string; lifecycle: string; content: string };
type PanelMode = "view" | "edit" | null;

function typeLabel(type: string) { return ({ markdown: "Markdown", text: "文字 / TXT", docx: "Word", xls: "Excel", xlsx: "Excel", csv: "CSV", pdf: "PDF", pptx: "PowerPoint" } as Record<string, string>)[type] || type; }
function statusLabel(status: string) {
  return ({ ACTIVE: "已生效", PENDING_CONFIRMATION: "待确认", DISABLED: "已停用" } as Record<string, string>)[status] || status;
}
function lifecycleLabel(lifecycle: string) {
  return lifecycle === "pending_confirmation" ? "待确认" : lifecycle === "disabled" ? "已停用" : "已生效";
}

export function KnowledgeDocuments() {
  const { data, loading, error, reload } = useKnowledgeAssets();
  const searchParams = useSearchParams();
  const requestedCategory = searchParams.get("category");
  const activeCategory = requestedCategory ? normalizeKnowledgeCategory(requestedCategory) : null;
  const items = activeCategory ? data.items.filter(item => normalizeKnowledgeCategory(item.category) === activeCategory) : data.items;
  const [busyId, setBusyId] = useState("");
  const [selected, setSelected] = useState<KnowledgeAsset | null>(null);
  const [panelMode, setPanelMode] = useState<PanelMode>(null);
  const [draft, setDraft] = useState<EditorDraft | null>(null);
  const [message, setMessage] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!panelMode) return;
    if (panelMode === "edit") titleRef.current?.focus(); else closeRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape" && !busyId) closePanel(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [panelMode, busyId]);

  function closePanel() { setSelected(null); setPanelMode(null); setDraft(null); }
  function openView(item: KnowledgeAsset) { setSelected(item); setPanelMode("view"); setDraft(null); setMessage(""); }
  function openEditor(item: KnowledgeAsset) {
    if (item.category === "champion_playbook") { window.location.assign("/knowledge/champion"); return; }
    setSelected(item); setPanelMode("edit");
    setDraft({ name: item.name, category: item.category, lifecycle: item.lifecycle, content: item.content });
    setMessage("");
  }

  async function update(item: KnowledgeAsset, patch: { name?: string; category?: string; lifecycle?: string; content?: string }) {
    if (busyId) return false;
    setBusyId(item.id); setMessage("");
    try {
      const response = await fetch("/api/admin/knowledge", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id, ...patch }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "知识更新失败");
      setMessage("知识已更新。");
      await reload();
      return true;
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "知识更新失败");
      return false;
    } finally { setBusyId(""); }
  }

  async function saveEditor() {
    if (!selected || !draft) return;
    const saved = await update(selected, draft);
    if (saved) {
      setSelected({ ...selected, ...draft, status: draft.lifecycle === "pending_confirmation" ? "PENDING_CONFIRMATION" : draft.lifecycle === "disabled" ? "DISABLED" : "ACTIVE", updatedAt: new Date().toISOString() });
      setPanelMode("view"); setDraft(null);
    }
  }

  async function remove(item: KnowledgeAsset) {
    if (busyId || !window.confirm(`确认删除“${item.name}”吗？记录会保留但不再显示或参与检索。`)) return;
    setBusyId(item.id); setMessage("");
    try {
      const response = await fetch("/api/admin/knowledge", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "知识删除失败");
      setMessage("知识已删除，底层记录仍保留。"); await reload();
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "知识删除失败"); }
    finally { setBusyId(""); }
  }

  if (loading) return <section className="admin-card" role="status">正在读取企业知识…</section>;
  if (error) return <section className="admin-card" role="alert"><h2>企业知识暂时无法读取</h2><p>{error}</p><button className="secondary" type="button" onClick={() => void reload()}>重新加载</button></section>;

  const activeCount = data.items.filter(item => item.status === "ACTIVE").length;
  const pendingCount = data.items.filter(item => item.status === "PENDING_CONFIRMATION").length;
  const disabledCount = data.items.filter(item => item.status === "DISABLED").length;

  return <>
    <section className="admin-knowledge-summary" aria-label="知识库概要">
      <article className="admin-card"><span>知识总量</span><strong>{data.items.length}</strong><small>当前未删除知识</small></article>
      <article className="admin-card"><span>已生效</span><strong>{activeCount}</strong><small>参与检索和引用</small></article>
      <article className="admin-card"><span>待确认</span><strong>{pendingCount}</strong><small>确认后方可生效</small></article>
      <article className="admin-card"><span>已停用</span><strong>{disabledCount}</strong><small>保留但不参与检索</small></article>
    </section>

    <section className="admin-card admin-knowledge-actions"><div><h2>知识维护</h2><p className="admin-muted">在同一页面查看、编辑、停用或恢复企业知识。</p></div><div><Link className="admin-button-link primary" href="/admin/knowledge/new">+ 新增资料</Link></div></section>

    <section className="admin-card"><div className="admin-section-heading"><div><h2>知识分类</h2><p className="admin-muted">按业务用途筛选当前知识。</p></div>{activeCategory ? <Link href="/admin/knowledge">查看全部</Link> : null}</div><div className="admin-category-grid">{KNOWLEDGE_CATEGORIES.filter(category => category.value !== "champion_playbook").map(category => <Link key={category.value} href={`/admin/knowledge?category=${category.value}`} aria-current={activeCategory === category.value ? "page" : undefined}><strong>{category.label}</strong><span>{data.categoryCounts[category.value] || 0} 条</span></Link>)}</div></section>

    <section className="admin-card">
      <div className="admin-section-heading admin-document-heading"><div><h2>{activeCategory ? knowledgeCategoryLabel(activeCategory) : "全部知识"}</h2><p className="admin-muted">列表仅展示必要信息，点击“查看”进入大阅读区。</p></div><span>{items.length} 条</span></div>
      {message ? <p className={`state-message ${message.includes("已") ? "success" : "error"}`} role="status">{message}</p> : null}
      {items.length ? <div className="admin-table-wrap"><table className="admin-document-table"><thead><tr><th>名称</th><th>分类</th><th>状态</th><th>更新时间</th><th>操作</th></tr></thead><tbody>{items.map(item => <tr key={item.id}><td><strong>{item.name}</strong></td><td>{knowledgeCategoryLabel(item.category)}</td><td><span className="admin-badge">{statusLabel(item.status)}</span></td><td>{new Date(item.updatedAt).toLocaleString("zh-CN")}</td><td><div className="admin-row-actions"><button type="button" onClick={() => openView(item)}>查看</button><button type="button" disabled={busyId === item.id} onClick={() => openEditor(item)}>{item.category === "champion_playbook" ? "审核与复盘" : "编辑"}</button><button type="button" disabled={busyId === item.id || item.category === "champion_playbook"} onClick={() => void update(item, { lifecycle: item.lifecycle === "imported" ? "disabled" : "imported" })}>{item.lifecycle === "imported" ? "停用" : item.lifecycle === "pending_confirmation" ? "启用" : "恢复"}</button><button className="admin-danger-action" type="button" disabled={busyId === item.id || item.category === "champion_playbook"} onClick={() => void remove(item)}>删除</button></div></td></tr>)}</tbody></table></div> : <div className="admin-empty-state"><h3>这个分类还没有知识</h3><p>点击“新增资料”手工录入或上传 Word、Excel、PDF、PPT或文本文件。</p><Link className="admin-button-link primary" href="/admin/knowledge/new">+ 新增资料</Link></div>}
    </section>

    {selected && panelMode ? <div className="admin-editor-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busyId) closePanel(); }}><section className="admin-knowledge-editor" role="dialog" aria-modal="true" aria-labelledby="knowledge-panel-title"><header><div><small>企业知识维护 · {typeLabel(selected.type)}</small><h2 id="knowledge-panel-title">{panelMode === "edit" ? "编辑知识" : selected.name}</h2></div><button ref={closeRef} type="button" aria-label="关闭知识窗口" disabled={Boolean(busyId)} onClick={closePanel}>关闭</button></header><div className="admin-knowledge-editor-body">{panelMode === "edit" && draft ? <><div className="admin-knowledge-editor-grid"><label>标题<input ref={titleRef} maxLength={160} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label><label>分类<select value={normalizeKnowledgeCategory(draft.category)} onChange={event => setDraft({ ...draft, category: event.target.value })}>{KNOWLEDGE_CATEGORIES.filter(category => category.value !== "champion_playbook").map(category => <option key={category.value} value={category.value}>{category.label}</option>)}</select></label><label>状态<select value={draft.lifecycle} onChange={event => setDraft({ ...draft, lifecycle: event.target.value })}><option value="imported">已生效</option><option value="pending_confirmation">待确认</option><option value="disabled">已停用</option></select></label></div><label className="admin-knowledge-editor-content">正文<textarea value={draft.content} onChange={event => setDraft({ ...draft, content: event.target.value })} maxLength={262144} /></label></> : <article className="admin-knowledge-reading"><div className="admin-knowledge-reading-meta"><span>{knowledgeCategoryLabel(selected.category)}</span><span>{statusLabel(selected.status)}</span></div><div className="admin-knowledge-reading-content">{selected.content}</div></article>}<dl className="admin-knowledge-editor-metadata"><div><dt>来源</dt><dd>{selected.source}</dd></div><div><dt>确认人</dt><dd>{selected.confirmedBy || "未记录"}</dd></div><div><dt>确认时间</dt><dd>{new Date(selected.confirmedAt).toLocaleString("zh-CN")}</dd></div><div><dt>更新时间</dt><dd>{new Date(selected.updatedAt).toLocaleString("zh-CN")}</dd></div><div><dt>状态</dt><dd>{panelMode === "edit" && draft ? lifecycleLabel(draft.lifecycle) : statusLabel(selected.status)}</dd></div></dl></div><footer>{panelMode === "view" ? <><button type="button" onClick={closePanel}>返回列表</button><button className="primary" type="button" onClick={() => openEditor(selected)}>编辑</button></> : <><button type="button" disabled={Boolean(busyId)} onClick={() => { setPanelMode("view"); setDraft(null); }}>取消编辑</button><button className="primary" type="button" disabled={Boolean(busyId) || !draft?.name.trim() || !draft?.content.trim()} onClick={() => void saveEditor()}>{busyId ? "正在保存…" : "保存并查看"}</button></>}</footer></section></div> : null}
  </>;
}
