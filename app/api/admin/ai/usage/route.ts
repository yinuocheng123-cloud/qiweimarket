import { NextResponse } from "next/server";
import { requireAdminIdentity, AuthenticationRequiredError, AuthorizationRequiredError } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
type Period = "today" | "7d" | "month";

function periodStart(period: Period, now = new Date()) {
  const shanghai = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  if (period === "month") shanghai.setUTCDate(1);
  if (period === "7d") shanghai.setUTCDate(shanghai.getUTCDate() - 6);
  shanghai.setUTCHours(0, 0, 0, 0);
  return new Date(shanghai.getTime() - 8 * 60 * 60 * 1000);
}

type UsageRow = {
  memberId: string | null; memberName: string | null; feature: string;
  inputTokens: number | null; outputTokens: number | null; totalTokens: number | null;
  tokenStatus: string; estimatedCost: { toString(): string } | null; currency: string | null;
};

function aggregate(rows: UsageRow[]) {
  const tokenRows = rows.filter(row => row.tokenStatus === "AVAILABLE");
  const pricedRows = rows.filter(row => row.estimatedCost !== null);
  return {
    calls: rows.length,
    inputTokens: tokenRows.length ? tokenRows.reduce((sum, row) => sum + (row.inputTokens ?? 0), 0) : null,
    outputTokens: tokenRows.length ? tokenRows.reduce((sum, row) => sum + (row.outputTokens ?? 0), 0) : null,
    totalTokens: tokenRows.length ? tokenRows.reduce((sum, row) => sum + (row.totalTokens ?? 0), 0) : null,
    estimatedCost: pricedRows.length ? pricedRows.reduce((sum, row) => sum + Number(row.estimatedCost), 0) : null,
    currency: pricedRows[0]?.currency ?? null,
    unavailableTokenCalls: rows.length - tokenRows.length
  };
}

function grouped(rows: UsageRow[], key: (row: UsageRow) => string, label: (row: UsageRow) => string) {
  const buckets = new Map<string, { label: string; rows: UsageRow[] }>();
  for (const row of rows) {
    const id = key(row);
    const bucket = buckets.get(id) ?? { label: label(row), rows: [] };
    bucket.rows.push(row); buckets.set(id, bucket);
  }
  return Array.from(buckets, ([id, bucket]) => ({ id, label: bucket.label, ...aggregate(bucket.rows) }))
    .sort((left, right) => right.calls - left.calls || left.label.localeCompare(right.label, "zh-CN"));
}

export async function GET(request: Request) {
  try {
    const identity = await requireAdminIdentity();
    const searchParams = new URL(request.url).searchParams;
    const requested = searchParams.get("period");
    const requestedMemberId = searchParams.get("memberId")?.trim() || "";
    const period: Period = requested === "today" || requested === "7d" ? requested : "month";
    const start = periodStart(period);
    const visibleMembers = await prisma.user.findMany({
      where: { enterpriseId: identity.enterpriseId },
      orderBy: [{ enabled: "desc" }, { name: "asc" }],
      select: { id: true, name: true, role: true, enabled: true }
    });
    const selectedMember = requestedMemberId ? visibleMembers.find(member => member.id === requestedMemberId) : null;
    if (requestedMemberId && !selectedMember) {
      return NextResponse.json({ error: "成员不存在或不在当前企业权限范围内" }, { status: 403 });
    }
    const rows = await prisma.aiUsageEvent.findMany({
      where: {
        enterpriseId: identity.enterpriseId,
        createdAt: { gte: start },
        ...(selectedMember ? { memberId: selectedMember.id } : {})
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, memberId: true, memberName: true, memberRole: true, feature: true, provider: true, model: true,
        inputTokens: true, outputTokens: true, totalTokens: true, tokenStatus: true, estimatedCost: true, currency: true,
        latencyMs: true, status: true, knowledgeUsed: true, knowledgeCount: true, operationSource: true,
        actualOperator: true, createdAt: true
      }
    });
    return NextResponse.json({
      period,
      memberId: selectedMember?.id ?? null,
      start,
      notice: "AI用量自本版本上线后开始统计。",
      summary: {
        ...aggregate(rows),
        lastSuccessAt: rows.find(row => row.status === "success")?.createdAt ?? null
      },
      memberOptions: visibleMembers.map(member => ({ id: member.id, label: member.name, role: member.role, enabled: member.enabled })),
      members: grouped(rows, row => row.memberId ?? `source:${row.memberName ?? "unknown"}`, row => row.memberName ?? "未知成员").map(row => ({
        ...row,
        enabled: visibleMembers.find(member => member.id === row.id)?.enabled ?? null
      })),
      features: grouped(rows, row => row.feature, row => row.feature),
      recent: rows.slice(0, 20).map(row => ({
        ...row,
        estimatedCost: row.estimatedCost === null ? null : Number(row.estimatedCost)
      }))
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return NextResponse.json({ error: "请重新登录" }, { status: 401 });
    if (error instanceof AuthorizationRequiredError) return NextResponse.json({ error: "当前账号无访问权限" }, { status: 403 });
    throw error;
  }
}
