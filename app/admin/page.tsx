"use client";
import Link from "next/link";
import { PageHeading, packStatus, useAdmin } from "@/components/admin/admin-shell";
export default function AdminOverview() {
  const { data } = useAdmin();
  const admins = data.members.filter(member => member.role === "admin").length;
  return <>
    <PageHeading title="企业管理工作台" description="先维护企业经营基础，再处理成员、知识和连接配置。" />
    <section className="admin-management-lead" aria-labelledby="management-enterprise-title">
      <div className="admin-management-lead-copy"><span className="admin-eyebrow">当前企业</span><h2 id="management-enterprise-title">{data.enterprise.name}</h2><p>经营配置决定销售如何推进客户；知识、成员和企微入口负责支撑日常使用。</p><Link className="admin-button-link primary" href="/admin/materials">进入企业经营配置</Link></div>
      <dl className="admin-management-status" aria-label="企业管理状态">
        <div><dt>BusinessPack</dt><dd>{packStatus(data.businessPack)}</dd><small>{data.businessPack?.name || "尚未选择行业模板"}</small></div>
        <div><dt>企业成员</dt><dd>{data.members.length} 人</dd><small>管理员 {admins} · 销售 {data.members.length - admins}</small></div>
        <div><dt>企业知识</dt><dd>{data.knowledgeSummary.count} 份</dd><small>{data.knowledgeSummary.updatedAt ? `更新于 ${new Date(data.knowledgeSummary.updatedAt).toLocaleDateString("zh-CN")}` : "暂无上传记录"}</small></div>
        <div><dt>AI 服务</dt><dd>{data.aiStatus ? data.aiStatus.healthy ? "正常" : "异常" : "待确认"}</dd><small>{data.aiStatus ? `检查于 ${new Date(data.aiStatus.checkedAt).toLocaleString("zh-CN")}` : "尚无状态信息"}</small></div>
      </dl>
    </section>
    <section className="admin-management-map" aria-labelledby="management-map-title">
      <div className="admin-section-heading"><div><span className="admin-eyebrow">日常管理</span><h2 id="management-map-title">按工作目的进入</h2><p className="admin-muted">常用事项集中在两组入口，减少在后台中来回寻找。</p></div></div>
      <div className="admin-management-group">
        <div className="admin-management-group-title"><span>01</span><div><strong>企业经营</strong><small>定义客户经营方式和企业知识</small></div></div>
        <div className="admin-management-links"><Link href="/admin/materials"><div><strong>企业经营配置</strong><span>客户分类、标签、推进阶段、沟通策略与销售武器</span></div><b>进入</b></Link><Link href="/admin/knowledge"><div><strong>企业知识库</strong><span>{data.knowledgeMvpEnabled ? "管理产品、工艺、案例和企业规则" : "当前企业知识库尚未启用"}</span></div><b>进入</b></Link></div>
      </div>
      <div className="admin-management-group">
        <div className="admin-management-group-title"><span>02</span><div><strong>配置管理</strong><small>维护组织成员和系统连接</small></div></div>
        <div className="admin-management-links"><Link href="/admin/members"><div><strong>企业成员</strong><span>管理管理员和销售账号</span></div><b>进入</b></Link><Link href="/admin/wecom-toolbar"><div><strong>企微入口配置</strong><span>查看四个聊天工具栏页面及配置说明</span></div><b>进入</b></Link><Link href="/admin/ai"><div><strong>AI 运营</strong><span>查看服务状态与调用情况</span></div><b>进入</b></Link></div>
      </div>
    </section>
    <section className="admin-quick-bar" aria-label="快捷操作"><span>快捷操作</span><Link href="/admin/knowledge/new">上传企业知识</Link><Link href="/admin/members#new-member">新增销售成员</Link><Link href="/">进入销售工作台</Link></section>
  </>;
}
