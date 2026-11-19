import { requireWorkspacePageIdentity } from "@/lib/auth/workspace-page-identity";
import { readConversations } from "@/lib/conversation-center";
import { prisma } from "@/lib/prisma";
import { KnowledgeCandidateActions } from "@/components/conversation-center/knowledge-candidate-actions";

export const dynamic = "force-dynamic";

type Summary = { summary?: string; topics?: string[]; needs?: string[]; objections?: string[]; decisions?: string[]; commitments?: Array<{ taskTitle: string; assignee: string; dueAt: string }>; risks?: string[]; opportunities?: string[]; nextActions?: string[] };

function list(values?: string[]) { return values?.length ? <ul>{values.map(value => <li key={value}>{value}</li>)}</ul> : <p className="conversation-empty-line">尚无已确认信息</p>; }
function minutes(value: number) { return value < 60 ? `${value} 分钟` : value < 1440 ? `${Math.floor(value / 60)} 小时 ${value % 60} 分钟` : `${Math.floor(value / 1440)} 天`; }

export default async function ConversationsPage({ searchParams }: { searchParams?: Promise<{ conversationId?: string }> }) {
  const identity = await requireWorkspacePageIdentity("/");
  const query = await searchParams;
  const conversations = await readConversations(identity);
  const selected = conversations.find(item => item.id === query?.conversationId) ?? conversations[0];
  const queue = conversations.filter(item => item.replyStatus === "WAITING_REPLY" || item.replyStatus === "OVERDUE");
  const groups = conversations.filter(item => item.conversationType !== "CUSTOMER_SINGLE");
  const candidates = identity.role === "admin" ? await prisma.knowledgeCandidate.findMany({ where: { enterpriseId: identity.enterpriseId, candidateType: { not: "CHAMPION_PLAYBOOK" }, status: "PENDING" }, orderBy: { createdAt: "desc" }, take: 50 }) : [];
  const summary = selected?.summaryJson as Summary | null;

  return <main className="conversation-center-shell">
    <header className="conversation-center-header">
      <div><a href="/" className="conversation-back">← 返回客户作战台</a><p className="eyebrow">会话经营中心 V0.1</p><h1>重要会话，聊完要留下经营动作</h1><p>只保留结构化结果和消息引用；不保存完整聊天全文，不自动发送，不自动改客户关键字段。</p></div>
      <dl><div><dt>待回复</dt><dd>{queue.filter(item => item.replyStatus === "WAITING_REPLY").length}</dd></div><div><dt>已超时</dt><dd>{queue.filter(item => item.replyStatus === "OVERDUE").length}</dd></div><div><dt>高优先</dt><dd>{queue.filter(item => item.highPriority).length}</dd></div></dl>
    </header>

    <section className="conversation-section" aria-labelledby="reply-queue-title">
      <div className="conversation-section-heading"><div><small>01 · 今日待回复</small><h2 id="reply-queue-title">先处理该回复的会话</h2></div><span>按超时、高优先、等待时长排序</span></div>
      {queue.length ? <div className="conversation-table-wrap"><table><thead><tr><th>客户 / 群</th><th>状态</th><th>等待</th><th>责任人</th><th>阶段</th><th>风险 / 机会</th><th>操作</th></tr></thead><tbody>{queue.map(item => <tr key={item.id}><td><strong>{item.customer?.name || item.groupName || "未命名会话"}</strong><small>{item.conversationType}</small></td><td><span className={`reply-state ${item.overdue ? "overdue" : "waiting"}`}>{item.overdue ? "已超时" : "待回复"}{item.highPriority ? " · 高优先" : ""}</span></td><td>{minutes(item.waitingMinutes)}</td><td>{item.owner?.name || "待分配"}</td><td>{item.customer?.stage || "—"}</td><td>{[item.customer?.risk, item.customer?.opportunity].filter(Boolean).join(" / ") || "—"}</td><td><a href={`/conversations?conversationId=${item.id}`}>查看整理</a></td></tr>)}</tbody></table></div> : <div className="conversation-empty"><strong>当前没有待回复会话</strong><p>真实聊天读取恢复后，新有效消息会进入这里。</p></div>}
    </section>

    <section className="conversation-section" aria-labelledby="analysis-title">
      <div className="conversation-section-heading"><div><small>02 · 会话整理</small><h2 id="analysis-title">{selected ? selected.customer?.name || selected.groupName || "会话详情" : "选择一条会话"}</h2></div><span>{selected?.summaryUpdatedAt ? `更新于 ${selected.summaryUpdatedAt.toLocaleString("zh-CN")}` : "等待增量分析"}</span></div>
      {selected && summary ? <div className="conversation-analysis-grid"><article className="analysis-lead"><h3>今日聊了什么</h3><p>{summary.summary}</p></article><article><h3>客户要什么</h3>{list(summary.needs)}</article><article><h3>当前异议</h3>{list(summary.objections)}</article><article><h3>形成决定</h3>{list(summary.decisions)}</article><article><h3>承诺与任务</h3>{summary.commitments?.length ? <ul>{summary.commitments.map(item => <li key={`${item.taskTitle}-${item.assignee}`}><strong>{item.assignee}</strong> · {item.taskTitle}{item.dueAt ? ` · ${new Date(item.dueAt).toLocaleString("zh-CN")}` : ""}</li>)}</ul> : <p className="conversation-empty-line">尚无承诺</p>}</article><article><h3>风险 / 机会</h3>{list([...(summary.risks || []).map(value => `风险：${value}`), ...(summary.opportunities || []).map(value => `机会：${value}`)])}</article><article className="analysis-lead"><h3>下一步</h3>{list(summary.nextActions)}</article></div> : <div className="conversation-empty"><strong>尚无结构化整理</strong><p>只有出现新有效消息并调用增量分析接口时才会更新；刷新页面不会触发 AI。</p></div>}
    </section>

    <section className="conversation-section" aria-labelledby="group-title">
      <div className="conversation-section-heading"><div><small>03 · 群经营卡</small><h2 id="group-title">客户群与内部协作群</h2></div><span>不做活跃排名或成员画像</span></div>
      {groups.length ? <div className="group-card-list">{groups.map(group => { const card = group.summaryJson as Summary | null; return <article key={group.id} className="group-card"><header><div><small>{group.conversationType === "CUSTOMER_GROUP" ? "客户群" : "内部群"}</small><h3>{group.groupName || "未命名群"}</h3></div><span>{group.replyStatus === "OVERDUE" ? "已超时" : group.replyStatus === "WAITING_REPLY" ? "待回复" : "无需回复"}</span></header><p>{card?.summary || "等待有效会话整理"}</p><dl><div><dt>决定</dt><dd>{card?.decisions?.[0] || "—"}</dd></div><div><dt>任务</dt><dd>{card?.commitments?.[0]?.taskTitle || "—"}</dd></div><div><dt>风险</dt><dd>{card?.risks?.[0] || "—"}</dd></div><div><dt>机会 / 下一步</dt><dd>{card?.opportunities?.[0] || card?.nextActions?.[0] || "—"}</dd></div></dl></article>; })}</div> : <div className="conversation-empty"><strong>暂无群经营卡</strong><p>群聊权限未打通时保持外部阻塞，不用模拟数据冒充真实群聊。</p></div>}
    </section>

    <section className="conversation-section" aria-labelledby="knowledge-title">
      <div className="conversation-section-heading"><div><small>04 · 知识候选</small><h2 id="knowledge-title">去隐私后，等待管理员判断</h2></div><span>绝不自动写入正式知识库</span></div>
      {identity.role !== "admin" ? <div className="conversation-empty"><strong>仅企业管理员可审核</strong><p>销售可产生去隐私候选，但不能批准企业公共知识。</p></div> : candidates.length ? <div className="candidate-list">{candidates.map(candidate => <article key={candidate.id}><header><div><small>{candidate.candidateType} · {candidate.sourceType}</small><h3>{candidate.title}</h3></div><span>{candidate.privacyChecked ? "隐私检查通过" : "隐私检查未通过"}</span></header><p>{candidate.content}</p><div className="candidate-meta"><span>置信度 {Math.round(candidate.confidence * 100)}%</span><span>重复键 {candidate.duplicateKey.slice(0, 10)}</span></div><KnowledgeCandidateActions id={candidate.id} content={candidate.content} privacyChecked={candidate.privacyChecked} /></article>)}</div> : <div className="conversation-empty"><strong>暂无待审核知识候选</strong><p>会话提炼结果通过隐私过滤和去重后才会进入这里。</p></div>}
    </section>
  </main>;
}
