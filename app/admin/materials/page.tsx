"use client";
import Link from "next/link";
import { useState } from "react";
import { PageHeading } from "@/components/admin/admin-shell";
import { ConfigState, SaveMessage } from "@/components/admin/operation-config/operation-page";
import { useOperationConfig } from "@/components/admin/operation-config/use-operation-config";

export default function OperationConfigHome() {
  const { data, error, loading, reload, mutate } = useOperationConfig();
  const [templateId, setTemplateId] = useState("whole_wood_v1");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function initializeTemplate() {
    setBusy(true); setMessage("");
    try {
      const result = await mutate("POST", { kind: "industry_template", templateId });
      setMessage(result.status === "already_initialized" ? "行业模板已初始化，无需重复执行。" : "整木行业模板已初始化。企业现在可以按实际经营方式继续修改。 ");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "行业模板初始化失败，请重试。");
    } finally { setBusy(false); }
  }
  const cards = data ? [
    { href: "/admin/materials/customers", title: "客户管理", description: "建立企业客户经营模型，维护客户分类与经营标签。", metrics: [`客户分类 ${data.summary.customerCategoryCount}`, `客户标签 ${data.summary.customerTagCount}`] },
    { href: "/admin/materials/stages", title: "客户推进阶段", description: "配置客户状态、推进动作、完成标准与推荐销售武器。", metrics: [`推进阶段 ${data.summary.salesStageCount}`] },
    { href: "/admin/materials/rules", title: "沟通策略", description: "沉淀销售沟通规则，统一价值表达与行动推进。", metrics: [`规则数量 ${data.summary.communicationRuleCount}`] },
    { href: "/admin/materials/arsenal", title: "销售武器库", description: "管理可直接用于销售场景的解决方案单元。", metrics: [`销售武器 ${data.summary.salesAssetCount}`] }
  ] : [];
  return <>
    <PageHeading title="企业经营配置" description="配置企业自己的客户经营方式、客户推进阶段和沟通策略，让AI销售助手根据企业业务逻辑生成更符合场景的建议。" />
    <ConfigState loading={loading} error={error} retry={() => void reload()} />
    {data ? <><section className="operation-template-picker" aria-labelledby="industry-template-heading">
      <div className="operation-template-copy">
        <span className="admin-badge">行业最佳实践</span>
        <h2 id="industry-template-heading">从行业模板开始，而不是从 0 配置</h2>
        <p>行业模板只提供最佳实践；初始化后会复制为本企业独立实例，可修改、停用或增加，不会反向影响行业模板。</p>
      </div>
      {data.templateStatus.installed ? <div className="operation-template-installed" role="status">
        <strong>已启用：{data.templateStatus.installed.name}</strong>
        <span>模板内容已复制到本企业，后续修改不会影响行业模板。</span>
      </div> : <div className="operation-template-action">
        <label>选择行业模板<select value={templateId} onChange={event => setTemplateId(event.target.value)}>{data.availableTemplates.map(template => <option key={template.id} value={template.id}>{template.industry} · {template.name}</option>)}</select></label>
        <button className="primary" disabled={busy || !data.templateStatus.canInitialize} onClick={() => void initializeTemplate()}>{busy ? "正在初始化…" : "初始化企业经营配置"}</button>
        {!data.templateStatus.canInitialize ? <small>当前企业已有经营配置，系统不会自动覆盖或混入模板。</small> : null}
      </div>}
      {data.availableTemplates[0] ? <ul className="operation-template-counts" aria-label="模板初始化内容">
        <li>{data.availableTemplates[0].contents.customerCategories} 个客户分类</li><li>{data.availableTemplates[0].contents.customerTags} 个客户标签</li><li>{data.availableTemplates[0].contents.salesStages} 个客户推进阶段</li><li>{data.availableTemplates[0].contents.communicationRules} 条沟通规则</li><li>{data.availableTemplates[0].contents.salesAssets} 个销售武器</li>
      </ul> : null}
    </section><SaveMessage value={message} /><div className="operation-card-grid">{cards.map(card => <Link key={card.href} className="operation-module-card" href={card.href}>
      <div><h2>{card.title}</h2><span aria-hidden="true">→</span></div>
      <p>{card.description}</p>
      <ul aria-label={`${card.title}配置数量`}>{card.metrics.map(metric => <li key={metric}>{metric}</li>)}</ul>
    </Link>)}</div></> : null}
  </>;
}
