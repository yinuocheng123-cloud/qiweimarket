# 原配精材正式知识资产包导入说明

## 固定流程

```text
CREATE_ENTERPRISE
→ MAP_TENANT
→ DRY_RUN_IMPORT
→ EXPLICIT_RELEASE_AUTHORIZATION
→ APPLY_IMPORT
→ VERIFY_ADMIN_AND_TENANT_ISOLATION
→ RUN_50Q_ACCEPTANCE
```

资产包使用稳定标识 `enterpriseKey=yuanpei` 和 `knowledgeKey`，不包含测试 tenant、用户、客户、聊天、BattleRecord、Token 或数据库凭证。正式企业创建后，由负责人把真实 `enterpriseId` 显式传给导入脚本；资产本身不保存该 ID。

默认只执行 dry-run：

```text
node scripts/import-yuanpei-knowledge-package.js --enterprise-id=<正式企业ID>
```

经过正式发布授权后才允许写入：

```text
node scripts/import-yuanpei-knowledge-package.js --enterprise-id=<正式企业ID> --apply
```

脚本调用现有 `prepareKnowledgeSource` / `createKnowledgeSource` service，按内容哈希跳过已存在项；不执行 SQL，不创建 tenant，不导入仅含待确认细则的项目，不修改其他企业。导入后必须通过企业管理员页面核对29条 ACTIVE 知识；需要外部 AI 验收时必须另行取得当轮授权。生产导入不属于本轮授权范围。
