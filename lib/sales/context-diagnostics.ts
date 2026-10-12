import { createHash } from "node:crypto";

// Explicitly enabled only in an approved acceptance environment. Never log source IDs,
// display names, request bodies, provider responses, credentials or communication text.
export function recordVerifiedCustomerContext(
  actor: { enterpriseId: string; userId: string },
  action: "resolve" | "create",
  context: { status: string; externalUserId: string; customerId: string }
) {
  if (process.env.MARKETCLAW_WECOM_CONTEXT_DIAGNOSTICS !== "true") return;
  if (!["MATCHED", "NEW_CUSTOMER"].includes(context.status)) return;
  const reference = (kind: string, value: string) => createHash("sha256").update(JSON.stringify([kind, actor.enterpriseId, value])).digest("hex").slice(0, 16);
  console.info(JSON.stringify({
    event: "wecom_customer_context_verified", at: new Date().toISOString(), action, status: context.status,
    tenantRef: reference("tenant", actor.enterpriseId), memberRef: reference("member", actor.userId),
    externalRef: reference("external", context.externalUserId),
    customerRef: context.customerId ? reference("customer", context.customerId) : null
  }));
}
