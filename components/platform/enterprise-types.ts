import type { EnterpriseSourceType, EnterpriseStatus, EnterpriseType } from "@/lib/platform/enterprise-lifecycle-contract";

export type EnterpriseSummary = {
  id: string;
  name: string;
  createdAt: string;
  enterpriseType: EnterpriseType;
  enterpriseStatus: EnterpriseStatus;
  activatedAt: string;
  serviceDurationDays: number;
  expireAt: string;
  sourceType: EnterpriseSourceType;
  deletionRequestedAt: string | null;
  businessPackName: string | null;
  lastActiveAt: string | null;
  remainingDays: number;
  memberCount: number;
  activeAdministratorCount: number;
  wecomAuthorizationCount: number;
  websiteProvisionedAt: string | null;
};

export type EnterpriseCreateInput = {
  enterpriseName: string;
  enterpriseType: EnterpriseType;
  sourceType: EnterpriseSourceType;
  serviceDurationDays: number;
  administratorName: string;
  administratorEmail: string;
};

export type EnterpriseLifecycleRequest = {
  enterpriseId: string;
  action: "update_profile" | "disable" | "restore" | "archive" | "request_delete";
  enterpriseName?: string;
  enterpriseType?: EnterpriseType;
  sourceType?: EnterpriseSourceType;
  serviceDurationDays?: number;
};
