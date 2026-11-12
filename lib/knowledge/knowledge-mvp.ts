import { createHash } from "node:crypto";
import type { AdvisorAnalysis, KnowledgeCitation } from "@/lib/types";
import { normalizeKnowledgeCategory } from "@/lib/knowledge/categories";
export { KNOWLEDGE_CATEGORIES, knowledgeCategoryLabel, normalizeKnowledgeCategory } from "@/lib/knowledge/categories";
export type { KnowledgeCategory } from "@/lib/knowledge/categories";

export const KNOWLEDGE_MVP_MAXIMUM_BYTES = 256 * 1024;
export const KNOWLEDGE_MVP_MAXIMUM_CITATIONS = 3;
const KNOWLEDGE_PROJECT_KEY = "knowledge-v1";

export class KnowledgeInputError extends Error {}
export class DuplicateKnowledgeSourceError extends Error {}

export type PreparedKnowledgeSource = {
  name: string;
  type: "text" | "markdown" | "docx" | "xls" | "xlsx" | "csv" | "pdf" | "pptx";
  normalizedText: string;
  contentHash: string;
  fileSizeBytes: number;
  storageRef: string;
};

export type KnowledgeSourceSummary = {
  id: string;
  name: string;
  category: string;
  type: string;
  lifecycle: string;
  contentHash: string;
  fileSizeBytes: number;
  createdAt: Date;
  updatedAt: Date;
  createdByName: string | null;
};

type KnowledgeSourceForRetrieval = {
  id: string;
  name: string;
  type: string;
  contentHash: string;
  normalizedText: string;
};

type KnowledgeTransaction = {
  project: {
    upsert(args: unknown): Promise<{ id: string }>;
  };
  knowledgeSource: {
    findFirst(args: unknown): Promise<{ id: string } | null>;
    create(args: unknown): Promise<KnowledgeSourceSummary>;
  };
};

export type KnowledgeStore = {
  $transaction<T>(callback: (transaction: KnowledgeTransaction) => Promise<T>, options?: unknown): Promise<T>;
  knowledgeSource: {
    findMany(args: unknown): Promise<KnowledgeSourceForRetrieval[]>;
  };
};

function strictUtf8(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new KnowledgeInputError("资料必须使用 UTF-8 编码");
  }
}

function normalizedKnowledgeText(value: string) {
  return value.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
}

function uploadType(fileName?: string): "text" | "markdown" {
  if (!fileName) return "text";
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".md")) return "markdown";
  if (lower.endsWith(".txt")) return "text";
  throw new KnowledgeInputError("只支持 .txt 和 .md 文件");
}

export function prepareKnowledgeSource(input: { name?: string; text?: string; bytes?: Uint8Array; fileName?: string }): PreparedKnowledgeSource {
  if (input.bytes && input.text !== undefined) throw new KnowledgeInputError("请使用粘贴文字或上传文件其中一种方式");
  const raw = input.bytes ? strictUtf8(input.bytes) : String(input.text ?? "");
  const fileSizeBytes = input.bytes?.byteLength ?? new TextEncoder().encode(raw).byteLength;
  if (fileSizeBytes > KNOWLEDGE_MVP_MAXIMUM_BYTES) throw new KnowledgeInputError("单份资料不能超过 256KB");
  const normalizedText = normalizedKnowledgeText(raw);
  if (!normalizedText) throw new KnowledgeInputError("资料内容不能为空");
  if (normalizedText.includes("\u0000")) throw new KnowledgeInputError("资料包含不支持的二进制内容");
  const fallbackName = input.fileName?.replace(/\.(?:txt|md)$/i, "").trim() ?? "";
  const name = String(input.name || fallbackName).trim();
  if (!name || name.length > 160) throw new KnowledgeInputError("资料名称不能为空且不能超过 160 个字符");
  const contentHash = createHash("sha256").update(normalizedText, "utf8").digest("hex");
  return {
    name,
    type: uploadType(input.fileName),
    normalizedText,
    contentHash,
    fileSizeBytes,
    storageRef: `knowledge:inline:sha256:${contentHash}`
  };
}

export function knowledgeMvpEnabled(value = process.env.MARKETCLAW_KNOWLEDGE_V1_ENABLED) {
  return value === "true";
}

export async function createKnowledgeSource(
  store: KnowledgeStore,
  enterpriseId: string,
  source: PreparedKnowledgeSource,
  metadata: { category?: unknown; createdByName?: string | null } = {}
) {
  const category = normalizeKnowledgeCategory(metadata.category);
  const createdByName = String(metadata.createdByName || "").trim().slice(0, 80) || null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await store.$transaction(async transaction => {
        const duplicate = await transaction.knowledgeSource.findFirst({
          where: { enterpriseId, contentHash: source.contentHash },
          select: { id: true }
        });
        if (duplicate) throw new DuplicateKnowledgeSourceError("同一企业已存在内容相同的资料");
        const project = await transaction.project.upsert({
          where: { enterpriseId_key: { enterpriseId, key: KNOWLEDGE_PROJECT_KEY } },
          update: {},
          create: { enterpriseId, key: KNOWLEDGE_PROJECT_KEY, name: "企业知识库", arenaEnabled: false },
          select: { id: true }
        });
        return transaction.knowledgeSource.create({
          data: {
            enterpriseId,
            projectId: project.id,
            businessPackId: null,
            name: source.name,
            category,
            type: source.type,
            storageRef: source.storageRef,
            fileSizeBytes: source.fileSizeBytes,
            contentHash: source.contentHash,
            normalizedText: source.normalizedText,
            lifecycle: "imported",
            createdByName
          },
          select: {
            id: true,
            name: true,
            category: true,
            type: true,
            lifecycle: true,
            contentHash: true,
            fileSizeBytes: true,
            createdByName: true,
            createdAt: true,
            updatedAt: true
          }
        });
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (attempt === 0 && typeof error === "object" && error !== null && "code" in error && error.code === "P2034") continue;
      throw error;
    }
  }
  throw new Error("企业知识资料写入失败");
}

export async function listKnowledgeSources(store: KnowledgeStore, enterpriseId: string) {
  return store.knowledgeSource.findMany({
    where: { enterpriseId, lifecycle: "imported" },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      name: true,
      category: true,
      type: true,
      lifecycle: true,
      contentHash: true,
      fileSizeBytes: true,
      createdByName: true,
      createdAt: true,
      updatedAt: true
    }
  });
}

const COMMON_QUERY_FRAGMENTS = new Set(["你们", "我们", "们的", "什么", "为什么", "怎么", "如何", "是否", "可以", "这个", "那个", "哪里", "在哪", "分别", "指什"]);

function queryFragments(query: string) {
  const normalized = query.toLowerCase();
  const fragments = new Set<string>();
  for (const word of normalized.match(/[a-z0-9][a-z0-9_-]{1,}/g) ?? []) fragments.add(word);
  for (const sequence of normalized.match(/[\u3400-\u9fff]+/g) ?? []) {
    for (let index = 0; index < sequence.length - 1; index += 1) {
      const fragment = sequence.slice(index, index + 2);
      if (!COMMON_QUERY_FRAGMENTS.has(fragment)) fragments.add(fragment);
    }
  }
  if (normalized.includes("多久")) {
    fragments.add("时间");
    fragments.add("时长");
  }
  if (normalized.includes("几度") || normalized.includes("几小时")) {
    fragments.add("温度");
    fragments.add("时长");
    fragments.add("参数");
  }
  if (/先付|付一部分|分期|付钱/.test(normalized)) fragments.add("付款");
  if (/含税|开票|税费/.test(normalized)) fragments.add("含税");
  if (/(?:别的|普通|直接买的?)材料/.test(normalized) && /区别|相比|比较/.test(normalized)) {
    fragments.add("直接买材料");
    fragments.add("相比");
  }
  return [...fragments];
}

function paragraphs(text: string, structured = false) {
  const lines = text.split(/\n\s*\n|\n+/).map(value => value.trim()).filter(Boolean);
  // Detect structure through office-export markup while retaining original source text.
  const structure = (line: string) => line.replace(/<a\b[^>]*>\s*<\/a>/gi, "").replace(/<\/?(?:strong|b)>/gi, "").replace(/\*\*/g, "").trim();
  const parts: Array<{ paragraph: string; paragraphNumber: number; question?: string; faqNumber?: string; outline?: boolean }> = [];
  // A short heading/list outline is one unit of knowledge, not isolated titles.
  if (structured && text.length <= 1200
    && lines.filter(line => /^(?:#{1,6}\s|\*\*.+\*\*$)/.test(line)).length >= 2
    && lines.filter(line => /^\d+[.、]\s/.test(line)).length >= 2
    && lines.every(line => /^(?:#{1,6}\s|\*\*.+\*\*$|\d+[.、]\s)/.test(line) && !/[?？]\**$/.test(line))) {
    return [{ paragraph: lines.join("\n"), paragraphNumber: 1, outline: true }];
  }
  let section = "";
  for (let index = 0; index < lines.length; index += 1) {
    if (structured && /^#{1,6}\s/.test(lines[index])) section = lines[index];
    // Keep a table row with its header and nearest section, never retrieve a bare value.
    if (structured && /^\|/.test(lines[index]) && /^\|[\s:|\-]+\|$/.test(lines[index + 1] || "")) {
      const header = lines[index];
      index++;
      while (index + 1 < lines.length && /^\|/.test(lines[index + 1])) {
        index++;
        parts.push({ paragraph: [section, header, lines[index]].filter(Boolean).join("\n"), paragraphNumber: index + 1 });
      }
      continue;
    }
    const question = structure(lines[index]).match(/^(?:#{1,6}\s*)?(\d{1,3})[.．、]\s*.+[?？]$/);
    if (!question) {
      parts.push({ paragraph: lines[index], paragraphNumber: index + 1 });
      continue;
    }
    const start = index;
    const answer: string[] = [];
    while (index + 1 < lines.length && !/^(?:(?:#{1,6}\s*)?\d{1,3}[.．、]\s*|#{1,6}\s|第[一二三四五六七八九十\d]+部分|附录[一二三四五六七八九十\d])/.test(structure(lines[index + 1]))) {
      answer.push(lines[++index]);
    }
    // An unanswered FAQ heading is not evidence. Never borrow the next question's answer.
    if (answer.length) parts.push({ paragraph: [lines[start], ...answer].join("\n"), paragraphNumber: start + 1, question: lines[start], faqNumber: question[1] });
  }
  return parts;
}

function asksOfferingRange(text: string) {
  const plain = text.replace(/<[^>]*>|[*#]/g, "").trim().replace(/[？?。！!]+$/, "");
  return /(?:(?:主营|主打|主要)(?:的)?(?:产品|业务)|(?:有哪些|有什么|包括哪些)(?:主要)?(?:产品|业务)|(?:产品|业务)(?:主要)?(?:有哪些|有什么)|(?:主要|主营)(?:是)?做什么)$/.test(plain);
}

export function rankKnowledgeSources(rows: KnowledgeSourceForRetrieval[], query: string): KnowledgeCitation[] {
  const questions = query.split(/[？?\n]+/).map(value => value.trim()).filter(Boolean);
  if (questions.length > 1) {
    // Reuse the same ranking for each question instead of letting the first
    // question consume the only excerpt available from a FAQ document.
    const groups = questions.slice(0, KNOWLEDGE_MVP_MAXIMUM_CITATIONS).map(question => rankKnowledgeSources(rows, question));
    const combined: KnowledgeCitation[] = [];
    for (let rank = 0; rank < KNOWLEDGE_MVP_MAXIMUM_CITATIONS; rank++) {
      for (const group of groups) {
        const citation = group[rank];
        if (!citation) continue;
        const existing = combined.find(item => item.sourceId === citation.sourceId);
        if (existing) {
          if (!existing.location.split("；").includes(citation.location)) {
            existing.location += `；${citation.location}`;
            existing.excerpt += `\n\n${citation.excerpt}`;
          }
        } else if (combined.length < KNOWLEDGE_MVP_MAXIMUM_CITATIONS) {
          combined.push({ ...citation });
        }
      }
    }
    return combined;
  }
  const fragments = queryFragments(query);
  const offeringRange = asksOfferingRange(query);
  // A complete topic after a causal/method question is intentional evidence,
  // even if it is the only shared fragment. Require the whole topic so a
  // shared word inside a longer, unrelated topic remains incidental.
  const focusedTopic = query.match(/(?:为什么|为何|怎么|如何)([\u3400-\u9fff]{2,8})[？?。！!\s]*$/)?.[1];
  // Preserve explicit lists of single-character terms; do not broaden single-word queries.
  const termList = query.trim().match(/^([\u3400-\u9fff](?:[、，,／/]\s*[\u3400-\u9fff]){1,5})(?:分别)?(?:是什么|指什么|有什么用)?[？?]?$/)?.[1];
  const listedTerms = termList?.match(/[\u3400-\u9fff]/g) ?? [];
  fragments.push(...listedTerms);
  if (!fragments.length) return [];
  const exactOutlineTopics = rows.filter(row => row.normalizedText.length <= 1200)
    .flatMap(row => paragraphs(row.normalizedText, ["docx", "xls", "xlsx", "csv", "pdf", "pptx"].includes(row.type)))
    .filter(part => part.outline)
    .flatMap(part => part.paragraph.split("\n").filter(line => /^(?:#{1,6}\s|\*\*.+\*\*$)/.test(line)))
    .flatMap(line => line.replace(/[#*]/g, "").split(/[·｜|]/).slice(1).map(term => term.trim()))
    .filter(term => term.length >= 3 && query.includes(term));
  const scopedRows = exactOutlineTopics.length
    ? rows.filter(row => exactOutlineTopics.some(topic => `${row.name}\n${row.normalizedText}`.includes(topic))) : rows;
  return scopedRows.map(row => {
    const loweredName = row.name.toLowerCase();
    const titleScore = fragments
      .filter(fragment => loweredName.includes(fragment))
      .reduce((sum, fragment) => sum + fragment.length * 3, 0);
    const structured = ["docx", "xls", "xlsx", "csv", "pdf", "pptx"].includes(row.type);
    const parts = paragraphs(row.normalizedText, structured)
      .filter(part => !exactOutlineTopics.length || exactOutlineTopics.some(topic => part.paragraph.includes(topic)));
    const ranked = parts.map(part => {
      const { paragraph, paragraphNumber, question } = part;
      const lowered = paragraph.toLowerCase();
      const matches = fragments.filter(fragment => lowered.includes(fragment));
      const rawScore = matches.reduce((sum, fragment) => sum + fragment.length, 0);
      const headingOnly = !part.outline && !question && paragraphNumber === 1 && paragraph.length <= 80 && !/[。！？；]/.test(paragraph);
      const outlineTerms = paragraph.split("\n")
        .filter(line => /^(?:#{1,6}\s|\*\*.+\*\*$)/.test(line))
        .flatMap(line => line.replace(/[#*]/g, "").split(/[·｜|]/).map(term => term.trim()));
      const outlineTopicMatch = part.outline && (exactOutlineTopics.some(term => paragraph.includes(term))
        || (listedTerms.length >= 2 && listedTerms.every(term => outlineTerms.includes(term))));
      const questionScore = question ? fragments.filter(fragment => question.toLowerCase().includes(fragment)).reduce((sum, fragment) => sum + fragment.length, 0) : 0;
      const directOfferingAnswer = offeringRange && (question ? asksOfferingRange(question)
        : /(?:主营|主要(?:提供|生产|经营)|(?:产品|业务)(?:包括|涵盖))/.test(paragraph.split(/[。！？?]/)[0]));
      const placeholder = /待补(?:充|齐|全|录入)?|尚无正式(?:清单|目录)|暂无(?:完整)?(?:目录|清单)|占位/.test(paragraph)
        && !/待补|尚无|暂无|缺失|缺少|占位/.test(query);
      const incidentalMatch = fragments.length > 1 && rawScore <= 2 && questionScore === 0 && titleScore === 0
        && !(focusedTopic && lowered.includes(focusedTopic)) && !outlineTopicMatch && !directOfferingAnswer;
      // Only matching content earns a bounded title bonus. Empty headings and
      // usage keywords must never become evidence through the document name.
      const contentScore = /^适用问法[:：]/.test(paragraph) || headingOnly || incidentalMatch ? 0
        : rawScore + questionScore + (outlineTopicMatch ? 30 : 0) + (directOfferingAnswer ? 20 : 0);
      const score = contentScore > 0 ? (placeholder ? Math.min(contentScore, 1) : contentScore + Math.min(titleScore, 2)) : 0;
      return { ...part, score };
    }).sort((left, right) => right.score - left.score || left.paragraphNumber - right.paragraphNumber)[0];
    const score = ranked?.score ?? 0;
    return ranked && score > 0 ? {
      sourceId: row.id,
      name: row.name,
      type: row.type,
      contentHash: row.contentHash,
      location: ranked.faqNumber ? `第${ranked.faqNumber}题（第${ranked.paragraphNumber}段）` : `第${ranked.paragraphNumber}段`,
      excerpt: ranked.faqNumber || structured ? ranked.paragraph : ranked.paragraph.slice(0, 280),
      score
    } : null;
  // Stable ties retain the existing newest-first retrieval order.
  }).filter((item): item is KnowledgeCitation => Boolean(item)).sort((left, right) => right.score - left.score)
    // Once a direct offering answer is available, do not fill spare citation
    // slots with incidental product mentions or missing-catalog placeholders.
    .filter((item, _index, ranked) => !offeringRange || ranked[0].score < 20 || item.score >= 20)
    .slice(0, KNOWLEDGE_MVP_MAXIMUM_CITATIONS);
}

export async function retrieveKnowledgeSources(store: KnowledgeStore, enterpriseId: string, query: string) {
  if (!knowledgeMvpEnabled()) return [];
  const rows = await store.knowledgeSource.findMany({
    where: { enterpriseId, lifecycle: "imported" },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, name: true, type: true, contentHash: true, normalizedText: true }
  });
  return rankKnowledgeSources(rows, query);
}

export function groundAnalysisWithKnowledge(analysis: AdvisorAnalysis, citations: KnowledgeCitation[]): AdvisorAnalysis {
  if (!citations.length) return analysis;
  return {
    ...analysis,
    approvedSourceGap: false,
    knowledgeCitations: citations
  };
}
