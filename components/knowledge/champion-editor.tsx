"use client";
import { useState } from "react";
import type { ChampionCase, ChampionFields, ChampionStrategy } from "@/lib/knowledge/champion-contract";
export const fieldLabels = { background: "客户背景（已脱敏）", scene: "沟通场景", question: "客户原问题", reply: "推荐回复", rationale: "为什么这样回", conditions: "适用条件与承诺边界", evidence: "业务事实依据（资料名称、章节或核实记录）", feedback: "实际反馈" } as const;
const empty: ChampionFields = { background: "", scene: "", question: "", reply: "", rationale: "", conditions: "", evidence: "", feedback: "未记录", matchTerms: [], contextTerms: [], testOnly: false };
export function ChampionEditor({ item, strategies, busy, save, cancel }: { item?: ChampionCase; strategies: ChampionStrategy[]; busy: boolean; save: (body: Record<string, unknown>) => Promise<void>; cancel: () => void }) {
  const [title, setTitle] = useState(item?.title || "");
  const [fields, setFields] = useState<ChampionFields>(item?.playbookJson.fields || empty);
  const savedStrategy = item?.playbookJson.fields.strategy;
  const [strategyId, setStrategyId] = useState(savedStrategy?.id || "");
  const selectedStrategy = strategyId === savedStrategy?.id ? savedStrategy : strategies.find(strategy => strategy.id === strategyId);
  const [terms, setTerms] = useState(fields.matchTerms.join("，")), [context, setContext] = useState(fields.contextTerms.join("，"));
  const [names, setNames] = useState(""), [confirmed, setConfirmed] = useState(false);
  return <form className="champion-card champion-form" onSubmit={e => { e.preventDefault(); void save({ action: item ? "edit" : "create", id: item?.id, revision: item?.playbookJson.revision, title, strategyId: strategyId || null, fields: { ...fields, matchTerms: terms, contextTerms: context }, privateNames: names, privacyConfirmed: confirmed }); }}>
    <h2>{item ? "修改候选" : "录入话术候选"}</h2><p>修改已发布内容会立即停用原来源，并重新经过双审核。未知反馈请保留「未记录」。</p>
    <label>案例标题<input required maxLength={160} value={title} onChange={e => setTitle(e.target.value)} /></label>
    <label>沟通策略<select aria-label="沟通策略" value={strategyId} onChange={event => setStrategyId(event.target.value)} aria-describedby="champion-strategy-description">
      <option value="">自定义策略</option>
      {savedStrategy && <option value={savedStrategy.id}>{savedStrategy.name}（案例已保存）</option>}
      {strategies.filter(strategy => strategy.id !== savedStrategy?.id).map(strategy => <option key={strategy.id} value={strategy.id}>{strategy.name}</option>)}
    </select></label>
    <p id="champion-strategy-description" className="champion-preserve">{selectedStrategy?.description || "请在「为什么这样回」填写自定义策略，或选择本企业已启用的预设策略。"}</p>
    {Object.entries(fieldLabels).map(([key, label]) => <label key={key}>{item?.playbookJson.originFollowupId && key === "reply" ? "销售实际回复" : label}<textarea aria-label={item?.playbookJson.originFollowupId && key === "reply" ? "销售实际回复" : label} required maxLength={3000} rows={key === "reply" ? 5 : 3} value={fields[key as keyof typeof fieldLabels]} onChange={e => setFields({ ...fields, [key]: e.target.value })} /></label>)}
    <label>当前问题匹配词（任一命中，逗号分隔）<input required value={terms} onChange={e => setTerms(e.target.value)} placeholder="例如：色差，颜色一致" /></label>
    <label>必须具备的背景或场景词（全部命中，逗号分隔）<input value={context} onChange={e => setContext(e.target.value)} placeholder="例如：打样，了解阶段；无条件可留空" /></label>
    <label>本次需要隐去的人名、客户或公司名<input value={names} onChange={e => setNames(e.target.value)} placeholder="逗号分隔；这些原始名称不会保存" /></label>
    <label className="champion-check"><input type="checkbox" checked={fields.testOnly} onChange={e => setFields({ ...fields, testOnly: e.target.checked })} />这是合成测试案例，不是真实业务证据</label>
    <label className="champion-check"><input required type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />我已核对授权和脱敏；没有未授权的客户私有信息</label>
    <div className="champion-actions"><button className="primary-action" disabled={busy || !confirmed}>保存候选</button><button type="button" onClick={cancel} disabled={busy}>取消</button></div>
  </form>;
}
