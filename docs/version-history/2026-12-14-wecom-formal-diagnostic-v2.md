# MarketClaw 第二版无落库企微授权诊断

日期为 2026-12-14，北京时间。作者为 Codex。独立候选分支为 `codex/marketclaw-wecom-formal-diagnostics-v2`，基线为生产 v1.4.41 的 `c82003a79d247e2bdf5bdafa3591206ed958cca1`。第一版候选 `beaf4c0598fb1783a159cab1d6500559d7c1f1ee` 保留供参考，本申请只涉及第二版候选。候选提交以本文件所在的 Git commit 为准。

## 修改范围

| 文件 | 用途 |
| --- | --- |
| `app/api/admin/wecom/connect/diagnostic/route.ts` | 独立同源 POST 诊断。复用平台管理员及代管会话的校验，查找当前租户内、当前 Suite 中唯一的既有有效或已取消授权；核对调用方提供的租户、Suite、Corp 三项 SHA-256 前 16 位指纹。请求指纹只用于比对，目标企业和实际接口身份来自服务端。 |
| `lib/wecom/provider-client.ts` | 在既有 Suite Token 缓存中记录命中、刷新、复用进行中的刷新。分开调用并观察 Suite Token 与预授权码，记录有效 HTTP 状态和有界数字 `errcode`。常规授权继续使用同一请求实现。 |
| `scripts/wecom-formal-diagnostic.test.js` | 双租户、逐跳回执、网络和本地异常、State 和零写入合成测试。 |
| `package.json` | 将新测试加入默认测试命令。依赖及锁文件照旧。 |
| 本记录及 `docs/version-history/INDEX.md` | 差异、测试、安全审查、回滚和审批稿。 |

常规正式授权 GET、回调、State 编解码、Schema、权限、成员和永久授权记录均保持生产基线行为。本次不包含迁移、部署工具或生产配置调整。独立诊断入口完成任何可执行步骤后由同一个 JSON 返回点退出。它的模块没有绑定意图、回调、授权入库或构造跳转的依赖。

## 逐跳证据和日志脱敏

每条事件使用 `step_name`、服务端随机 `request_id`、可信代管租户的 `tenant_fingerprint`、`http_status`、`tencent_errcode`、`elapsed_ms`、`token_cache_hit`、`token_source`、`result` 和 `sanitized_error_category`。本步骤未直接观察到的 HTTP 状态或错误码记为 `null`。已有缓存或复用并发刷新与本请求发起刷新分别标记为 `cache`、`shared_refresh`、`refresh`。合法的上游数字错误码和限长的既定本地分类分别保留。请求没有自动重试，诊断网络调用设有超时并拒绝跟随重定向。

响应和日志共用同一允许字段清单，通过合成输入验证了密钥、令牌、授权码、永久凭据、Cookie、完整企业标识、消息、URL、错误正文和堆栈均不进入证据。预授权码仅作为调用成功的判断依据。上游 HTTP 4xx 或 5xx、腾讯业务错误、网络传输异常和本地异常归在各自阶段。

腾讯 `set_session_info` 会修改本次预授权会话的授权模式和适用应用范围。普通正式授权的 `auth_type=0` 用于正式授权。诊断入口始终将该阶段标为 `TENCENT_SETTER_REQUIRES_APPROVAL`，即使请求方额外传入参数也没有启用路径。成功和失败仅通过替换网络传输的自动化测试验证。以后的单次现网取证会复用必要的 Suite Token，获取一项短时预授权码；短时码会自然失效。现网调用需在审批范围内明确包含这项临时凭据签发。[腾讯授权会话配置文档](https://developer.work.weixin.qq.com/document/path/90602)

## State 安全审查

现有正式 State 由用途、时间戳、Base64URL 编码的 SuiteID、CorpID 和 18 字节随机 nonce，以及 HMAC-SHA256 签名组成。用 18 字节 SuiteID 和 32 字节 CorpID 的合成数据生成后，UTF-8 长度实际为 218 字节，也含字母数字以外的字符。腾讯网站授权文档的边界为 128 字节和字母数字字符。诊断只返回长度、字符集判断和签名绑定验证结果，状态值留在内存。

正式流程的 HMAC 校验、有效期、随机 nonce、同一 Cookie/回调 State 校验、存储 State 哈希的绑定意图、现有 Corp/Suite/租户比对和单次领取防重放均沿用原代码。诊断请求由同源 POST 校验防止跨站发起，它不创建 Cookie、回调凭据或可领取的绑定意图。后续最小修正可将正式 State 的版本、时间戳、nonce、CorpID 和完整签名改为紧凑的纯字母数字编码，在签名中继续绑定服务端配置的 Suite。保留现有 Cookie、绑定意图单次领取和旧格式过渡校验。需独立测试实际 CorpID 长度上限、合法编码、验签、越权、篡改及重放。[腾讯网站授权文档](https://developer.work.weixin.qq.com/document/path/90597)

## 测试和回滚

定向回归 70/70 通过，其中新版诊断 18 项，既有授权、租户绑定、代管、入口及工具栏回归 52 项。覆盖缓存命中、首次和临近到期刷新、模拟 setter 成败、预授权成败、腾讯 HTTP 与业务错误、网络与本地异常、两家原有租户、跨企业和跨源拒绝、日志脱敏、State 超长、无 OAuth 跳转和零数据库写入。保留了原有安全测试。候选新增路由和改动的 provider 客户端均通过 TypeScript 检查，零诊断。

使用 Node 合成两家企业及已签名会话的验证结果，实际运行 NextRequest 路由、既有代管身份校验、State 算法和 provider 客户端。数据库拦截器只开放精确的只读查询，其余接口记录并抛错；每例结束检查拦截计数和数据库快照。测试中的网络替身只允许指定腾讯接口，正式会话配置的成功及失败用独立替身，拒绝真实出网。

`DATABASE_WRITE_COUNT=0` · `BINDING_INTENT_CREATED=NO` · `TENANT_CREATED=NO` · `MEMBER_CHANGED=NO` · `OAUTH_REDIRECT=NO` · `CUSTOMER_DATA_CHANGED=NO` · `DATAZONE_CALLED=NO`

生产回滚申请以已观测的 v1.4.41、父提交和镜像 `sha256:4c3d6190b31aff14b4313e48cab7564461558ea063f7e4d85131de14b2f5a2d7` 为目标。切换前用现有流程确认该镜像仍为当前生产并保存本次回滚环境快照。若候选健康或隔离失败，沿用 MarketClaw 应用回退，只恢复应用镜像、运行配置和本项目活动指针，再核验健康、版本、镜像及两家授权指纹。App 回滚不需要恢复业务数据库或替换其他企业授权。回滚方案本轮只在本地核验，生产回退从未执行。

## 生产启用申请稿

```ini
PROJECT=MarketClaw
CANDIDATE_BRANCH=codex/marketclaw-wecom-formal-diagnostics-v2
APPROVED_VERSION=PENDING
APPROVED_COMMIT=PENDING_OWNER_APPROVAL
APPROVED_IMAGE_DIGEST=PENDING
PRODUCTION_DEPLOY_PERMISSION=NONE
REQUESTED_SCOPE=启用第二版诊断并仅对整木智库原租户发起一次明确的无落库 POST
SETTER_PERMISSION=NONE
PRODUCTION_CHANGE=NONE
```

发布需通过现有 PR、CI、Release Gate、Staging 和固定镜像核验。生产操作只使用 `POST /api/admin/wecom/connect/diagnostic`，以已有平台管理员代管整木智库，同源 JSON 请求中提供经独立核对的三项指纹。预授权走通且 State 仍超限时返回 422 JSON，逐跳结果仍可独立读取。一次采集后保存脱敏的响应和逐跳日志，通过同一 request ID 对照。State 兼容失败、上游失败或身份不符均停止。旧正式授权 GET 的成功分支会持久化绑定意图，不能用作诊断入口。正式会话上游结果仍需另行获准才能取得。

## 相关版本与实际读取

- 生产基线 v1.4.41、上一候选 beaf4c0 和两家只读证据决定本次父提交、无写入边界，以及真实上游错误仍待取证的状态。
- 生产基线内的 2026-11-01 正式授权记录明确了现有代管、State、回调和绑定意图之间的关系。诊断保留这些判断，独立于正式写入路径。
- 已查阅 2026-12-11 两轮 Admin UX 2.0 记录及 2026-12-07 DataZone 协议修复记录。它们提供需保护的冻结成果及未提交工作边界，不进入本次候选。
