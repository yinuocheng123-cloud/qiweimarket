import { SalesFlowError } from "@/lib/sales/api-error";
export async function salesRequest(request: Request) {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) throw new SalesFlowError("INVALID_INPUT", 400, "请求格式无效");
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== (request.headers.get("host") || new URL(request.url).host)) throw new SalesFlowError("MEMBER_FORBIDDEN", 403, "请求来源无效");
  if (!request.body) throw new SalesFlowError("INVALID_INPUT", 400, "请求为空");
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength;
    if (size > 65536) { await reader.cancel(); throw new SalesFlowError("INVALID_INPUT", 413, "请求过大"); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { throw new SalesFlowError("INVALID_INPUT", 400, "请求格式无效"); }
}
