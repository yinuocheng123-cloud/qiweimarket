import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { requireConversation } from "@/lib/conversation-center";
import { salesError } from "@/lib/sales/api-error";

export const dynamic = "force-dynamic";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const identity = await requireApplicationIdentity();
    const { id } = await context.params;
    const conversation = await requireConversation(identity, id);
    return NextResponse.json({ conversation }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return salesError(error); }
}
