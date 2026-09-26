const messages: Record<string, { title: string; detail: string }> = {
  AUTHORIZED: { title: "企业授权已完成", detail: "请从企业微信工作台或聊天工具栏打开 MarketClaw。" },
  INSTALL_ACCEPTED: { title: "企业授权已提交", detail: "MarketClaw 正在处理企业微信授权指令，完成后请从工作台或聊天工具栏打开。" },
  INVALID_INSTALL: { title: "授权请求已失效", detail: "请重新发起企业授权安装。" },
  INSTALL_FAILED: { title: "企业授权未完成", detail: "请稍后重新安装；若持续失败，请联系 MarketClaw 管理员。" },
  REAUTHORIZE_REQUIRED: { title: "需要重新授权", detail: "本次临时授权码无法安全继续使用。请由企业管理员重新进入“安装测试”扫码，或重新发起网页安装以取得新的授权码。" },
  INVALID_OAUTH: { title: "登录请求已失效", detail: "请从企业微信重新打开 MarketClaw。" },
  UNAUTHORIZED_ENTERPRISE: { title: "企业尚未授权", detail: "请由企业管理员先完成 MarketClaw 授权。" },
  UNBOUND_EMPLOYEE: { title: "员工尚未开通", detail: "请联系本企业 MarketClaw 管理员绑定员工账号。" },
  SESSION_COOKIE_MISSING: { title: "企业微信登录状态未保存", detail: "当前企业和成员已完成验证，但登录状态未能在企业微信中保存。请联系 MarketClaw 管理员处理。" },
  OAUTH_FAILED: { title: "企业微信登录失败", detail: "请重新打开应用；若持续失败，请联系 MarketClaw 管理员。" }
};

export default async function WecomStatusPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code = "OAUTH_FAILED" } = await searchParams;
  const message = messages[code] || messages.OAUTH_FAILED;
  return <main className="shell tenant-entry-form-shell"><section className="hero compact-hero"><p className="eyebrow">MarketClaw 企业微信</p><h1>{message.title}</h1><p>{message.detail}</p></section></main>;
}
