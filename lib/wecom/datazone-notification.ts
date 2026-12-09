import { prisma } from "@/lib/prisma";
import { configuredSuiteId } from "@/lib/wecom/configuration";
import { opaqueHash } from "@/lib/wecom/datazone-client";
import { encryptWecomCredential } from "@/lib/wecom/secret-store";

function xmlValue(xml: string, names: string[]) {
  const values: string[] = [];
  for (const name of names) {
    const matches = [...xml.matchAll(new RegExp(`<${name}>\\s*(?:<!\\[CDATA\\[([^\\]]+)\\]\\]>|([^<]+))\\s*</${name}>`, "gi"))];
    if (matches.length > 1) return "";
    const match = matches[0];
    const value = (match?.[1] || match?.[2] || "").trim();
    if (value) values.push(value);
  }
  return new Set(values).size === 1 ? values[0] : "";
}

// Only called with the XML returned by verifyWecomCallbackPost, never request JSON.
export function parseDataZoneNotification(xml: string, now = Date.now()) {
  if (xmlValue(xml, ["MsgType"]) !== "event" || xmlValue(xml, ["Event"]) !== "program_notify"
    || xmlValue(xml, ["FromUserName"]) !== "sys") return null;
  const corpId = xmlValue(xml, ["ToUserName"]);
  const notifyId = xmlValue(xml, ["NotifyId"]);
  // Legacy aliases must not override or disagree with the official enterprise field.
  for (const alias of ["AuthCorpId", "CorpId"]) {
    if (new RegExp(`<${alias}>`, "i").test(xml) && xmlValue(xml, [alias]) !== corpId) return null;
  }
  const timestamp = xmlValue(xml, ["CreateTime"]);
  if (!/^\d{1,12}$/.test(timestamp)) return null;
  const age = now / 1000 - Number(timestamp);
  if (age < -60 || age >= 600 || !corpId || !notifyId
    || Buffer.byteLength(corpId) > 128 || Buffer.byteLength(notifyId) > 128) return null;
  return { corpId, notifyId };
}

export async function captureDataZoneNotification(xml: string, observer?: (status: "INSERTED" | "DUPLICATE" | "ERROR") => void) {
  const observe = (status: "INSERTED" | "DUPLICATE" | "ERROR") => { try { observer?.(status); } catch { /* Diagnostics only. */ } };
  const suiteId = configuredSuiteId();
  const parsed = parseDataZoneNotification(xml);
  if (!suiteId || !parsed) return false;
  const { corpId, notifyId } = parsed;
  const authorization = await prisma.wecomAuthorization.findFirst({
    where: { suiteId, corpId, authorizationStatus: "active", cancelledAt: null, enterprise: { enterpriseStatus: "active" } },
    select: { enterpriseId: true }
  });
  if (!authorization) return false;
  const inserted = await prisma.wecomDataZoneNotification.createMany({
    data: [{
      enterpriseId: authorization.enterpriseId,
      suiteId,
      corpId,
      notifyIdHash: opaqueHash(`${suiteId}:${corpId}:${notifyId}`),
      notifyIdCiphertext: encryptWecomCredential(notifyId)
    }],
    skipDuplicates: true
  }).catch(error => { observe("ERROR"); throw error; });
  observe(inserted.count === 0 ? "DUPLICATE" : "INSERTED");
  return true;
}
