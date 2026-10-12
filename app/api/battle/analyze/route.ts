import { NextResponse } from "next/server";
import { analyzeCustomer } from "@/lib/battle-store";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { runWithAiUsageContext } from "@/lib/ai/usage-ledger";

const MAXIMUM_COMMUNICATION_CHARACTERS = 4_000;

export async function POST(request: Request) {
  const identity = await requireApplicationIdentity();
  const body = await request.json().catch(() => null);
  try {
    if (body?.enterpriseId && body.enterpriseId !== identity.enterpriseId) throw new Error("企业上下文不匹配");
    const communication = String(body?.communication || "").trim();
    if (!communication) throw new Error("请输入客户本轮沟通内容");
    if (communication.length > MAXIMUM_COMMUNICATION_CHARACTERS) throw new Error("本次沟通内容过长，请保留最近一轮关键原话（最多 4000 字）");
    const businessPackId = String(body?.businessPackId || "");
    const customerId = String(body?.customerId || "");
    const analysisSessionId = String(body?.analysisSessionId || "");
    const analysis = await runWithAiUsageContext({
      enterpriseId: identity.enterpriseId, memberId: identity.userId, memberName: identity.userName, memberRole: identity.role,
      feature: "smart_reply", operationSource: "enterprise", actualOperator: identity.userId
    }, () => analyzeCustomer({ enterpriseId: identity.enterpriseId, businessPackId, customerId, communication }));
    return NextResponse.json({ analysisSessionId, analysis });
  } catch (error) {
    const message = error instanceof Error ? error.message : "分析失败";
    const status = /企业上下文不匹配|不存在或不可访问|不属于当前 BusinessPack|客户不存在/.test(message) ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
