"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function KnowledgeCandidateActions({ id, content, privacyChecked }: { id: string; content: string; privacyChecked: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function act(action: "approve" | "reject") {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/knowledge/candidates/${encodeURIComponent(id)}/${action}`, { method: "POST", headers: action === "approve" ? { "Content-Type": "application/json" } : undefined, body: action === "approve" ? JSON.stringify({ content }) : undefined });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "操作失败");
      setMessage(action === "approve" ? "已人工批准入库" : "已驳回"); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "操作失败"); }
    finally { setBusy(false); }
  }

  return <div className="candidate-actions">
    <button className="primary-action" type="button" disabled={busy || !privacyChecked} onClick={() => void act("approve")}>批准入库</button>
    <button className="secondary-action" type="button" disabled={busy} onClick={() => void act("reject")}>驳回</button>
    {message ? <small role="status">{message}</small> : null}
  </div>;
}
