import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { readConversations } from "@/lib/conversation-center";
import { salesError } from "@/lib/sales/api-error";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const identity = await requireApplicationIdentity();
    const conversations = (await readConversations(identity)).filter(item => item.replyStatus === "WAITING_REPLY" || item.replyStatus === "OVERDUE");
    return NextResponse.json({ conversations, summary: { waiting: conversations.filter(item => item.replyStatus === "WAITING_REPLY").length, overdue: conversations.filter(item => item.replyStatus === "OVERDUE").length, highPriority: conversations.filter(item => item.highPriority).length } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return salesError(error); }
}
