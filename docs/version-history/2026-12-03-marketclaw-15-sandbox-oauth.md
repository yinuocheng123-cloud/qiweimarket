# 客户沙盘的企微登录与手动选客

**版本记录** `MARKETCLAW_15_SANDBOX_OAUTH_20261203`，2026-12-03，北京时间。本地开发分支从首包提交 `3abcb0c62a6190ab42cefef7d9304019132e189e` 接续。网页版 GPT 已批准第二包本地方案及手动重选细节，分别为 `APPROVED_FOR_LOCAL_SANDBOX_OAUTH` 和 `APPROVED_RESELECT_DETAIL`。普通沙盘需要登录时使用 `customer-sandbox` 目标，返回后按原有流程识别企微当前客户。只有原链接含 `context=manual` 和非空 `customerId`，且员工会话缺失或已失效时，才使用固定的手动重选目标。本地实现、分项结果和独立复核见下文。

## 两个发现

1. **匿名直达沙盘进入密码登录页。** 在仅回环网络的 Next.js 应用中，普通桌面及带 `wxwork` 标识的浏览器访问沙盘均返回 307 到 `/login`。相同条件下参谋部、武器库、作战记录均先 307 到 `/wecom?target=…`，再到本地 OAuth 启动接口。基线 [OAuth 入口表](../../lib/wecom/oauth-entry.ts) 缺少客户沙盘。
2. **手选客户的会话失效后，返回目标丢失。** 在普通浏览器和合成企微浏览器中，匿名打开带客户 ID 的手选链接均跳到密码页，其本地返回参数含有客户 ID。用密码登录后，在隔离数据库撤销合成员工的会话版本，身份验证 API 由 200 变为 401。再打开原手选链接，应用跳到 `/wecom?target=advisor`，此时返回地址已无客户 ID。基线的固定重选页返回 404。[沙盘路由](../../app/wecom-sidebar/customer-sandbox/page.tsx) [共享页面](../../components/wecom-sales-page.tsx) [“我的客户”链接](../../components/customer-operations/my-customers.tsx)

## 验证条件

| 场景 | 已有本地证据 | 第二包验收要求 |
| --- | --- | --- |
| 未登录，普通沙盘入口 | 普通与合成企微浏览器均复现沙盘独有的 307 密码页。 | 两种浏览器均应进入固定的 `customer-sandbox` OAuth 目标，授权返回后继续普通沙盘的当前会话识别。 |
| 使用密码登录，有客户访问权 | 两家合成企业通过真实 `POST /api/auth/login` 建立会话，各自访问四入口的 8 次请求均为 200 并显示本企业客户。 | 保留有效本地会话和密码登录的现有行为，确认手选直接打开自己的客户。 |
| 使用密码登录，无目标企业客户访问权 | 四入口的跨企业 8 次请求均为 404，响应不含对方客户姓名。额外的合成企微手选验证为自有客户 2/2 返回 200、交叉访问 2/2 返回 404。 | 保留企业、客户和启用业务包的限制；换企业、失效身份及禁止读取的客户均需有明确结果。 |
| 没有可用密码，或没有有效企微授权 | 第一包未运行完整企微授权回调。 | 无密码员工按现有官方 OAuth 和员工绑定流程处理；缺企微授权、票据或身份的场景应停在现有失败处理。两者分别核验。 |
| 手选链接，会话缺失 | 两种浏览器标识均跳到 `/login`，本地返回参数含客户 ID。 | 手选且带非空 ID 时，使用经签名的固定目标 `customer-sandbox-reselect`；核对发送的 OAuth 参数及回调，客户 ID 只应出现在重新选择后的内部访问中。 |
| 手选链接，会话已撤销 | 调整合成员工 `authVersion` 后，身份 API 由 200 变 401。原手选链接跳到 `/wecom?target=advisor`，地址中无客户 ID。原固定重选页为 404。 | 保留失效判定。重新授权后复用“我的客户”手动选择，核查该页没有客户 SDK 或消息分析请求。 |
| 已登录，打开不带参数的普通沙盘 | 合成企微浏览器返回 200。 | 保留普通沙盘及其企微当前客户识别流程。`context=manual` 缺少非空客户 ID 时也使用普通授权目标。 |

已获批准的重选方案复用“我的客户”组件和既有 `/api/customers?scope=mine` 范围。OAuth 使用签名的固定目标，授权参数中不携带客户 ID、业务包 ID 或任意返回 URL。手选链接需要重新授权时，用户先在固定页选定有权查看的客户，再在有效会话内打开手动沙盘。已有有效会话的手选链接直接打开指定客户。源码参考 [原有 OAuth 回调](../../app/api/wecom/oauth/callback/route.ts) 和 [页面身份校验](../../lib/auth/workspace-page-identity.ts)。

## 候选和回滚

Fable 5.2 实现了普通沙盘及手动重新选客的两个固定授权去向。恢复手动选择时，用户进入受保护的 `/wecom-sidebar/customer-sandbox/reselect`。此页仅请求 `/api/sales/my-customers` 显示本人负责的客户。服务器固定企业、负责人和启用的业务包，来访者只能指定页码。固定接口独立于历史上的 `/api/customers/[id]`，已有客户编号仍可使用原查询路径。

候选构建 `kpy5PWuI9XqQvfbcn8nfv` 在无外部路由的本地环境接受实际 HTTP 和 Chromium 测试。两种浏览器标识下匿名四入口 8/8 进入各自的授权流程。两企业登录后自有客户 8/8 返回 200，跨企 8/8 返回 404。企微标识下有效手选 2/2 保留自家客户、2/2 拒绝跨企。匿名和确实已撤销的会话各测两种浏览器标识，4/4 到固定重选流程，两个本地跳转都不含原客户 ID。页面明确要求重新选择，不加载原生工作台、消息或分析。更改查询范围并指定同企业其他负责人依然只能获取自己的客户；另一销售独立登录可读取自己的对照客户。共用页头的管理接口对销售返回 403，仅含拒绝提示。[脱敏 HTTP 和浏览器证据](../acceptance/marketclaw-15-local-20261203/sandbox-oauth-http.txt)

本地完整 TypeScript 检查、仓库 lint、第三方应用隔离验收及 Next 构建均完成。首包的 22 个侧边栏 Chromium 回归在此候选再次全部通过。真实企微与腾讯服务未参与本次测试。

新编的四个入口测试套件在冻结的首包源码上运行 15 项，7 项重现缺少的行为。最终候选运行五个认证套件，20/20 通过，进程退出码 0。测试通过应用回调模块及合成提供方、数据库对象，核对六个固定签名目标，覆盖两个新增目标、固定返回路径、过期或篡改、Cookie 不匹配、撤销授权以及失效成员。复跑命令为 `node --test scripts/wecom-entry-recovery.test.js scripts/wecom-unified-entry.test.js scripts/wecom-real-entry-routing.test.js scripts/wecom-toolbar-configuration.test.js scripts/identity-entry.test.js`。

网页版 GPT 独立复核给出 `LOCAL_SANDBOX_OAUTH_ACCEPTED`，条件是最终定向回归全部通过。除 20/20 认证用例外，已登录 Chromium 从重选页实际点击本人客户，地址、档案和历史都对应同一人。触发聚焦并观察 5.5 秒，SDK、自动分析和第三方请求均为零。匿名从普通沙盘和重选页带授权返回标志进入，两种浏览器标识下 4/4 都停在登录状态提示页，没有重定向循环。最终完整日志 SHA256 为 `9a1d485be31a59643fbd39e171810df47c07b5b910018dee5376ed853b5b22c7`，相关验收行已随代码保存。

若手动打开已有客户时错误切到当前聊天、回调接受任意目的地址、发生跨企业信息披露，或原有入口失效，应在本地撤销第二包提交，回到首包 `3abcb0c`。预期改动限于入口、页面身份及本地验证。生产、真实凭证、数据库结构和正式权限不属于本包。

## Related Versions

- [1.5 首包](2026-12-03-marketclaw-15-first-local-package.md)提供两企业四入口 HTTP 对照和真实验收边界，第二包以该提交为起点。
- [关闭会话取消处理](2026-12-02-current-reply-abort.md)与[按需会话分析](2026-11-30-on-demand-conversation-engine.md)记录只有打开已授权的当前聊天才启动分析。手动重选客户必须保留此边界。
- [企微统一入口](2026-11-09-wecom-unified-entry-v1.md)记录了现有固定入口、配置展示与真实安装的区别。本包沿用原有官方回调、员工身份和受限目标。

## 阶段状态

```text
UNIQUE_GOAL=让有权访问的销售从企微打开客户沙盘，在正确的客户上下文中持续经营
DEVIATION_VALUE=0
DEVIATION_STATUS=WITHIN_SCOPE
REPOSITORY=yinuocheng123-cloud/qiweimarket
BRANCH=codex/marketclaw-15-lifecycle
BASELINE_COMMIT=3abcb0c62a6190ab42cefef7d9304019132e189e
MODIFIED_FILES=app/api/sales/my-customers/route.ts, app/wecom-sidebar/customer-sandbox/page.tsx, app/wecom-sidebar/customer-sandbox/reselect/page.tsx, components/customer-operations/my-customers.tsx, components/wecom-sales-page.tsx, docs/acceptance/marketclaw-15-local-20261203/sandbox-oauth-http.txt, docs/version-history/2026-12-03-marketclaw-15-sandbox-oauth.md, docs/version-history/INDEX.md, lib/auth/workspace-page-identity.ts, lib/wecom/oauth-entry.ts, proxy.ts, scripts/identity-entry.test.js, scripts/wecom-entry-recovery.test.js, scripts/wecom-real-entry-routing.test.js, scripts/wecom-toolbar-configuration.test.js, scripts/wecom-unified-entry.test.js
BUILD_STATUS=PASS
TEST_STATUS=PASS
REAL_WECOM_STATUS=BLOCKED
MOBILE_STATUS=NOT_TESTED
SECURITY_STATUS=PASS
PRODUCTION_CHANGE=NO
BLOCKER=真实授权测试企业、手机客户端与桌面企微的端到端验收待完成；首包记录的旧知识检索样例仍失败
GOAL_PROGRESS=普通沙盘及手选失效后的重选已通过本地认证和两租户验收
PROGRESS_DELTA=新目标签名回调、手选保留、重新选择及不携带旧客户标识均有本地复现和回归证据
NEXT_SINGLE_ACTION=在独立授权的企微测试企业验证手机和电脑的正常登录及手动重新选客
```

状态字段仅描述第二包在隔离环境得到的结果；安全项限于签名、授权撤销、企业与本人客户范围及手选隔离等已测路径。真实手机、桌面企微及腾讯授权均待授权测试环境验证。
