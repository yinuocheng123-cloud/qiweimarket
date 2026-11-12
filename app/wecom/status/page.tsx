const messages: Record<string, { title: string; detail: string }> = {
  ADMIN_REQUIRED: { title: "需要本企业管理员", detail: "开通检查仅供本企业已确认的管理员查看；请使用对应管理员身份进入。" },
  AUTHORIZED: { title: "企业授权已完成", detail: "请从企业微信工作台或聊天工具栏打开 MarketClaw。" },
  AUTHORIZED_EXISTING_TENANT: { title: "已有企业连接成功", detail: "企业微信已经连接到预先选择的 MarketClaw 企业，可返回企业微信连接页查看绑定结果。" },
  INSTALL_ACCEPTED: { title: "企业授权已提交", detail: "MarketClaw 正在处理企业微信授权指令，完成后请从工作台或聊天工具栏打开。" },
  INVALID_INSTALL: { title: "授权请求已失效", detail: "请从开通页重新发起授权请求；无需删除或重装应用。" },
  INSTALL_FAILED: { title: "企业授权未完成", detail: "请返回开通页核验授权状态；已安装应用无需重装。" },
  REAUTHORIZE_REQUIRED: { title: "需要重新授权", detail: "本次临时授权码无法安全继续使用。请由企业管理员重新进入“安装测试”扫码，或重新发起网页安装以取得新的授权码。" },
  CORPID_CONFLICT: { title: "企业微信已绑定其他企业", detail: "系统未自动改绑。请由平台负责人核对现有绑定后再处理。" },
  BINDING_STATE_EXPIRED: { title: "企业连接请求已过期", detail: "请由本企业管理员重新登录后发起连接。" },
  INVALID_BINDING_STATE: { title: "企业连接请求无效", detail: "系统未执行绑定。请由本企业管理员从目标企业重新发起连接。" },
  INVALID_OAUTH: { title: "登录请求已失效", detail: "请从企业微信重新打开 MarketClaw。" },
  UNAUTHORIZED_ENTERPRISE: { title: "企业尚未授权", detail: "请由企业管理员先完成 MarketClaw 授权。" },
  UNBOUND_EMPLOYEE: { title: "员工尚未开通", detail: "当前企微员工尚未绑定到本企业，或不在应用可见的客户联系成员范围内。请联系本企业 MarketClaw 管理员完成成员绑定或开通权限。" },
  SESSION_COOKIE_MISSING: { title: "企业微信登录状态未保存", detail: "当前企业和成员已完成验证，但登录状态未能在企业微信中保存。请联系 MarketClaw 管理员处理。" },
  SESSION_IDENTITY_REJECTED: { title: "企业微信登录身份未生效", detail: "登录返回后，账号或企业权限校验未通过。系统未授予访问权限，请联系 MarketClaw 管理员处理。" },
  OAUTH_FAILED: { title: "企业微信登录失败", detail: "请重新打开应用；若持续失败，请联系 MarketClaw 管理员。" }
};

export default async function WecomStatusPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code = "OAUTH_FAILED" } = await searchParams;
  const message = messages[code] || messages.OAUTH_FAILED;
  return <main className="shell tenant-entry-form-shell"><section className="hero compact-hero"><p className="eyebrow">MarketClaw 企业微信</p><h1>{message.title}</h1><p>{message.detail}</p>{["AUTHORIZED", "AUTHORIZED_EXISTING_TENANT"].includes(code) ? <a className="primary-action" href="/wecom?target=setup">在企业微信中查看开通检查</a> : <a href="/wecom/connect">返回企业开通</a>}</section></main>;
}
