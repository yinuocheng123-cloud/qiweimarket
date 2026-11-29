# CONTINUOUS_CURRENT_REPLY_LOCAL_20261128

2026-11-28，北京时间；仅本地、未提交/推送/部署，生产发布权限NONE。

## 目标与固定范围
同一客户页面首轮结束后继续自动检查。复用既有候选工作树3e708661；修改前手机组件与正式5e210618一致。业务只修改components/wecom-sales-workspace.tsx：单请求调度、生命周期取消、待检查合并、无消息/READY后5秒检查、ANALYZING后1.2秒检查、网络故障5/10/20/30秒封顶退避、安全错误暂停。保留手工编辑锁、revision隔离、三档解析、引用、复制及服务端幂等。没有新增后端、依赖、数据库Schema或权限变化。

## CHANGE_SCOPE
- components/wecom-sales-workspace.tsx：连续检查与取消，不更改三档内容逻辑。
- scripts/manual-wecom-reply.test.js：补齐计时器测试替身，不改变既有断言。
- scripts/continuous-current-reply-browser.test.cjs：真实React/浏览器组件的18个定向场景，SDK与HTTP合成且外网拦截。
- scripts/agentid-read-binding-isolation.test.cjs：10个合成安全验证，授权业务源不修改。
- 本版本记录和INDEX：记录范围及结果。
DATABASE_CHANGE=NONE；配置、真实凭据、授权、RSA及生产均未修改。

## 验证
本次新增18个浏览器场景及10个AgentID测试最终全部通过。本次重跑既有测试47项最终通过（34项首轮通过、13项补齐旧替身的clearTimeout后通过）。TypeScript无输出检查、git diff --check通过。浏览器提供方响应合成，不是手机企微真实消息验收；截图没有加载完整应用CSS，不作视觉验收证据。
首次浏览器测试有夹具漏配跟进子组件模块，后有原生模式不存在“放弃”按钮及按钮名称匹配错误；原失败结果保留，修正夹具后仅重测受影响场景。未将这些失败写成生产失败。旧测试替身clearTimeout缺失和浏览器计时器TS类型也已修正。

## AgentID审查
官方回退仅返回当前Suite/Corp的唯一AgentID；多应用、撤销和授权交换期间身份变化会拒绝。读取服务仍要求本地AgentID、企业、成员、客户匹配；null会拒绝，属于可用性缺口，未发现由此产生跨企业/客户放行。当前生产记录未核验。本轮不修改此机制；若真实验收遇该缺项，单独审批只补齐经官方核实的具体字段，禁止猜ID或放松隔离。

## 限制与下一步
保留原编辑锁：当前草稿被人工接管时暂停自动覆盖/准备检查，直到原有上下文重置或手工流程解除。生命周期取消是浏览器准备请求取消，不声称撤销已到达服务端的模型任务；仍依靠已有消息去重/CAS。真实企微、真实模型、完整应用CSS及负责人手机验收未在本轮完成。可进入本地候选评审/获准真实验收准备，不可直接发布。

## 回滚
只反向撤销本次局部补丁；不回滚整个候选工作树，不改变授权/数据。外部证据目录保存continuous-reply-local-20261128.patch，使用前先git apply -R --check；不会自动执行。

## Related Versions
- 2026-11-26-v1440-command-get-corpid：最近版本，保留既有双回调及正式基线，不改回调。
- 2026-11-24-yuanpei-current-reply-gate：最近门禁记录，复用846565f对应的三档源，不做发布操作。
- 2026-11-24-yuanpei-rsa-registration-guard：最近RSA记录，复用并重验模型前拦截。
- 2026-11-23-yuanpei-v4-on-v1438：相关历史原始记录，保留单人试点、v4及人工确认边界。
本轮已读取上述原始记录；本轮不重复扩展历史故障取证。
