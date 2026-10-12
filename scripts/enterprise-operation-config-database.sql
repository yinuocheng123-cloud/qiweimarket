BEGIN;

INSERT INTO "Enterprise" ("id", "name") VALUES
  ('opcfg-tenant-a', '经营配置租户 A'),
  ('opcfg-tenant-b', '经营配置租户 B');
INSERT INTO "BusinessPack" ("id", "enterpriseId", "name", "enabled") VALUES
  ('opcfg-pack-a', 'opcfg-tenant-a', 'A 业务包', true),
  ('opcfg-pack-b', 'opcfg-tenant-b', 'B 业务包', true);

INSERT INTO "CustomerCategory" ("id", "enterpriseId", "name", "description", "focusPoints") VALUES
  ('opcfg-category-a', 'opcfg-tenant-a', '企业客户', 'A 分类', 'A 重点'),
  ('opcfg-category-b', 'opcfg-tenant-b', '企业客户', 'B 分类', 'B 重点');
INSERT INTO "CustomerTag" ("id", "enterpriseId", "name", "description") VALUES
  ('opcfg-tag-a', 'opcfg-tenant-a', '高价值客户', 'A 标签'),
  ('opcfg-tag-b', 'opcfg-tenant-b', '高价值客户', 'B 标签');
INSERT INTO "SalesRule" ("id", "enterpriseId", "ruleType", "content", "priority") VALUES
  ('opcfg-rule-a', 'opcfg-tenant-a', 'brand_expression', 'A 规则', 10),
  ('opcfg-rule-b', 'opcfg-tenant-b', 'brand_expression', 'B 规则', 10);
INSERT INTO "StageOption" ("id", "enterpriseId", "value", "label", "sortOrder") VALUES
  ('opcfg-stage-a', 'opcfg-tenant-a', 'new', 'A 新客户', 10),
  ('opcfg-stage-b', 'opcfg-tenant-b', 'new', 'B 新客户', 10);
INSERT INTO "ArsenalItem" ("id", "enterpriseId", "businessPackId", "title", "category", "description", "script", "relatedStageId") VALUES
  ('opcfg-asset-a', 'opcfg-tenant-a', 'opcfg-pack-a', 'A 产品资料', 'product_weapon', 'A 说明', 'A 说明', 'opcfg-stage-a');

DO $$
BEGIN
  BEGIN
    INSERT INTO "ArsenalItem" ("id", "enterpriseId", "businessPackId", "title", "category", "description", "script", "relatedStageId")
    VALUES ('opcfg-cross-asset', 'opcfg-tenant-a', 'opcfg-pack-a', '跨租户资料', 'product_weapon', '必须失败', '必须失败', 'opcfg-stage-b');
    RAISE EXCEPTION 'cross-tenant stage relation unexpectedly succeeded';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;
END $$;

DO $$
DECLARE
  a_categories integer;
  b_categories integer;
  cross_assets integer;
BEGIN
  SELECT count(*) INTO a_categories FROM "CustomerCategory" WHERE "enterpriseId" = 'opcfg-tenant-a' AND "description" = 'A 分类';
  SELECT count(*) INTO b_categories FROM "CustomerCategory" WHERE "enterpriseId" = 'opcfg-tenant-b' AND "description" = 'B 分类';
  SELECT count(*) INTO cross_assets FROM "ArsenalItem" WHERE "id" = 'opcfg-cross-asset';
  IF a_categories <> 1 OR b_categories <> 1 OR cross_assets <> 0 THEN
    RAISE EXCEPTION 'tenant isolation assertion failed';
  END IF;
END $$;

ROLLBACK;
