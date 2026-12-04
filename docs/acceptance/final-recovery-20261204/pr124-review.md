# PR #124 逐文件审查记录

时间：2026-12-04T22:01:14+08:00。固定对照 main `35c7697`、PR `10ffc58`，共66文件。

审查不是合并批准。发现的连续读取缺陷已在本地修复，原 PR 未包含修复；两项 GitHub 门禁失败，真实业务验收缺失。

生产 c82003a 是 PR 祖先。PR 相对生产只多8个门禁、工作流、测试和文档文件，运行时/构建输入一致。无 Prisma/schema/迁移或依赖锁改动。

| 文件 | 审查结论 |
|---|---|
| `.github/workflows/v1-ci.yml` | PR124 精确来源选择、只读权限、固定头提交；无生产部署步骤。实际运行失败，不能放行。 |
| `.github/workflows/v1-release-gate.yml` | PR124 精确来源选择、只读权限、固定头提交；无生产部署步骤。实际运行失败，不能放行。 |
| `Dockerfile` | 四阶段固定 OpenSSL 补丁包，与 c82003a 一致；本轮未新构建。 |
| `app/api/sales/current-conversation-reply/route.ts` | 检查入口、授权/身份范围及行为差异；沿用原有边界。真实环境接受状态未通过。 |
| `app/api/sales/my-customers/route.ts` | 检查入口、授权/身份范围及行为差异；沿用原有边界。真实环境接受状态未通过。 |
| `app/api/wecom/events/route.ts` | 检查入口、授权/身份范围及行为差异；沿用原有边界。真实环境接受状态未通过。 |
| `app/wecom-sidebar/customer-sandbox/page.tsx` | 检查入口、授权/身份范围及行为差异；沿用原有边界。真实环境接受状态未通过。 |
| `app/wecom-sidebar/customer-sandbox/reselect/page.tsx` | 检查入口、授权/身份范围及行为差异；沿用原有边界。真实环境接受状态未通过。 |
| `components/customer-operations/my-customers.tsx` | 检查入口、授权/身份范围及行为差异；沿用原有边界。真实环境接受状态未通过。 |
| `components/smart-reply-panel.tsx` | 阻断：选档被当作人工编辑；企微三档仍是策略，来源仅显示标识。选档问题已有本地修复，真实三档/原文验收未通过。 |
| `components/wecom-sales-page.tsx` | 检查入口、授权/身份范围及行为差异；沿用原有边界。真实环境接受状态未通过。 |
| `components/wecom-sales-workspace.tsx` | 阻断：选档及人工编辑后复制均停止连续读取。已有修前失败和修后浏览器证据。 |
| `docs/acceptance/marketclaw-15-local-20261203/knowledge-grounding-results.json` | 核对记录范围；历史隔离/合成验证，不作本轮真实企微通过证明。 |
| `docs/acceptance/marketclaw-15-local-20261203/sandbox-oauth-http.txt` | 核对记录范围；历史隔离/合成验证，不作本轮真实企微通过证明。 |
| `docs/acceptance/marketclaw-15-local-20261203/sidebar-browser-results.json` | 核对记录范围；历史隔离/合成验证，不作本轮真实企微通过证明。 |
| `docs/acceptance/on-demand-conversation-20261130/browser-results.json` | 核对记录范围；历史隔离/合成验证，不作本轮真实企微通过证明。 |
| `docs/acceptance/on-demand-conversation-20261130/production-health.json` | 核对记录范围；历史隔离/合成验证，不作本轮真实企微通过证明。 |
| `docs/acceptance/on-demand-conversation-20261130/typecheck-final.json` | 核对记录范围；历史隔离/合成验证，不作本轮真实企微通过证明。 |
| `docs/acceptance/on-demand-conversation-20261130/validation.json` | 核对记录范围；历史隔离/合成验证，不作本轮真实企微通过证明。 |
| `docs/version-history/2026-11-23-yuanpei-v4-on-v1438.md` | 核对原始版本约束及验收边界；历史生产身份由本轮只读事实取代。 |
| `docs/version-history/2026-11-24-yuanpei-current-reply-gate.md` | 核对原始版本约束及验收边界；历史生产身份由本轮只读事实取代。 |
| `docs/version-history/2026-11-24-yuanpei-rsa-registration-guard.md` | 核对原始版本约束及验收边界；历史生产身份由本轮只读事实取代。 |
| `docs/version-history/2026-11-30-on-demand-conversation-engine.md` | 核对原始版本约束及验收边界；历史生产身份由本轮只读事实取代。 |
| `docs/version-history/2026-12-02-current-reply-abort.md` | 核对原始版本约束及验收边界；历史生产身份由本轮只读事实取代。 |
| `docs/version-history/2026-12-03-marketclaw-15-first-local-package.md` | 核对原始版本约束及验收边界；历史生产身份由本轮只读事实取代。 |
| `docs/version-history/2026-12-03-marketclaw-15-knowledge-grounding.md` | 核对原始版本约束及验收边界；历史生产身份由本轮只读事实取代。 |
| `docs/version-history/2026-12-03-marketclaw-15-sandbox-oauth.md` | 核对原始版本约束及验收边界；历史生产身份由本轮只读事实取代。 |
| `docs/version-history/2026-12-04-marketclaw-15-grounded-reply.md` | 核对原始版本约束及验收边界；历史生产身份由本轮只读事实取代。 |
| `docs/version-history/2026-12-04-marketclaw-15-release-gate.md` | 核对原始版本约束及验收边界；历史生产身份由本轮只读事实取代。 |
| `docs/version-history/INDEX.md` | 核对原始版本约束及验收边界；历史生产身份由本轮只读事实取代。 |
| `lib/auth/workspace-page-identity.ts` | 检查入口、授权/身份范围及行为差异；沿用原有边界。真实环境接受状态未通过。 |
| `lib/battle-store.ts` | 检查入口、授权/身份范围及行为差异；沿用原有边界。真实环境接受状态未通过。 |
| `lib/sales/current-conversation-reply.ts` | 检查授权、企业/员工/客户范围、只读观察、通知幂等、取消和来源 Hash；来源匹配不能证明语义依据。 |
| `lib/wecom/callback-service-adapter.ts` | 检查入口、授权/身份范围及行为差异；沿用原有边界。真实环境接受状态未通过。 |
| `lib/wecom/datazone-client.ts` | 企业配置、RSA及严格 v4 契约已检查；仓库旧专区程序与实际部署 v4 的对应关系尚未取得当前证据。 |
| `lib/wecom/datazone-knowledge.ts` | 企业来源及版本/Hash隔离保留；champion_playbook 不进入此通道，真实销售知识覆盖未验收。 |
| `lib/wecom/oauth-entry.ts` | 检查入口、授权/身份范围及行为差异；沿用原有边界。真实环境接受状态未通过。 |
| `package.json` | 相对原生产基线仅两条测试命令；依赖锁不变。 |
| `proxy.ts` | 检查入口、授权/身份范围及行为差异；沿用原有边界。真实环境接受状态未通过。 |
| `scripts/continuous-current-reply-browser.test.cjs` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/current-conversation-p0.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/datazone-callback-receiver.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/datazone-protocol.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/datazone-rsa-registration.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/datazone-runtime-revision.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/identity-entry.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/knowledge-faq-model-input.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/knowledge-mvp-acceptance.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/knowledge-mvp-postgres-acceptance.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/manual-wecom-reply.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/marketclaw-lifecycle-release-scope.json` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/on-demand-conversation.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/prepare-receipt-fixture.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/release-capacity-exception.cjs` | 历史例外限定旧版本；不适用于本轮，未改动或调用。 |
| `scripts/release-capacity-exception.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/release-production.ps1` | 历史容量例外调用链已检查；本轮必须35GiB/70%，没有执行。 |
| `scripts/security-patch-contract.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/three-tier-current-reply.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/wecom-callback-protocol-acceptance.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/wecom-entry-recovery.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/wecom-p0-release-scope.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/wecom-p0-release-scope.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/wecom-real-entry-routing.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/wecom-toolbar-configuration.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/wecom-unified-entry.test.js` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
| `scripts/yuanpei-current-reply-release-scope.json` | 检查测试/固定范围变更；拒绝跨企业、未经审查范围及不匹配输入的约束保留。 |
