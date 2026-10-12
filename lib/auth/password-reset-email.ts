type ResetEmailEnvironment = {
  APP_ORIGIN?: string;
  WECOM_APP_ORIGIN?: string;
  MARKETCLAW_PASSWORD_RESET_RESEND_API_KEY?: string;
  MARKETCLAW_PASSWORD_RESET_FROM?: string;
};

function resetOrigin(environment: ResetEmailEnvironment) {
  const raw = environment.APP_ORIGIN?.trim() || environment.WECOM_APP_ORIGIN?.trim() || "";
  try {
    const origin = new URL(raw).origin;
    if (!/^https:\/\//.test(origin) && process.env.NODE_ENV === "production") return "";
    return origin;
  } catch {
    return "";
  }
}

export function passwordResetEmailConfiguration(environment: ResetEmailEnvironment = process.env as ResetEmailEnvironment) {
  const apiKey = environment.MARKETCLAW_PASSWORD_RESET_RESEND_API_KEY?.trim() || "";
  const from = environment.MARKETCLAW_PASSWORD_RESET_FROM?.trim() || "";
  const origin = resetOrigin(environment);
  return {
    configured: Boolean(apiKey && from.includes("@") && origin),
    apiKey,
    from,
    origin,
    provider: "resend" as const
  };
}

export async function sendPasswordResetEmail(input: { recipient: string; token: string }, environment: ResetEmailEnvironment = process.env as ResetEmailEnvironment) {
  const configuration = passwordResetEmailConfiguration(environment);
  if (!configuration.configured) throw new Error("PASSWORD_RESET_EMAIL_NOT_CONFIGURED");
  const resetUrl = `${configuration.origin}/account/reset-password#token=${encodeURIComponent(input.token)}`;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${configuration.apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: configuration.from,
      to: [input.recipient],
      subject: "重设 MarketClaw 登录密码",
      text: `请在 30 分钟内打开以下链接重设密码。若非本人操作，请忽略此邮件。\n\n${resetUrl}`,
      html: `<p>请在 30 分钟内打开以下链接重设密码。若非本人操作，请忽略此邮件。</p><p><a href="${resetUrl}">重设登录密码</a></p>`
    })
  });
  if (!response.ok) throw new Error("PASSWORD_RESET_EMAIL_DELIVERY_FAILED");
  return { delivered: true as const, provider: configuration.provider };
}
