INSERT INTO "Enterprise" ("id", "name") VALUES ('operation-config-browser-tenant', '经营配置浏览器验收企业')
ON CONFLICT ("id") DO NOTHING;
INSERT INTO "BusinessPack" ("id", "enterpriseId", "name", "enabled") VALUES ('operation-config-browser-pack', 'operation-config-browser-tenant', '经营配置验收业务包', true)
ON CONFLICT ("id") DO NOTHING;
INSERT INTO "User" ("id", "enterpriseId", "name", "email", "role", "enabled") VALUES
  ('operation-config-browser-admin', 'operation-config-browser-tenant', '经营配置验收管理员', 'test-admin@marketclaw.local', 'admin', true),
  ('operation-config-browser-sales', 'operation-config-browser-tenant', '经营配置验收销售', 'test-sales@marketclaw.local', 'sales', true)
ON CONFLICT ("email") DO NOTHING;
