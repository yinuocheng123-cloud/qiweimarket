# CURRENT_REPLY_ABORT_20261202

2026-12-02 Asia/Shanghai, Codex. DEVELOPMENT_ONLY; no deployment or real WeCom acceptance.

Objective: preserve the existing close/reopen behavior when native fetch or response-body consumption is cancelled. Parent is the existing on-demand candidate d68196d7d857830f57c4aa4793bcd9a944a62aa8, not the diagnostic image. This is not an OAuth root-cause fix.

Reproduction: actual datazone-client plus native fetch against a data URL returned AbortError/code 20 instead of DATAZONE_CONVERSATION_CLOSED. The new regression failed on the unchanged source. The existing service treated that unclassified failure as a failed message rather than its existing queued cancellation path.

CHANGE_SCOPE: lib/wecom/datazone-client.ts maps rejected fetch/body work to the existing closed-conversation error only when the caller signal is aborted. Normal HTTP failures and independent timeouts retain their original errors. Successfully received acknowledgements remain available for persistence even when the caller closes. No new retry, task ID or state mechanism. Two existing test files cover native cancellation, reopening with the same operation ID, no repeated prepare, and late successful acknowledgement. This record and INDEX are the other changes. DATABASE_CHANGE=NONE; no schema, dependency, configuration, OAuth, permission or sending changes.

Validation: 47 affected protocol/service/revision/three-tier/manual-edit tests pass on final source. Full no-emit TypeScript has zero diagnostics using the existing verified dependency directory and the existing virtual-source checker without overwriting historical evidence. git diff --check passes. Tests use synthetic storage/providers; the native fetch cancellation uses a data URL and performs no remote request. No database, local application server, Docker or WSL was started.

Limits: real PostgreSQL/Next request cancellation, current published DataZone operation replay behavior, phone/desktop WeCom, and message/knowledge accuracy remain unverified. A provider-accepted task cannot be assumed cancelled. Existing fail-closed behavior for unknown provider outcomes is retained. No new image or release gate is run before a complete scoped release candidate exists; successful diagnostic runs remain unchanged.

Production access: the single permitted desktop check in this renewed five-hour window timed out. No alternate channel, login, permission request or production mutation followed. New window started 13:41 Asia/Shanghai and ends 18:41. Production identity, capacity, backup restoration, rollback and exact OAuth provider failure remain blocked by unavailable interface access.

Actually read recent context: ON_DEMAND_CONVERSATION_ENGINE_20261130 supplies the existing cancellation/state contract; YUANPEI_CURRENT_REPLY_GATE_20261124 preserves fixed candidate/gate separation; YUANPEI_RSA_REGISTRATION_GUARD_20261124 keeps RSA and enterprise boundaries unchanged. Related original YUANPEI_V4_ON_V1438_20261123 preserves independent tiers, source hashes and real-acceptance limits. The historical Nov-26 filename sought was absent from this checkout; no content was invented.

UNIQUE_GOAL=彻底恢复MarketClaw企业微信真实业务闭环
DEVIATION_VALUE=0；修复限已复现的关闭/重开缺陷。
DEVIATION_STATUS=WITHIN_SCOPE
GOAL_PROGRESS=开发候选取消缺陷已修复；真实OAuth和完整业务仍未通过。
PROGRESS_DELTA=新增原生取消失败复现、最小修复及关闭后重开验证。
已完成=一个运行时文件修正、47项相关回归、类型检查。
BLOCKER=生产/真实客户端界面不可连接；BLOCKED_OWNER_ACCEPTANCE_MISSING。
NEXT_SINGLE_ACTION=恢复所有者现有控制台可用连接后，核实生产身份与安全条件并取得具体OAuth错误证据。
