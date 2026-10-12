import type { AdvisorAnalysis } from "@/lib/types";
import type { SalesSceneTag } from "@/lib/arsenal-recommendation";

export type CustomerStageOption = {
  id: string;
  value: string;
  label: string;
  description: string;
  goal: string;
  enabled: boolean;
};

export type CustomerTagOption = {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
};

export type CustomerWeaponOption = {
  id: string;
  title: string;
  category: string;
  description: string;
  script: string;
  status: string;
  sourceAssetId: string | null;
  relatedStageId: string | null;
  audience: string;
  useScenario: string;
  nextAction: string;
  knowledgeReference: string;
  applicableStage: string;
  applicableStageCode: string;
  url: string;
  selectable: boolean;
  salesScenes: SalesSceneTag[];
};

export type CustomerWeaponRecommendation = CustomerWeaponOption & {
  recommendationReason: string;
  recommendationScore: number;
};

export type CustomerProfile = {
  id: string;
  businessPackId: string;
  name: string;
  contact: string;
  coreNeed: string;
  obstacle: string;
  stakeholderRead: string;
  lastCommunication: string;
  risk: string;
  opportunity: string;
  nextAction: string;
  nextFollowUpAt: string;
  lastFollowUpAt: string;
  legacyStage: string;
  currentStage: Pick<CustomerStageOption, "id" | "value" | "label" | "enabled"> | null;
  tags: CustomerTagOption[];
};

export type CustomerProfileResponse = {
  customer: CustomerProfile;
  options: {
    stages: CustomerStageOption[];
    tags: CustomerTagOption[];
    weapons: CustomerWeaponOption[];
  };
  recommendation: {
    scene: SalesSceneTag;
    judgment: string;
    informationSufficient: boolean;
    weapons: CustomerWeaponRecommendation[];
  };
  adviceFingerprint: string;
  ruleAdvice: CustomerActiveAdvice;
  latestExecution: {
    id: string;
    summary: string;
    actionTaken: string;
    nextAction: string;
    createdAt: string;
  } | null;
  adviceCycle: CustomerAdviceCycle | null;
};

export type CustomerActiveAdvice = {
  mode: "ai" | "rule";
  currentJudgment: string;
  priorityAction: string;
  reason: string;
  suggestedWording: string;
  nextAction: string;
  missingFields: string[];
  weapons: Array<{ id: string; title: string; recommendationReason: string }>;
  contextFingerprint: string;
  providerCallCount: 0 | 1;
  generatedAt: string;
  fallbackReason?: string;
};

export type CustomerAdviceCycle = {
  id: string;
  status: "adopted" | "completed";
  advice: CustomerActiveAdvice & {
    schemaVersion: "marketclaw.customer.advice_cycle.v1";
    source: "customer_active_advice";
    followUpAt: string;
    adoptedAt: string;
  };
  recordId: string | null;
  adoptedAt: string;
  resolvedAt: string;
};

export type ManualFollowupResult = {
  record: {
    id: string;
    customerId: string;
    operator: string;
    originalCommunication: string;
    analysis: AdvisorAnalysis;
    finalReply: string;
    arsenalIds: string[];
    actionTaken: string;
    nextAction: string;
    followUpAt: string;
    createdAt: string;
  };
  customer: {
    id: string;
    nextAction: string;
    nextFollowUpAt: string;
    lastFollowUpAt: string;
    currentStage: { id: string; value: string; label: string } | null;
  };
};
