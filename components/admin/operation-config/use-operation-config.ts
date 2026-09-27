"use client";
import { useCallback, useEffect, useState } from "react";

export type CustomerCategoryItem = { id: string; name: string; description: string; focusPoints: string; enabled: boolean };
export type CustomerTagItem = { id: string; name: string; description: string; enabled: boolean };
export type SalesStageItem = {
  id: string; value: string; label: string; description: string; goal: string; recommendedActions: string; aiRules: string; sortOrder: number; enabled: boolean;
  code: string; name: string; customerStatusDescription: string; stageGoal: string; keyActions: string; completionCriteria: string;
  recommendedWeapons: Array<{ id: string; name: string }>;
  nextStage: null | { id: string; code: string; name: string };
};
export type SalesRuleItem = { id: string; ruleType: string; content: string; priority: number; enabled: boolean };
export type SalesAssetItem = {
  id: string; title: string; category: string; description: string; talkTrack: string; audience: string; useScenario: string;
  nextAction: string; knowledgeReference: string; status: string; relatedStageId: string | null; sourceLocked: boolean;
};
export type OperationTemplateItem = {
  id: string; name: string; industry: string; version: string;
  stages: Array<{ code: string; name: string; customerStatusDescription: string; stageGoal: string; keyActions: string; completionCriteria: string; nextStageCode: string | null }>;
  contents: { customerCategories: number; customerTags: number; salesStages: number; communicationRules: number; salesAssets: number };
};
export type OperationConfigData = {
  customerCategories: CustomerCategoryItem[];
  customerTags: CustomerTagItem[];
  salesStages: SalesStageItem[];
  communicationRules: SalesRuleItem[];
  salesAssets: SalesAssetItem[];
  availableTemplates: OperationTemplateItem[];
  templateStatus: {
    installed: null | { id: string; name: string; industry: string; version: string; initializedAt: string };
    canInitialize: boolean;
  };
  summary: {
    customerCategoryCount: number;
    customerTagCount: number;
    salesStageCount: number;
    communicationRuleCount: number;
    salesAssetCount: number;
  };
};

export function useOperationConfig() {
  const [data, setData] = useState<OperationConfigData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    const response = await fetch("/api/admin/operation-config", { cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "企业经营配置暂时无法加载，请重试。");
    setData(body); setError(""); setLoading(false);
  }, []);

  useEffect(() => { void reload().catch(reason => { setError(reason instanceof Error ? reason.message : "加载失败，请重试。"); setLoading(false); }); }, [reload]);

  async function mutate(method: "POST" | "PATCH", body: Record<string, unknown>) {
    const response = await fetch("/api/admin/operation-config", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "保存失败，请重试。");
    await reload();
    return result;
  }

  return { data, error, loading, reload, mutate };
}
