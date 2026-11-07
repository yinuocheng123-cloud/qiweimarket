# DATA_CALLBACK_RECEIVER_20261107

Date: 2026-11-07 Asia/Shanghai. Author: Codex. Status: LOCAL_VALIDATED_CANDIDATE; production remains v1.4.29.

## Objective and actual evidence

Fix only the real data callback URL verification failure. No installation test, authorization, database change, credential rotation or production configuration change is part of this candidate. Completion still requires Tencent's real URL validation result; local tests cannot supply it.

The owner performed one data URL validation at approximately 12:22 CST. Production logs in the 12:15 onward window contain a GET /api/wecom/events at 12:20:58.977, correlation e95cc33a-2e62-405f-984a-5957f7f02850, phase receiver, INVALID_RECEIVER, HTTP 403, rounded handler elapsed 0 ms. This is the available matching observation, not an invented exact match to the owner's approximate timestamp. The deployed verifier reaches this branch only after signature verification and AES decoding pass. No challenge, plaintext, key or signature was logged or recovered. Proxy HTTP access logging is disabled; Caddy has no access logger and returned no logs for the 12:15–12:25 window. Thus proxy status/timing and Tencent end-to-end elapsed time remain UNKNOWN. Absence of proxy logs is not evidence of non-arrival.

Production selects WECOM_SUITE_ID. WECOM_CORP_ID, WECOM_RECEIVE_ID and WECOM_PROVIDER_CORP_ID are absent. The suite matches the approved application; no credential values were returned. Both routes proxy through the existing MarketClaw active upstream.

Official primary documentation fetched successfully via HTTP on November 7:
- https://developer.work.weixin.qq.com/document/path/90595 — data URL validation uses the provider's CorpID; ordinary data events use the authorized enterprise's identity. The provider is not the Yuanpei customer.
- https://developer.work.weixin.qq.com/document/path/90613 — instruction callbacks use SuiteID.
- https://developer.work.weixin.qq.com/document/path/90930 — verify signature, decrypt echostr, return the exact plaintext within one second, without quotes/BOM/newline. Our handler-only measurement does not prove the one-second external requirement.

Root cause: data GET incorrectly shared the instruction receiver selection. No verified provider CorpID is currently configured; do not guess it or trust a request-selected identity.

## CHANGE_SCOPE / DATABASE_CHANGE

- app/api/wecom/events/route.ts: select data URL verification explicitly in GET only.
- lib/wecom/callback-service-adapter.ts: data URL verification strictly uses server-configured WECOM_CORP_ID, representing the officially confirmed provider CorpID. Missing identity fails closed. No SuiteID/RECEIVE_ID fallback, URL-selected identity or arbitrary receiver acceptance for this path.
- scripts/wecom-callback-protocol-acceptance.js: provider/suite separation, missing configuration, forged query identity, wrong enterprise, unchanged instruction contract, plaintext response and redaction assertions.
- Existing CI scope/dependency checks select an exact eleven-file candidate (including the owner-requested Master identity index), frozen runtime commit 50895358d63d599f353918564f856e99b77c197b, baseline 8d535fb615d99c6ffdfc0b6ae6ed65c0e0a21791. Historical profiles, default capacity rules and all checks remain intact. Test version v1.4.30-data-callback-test is not an official release/tag approval.
- This record and version index provide traceability. No unrelated refactoring.

DATABASE_CHANGE=NONE. Both POST route bodies and the command route are unchanged (Git-normalized line endings). POST's verifier retains its prior configuration and exact identity behavior. This fix does not claim to solve or change authorized-enterprise event POST identity semantics. No auth mode, state, Cookie, test_pending, notification consumer or tenant boundary change. Existing package/lock and release tooling remain unchanged.

## Actual validation

- Existing protocol assertions PASS; sixteen paired GET diagnostic scenarios PASS; six added adapter identity assertions and four added route identity scenarios PASS.
- Full TypeScript no-emit and production build PASS.
- Six actual HTTP requests to the local production-mode Next server PASS: provider data challenge 200; SuiteID/customer data challenges 403; wrong signature 403; original suite instruction challenge 200; provider identity on instruction route 403. Exact UTF-8 plaintext, unique correlation header and no private values in captured logs verified. Local timings 38/15/12/12/18/12 ms; these are synthetic local challenges, not Tencent acceptance.
- Local server bound only 127.0.0.1:3239, used synthetic credentials and an unreachable synthetic database URL, notification worker disabled, then stopped. No production data used.
- Initial direct Git-blob/disk POST comparison detected Windows line-ending differences. Normalizing CRLF to Git LF confirms no POST source change; no failed check is relabelled as a byte-level match.

Cloud CI/Release Gate and final candidate SHA are recorded when finished, without changing the frozen runtime. Production has not received this fix. The owner was asked once to provide the official provider enterprise name/CorpID, without keys or another validation click. That identity and an explicitly bound new release approval are required before production promotion. Never reuse v1.4.29's consumed capacity receipt. Rollback is the retained approved v1.4.29 application/configuration; no database restore or authorization-state restoration.

## Related Versions / original context read

- 2026-11-06-v1429-deployment-binding: exact artifact/one-use exception cannot authorize a different fix; preserve actual backup and rollback requirements.
- 2026-11-05-wecom-callback-observation: reuse deployed correlation and redaction logging; real evidence now identifies receiver rejection, not signature failure.
- 2026-11-05-v1428-deployment-repair: preserve deployment/auth lifecycle and rollback without restoring business data.
- 2026-10-28-wecom-callback-ack-recovery: preserve durable POST ACK and notification processing; no recovery or old-code consumption here.

UNIQUE_GOAL=腾讯数据回调URL真实校验成功
DEVIATION_VALUE=0
DEVIATION_STATUS=DATA_GET_ONLY
GOAL_PROGRESS=真实403接收方拒绝已定位，最小候选本地验证通过
PROGRESS_DELTA=从未知错误转为有官方协议和真实日志支撑的修复
已完成=定位、最小修复、协议回归、构建和真实本地HTTP验证
BLOCKER=服务商官方CorpID及正式修订发布身份尚待落实；腾讯真实成功未验证
NEXT_SINGLE_ACTION=完成候选云端检查并绑定已核实的服务商身份

## Recovered provider identity

2026-11-07: the owner correctly required historical recovery instead of asking again. This supersedes the missing-provider-identity blocker above; no production configuration was modified.

| Identity | Exact value | Evidence and classification |
| --- | --- | --- |
| Provider brand | 创始记科技 | Official provider-information page, 2026-10-24 08:32:51 CST |
| Provider legal name | 杭州创始记科技发展有限公司 | Same official page |
| Provider CorpID | wwabcb206414b351ae | Same page explicitly labels CorpID; not a customer identity |
| Yuanpei authorized CorpID | wpBti9DwAAgfIfuGKWQFjrS5xVr0N42w | Existing Master and Yuanpei acceptance records; distinct customer |
| Yuanpei Tenant | cmuhz51bl0000ox0rj6jluaqv | Platform enterprise identifier, not Tencent CorpID |
| MarketClaw SuiteID | wwae11000262742fc3 | Application identity, not any enterprise CorpID |
| 优势文化／整木智库 CorpID | wwfa24a4e1df33d34a | 2026-09-23 owner-confirmed record in 2026-09-21-v113-production-release.md; not provider |
| 优势文化 encrypted authorization ID | wpBti9DwAAIl5TZJ5Kggk0NjCoyQ_qAw | docs/acceptance/20260923-zhengmu-authoritative-auth-info.json under workspace root; not provider |
| 杭育 CorpID | ww364278ed8f2b9484 | Same September owner-confirmed record; not provider |

Primary historical source: `C:/Users/Administrator/.codex/sessions/2026/10/22/rollout-2026-10-22T18-28-17-01a16327-7fe2-7b23-98ba-d70b78355539.jsonl.zst`, decompressed JSONL line 3606, timestamp `2026-10-24T00:32:51.877Z`, function output call `call_74b3851ee900445284d02fba721a6e82`, `payload.output[1].text`. The preceding browser operation at line 3603 clicked the exact link 服务商信息 and read the DOM snapshot. Earlier tab state points to `https://open.work.weixin.qq.com/wwopen/developers/home`. The source is an actual official-page tool result, not an assistant's inferred identity or a new unsupported API call.

Credential-free excerpt:

```text
- text: 创始记科技
- generic: 杭州创始记科技发展有限公司
- generic: CorpID
- generic: wwabcb206414b351ae
```

Compressed source SHA-256: `24c990dafa45171210bb81721af096f9e19da271d8d44eca2674d20114c7be41`. Exact decompressed line UTF-8 SHA-256 (without newline): `7bc49e68814596eb0693655058a4b5af24f114a5a2ca099db5af175d20e776e1`.

Independent older corroboration: 2026-08-27 21:29:41 CST official backend observation in `sessions/2026/08/26/rollout-2026-08-26T08-25-39-01a03b75-5118-7023-b97f-849ac034bb0b.jsonl.zst`, line 12533, contains matching corp_full_name and encode_corp_id. October 15 `market15` reply also records the same provider identity, but that reply is secondary and is not substituted for the October 24 raw page.

Recovery coverage: current Master/operations/acceptance/version records and other existing MarketClaw checkouts/archive text; identity-bearing workspace evidence; ChatGPT 企业微信第三方开发 and 原配精材Master; Codex market17/market15/market18; 34 uncompressed sessions matching the provider name; 765 compressed sessions inspected with 487 selected by the MarketClaw workspace metadata, decoded only in memory. Existing screenshot/attachment locations were inventoried; the decisive source is the official DOM record, so no new screenshot or backend login was required. Git history search across available refs and the current docs/Master found no provider CorpID value before this append. Local protected backup directories denied unelevated enumeration of some contents; they were not decrypted or treated as missing evidence, and no backup access was needed after the authoritative source was recovered.

Why it was missed: the older tasks were stored as compressed `.jsonl.zst`, outside the initial plain-text search; the current Master had indexed Yuanpei and SuiteID but had not indexed this provider page. This is a retrieval/indexing omission, not evidence the owner never supplied it. The Master now links this exact source and hash; no secrets, account contacts or unrelated page data are copied into project records.

Candidate 077f68d4f09ef5751d0cfea8bba9c66df4bd2eee passed CI 42338894766 (9/9) and Release Gate 42338894733 with every required step successful. This identity/Master follow-up changes documentation and exact scope declarations only, not the locally validated runtime; its final-head checks must be recorded separately. Production remains v1.4.29, provider configuration unchanged, Tencent successful verification still pending.
