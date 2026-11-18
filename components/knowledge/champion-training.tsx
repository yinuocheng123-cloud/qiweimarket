"use client";
import { useState } from "react";
import type { ChampionStrategy } from "@/lib/knowledge/champion-contract";
export type TrainingCase = { id: string; title: string; background: string; scene: string; question: string; testOnly: boolean };
export type AttemptSummary = { id: string; question: string; submittedAt: string | null; createdAt: string };
type Attempt = TrainingCase & { caseId: string; submittedAt: string | null; answer?: string; referenceReply?: string; rationale?: string; strategy?: ChampionStrategy; evidence?: string; conditions?: string; promotedCandidateId?: string; feedback?: { summary: string; checks: Array<{ key: string; title: string; status: string; suggestion: string }> } };
export function ChampionTraining({ items, attempts, casePath, busy, request }: { casePath: string; items: TrainingCase[]; attempts: AttemptSummary[]; busy: boolean; request: (body: Record<string, unknown>) => Promise<unknown> }) {
  const [attempt, setAttempt] = useState<Attempt | null>(null), [answer, setAnswer] = useState(""), [confirmed, setConfirmed] = useState(false);
  async function run(body: Record<string, unknown>) { const result = await request({ training: true, ...body }); if (result) setAttempt(result as Attempt); }
  return <section className="champion-card"><p>先独立作答，再对照参考回复。点评辅助复盘，不能替代业务事实核实和双审核。</p>
    {!attempt && (items.length ? <ul className="champion-list">{items.map(item => <li key={item.id}><h3>{item.title}</h3><p>{item.scene} {item.testOnly && "· 合成测试案例"}</p><button disabled={busy} onClick={() => { setAnswer(""); setConfirmed(false); void run({ action: "start", caseId: item.id }); }}>独立作答</button></li>)}</ul> : <p>还没有可训练的已发布案例。候选通过双审核并发布后会出现在这里。</p>)}
    {!attempt && attempts.length > 0 && <details><summary>我的训练记录（最近30次）</summary><ul>{attempts.map(row => <li key={row.id}><p>{row.question} · {new Date(row.createdAt).toLocaleString()}</p><button disabled={busy} onClick={() => { setAnswer(""); setConfirmed(false); void run({ action: "read", id: row.id }); }}>{row.submittedAt ? "查看答卷与点评" : "继续独立作答"}</button></li>)}</ul></details>}
    {attempt && <><p>{attempt.testOnly && "合成测试案例 · "}{attempt.scene}</p><h3>客户背景</h3><p>{attempt.background}</p><h3>客户原问题</h3><p>{attempt.question}</p>
      {!attempt.submittedAt ? <form onSubmit={e => { e.preventDefault(); void run({ action: "answer", id: attempt.id, answer }); }}><label>我的回复<textarea required minLength={8} maxLength={3000} rows={7} value={answer} onChange={e => setAnswer(e.target.value)} placeholder="先回答当前问题，再说明依据和合适的下一步；不要输入客户私密信息" /></label><button className="primary-action" disabled={busy || answer.trim().length < 8}>提交并查看点评</button></form> : <>
        <h3>我的答卷</h3><p className="champion-preserve">{attempt.answer}</p><h3>参考回复</h3><p className="champion-preserve">{attempt.referenceReply}</p><h3>沟通策略</h3><p>{attempt.strategy ? `预设策略 · ${attempt.strategy.name}` : "自定义策略"}</p>
        {attempt.strategy && <p className="champion-preserve">{attempt.strategy.description}</p>}<p>这样回复的原因：{attempt.rationale}</p><p>事实依据：{attempt.evidence}</p><p>适用条件：{attempt.conditions}</p>
        <h3>四项点评</h3><p>{attempt.feedback?.summary}</p>{attempt.feedback?.checks.map(check => <section key={check.key}><h4>{check.title} · {check.status}</h4><p>{check.suggestion}</p></section>)}
        {attempt.promotedCandidateId ? <p role="status">已转为候选，需重新双审核。<a href={`${casePath}?case=${encodeURIComponent(attempt.promotedCandidateId)}`}>修改并提交候选</a></p> : <><label className="champion-check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />我认为本答卷值得沉淀，已确认授权与脱敏</label><button disabled={busy || !confirmed} onClick={() => void run({ action: "promote", id: attempt.id, privacyConfirmed: confirmed })}>转为话术候选</button></>}
      </>}<button disabled={busy} onClick={() => setAttempt(null)}>返回训练列表</button></>}
  </section>;
}
