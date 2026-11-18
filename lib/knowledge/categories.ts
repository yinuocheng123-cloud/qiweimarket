export const KNOWLEDGE_CATEGORIES = [
  { value: "product", label: "产品知识" },
  { value: "craft", label: "工艺知识" },
  { value: "sales_material", label: "销售资料" },
  { value: "customer_case", label: "客户案例" },
  { value: "champion_playbook", label: "销冠实战话术" },
  { value: "faq", label: "FAQ / 异议处理" },
  { value: "enterprise_rule", label: "企业规则" },
  { value: "other", label: "其他" }
] as const;

export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number]["value"];

export function normalizeKnowledgeCategory(value: unknown): KnowledgeCategory {
  const candidate = String(value || "other");
  return KNOWLEDGE_CATEGORIES.some(category => category.value === candidate)
    ? candidate as KnowledgeCategory
    : "other";
}

export function knowledgeCategoryLabel(value: unknown) {
  const normalized = normalizeKnowledgeCategory(value);
  return KNOWLEDGE_CATEGORIES.find(category => category.value === normalized)?.label || "其他";
}
