import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { parseArsenalSolutionContent } from "@/lib/arsenal-solution";
import { SALES_SCENES, withArsenalSalesScenes } from "@/lib/arsenal-recommendation";
import { arsenalResourceUrl } from "@/lib/battle-store";
import { availableArsenalWhere } from "@/lib/integration/arsenal-access";
import { isCustomerSendableScript } from "@/lib/internal-metadata-guard";
import { prisma } from "@/lib/prisma";
import { salesError } from "@/lib/sales/api-error";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireApplicationIdentity();
    const [items, stages] = await Promise.all([
      prisma.arsenalItem.findMany({
        where: { enterpriseId: actor.enterpriseId, ...availableArsenalWhere() },
        orderBy: { title: "asc" },
        take: 200,
        select: {
          id: true, title: true, category: true, description: true, script: true, contentJson: true,
          sourceAssetId: true, relatedStage: { select: { id: true, value: true, label: true } }
        }
      }),
      prisma.stageOption.findMany({
        where: { enterpriseId: actor.enterpriseId, enabled: true },
        orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
        select: { id: true, value: true, label: true, goal: true, description: true }
      })
    ]);
    return NextResponse.json({ items: items.map(({ contentJson, script, relatedStage, ...item }) => withArsenalSalesScenes({
      ...item,
      ...parseArsenalSolutionContent(contentJson),
      applicableStage: relatedStage?.label ?? "",
      applicableStageCode: relatedStage?.value ?? "",
      script: !item.sourceAssetId && isCustomerSendableScript(script) ? script : "",
      url: item.sourceAssetId ? "" : arsenalResourceUrl(contentJson)
    })), salesScenes: SALES_SCENES, customerStages: stages.map((stage, index) => ({
      code: stage.value,
      name: stage.label,
      goal: stage.goal,
      customerStatusDescription: stage.description,
      recommendedWeapons: items.filter(item => item.relatedStage?.id === stage.id).map(item => ({ id: item.id, name: item.title })),
      nextStage: stages[index + 1] ? { code: stages[index + 1].value, name: stages[index + 1].label } : null
    })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return salesError(error);
  }
}
