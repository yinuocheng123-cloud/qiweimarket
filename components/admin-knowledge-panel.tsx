"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { KNOWLEDGE_CATEGORIES, normalizeKnowledgeCategory } from "@/lib/knowledge/categories";

export function AdminKnowledgePanel() {
  const searchParams = useSearchParams();
  const [name, setName] = useState("");
  const [category, setCategory] = useState(() => normalizeKnowledgeCategory(searchParams.get("category")));
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  async function upload() {
    if (busy || !name.trim() || (!text.trim() && !file)) return;
    setBusy(true); setMessage("");
    try {
      const form = new FormData();
      form.set("name", name.trim());
      form.set("category", category);
      if (file) form.set("file", file); else form.set("text", text);
      const response = await fetch("/api/admin/knowledge", { method: "POST", body: form });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "企业知识库资料上传失败");
      window.location.assign("/admin/knowledge");
      return;
    } catch (error) { setMessage(error instanceof Error ? error.message : "企业知识库资料上传失败"); }
    finally { setBusy(false); }
  }
  return <section className="admin-card" data-testid="enterprise-knowledge-panel">
    <h2 id="knowledge-upload">新增资料</h2>
    <p className="admin-muted">支持粘贴文字或上传 TXT / Markdown；UTF-8 编码，单份不超过 256KB。系统会按段落检索并保留来源引用。</p>
    <div className="knowledge-upload-form">
      <label>资料名称<input value={name} onChange={event => setName(event.target.value)} maxLength={160} placeholder="例如：原配精材工艺介绍" aria-label="企业资料名称" /></label>
      <label>所属分类<select value={category} onChange={event => setCategory(normalizeKnowledgeCategory(event.target.value))} aria-label="企业资料所属分类">{KNOWLEDGE_CATEGORIES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <label>粘贴文字<textarea value={text} onChange={event => { setText(event.target.value); if (event.target.value) { setFile(null); if (fileInput.current) fileInput.current.value = ""; } }} maxLength={262144} placeholder="粘贴企业资料内容" aria-label="企业资料内容" disabled={Boolean(file)} /></label>
      <label><span>或上传文件</span><input ref={fileInput} type="file" accept=".txt,.md,text/plain,text/markdown" aria-label="上传 TXT 或 Markdown 企业资料" onChange={event => { const selected = event.target.files?.[0] || null; setFile(selected); if (selected) setText(""); }} /></label>
      {file ? <button className="secondary" type="button" onClick={() => { setFile(null); if (fileInput.current) fileInput.current.value = ""; }}>取消文件选择，改用文字</button> : null}
      <button className="primary" type="button" onClick={() => void upload()} disabled={busy || !name.trim() || (!text.trim() && !file)}>{busy ? "正在上传…" : "保存并加入知识库"}</button>
    </div>
    {message ? <p className={"state-message " + (message.includes("已上传") ? "success" : "error")} role="status">{message}</p> : null}
    <p className="admin-form-link"><Link href="/admin/knowledge">返回企业知识库</Link></p>
  </section>;
}
