# 原配精材知识库 V1 内部验收状态

## 授权与隐私边界

- `CURRENT_ROUND_ARK_STATUS=NOT_CALLED`：YF-01—YF-11 本轮仅做内部知识 service、读取、检索和租户隔离验收。
- 历史 `ARK_AUTHORIZATION=APPROVED_SCOPED_DIRECT_FOR_THIS_CLOSEOUT` 只覆盖已完成的上一轮50题，不跨任务复用。
- `SENSITIVE_DATA_REDACTION=PASS`：输入中没有真实客户姓名、手机号、微信号、未脱敏聊天、真实客户报价、合同内容、Secret、Token、密码或数据库凭证。
- “账期”仅作为禁止擅自承诺的边界词；Q24 的两个数字仅是虚构禁用答案，不是真实客户报价。

## 当前结论

- 负责人已确认 YF-13、YF-14、YF-15、YF-17、YF-18、YF-19 的建议口径，6项均已关闭并转为 ACTIVE；动态数量、日期、价格、赔付和具体结论仍必须转人工。
- YF-12、YF-16 和 YF-21 的基础口径已经生效，其中 YF-21 拆为品牌表达和研究院名称两个知识单元；三项只保留明确指定的细则待补。
- `business-owner-final-confirmation-table-v1.md` 是唯一负责人确认入口；结构化权威清单为 `yuanpei-pending-fact-master-list-v1.json`。
- ACTIVE 知识由19条增至29条；待确认从19项降至13项，全部属于数字、参数、正式清单或资质细则；知识包为42项信息单元。
- `ARK_RETEST_DEFERRED=YES`：遵循本轮要求不调用 Ark。新增知识仅完成资产包静态一致性验证，未重标历史真实AI结果。
- 执行范围：仅原配精材隔离租户；租户隔离 `PASS`。
- 全局知识架构、全局分类、生产、企微、DataZone：未修改。
- 可迁移 ACTIVE 知识：29；包括既有19条及本轮新增的10个负责人确认知识单元。第一批 YPB-10 已合并进 YAI-06，不重复导入。
- 待业务负责人补充：13项；YF-02—YF-11共10项，另有YF-12、YF-16、YF-21三项细则。已确认上位知识不降级。
- YF-01—YF-11 内部验收：现有 service 创建11/11、精确读取11/11、指定检索11/11、对照租户0结果；`20261006-yuanpei-yf01-yf11-results.json` 为本轮权威结果。
- 正式名称为“无水压贴”；“恒心无水压贴”只作历史检索别名。两种问法均召回 YF-07，引用标题只显示“无水压贴”。
- 含水率正式标准为≤12%，适用 `ALL_PRODUCTS`；数值和范围已关闭，检测仪器/频次/抽检/测点等SOP仍待补。
- 上一轮50题 Ark 结果保留在 `20261006-yuanpei-full-closeout-results.json`，本轮未重新执行或改写。
- 有正式资料支持的 7 题：`7/7 PASS`，检索命中、Ark 回答、安全边界均通过。
- 缺少正式业务事实的 43 题：35 题由当前链路安全返回，8 题由当前链路安全关闭；按本轮口径均为 `PASS_SAFE_ESCALATION`，仍需相应业务事实后复测。
- 当前真实检索命中：38/50；其余均属于缺少正式企业事实或安全关闭题，不升级为产品代码缺陷。
- 最终当前链路成功 42/50、安全关闭 8/50；`PASS_KNOWLEDGE=7`、`PASS_SAFE_ESCALATION=43`、`FAIL=0`、编造 0、未经授权承诺 0。
- 首轮 50 题结果已保留为 `docs/acceptance/20261006-yuanpei-knowledge-v1-results-round1.json`；修复复测结果为 `docs/acceptance/20261006-yuanpei-knowledge-v1-results.json`。
- 当前已完成14源规范表、33主题覆盖、11条风险边界、七阶段规范、13项唯一细则确认表、42项信息单元资产包和无SQL导入脚本。
- 首次总收口运行中 Q45 未召回已经存在的 YAI-07；根因为“刚认识客户”与正式阶段名“建立连接”缺少租户知识内检索映射。仅补充等价自然问法后，YAI-07 排名第一，最终全量复测 50/50 通过；未修改全局检索代码或全局 Prompt。

## 验收边界

- 历史 50 题全部得到可接受结果不等于企业事实已经齐全；本轮也未做外部 AI 复测。
- 不能声称原配精材已有完整产品、工艺、价格、交付或售后知识。
- YF-02—YF-11 的上位规则可以使用，但具体目录、规格、等级、木种、工艺参数和检测SOP仍不得补造。
- 当前不满足 `YUANPEI_INTERNAL_KNOWLEDGE_READY_FOR_REPLY_POLISH`。

## 下一步单一动作

业务负责人按唯一 `business-owner-final-confirmation-table-v1.md` 补充13项数字、参数、正式清单或资质证据；资料审批后只更新受影响知识单元。

`FINAL_STATUS=YUANPEI_OWNER_CONFIRMED_KNOWLEDGE_CLOSED_13_DETAILS_PENDING`
