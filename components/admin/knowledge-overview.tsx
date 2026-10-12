"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { KNOWLEDGE_CATEGORIES, knowledgeCategoryLabel, normalizeKnowledgeCategory } from "@/lib/knowledge/categories";
import { useKnowledgeAssets } from "@/components/admin/use-knowledge-assets";

function sourceLabel(type: string) {
  return type === "markdown" ? "Markdown 来源" : "文字 / TXT 来源";
}

function statusLabel(lifecycle: string) {
  return lifecycle === "imported" ? "使用中" : lifecycle === "disabled" ? "已停用" : lifecycle;
}

export function KnowledgeOverview() {
  const { data, loading, error, reload } = useKnowledgeAssets();
  const searchParams = useSearchParams();
  const requestedCategory = searchParams.get("category");
  const activeCategory = requestedCategory ? normalizeKnowledgeCategory(requestedCategory) : null;
  const items = activeCategory ? data.items.filter(item => normalizeKnowledgeCategory(item.category) === activeCategory) : data.items;

  if (loading) return <section className="admin-card" role="status">正在读取企业知识…</section>;
  if (error) return <section className="admin-card" role="alert"><h2>企业知识暂时无法读取</h2><p>{error}</p><button className="secondary" type="button" onClick={() => void reload()}>重新加载</button></section>;

  return <>
    <section className="admin-knowledge-summary" aria-label="知识库概要">
      <article className="admin-card"><span>知识总量</span><strong>{data.summary.knowledgeCount}</strong><small>当前可检索知识</small></article>
      <article className="admin-card"><span>资料来源数量</span><strong>{data.summary.sourceCount}</strong><small>未删除的来源资料</small></article>
      <article className="admin-card"><span>最近更新时间</span><strong className="admin-date-stat">{data.summary.updatedAt ? new Date(data.summary.updatedAt).toLocaleDateString("zh-CN") : "暂无"}</strong><small>{data.summary.updatedAt ? new Date(data.summary.updatedAt).toLocaleString("zh-CN") : "尚未上传资料"}</small></article>
    </section>

    <section className="admin-card admin-knowledge-actions">
      <div><h2>知识资产</h2><p className="admin-muted">知识用于检索和引用；资料是上传进来的原始来源。一份资料可以贡献多段可检索知识。</p></div>
      <div><Link className="admin-button-link primary" href="/admin/knowledge/new">新增知识</Link><Link className="admin-button-link secondary" href="/admin/knowledge/documents">资料管理</Link></div>
    </section>

    <section className="admin-card">
      <div className="admin-section-heading"><div><h2>知识分类</h2><p className="admin-muted">按业务用途快速查看企业已有知识。</p></div>{activeCategory ? <Link href="/admin/knowledge">查看全部</Link> : null}</div>
      <div className="admin-category-grid">
        {KNOWLEDGE_CATEGORIES.map(category => <Link key={category.value} href={`/admin/knowledge?category=${category.value}`} aria-current={activeCategory === category.value ? "page" : undefined}><strong>{category.label}</strong><span>{data.categoryCounts[category.value] || 0} 条</span></Link>)}
      </div>
    </section>

    <section className="admin-card">
      <div className="admin-section-heading"><div><h2>{activeCategory ? knowledgeCategoryLabel(activeCategory) : "全部知识"}</h2><p className="admin-muted">当前实现按来源资料检索段落，后续可在不改变来源数据的情况下拆分更细知识单元。</p></div><span>{items.length} 条</span></div>
      {items.length ? <div className="admin-table-wrap"><table><thead><tr><th>知识名称</th><th>分类</th><th>来源</th><th>状态</th><th>更新时间</th></tr></thead><tbody>{items.map(item => <tr key={item.id}><td><strong>{item.name}</strong></td><td>{knowledgeCategoryLabel(item.category)}</td><td>{sourceLabel(item.type)}</td><td><span className="admin-badge">{statusLabel(item.lifecycle)}</span></td><td>{new Date(item.updatedAt).toLocaleString("zh-CN")}</td></tr>)}</tbody></table></div> : <div className="admin-empty-state"><h3>这个分类还没有知识</h3><p>新增一份文字或 TXT / Markdown 资料后，系统即可按段落检索和引用。</p><Link className="admin-button-link primary" href={`/admin/knowledge/new${activeCategory ? `?category=${activeCategory}` : ""}`}>新增知识</Link></div>}
    </section>
  </>;
}
