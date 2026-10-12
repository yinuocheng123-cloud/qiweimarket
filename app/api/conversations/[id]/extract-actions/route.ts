import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { extractConversationActions } from "@/lib/conversation-center";
import { salesError } from "@/lib/sales/api-error";

export async function POST(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const identity = await requireApplicationIdentity();
    const { id } = await context.params;
    return NextResponse.json(await extractConversationActions(identity, id));
  } catch (error) { return salesError(error); }
}
