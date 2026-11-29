type WecomOAuthLogValue = string | number | boolean | null;

export async function wecomOAuthCorrelation(value: string) {
  if (!value) return "missing";
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(digest.slice(0, 8), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function logWecomOAuth(event: string, details: Record<string, WecomOAuthLogValue> = {}) {
  console.info(JSON.stringify({
    scope: "wecom_oauth",
    event,
    at: new Date().toISOString(),
    ...details
  }));
}

// Only classifications are logged: never provider messages, URLs, bodies or stacks.
export function wecomOAuthFailureDetails(error: unknown) {
  const value = error instanceof Error ? error as Error & { code?: unknown; operation?: unknown; request?: unknown } : null;
  const code = value?.code;
  const operation = value?.operation;
  const request = value?.request && typeof value.request === "object" ? value.request as Record<string, unknown> : {};
  const safeTime = (input: unknown) => typeof input === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(input) && Number.isFinite(Date.parse(input)) ? input : null;
  const httpStatus = request.httpStatus;
  const providerErrorCode = request.providerErrorCode;
  return {
    errorType: value && ["WecomProviderError", "WecomAuthorizationOperationError", "Error", "TypeError", "PrismaClientKnownRequestError"].includes(value.name) ? value.name : "UnknownError",
    errorCode: typeof code === "string" && /^(?:WECOM_-?\d{1,7}|HTTP_[1-5]\d{2}|P\d{4}|INVALID_RESPONSE|SUITE_TICKET_MISSING|SUITE_TICKET_EXPIRED|SUITE_TOKEN_MISSING|OAUTH_CODE_MISSING|EMPLOYEE_IDENTITY_INCOMPLETE)$/.test(code) ? code : "UNCLASSIFIED",
    operation: operation === "suite_access_token" || operation === "oauth_employee_identity" ? operation : "unknown",
    httpStatus: typeof httpStatus === "number" && Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599 ? httpStatus : null,
    providerErrorCode: typeof providerErrorCode === "number" && Number.isSafeInteger(providerErrorCode) && Math.abs(providerErrorCode) <= 9_999_999 ? providerErrorCode : null,
    requestStartedAt: safeTime(request.requestStartedAt),
    responseReceivedAt: safeTime(request.responseReceivedAt)
  };
}
