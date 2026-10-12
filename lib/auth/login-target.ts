// Navigation only. Server-side identity and tenant authorization remain authoritative.
export function loginTarget(role: string, requested: string | null) {
  if (role === "platform_admin") return "/platform";
  if (role !== "admin" && role !== "sales") return "/login";
  const fallback = role === "admin" ? "/admin" : "/";
  if (!requested?.startsWith("/") || requested.startsWith("//") || /[\\\u0000-\u0020]/.test(requested)) return fallback;
  let target: URL;
  try { target = new URL(requested, "https://entry.invalid"); } catch { return fallback; }
  if (target.origin !== "https://entry.invalid") return fallback;
  const pathname = target.pathname;
  const workspace = pathname === "/" || pathname.startsWith("/wecom-sidebar/") || pathname === "/customers/new";
  const admin = role === "admin" && (pathname === "/admin" || pathname.startsWith("/admin/"));
  return workspace || admin ? `${pathname}${target.search}${target.hash}` : fallback;
}
