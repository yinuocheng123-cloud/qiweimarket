# MarketClaw 全链路故障审计与修复候选

2026-11-11 / Codex / LOCAL_VALIDATED_DRAFT_CANDIDATE / PRODUCTION_DEPLOY_PERMISSION=NONE

## 唯一目标与验收边界

恢复真实消息回调、DataZone 企业知识和员工手机智能回复闭环。本轮只读生产、恢复历史已验证修复、修复已复现代码缺口、测试并提交 Draft PR。禁止合并 main、部署、更换密钥、扩权、重复安装/发布 DataZone 程序、发送客户消息或清理服务器。P0：数据 GET 按服务商 CorpID、指令 GET 按 SuiteID；program_notify 按签名内企业身份及当前有效授权入库；已有指令不退化；真实手机验收另行标明。所有本地结果为 PASS_TEST，不能替代腾讯请求及负责人手机验收。BLOCKED_OWNER_ACCEPTANCE_MISSING。

## 版本和历史遗漏

main 基线 717ca010aa02269d3c1d48fcc4e9c3d060800a22；生产 v1.4.33 / 54d0bf8cd7f065847394150aba3ab5ab0df16a4a。main 比生产多4个提交、33条变更路径（客户分配和可信客户身份等 PR107）。它们未部署，不得把本候选相对 main 的18文件范围误当全部生产差异。

PR97 仍 OPEN/DRAFT/UNMERGED，head caf130fdba0adbedbe6d926ae431d6192a002e29，应用冻结50895358d63d599f353918564f856e99b77c197b，旧分支不能直接合并。其数据 GET 修复未进入 main/生产；其 POST 仍使用 SuiteID。新分支 codex/callback-datazone-audit 基于当前 main，提取原修复而不覆盖旧 PR。知识检索修复原提交 bb07e3b1015ebcc5770801cf9931261185341609 已以 c64abb0 重放。回调运行代码提交 7f711c8435756127d6fa16a130639c98ec9c8640。

原工作树16项未提交/未跟踪改动已完整保存在 stash 35497fcf04cf31cd8beb02cc3973f1e83f71abd4；原分支保持 bb07e3b。哈希清单见工作区 audit-preserved-work.json。包含未发布知识同步程序及配置验证等，未把这些未经正式契约核验的改动混入本候选。

## 生产只读事实（22:17 CST）

运行 app ID e8d6cc08039d，名称 marketclaw-v145-7dd942a-app-1 是旧槽名称，不代表实际版本。BUILD_ID=54d0bf8cd7f0，实际镜像 ID 和 Docker RepoDigest 均为 sha256:703dee542d9b4b13a26b28115cb7df8c6ffb6a00992d23bd1addf0c84a5261cb（本地载入镜像记录，不额外声称已独立验证 registry manifest）。app/Caddy/PostgreSQL 均运行健康，重启数0。app 命令 npm run start，工作目录 /app；Caddy 仅绑定127.0.0.1:3254，后接 app:3000；两个 HTTPS 路径均路由到当前 upstream。编译产物确认 Suite-first 接收方逻辑，SHA256 eb00c9f63afe0b2b87925e3d05ebc01c961092f050dec89d5146e16db92c558b。

current-active.env 是包装配置，实际 MARKETCLAW_ENV_FILE 指向 v1.4.33/retry-1 的受保护运行文件，权限0600。首次只比较包装文件所得不匹配已纠正；以 audit-production-resolved.json 为准。Token 存在/26字符、AES Key存在/43字符、SuiteID存在/18字符，运行与实际文件 Hash 匹配。SuiteID 匹配用户给定值。服务商 WECOM_CORP_ID、WECOM_RECEIVE_ID、WECOM_DATAZONE_CORPS_JSON 均缺失。凭据加密Key、Ark模型Key及知识开关存在且对应实际配置一致。未输出任何密钥。

目标企业当前授权 active/cancelled=false，AgentID=1000014，员工绑定2条；知识源34条且全部 imported；DataZone通知/回复结果/发送尝试均0。使用 READ ONLY 事务查询，无内容或密钥输出。48小时应用日志仅21行，无可归因本次后台验证的记录或已知错误码。其他历史 MarketClaw 槽/镜像存在，本轮只盘点不清理。磁盘可用约12.45GiB，内存可用约1.28GiB；不足旧35GiB发布门槛，不继承之前的容量例外。

## 回调根因和逐入口验收

两个 GET 实现均已存在，不是缺 GET。官方数据 URL 文档要求 URL验证的 receiveid 为服务商 CorpID；指令 URL 为 SuiteID。生产及 main 三个目标文件完全相同，数据 GET 错用 SuiteID，且缺服务商 CorpID。此代码/配置缺口已证实；因为无本次官方请求日志，不能将 INVALID_RECEIVER 当作截图失败的实测错误码。

program_notify 的官方 XML ToUserName 与密文后缀属于授权企业 CorpID。现有数据 POST 同样统一按 SuiteID，合成官方结构已复现 INVALID_RECEIVER。修复仅为 data + program_notify 开放签名和解密后的单一企业身份匹配，再由现有有效授权查询决定是否入库。重复/缺失/冲突身份、混入 InfoType、非 sys、过期、未知/撤销授权企业拒绝；指令 URL 保持 SuiteID，不接受该企业通知。

| 入口 | 本地真实 HTTP + 本地 PostgreSQL | 腾讯实际验收 |
|---|---|---|
| 数据 GET /api/wecom/events | PASS_TEST，服务商ID、AES、验签、原样明文echo | UNKNOWN；后台历史显示失败，未取得新请求 |
| 指令 GET /api/wecom/command | PASS_TEST，SuiteID、AES、验签、原样明文echo | UNKNOWN；暂无日志支持Token/AES/代理具体故障结论 |
| 数据 POST program_notify | PASS_TEST，有效授权入库、密文保存、重复仅1行、越权0写入 | UNKNOWN；生产仍旧代码，通知表0 |
| 指令 POST | 协议回归保持既有指令；本地HTTP拒绝企业通知 | UNKNOWN；不把历史suite ticket等同本轮验证 |

HTTP测试19项：两路径正确echo、错误签名/密文/接收方/缺参数，以及通知9场景。数据GET首次903ms、指令17ms；只证明本地此次测量，生产冷启动1秒预算仍需官方验证。未用普通浏览器打开生产回调判定通过。现有GET日志脱敏；POST验签拒绝尚无同级关联日志，是诊断限制，不猜日志结论。

官方依据：[数据回调90595](https://developer.work.weixin.qq.com/document/path/90595)、[指令90613](https://developer.work.weixin.qq.com/document/path/90613)、[URL验证90930](https://developer.work.weixin.qq.com/document/path/90930)、[程序通知99843](https://developer.work.weixin.qq.com/document/path/99843)、[程序通知接口99849](https://developer.work.weixin.qq.com/document/path/99849)。

## DataZone、48002与安全配置契约

负责人提供权限类别、SuiteID、AgentID和两个URL，不能证明正式版本、ProgramID、模型绑定及企业会话内容授权。当前后台页面自动化曾因无法可靠确认浏览器URL被停止，未绕过限制；正式应用版本/程序上线版本/当前ProgramID/模型绑定仍 UNKNOWN。历史ProgramID只作比对，禁止填回配置。历史21:13企业有效权限19项未包含DataZone，官方查询48002；本轮不反复请求，因为回调及绑定前置条件未改变。

WECOM_DATAZONE_CORPS_JSON 的真实应用契约是以授权企业 CorpID 为键；条目必须包含 programId、modelAbilityId、privateKeys（以 public_key_ver 字符串为键的对应RSA私钥），modelId 可选。配置不能以SuiteID或服务商CorpID为键，也不能使用其他企业密钥兜底。程序能力由代码固定为 knowledge_sync、prepare、start、result 四项。模型目标 marketclaw_smart_reply_v1 需当前后台真实绑定证据；不能仅凭历史名字声明可用。安全渠道是受保护 active运行文件及既有版本化发布机制，候选准备只记录字段契约，不生成猜测JSON、不写Git密钥、不修改生产配置。

当前仓库程序 program-config.json 为 v1.4.10-review 三能力，应用要求第四个知识同步能力；已保存的知识同步候选存在，但当前正式程序实际契约未知，所以不重复上传/发布。现行 DataZoneAnalysis 只有五字段，recommended_reply 30–150码点，没有独立三档和来源引用；UI 对重复回复只开放标准档并明确未提供引用，不可宣称三档+引用达成。应先读取当前有效程序契约再决定最小程序/应用修复。

## 实际业务链路

| 节点 | 真实验收状态 | 证据或限制 |
|---|---|---|
| 手机真实单聊→官方回调 | UNKNOWN | 无新官方请求和手机证据 |
| 验签/AES/接收方 | UNKNOWN（生产）；PASS_TEST（本地） | 修复未部署 |
| 当前企业/员工/external_userid | UNKNOWN | DB授权与2员工绑定为只读PASS，不能证明当前手机会话 |
| DataZone有效会话权限 | FAIL（最近一次真实权限检查） | 48002，尚未定位后台正式版本/绑定具体缺项 |
| DataZone真实读取 | UNKNOWN/运行配置缺失 | 通知0，配置缺失 |
| 企业知识存储 | PASS（目标企业34条imported） | 内容未读取，非专区检索成功 |
| 知识检索 | PASS_TEST | 修复明确主题漏召回，真实专区同步未知 |
| 模型调用 | UNKNOWN | Ark配置存在不能证明专区模型运行成功 |
| 三档独立回复+引用 | FAIL（当前受审契约能力缺口） | 五字段不包含三档/引用 |
| 手机展示 | UNKNOWN | 无本轮真实返回/手机验收 |
| 人工发送 | UNKNOWN/未执行 | UI为安全复制，服务端发送封闭；不自动发送 |

## 修复变更记录与验证

运行修改仅3文件：events路由区分通知并检查捕获结果；callback-service-adapter区分数据GET接收方和严格企业通知POST；knowledge-mvp保留完整因果/方法主题的精确正文匹配。指令路由、数据库结构、权限、授权、依赖、模型和部署脚本不变。脚本/文档/CI变化为协议回归、真实本地HTTP测试、已有安全门槛新增本候选的精确文件清单与冻结应用身份；没有移除旧门槛或依赖升级。

已完成：原协议测试PASS（含16项GET诊断、6项接收方和4项路由断言）；通知协议/隔离及知识/会话/授权相关58项PASS；知识MVP内存适配验收PASS；TypeScript noEmit PASS；Next16.4.3 webpack完整构建PASS；真实本地HTTP+PostgreSQL19项PASS；范围回归41项PASS；依赖安全契约及21项负例PASS。默认Turbopack因复用node_modules目录联接超出根目录失败，未改依赖或配置，使用Next官方webpack选项；云端标准构建待真实CI核验。GitHub CI/Release Gate状态以实际运行链接及唯一Master后续记录为准，本文封存时尚未提交，不能提前写通过。

CHANGE_SCOPE：精确18路径见 scripts/callback-datazone-audit-scope.json；API只改变合法回调接收和拒绝非法通知；DATABASE_CHANGE=NONE；客户数据、授权、密钥、权限、依赖、基础设施无变更；无附带重构。与生产发布差异还包含未部署main，发布前必须另行审计全部差异。

候选 v1.4.35-callback-audit-test（测试标识，未创建正式tag），运行冻结7f711c8。PR须保持Draft，不能以测试替代负责人真实验收。代码回退可撤销候选提交；生产本轮无修改，当前v1.4.33保持。后续部署需明确版本/Commit和范围的审批，并重新确认实际候选与回退镜像/备份；本轮未执行恢复演练，ROLLBACK_READY不能提前标为通过。

## 继续入口

先完成新PR的真实CI和代码审查，再申请精确版本与最小配置范围的发布审批。部署并补齐经核实的服务商身份后，由可访问后台发起两个官方验证并关联脱敏日志；通过后核对当前正式应用/ProgramID/模型/会话授权，只进行一次有依据的有效权限查询。当前程序契约核实前不填历史ProgramID、不上线知识候选、不重装、不扩权。最后完成真实单聊→当前客户/员工→专区读取→知识→三档及引用→员工手机→人工确认的负责人验收。
