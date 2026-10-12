import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { readTodayBattle } from "@/lib/today-battle";
import { salesError } from "@/lib/sales/api-error";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const identity = await requireApplicationIdentity();
    const result = await readTodayBattle(identity.enterpriseId);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    return salesError(error);
  }
}
