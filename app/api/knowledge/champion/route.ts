import { NextResponse } from "next/server";
import { requireApplicationIdentity } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";
import { championCommand, championStorageAvailable, listChampionCases, listChampionStrategies, listTrainingAttempts, trainingCommand } from "@/lib/knowledge/champion-service";
import { salesRequest } from "@/lib/sales/request";
import { salesError, SalesFlowError } from "@/lib/sales/api-error";
export const dynamic = "force-dynamic";
async function requireChampionStorage() {
  if (!await championStorageAvailable(prisma)) {
    throw new SalesFlowError("CHAMPION_STORAGE_REQUIRED", 503, "销冠案例和训练的数据结构尚未准备。已有资料保持原样。");
  }
}
export async function GET(request: Request) {
  try {
    const actor = await requireApplicationIdentity();
    await requireChampionStorage();
    const training = new URL(request.url).searchParams.get("mode") === "training";
    const items = await listChampionCases(actor, training);
    const reviewers = actor.role === "admin" && !training ? await prisma.user.findMany({ where: { enterpriseId: actor.enterpriseId, enabled: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" }, take: 200 }) : [];
    const attempts = training ? await listTrainingAttempts(actor) : [];
    const strategies = training ? [] : await listChampionStrategies(actor.enterpriseId);
    return NextResponse.json({ items, reviewers, attempts, strategies, actor: { userId: actor.userId, role: actor.role } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return salesError(error); }
}
export async function POST(request: Request) {
  try {
    const actor = await requireApplicationIdentity();
    await requireChampionStorage();
    const body = await salesRequest(request);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new SalesFlowError("INVALID_INPUT", 400, "请求格式无效");
    const result = body.training === true ? await trainingCommand(actor, body) : await championCommand(actor, body);
    return NextResponse.json({ result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return salesError(error); }
}
