import { randomUUID } from "node:crypto";
import { after, NextResponse } from "next/server";
import { verifyWecomCallbackPost, verifyWecomCallbackUrl } from "@/lib/wecom/callback-service-adapter";
import { handleWecomInstruction, logWecomAuthorizationFailure, wecomInstructionType } from "@/lib/wecom/authorization-service";
import { captureDataZoneNotification } from "@/lib/wecom/datazone-notification";
import { acceptWecomAuthorizationNotification, processWecomAuthorizationNotifications } from "@/lib/wecom/authorization-notifications";
import { logWecomCallbackVerificationFailure, logWecomCallbackVerificationSuccess } from "@/lib/wecom/callback-observability";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const startedAt = performance.now();
  const result = verifyWecomCallbackUrl(new URL(request.url).searchParams, "data");
  if (!result.ok) {
    const correlationId = logWecomCallbackVerificationFailure({ route: "events", status: result.status, httpStatus: result.httpStatus, elapsedMs: performance.now() - startedAt });
    return NextResponse.json({ status: result.status }, { status: result.httpStatus, headers: { "X-Correlation-ID": correlationId, "Cache-Control": "no-store" } });
  }
  const correlationId = logWecomCallbackVerificationSuccess("events", performance.now() - startedAt);
  return new NextResponse(result.echo, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Correlation-ID": correlationId } });
}

export async function POST(request: Request) {
  const result = await verifyWecomCallbackPost(request, "data");
  if (!result.ok) return NextResponse.json({ status: result.status }, { status: result.httpStatus });
  try {
    if (result.eventType === "program_notify") {
      // A signed notification still needs the current suite's active enterprise
      // grant. Unknown/cancelled tenants must not be acknowledged as captured.
      if (!await captureDataZoneNotification(result.message)) {
        return NextResponse.json({ status: "INVALID_RECEIVER" }, { status: 403 });
      }
    } else if (wecomInstructionType(result.message) === "create_auth") {
      await acceptWecomAuthorizationNotification(result.message);
      try {
        after(async () => {
          try {
            await processWecomAuthorizationNotifications({ limit: 1 });
          } catch (error) {
            logWecomAuthorizationFailure({ correlationId: randomUUID(), route: "events", operation: "resume_notification", instructionType: "create_auth", error });
          }
        });
      } catch (error) {
        logWecomAuthorizationFailure({ correlationId: randomUUID(), route: "events", operation: "schedule_notification", instructionType: "create_auth", error });
      }
    } else {
      await handleWecomInstruction(result.message);
    }
  } catch (error) {
    logWecomAuthorizationFailure({ correlationId: randomUUID(), route: "events", operation: "handle_instruction", instructionType: wecomInstructionType(result.message), error });
    return NextResponse.json({ status: "WECOM_INSTRUCTION_FAILED" }, { status: 503 });
  }
  return new NextResponse(result.response, {
    status: result.httpStatus,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
  });
}

