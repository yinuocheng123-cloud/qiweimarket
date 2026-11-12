export default function WecomConnectPage() {
  return <main className="shell auth-shell"><section className="auth-card">
    <p className="eyebrow">MarketClaw 企业开通</p><h1>企业管理员扫码开通</h1>
    <p>使用企业微信管理员身份完成官方授权，系统自动识别企业、创建或复用企业空间，并检查智能回复所需配置。</p>
    <div className="auth-actions"><a className="primary-action" href="/api/wecom/install">前往企业微信扫码授权</a></div>
    <p>已安装 MarketClaw 的企业无需重复安装，请从企业微信打开配置检查。</p>
    <div className="auth-actions"><a className="secondary-action" href="/wecom?target=setup">已安装，查看开通检查</a></div>
    <p>员工从聊天工具栏读取当前客户的授权消息，获取三档有依据回复；员工确认发送。</p>
  </section></main>;
}
