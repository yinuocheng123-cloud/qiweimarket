import type { BattleRecord, Customer } from "@/lib/types";
import type { TodayBattleResult } from "@/lib/today-battle";
import { TodayBattleBoard } from "@/components/today-battle-board";

function readableDate(value: string) {
  if (!value) return "待安排";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "待安排";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date);
}

function visibleAction(value: string) {
  return value.replace(/\\?analysis-session:[a-z0-9-]+/gi, "").replace(/[；;]\s*$/, "").trim();
}

function priorityCustomers(customers: Customer[]) {
  return [...customers].sort((left, right) => {
    const leftTime = left.nextFollowUpAt ? new Date(left.nextFollowUpAt).getTime() : Number.POSITIVE_INFINITY;
    const rightTime = right.nextFollowUpAt ? new Date(right.nextFollowUpAt).getTime() : Number.POSITIVE_INFINITY;
    return leftTime - rightTime || left.name.localeCompare(right.name, "zh-CN");
  });
}

function recentRecords(records: BattleRecord[]) {
  return [...records]
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
    .slice(0, 4);
}

export function WorkbenchOperationsOverview({
  enterpriseName,
  businessPackId,
  customers,
  records,
  todayBattle
}: {
  enterpriseName: string;
  businessPackId: string;
  customers: Customer[];
  records: BattleRecord[];
  todayBattle: TodayBattleResult;
}) {
  const priorities = priorityCustomers(customers.filter(customer => !customer.source?.startsWith("internal_acceptance")));
  const activity = recentRecords(records);
  const customerById = new Map(customers.map(customer => [customer.id, customer]));
  const primary = priorities[0];
  const customerHref = (path: string, customer: Customer) => `${path}?businessPackId=${encodeURIComponent(customer.businessPackId || businessPackId)}&customerId=${encodeURIComponent(customer.id)}`;

  return <section className="operations-overview" aria-labelledby="operations-overview-title">
    <header className="operations-overview-header">
      <div>
        <p className="eyebrow">企业经营工作台</p>
        <h1 id="operations-overview-title">今天先干哪个客户</h1>
        <p>{enterpriseName} · 先看今日作战，再进入已有客户闭环执行。</p>
      </div>
      <a className="secondary-action manual-customer-entry" href="/customers/new">手工录入客户</a>
    </header>

    <TodayBattleBoard initial={todayBattle} />

    <div className="operations-secondary-grid">
      <section className="operations-activity" aria-labelledby="operations-activity-title">
        <div className="operations-section-heading"><div><small>最近经营进展</small><h2 id="operations-activity-title">正式跟进记录</h2></div></div>
        {activity.length ? <ol>
          {activity.map(record => {
            const customer = customerById.get(record.customerId);
            return <li key={record.id}>
              <time>{readableDate(record.createdAt)}</time>
              <div><strong>{customer?.name || "客户"}</strong><p>{visibleAction(record.actionTaken) || record.originalCommunication || "已完成一次正式跟进"}</p><small>下一步：{record.nextAction || "待确认"}</small></div>
            </li>;
          })}
        </ol> : <p className="empty-hint">还没有正式跟进记录。进入客户后记录第一项经营进展。</p>}
      </section>

      <aside className="operations-shortcuts" aria-labelledby="operations-shortcuts-title">
        <div className="operations-section-heading"><div><small>快捷入口</small><h2 id="operations-shortcuts-title">继续当前工作</h2></div></div>
        <div>
          {primary ? <>
            <a href={customerHref("/wecom-sidebar/action-log", primary)}><strong>记录跟进</strong><span>{primary.name}</span></a>
            <a href={customerHref("/wecom-sidebar/arsenal", primary)}><strong>查找武器</strong><span>结合当前阶段使用</span></a>
          </> : null}
          <a href="/customers/new"><strong>手工录入客户</strong><span>展会、电话、转介绍等线索补录</span></a>
        </div>
      </aside>
    </div>
  </section>;
}
