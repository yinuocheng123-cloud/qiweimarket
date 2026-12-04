# ON_DEMAND_CONVERSATION_ENGINE_20261130

日期：2026-11-30（Asia/Shanghai）。作者：Codex。状态：LOCAL_CANDIDATE / REAL_ACCEPTANCE_BLOCKED。

UNIQUE_GOAL=MarketClaw全平台统一按需智能会话引擎

用户在本轮明确把单人试点修复扩展为平台公共能力。原配精材 / 程老师是首个真实试点；运行时代码没有企业名称、员工姓名或专属分支。直接父提交为用户指定生产基线 `5e21061809d6fa3991da13aae4f3cab24c148a9f`。不合并 OAuth 候选 `5ed1512c2fe0cfa9b318f7a49d902ca52fe6f7f2`，不修改生产基线。

## 目标、范围与停止条件

修复公共侧边栏调度、通知去重、服务端准备幂等和关闭期间的取消传播。P0：仅已打开且通过服务端授权的当前会话可以启动分析；突发消息合并；相同消息版本复用；企业、员工、客户及知识隔离；关闭无新 AI 调用；人工草稿和新客户结果不能被旧响应覆盖。候选和合成验收完成后停止开发；真实手机、正式 DataZone 和负责人验收缺失时不标记 PASS_REAL，不进入合并/生产。

不改客户档案、角色、原绑定、企业知识内容、Prisma schema、迁移、依赖、CI、部署或发送路径。没有后台任务、批量客户扫描、队列或新知识库。

## 根因与改动

原组件同客户探测提前返回，READY/WAITING 后没有再次检查入口；原通知在 finally 中恢复全局 pending，直接循环原 POST 会重复 prepare。

- 公共组件保留一个可取消请求，打开后检查当前 single_chat_tools 与 externalUserId，750 ms 合并窗口后处理最新状态。可见且使用回复页时每 5 秒只读检查本会话是否有变化；没有新工作时不 prepare、不检查/同步知识、不调用模型。未完成分析沿用现有结果查询。后台、pagehide、卸载和离开回复页停止调度。
- 服务端仍以会话身份、明确授权、有效企业绑定、实际外部联系关系和 DataZone 权限为前提。原 `WECOM_DATAZONE_PILOT_JSON` 单对象兼容保留；也接受同结构对象数组，每个企业/员工必须唯一匹配一份完整授权。重复匹配或任一畸形授权拒绝，不自动加入所有员工，不改变 sales 限制。
- 复用 `WecomSmartReplyResult` 记录 `prepare:` 独立会话作用域的准备凭据。短 Customer 行锁仅串行化领取，不在事务里调用提供方。相同通知/会话完成 prepare 后不再重复；多客户仍可各自使用同一企业通知。通知全局记录不消费、不重写。
- 最新通知是扫描凭据，实际消息 ID/时间决定是否分析。沿用专区现有完整扫描到 has_more=false 的契约；多条通知合并使用最新有效凭据，不按通知数启动模型。SYNCING 是同一已保存游标扫描的续读，不是新分析任务。
- 中断后只缓存经过字段筛选的加密消息信封，便于重新打开时续用；不持久化明文消息、解密后的密钥或通知明文。prepare 结果不确定的状态失败关闭，不盲目重试模型。
- 请求取消信号传到专区请求、知识检查和上传边界；知识仍来自 MarketClaw，按现有企业版本/Hash校验和 SYSTEM_MANAGED 同步机制执行。人工接管暂停自动工作；同客户重新聚焦保留草稿，客户改变则清除旧上下文并拒绝晚响应。

## CHANGE_SCOPE / DATABASE_CHANGE

运行时五文件：

1. `components/wecom-sales-workspace.tsx`：公共可见会话调度、合并、取消、草稿保护。
2. `app/api/sales/current-conversation-reply/route.ts`：可选 observeOnly 类型验证及 Request.signal 传递。
3. `lib/sales/current-conversation-reply.ts`：明确多主体准入、只读变化检查、分会话 prepare 去重和领取、取消检查。
4. `lib/wecom/datazone-client.ts`：可选取消信号；现有调用方兼容。
5. `lib/wecom/datazone-knowledge.ts`：关闭后不继续开启知识上传或下一步同步。

`package.json` 仅把新增服务测试接入原 npm test，并增加独立浏览器测试命令，锁文件和依赖版本不变。

DATABASE_CHANGE=NO_SCHEMA_OR_MIGRATION。运行时只新增/更新既有分析表中的准备凭据及既有分析任务记录；不修改 Customer 字段、WecomEmployeeBinding 或 KnowledgeSource。准备凭据的作用域与实际分析分开，既有发送查询仍只接受 ready 分析。API 为原 POST 的可选只读观察模式，不新增公开接口。配置变化只存在候选解析代码，生产环境值未动。无顺手重构、依赖升级或范围外业务变更。

## 验证

- 15 项真实 React/Edge 浏览器测试通过：隐藏未打开零分析、首次一次、第二条更新、五条合并、关闭零新请求、重开最新/无变化复用、重复通知、切客旧响应、在途人工编辑、卸载、pagehide、同客户聚焦草稿、关闭期间切换客户、在途旧分析期间的新消息不漏读、无消息零模型工作。SDK 与 HTTP 是合成替身，未启动应用服务器，不是手机企微或全栈验收。
- 17 项新增实际服务模块测试通过：只读观察零写入/零知识/零prepare/零模型，顺序更新、并发领取、重复notify和相同消息、取消后缓存恢复、SYNCING续读、两企业三员工与各自知识、拒绝未授权/重复授权、关系权限、知识版本失效、关闭阻止后续上传。
- 受影响服务、RSA、知识版本、三档、手动回复、Session及原绑定回归合计 77 次测试执行（其中9项因既有脚本导入重复执行；去重后68项）；最后一次全组执行仅一个旧源码断言未包含新 signal 参数，修订断言后其所在27项全部通过。其他50项在同一最终运行时代码上通过。无跳过或放松原断言。
- 原默认 `npm test` 105/105通过；随后最终在途分析标识修订由17项服务测试和15项浏览器测试复验。另有手动回复13项、RSA1项，所有运行去重后120个Node测试名称通过，不把重复导入计作新增覆盖。
- 全量 TypeScript 无诊断。现工作树依赖老旧，直接运行首先暴露缺包/旧 Prisma 类型；改用既有已验证依赖目录，通过编译器虚拟源文件映射读取本候选源码，不安装、复制依赖或改包版本。最终记录见 `docs/acceptance/on-demand-conversation-20261130/typecheck-final.json`。
- 没有新构建、GitHub push、CI运行、镜像、数据库服务或生产写操作。已有 PostgreSQL 属于另一测试任务，未连接或干预；领取并发目前为替身验证，真实 PostgreSQL/HTTP取消链仍需测试环境验收。

## 真实证据与限制

OAuth `5ed1512` 直接父为同一基线，仍严格三个诊断文件；PR119 仍 Draft，已有成功隔离 CI 46277815511 复用。该候选仅改错误观测，不能声称修复登录。既有失败证据不足以把具体程老师 UserID、Session 和提供方错误可靠连接；不更改账号/凭据或猜测根因。

2026-11-30 16:17:42（北京时间）只读健康检查返回200、ok、v1.4.40；这不证明当前精确 Commit/镜像关系，精确基线仍引用11月29日已留存且带Hash的快照。未进行部署操作。

同一目标 ProgramID 的企业映射/发布关联仅复用已有截图及历史记录。程老师两条原绑定当前匹配、互通许可实际生效、模型授权实际可调用、RSA登记与当前公钥版本、conversation_new_message 实际执行、11月26日20:33指定历史样本、知识同步权限/版本/Hash/实际执行记录：当前可访问证据不足的部分统一 UNOBSERVABLE。不把历史配置界面当执行成功，不把不可查询当零记录。

上游已提交的模型任务没有现有取消接口；本端阻止后续新启动并隔离结果，不能承诺撤销提供方已接受的任务。传输层真实 abort 传播必须在测试环境再验证。现有通知/专区凭据TTL为10分钟；超过窗口后缺少新凭据时不能宣称重新读取到最新真实会话。完整扫描与最新凭据覆盖当前会话的真实提供方行为仍待试点验收。知识变化会拒绝旧版本结果，保持现有失败关闭规则。

REAL_LOGIN=BLOCKED_OWNER_ACCEPTANCE_MISSING
REAL_AUTO_READ=NOT_VERIFIED
AUTO_SEND=NO
PRODUCTION_CHANGE=NONE
PRODUCTION_DEPLOY_PERMISSION=NONE

回滚：候选未发布，无生产回滚动作；需要撤回开发候选时回到父提交。以后发布必须单独确认制品、真实验收和恢复路径。旧版本忽略 prepare: 作用域记录；不自动删除任何记录。

## Related Versions / 本次实际读取

- `YUANPEI_CURRENT_REPLY_GATE_20261124`：最近记录之一，复用固定基线与现有门禁，不扩大CI范围。
- `YUANPEI_RSA_REGISTRATION_GUARD_20261124`：最近记录之一，仍在模型启动前核对RSA登记；原负向断言保留。
- `YUANPEI_V4_ON_V1438_20261123`：最近记录之一，沿用v4三档、逐档来源Hash、授权和合成测试边界。
- `PR115_CUSTOMER_LOOP_PRE_RELEASE_20261123`、`FOLLOWUP_CONFIRMATION_CORRECTIONS_20261123`：保留既有客户/跟进流程，不引入隐式客户写入。
- `WECOM_CURRENT_CONVERSATION_P0`（2026-10-05）：一个通知可能供不同客户使用；不全局消费，不导出明文或解密密钥。
- `WECOM_ADMIN_PHONE_HANDOFF`（2026-11-07）：页面可达不等于真实OAuth成功，不能用桌面/合成Cookie代替手机验收。
- 2026-11-28连续消息原始验收与 `ac0cf83`：白名单复用公共组件的单请求/可见性/取消调度和浏览器夹具；修正其空转prepare缺口。只提取 `components/wecom-sales-workspace.tsx` 和 `scripts/continuous-current-reply-browser.test.cjs` 的相关代码，没有合并旧候选其它业务。
- 2026-11-29 `INDEPENDENT_REPORT.md`、11月30日真实请求与证据收尾原始记录：复用OAuth CI和已有截图，保留401与历史消息不可观测结论，未重复请求真实模型。

UNIQUE_GOAL=MarketClaw全平台统一按需智能会话引擎
DEVIATION_VALUE=0
DEVIATION_STATUS=WITHIN_SCOPE
GOAL_PROGRESS=公共候选与本地合成验收完成；真实试点未完成
PROGRESS_DELTA=从单客户READY后停读推进至公共按需调度、准备幂等、多主体隔离和关闭取消验证
已完成=候选代码、测试、源码范围审计、历史证据复用
BLOCKER=新候选CI/全栈测试环境与真实手机验收缺失；生产指定证据权限不足
NEXT_SINGLE_ACTION=将固定候选送入现有CI和测试环境验收（当前候选GitHub推送需明确授权）
