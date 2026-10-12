"use client";
import { useCallback, useEffect, useState } from "react";

export type KnowledgeAsset = {
  id: string;
  name: string;
  category: string;
  type: string;
  lifecycle: string;
  fileSizeBytes: number;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  content: string;
  preview: string;
  source: string;
  confirmedBy: string;
  confirmedAt: string;
  status: "ACTIVE" | "PENDING_CONFIRMATION" | "DISABLED" | string;
};

export type KnowledgeAssetData = {
  items: KnowledgeAsset[];
  summary: { knowledgeCount: number; sourceCount: number; updatedAt: string | null };
  categoryCounts: Record<string, number>;
};

const emptyData: KnowledgeAssetData = {
  items: [],
  summary: { knowledgeCount: 0, sourceCount: 0, updatedAt: null },
  categoryCounts: {}
};

export function useKnowledgeAssets() {
  const [data, setData] = useState<KnowledgeAssetData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    setLoading(current => current && data.items.length === 0);
    setError("");
    try {
      const response = await fetch("/api/admin/knowledge", { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "企业知识库资料读取失败");
      setData({ ...emptyData, ...result });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "企业知识库资料读取失败");
    } finally {
      setLoading(false);
    }
  }, [data.items.length]);

  useEffect(() => { void reload(); }, [reload]);
  return { data, loading, error, reload };
}
