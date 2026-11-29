# LOCAL_LOGIN_HYDRATION_20261128

2026-11-28，北京时间；本地未提交候选，生产发布权限NONE。

## 目标、基线与证据
在3e708661工作树及上一轮连续读取补丁基础上，实际启动本地Next应用和原有55464合成PostgreSQL，使用AUTH_MODE=required及专用合成账号完成真实密码认证。没有mock登录或直接注入Token。

实际复现：登录表单尚未完成客户端接管时可提交，未指定method/action导致原生GET，凭据进入URL而没有调用JSON认证。该合成密码也进入工具页面快照；立即作废本轮3个账号密码并递增认证版本，脱敏本地日志和撤销临时读取权限。工具既有输出无法撤回，无生产凭据涉及。不能认定这是此前未知URL登录故障的唯一原因。

## CHANGE_SCOPE
- app/login/page.tsx：5行新增、2行替换；客户端就绪前禁用，处理器就绪/重复提交保护，原生POST到既有认证接口。后端、会话、安全校验、RSA、企业权限不变。
- scripts/login-hydration-safety.test.cjs：2项实际SSR测试。
- 本记录与INDEX。
既有连续检查修复未再次修改。Next自动改写配置已恢复。DATABASE_CHANGE=LOCAL_SYNTHETIC_FIXTURES_ONLY；无Schema或生产数据变化。

## 实测
- 11项真实HTTP认证/兜底检查通过；正确/错误密码、销售与管理员跳转、刷新、退出通过浏览器实际操作确认。
- 2项新增SSR回归通过，保护冷加载表单。
- 本轮复跑18项连续读取组件浏览器场景通过，SDK/HTTP合成。
- 本轮复跑旧回归47个独立测试通过，运行器56次中9次因入口require重复，不重复计数。
- 复用20261123专区夹具，完整应用真实认证/数据库+合成SDK/Provider：无效签名403、非试点403、连续三消息自动读取形成3条ready、三档各自引用和复制、编辑复制，共7项集成检查通过。
- TypeScript、diff检查、独立登录补丁反向check通过。

## 未完成与回滚
真实企微OAuth、真实专区/模型和真实手机验收NOT VERIFIED。390px视口全页截图观察到长来源指纹横向溢出，未混入登录修改。普通本地浏览器无原生会话时显示未识别，没有手选客户冒充自动识别。原用户失败URL未确认。
独立login-hydration-local-20261128.patch反向检查通过；不撤销上一轮调度修改。回退旧表单存在已证实风险，应暂停候选登录，不恢复不安全入口供使用。未发布无需生产回滚。
临时应用/55464库已停止，保留既有55684进程；本轮缓存107364935字节已清理。自动化Edge关闭；内置浏览器最后关闭确认因工具超时未取得，不强关用户Chrome。

## Related Versions（本轮原始记录已读）
- 2026-11-28-continuous-current-reply-local：最近成果，保留调度、编辑保护和18项测试；不重复开发。
- 2026-11-26-v1440-command-get-corpid：保留回调正式基线，本轮无生产操作。
- 2026-11-24-yuanpei-current-reply-gate：版本身份与本地/正式验收边界。
- 2026-11-09-customer-operations-test-login：历史免密码预览不符合本轮，改用现有真实密码机制而非重写认证。
- 2026-11-07-admin-phone-handoff：密码会话不代表真实企微OAuth手机Cookie验收，不混淆两者。
外部验收目录：C:/Users/Administrator/Documents/New project 14/docs/acceptance/2026-11-24-yuanpei-pilot-trace/候选登录诊断与自主验收_20261128.md。
