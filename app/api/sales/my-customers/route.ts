import { GET as listCustomers } from "@/app/api/customers/route";

export const dynamic = "force-dynamic";

// 固定只读入口：只列出当前登录成员自己负责的客户。
// 调用方传入的 scope、ownerUserId、enterpriseId 等参数一律丢弃，只保留页码；
// 企业、负责人和启用业务包的限制由原有客户列表接口按已校验的登录身份决定。
export function GET(request: Request) {
  const requestedPage = new URL(request.url).searchParams.get("page") ?? "";
  const page = /^\d{1,6}$/.test(requestedPage) ? requestedPage : "1";
  return listCustomers(new Request(new URL(`/api/customers?scope=mine&page=${page}`, request.url)));
}
