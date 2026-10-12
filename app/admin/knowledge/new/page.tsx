"use client";
import { Suspense } from "react";
import { AdminKnowledgePanel } from "@/components/admin-knowledge-panel";
import { PageHeading, useAdmin } from "@/components/admin/admin-shell";

export default function NewKnowledgePage() {
  const { data } = useAdmin();
  return <>
    <PageHeading title="新增资料" description="手工录入知识，或上传现有 TXT / Markdown 资料。" />
    {data.knowledgeMvpEnabled ? <Suspense fallback={<section className="admin-card" role="status">正在准备上传表单…</section>}><AdminKnowledgePanel /></Suspense> : <section className="admin-card"><h2>企业知识库尚未启用</h2><p>当前企业暂时无法新增知识资料。</p></section>}
  </>;
}
