import { createHash, randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SalesFlowError } from "@/lib/sales/api-error";
import { privacyFilter, isPublicKnowledgeSafe } from "@/lib/conversation-analysis";
import { CHAMPION_CATEGORY, CHAMPION_TYPE, championExcerpt, matchesChampionCase, trainingFeedback, type ChampionCase, type ChampionData, type ChampionFields, type ChampionStrategy } from "@/lib/knowledge/champion-contract";
import { missingActualFollowupReply, readChampionFollowup, suggestFollowupTerms, suggestFollowupTitle, unresolvedFollowupFact } from "@/lib/knowledge/champion-followup";
import type { FollowupChampionDraft } from "@/lib/knowledge/champion-contract";
import { SALES_RULE_TYPES } from "@/lib/enterprise-operation-config";
import type { KnowledgeCitation } from "@/lib/types";

type Actor = { enterpriseId: string; userId: string; userName: string; role: string };
type Tx = Prisma.TransactionClient;
type Attempt = { id: string; caseId: string; caseRevision: number; snapshotJson: ChampionFields; answer: string | null; feedbackJson: ReturnType<typeof trainingFeedback> | null; submittedAt: Date | null; promotedCandidateId: string | null };
const fail = (message: string, status = 409): never => { throw new SalesFlowError("CHAMPION_CASE_INVALID", status, message); };
const admin = (actor: Actor) => { if (actor.role !== "admin") fail("仅企业管理员可以分配审核人、发布或下架", 403); };
const digest = (text: string) => createHash("sha256").update(text).digest("hex");

/** Keep existing knowledge and sales usable until both reviewed migrations are available. */
export async function championStorageAvailable(store: Pick<PrismaClient, "$queryRaw">) {
  const [state] = await store.$queryRaw<Array<{ ready: boolean }>>`
    SELECT to_regclass('"ChampionTrainingAttempt"') IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid=to_regclass('"KnowledgeCandidate"') AND attname='playbookJson' AND NOT attisdropped
      )
      AND 2=(
        SELECT COUNT(*) FROM pg_constraint
        WHERE conrelid=to_regclass('"KnowledgeCandidate"')
          AND conname IN ('KnowledgeCandidate_type_check','KnowledgeCandidate_status_check')
          AND convalidated AND position('CHAMPION_PLAYBOOK' in pg_get_constraintdef(oid))>0
      ) AS ready`;
  return state?.ready === true;
}
const safeNote = (value: unknown) => {
  const filtered = privacyFilter(String(value || "").trim().slice(0, 2000));
  if (!filtered.privacyChecked) fail("请先移除私有经营或个人信息", 400);
  return filtered.content;
};
function safeTitle(value: string) {
  const filtered = privacyFilter(value.trim());
  if (!filtered.privacyChecked || !filtered.content || filtered.content.length > 160) return fail("标题须脱敏、非空且不超过160字", 400);
  return filtered.content;
}

function fieldsFrom(value: unknown, privateNames: string[] = [], allowIncomplete = false): ChampionFields {
  if (!value || typeof value !== "object") return fail("请填写案例内容", 400);
  const input = value as Record<string, unknown>;
  const fields = {} as ChampionFields;
  for (const key of ["background", "scene", "question", "reply", "rationale", "conditions", "feedback", "evidence"] as const) {
    const raw = String(input[key] || (key === "feedback" ? "未记录" : "")).trim();
    if ((!raw && !(allowIncomplete && (key === "question" || key === "reply"))) || raw.length > 3000) fail(`请完整填写${key}，每项不超过3000字`, 400);
    const filtered = privacyFilter(raw, privateNames);
    if (!filtered.privacyChecked) fail("含客户私有经营或个人信息，请先脱敏后录入", 400);
    fields[key] = filtered.content;
  }
  for (const key of ["matchTerms", "contextTerms"] as const) {
    const terms = Array.isArray(input[key]) ? input[key] as unknown[] : String(input[key] || "").split(/[,，、\n]/);
    fields[key] = [...new Set(terms.map(v => {
      const filtered = privacyFilter(String(v).trim(), privateNames);
      if (!filtered.privacyChecked) fail("匹配词中含私有信息，请先脱敏", 400);
      return filtered.content;
    }).filter(Boolean))];
    if (fields[key].length > 12 || fields[key].some(v => v.length < 2 || v.length > 40)) fail("匹配词每项2至40字，最多12项", 400);
  }
  if (!allowIncomplete && !fields.matchTerms.length) fail("至少填写一个当前问题匹配词", 400);
  fields.testOnly = input.testOnly === true;
  return fields;
}
function strategySnapshot(rule: { id: string; ruleType: string; content: string }): ChampionStrategy | undefined {
  const type = SALES_RULE_TYPES.find(item => item.value === rule.ruleType);
  const description = rule.content.trim();
  if (!type || !description || !isPublicKnowledgeSafe(description)) return undefined;
  const heading = description.match(/^([^：:\n]{2,40})[：:]/)?.[1].trim();
  return { id: rule.id, name: heading || `${type.label} · ${description.slice(0, 36)}${description.length > 36 ? "…" : ""}`, description };
}

export async function listChampionStrategies(enterpriseId: string) {
  const rules = await prisma.salesRule.findMany({
    where: { enterpriseId, enabled: true },
    orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
    select: { id: true, ruleType: true, content: true }
  });
  return rules.flatMap(rule => {
    const strategy = strategySnapshot(rule);
    return strategy ? [strategy] : [];
  });
}

async function selectedStrategy(tx: Tx, actor: Actor, value: unknown, previous?: ChampionStrategy) {
  if (value === undefined) return previous;
  if (value === null) return undefined;
  if (typeof value !== "string" || !value || value.length > 120) return fail("预设沟通策略无效", 400);
  if (previous?.id === value) return previous;
  const rule = await tx.salesRule.findFirst({
    where: { id: value, enterpriseId: actor.enterpriseId, enabled: true },
    select: { id: true, ruleType: true, content: true }
  });
  const strategy = rule && strategySnapshot(rule);
  if (!strategy) return fail("预设沟通策略不存在或不可选", 404);
  return strategy;
}

function append(data: ChampionData, actor: Actor, action: string, note = "") {
  data.history.push({ action, actorId: actor.userId, actorName: actor.userName, revision: data.revision, note, at: new Date().toISOString() });
}
async function getCase(tx: Tx, actor: Actor, id: string, lock = false) {
  const rows = await tx.$queryRaw<ChampionCase[]>(Prisma.sql`SELECT "id", "title", "status", "playbookJson", "updatedAt" FROM "KnowledgeCandidate"
    WHERE "id"=${id} AND "enterpriseId"=${actor.enterpriseId} AND "candidateType"=${CHAMPION_TYPE} ${lock ? Prisma.sql`FOR UPDATE` : Prisma.empty}`);
  if (!rows[0]?.playbookJson) return fail("案例不存在或不可访问", 404);
  return rows[0];
}
async function saveCase(tx: Tx, actor: Actor, row: ChampionCase) {
  await tx.$executeRaw`UPDATE "KnowledgeCandidate" SET "playbookJson"=${JSON.stringify(row.playbookJson)}::jsonb,
    "title"=${row.title}, "content"=${championExcerpt(row.playbookJson.fields)}, "status"=${row.status}, "privacyChecked"=true, "updatedAt"=CURRENT_TIMESTAMP
    WHERE "id"=${row.id} AND "enterpriseId"=${actor.enterpriseId} AND "candidateType"=${CHAMPION_TYPE}`;
}
async function createCase(tx: Tx, actor: Actor, title: string, fields: ChampionFields, origin?: { caseId: string; attemptId: string } | { followupId: string }) {
  const followupId = origin && "followupId" in origin ? origin.followupId : undefined;
  const training = origin && "attemptId" in origin ? origin : undefined;
  const followupKey = followupId ? followupDuplicateKey(actor, followupId) : undefined;
  const cleanTitle = safeTitle(title);
  const data: ChampionData = { revision: 1, authorId: actor.userId, fields, strategyReviewerId: "", businessReviewerId: "", reviews: {}, history: [], ...(training ? { originCaseId: training.caseId, originAttemptId: training.attemptId } : {}), ...(followupId ? { originFollowupId: followupId } : {}) };
  append(data, actor, "create", followupId ? "由脱敏跟进记录沉淀" : training ? "由训练答卷转为候选，需重新双审核" : "录入脱敏候选");
  const row = await tx.knowledgeCandidate.create({ data: { enterpriseId: actor.enterpriseId, candidateType: CHAMPION_TYPE, title: cleanTitle,
    content: championExcerpt(fields), sourceType: followupId ? "champion_followup" : training ? "champion_training" : fields.testOnly ? "synthetic_test" : "manual_redacted", sourceRef: followupId || training?.attemptId || actor.userId,
    suggestedTags: fields.matchTerms, duplicateKey: followupKey || (training ? `champion-training:${training.attemptId}` : `champion:${randomUUID()}`), confidence: 0, privacyChecked: true, status: "DRAFT" } });
  const result: ChampionCase = { ...row, playbookJson: data }; await saveCase(tx, actor, result); return result;
}
async function reviewersValid(tx: Tx, actor: Actor, data: ChampionData) {
  const ids = [data.strategyReviewerId, data.businessReviewerId];
  if (!ids[0] || !ids[1] || ids[0] === ids[1] || ids.includes(data.authorId)) fail("请选择两位不同于作者的审核人；业务事实审核人须为企业管理员", 400);
  const users = await tx.user.findMany({ where: { enterpriseId: actor.enterpriseId, enabled: true, id: { in: ids } }, select: { id: true, role: true } });
  if (users.length !== 2 || users.find(u => u.id === ids[1])?.role !== "admin") fail("审核人须是本企业有效成员，业务事实审核人须为管理员", 403);
}
async function submitCase(tx: Tx, actor: Actor, row: ChampionCase) {
  const data = row.playbookJson;
  if (actor.role !== "admin" && data.authorId !== actor.userId) fail("只能提交本人候选", 403);
  if (!["DRAFT", "REJECTED"].includes(row.status)) fail("当前状态不能提交");
  if (data.originFollowupId) {
    if (!data.fields.question.trim() || missingActualFollowupReply(data.fields.reply)) fail("请补充客户问题和销售实际回复后再提交", 400);
    if (data.strategyReviewerId || data.businessReviewerId) await reviewersValid(tx, actor, data);
  } else {
    await reviewersValid(tx, actor, data);
  }
  data.reviews = {};
  row.status = "PENDING";
  append(data, actor, "submit");
}

function followupDuplicateKey(actor: Actor, id: string) {
  return `champion-followup:${digest(JSON.stringify([actor.userId, id]))}`;
}

function followupView(row: ChampionCase): FollowupChampionDraft {
  return {
    title: row.title, fields: row.playbookJson.fields, needsRedaction: false,
    saved: { id: row.id, status: row.status, revision: row.playbookJson.revision },
  };
}

async function followupCommand(tx: Tx, actor: Actor, input: Record<string, unknown>) {
  const source = await readChampionFollowup(tx, actor, input);
  const duplicateKey = followupDuplicateKey(actor, source.id);
  const existing = await tx.knowledgeCandidate.findUnique({
    where: { enterpriseId_duplicateKey: { enterpriseId: actor.enterpriseId, duplicateKey } }, select: { id: true },
  });
  const preview = input.action === "prepare_followup";
  const saved = existing ? await getCase(tx, actor, existing.id, !preview) : undefined;
  if (saved && (saved.playbookJson.authorId !== actor.userId || saved.playbookJson.originFollowupId !== source.id)) {
    fail("案例不存在或不可访问", 404);
  }
  if (preview) return saved ? followupView(saved) : source.draft;
  if (saved && (!["DRAFT", "REJECTED"].includes(saved.status) || input.revision !== saved.playbookJson.revision)) {
    fail("话术状态已变化，请重新打开草稿");
  }
  if (input.privacyConfirmed !== true) fail("请先确认授权和脱敏", 400);
  if (!input.fields || typeof input.fields !== "object" || Array.isArray(input.fields)) return fail("请核对草稿内容", 400);
  const changes = input.fields as Record<string, unknown>;
  const defaults = saved?.playbookJson.fields || source.draft.fields;
  const edited = Object.fromEntries(["question", "reply", "scene", "conditions", "evidence", "feedback", "matchTerms"].map(key => {
    if (changes[key] !== undefined && typeof changes[key] !== "string") fail("草稿字段格式无效", 400);
    return [key, changes[key] ?? defaults[key as keyof ChampionFields]];
  }));
  const names = [...source.privateNames, ...String(input.privateNames || "").split(/[,，、\n]/).filter(Boolean)];
  const fields = fieldsFrom({ ...defaults, ...edited,
    scene: edited.scene || defaults.scene, evidence: edited.evidence || "待核实", conditions: edited.conditions || "待核实",
    matchTerms: edited.matchTerms || suggestFollowupTerms(String(edited.question || "")),
  }, names, true);
  fields.strategy = defaults.strategy;
  const defaultTitle = privacyFilter(suggestFollowupTitle(fields.question), names).content;
  const submittedTitle = typeof input.title === "string" ? input.title.trim() : "";
  const title = safeTitle(privacyFilter(submittedTitle && submittedTitle !== "跟进话术草稿" ? submittedTitle : defaultTitle, names).content);
  const row = saved || await createCase(tx, actor, title, fields, { followupId: source.id });
  if (saved) {
    row.title = title;
    row.playbookJson.fields = fields;
    row.playbookJson.revision++;
    row.playbookJson.reviews = {};
    row.status = "DRAFT";
    append(row.playbookJson, actor, "edit", "核对跟进话术草稿");
  }
  if (input.action === "submit_followup") await submitCase(tx, actor, row);
  if (saved || input.action === "submit_followup") await saveCase(tx, actor, row);
  return followupView(row);
}

export async function listChampionCases(actor: Actor, training = false) {
  const rows = await prisma.$queryRaw<ChampionCase[]>`SELECT "id", "title", "status", "playbookJson", "updatedAt" FROM "KnowledgeCandidate"
    WHERE "enterpriseId"=${actor.enterpriseId} AND "candidateType"=${CHAMPION_TYPE} AND "playbookJson" IS NOT NULL ORDER BY "updatedAt" DESC LIMIT 200`;
  if (training) return rows.filter(row => row.status === "PUBLISHED").map(row => ({ id: row.id, title: row.title, revision: row.playbookJson.revision,
    background: row.playbookJson.fields.background, scene: row.playbookJson.fields.scene, question: row.playbookJson.fields.question, testOnly: row.playbookJson.fields.testOnly }));
  return rows.filter(row => actor.role === "admin" || row.playbookJson.authorId === actor.userId || [row.playbookJson.strategyReviewerId, row.playbookJson.businessReviewerId].includes(actor.userId));
}
export async function listTrainingAttempts(actor: Actor) {
  return prisma.$queryRaw<Array<{ id: string; question: string; submittedAt: Date | null; createdAt: Date }>>`SELECT "id", "snapshotJson"->>'question' AS "question", "submittedAt", "createdAt"
    FROM "ChampionTrainingAttempt" WHERE "enterpriseId"=${actor.enterpriseId} AND "userId"=${actor.userId} ORDER BY "createdAt" DESC LIMIT 30`;
}
export async function championCommand(actor: Actor, input: Record<string, unknown>) {
  if ("enterpriseId" in input || "userId" in input) fail("企业和操作者由登录身份确定", 400);
  const action = String(input.action || "");
  if (["prepare_followup", "save_followup", "submit_followup"].includes(action)) {
    try {
      return await prisma.$transaction(tx => followupCommand(tx, actor, input));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") fail("草稿已由另一个请求创建，请重新打开");
      throw error;
    }
  }
  return prisma.$transaction(async tx => {
    if (action === "create") {
      if (input.privacyConfirmed !== true) fail("请先确认材料已获授权并完成脱敏", 400);
      const names = String(input.privateNames || "").split(/[,，、\n]/).filter(Boolean);
      const fields = fieldsFrom(input.fields, names);
      fields.strategy = await selectedStrategy(tx, actor, input.strategyId);
      return createCase(tx, actor, privacyFilter(String(input.title || ""), names).content, fields);
    }
    const row = await getCase(tx, actor, String(input.id || ""), true), data = row.playbookJson;
    if (Number(input.revision) !== data.revision) fail("案例已变化，请刷新后处理");
    if (action === "edit") {
      if (actor.role !== "admin" && data.authorId !== actor.userId) fail("只能修改本人候选", 403);
      if (data.originFollowupId && actor.role !== "admin") fail("请在原跟进记录修改话术草稿", 403);
      if (input.privacyConfirmed !== true) fail("修改后请重新确认脱敏", 400);
      if (data.sourceId) await tx.knowledgeSource.updateMany({ where: { id: data.sourceId, enterpriseId: actor.enterpriseId }, data: { lifecycle: "disabled" } });
      const names = String(input.privateNames || "").split(/[,，、\n]/).filter(Boolean);
      const fields = fieldsFrom(input.fields, names, Boolean(data.originFollowupId));
      fields.strategy = await selectedStrategy(tx, actor, input.strategyId, data.fields.strategy);
      data.fields = fields;
      row.title = safeTitle(privacyFilter(String(input.title || ""), names).content);
      data.revision++; data.reviews = {}; row.status = "DRAFT"; append(data, actor, "edit", "内容变化，原审核失效，已发布来源停用");
    } else if (action === "assign") {
      admin(actor); if (!["DRAFT", "REJECTED", "PENDING"].includes(row.status)) fail("请先编辑为候选后分配审核人");
      data.strategyReviewerId = String(input.strategyReviewerId || ""); data.businessReviewerId = String(input.businessReviewerId || "");
      await reviewersValid(tx, actor, data); data.revision++; data.reviews = {};
      if (!data.originFollowupId || row.status !== "PENDING") row.status = "DRAFT";
      append(data, actor, "assign", "分配销冠策略审核与业务事实审核，已有审核失效");
    } else if (action === "submit") {
      await submitCase(tx, actor, row);
    } else if (action === "review") {
      if (row.status !== "PENDING") fail("案例不在待审核状态");
      const lane = input.lane === "strategy" ? "strategy" : input.lane === "business" ? "business" : fail("审核类型无效", 400);
      await reviewersValid(tx, actor, data);
      if (actor.userId !== (lane === "strategy" ? data.strategyReviewerId : data.businessReviewerId)) fail("仅指定审核人可以完成本项审核", 403);
      if (data.reviews[lane]) fail("本项审核已完成，修改案例后才能重新审核");
      const note = safeNote(input.note); if (!note) fail("请填写审核依据和承诺边界", 400);
      if (input.decision === "approve") data.reviews[lane] = { reviewerId: actor.userId, revision: data.revision, note, at: new Date().toISOString() };
      else if (input.decision === "reject") { row.status = "REJECTED"; data.reviews = {}; }
      else fail("审核决定无效", 400);
      append(data, actor, `${lane}_${input.decision}`, note);
    } else if (action === "publish") {
      admin(actor); await reviewersValid(tx, actor, data);
      if (row.status !== "PENDING" || !data.reviews.strategy || !data.reviews.business || [data.reviews.strategy, data.reviews.business].some(r => r.revision !== data.revision)) fail("本版本须通过策略和业务事实两项审核后发布");
      if (data.originFollowupId && (!data.fields.matchTerms.length || !data.fields.question.trim() || missingActualFollowupReply(data.fields.reply) || [data.fields.evidence, data.fields.conditions].some(unresolvedFollowupFact))) {
        fail("发布前请补齐实际回复、事实依据、承诺边界和问题匹配词，修改后重新双审核", 400);
      }
      if (!isPublicKnowledgeSafe(championExcerpt(data.fields))) fail("案例仍含敏感信息，请修改后重新审核");
      const project = await tx.project.upsert({ where: { enterpriseId_key: { enterpriseId: actor.enterpriseId, key: "knowledge-v1" } }, update: {}, create: { enterpriseId: actor.enterpriseId, key: "knowledge-v1", name: "企业知识库", arenaEnabled: false } });
      const text = championExcerpt(data.fields);
      const source = await tx.knowledgeSource.create({ data: { enterpriseId: actor.enterpriseId, projectId: project.id, name: row.title, category: CHAMPION_CATEGORY, type: CHAMPION_CATEGORY,
        storageRef: `champion-case:${row.id}:${data.revision}`, normalizedText: text, contentHash: digest(text), fileSizeBytes: Buffer.byteLength(text), lifecycle: "imported", createdByName: actor.userName } });
      data.sourceId = source.id; row.status = "PUBLISHED"; append(data, actor, "publish");
    } else if (action === "withdraw") {
      admin(actor); if (row.status !== "PUBLISHED") fail("只能下架已发布案例");
      if (data.sourceId) await tx.knowledgeSource.updateMany({ where: { id: data.sourceId, enterpriseId: actor.enterpriseId }, data: { lifecycle: "disabled" } });
      row.status = "WITHDRAWN"; data.reviews = {}; append(data, actor, "withdraw", safeNote(input.note));
    } else if (action === "retrospect") {
      if (actor.role !== "admin" && data.authorId !== actor.userId && ![data.strategyReviewerId, data.businessReviewerId].includes(actor.userId)) fail("无权复盘该案例", 403);
      const note = safeNote(input.note); if (!note) fail("请填写实际反馈或注明未记录", 400);
      // A retrospective is an immutable note, not an unreviewed edit to published facts.
      append(data, actor, "retrospect", note);
    } else fail("不支持的案例操作", 400);
    await saveCase(tx, actor, row); return row;
  });
}

function attemptView(row: Attempt) {
  const f = row.snapshotJson;
  return { id: row.id, caseId: row.caseId, caseRevision: row.caseRevision, background: f.background, scene: f.scene, question: f.question, testOnly: f.testOnly,
    submittedAt: row.submittedAt, promotedCandidateId: row.promotedCandidateId,
    ...(row.submittedAt ? { answer: row.answer, referenceReply: f.reply, strategy: f.strategy, rationale: f.rationale, evidence: f.evidence, conditions: f.conditions, feedback: row.feedbackJson } : {}) };
}
export async function trainingCommand(actor: Actor, input: Record<string, unknown>) {
  if ("enterpriseId" in input || "userId" in input) fail("企业和学员身份由登录会话确定", 400);
  return prisma.$transaction(async tx => {
    if (input.action === "start") {
      const row = await getCase(tx, actor, String(input.caseId || ""), true);
      if (row.status !== "PUBLISHED") fail("只能从已发布案例进入训练");
      const id = randomUUID(), snapshot = row.playbookJson.fields;
      await tx.$executeRaw`INSERT INTO "ChampionTrainingAttempt" ("id","enterpriseId","userId","caseId","caseRevision","snapshotJson")
        VALUES (${id},${actor.enterpriseId},${actor.userId},${row.id},${row.playbookJson.revision},${JSON.stringify(snapshot)}::jsonb)`;
      return attemptView({ id, caseId: row.id, caseRevision: row.playbookJson.revision, snapshotJson: snapshot, answer: null, feedbackJson: null, submittedAt: null, promotedCandidateId: null });
    }
    const rows = await tx.$queryRaw<Attempt[]>`SELECT "id","caseId","caseRevision","snapshotJson","answer","feedbackJson","submittedAt","promotedCandidateId"
      FROM "ChampionTrainingAttempt" WHERE "id"=${String(input.id || "")} AND "enterpriseId"=${actor.enterpriseId} AND "userId"=${actor.userId} FOR UPDATE`;
    const row = rows[0]; if (!row) return fail("答卷不存在或不可访问", 404);
    if (input.action === "read") return attemptView(row);
    const source = await getCase(tx, actor, row.caseId, true);
    if (source.status !== "PUBLISHED" || source.playbookJson.revision !== row.caseRevision) fail("案例已更新或下架，请重新选择训练；原答卷保留");
    if (input.action === "answer") {
      if (row.submittedAt) fail("已提交的答卷不能覆盖，请重新开始一次训练");
      const answer = String(input.answer || "").trim();
      if (answer.length < 8 || answer.length > 3000) fail("请独立填写8至3000字的答复", 400);
      const filtered = privacyFilter(answer);
      if (!filtered.privacyChecked) fail("答卷包含私有信息，请先脱敏", 400);
      row.answer = filtered.content; row.feedbackJson = trainingFeedback(row.snapshotJson, row.answer); row.submittedAt = new Date();
      await tx.$executeRaw`UPDATE "ChampionTrainingAttempt" SET "answer"=${row.answer},"feedbackJson"=${JSON.stringify(row.feedbackJson)}::jsonb,"submittedAt"=${row.submittedAt}
        WHERE "id"=${row.id} AND "enterpriseId"=${actor.enterpriseId} AND "userId"=${actor.userId}`;
    } else if (input.action === "promote") {
      if (!row.submittedAt || !row.answer) fail("先独立作答并查看点评，再转为候选");
      if (row.promotedCandidateId) return { ...attemptView(row), candidateId: row.promotedCandidateId };
      if (input.privacyConfirmed !== true) fail("请确认答复已脱敏且可作为候选", 400);
      const fields = fieldsFrom({ ...row.snapshotJson, reply: row.answer, rationale: safeNote(input.rationale) || row.snapshotJson.rationale, feedback: "未记录" });
      fields.strategy = row.snapshotJson.strategy;
      const candidate = await createCase(tx, actor, `${source.title.slice(0, 140)} · 训练改写`, fields, { caseId: row.caseId, attemptId: row.id });
      row.promotedCandidateId = candidate.id;
      await tx.$executeRaw`UPDATE "ChampionTrainingAttempt" SET "promotedCandidateId"=${candidate.id} WHERE "id"=${row.id} AND "enterpriseId"=${actor.enterpriseId} AND "userId"=${actor.userId}`;
    } else fail("训练操作无效", 400);
    return attemptView(row);
  });
}

export async function retrieveChampionCases(store: PrismaClient, enterpriseId: string, query: string, context: string): Promise<KnowledgeCitation[]> {
  if (!await championStorageAvailable(store)) return [];
  // Only an active source published by the dual-review flow can be retrieved.
  const rows = await store.$queryRaw<Array<ChampionCase & { sourceId: string; contentHash: string }>>`SELECT c."id",c."title",c."status",c."playbookJson",s."id" AS "sourceId",s."contentHash"
    FROM "KnowledgeCandidate" c JOIN "KnowledgeSource" s ON s."id"=c."playbookJson"->>'sourceId' AND s."enterpriseId"=c."enterpriseId"
    WHERE c."enterpriseId"=${enterpriseId} AND c."candidateType"=${CHAMPION_TYPE} AND c."status"='PUBLISHED'
      AND s."lifecycle"='imported' AND s."category"=${CHAMPION_CATEGORY} AND s."type"=${CHAMPION_CATEGORY} ORDER BY c."updatedAt" DESC LIMIT 200`;
  return rows.filter(row => {
    const d = row.playbookJson;
    return (!d.fields.testOnly || process.env.NODE_ENV !== "production")
      && d.reviews.strategy?.revision === d.revision && d.reviews.business?.revision === d.revision
      && matchesChampionCase(d.fields, query, context);
  }).slice(0, 2).map(row => ({ sourceId: row.sourceId, name: row.title, type: CHAMPION_CATEGORY, contentHash: row.contentHash,
    location: `销冠实战话术 · 第${row.playbookJson.revision}版`, excerpt: championExcerpt(row.playbookJson.fields), score: 30 }));
}
