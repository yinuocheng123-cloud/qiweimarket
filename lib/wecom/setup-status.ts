import { createPrivateKey } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { configuredSuiteId } from "@/lib/wecom/configuration";
import { providerDataZoneBinding, effectivePermissionNames } from "@/lib/wecom/datazone-runtime";
import { dataZoneConfiguration, resolveDataZoneConfiguration } from "@/lib/wecom/datazone-client";
import { getCorpAccessToken } from "@/lib/wecom/provider-client";

export type SetupCheck = { key: string; label: string; status: "configured" | "verified" | "required" | "unknown"; detail: string };
export type SetupSnapshot = { checks: SetupCheck[]; checkedAt: string | null; programId: string | null; modelAbilityId: string | null; modelId: string | null };
const present = (name: string) => Boolean(process.env[name]?.trim());

export function runtimeSetupChecks(corpId: string | null): SetupSnapshot {
  const checks: SetupCheck[] = [];
  const add = (key: string, label: string, okay: boolean, detail: string) => checks.push({ key, label, status: okay ? "configured" : "required", detail });
  add("provider", "服务商凭证", ["WECOM_SUITE_ID", "WECOM_SUITE_SECRET", "WECOM_CREDENTIAL_ENCRYPTION_KEY"].every(present), "由平台安全配置管理；实际取 Token 结果单独核验。");
  add("callback", "回调接收配置", ["WECOM_CORP_ID", "WECOM_CALLBACK_TOKEN", "WECOM_ENCODING_AES_KEY", "WECOM_APP_ORIGIN"].every(present), "需指令回调与数据回调均通过腾讯校验；参数存在不代表回调已成功。");
  let programId: string | null = null, modelAbilityId: string | null = null, modelId: string | null = null;
  let validKeys = false;
  try {
    const config = dataZoneConfiguration(corpId || "");
    programId = config.programId; modelAbilityId = config.modelAbilityId; modelId = config.modelId || null;
    const keys = Object.entries(config.privateKeys);
    validKeys = keys.length > 0 && keys.every(([version, pem]) => {
      const key = createPrivateKey(pem.replace(/\\n/g, "\n"));
      return /^[1-9]\d*$/.test(version) && key.asymmetricKeyType === "rsa" && (key.asymmetricKeyDetails?.modulusLength || 0) >= 2048;
    });
  } catch { /* Expose presence only. Never emit raw config or cryptographic errors. */ }
  add("program", "企业程序绑定", Boolean(programId), "需核对正式应用版本绑定的已上线程序；不会自动发布程序。");
  add("model", "模型绑定", Boolean(modelAbilityId && modelId), "模型能力与模型标识须来自已核验的服务商配置。");
  add("keys", "企业会话密钥", validKeys, "按当前企业与公钥版本选择；不使用其他企业的密钥。");
  checks.push({ key: "published", label: "正式版本生效", status: "unknown", detail: "待服务商后台确认应用正式版本及程序绑定。" },
    { key: "chat_permission", label: "会话内容数据权限", status: "unknown", detail: "尚未取得当前应用有效权限证据。" },
    { key: "knowledge_permission", label: "企业知识集权限", status: "unknown", detail: "仅核验当前权限，不自动扩大授权。" },
    { key: "token", label: "应用访问凭证获取", status: "unknown", detail: "待核验当前企业授权与 Token 获取链。" },
    { key: "member_scope", label: "会话授权成员范围", status: "unknown", detail: "应用可见范围不等于会话授权范围；须单独核验。" },
    { key: "auto_configuration", label: "企业运行配置", status: "unknown", detail: "待核验企业独立配置；不会替换已安装企业的密钥。" },
    { key: "events", label: "真实会话事件", status: "unknown", detail: "须由当前授权范围内的真实消息事件证明。" },
    { key: "toolbar", label: "统一聊天入口", status: "unknown", detail: "入口已生成；企业微信后台是否已添加须实际核验。" });
  return { checks, programId, modelAbilityId, modelId, checkedAt: null };
}

export async function readSetupSnapshot(enterpriseId: string, refresh = false): Promise<SetupSnapshot> {
  const suiteId = configuredSuiteId();
  const auths = await prisma.wecomAuthorization.findMany({ where: { suiteId, enterpriseId }, take: 2 });
  const auth = auths.length === 1 ? auths[0] : null;
  const snapshot = runtimeSetupChecks(auth?.corpId || null);
  if (!auth || auth.authorizationStatus !== "active" || auth.cancelledAt || !auth.agentId) return snapshot;
  // Presence and official observations remain separate. Decryption never reaches the UI.
  try {
    const config = await resolveDataZoneConfiguration(auth.corpId);
    const keys = Object.entries(config.privateKeys);
    const validKeys = keys.length > 0 && keys.every(([version, pem]) => {
      const key = createPrivateKey(pem.replace(/\\n/g, "\n"));
      return /^[1-9]\d*$/.test(version) && key.asymmetricKeyType === "rsa" && (key.asymmetricKeyDetails?.modulusLength || 0) >= 2048;
    });
    snapshot.programId = config.programId; snapshot.modelAbilityId = config.modelAbilityId; snapshot.modelId = config.modelId || null;
    for (const [key, okay] of [["program", !!config.programId], ["model", !!config.modelId && !!config.modelAbilityId], ["keys", validKeys]] as const) {
      const check = snapshot.checks.find(item => item.key === key)!; check.status = okay ? "configured" : "required";
    }
    snapshot.checks.find(item => item.key === "auto_configuration")!.status = "configured";
    snapshot.checks.find(item => item.key === "auto_configuration")!.detail = "当前企业的独立配置可以解析；真实运行尚须实际消息证明。";
  } catch {
    const row = await prisma.wecomDataZoneRuntime.findUnique({ where: { suiteId_corpId: { suiteId, corpId: auth.corpId } }, select: { enterpriseId: true, status: true } });
    const check = snapshot.checks.find(item => item.key === "auto_configuration")!;
    check.status = "required";
    check.detail = row?.enterpriseId === enterpriseId && ["key_outcome_unknown", "callback_outcome_unknown", "registering_key", "registering_callback"].includes(row.status)
      ? "官方配置结果尚未确认；平台需核查，系统不会盲目重试或轮换密钥。"
      : "企业运行绑定尚未就绪；平台核对程序、模型与独立密钥，管理员确认必要权限及成员范围。";
  }
  try {
    const provider = providerDataZoneBinding();
    if (provider) snapshot.checks.find(item => item.key === "published")!.detail = "已配置应用版本 " + provider.applicationVersion + "、程序版本 " + provider.programVersion + "；仍需服务商正式版本证据。";
  } catch { /* Invalid metadata is not evidence of a published version. */ }
  const latest = await prisma.accountAuditEvent.findFirst({ where: { enterpriseId, action: "wecom_setup_check", metadata: { path: ["authorizationRef"], equals: `${suiteId}:${auth.corpId}:${auth.agentId}:${auth.authorizedAt.toISOString()}` } }, orderBy: { createdAt: "desc" } });
  let evidence = latest?.metadata as { checks?: SetupCheck[] } | null;
  let checkedAt = latest?.createdAt ?? null;
  if (refresh && (!checkedAt || Date.now() - checkedAt.getTime() >= 300000)) {
    const checks: SetupCheck[] = [];
    try {
      const token = await getCorpAccessToken(auth.corpId);
      checks.push({ key: "token", label: "应用访问凭证获取", status: "verified", detail: "当前企业的应用 Token 获取成功，未显示或保存 Token。" });
      const response = await fetch(`https://qyapi.weixin.qq.com/cgi-bin/agent/get_permissions?access_token=${encodeURIComponent(token)}&agentid=${encodeURIComponent(auth.agentId)}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
      const payload = await response.json().catch(() => null);
      if (!response.ok || payload?.errcode !== 0 || (!payload.app_permissions && !payload.app_permissions_ext)) throw new Error("PERMISSIONS_UNAVAILABLE");
      const names = effectivePermissionNames(payload);
      for (const [key, label, name] of [["chat_permission", "会话内容数据权限", "datazone:data:chat"], ["knowledge_permission", "企业知识集权限", "datazone:data:knowledge_base"]]) {
        const exists = names.includes(name);
        checks.push({ key, label, status: exists ? "verified" : "required", detail: exists ? "官方当前应用有效权限列表包含此权限。" : "当前有效权限列表未包含此权限；须先核对正式应用版本，再由企业管理员确认必要授权。" });
      }
      const scopeResponse = await fetch(`https://qyapi.weixin.qq.com/cgi-bin/chatdata/get_corp_auth_info?access_token=${encodeURIComponent(token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", cache: "no-store", signal: AbortSignal.timeout(10000) });
      const scope = await scopeResponse.json().catch(() => null);
      if (scopeResponse.ok && scope?.errcode === 0 && Array.isArray(scope.auth_edition_list)) {
        const now = Math.floor(Date.now() / 1000);
        const effective = scope.auth_edition_list.filter((item: { edition: number; status: number; end_time: number }) => [2, 3].includes(item.edition) && [1, 3, 5].includes(item.status) && item.end_time > now);
        const memberCount = Math.max(0, ...effective.map((item: { auth_user_count?: number }) => Number.isSafeInteger(item.auth_user_count) ? item.auth_user_count! : 0));
        checks.push({ key: "member_scope", label: "会话授权成员范围", status: memberCount > 0 ? "verified" : "required", detail: memberCount > 0 ? "官方返回有效会话授权成员；每次读取仍须核验当前员工与客户关系。" : "当前有效会话授权人数为 0；企业管理员需为已确定的试点员工设置会话授权范围，不必重新安装或申请专区。" });
      }
    } catch {
      if (!checks.length) checks.push({ key: "token", label: "应用访问凭证获取", status: "unknown", detail: "本次未能完成官方核验；由平台检查授权与凭证链。" });
    }
    // Bind the observation to the precise authorization, so cancellation/regrant cannot reuse it.
    const current = await prisma.wecomAuthorization.findUnique({ where: { suiteId_corpId: { suiteId, corpId: auth.corpId } } });
    if (!current || current.enterpriseId !== enterpriseId || current.authorizationStatus !== "active" || current.cancelledAt || current.authorizedAt.getTime() !== auth.authorizedAt.getTime() || current.agentId !== auth.agentId) return snapshot;
    checkedAt = new Date(); evidence = { checks };
    await prisma.accountAuditEvent.create({ data: { enterpriseId, action: "wecom_setup_check", outcome: "observed", metadata: { authorizationRef: `${suiteId}:${auth.corpId}:${auth.agentId}:${auth.authorizedAt.toISOString()}`, checks } } });
  }
  if (checkedAt && Date.now() - checkedAt.getTime() < 300000 && Array.isArray(evidence?.checks)) {
    for (const result of evidence.checks) {
      const index = snapshot.checks.findIndex(item => item.key === result.key);
      if (index >= 0) snapshot.checks[index] = result;
    }
    snapshot.checkedAt = checkedAt.toISOString();
  }
  return snapshot;
}
