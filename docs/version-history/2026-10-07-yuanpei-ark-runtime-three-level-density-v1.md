# YUANPEI_ARK_RUNTIME_THREE_LEVEL_DENSITY_V1

- Date: 2026-10-07
- Status: `PASS_ARK_AND_THREE_LEVEL_DENSITY_PENDING_OWNER_SIGNOFF`
- Enterprise: 原配精材
- Execution scope: `YUANPEI_TENANT_ONLY`
- Baseline commit: `b39e1a0157b6938d62d0bfa95abcdec4d1c370a2`
- Production deploy permission: `NONE`

## Objective and stopping condition

仅收口两项：确认现有 3224 隔离实例的真实 Ark 运行状态与管理员/销售权限边界；恢复简短、标准、详细三档回复的信息密度。完成管理员与销售真实浏览器验收、8 题真实 Ark、最小回归与 Secret 扫描后停止，等待负责人验收。

非目标：不修改生产、真实企微、DataZone、其他企业、知识库内容、参谋部结构、跟进自动草稿、AI 用量筛选、知识引用点击、Today Battle、七阶段、武器库、依赖或任何新功能；不提交、不推送、不部署。

## Root cause and minimal repair

1. Ark 当前并未故障。此前销售端降级提示来自上一轮受控规则降级验收窗口；当前 3224 的 Ark 鉴权、模型调用与结构化输出均成功，8 题最终响应来源全部为 `ARK`。
2. 销售账号访问 `/admin/ai` 的 403 是预期权限边界，但管理壳层使用了误导性的通用失败文案。现已明确显示“当前账号无企业管理权限”，同时说明销售仍可使用工作台和智能回复。
3. 三档回复契约补充了各档职责与参考密度；新分析会话默认回到标准档，切换档位不重新调用 Ark。
4. Q8 的 Ark 回复曾被 API 阶段后处理追加“前面已确认”的无依据表述。根因定位至 `applySmartReplyStageContext` 的默认桥接语，已替换为不假设历史事实的中性澄清句。

## Real browser evidence

- 企业管理员 `/admin/ai`：正常显示原配精材、AI 服务已启用、豆包 Seed 2.0 Lite、火山引擎 Ark 与真实用量。
- 销售 `/admin/ai`：`DENIED_EXPECTED`，页面准确显示权限边界；销售工作台智能回复仍可真实调用 Ark。
- Q1—Q8：`8/8 PASS`，全部 `source=ARK`、`fallbackReason=null`、默认标准档、三档由同一会话结果切换且信息密度递增。
- Q1“急单、客户要求比较高”：围绕急单可行性、具体要求与交期回答，未误判为价格异议。
- 三档最终长度（简短/标准/详细）：Q1 26/65/120，Q2 48/78/146，Q3 37/60/148，Q4 49/71/122，Q5 54/89/143，Q6 45/76/128，Q7 38/71/130，Q8 40/110/137。长度仅作参考，未做机械截断或凑字。
- 直接回答、主题匹配、客户可见边界均通过；跑题、内部泄漏、编造、越权承诺均为 0。

## Regression and security

- TypeScript、Webpack 构建、Fast Sales、销售信息架构、会话一致性、旧结果保护、三档完整性、跟进按会话复用、保存前零正式写入、引用权限/停用资料、AI 用量与服务端租户身份均通过。
- 仓库、工作区、日志、夹具、验收产物、最终构建与浏览器可见内容未发现凭证值。
- `SECRET_EXPOSURE_STATUS=PASS_ZERO_CURRENT_REPOSITORY_AND_RUNTIME_OUTPUT`。
- 一个旧版独立 `smart-reply-v131` 脚本仍保留“同一延后消息必须随客户阶段改变主回复”的断言；该断言不属于本轮两项范围，本轮未修改七阶段，也未为通过旧断言扩大范围。

完整结构化证据：`docs/acceptance/20261007-yuanpei-ark-runtime-three-level-density-results.json`。

## Scope, rollback and owner acceptance

- 数据库继续复用 `127.0.0.1:55451/marketclaw_yuanpei_manual`，范围为 `LOCAL_ONLY_ISOLATED`；未做 schema、账号、角色、租户映射或知识数据修改。
- `PRODUCTION_CHANGED=NO`，`PRODUCTION_WRITE_CONNECTION=NO`，`WECOM_REAL_CONFIGURATION_CHANGED=NO`，`OTHER_TENANT_CHANGED=NO`。
- 无生产回滚需求；本地代码回退范围仅为本记录列出的五个运行代码文件。
- 验收入口：`http://127.0.0.1:3224/`。

`OWNER_ACCEPTANCE_REQUIRED=YES`  
`FINAL_STATUS=PASS_ARK_AND_THREE_LEVEL_DENSITY_PENDING_OWNER_SIGNOFF`

## Related Versions

- `YUANPEI_ARK_SECURITY_RECOVERY_V1`: 提供新 Ark 凭证安全恢复、同一 3224 隔离实例与规则降级基线。
- `YUANPEI_FINAL_INTERNAL_CLOSURE_V1`: 提供会话一致性、旧结果保护、跟进草稿与 AI 用量回归基线。
- `YUANPEI_SALES_INFORMATION_ARCHITECTURE_V1`: 提供销售端三档回复与页面信息架构基线。
- `YUANPEI_OWNER_CONFIRMED_KNOWLEDGE_CLOSEOUT_V1`: 提供 Q1—Q8 使用的原配精材已确认业务事实边界。
- `UNIFIED_ACCOUNT_V132`: 提供企业管理员与销售账号权限边界。
