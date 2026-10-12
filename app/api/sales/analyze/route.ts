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
import { SMART_REPLY_CAPABILITY, applySmartReplyStageContext, smartReplyCustomerContext, smartReplyIntentLabel, smartReplyJudgment } from "@/lib/smart-reply";
import { randomUUID } from "node:crypto";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const actor = await requireApplicationIdentity();
    const body = await salesRequest(request);
    if (typeof body?.customerId !== "string" || typeof body?.communication !== "string" || !body.communication.trim() || body.communication.length > 4000) throw new SalesFlowError("INVALID_INPUT", 400, "请输入最多4000字的沟通内容");
    const requestedSessionId = typeof body?.analysisSessionId === "string" ? body.analysisSessionId.trim() : "";
    if (requestedSessionId && !/^[a-zA-Z0-9-]{8,80}$/.test(requestedSessionId)) throw new SalesFlowError("INVALID_INPUT", 400, "分析会话标识无效");
    const analysisSessionId = requestedSessionId || randomUUID();
    const customer = await salesCustomer(actor, body.customerId);
    const history = await followupHistory(actor, customer.id);
    let knowledgeUnavailable = false;
    const confirmedHistory = [
      customer.lastCommunication,
      ...history.confirmed.slice(0, 3).map(item => confirmedText(item.fields)),
      ...history.previousRecords.slice(0, 3).map(item => [item.originalCommunication, item.actionTaken, item.nextAction].filter(Boolean).join("；"))
    ].filter(Boolean).join("\n").slice(0, 12000);
    let generated;
    try {
      generated = await runWithAiUsageContext({
        enterpriseId: actor.enterpriseId, memberId: actor.userId, memberName: actor.userName, memberRole: actor.role,
        feature: "smart_reply", operationSource: "enterprise", actualOperator: actor.userId
      }, async () => {
        const input = { enterpriseId: actor.enterpriseId, customerId: customer.id, businessPackId: customer.businessPackId,
          communication: body.communication, confirmedHistory, onKnowledgeUnavailable: () => { knowledgeUnavailable = true; } };
        return {
          analysis: await analyzeCustomer(input),
          generationMode: "STANDARD" as const,
          fallbackReason: null
        };
      });
    } catch { throw new SalesFlowError("AI_UNAVAILABLE", 503, "AI建议暂时无法生成，客户档案和跟进记录仍可使用"); }
    const generationMode = generated.generationMode;
    const analysis = applySmartReplyStageContext(generated.analysis, customer.currentStage?.label || customer.stage);
    const materials = await prisma.arsenalItem.findMany({ where: { id: { in: analysis.recommendedArsenalIds },
      enterpriseId: actor.enterpriseId, businessPackId: customer.businessPackId, ...availableArsenalWhere() },
      select: { id: true, title: true, category: true, description: true, script: true, sourceAssetId: true, contentJson: true,
        relatedStage: { select: { value: true, label: true } } } });
    return NextResponse.json({ analysisSessionId, analysis, materials: materials.map(({ contentJson, script, relatedStage, ...item }) => ({ ...item, analysisSessionId,
      ...parseArsenalSolutionContent(contentJson), applicableStage: relatedStage?.label ?? "", applicableStageCode: relatedStage?.value ?? "",
      // Imported assets retain their existing live authorization + human-copy workflow.
      script: !item.sourceAssetId && isCustomerSendableScript(script) ? script : "", url: item.sourceAssetId ? "" : arsenalResourceUrl(contentJson)
    })), smartReply: {
      ...SMART_REPLY_CAPABILITY,
      analysisSessionId,
      sessionBindings: {
        primaryQuestion: analysisSessionId,
        shortReply: analysisSessionId,
        standardReply: analysisSessionId,
        detailedReply: analysisSessionId,
        customerJudgment: analysisSessionId,
        intent: analysisSessionId,
        mainIssue: analysisSessionId,
        nextAction: analysisSessionId,
        citations: analysisSessionId,
        recommendedAssets: analysisSessionId,
        advisor: analysisSessionId
      },
      generationMode,
      fallbackReason: generated.fallbackReason,
      primaryQuestion: body.communication.trim(),
      customerReply: analysis.replies,
      customerJudgment: {
        intent: smartReplyIntentLabel(analysis),
        stage: customer.currentStage?.label || customer.stage,
        mainIssue: analysis.realNeed,
        opportunity: analysis.possibility,
        risk: analysis.risks[0] ?? ""
      },
      nextAction: { action: analysis.recommendedAction, reason: analysis.strategy, suggestedTime: "" },
      internalSummary: analysis.summary,
      citations: analysis.knowledgeCitations ?? [],
      intentLabel: smartReplyIntentLabel(analysis),
      judgment: smartReplyJudgment(analysis),
      customerContext: smartReplyCustomerContext(customer),
      knowledgeSourceCount: analysis.knowledgeCitations?.length ?? 0,
      weaponCount: materials.length
    }, warning: knowledgeUnavailable ? "KNOWLEDGE_UNAVAILABLE" : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return salesError(error); }
}
