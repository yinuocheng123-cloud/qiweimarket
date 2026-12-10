"use client";

import { useRef, useState } from "react";

const fields = ["DEBUG_MODE_STATUS", "DEBUG_MODE_LABEL", "API_ERRCODE", "API_ERRMSG_SAFE", "PROGRAM_ID_SOURCE", "QUERY_TIME"] as const;
export function WecomDebugModeCheck() {
  const started = useRef(false);
  const [pending, setPending] = useState(false);
  const [finished, setFinished] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  async function execute() {
    if (started.current) return;
    started.current = true;
    setPending(true);
    try {
      const response = await fetch("/api/admin/wecom-debug-mode", { method: "POST", cache: "no-store", credentials: "same-origin" });
      const data: unknown = await response.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
      setResult(data as Record<string, unknown>);
    } catch {
      setError("查询结果未取得；请停止操作，核实请求是否已执行。");
    } finally { setPending(false); setFinished(true); }
  }
  return <section aria-busy={pending}>
    <button type="button" disabled={pending || finished} onClick={() => void execute()}>
      {pending ? "正在查询…" : "执行一次调试状态只读查询"}
    </button>
    {error && <p role="alert">{error}</p>}
    {result && <dl aria-live="polite">{fields.map(field => <div key={field}>
      <dt>{field}</dt><dd>{typeof result[field] === "string" || typeof result[field] === "number" ? String(result[field]) : "—"}</dd>
    </div>)}</dl>}
  </section>;
}
