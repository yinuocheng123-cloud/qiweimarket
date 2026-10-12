export function isSameOriginRequest(request: Request) {
  const rawOrigin = request.headers.get("origin");
  const rawHost = request.headers.get("host");
  if (!rawOrigin || !rawHost) return false;
  try {
    const origin = new URL(rawOrigin);
    const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
    const requestProtocol = forwardedProtocol || new URL(request.url).protocol.slice(0, -1).toLowerCase();
    return origin.host.toLowerCase() === rawHost.toLowerCase() && origin.protocol === `${requestProtocol}:`;
  } catch {
    return false;
  }
}
