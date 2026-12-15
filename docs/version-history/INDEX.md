- [WECOM_V2_NO_DATABASE_MIGRATION_RELEASE_20261214](2026-12-14-wecom-v2-no-database-migration-release.md) 固定 V2 应用候选的零迁移发布工具、恢复证据与待审批检查。
- [WECOM_FORMAL_DIAGNOSTIC_TENANT_SCOPE_20261214](2026-12-14-wecom-formal-diagnostic-tenant-scope.md) V2 诊断入口仅放行整木智库原租户，待负责人审阅。
- [WECOM_FORMAL_DIAGNOSTIC_V2_20261214](2026-12-14-wecom-formal-diagnostic-v2.md) 以 v1.4.41 为基线的独立无落库正式授权诊断候选，待负责人审阅。
- [MARKETCLAW_15_GROUNDED_REPLY_20261204](2026-12-04-marketclaw-15-grounded-reply.md) 三档销售草稿采用能回答当前问题的资料，修复原配工艺模板误引，本地闭环通过。
- [MARKETCLAW_15_KNOWLEDGE_GROUNDING_20261203](2026-12-03-marketclaw-15-knowledge-grounding.md) 本地核对销售分析采用的企业资料、引用段落和证据不足标记。
- [MARKETCLAW_15_SANDBOX_OAUTH_20261203](2026-12-03-marketclaw-15-sandbox-oauth.md) 客户沙盘登录入口、授权返回和手动选客的第二个本地修复包。
- [MARKETCLAW_15_FIRST_LOCAL_PACKAGE_20261203](2026-12-03-marketclaw-15-first-local-package.md) 核对 1.5 四入口、侧边栏换客与关闭时序、本地数据库验收及知识检索缺口。
- [CURRENT_REPLY_ABORT_20261202](2026-12-02-current-reply-abort.md) 修复原生取消错误传递，关闭后重开回归通过；开发候选，真实验收与生产访问仍受阻。
- [ON_DEMAND_CONVERSATION_ENGINE_20261130](2026-11-30-on-demand-conversation-engine.md) 全平台公共按需会话候选；合成浏览器/服务测试与类型检查通过，未推送/合并/部署，真实试点待验收。
- [YUANPEI_CURRENT_REPLY_GATE_20261124](2026-11-24-yuanpei-current-reply-gate.md) 原配精材当前会话候选的独立正式门禁登记，应用源码固定。
- [YUANPEI_RSA_REGISTRATION_GUARD_20261124](2026-11-24-yuanpei-rsa-registration-guard.md) 原配精材 RSA 登记指纹校验，本机隔离复验通过，正式登记与手机验收待核实。
- [YUANPEI_V4_ON_V1438_20261123](2026-11-23-yuanpei-v4-on-v1438.md) 原配精材单人 v4 隔离浏览器通过，正式模型、成员和 RSA 待核验。
- [YUANPEI_CUSTOMER_FOUNDATION_V1](2026-11-11-yuanpei-customer-foundation-v1.md): verified WeCom customer entry, manual creation boundary, retained bulk handover and reporting.
- [CUSTOMER_BATCH_HANDOVER_V1](2026-11-11-customer-batch-handover-v1.md): administrator preview, filtered and selected bulk assignment, atomic handover history, isolated HTTP/Edge acceptance.
- [CONVERSATION_WRITE_AUTHORIZATION_P0](2026-11-10-conversation-write-authorization.md): takeover reproduced through real HTTP; 75 authorization/atomicity scenarios and affected regressions pass; separate security fix, Draft PR only, no deployment.
- [UNIFIED_CUSTOMER_RELEASE_V1432](2026-11-09-unified-customer-release.md): accepted PR102 + PR104 normal-merge integration, one exact candidate and combined container verification; production cutover needs final confirmation.
- [CUSTOMER_OPERATIONS_V1_GITHUB_DELIVERY](2026-11-09-customer-operations-github-delivery.md): owner accepted complete product; explicit GitHub delivery authorization, independent exact candidate, Draft only and no deployment.
- [CUSTOMER_OPERATIONS_PAGINATION](2026-11-09-customer-operations-pagination.md): desktop first/last/adjacent and direct jump; compact mobile and Enter; 4 focused UI groups and export parity PASS, owner acceptance pending.
- [CUSTOMER_OPERATIONS_UI_ROUND3](2026-11-09-customer-operations-ui-round3.md): 3+4 metrics, compact mobile navigation and clear customer/record rows; 9 focused browser groups, 4-width shared-layout checks and final build PASS; owner visual acceptance pending.
- [CUSTOMER_OPERATIONS_UI_ROUND2](2026-11-09-customer-operations-ui-round2.md): compact admin dashboard/records, disclosure details and top pagination; existing default page size10; eight focused browser groups PASS, owner UI review pending.
- [CUSTOMER_OPERATIONS_LOCAL_TEST_LOGIN](2026-11-09-customer-operations-test-login.md): local password-free admin/sales navigation and scoped real Edge query/export acceptance PASS; synthetic data retained; production unchanged.
- [CUSTOMER_OPERATIONS_EXPORT_V1_LOCAL](2026-11-09-customer-operations-export-v1.md): Issue103 local customer dashboard, official followup query and XLSX exports; isolated synthetic acceptance, owner review pending; no push/deployment.
- [WECOM_UNIFIED_ENTRY_V1_LOCAL](2026-11-09-wecom-unified-entry-v1.md): one public toolbar entry, four internal icon buttons; local regression/build/browser acceptance passed, owner local acceptance confirmed; GitHub stage authorized, production unchanged; DataZone independently blocked.
- [WECOM_ADMIN_PHONE_HANDOFF — v1.4.31 formal artifact](2026-11-07-admin-phone-handoff.md): owner phone page accepted; PR100 merged, unique tag/build/independent verification PASS; production v1.4.30, exact v1.4.31 switch approval pending.
- [WECOM_ADMIN_PHONE_HANDOFF](2026-11-07-admin-phone-handoff.md): real phone password redirect reproduced; independent-browser OAuth challenge local acceptance PASS_TEST, cloud and production/real-phone validation pending.

2026-11-07 preview-only update: [PR100 phone handoff](2026-11-07-admin-phone-handoff.md) — external preview routing corrected; owner phone acceptance still pending, no release.
- [WECOM_ADMIN_IDENTITY_INSTALLED_RECOVERY](2026-11-07-admin-identity-recovery.md): approved v1.4.30 deployed and verified; real phone found cookie isolation failure, next scoped correction above.
- [INSTALLED_AUTHORIZATION_HANDOFF](2026-11-07-installed-authorization-handoff.md): preserved prior local evidence; already-installed website path is not a new confirmation.
- [PR92_CI_SCOPE_20261101](2026-11-01-pr92-ci-scope.md): stale PR91 selector corrected with a separate exact PR92 test profile; frozen authorization runtime and all existing safety checks retained. Exact final-head cloud checks required; Draft only.
- [WECOM_FORMAL_TRANSITION_DATABASE_20261101](2026-11-01-wecom-formal-transition-database.md): real isolated PostgreSQL 14/14 conversion scenarios PASS; cancellation race reproduced/fixed, rollback/concurrency/process recovery verified. Related regression 72/72 and types PASS. Draft review eligible; no production access/push/deployment, live acceptance pending.
- [WECOM_FORMAL_TRANSITION_LOCAL_20261101](2026-11-01-wecom-formal-transition.md): local generic formal transition; exact tenant/Suite/Corp binding, atomic audited test retirement, stale-result protection. 71 targeted checks and no-emit types PASS; real PostgreSQL/Tencent/phone and owner acceptance pending. No production access or release.
- [MOBILE_REPLY_COPY_FEEDBACK_20261025](2026-10-25-mobile-reply-copy-feedback.md): v1.4.26 / c666b44, original b32f8c0 runtime unchanged. Real browser copy 9/9, focused tests 31/31, full CI and Release Gate PASS. One immutable image 9407cf44 built/pushed; Actions attachment upload failed quota. NOT DEPLOYED: production 11.451 GiB free / 90% fails normal capacity gate; no prior exception reused. Live v1.4.25 and 11 containers healthy; new phone-copy acceptance NOT VERIFIED.
- [YUNMUBAO_SMART_REPLY_INCIDENT_20261024](2026-10-24-yunmubao-smart-reply-incident.md): RESOLVED_OWNER_VERIFIED 2026-10-25 — v1.4.25 / 90f05d7 and actual Ark 260428 deployed from the sole approved artifact under a one-time capacity exception. Restorable backup, health, primary isolated logins/history, null/linked generation and edit/copy passed; ChengDaoAo confirms original-phone generation, three lengths, editing and copying all usable. Observed peak +1.387505 GiB, minimum free 11.452511 GiB, final free 11.485081 GiB / 90%. v1.4.23 application rollback retained, old-model AI rollback unavailable. Standard 35 GiB / 70% unchanged; Tencent review/DataZone remain unverified.
- [YUNMUBAO_AGENTID_MAINTENANCE_20261024](2026-10-24-yunmubao-agentid-maintenance.md): RESOLVED_OWNER_VERIFIED — ChengDaoAo confirms customer/history open from both WeCom workbench and chat toolbar; exact one-row AgentID repair, backup/restore and GitHub checks passed. Production remains v1.4.23; PR #87 not deployed, phone followup save/Tencent review/DataZone not revalidated.
- [WECOM_ENTRY_RECOVERY_V1424](2026-10-23-wecom-entry-recovery-v1424.md): AgentID/error-classification/manual-customer repair, Next 16.4.2, formal capacity gate and candidate CI/Release Gate pass. 2026-10-24 provider console confirms exact employee's active interoperability license through 2026/11/24. Production remains v1.4.23: capacity fails, real WeCom post-fix validation pending; cloud work remains paused. Observation-output handling deviation recorded without credentials.
- [CUSTOMER_HANDOVER_V1423_RELEASE](2026-10-22-customer-handover-v1423-release.md): v1.4.23 deployed at 686d8a4; exact CI/Release Gate, restored backup, additive migration and isolated online login/handover PASS; real WeCom/review replay unverified; release archive includes OCI identity, explicit unapproved capacity-gate omission, read-only inventory and itemized cleanup proposal; no redeploy/deletion.
- [CUSTOMER_HANDOVER_LOCAL_20261022](2026-10-22-customer-handover-local.md): local customer ownership/history/handover candidate; real isolated database and desktop/mobile browser flows pass; locked dependencies restored; full typecheck/build and fresh form logins pass; owner now authorizes scoped release through existing gates.
- [WECOM_UNIFIED_IDENTITY_V1422](2026-10-22-wecom-unified-identity-v1422.md): isolated production-based patch; authorized identity completion and tenant-scoped WeCom revocation pass finite local checks; exact CI/release and real WeCom entry pending.
- [REPLY_FACT_FIDELITY_V1421](2026-10-16-reply-fact-fidelity.md): 21 offline checks pass; live factual fidelity remains not fully passed. Owner accepts conditional v1.4.21 release from c4cf73a with human review/edit/confirmation; no further model calls or repairs.
- [KNOWLEDGE_RELEVANCE_RANKING_V1421](2026-10-16-knowledge-relevance-ranking.md): shared ranking fixed and gates passed on a553f13; later three-call acceptance found generation fidelity failures, addressed only in the separately authorized successor above.
- [MARKETCLAW_V1421_UNIFIED_RELEASE](2026-10-16-v1421-release.md): owner-authorized integration of reply, UI and password candidate; later ranking-only unfreeze is recorded above; existing release gates retained.
- [PASSWORD_VISIBILITY_LOCAL_DELTA](2026-10-16-password-visibility.md): shared show/hide control across existing password forms; local component interactions and existing password checks pass; included in the current unreleased candidate, no build or release.
- [SALES_FACT_CLARITY_JINGXIU](2026-10-15-sales-fact-clarity.md): 2026-10-16 final offline coordination after 13 saved real calls: internal action inputs isolated, evidence roles preserved; 13 targeted checks pass, no new model calls; production unchanged, candidate not release ready.
- [KNOWLEDGE_OFFICE_IMPORT](2026-10-15-knowledge-office-import.md): v1.4.20 office import; owner acceptance approved, release preparation authorized, final deployment approval pending.
- [V1419_RELEASE](2026-10-15-v1419-release.md): approved origin fix, existing release selectors and exact scope; mandatory CI and fixed-artifact deployment pending.
- [TEST_AUTHORIZATION_ORIGIN_FIX](2026-10-15-test-authorization-origin-fix.md): local proxy-origin compatibility fix; identity, tenant and callback checks preserved; no publication.

- [Manual WeCom reply candidate v1.4.16](2026-10-13-manual-wecom-reply.md) — real Ark API/component verified; phone acceptance pending.
- [PR91_FORMAL_DELIVERY_20261031](2026-10-31-pr91-formal-delivery.md): v1.4.27 release preparation; frozen runtime preserved, exact final SHA checks and independent immutable registry pull required; production and real WeCom acceptance pending.

# MarketClaw Version History Index

- [V1429_DEPLOYMENT_BINDING](2026-11-06-v1429-deployment-binding.md): owner-approved one-use capacity target binding for the already published v1.4.29 digest; application remains frozen, no rebuild or schema change.

- [WECOM_CALLBACK_OBSERVATION_V1429](2026-11-05-wecom-callback-observation.md): minimal GET diagnostics for both callback routes; sixteen added cases and four real local HTTP requests PASS. No signature, authorization, schema or proxy change. Cloud checks, new release and real Tencent/phone acceptance pending.

- [MARKETCLAW_V1415_GENERIC_REPLY_RELEASE](2026-10-12-marketclaw-v1415-release.md): two genericity corrections; minimum real-Ark validation passed; exact new version approval pending.

- [MARKETCLAW_V1414_RELEASE_CANDIDATE](2026-10-12-marketclaw-v1414-release.md): accepted four-file Ark/page repair; pending explicit release approval.

本文件只用于定位原始版本记录，不代替原始记录中的基线、证据、结论、风险或回滚条件。执行触发 `Version Context Retrieval` 的任务时，必须打开相应原始记录确认，不能只依赖本索引、Git Commit、PR 描述或后续摘要。

## 使用方式

1. 按下表从上到下读取最近 3 个版本记录；不足 3 个时读取全部已有记录。
2. 根据当前任务继续打开记录中与本次修改直接相关的 `Related Versions`。
3. 对直接影响实现、架构、兼容性、安全性或回滚的结论，必须以原始版本记录为准。
4. 新增版本记录后，将其插入表格首行，保持按日期与版本顺序倒序排列。

## 命名约定

- 文件名：`YYYY-MM-DD-<version-id-lowercase>.md`
- `Version ID` 使用稳定、可检索的大写标识，例如 `HUMAN_UI_PHASE1_V1`。
- 每个记录必须包含带关系和原因的 `Related Versions`；首个记录无可引用历史时，也必须明确说明历史缺失和交叉确认来源。

## 版本定位

| 日期 | Version ID | 状态 | 涉及模块 | 原始记录 |
| --- | --- | --- | --- | --- |
| 2026-11-23 | PR115_CUSTOMER_LOOP_PRE_RELEASE_20261123 | INDEPENDENT_STAGING_CANDIDATE | 精确发布范围、固定镜像、隔离客户经营验收 | [原始记录](2026-11-23-pr115-pre-release.md) |
| 2026-11-23 | FOLLOWUP_CONFIRMATION_CORRECTIONS_20261123 | DRAFT_REVIEW | 手工与草稿跟进计划、结构化事实、确认重试 | [原始记录](2026-11-23-followup-confirmation-corrections.md) |
| 2026-11-22 | CUSTOMER_OPERATIONS_LOOP_20261122 | LOCAL_ACCEPTANCE | 企业阶段、客户分配、正式跟进与下一次计划 | [原始记录](2026-11-22-customer-operations-loop.md) |
| 2026-10-28 | WECOM_CALLBACK_ACK_RECOVERY | CI_PASS_PRODUCTION_BLOCKED | 2026-10-29：37bb91c 完整CI与Release Gate通过，Node/Edge编译错误修复；线上v1.4.25健康，14.827GiB/87%容量不达标；须保留现役修复完成基线整合，企微扫码及真实校验/安装未完成 | [原始记录](2026-10-28-wecom-callback-ack-recovery.md) | <!-- 2026-10-29: accepted release lineage integrated; 331ac36 CI/Gate PASS; main app published, separate login authorization unconfigured; capacity blocks deployment. -->
| 2026-10-12 | REPLY_PAGE_FALLBACK_FIX | LOCAL_REAL_PAGE_ARK_PASS_RELEASE_PENDING | 原页面两题真实Ark三档及知识引用通过；修复校验误拒、复合检索遗漏与规则降级，生产未改 | [原始记录](2026-10-12-reply-page-fallback-fix.md) |
| 2026-10-12 | MARKETCLAW_V1413_RELEASE | DEPLOYED_KNOWLEDGE_VERIFIED_DATAZONE_PENDING | FAQ问答完整取用；生产第024题及真实Ark三档回复通过；v1.4.12回滚就绪；DataZone审核中 | [原始记录](2026-10-12-marketclaw-v1413-release.json) |
| 2026-10-11 | MARKETCLAW_V1412_RELEASE | PRODUCTION_RELEASE_SUCCESS_PHONE_RECHECK_PENDING | be40214新界面正式上线；HTTP200、四入口与数据库核验通过；实际备份恢复和v1.4.9回滚通过；DataZone独立待授权 | [原始记录](2026-10-11-marketclaw-v1412-release.md) |
| 2026-10-11 | MOBILE_REPLY_LEVELS_RESTORED | OWNER_VISUAL_ACCEPTED_RELEASE_IDENTITY_BLOCKED | 最终四页截图已获确认；三档与单条建议真实提示、17项验证保留；v1.4.11旧标签/镜像不含最终修改且不可覆盖，等待新不可变版本批准 | [原始记录](2026-10-11-mobile-reply-levels-restored.md) |
| 2026-10-11 | MARKETCLAW_V1411_MOBILE_RELEASE | BLOCKED_BACKUP_RESTORE_NETWORK_POOL_EXHAUSTED | 新UI候选6250168、GitHub完整门禁/正式镜像/服务器制品哈希通过；隔离恢复网络因Docker地址池耗尽创建失败，切流前停止，生产仍健康v1.4.9 | [原始记录](2026-10-11-marketclaw-v1411-mobile-release.md) |
| 2026-10-11 | MARKETCLAW_V1410_PRODUCTION_RELEASE | BLOCKED_RELEASE_IDENTITY_CONFLICT | 本地四页精简及短索引验证保留；最新指令允许上线后真机验收，但既有v1.4.10不可变标签/镜像不含新增UI，待确认新版本身份；生产HTTP200仍v1.4.9 | [原始记录](2026-10-11-marketclaw-v1410-production-release.md) |
| 2026-10-11 | WECOM_DATAZONE_V1410_CLOSURE | CODE_READY_AND_PROGRAM_REVIEW_READY_REAL_E2E_EXTERNAL_PENDING | DataZone 通知/分页/幂等/三级隔离/知识契约、手机真实状态与安全复制；固定审核包及恢复验证通过，未上传/送审/改生产，真实会话待官方审核授权 | [原始记录](2026-10-11-wecom-datazone-v1410-closure.md) |
| 2026-10-10 | WECOM_CONVERSATION_V1410_PHASE1 | LOCAL_PROTOCOL_PASS_REVIEW_HOLD | 最小通知/方向/知识/保留协议修复与离线测试、Linux SDK/无网络健康通过；可追溯rootfs审核候选已准备，真实知识授权与会话仍阻塞，未上传/送审/部署 | [原始记录](2026-10-10-wecom-conversation-v1410-phase1.md) |
| 2026-10-10 | WECOM_MOBILE_CONVERSATION_AUDIT_V1 | READ_ONLY_AUDIT_AND_PROPOSAL_PENDING_CONFIRMATION | 手机免密和客户识别用户确认通过；专区配置/有效权限缺失，读取空态误导；sendChatMessage不是输入框草稿；四模块精简与真实验收设计，无生产修改 | [原始记录](2026-10-10-mobile-conversation-audit-v1.md) |
| 2026-10-10 | WECOM_ENTRY_RECOVERY_V149 | PRODUCTION_V149_DEPLOYED_PENDING_REAL_MOBILE_ACCEPTANCE | e4c576ff 已上线；备份恢复、真实本地浏览器、GitHub完整门禁、实际生产版本/健康与四入口服务端验证通过；未改绑定、业务数据或共享配置；待一次手机点击 | [原始记录](2026-10-10-wecom-entry-recovery-v149.md) |
| 2026-10-10 | WECOM_TOOLBAR_OAUTH_V148 | PRODUCTION_V148_MOBILE_ACCEPTANCE_FAILED | v1.4.8 / d53fe841已上线；用户手机点击智能回复仍进邮箱密码登录页；本地复现旧会话绕过OAuth缺口，尚未与此次真实请求关联；已确认的CorpID及员工绑定保持不变 | [原始记录](2026-10-10-wecom-toolbar-oauth-v148.md) |
| 2026-10-10 | WECOM_TOOLBAR_LINKS_V147 | LOCAL_REAL_BROWSER_AND_BUILD_PASS_PENDING_GITHUB_AND_EXACT_RELEASE_APPROVAL | 企业管理员企微连接页固定四链接、逐项真实复制反馈及开通SOP；保持授权、CorpID、OAuth、租户隔离和权限不变 | [原始记录](2026-10-10-wecom-toolbar-links-v147.md) |
| 2026-10-10 | ACCOUNT_PASSWORD_MANAGEMENT_V1 | V146_DEPLOYED_PENDING_OWNER_PRODUCTION_RESET_CLICK | v1.4.6 / 58db28a6已上线；三项安全补丁零漏洞、真实本地重置、完整GitHub门禁及生产健康/数据回读通过；保留v1.4.5回滚，待负责人反馈正式页面点击输入保存结果 | [原始记录](2026-10-10-account-password-management-v1.md) |
| 2026-10-09 | WECOM_EXISTING_TENANT_BINDING_V1 | PRODUCTION_V143_PROGRAM_READY_PENDING_EXTERNAL_REVIEW_AND_REAL_SCAN | v1.4.3 已运行并完成制品、回滚、备份、29条知识、连接和企微程序路径核对；已有 tenant 绑定专项隔离验收通过，真实企微审核/扫码及正常企业账号业务浏览器收尾仍待完成 | [原始记录](2026-10-09-wecom-existing-tenant-binding-v1.md) |
| 2026-10-08 | MARKETCLAW_V140_CANDIDATE_FREEZE_V1 | BLOCKED_TRUSTED_PRODUCTION_BACKUP_MISSING | 独立候选精确组合、四项测试漂移校准、真实 Ark Q1–Q8、三级回复、核心契约与 Secret 扫描通过；缺少 migration 24 后可信生产备份，24→26 与数据库/浏览器最终回归未执行 | [原始记录](2026-10-08-marketclaw-v140-candidate-freeze-v1.md) |
| 2026-10-07 | YUANPEI_ARK_RUNTIME_THREE_LEVEL_DENSITY_V1 | PASS_ARK_AND_THREE_LEVEL_DENSITY_PENDING_OWNER_SIGNOFF | 原配精材 Ark 运行状态与三阶回复密度收口：管理员/销售权限边界准确、8题真实 Ark、默认标准档及三档密度通过；泄漏/编造/越权承诺0，生产/企微/其他租户不变 | [原始记录](2026-10-07-yuanpei-ark-runtime-three-level-density-v1.md) |
| 2026-10-07 | YUANPEI_ARK_SECURITY_RECOVERY_V1 | PASS_SECURITY_RECOVERY_AND_REAL_BROWSER_PENDING_OWNER_SIGNOFF | Ark 凭证轮换后安全恢复：仓库/日志/夹具/产物零凭证残留；复用同一 3224 与隔离库；12题真实 Ark、8题规则降级、成员用量、权限与知识引用浏览器验收通过；生产/企微/其他租户不变 | [原始记录](2026-10-07-yuanpei-ark-security-recovery-v1.md) |
| 2026-10-07 | YUANPEI_FINAL_INTERNAL_CLOSURE_V1 | PASS_YUANPEI_FINAL_INTERNAL_CLOSURE_READY_FOR_OWNER_SIGNOFF | 原配精材最后内部收口：智能回复唯一会话绑定与旧响应隔离、跟进草稿按会话复用且保存前零正式写入、参谋部当前问题一致、AI用量时间单行；真实浏览器与真实Ark通过，生产/企微/其他租户不变 | [原始记录](2026-10-07-yuanpei-final-internal-closure-v1.md) |
| 2026-10-07 | YUANPEI_REAL_AI_FOLLOWUP_AUTOMATION_V1 | LOCAL_REAL_BROWSER_AND_REAL_ARK_PASS_PENDING_OWNER_RETEST | 原配精材真实 AI 与跟进自动化收口：12题真实 Ark、6题三档客户话术、会话自动草稿零正式写入、显式保存、参谋部具体动作及 AI 用量三周期；生产/企微/其他租户不变 | [原始记录](2026-10-07-yuanpei-real-ai-followup-automation-v1.md) |
| 2026-10-07 | YUANPEI_ENTERPRISE_ADMIN_SALES_LOOP_V1 | LOCAL_REAL_BROWSER_AND_REAL_ARK_PASS_PENDING_OWNER_RETEST | 原配精材企业后台与销售闭环收口：成员安全管理、人类可读 AI 服务与真实用量、诚实企微本地未连接态、AI 跟进草稿零写入与确认保存；真实浏览器和真实 Ark 通过，生产/企微/其他租户不变 | [原始记录](2026-10-07-yuanpei-enterprise-admin-sales-loop-v1.md) |
| 2026-10-06 | YUANPEI_SALES_INFORMATION_ARCHITECTURE_V1 | LOCAL_STATIC_AND_CONTRACT_PASS_PENDING_REAL_BROWSER_OWNER_RETEST | 原配精材销售端信息架构收口：智能回复六层顺序、三档客户话术、最多3条资料、参谋部四块、诚实武器空态、知识大查看/编辑与中文标签；无数据库、生产、企微或其他租户变化 | [原始记录](2026-10-06-yuanpei-sales-information-architecture-v1.md) |
| 2026-10-06 | YUANPEI_MANUAL_ACCEPTANCE_ROUND2_V1 | LOCAL_REAL_BROWSER_ACCEPTANCE_PASS_CANDIDATE | 原配精材第二轮人工验收收敛：知识单页与大编辑器、手工录入客户、无企微手工智能回复、11条本地伪跟进清理、验收客户排除今日作战；29 ACTIVE保持，生产/企微/其他租户不变 | [原始记录](2026-10-06-yuanpei-manual-acceptance-round2-v1.md) |
| 2026-10-06 | YUANPEI_OWNER_CONFIRMED_KNOWLEDGE_CLOSEOUT_V1 | KNOWLEDGE_ASSETS_UPDATED_13_DETAILS_PENDING | 原配精材新增10个负责人确认知识单元，6项确认关闭，YF-12/YF-16/YF-21基础口径生效；29 ACTIVE、13细则待补；无程序、数据库、Ark或生产变更 | [原始记录](2026-10-06-yuanpei-owner-confirmed-knowledge-closeout-v1.md) |
| 2026-10-06 | YUANPEI_DETAIL_ENRICHMENT_CLOSEOUT_V1 | MACHINE_WORK_COMPLETE_PENDING_OWNER_CONFIRMATION | 原配精材19项待确认事实去重、A/B/C证据分级、唯一老板确认表和包契约；ACTIVE知识、数据库、Ark、产品运行时及生产均不变 | [原始记录](2026-10-06-yuanpei-detail-enrichment-closeout-v1.md) |
| 2026-10-06 | YUANPEI_YF01_YF11_BUSINESS_KNOWLEDGE_V1 | IMPLEMENTED_READY_FOR_DETAIL_ENRICHMENT | YF-01—YF-11 新增11条可迁移知识；无水压贴为正式名、旧名仅别名；含水率≤12%适用于所有产品；CREATE/READ/SEARCH 11/11与租户隔离通过；无Ark/生产/企微/运行代码变化 | [原始记录](2026-10-06-yuanpei-yf01-yf11-business-knowledge-v1.md) |
| 2026-10-06 | YUANPEI_INTERNAL_IMPLEMENTATION_CLOSEOUT_V1 | COMPLETE_PENDING_OWNER_FACT_CONFIRMATION | 原配精材14源/8 ACTIVE/20待确认/28项可迁移包；管理员与隔离通过；最终50题真实Ark为7知识通过/43安全升级/0失败，编造与越权承诺0；仅待业务负责人补20项事实，生产/企微/其他租户不变 | [原始记录](2026-10-06-yuanpei-internal-implementation-closeout-v1.md) |
| 2026-10-06 | YUANPEI_INTERNAL_KNOWLEDGE_V1 | PARTIAL_REAL_AI_RETEST | 仅原配精材：首批10类中品质验收1条有正式来源，9类待确认；17题Ark复测为1知识通过、5安全升级、11失败，编造/越权承诺0；生产/企微/DataZone不变 | [原始记录](2026-10-06-yuanpei-internal-knowledge-v1.md) |
| 2026-10-05 | CONVERSATION_OPERATIONS_CENTER_INTERNAL_P0_V140 | READY_BLOCKED_EXTERNAL | 内部 P0 清零：会话摄取、完整回复状态、既有人工确认行动闭环、隐私隔离、群身份/发送者约束；真实隔离迁移与 DB E2E 通过，生产不变 | [原始记录](2026-10-05-conversation-operations-center-internal-p0-v140.md) |
| 2026-10-05 | CONVERSATION_OPERATIONS_CENTER_V01 | READY_BLOCKED_EXTERNAL | 统一会话、回复队列、结构化整理、既有 Followup 接入、客户私有记忆、人工审批知识候选、群经营卡；22/22 单元、20/20 契约及 Webpack 构建通过；不改生产/DataZone/自动发送 | [原始记录](2026-10-05-conversation-operations-center-v01.md) |
| 2026-09-30 | WECOM_DATAZONE_DEBUG_PREREQUISITES_V1 | CALLBACK_READY_OPEN_DEBUG_BLOCKED_WECOM_48002 | 独立 debug artifact、本机 secret-only runtime、SSH 回环隧道及 market.zhengmu.cn 精确 callback；v1.3.2/数据库/根路径/其他站点不变 | [原始记录](2026-09-30-wecom-datazone-debug-prerequisites-v1.md) |
| 2026-09-29 | WECOM_DATAZONE_APPLICATION_ADAPTATION_V1 | UPLOAD_ARTIFACT_READY_PENDING_PROVIDER_CONSOLE | 独立的企微数据与智能专区最小程序及应用适配契约；当前单聊限定、最多 30 条、专区通用模型、结构化结果；不改 v1.3.2、数据库、授权、购买或生产流量 | [原始记录](2026-09-29-wecom-datazone-application-adaptation-v1.md) |
| 2026-09-29 | UNIFIED_ACCOUNT_V132 | PRODUCTION_BASELINE_FROZEN | v1.3.2 已正式冻结为当前生产基线；统一账号及既有业务验收保持 PASS，migration 24/24 且仅执行一次；后续需求必须进入新版本并以 v1.3.2 为回滚基线 | [原始记录](2026-09-29-unified-account-v132.md) |
| 2026-09-29 | SMART_REPLY_V131 | PRODUCTION_RELEASED_ACCEPTED | v1.3.1 已上线；当前客户手动聊天输入、八字段/知识/武器、单一可编辑回复、复制/重新生成、一次 AI 调用与规则降级通过；自动读取因 datazone 48002 明确降级；migration 23/23、v1.3.0 N-1 健康 | [原始记录](2026-09-29-smart-reply-v131.md) |
| 2026-09-29 | TODAY_BATTLE_V130 | PRODUCTION_RELEASED_ACCEPTED | v1.3.0 已上线；经明确授权移除正式站点根路径旧 sandbox 302，Workspace/今日作战与既定生产回归全部通过；migration 23/23、AI 批扫 0、v1.2.9 N-1 健康 | [原始记录](2026-09-29-today-battle-v130.md) |
| 2026-09-28 | CUSTOMER_ADVICE_ACTION_CYCLE_V129 | PRODUCTION_RELEASED_ACCEPTED | v1.2.9 已上线；建议采用、下一步/计划时间/武器关联、执行结果、BattleRecord、最新上下文下一轮与过期建议退出当前态全部通过；无 migration，AI 调用 2 且无循环，v1.2.8 N-1 健康 | [原始记录](2026-09-28-customer-advice-action-cycle-v129.md) |
| 2026-09-28 | CUSTOMER_AI_ACTIVE_ADVICE_V128 | PRODUCTION_RELEASED_ACCEPTED | v1.2.8 已上线；八字段主动建议、单次受控 AI 表达、规则回退、2—3 个租户武器、无调用循环及完整生产回归通过；无 migration，v1.2.7 N-1 健康 | [原始记录](2026-09-28-customer-ai-active-advice-v128.md) |
| 2026-09-28 | WEAPON_LIBRARY_SCENARIO_V127 | PRODUCTION_RELEASED_ACCEPTED | v1.2.7 已切换生产并稳定运行；8 场景、3—5 条可解释推荐与正式 20 武器直接使用契约通过；无 migration、AI 调用 0、v1.2.6 N-1 健康 | [原始记录](2026-09-28-weapon-library-scenario-v127.md) |
| 2026-09-28 | V126_PRODUCTION_RELEASE_ATTEMPT | FAILED_ROLLED_BACK_TO_V124 | v1.2.6 制品与单次 additive migration 完成，3244 候选健康；首次切流后公网 HTTP/2 健康检查 framing 失败，已立即回滚 3243/v1.2.4，其他站点正常、AI 调用 0 | [原始记录](2026-09-28-v126-production-release-attempt.md) |
| 2026-09-28 | ADMIN_UI_PRODUCTIZATION_ROUND2_DENSITY_V126 | LOCAL_BUILD_BROWSER_REGRESSION_PASS_PENDING_OWNER_ACCEPTANCE | v1.2.6-candidate 平台企业列表 1366/1440px 无横向滚动、状态筛选单行、关键文本单行省略、次要日期进入详情及统计区压缩；仅 UI，无功能/API/数据库/权限变化 | [原始记录](2026-09-28-admin-ui-productization-round2-density-v126.md) |
| 2026-09-28 | ADMIN_UI_PRODUCTIZATION_ROUND2_V126 | LOCAL_BUILD_BROWSER_REGRESSION_PASS_PENDING_OWNER_ACCEPTANCE | v1.2.6-candidate 平台企业运营、企业管理工作台、企微入口配置及统一按钮/Badge/Dialog/空态/加载态；仅 UI，无功能/API/数据库/权限变化 | [原始记录](2026-09-28-admin-ui-productization-round2-v126.md) |
| 2026-09-27 | UI_PRODUCTIZATION_ROUND1_V126 | LOCAL_BUILD_BROWSER_REGRESSION_PASS_PENDING_OWNER_ACCEPTANCE | v1.2.6-candidate 工作台经营化、客户推进信息重排、武器库场景化与桌面/390px真实浏览器验收；仅 UI，无功能/API/数据库/权限变化 | [原始记录](2026-09-27-ui-productization-round1-v126.md) |
| 2026-09-27 | WEAPON_LIBRARY_SCENARIO_V126 | LOCAL_BUILD_DATABASE_BROWSER_PASS_PENDING_OWNER_ACCEPTANCE | v1.2.6-candidate 复用 ArsenalItem 与 BattleRecord，实现客户阶段武器浏览、人工选择、正式跟进关联与历史可见；零 migration、零 AI 调用 | [原始记录](2026-09-27-weapon-library-scenario-v126.md) |
| 2026-09-27 | CUSTOMER_OPERATIONS_MINIMAL_LOOP_V125 | LOCAL_BUILD_DATABASE_BROWSER_PASS_BLOCKED_OWNER_ACCEPTANCE | v1.2.5 客户档案、标签关联、客户推进阶段、下一步动作及 BattleRecord 人工跟进事务闭环；additive migration，无旧阶段映射、无 CRM/新跟进表 | [原始记录](2026-09-27-customer-operations-minimal-loop-v125.md) |
| 2026-09-27 | PLATFORM_ENTERPRISE_LIFECYCLE_V11 | PASS_PRODUCTION_ACCEPTANCE | v1.2.4 已上线；企业类型/状态/期限/来源、停用恢复归档、删除保护、登录状态门禁及平台列表通过生产验收；additive migration 仅执行一次 | [原始记录](2026-09-27-platform-enterprise-lifecycle-v11.md) |
| 2026-09-27 | BUSINESSPACK_PRODUCT_MODEL_V123 | PASS_PRODUCTION_ACCEPTANCE | v1.2.3 已上线；客户推进阶段八字段、行业模板与企业实例分离、销售只读阶段及推荐武器通过生产验收；无 schema migration | [原始记录](2026-09-27-businesspack-product-model-v123.md) |
| 2026-09-27 | ENTERPRISE_OPERATION_CONFIG_V11_WHOLE_WOOD_BUSINESSPACK_V1 | LOCAL_BUILD_DATABASE_BROWSER_AND_SCOPE_PASS_PENDING_GITHUB_AND_RELEASE | 整木行业模板初始化、6/8/7/12/20 默认经营内容、结构化销售武器、销售只读武器库及 AI 读取准备；无 schema migration | [原始记录](2026-09-27-enterprise-operation-config-v11-whole-wood-businesspack-v1.md) |
| 2026-09-27 | ENTERPRISE_OPERATION_CONFIG_V1 | PRODUCTION_DEPLOYED_AND_ACCEPTED | 企业经营配置四模块、客户分类/标签、经营阶段、沟通规则及既有 Arsenal 复用；additive migration 未重复执行，连接容量恢复后 v1.2.1 已发布并通过生产角色/租户/健康验收 | [原始记录](2026-09-27-enterprise-operation-config-v1.md) |
| 2026-09-27 | ENTERPRISE_AI_OPERATIONS_V1 | LOCAL_BUILD_DATABASE_BROWSER_AND_SCOPE_PASS_PENDING_RELEASE | AI服务真实状态、真实Token账本、调用时价格快照、企业/成员/功能用量与最近20条；服务端租户与平台代管复用 | [原始记录](2026-09-27-enterprise-ai-operations-v1.md) |
| 2026-09-27 | ENTERPRISE_KNOWLEDGE_ASSETS_V1 | LOCAL_BUILD_BROWSER_DATABASE_AND_SCOPE_PASS_PENDING_GITHUB_AND_RELEASE | 企业知识资产首页、七分类、来源资料管理、销售资料并入分类及 additive KnowledgeSource 元数据；企微和 AI 调用链不变 | [原始记录](2026-09-27-enterprise-knowledge-assets-v1.md) |
| 2026-09-26 | WECOM_SMART_REPLY_OAUTH_V1 | PRODUCTION_V1_1_9_DEPLOYED_PENDING_REAL_WECOM_RECLICK | 企微直达智能回复时回到既有成员 OAuth；增加脱敏阶段事件与 Cookie 失败显式状态；旧 market 已删除；不改授权/其余三入口/数据库 | [原始记录](2026-09-26-wecom-smart-reply-oauth-v1.md) |
| 2026-09-26 | PLATFORM_ENTERPRISE_IMPERSONATION_V1 | LOCAL_BUILD_BROWSER_AND_TENANT_ISOLATION_PASS_PENDING_RELEASE | 平台管理员选择企业、独立代管会话、复用企业后台、持续状态栏、退出与关键写审计；不授予永久企业角色 | [原始记录](2026-09-26-platform-enterprise-impersonation-v1.md) |
| 2026-09-26 | PLATFORM_WECOM_TOOLBAR_ACCESS_V1 | PRODUCTION_RELEASED_AND_PLATFORM_ACCESS_VERIFIED | 平台管理员只读企微工具栏配置入口、共享平台导航；不改租户数据权限/账号/数据库/企微授权 | [原始记录](2026-09-26-platform-wecom-toolbar-access-v1.md) |
| 2026-09-25 | WECOM_TOOLBAR_CONFIGURATION_HELPER_V1 | LOCAL_BROWSER_AND_BUILD_PASS_NOT_DEPLOYED | 管理后台企微工具栏配置助手、环境Origin生成URL及复制交互；不改企微配置/授权/四功能 | [原始记录](2026-09-25-wecom-toolbar-configuration-helper-v1.md) |
| 2026-09-24 | FOUR_FUNCTION_RELEASE_CLOSEOUT_V1 | LOCAL_EQUIVALENT_VALIDATION_PENDING_ACTIONS_BLOCKED_EXTERNAL | Compose 代理旁路、精确历史误报处置、SARIF 根目录对齐及普通风险本地等价发布口径；不改应用运行时代码 | [原始记录](2026-09-24-four-function-release-closeout.md) |
| 2026-09-24 | IDENTITY_ENTRY_ROUTING_V1 | LOCAL_BROWSER_PASS_TEMP_RUNNER_CHECKS_PENDING_NOT_DEPLOYED | 三角色及四入口浏览器回归通过；负责人批准临时runner真实检查；最终范围固定至已验收身份补丁，生产未改 | [原始记录](2026-09-24-identity-entry-routing.md) |
| 2026-09-23 | WECOM_SALES_P0 | Draft；GitHub发现并发草稿缺陷，最小修复本地14项数据库回归通过 | 界面不变；最终候选GitHub检查与制品待完成，未发布；真实A→B→A待验收 | [原始记录](2026-09-23-wecom-sales-p0.md) |
| 2026-09-21 | `V113_PRODUCTION_RELEASE` | PUBLIC_V114_RC3_UNCHANGED | 本轮只读核实公网 v1.1.4-rc3 / 4ba254e；fbe7e71仅本地独立测试，未切流或更改正式企微配置 | [原始记录](./2026-09-21-v113-production-release.md) |
| 2026-09-20 | `WECOM_INSTALL_RECOVERY_V1` | LOCAL_PASS_CI_PENDING | WeCom install paths, staged authorization recovery, redacted diagnostics | [原始记录](./2026-09-20-wecom-install-recovery-v1.md) |
| 2026-09-15 | V112_RELEASE_PREPARATION | IN_PROGRESS | Locked admin UI release preparation and fixed artifact acceptance | [原始记录](./2026-09-15-v112-release-preparation.md) |
| 2026-09-15 | `ADMIN_CONSOLE_V112` | LOCAL_CHECKS_PASS_BROWSER_ACCEPTANCE_PENDING | Desktop admin routes, session-derived identity, scoped read-only summary, isolated static preview | [原始记录](./2026-09-15-admin-console-v112.md) |
| 2026-09-15 | `ENTERPRISE_KNOWLEDGE_MVP_V1` | LOCAL_MVP_ACCEPTANCE_PASS | Admin TXT/Markdown upload, existing KnowledgeSource, tenant retrieval, reply citations | [原始记录](./2026-09-15-enterprise-knowledge-mvp-v1.md) |
| 2026-09-14 | `WECOM_THIRD_PARTY_FIRST_AUTH_V1` | LOCAL_IMPLEMENTATION_PASS_REGRESSION_BASELINE_BLOCKED | Suite callback/token, tenant authorization, employee OAuth and single-contact JS-SDK | [原始记录](./2026-09-14-wecom-third-party-first-auth-v1.md) |
| 2026-09-12 | `SALES_ASSISTANT_POLISH_V1` | LOCAL_ACCEPTANCE_PASS | Sales reply structure, customer judgment and light UI; unchanged product scope | [原始记录](./2026-09-12-sales-assistant-polish-v1.md) |
| 2026-09-09 | `NEXT_SHARP_SECURITY_PATCH_V1` | LOCAL_VERIFIED_CI_PENDING | Exact production security pins and unchanged-product regression | [原始记录](./2026-09-09-next-sharp-security-patch-v1.md) |
| 2026-09-09 | `TOPOLOGY_RECOVERY_CHAIN_V1` | RECOVERY_LOCAL_VALIDATED_SECURITY_PATCH_PENDING | Trusted snapshot recovery through actual observation and rollback entries | [原始记录](./2026-09-09-topology-recovery-chain-v1.md) |
| 2026-09-08 | `DYNAMIC_TOPOLOGY_STATE_CONTRACT_V1` | LOCAL_PASS | Phase-aware exact topology and four-state transition regression | [原始记录](./2026-09-08-dynamic-topology-state-contract-v1.md) |
| 2026-09-08 | `STRICT_NAMED_TOPOLOGY_GATE_V1` | LOCAL_PASS | Exact named topology profile, dry-run parity and regression coverage | [原始记录](./2026-09-08-strict-named-topology-gate-v1.md) |
| 2026-09-08 | `STABLE_RELEASE_TAG_COMPATIBILITY_V1` | LOCAL_PASS | Stable/RC release contract and release governance tests | [原始记录](./2026-09-08-stable-release-tag-compatibility-v1.md) |
| 2026-09-07 | `ACCEPTED_SALES_WORKSPACE_CI_GATES_V1` | IN_VERIFICATION | Fast Sales contract, RC9 exact scope, Draft PR #38 CI gates | [原始记录](./2026-09-07-accepted-sales-workspace-ci-gates-v1.md) |
| 2026-09-07 | `MAIN_ALIGNED_SALES_WORKSPACE_CANDIDATE_V1` | LOCAL_CANDIDATE | Accepted sales workspace, relevant material copy, item records, tenant isolation, Studio/Arena removal | [原始记录](./2026-09-07-main-aligned-sales-workspace-candidate-v1.md) |
| 2026-09-03 | `CONTENT_SUPPLY_TO_MARKETCLAW_NONPROD_INTEGRATION_V1` | IN_VERIFICATION | Signed intake, existing Arsenal draft/review/copy, tenant/version/lifecycle safety | [原始记录](./2026-09-03-content-supply-arsenal-nonprod-integration-v1.md) |
| 2026-09-02 | `RC13_LEGACY_POOL_CAPACITY_GOVERNANCE_V1` | FIX_REQUIRED | Legacy pool limits, five-slot reserve, reversible maintenance and production-topology acceptance | [原始记录](./2026-09-02-rc13-legacy-pool-capacity-governance-v1.md) |
| 2026-09-02 | `RC13_PRISMA_CONNECTION_EXHAUSTION_REPAIR_V1` | FIX_REQUIRED | Prisma singleton, fixed pool budget, customer-sandbox fanout, capacity gate and double-instance soak | [原始记录](./2026-09-02-rc13-prisma-connection-exhaustion-repair-v1.md) |
| 2026-09-02 | `RC13_BUSINESSPACK_FIXTURE_SHAPE_SURGICAL_REPAIR_V1` | READY_FOR_PR | BusinessPack compatibility shape, fixture 013, Fixture Authority and deterministic regression | [原始记录](./2026-09-02-rc13-businesspack-fixture-shape-surgical-repair-v1.md) |
| 2026-09-02 | `RC13_READONLY_QUERY_LIFECYCLE_CONTRACT_REPAIR_V1` | READY_FOR_MERGE | Staged readonly-query Authority, initial/restore/candidate controllers, lifecycle coverage and first-failure evidence | [原始记录](./2026-09-02-rc13-readonly-query-lifecycle-contract-repair-v1.md) |
| 2026-09-01 | `RC13_SEALED_INITIAL_READONLY_QUERY_AND_EXIT_PROPAGATION_REPAIR_V1` | READY_FOR_DRAFT_PR | Sealed initial/read-only SQL, SSH stdin transport, exact exit propagation and query Authority | [原始记录](./2026-09-01-rc13-sealed-initial-readonly-query-and-exit-propagation-repair-v1.md) |
| 2026-09-01 | `RC13_EXECUTION_ROOT_NOEXEC_COMPATIBILITY_REPAIR_V1` | READY_FOR_DRAFT_PR | Exec-capable immutable package root, noexec window state root, entry dispatcher and kernel tests | [原始记录](./2026-09-01-rc13-execution-root-noexec-compatibility-repair-v1.md) |
| 2026-09-01 | `RC13_DATABASE_CAPACITY_QUERY_QUOTING_REPAIR_V1` | READY_FOR_DRAFT_PR | Read-only database capacity query stdin boundary, observable fail-closed wrapper and package closure | [原始记录](./2026-09-01-rc13-database-capacity-query-quoting-repair-v1.md) |
| 2026-09-01 | `RC13_RELEASE_MANIFEST_IDENTITY_AUTHORITY_REPAIR_V1` | READY_FOR_DRAFT_PR | Actions Artifact/inner Manifest/canonical identity authority, external identity closure and SCA integration | [原始记录](./2026-09-01-rc13-release-manifest-identity-authority-repair-v1.md) |
| 2026-09-01 | `RC13_SELF_CONTAINED_FIXTURE_AND_RUNTIME_CLOSURE_V1` | READY_FOR_DRAFT_PR | Embedded production Fixture, runtime dependency closure, SCA binding and clean-room package verification | [原始记录](./2026-09-01-rc13-self-contained-fixture-and-runtime-closure-v1.md) |
| 2026-09-01 | `RC13_PROVENANCE_AND_FAIL_CLOSED_REPAIR_V1` | READY_FOR_DRAFT_PR | Application identity authority, package provenance, deterministic fail-closed build and validation | [原始记录](./2026-09-01-rc13-provenance-and-fail-closed-repair-v1.md) |
| 2026-08-31 | `RC13_CHANGE_WRAPPER_FORENSIC_AND_REBUILD_V1` | READY_FOR_DRAFT_PR | Fixture-stage forensic boundary, atomic wrapper telemetry, redaction, fault injection | [原始记录](./2026-08-31-rc13-change-wrapper-forensic-and-rebuild-v1.md) |
| 2026-08-31 | `CANDIDATE_TRANSPORT_ORCHESTRATOR_V1` | IN_PROGRESS | Candidate transport preflight, temporary edge observability, explicit child status propagation | [原始记录](./2026-08-31-candidate-transport-orchestrator-v1.md) |
| 2026-08-31 | `FINAL_PACKAGE_EXECUTION_CONTRACT_V1` | IN_PROGRESS | Final package, shell invocation contract, Linux extraction | [原始记录](./2026-08-31-final-package-execution-contract-v1.md) |
| 2026-08-31 | `RC13_SECURITY_BOUNDARY_AND_ROLLBACK_PACKAGE_FIX_V1` | BLOCKED_SAFE | Shared-host security acceptance, rollback package wrappers, LF regression | [原始记录](./2026-08-31-rc13-security-boundary-and-rollback-package-fix-v1.md) |
| 2026-08-31 | `RC13_HAIRPIN_OBSERVATION_GATE_V1` | IN_PROGRESS | Shared-host multi-path observation, hairpin classification, verified rollback | [原始记录](./2026-08-31-rc13-hairpin-observation-gate-v1.md) |
| 2026-08-31 | `RC13_PRODUCTION_TOPOLOGY_BINDING_V1` | IN_PROGRESS | Shared-host topology binding, candidate port, verified rollback, backup source | [原始记录](./2026-08-31-rc13-production-topology-binding-v1.md) |
| 2026-08-30 | `RC13_DEPLOYMENT_CONTRACT_REMEDIATION_V1` | IN_PROGRESS | Shared-host release identity, dynamic migration reconciliation, deployment gates | [原始记录](./2026-08-30-rc13-deployment-contract-remediation-v1.md) |
| 2026-08-30 | `RC13_CONTAINER_SECURITY_REMEDIATION_V1` | IN_PROGRESS | Pinned Node/Alpine runtime, Docker Scout remediation, RC8 exact scope | [原始记录](./2026-08-30-rc13-container-security-remediation-v1.md) |
| 2026-08-30 | `COMMERCIAL_READINESS_SPRINT_V1` | COMPLETE | Authentication harness, tenant-safe workbench, admin recovery, commercial QA | [原始记录](./2026-08-30-commercial-readiness-sprint-v1.md) |
| 2026-08-30 | `VERSION_CONTEXT_GOVERNANCE_V1` | COMPLETE | Repository governance, Codex instructions, documentation | [原始记录](./2026-08-30-version-context-governance-v1.md) |

## 模板

- [版本记录模板](./TEMPLATE.md)

当前 v1.1.4-rc1 候选验收更新：标记企业两类账号、知识与 Sales 真实 HTTP 闭环通过；成员可见性失败，切流 HOLD；原配精材原账号未验收。详见 [同一发布记录](./2026-09-21-v113-production-release.md)。


- 2026-09-22：历史站点 Basic Auth 取消及 rc3 继续发布，沿用 [v1.1.3 生产/后续发布主记录](2026-09-21-v113-production-release.md)；配置提交与实际切流结果见原记录，不新建重复文档。
- 2026-09-22 已切流：v1.1.4-rc3 公网三角色真实密码登录通过，历史测试认证已移除；N-1=v1.1.3-session-recovery.1，主记录已保存配置备份和回滚快照，企微扫码仍暂停。

- 2026-09-23：整木智库测试安装active后OAuth核验：当前成员授权列表为空、真实登录受阻；保留原授权，详情见[同一Master](2026-09-21-v113-production-release.md)，不以未上线提示直接要求上架。

- 2026-09-23 18:25：官方重新核验整木智库现为管理员授权、可见5人，安装者可见且具有应用管理权限；基础版试用至9月27日21:01:11，真实OAuth待验收。以[同一Master最新节](2026-09-21-v113-production-release.md)覆盖此前当前状态判断。

2026-09-24 补充：P0 唯一应用候选仍为 fbe7e71；PR59 增加精确版本范围与现有一键链整合，完整 shared-host 门禁在 93063ea 上 PASS_LOCAL；历史扫描/GitHub/真实入口仍阻塞，生产和企微配置不变。详见同一 Master 和 P0 记录。

- 2026-10-14: [v1.4.17 runtime knowledge revision candidate](2026-10-14-datazone-runtime-v1417.md), local verified, not deployed.

- [2026-10-14 Test reauthorization candidate](2026-10-14-test-reauthorization-candidate.md): explicit test session, signed existing-installation binding; isolated validation only, not published.

- [2026-10-14 Test authorization contract fix](2026-10-14-test-authorization-contract-fix.md): frozen authorization candidate; four reviewed historical scan fingerprints only; mandatory gates and one artifact preparation pending, no production deployment.
- [SALES_FACT_CLARITY](2026-10-15-sales-fact-clarity.md): local candidate; ambiguity, unassigned identity, current arsenal and confirmed followup boundaries tested; real UI/model acceptance blocked, not released.
- [THREE_CUSTOMER_CASES_CONTEXT](2026-10-16-three-customer-cases.md): local history-to-model correction; five new offline checks pass, no Ark/chat export/production changes; effective glue knowledge and real-model acceptance unverified.

- [V1428_DEPLOYMENT_REPAIR_20261105](2026-11-05-v1428-deployment-repair.md): independent fixed-artifact deployment repair; bounded single-use capacity exception and deployment/authorization lifecycle separation. Local validation in progress; no production change or real acceptance claimed.
