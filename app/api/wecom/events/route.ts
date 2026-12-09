import { randomUUID } from "node:crypto";
import { after, NextResponse } from "next/server";
import { verifyWecomCallbackPost, verifyWecomCallbackUrl } from "@/lib/wecom/callback-service-adapter";
import { handleWecomInstruction, logWecomAuthorizationFailure, wecomInstructionType } from "@/lib/wecom/authorization-service";
import { captureDataZoneNotification, parseDataZoneNotification } from "@/lib/wecom/datazone-notification";
import { acceptWecomAuthorizationNotification, processWecomAuthorizationNotifications } from "@/lib/wecom/authorization-notifications";
import { beginGate2Trace, logWecomCallbackVerificationFailure, logWecomCallbackVerificationSuccess } from "@/lib/wecom/callback-observability";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const startedAt = performance.now();
  const result = verifyWecomCallbackUrl(new URL(request.url).searchParams);
  if (!result.ok) {
    const correlationId = logWecomCallbackVerificationFailure({ route: "events", status: result.status, httpStatus: result.httpStatus, elapsedMs: performance.now() - startedAt });
    return NextResponse.json({ status: result.status }, { status: result.httpStatus, headers: { "X-Correlation-ID": correlationId, "Cache-Control": "no-store" } });
  }
  const correlationId = logWecomCallbackVerificationSuccess("events", performance.now() - startedAt);
  return new NextResponse(result.echo, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Correlation-ID": correlationId } });
}

export async function POST(request: Request) {
  const gate2 = beginGate2Trace();
  gate2.emit("WEBHOOK_RECEIVED", "UNVERIFIED", {at: gate2.started});
  const finish = <T extends Response>(response: T, errorCode?: string): T => {
    gate2.emit("WEBHOOK_HTTP_RESPONSE", response.status >= 400 ? "FAIL" : "RETURNED", {httpStatus: response.status, errorCode});
    return response;
  };
  const observe = (status: "INSERTED" | "DUPLICATE" | "ERROR") => {
    gate2.emit("DATABASE_INSERT_RESULT", status, {operation: "notification_insert",
      errorCode: status === "ERROR" ? "DATABASE_WRITE_FAILED" : undefined});
  };
  const result = await verifyWecomCallbackPost(request, "data").catch(error => {
    gate2.emit("WEBHOOK_RECEIVED", "FAIL", {errorCode: "CALLBACK_VERIFICATION_FAILED"});
    // No Response was returned: leave HTTP status unknown, preserve framework handling.
    gate2.emit("WEBHOOK_HTTP_RESPONSE", "ERROR", {errorCode: "CALLBACK_VERIFICATION_FAILED"});
    throw error;
  });
  if (!result.ok) {
    gate2.emit("WEBHOOK_RECEIVED", "FAIL", {errorCode: result.status});
    return finish(NextResponse.json({ status: result.status }, { status: result.httpStatus }), result.status);
  }
  const notification = parseDataZoneNotification(result.message);
  if (notification) {
    gate2.bind(notification.corpId, notification.notifyId);
    // Same receipt timestamp and request_id link the unverified ingress to this verified notification.
    gate2.emit("WEBHOOK_RECEIVED", "PASS", {at: gate2.started});
  }
  try {
    if (result.eventType === "program_notify") {
      // A signed notification still needs the current suite's active enterprise
      // grant. Unknown/cancelled tenants must not be acknowledged as captured.
      if (!await captureDataZoneNotification(result.message, observe)) {
        return finish(NextResponse.json({ status: "INVALID_RECEIVER" }, { status: 403 }), "INVALID_RECEIVER");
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
    return finish(NextResponse.json({ status: "WECOM_INSTRUCTION_FAILED" }, { status: 503 }), "WECOM_INSTRUCTION_FAILED");
  }
  return finish(new NextResponse(result.response, {
    status: result.httpStatus,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
  }));
}

