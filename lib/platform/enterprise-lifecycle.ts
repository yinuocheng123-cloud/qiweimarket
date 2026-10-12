import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  calculateEnterpriseExpireAt,
  enterpriseIsUsable,
  type EnterpriseSourceType,
  type EnterpriseType
} from "@/lib/platform/enterprise-lifecycle-contract";

export type EnterpriseLifecycleAction = "update_profile" | "disable" | "restore" | "archive" | "request_delete";

export class EnterpriseLifecycleError extends Error {
  constructor(public readonly code: "ENTERPRISE_NOT_FOUND" | "INVALID_TRANSITION") {
    super(code);
    this.name = "EnterpriseLifecycleError";
  }
}

export async function updateEnterpriseLifecycle(input: {
  enterpriseId: string;
  action: EnterpriseLifecycleAction;
  enterpriseName?: string;
  enterpriseType?: EnterpriseType;
  sourceType?: EnterpriseSourceType;
  serviceDurationDays?: number;
}) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 FROM "Enterprise" WHERE "id" = ${input.enterpriseId} FOR UPDATE`;
    const enterprise = await tx.enterprise.findUnique({
      where: { id: input.enterpriseId },
      select: {
        id: true,
        enterpriseStatus: true,
        activatedAt: true,
        deletionRequestedAt: true
      }
    });
    if (!enterprise) throw new EnterpriseLifecycleError("ENTERPRISE_NOT_FOUND");

    if (input.action === "update_profile") {
      const enterpriseName = input.enterpriseName?.trim() ?? "";
      if (!enterpriseName || enterpriseName.length > 120 || !input.enterpriseType || !input.sourceType || !input.serviceDurationDays) {
        throw new EnterpriseLifecycleError("INVALID_TRANSITION");
      }
      return tx.enterprise.update({
        where: { id: enterprise.id },
        data: {
          name: enterpriseName,
          enterpriseType: input.enterpriseType,
          sourceType: input.sourceType,
          serviceDurationDays: input.serviceDurationDays,
          expireAt: calculateEnterpriseExpireAt(enterprise.activatedAt, input.serviceDurationDays)
        },
        select: { id: true, name: true, enterpriseStatus: true, enterpriseType: true, serviceDurationDays: true, expireAt: true, sourceType: true, deletionRequestedAt: true }
      });
    }

    if (input.action === "disable" && enterpriseIsUsable(enterprise.enterpriseStatus)) {
      await tx.platformImpersonationSession.updateMany({
        where: { enterpriseId: enterprise.id, endedAt: null },
        data: { endedAt: new Date() }
      });
      return tx.enterprise.update({
        where: { id: enterprise.id },
        data: { enterpriseStatus: "disabled" },
        select: { id: true, enterpriseStatus: true, enterpriseType: true, serviceDurationDays: true, expireAt: true, sourceType: true, deletionRequestedAt: true }
      });
    }

    if (input.action === "restore" && (enterprise.enterpriseStatus === "disabled" || enterprise.enterpriseStatus === "archived")) {
      return tx.enterprise.update({
        where: { id: enterprise.id },
        data: { enterpriseStatus: "active", deletionRequestedAt: null },
        select: { id: true, enterpriseStatus: true, enterpriseType: true, serviceDurationDays: true, expireAt: true, sourceType: true, deletionRequestedAt: true }
      });
    }

    if (input.action === "archive" && enterprise.enterpriseStatus !== "archived") {
      await tx.platformImpersonationSession.updateMany({
        where: { enterpriseId: enterprise.id, endedAt: null },
        data: { endedAt: new Date() }
      });
      return tx.enterprise.update({
        where: { id: enterprise.id },
        data: { enterpriseStatus: "archived" },
        select: { id: true, enterpriseStatus: true, enterpriseType: true, serviceDurationDays: true, expireAt: true, sourceType: true, deletionRequestedAt: true }
      });
    }

    if (input.action === "request_delete" && enterprise.enterpriseStatus === "archived" && !enterprise.deletionRequestedAt) {
      return tx.enterprise.update({
        where: { id: enterprise.id },
        data: { deletionRequestedAt: new Date() },
        select: { id: true, enterpriseStatus: true, enterpriseType: true, serviceDurationDays: true, expireAt: true, sourceType: true, deletionRequestedAt: true }
      });
    }

    throw new EnterpriseLifecycleError("INVALID_TRANSITION");
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
