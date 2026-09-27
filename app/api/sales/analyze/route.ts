import { salesRequest } from "@/lib/sales/request";
import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { analyzeCustomer, arsenalResourceUrl } from "@/lib/battle-store";
import { isCustomerSendableScript } from "@/lib/internal-metadata-guard";
import { followupHistory, salesCustomer } from "@/lib/sales/followup-store";
import { confirmedText } from "@/lib/sales/conversation";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";
import { availableArsenalWhere } from "@/lib/integration/arsenal-access";
import { prisma } from "@/lib/prisma";
import { runWithAiUsageContext } from "@/lib/ai/usage-ledger";
import { parseArsenalSolutionContent } from "@/lib/arsenal-solution";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const actor = await requireApplicationIdentity();
    const body = await salesRequest(request);
    if (typeof body?.customerId !== "string" || typeof body?.communication !== "string" || !body.communication.trim() || body.communication.length > 4000) throw new SalesFlowError("INVALID_INPUT", 400, "请输入最多4000字的沟通内容");
    const customer = await salesCustomer(actor, body.customerId);
    const history = await followupHistory(actor, customer.id);
    let knowledgeUnavailable = false;
    let analysis;
    try {
      analysis = await runWithAiUsageContext({
        enterpriseId: actor.enterpriseId, memberId: actor.userId, memberName: actor.userName, memberRole: actor.role,
        feature: "smart_reply", operationSource: "enterprise", actualOperator: actor.userId
      }, () => analyzeCustomer({ enterpriseId: actor.enterpriseId, customerId: customer.id, businessPackId: customer.businessPackId,
        communication: body.communication, confirmedHistory: history.confirmed.map(item => confirmedText(item.fields)).join("\n").slice(0, 12000),
        onKnowledgeUnavailable: () => { knowledgeUnavailable = true; } }));
    } catch { throw new SalesFlowError("AI_UNAVAILABLE", 503, "AI建议暂时无法生成，客户档案和跟进记录仍可使用"); }
    const materials = await prisma.arsenalItem.findMany({ where: { id: { in: analysis.recommendedArsenalIds },
      enterpriseId: actor.enterpriseId, businessPackId: customer.businessPackId, ...availableArsenalWhere() },
      select: { id: true, title: true, category: true, description: true, script: true, sourceAssetId: true, contentJson: true,
        relatedStage: { select: { value: true, label: true } } } });
    return NextResponse.json({ analysis, materials: materials.map(({ contentJson, script, relatedStage, ...item }) => ({ ...item,
      ...parseArsenalSolutionContent(contentJson), applicableStage: relatedStage?.label ?? "", applicableStageCode: relatedStage?.value ?? "",
      // Imported assets retain their existing live authorization + human-copy workflow.
      script: !item.sourceAssetId && isCustomerSendableScript(script) ? script : "", url: item.sourceAssetId ? "" : arsenalResourceUrl(contentJson)
    })), warning: knowledgeUnavailable ? "KNOWLEDGE_UNAVAILABLE" : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return salesError(error); }
}
