import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await requireApplicationIdentity();
    throw new SalesFlowError("SAFE_COPY_ONLY", 409, "当前仅支持安全复制，由销售核对后手动发送");
  } catch (error) { return salesError(error); }
}
