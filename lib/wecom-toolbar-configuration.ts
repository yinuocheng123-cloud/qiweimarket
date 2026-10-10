import { WECOM_OAUTH_ENTRIES, wecomOAuthEntryPath } from "@/lib/wecom/oauth-entry";

export type WecomToolbarConfigurationItem = {
  name: string;
  path: string;
  url: string;
};

export function normalizeAppOrigin(value: string) {
  const parsed = new URL(value.trim());
  if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error("APP_ORIGIN_INVALID");
  }
  return parsed.origin;
}

export function buildWecomToolbarConfiguration(appOrigin: string): WecomToolbarConfigurationItem[] {
  const origin = normalizeAppOrigin(appOrigin);
  return WECOM_OAUTH_ENTRIES.map(item => {
    const path = wecomOAuthEntryPath(item.target);
    return { name: item.name, path, url: new URL(path, origin).toString() };
  });
}

export function currentAppOrigin(environment: NodeJS.ProcessEnv = process.env) {
  const value = environment.APP_ORIGIN?.trim() || environment.WECOM_APP_ORIGIN?.trim();
  if (!value) throw new Error("APP_ORIGIN_MISSING");
  return normalizeAppOrigin(value);
}
