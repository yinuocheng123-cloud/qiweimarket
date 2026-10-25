export type AiPricingTier = {
  maximumInputTokens: number;
  inputPricePer1M: number;
  outputPricePer1M: number;
};

export type AiPricing = {
  provider: string;
  model: string;
  currency: "CNY";
  effectiveFrom: string;
  verifiedAt: string;
  source: string;
  tiers: AiPricingTier[];
};

// Server-side, replaceable pricing snapshot. Prices are CNY per million text tokens.
// Verified against the provider's official pricing page on 2026-09-27.
const PRICING: AiPricing[] = [{
  provider: "volcengine-ark",
  model: "doubao-seed-2-0-lite-260215",
  currency: "CNY",
  effectiveFrom: "2026-09-27T00:00:00.000Z",
  verifiedAt: "2026-09-27",
  source: "https://www.volcengine.com/docs/84458/1585097",
  tiers: [
    { maximumInputTokens: 32_000, inputPricePer1M: 0.6, outputPricePer1M: 3.6 },
    { maximumInputTokens: 128_000, inputPricePer1M: 0.9, outputPricePer1M: 5.4 },
    { maximumInputTokens: 256_000, inputPricePer1M: 1.8, outputPricePer1M: 10.8 }
  ]
}, {
  provider: "volcengine-ark",
  model: "doubao-seed-2-0-lite-260428",
  currency: "CNY",
  effectiveFrom: "2026-10-24T00:00:00.000Z",
  verifiedAt: "2026-10-24",
  source: "https://console.volcengine.com/ark/region:cn-beijing/model/detail?Id=doubao-seed-2-0-lite",
  tiers: [
    { maximumInputTokens: 32_000, inputPricePer1M: 0.6, outputPricePer1M: 3.6 },
    { maximumInputTokens: 128_000, inputPricePer1M: 0.9, outputPricePer1M: 5.4 },
    { maximumInputTokens: 256_000, inputPricePer1M: 1.8, outputPricePer1M: 10.8 }
  ]
}];

export function configuredAiPricing(provider: string, model: string) {
  return PRICING.find(item => item.provider === provider && item.model === model);
}

export function calculateAiCost(provider: string, model: string, inputTokens?: number, outputTokens?: number) {
  if (!Number.isInteger(inputTokens) || !Number.isInteger(outputTokens) || inputTokens! < 0 || outputTokens! < 0) return null;
  const pricing = configuredAiPricing(provider, model);
  if (!pricing) return null;
  const tier = pricing.tiers.find(item => inputTokens! <= item.maximumInputTokens);
  if (!tier) return null;
  const estimatedCost = (inputTokens! * tier.inputPricePer1M + outputTokens! * tier.outputPricePer1M) / 1_000_000;
  return {
    estimatedCost: estimatedCost.toFixed(8),
    currency: pricing.currency,
    inputUnitPricePer1M: tier.inputPricePer1M.toFixed(6),
    outputUnitPricePer1M: tier.outputPricePer1M.toFixed(6),
    pricingEffectiveFrom: new Date(pricing.effectiveFrom)
  };
}
