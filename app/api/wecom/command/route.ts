import { randomUUID } from "node:crypto";
import { after, NextResponse } from "next/server";
import { verifyWecomCallbackPost, verifyWecomCallbackUrl } from "@/lib/wecom/callback-service-adapter";
import { handleWecomInstruction, logWecomAuthorizationFailure, wecomInstructionType } from "@/lib/wecom/authorization-service";
import { acceptWecomAuthorizationNotification, processWecomAuthorizationNotifications } from "@/lib/wecom/authorization-notifications";
import { logWecomCallbackVerificationFailure, logWecomCallbackVerificationSuccess } from "@/lib/wecom/callback-observability";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const startedAt = performance.now();
  const result = verifyWecomCallbackUrl(new URL(request.url).searchParams);
  if (!result.ok) {
    const correlationId = logWecomCallbackVerificationFailure({ status: result.status, httpStatus: result.httpStatus, elapsedMs: performance.now() - startedAt });
    return NextResponse.json({ status: result.status }, { status: result.httpStatus, headers: { "X-Correlation-ID": correlationId, "Cache-Control": "no-store" } });
  }
  const correlationId = logWecomCallbackVerificationSuccess("command", performance.now() - startedAt);
  return new NextResponse(result.echo, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Correlation-ID": correlationId } });
}

export async function POST(request: Request) {
  const result = await verifyWecomCallbackPost(request, { command: true });
  if (!result.ok) return NextResponse.json({ status: result.status }, { status: result.httpStatus });
  try {
    if (wecomInstructionType(result.message) === "create_auth") {
      // Acknowledgement means the verified notification is committed, not that provisioning is finished.
      await acceptWecomAuthorizationNotification(result.message);
      try {
        after(async () => {
          try {
            await processWecomAuthorizationNotifications({ limit: 1 });
          } catch (error) {
            logWecomAuthorizationFailure({ correlationId: randomUUID(), route: "command", operation: "resume_notification", instructionType: "create_auth", error });
          }
        });
      } catch (error) {
        // The startup recovery pass also reads committed receipts if this wake-up is unavailable.
        logWecomAuthorizationFailure({ correlationId: randomUUID(), route: "command", operation: "schedule_notification", instructionType: "create_auth", error });
      }
    } else {
      await handleWecomInstruction(result.message);
    }
  } catch (error) {
    logWecomAuthorizationFailure({ correlationId: randomUUID(), route: "command", operation: "handle_instruction", instructionType: wecomInstructionType(result.message), error });
    return NextResponse.json({ status: "WECOM_INSTRUCTION_FAILED" }, { status: 503 });
  }
  return new NextResponse(result.response, {
    status: result.httpStatus,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
  });
}

