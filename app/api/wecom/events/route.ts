import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { verifyWecomCallbackPost, verifyWecomCallbackUrl } from "@/lib/wecom/callback-service-adapter";
import { handleWecomInstruction, logWecomAuthorizationFailure, wecomInstructionType } from "@/lib/wecom/authorization-service";
import { captureDataZoneNotification } from "@/lib/wecom/datazone-notification";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const result = verifyWecomCallbackUrl(new URL(request.url).searchParams);
  if (!result.ok) return NextResponse.json({ status: result.status }, { status: result.httpStatus });
  return new NextResponse(result.echo, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const result = await verifyWecomCallbackPost(request);
  if (!result.ok) return NextResponse.json({ status: result.status }, { status: result.httpStatus });
  try {
    const captured = await captureDataZoneNotification(result.message);
    if (!captured) await handleWecomInstruction(result.message);
  } catch (error) {
    logWecomAuthorizationFailure({ correlationId: randomUUID(), route: "events", operation: "handle_instruction", instructionType: wecomInstructionType(result.message), error });
    return NextResponse.json({ status: "WECOM_INSTRUCTION_FAILED" }, { status: 503 });
  }
  return new NextResponse(result.response, {
    status: result.httpStatus,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
  });
}
