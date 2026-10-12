import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { ingestConversation, readConversations } from "@/lib/conversation-center";
import { salesError } from "@/lib/sales/api-error";
import { salesRequest } from "@/lib/sales/request";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const identity = await requireApplicationIdentity();
    return NextResponse.json({ conversations: await readConversations(identity) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return salesError(error); }
}

export async function POST(request: Request) {
  try {
    const identity = await requireApplicationIdentity();
    return NextResponse.json(await ingestConversation(identity, await salesRequest(request)), { status: 201 });
  } catch (error) { return salesError(error); }
}
