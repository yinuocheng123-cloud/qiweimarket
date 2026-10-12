"use client";

import { useCallback, useEffect, useState } from "react";
import type { CustomerProfileResponse } from "./types";

export function useCustomerProfile(customerId: string) {
  const [data, setData] = useState<CustomerProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    if (!customerId) return;
    setLoading(true);
    setError("");
    const response = await fetch(`/api/customers/${encodeURIComponent(customerId)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000)
    }).catch(() => null);
    const result = await response?.json().catch(() => null);
    if (!response?.ok || !result?.customer) {
      setError(result?.error || "客户档案加载失败，请稍后重试。");
      setLoading(false);
      return null;
    }
    setData(result);
    setLoading(false);
    return result as CustomerProfileResponse;
  }, [customerId]);

  useEffect(() => { void reload(); }, [reload]);

  return { data, setData, loading, error, reload };
}
