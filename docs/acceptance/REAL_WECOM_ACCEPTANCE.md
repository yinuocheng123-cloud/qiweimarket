# MarketClaw：真实企微验收（约 5 分钟）

**当前不能开始：独立企微验收入口尚未建立。不要用现有生产入口验收本分支，不需要今晚扫码或改配置。**

| 开始前由执行者填写 | 当前值 |
| --- | --- |
| 已核实的独立入口 | BLOCKED，不能填 localhost 或生产地址 |
| 运行的 PR #58 提交 | 待独立入口建立后核对实际运行提交 |
| 身份 | 整木智库中已绑定 MarketClaw、且能联系 A/B 的同一成员 |
| 客户 | A=张宇；B=该成员可正常联系的另一真实客户 |
| 数据与企微配置 | 必须独立、已获准；不可复用生产数据库或伪造 active 授权 |

## 就绪后负责人只做这些操作

1. **打开 A 的聊天，再点唯一的 MarketClaw 入口。** 看见“当前客户：张宇”和“已自动识别当前企业微信客户”。若尚未建档，点击“建立客户档案”一次；不手动搜索客户。
2. **切到 B 的聊天，再打开 MarketClaw。** 确认显示 B，A 的沟通输入、历史和建议没有残留。
3. **回到 A 的聊天，再打开 MarketClaw。** 确认恢复 A，B 的内容没有残留。
4. **依次点智能回复、参谋部、武器库、跟进记录。** 四页保持 A，刷新或退出重进也不能变成 B。手工沟通输入只是降级能力，不是自动读聊天。
5. **把结果和大致操作时间发给执行者。** 名称可在截图中打码；不发送密码、授权码、完整链接查询参数或聊天正文。有失败就停，不反复扫码。

```text
REAL_CUSTOMER_A=PASS/FAIL
REAL_CUSTOMER_B=PASS/FAIL
A_B_A_CONTEXT_SWITCH=PASS/FAIL
FOUR_INTERNAL_TABS=PASS/FAIL
TENANT_ISOLATION=PENDING（执行者核对，不能由同企业A/B切换直接推定）
MOBILE_WECOM=PASS/FAIL
```

## 执行者核验，负责人不用开开发者工具

在**获准的独立环境**启用 `MARKETCLAW_WECOM_CONTEXT_DIAGNOSTICS=true`；默认关闭，今晚未改生产配置。仅在官方客户/成员验证成功后，服务端输出 `wecom_customer_context_verified`、时间、resolve/create、NEW_CUSTOMER/MATCHED，以及分企业散列的 tenantRef/memberRef/externalRef/customerRef。无原始客户/成员标识、姓名、正文、密码、token、永久码或请求体。测试完成关闭该诊断；按测试环境日志策略保留脱敏结果，不收集原始数据。

- 按操作时间核对 A→B→A 的 externalRef：A/B 必须不同，两次 A 相同；映射成功后两次 A 的 customerRef 相同，tenantRef/memberRef 一致。新客户 resolve 阶段 customerRef 为空，create 成功后才有值。
- 日志证明服务端收到并验证了该标识，**单独不能证明标识来自真实当前聊天**；须与手机实际操作/截图一起确认。名称相同不能代替标识证据。普通浏览器、模拟 SDK 或人工构造请求不得记 PASS_REAL。
- 两个真实租户的访问权限未实测时，租户隔离只沿用 PASS_LOCAL 并保留真实项 PENDING。PC 企业微信未实际操作时写 NOT_TESTED_REAL。
- 若 SDK 未取得标识、接口许可失效或绑定失败，记录具体错误码和时间；不要把手选后的客户算自动识别通过。

## 独立入口方案与执行边界

**今晚已可重复运行的本地开发环境**：复用隔离 PostgreSQL `127.0.0.1:55441/sales_p0`，Next 仅监听 `127.0.0.1:33447`；`AUTH_MODE=required`、随机本地密码与会话密钥、合成企业、模拟原生桥接。`npm run test:wecom-sales-p0:context` 自动启动和关闭浏览器/Next。它是本地测试，不是手机企微入口，也不能取得真实 external_userid。

**真实入口最小方案（准备完成，未执行）**：独立开发主机/服务、独立数据库和存储、固定本分支提交、独立可达 HTTPS 地址；按同一应用实际可信域和 OAuth/signature 范围核查合法入口。复用既有合法企业/成员身份必须通过专门获准的安全配置与数据流程，不能复制生产凭据或制造授权记录。若没有已经获准的测试域与合法凭据/绑定，须由负责人另行批准这些最小环境事项，执行者建立并验证后再发一个可用入口，负责人不参与配置排错。

核查依据：README 本地模式；`.env.example` 的 WECOM_APP_ORIGIN；签名路由只接受该 origin；OAuth 回调也返回该 origin。现有 shared-host compose 的候选连接生产共享数据库/存储；历史 localhost:33225 是生产暗端口隧道，**不符合本轮隔离边界**。CI 仅有检查、发布 gate 和正式镜像 workflow，没有 PR preview 自动部署。不得为此启用发布 workflow、修改生产代理/域名/ENV，或新增企微正式配置。

```text
ACCEPTANCE_ENTRY_PLAN=LOCAL_LOOPBACK_READY_REAL_HTTPS_ENTRY_BLOCKED
REQUIRES_PRODUCTION_CHANGE=false（选择独立开发环境，不复用生产候选）
REQUIRES_WECOM_CHANGE=true（新测试地址可能需可信域/入口配置；无现成可复用证据，禁止执行）
READY_TO_EXECUTE=false（真实入口）；本地自动化=true
```

## 发布前与回滚

- 真实验收通过前 PR #58 保持 Draft，不合并、不发镜像、不部署。
- GitHub 额度恢复及完整 release-gate、安全扫描通过是后续发布事项，本地通过不能替代。
- 本分支两项增量迁移只在隔离库验证；真实环境开通前核对迁移兼容、独立备份与恢复。没有本轮新增 schema 变更。
- 回退开发应用到已验证提交时保留新增客户来源字段、草稿和新写入，不通过旧库覆盖数据。未来生产回滚必须保留已撤销会话状态，不能直接回到不支持撤销校验的旧版本。

## 2026-09-23 独立真实企微测试入口：最小只读门禁

Owner 已授权为 PR #58 建立隔离真实测试入口，取代此前“未授权环境建立”的状态；不授权切换生产、共享生产库或改变正式授权。检查的分支 HEAD 为 197f08670383950a0f7b48426a5c33424f3de98a。

本轮通过既有严格 host-key SSH 只读核实：主机 ecs-197424，根盘可用 31G，MemAvailable 约 1274MB；market.zhengmu.cn 的 active upstream 仍为 127.0.0.1:3227，应用镜像 ID sha256:e770d1c04aeb57a44f1e74168b194a4cc8a6e2f016a2be3dfad8d849d1acd3d0，与现有 v1.1.4-rc3 记录一致，容器 healthy，公网 /api/health 返回 {"status":"ok"}。v1.1.2 的 3222 容器以及支持会话撤销的 3228 回滚容器均 healthy。未重新做业务验收，未将旧 v1.1.2 误认作当前公网版本。

入口门禁仍未通过：已核实的 MarketClaw HTTPS vhost、OAuth/SDK origin 与当前应用入口属于生产。未核实可独立指定测试地址且不改变现有生产聊天入口的企微配置。一次浏览器连接检查返回 apps=[]、browsers=[]、nodeRepl.fetch request failed；没有重试连接、扫码或改配置。此结果不证明企业微信不支持独立入口，仅表示本次无法核实其安全配置及撤销路径。不得用直接替换现有应用主页绕过此项。

PRODUCTION_IMPACT=NOT_PROVEN（拟建立入口的影响尚未证明；本轮实际操作只读）
PRODUCTION_DATABASE_SHARED=false（本轮未建立测试库或连接生产库作为测试库）
ROLLBACK_READY=NOT_VERIFIED_FOR_TEST_ENTRY（现有生产回滚容器健康不替代入口配置撤销验证）
REAL_ACCEPTANCE_READY=false
PRODUCTION_CHANGED=false

未创建容器、域名、数据库或镜像，未复制凭据或授权记录；未停止容器、修改代理、切流、合并或发布 PR。下一步只需核实服务商后台对当前 Suite 的独立测试 URL/可信域和聊天入口配置及恢复方法；在此之前不安排手机 A→B→A。现有本地验收证据继续保留，不重复跑完整流程。


### 独立交付分支本地演练已完成

Draft PR #59 依赖 #58；本机固定应用 0404ffb 已在独立 Docker 项目 marketclaw-test-p0 / http://127.0.0.1:34447 通过登录、四页面和隔离部署恢复验收。该地址仅本机 HTTP，不是手机入口。生产和正式企微配置未改，真实授权未复制。真实入口条件仍未满足，REAL_ACCEPTANCE_READY=false；负责人不需要扫码。完整结果在同一 Master 最新段落和 20260923-isolated-delivery-results.json。

最终本地应用已升级为 fbe7e719d35d71ce889c66af5a6883185f53b3c1，复验通过；上文0404ffb为中间制品。手机入口仍未建立。
