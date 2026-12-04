export const WECOM_OAUTH_ENTRIES = [
  { target: "reply", name: "智能回复", destinationPath: "/wecom-sidebar/reply" },
  { target: "advisor", name: "客户参谋", destinationPath: "/wecom-sidebar/advisor" },
  { target: "arsenal", name: "销售武器", destinationPath: "/wecom-sidebar/arsenal" },
  { target: "action-log", name: "跟进记录", destinationPath: "/wecom-sidebar/action-log" },
  // Page entry only: the WeCom toolbar configuration still exposes just "reply".
  // The return path is this fixed constant; it never carries a customer or query.
  { target: "customer-sandbox", name: "客户沙盘", destinationPath: "/wecom-sidebar/customer-sandbox" },
  // Recovery only: a manually selected sandbox customer never survives OAuth, so a
  // missing or rejected session returns to this fixed page, where the member picks the
  // customer again. Same rule as above: a constant path, no customer and no query.
  { target: "customer-sandbox-reselect", name: "重新选择客户", destinationPath: "/wecom-sidebar/customer-sandbox/reselect" }
] as const;

export type WecomOAuthTarget = typeof WECOM_OAUTH_ENTRIES[number]["target"];
export type WecomOAuthDestinationPath = typeof WECOM_OAUTH_ENTRIES[number]["destinationPath"];

export function normalizeWecomOAuthTarget(value: unknown): WecomOAuthTarget {
  return WECOM_OAUTH_ENTRIES.some(entry => entry.target === value) ? value as WecomOAuthTarget : "reply";
}

export function wecomOAuthDestination(target: WecomOAuthTarget): WecomOAuthDestinationPath {
  return WECOM_OAUTH_ENTRIES.find(entry => entry.target === target)?.destinationPath ?? "/wecom-sidebar/reply";
}

export function wecomOAuthTargetForDestination(pathname: string): WecomOAuthTarget | null {
  return WECOM_OAUTH_ENTRIES.find(entry => entry.destinationPath === pathname)?.target ?? null;
}

export function wecomOAuthEntryPath(target: WecomOAuthTarget) {
  return `/wecom?target=${encodeURIComponent(target)}`;
}
