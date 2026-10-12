import { prisma } from "@/lib/prisma";
import { configuredSuiteId } from "@/lib/wecom/configuration";
import { getVerifiedExternalContact } from "@/lib/wecom/provider-client";
import { resolveOrCreateDefaultBusinessPackId } from "@/lib/battle-store";
import { SalesFlowError } from "@/lib/sales/api-error";

type Actor = { enterpriseId: string; userId: string };
// The browser identifies a contact; the server independently verifies its enterprise and member relationship.
export async function externalCustomerContext(actor: Actor, externalUserId: string, create = false) {
  if (!/^[A-Za-z0-9_@.-]{1,128}$/.test(externalUserId)) throw new SalesFlowError("CUSTOMER_CONTEXT_FAILED", 400, "客户标识无效");
  const bindings = await prisma.wecomEmployeeBinding.findMany({ where: {
    suiteId: configuredSuiteId(), enterpriseId: actor.enterpriseId, userId: actor.userId
  }, include: { authorization: true }, take: 2 });
  if (bindings.length !== 1) throw new SalesFlowError("MEMBER_FORBIDDEN", 403, "当前成员未绑定唯一的企业微信身份");
  const binding = bindings[0];
  if (binding.authorization.authorizationStatus !== "active" || binding.authorization.cancelledAt) {
    throw new SalesFlowError("AUTH_INVALID", 403, "企业授权失效，请联系管理员");
  }
  const contact = await getVerifiedExternalContact(binding.corpId, binding.wecomUserId, externalUserId);
  let customer = await prisma.customer.findUnique({ where: {
    enterpriseId_wecomExternalUserId: { enterpriseId: actor.enterpriseId, wecomExternalUserId: externalUserId }
  }, include: { businessPack: { select: { enabled: true } } } });
  if (customer && !customer.businessPack.enabled) throw new SalesFlowError("MEMBER_FORBIDDEN", 403, "客户所属资料包已停用");
  if (!customer && create) {
    customer = await prisma.$transaction(async tx => {
      const businessPackId = await resolveOrCreateDefaultBusinessPackId(actor.enterpriseId, tx);
      const firstStage = await tx.stageOption.findFirst({
        where: { enterpriseId: actor.enterpriseId, enabled: true },
        orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
        select: { id: true, value: true }
      });
      return tx.customer.upsert({ where: {
        enterpriseId_wecomExternalUserId: { enterpriseId: actor.enterpriseId, wecomExternalUserId: externalUserId }
      }, update: {}, create: {
        enterpriseId: actor.enterpriseId, businessPackId, currentStageId: firstStage?.id ?? null, wecomExternalUserId: externalUserId,
        source: "wecom", createdAt: new Date(), createdByUserId: actor.userId,
        name: contact.name || "企微客户（姓名暂不可用）", contact: contact.name || "待确认", stage: firstStage?.value ?? "new", coreNeed: "待确认", obstacle: "待确认",
        stakeholderRead: "待确认", lastCommunication: "", risk: "待确认", opportunity: "待确认", nextAction: "完成首次沟通"
      }, include: { businessPack: { select: { enabled: true } } } });
    });
  }
  return { status: customer ? "MATCHED" : "NEW_CUSTOMER", customerId: customer?.id ?? "",
    customerName: customer?.name ?? contact.name, externalUserId, conversationType: "external_contact",
    contextTimestamp: new Date().toISOString(), chatSource: "SALES_PROVIDED", automaticSendEnabled: false };
}
