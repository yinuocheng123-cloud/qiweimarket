export type WecomToolbarConfigurationItem = {
  name: string;
  path: string;
  url: string;
};

const TOOLBAR_PAGES = [
  { name: "智能回复", path: "/wecom-sidebar/reply" },
  { name: "客户参谋", path: "/wecom-sidebar/advisor" },
  { name: "销售武器", path: "/wecom-sidebar/arsenal" },
  { name: "跟进记录", path: "/wecom-sidebar/action-log" }
] as const;

export function normalizeAppOrigin(value: string) {
  const parsed = new URL(value.trim());
  if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error("APP_ORIGIN_INVALID");
  }
  return parsed.origin;
}

export function buildWecomToolbarConfiguration(appOrigin: string): WecomToolbarConfigurationItem[] {
  const origin = normalizeAppOrigin(appOrigin);
  return TOOLBAR_PAGES.map(item => ({ ...item, url: new URL(item.path, origin).toString() }));
}

export function currentAppOrigin(environment: NodeJS.ProcessEnv = process.env) {
  const value = environment.APP_ORIGIN?.trim() || environment.WECOM_APP_ORIGIN?.trim();
  if (!value) throw new Error("APP_ORIGIN_MISSING");
  return normalizeAppOrigin(value);
}
