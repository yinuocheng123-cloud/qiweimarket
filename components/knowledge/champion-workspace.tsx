"use client";
import { useCallback, useEffect, useState } from "react";
import type { ChampionCase, ChampionStrategy } from "@/lib/knowledge/champion-contract";
import { ChampionEditor } from "./champion-editor";
import { ChampionReview, statusLabels, type Reviewer } from "./champion-review";
import { ChampionTraining, type TrainingCase, type AttemptSummary } from "./champion-training";
export function ChampionWorkspace({ training = false, caseId = "", embedded = false }: { training?: boolean; caseId?: string; embedded?: boolean }) {
  const [items, setItems] = useState<ChampionCase[]>([]), [trainingItems, setTrainingItems] = useState<TrainingCase[]>([]), [reviewers, setReviewers] = useState<Reviewer[]>([]);
  const [strategies, setStrategies] = useState<ChampionStrategy[]>([]);
  const [attempts, setAttempts] = useState<AttemptSummary[]>([]);
  const [actor, setActor] = useState({ userId: "", role: "" }), [selected, setSelected] = useState(caseId), [editor, setEditor] = useState(false), [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [available, setAvailable] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    const response = await fetch(`/api/knowledge/champion${training ? "?mode=training" : ""}`, { cache: "no-store" }); const data = await response.json();
    if (!response.ok) {
      if (data.code === "CHAMPION_STORAGE_REQUIRED") setAvailable(false);
      throw new Error(data.message || data.error || "读取失败，请重试");
    }
    if (training) { setTrainingItems(data.items); setAttempts(data.attempts); } else { setItems(data.items); setStrategies(data.strategies); }
    setActor(data.actor); setReviewers(data.reviewers);
    setAvailable(true);
  }, [training]);
  useEffect(() => { void load().catch(e => setError(e.message)).finally(() => setLoading(false)); }, [load]);
  async function request(body: Record<string, unknown>) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/knowledge/champion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const data = await response.json();
      if (!response.ok) throw new Error(data.message || data.error || "操作失败，请重试");
      if (!body.training) { setSelected(data.result.id); setEditor(false); setCreating(false); await load(); }
      if (body.training) await load(); setNotice("已保存"); return data.result;
    } catch (e) { setError(e instanceof Error ? e.message : "操作失败"); return undefined; } finally { setBusy(false); }
  }
  const current = items.find(item => item.id === selected);
  const Container = embedded ? "section" : "main";
  return <Container className={embedded ? "champion-shell champion-embedded" : "champion-shell"}><header>
    {!embedded && <a href="/">← 返回工作台</a>}
    <h1>{training ? "销冠训练" : "销冠实战话术"}</h1>
    {!embedded && <nav className="champion-actions" aria-label="销冠知识库">
      <a href="/knowledge/champion" aria-current={!training ? "page" : undefined}>销冠实战话术</a>
      <a href="/knowledge/champion/training" aria-current={training ? "page" : undefined}>销冠训练</a>
      {actor.role === "admin" && <a href="/admin/knowledge">企业知识库</a>}
    </nav>}
  </header>
    {error && <p role="alert">{error} <button disabled={busy} onClick={() => void load().then(() => setError("")).catch(e => setError(e.message))}>重新读取</button></p>}<p role="status" aria-live="polite">{loading ? "正在读取…" : notice}</p>
    {!loading && available && (training ? <ChampionTraining casePath={embedded ? "/admin/knowledge/champion" : "/knowledge/champion"} items={trainingItems} attempts={attempts} busy={busy} request={request} /> : <div className="champion-columns"><aside className="champion-card">{actor.role === "admin" && <button className="primary-action" disabled={busy} onClick={() => { setCreating(true); setEditor(true); }}>录入候选</button>}<p>只有双审核通过并发布的本企业案例可进入回复引用和训练。</p><ul className="champion-list">{items.map(item => <li key={item.id}><button aria-pressed={selected === item.id && !creating} disabled={busy} onClick={() => { setSelected(item.id); setEditor(false); setCreating(false); }}>{item.title}</button><small>{statusLabels[item.status]} {item.playbookJson.fields.testOnly && "· 测试"}</small></li>)}</ul>{!items.length && <p>{actor.role === "admin" ? "暂无可管理的案例。可以录入候选并指定审核人。" : "暂无可管理的案例。可从正式跟进记录沉淀话术。"}</p>}</aside>
      {editor ? <ChampionEditor key={creating ? "new" : current?.id} item={creating ? undefined : current} strategies={strategies} busy={busy} save={async body => { await request(body); }} cancel={() => { setEditor(false); setCreating(false); }} /> : current ? <ChampionReview key={`${current.id}:${current.playbookJson.revision}`} item={current} actor={actor} reviewers={reviewers} busy={busy} action={async body => { await request(body); }} edit={() => setEditor(true)} /> : <section className="champion-card"><h2>{actor.role === "admin" ? "选择案例或录入候选" : "选择话术案例"}</h2><p>策略审核关注如何沟通，业务审核核实资料、适用条件和承诺权限。任何内容修改都需要重新审核。</p></section>}
    </div>)}
  </Container>;
}
