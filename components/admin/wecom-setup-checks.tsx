"use client";
import { useEffect, useState } from "react";
import type { SetupSnapshot } from "@/lib/wecom/setup-status";
const labels = { configured: "已配置，待实测", verified: "已核验", required: "待补齐", unknown: "待核验" };
export function WecomSetupChecks({ initial }: { initial: SetupSnapshot }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [busy, setBusy] = useState(true), [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/wecom/setup-check", { method: "POST", signal: controller.signal, cache: "no-store" })
      .then(async response => { if (!response.ok) throw new Error("检查暂时不可用，当前显示已知配置。"); return response.json(); })
      .then(setSnapshot).catch(reason => { if (!controller.signal.aborted) setError(reason.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, []);
  return <section className="admin-card" aria-busy={busy} aria-label="企业开通检查">
    <h2>企业开通检查</h2><p role="status">{busy ? "正在核验当前企业的应用权限…" : error || "检查完成；已配置项目仍需真实会话验收。"}</p>
    <div className="admin-toolbar-status">{snapshot.checks.map(check => <div key={check.key}><span>{check.label}</span><strong>{labels[check.status]}</strong><small>{check.detail}</small></div>)}</div>
    <details><summary>查看程序绑定信息</summary><p>程序：{snapshot.programId || "未配置"}</p><p>模型能力：{snapshot.modelAbilityId || "未配置"}</p><p>模型：{snapshot.modelId || "未配置"}</p><p>官方权限检查时间：{snapshot.checkedAt ? new Date(snapshot.checkedAt).toLocaleString("zh-CN") : "尚未完成"}</p></details>
    <p>只有已授权范围内的真实消息读取、知识引用和手机展示均通过，才算完成开通。回复由员工编辑、确认后发送。</p>
  </section>;
}
