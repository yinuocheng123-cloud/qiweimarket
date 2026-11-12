export const WECOM_OAUTH_ENTRIES = [
  { target: "reply", name: "智能回复", destinationPath: "/wecom-sidebar/reply" },
  { target: "advisor", name: "客户参谋", destinationPath: "/wecom-sidebar/advisor" },
  { target: "arsenal", name: "销售武器", destinationPath: "/wecom-sidebar/arsenal" },
  { target: "action-log", name: "跟进记录", destinationPath: "/wecom-sidebar/action-log" }
] as const;

export type WecomOAuthTarget = typeof WECOM_OAUTH_ENTRIES[number]["target"] | "setup";

export function normalizeWecomOAuthTarget(value: unknown): WecomOAuthTarget {
  if (value === "setup") return "setup";
  return WECOM_OAUTH_ENTRIES.some(entry => entry.target === value) ? value as WecomOAuthTarget : "reply";
}

export function wecomOAuthDestination(target: WecomOAuthTarget) {
  if (target === "setup") return "/admin/wecom-toolbar";
  return WECOM_OAUTH_ENTRIES.find(entry => entry.target === target)?.destinationPath ?? "/wecom-sidebar/reply";
}

export function wecomOAuthTargetForDestination(pathname: string): WecomOAuthTarget | null {
  return WECOM_OAUTH_ENTRIES.find(entry => entry.destinationPath === pathname)?.target ?? null;
}

export function wecomOAuthEntryPath(target: WecomOAuthTarget) {
  return `/wecom?target=${encodeURIComponent(target)}`;
}
