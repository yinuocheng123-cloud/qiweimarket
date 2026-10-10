# MarketClaw 企业开通 SOP

## 企业微信聊天工具栏配置

企业管理员登录 MarketClaw，打开 `https://market.zhengmu.cn/admin/wecom-toolbar`。复制对应链接，粘贴到企业微信聊天工具栏配置中。

| 功能名称 | 正式链接 |
| --- | --- |
| 智能回复 | `https://market.zhengmu.cn/wecom?target=reply` |
| 客户参谋 | `https://market.zhengmu.cn/wecom?target=advisor` |
| 销售武器 | `https://market.zhengmu.cn/wecom?target=arsenal` |
| 跟进记录 | `https://market.zhengmu.cn/wecom?target=action-log` |

实际配置步骤：

1. 使用企业管理员账号登录 MarketClaw，进入“企业微信连接”页面。
2. 确认页面显示当前企业的授权状态和 CorpID。
3. 在对应功能卡片上点击“复制链接”，确认页面提示“复制成功”。
4. 登录企业微信管理后台，进入对应应用的聊天工具栏配置。
5. 依次新建或编辑四个工具栏页面，名称与上表一致，并粘贴对应完整 URL。
6. 保存配置后，先由已开通的员工在真实企业微信客户聊天中打开“智能回复”。系统应完成企微 OAuth 自动登录并回到智能回复，不显示邮箱密码登录页。
7. 确认智能回复成功后，再依次打开客户参谋、销售武器、跟进记录；每个入口都应在 OAuth 后返回自己的功能页面。
8. 若显示“企业尚未授权”或“员工尚未开通”，由平台管理员核对 CorpID 是否连接到正确的 MarketClaw tenant，再由该企业管理员绑定员工或开通客户联系成员权限；不得按姓名、邮箱或浏览器参数猜测身份。

四个地址都是 OAuth 入口，不是业务页直链。OAuth 回调只接受企微正式返回的 CorpID 与 UserID；员工绑定、真实客户识别、tenant 隔离和现有页面权限继续由服务端校验。
