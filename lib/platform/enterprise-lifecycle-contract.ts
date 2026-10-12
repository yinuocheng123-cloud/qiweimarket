export const ENTERPRISE_TYPES = ["formal", "trial", "test", "internal"] as const;
export const ENTERPRISE_STATUSES = ["active", "disabled", "archived"] as const;
export const ENTERPRISE_SOURCE_TYPES = [
  "platform_created",
  "sales_entered",
  "channel_partner",
  "event_registration",
  "internal_test"
] as const;

export type EnterpriseType = (typeof ENTERPRISE_TYPES)[number];
export type EnterpriseStatus = (typeof ENTERPRISE_STATUSES)[number];
export type EnterpriseSourceType = (typeof ENTERPRISE_SOURCE_TYPES)[number];

export const ENTERPRISE_TYPE_LABELS: Record<EnterpriseType, string> = {
  formal: "正式企业",
  trial: "试用企业",
  test: "测试企业",
  internal: "内部企业"
};

export const ENTERPRISE_STATUS_LABELS: Record<EnterpriseStatus, string> = {
  active: "正常",
  disabled: "停用",
  archived: "归档"
};

export const ENTERPRISE_SOURCE_LABELS: Record<EnterpriseSourceType, string> = {
  platform_created: "平台创建",
  sales_entered: "销售录入",
  channel_partner: "渠道合作",
  event_registration: "活动注册",
  internal_test: "内部测试"
};

export const DEFAULT_ENTERPRISE_TYPE: EnterpriseType = "formal";
export const DEFAULT_ENTERPRISE_STATUS: EnterpriseStatus = "active";
export const DEFAULT_ENTERPRISE_SOURCE_TYPE: EnterpriseSourceType = "platform_created";
export const DEFAULT_SERVICE_DURATION_DAYS = 365;
export const MAX_SERVICE_DURATION_DAYS = 3650;

export function isEnterpriseType(value: unknown): value is EnterpriseType {
  return typeof value === "string" && ENTERPRISE_TYPES.includes(value as EnterpriseType);
}

export function isEnterpriseSourceType(value: unknown): value is EnterpriseSourceType {
  return typeof value === "string" && ENTERPRISE_SOURCE_TYPES.includes(value as EnterpriseSourceType);
}

export function isServiceDurationDays(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 1 && Number(value) <= MAX_SERVICE_DURATION_DAYS;
}

export function calculateEnterpriseExpireAt(activatedAt: Date, serviceDurationDays: number) {
  return new Date(activatedAt.getTime() + serviceDurationDays * 86_400_000);
}

export function enterpriseIsUsable(status: string): status is "active" {
  return status === DEFAULT_ENTERPRISE_STATUS;
}
