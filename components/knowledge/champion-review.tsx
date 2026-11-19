"use client";
import { useState } from "react";
import type { ChampionCase } from "@/lib/knowledge/champion-contract";
import { fieldLabels } from "./champion-editor";
const actionLabels: Record<string, string> = { create: "录入候选", edit: "修改内容", assign: "指定审核人", submit: "提交审核", strategy_approve: "策略审核通过", strategy_reject: "策略审核退回", business_approve: "业务审核通过", business_reject: "业务审核退回", publish: "发布", withdraw: "下架", retrospect: "复盘" };
export type Reviewer = { id: string; name: string; role: string };
export const statusLabels: Record<string, string> = { DRAFT: "候选", PENDING: "待双审核", REJECTED: "待修改", PUBLISHED: "已发布", WITHDRAWN: "已下架" };
export function ChampionReview({ item, actor, reviewers, busy, action, edit }: { item: ChampionCase; actor: { userId: string; role: string }; reviewers: Reviewer[]; busy: boolean; action: (body: Record<string, unknown>) => Promise<void>; edit: () => void }) {
  const d = item.playbookJson, isAdmin = actor.role === "admin", isAuthor = d.authorId === actor.userId;
  const fromFollowup = Boolean(d.originFollowupId);
  const canEdit = isAdmin || (isAuthor && !fromFollowup);
  const [strategy, setStrategy] = useState(d.strategyReviewerId), [business, setBusiness] = useState(d.businessReviewerId), [note, setNote] = useState("");
  const run = (name: string, extra = {}) => action({ action: name, id: item.id, revision: d.revision, note, ...extra });
  const available = reviewers.filter(r => r.id !== d.authorId);
  return <article className="champion-card"><header><p>{statusLabels[item.status]} · 第 {d.revision} 版 {d.fields.testOnly && "· 合成测试案例"}</p><h2>{item.title}</h2></header>
    {fromFollowup && <p>来源：已脱敏的跟进记录。事实依据和承诺边界须在发布前补齐。</p>}
    {item.status === "PENDING" && (!d.strategyReviewerId || !d.businessReviewerId) && <p>等待企业管理员指定两位审核人。</p>}
    {d.originCaseId && <p>来自训练答卷，原案例关联已保留。<a href={`/knowledge/champion?case=${encodeURIComponent(d.originCaseId)}`}>查看原案例</a></p>}
    <dl>{Object.entries(fieldLabels).map(([key, label]) => <div key={key}><dt>{fromFollowup && key === "reply" ? "销售实际回复" : label}</dt><dd>{d.fields[key as keyof typeof fieldLabels]}</dd></div>)}<div><dt>场景匹配</dt><dd>问题任一：{d.fields.matchTerms.join("、")}；背景全部：{d.fields.contextTerms.join("、") || "不限"}</dd></div></dl>
    <dl aria-label="沟通策略"><div><dt>沟通策略</dt><dd>{d.fields.strategy ? `预设策略 · ${d.fields.strategy.name}` : "自定义策略"}</dd>
      {d.fields.strategy && <dd>{d.fields.strategy.description}</dd>}</div></dl>
    {canEdit && <button disabled={busy} onClick={edit}>修改后重新提交</button>}
    {isAdmin && ["DRAFT", "REJECTED", "PENDING"].includes(item.status) && <fieldset disabled={busy}><legend>指定两位独立审核人</legend>
      <label>销冠策略审核<select aria-label="销冠策略审核" value={strategy} onChange={e => setStrategy(e.target.value)}><option value="">请选择沟通策略负责人</option>{available.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <label>业务事实与承诺审核<select aria-label="业务事实与承诺审核" value={business} onChange={e => setBusiness(e.target.value)}><option value="">请选择相关业务管理员</option>{available.filter(r => r.role === "admin" && r.id !== strategy).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <button disabled={!strategy || !business || strategy === business} onClick={() => void run("assign", { strategyReviewerId: strategy, businessReviewerId: business })}>保存审核人</button>
    </fieldset>}
    {(isAdmin || isAuthor) && ["DRAFT", "REJECTED"].includes(item.status) && <button className="primary-action" disabled={busy || (!fromFollowup && (!d.strategyReviewerId || !d.businessReviewerId))} onClick={() => void run("submit")}>提交双审核</button>}
    <h3>审核与复盘</h3><p>策略：{d.reviews.strategy ? "已通过" : "待审核"} · 业务事实与承诺：{d.reviews.business ? "已通过" : "待审核"}</p>
    <label>审核依据 / 实际反馈<textarea aria-label="审核依据 / 实际反馈" maxLength={2000} rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="说明沟通策略、事实来源、授权边界或实际复盘结果；请先脱敏" /></label>
    <div className="champion-actions">{(["strategy", "business"] as const).map(lane => item.status === "PENDING" && actor.userId === (lane === "strategy" ? d.strategyReviewerId : d.businessReviewerId) && !d.reviews[lane] && <span key={lane}><button disabled={busy || !note.trim()} onClick={() => void run("review", { lane, decision: "approve" })}>通过{lane === "strategy" ? "策略" : "业务事实"}审核</button><button disabled={busy || !note.trim()} onClick={() => void run("review", { lane, decision: "reject" })}>退回修改</button></span>)}
      {isAdmin && item.status === "PENDING" && <button className="primary-action" disabled={busy || !d.reviews.strategy || !d.reviews.business} onClick={() => void run("publish")}>发布已双审案例</button>}
      {isAdmin && item.status === "PUBLISHED" && <button disabled={busy} onClick={() => void run("withdraw")}>下架并停止引用</button>}
      <button disabled={busy || !note.trim()} onClick={() => void run("retrospect")}>保存复盘记录</button></div>
    <details><summary>查看审核与复盘记录（{d.history.length}）</summary><ol>{d.history.map((h, i) => <li key={i}>{new Date(h.at).toLocaleString()} · {h.actorName} · 第{h.revision}版 · {actionLabels[h.action] || "操作记录"}<p>{h.note || "已记录操作"}</p></li>)}</ol></details>
  </article>;
}
