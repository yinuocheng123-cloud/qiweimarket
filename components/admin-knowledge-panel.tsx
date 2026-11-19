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
  const [preview, setPreview] = useState<{ text: string; contentHash: string; warnings: string[] } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  async function upload(confirm = false) {
    if (busy || !name.trim() || (!text.trim() && !file)) return;
    setBusy(true); setMessage("");
    try {
      const form = new FormData();
      form.set("action", confirm ? "confirm" : "preview");
      if (confirm && preview) form.set("confirmedHash", preview.contentHash);
      form.set("name", name.trim());
      form.set("category", category);
      if (file) form.set("file", file); else form.set("text", text);
      const response = await fetch("/api/admin/knowledge", { method: "POST", body: form });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "企业知识库资料上传失败");
      if (!confirm) { setPreview(result.preview); return; }
      window.location.assign("/admin/knowledge");
      return;
    } catch (error) { setMessage(error instanceof Error ? error.message : "企业知识库资料上传失败"); }
    finally { setBusy(false); }
  }
  return <section className="admin-card" data-testid="enterprise-knowledge-panel">
    <h2 id="knowledge-upload">新增资料</h2>
    <p><a href="/knowledge/champion">录入销冠实战话术候选（需双审核）</a></p>
    <p className="admin-muted">支持 Word、Excel、PDF、PPT、TXT / Markdown。文件不超过10MB，提取后的文字不超过256KB；TXT / CSV使用UTF-8编码。先预览、再人工确认入库。旧DOC / PPT请另存为DOCX / PPTX；扫描件和加密文件需先处理。</p>
    <div className="knowledge-upload-form">
      <label>资料名称<input value={name} disabled={busy} onChange={event => { setName(event.target.value); setPreview(null); }} maxLength={160} placeholder="例如：原配精材工艺介绍" aria-label="企业资料名称" /></label>
      <label>所属分类<select value={category} disabled={busy} onChange={event => { setCategory(normalizeKnowledgeCategory(event.target.value)); setPreview(null); }} aria-label="企业资料所属分类">{KNOWLEDGE_CATEGORIES.filter(item => item.value !== "champion_playbook").map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <label>粘贴文字<textarea value={text} onChange={event => { setPreview(null); setText(event.target.value); if (event.target.value) { setFile(null); if (fileInput.current) fileInput.current.value = ""; } }} maxLength={262144} placeholder="粘贴企业资料内容" aria-label="企业资料内容" disabled={busy || Boolean(file)} /></label>
      <label><span>或上传文件</span><input ref={fileInput} type="file" disabled={busy} accept=".doc,.docx,.xls,.xlsx,.csv,.pdf,.ppt,.pptx,.txt,.md" aria-label="上传企业知识文件" onChange={event => { const selected = event.target.files?.[0] || null; setPreview(null); setMessage(""); setFile(selected); if (selected) setText(""); }} /></label>
      {file ? <button className="secondary" type="button" disabled={busy} onClick={() => { setPreview(null); setFile(null); if (fileInput.current) fileInput.current.value = ""; }}>取消文件选择，改用文字</button> : null}
      <button className="primary" type="button" onClick={() => void upload()} disabled={busy || !name.trim() || (!text.trim() && !file)}>{busy ? "正在处理…" : "解析并预览"}</button>
    </div>
    {preview ? <section aria-labelledby="knowledge-preview-title">
      <h3 id="knowledge-preview-title">解析预览 · 尚未入库</h3>
      {preview.warnings.map(warning => <p key={warning} className="admin-muted">{warning}</p>)}
      <p>请核对标题、表格、工作表及正文。只有确认入库后，AI才会使用这些内容。</p>
      <pre aria-label="知识解析预览" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: "60vh", overflow: "auto" }}>{preview.text}</pre>
      <button className="primary" type="button" disabled={busy} onClick={() => void upload(true)}>{busy ? "正在确认…" : "确认内容并加入知识库"}</button>
      <button type="button" disabled={busy} onClick={() => setPreview(null)}>返回修改</button>
    </section> : null}
    {message ? <p className={"state-message " + (message.includes("已上传") ? "success" : "error")} role="status">{message}</p> : null}
    <p className="admin-form-link"><Link href="/admin/knowledge">返回企业知识库</Link></p>
  </section>;
}
