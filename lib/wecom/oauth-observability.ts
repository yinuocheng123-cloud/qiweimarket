type WecomOAuthLogValue = string | number | boolean | null;

export async function wecomOAuthCorrelation(value: string) {
  if (!value) return "missing";
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(digest.slice(0, 8), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function logWecomOAuth(event: string, details: Record<string, WecomOAuthLogValue> = {}) {
  console.info(JSON.stringify({
    scope: "wecom_oauth",
    event,
    at: new Date().toISOString(),
    ...details
  }));
}
