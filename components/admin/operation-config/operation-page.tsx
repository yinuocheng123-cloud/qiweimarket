import Link from "next/link";

export function OperationPageIntro({ title, description }: { title: string; description: string }) {
  return <div className="operation-page-intro">
    <Link href="/admin/materials">← 返回企业经营配置</Link>
    <div><h1>{title}</h1><p>{description}</p></div>
  </div>;
}

export function ConfigState({ loading, error, retry }: { loading: boolean; error: string; retry: () => void }) {
  if (loading) return <p role="status" className="operation-state">正在加载企业经营配置…</p>;
  if (error) return <section className="admin-card" role="alert"><h2>暂时无法加载</h2><p>{error}</p><button className="secondary" onClick={retry}>重新加载</button></section>;
  return null;
}

export function SaveMessage({ value }: { value: string }) {
  return value ? <p role="status" className={`state-message ${value === "已保存。" || value.includes("已添加") || value.includes("已启用") || value.includes("已初始化") ? "success" : "error"}`}>{value}</p> : null;
}
