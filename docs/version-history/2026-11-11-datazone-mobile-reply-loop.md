# DATAZONE_MOBILE_REPLY_LOOP_20261111

2026-11-11 / Codex / LOCAL_RETRIEVAL_FIX_REAL_E2E_BLOCKED

基线：main 717ca010aa02269d3c1d48fcc4e9c3d060800a22。复用原检出，分支codex/datazone-mobile-reply-loop。唯一目标为获准消息自动读取、企业知识回复及员工手机展示，人工确认发送。

本地修改仅知识检索器和聚焦测试：完整因果/方法问题的主题在正文中精确出现时，不再因只有一个中文双字片段而视作偶然命中。保留标题/适用问法排除、无关片段过滤、最多3引用、原段落/Hash及企业/启用状态过滤。不修改提示词，不构建语义搜索服务，不触碰专区已发布程序或模型。

原knowledge-mvp-acceptance第127行失败已复现，修复后通过。25项FAQ、纲要、模型输入和检索回归通过；TypeScript noEmit及diff检查通过。原MVP使用内存数据库适配，不是真实数据库/企微手机验收。完整构建与GitHub阶段未执行。DATABASE_CHANGE=NONE；API、配置、权限、依赖和生产不变。

生产只读核验：v1.4.33 / 54d0bf8cd7f065847394150aba3ab5ab0df16a4a；企业与Agent1000014正确，有效权限无DataZone，专区查询48002；运行缺WECOM_DATAZONE_CORPS_JSON。启用申请通过只按负责人说明记录，未独立查验截图。服务商后台跳到登录页，本人扫码待完成。既有四能力知识同步候选6a3b3100可复用，实际发布版本及三档/引用输出契约仍待核验，未上传覆盖。

真实验收BLOCKED_OWNER_ACCEPTANCE_MISSING。本地改动尚未推送、发布、部署，不得以25项通过宣布手机闭环完成。回退本地ranker及测试可恢复原行为；生产无变更。唯一当前状态及脱敏证据见维护目录marketclaw_master.md与工作区docs/acceptance/2026-11-11-datazone-mobile-loop/。

## Related Versions

修改前读取最近三份原始记录：2026-11-11-yuanpei-customer-foundation-v1（复用可信客户识别）、2026-11-11-customer-batch-handover-v1（保留交接与经营功能）、2026-11-10-conversation-write-authorization（保留P0会话写入隔离）。

继续读取：2026-10-11-wecom-datazone-v1410-closure（受审五字段输出、安全复制和隔离要求）；历史候选中的2026-10-12-datazone-single-knowledge-entry及knowledge_copy.py（复用已开发同步，不重建知识库）；2026-10-16-knowledge-relevance-ranking（保留标题和偶然词抑制，仅修明确主题漏召回）；2026-10-16-reply-fact-fidelity（检索通过不等于生成事实可靠，保留人工确认）。
