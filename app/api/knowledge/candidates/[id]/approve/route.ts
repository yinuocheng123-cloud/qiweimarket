import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { approveKnowledgeCandidate } from "@/lib/conversation-center";
import { salesError } from "@/lib/sales/api-error";
import { salesRequest } from "@/lib/sales/request";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try { const identity = await requireApplicationIdentity(); const { id } = await context.params; const body = await salesRequest(request); const source = await approveKnowledgeCandidate(identity, id, typeof body.content === "string" ? body.content : undefined); return NextResponse.json({ source }); }
  catch (error) { return salesError(error); }
}
