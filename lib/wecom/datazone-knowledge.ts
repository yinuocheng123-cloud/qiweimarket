import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { knowledgeMvpEnabled } from "@/lib/knowledge/knowledge-mvp";
import { getCorpAccessToken } from "@/lib/wecom/provider-client";
import { callDataZoneProgram, DATAZONE_ABILITIES, DataZoneError } from "@/lib/wecom/datazone-client";

type Row = { id: string; enterpriseId: string; name: string; type: string; normalizedText: string; contentHash: string; updatedAt: Date };
export type KnowledgeSnapshot = { revision: string; rows: Row[] };
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function effectiveKnowledge(enterpriseId: string): Promise<KnowledgeSnapshot> {
  const rows = knowledgeMvpEnabled() ? await prisma.knowledgeSource.findMany({
    where: { enterpriseId, lifecycle: "imported", category: { not: "champion_playbook" }, type: { not: "champion_playbook" } }, orderBy: { id: "asc" }, take: 1001,
    select: { id: true, enterpriseId: true, name: true, type: true, normalizedText: true, contentHash: true, updatedAt: true }
  }) : [];
  if (rows.length > 1000 || rows.some(row => row.enterpriseId !== enterpriseId || hash(row.normalizedText) !== row.contentHash || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(row.normalizedText + row.name))) {
    throw new DataZoneError("DATAZONE_KNOWLEDGE_SOURCE_INVALID");
  }
  return { rows, revision: hash(JSON.stringify([enterpriseId, rows.map(row => [row.id, row.name, row.contentHash, row.updatedAt.toISOString()])])) };
}

// Minimal standards-compliant DOCX (stored ZIP). Converts existing approved text
// losslessly; no new dependency, public URL, new authoring format or second UI.
export function knowledgeDocument(snapshot: KnowledgeSnapshot): Buffer {
  const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const paragraphs = snapshot.rows.flatMap(row => [`${row.name} [source:${row.id};sha256:${row.contentHash}]`, ...row.normalizedText.split("\n")]);
  const files = [
    ["[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ["_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ["word/document.xml", '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + paragraphs.map(p => `<w:p><w:r><w:t xml:space="preserve">${xml(p)}</w:t></w:r></w:p>`).join("") + '<w:sectPr/></w:body></w:document>']
  ];
  const local: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const n = Buffer.from(name), data = Buffer.from(text);
    let crc = 0xffffffff;
    for (const byte of data) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
    crc = (crc ^ 0xffffffff) >>> 0;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    local.push(h, n, data); central.push(c, n); offset += h.length + n.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  const file = Buffer.concat([...local, directory, end]);
  if (file.length > 60 * 1024 * 1024) throw new DataZoneError("DATAZONE_KNOWLEDGE_TOO_LARGE");
  return file;
}

export async function assertKnowledgeCurrent(enterpriseId: string, wanted: string) {
  if ((await effectiveKnowledge(enterpriseId)).revision !== wanted) throw new DataZoneError("DATAZONE_KNOWLEDGE_REVISION_CHANGED");
}

export async function ensureDataZoneKnowledge(enterpriseId: string, corpId: string, signal?: AbortSignal) {
  const assertOpen = () => { if (signal?.aborted) throw new DataZoneError("DATAZONE_CONVERSATION_CLOSED"); };
  assertOpen();
  const snapshot = await effectiveKnowledge(enterpriseId);
  assertOpen();
  const input = { action: "sync_knowledge", knowledge_revision: snapshot.revision, empty: snapshot.rows.length === 0 };
  let result = await callDataZoneProgram(corpId, DATAZONE_ABILITIES.knowledge, input, "", undefined, signal);
  assertOpen();
  if (result.knowledge_revision !== snapshot.revision) throw new DataZoneError("DATAZONE_KNOWLEDGE_REVISION_CHANGED");
  if (result.status === "KNOWLEDGE_UPLOAD_REQUIRED") {
    if (!snapshot.rows.length) throw new DataZoneError("DATAZONE_KNOWLEDGE_NOT_READY");
    const bytes = knowledgeDocument(snapshot);
    const token = await getCorpAccessToken(corpId);
    assertOpen();
    const form = new FormData();
    form.append("media", new Blob([new Uint8Array(bytes)], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), "marketclaw-effective.docx");
    const response = await fetch(`https://qyapi.weixin.qq.com/cgi-bin/chatdata/upload_media?access_token=${encodeURIComponent(token)}&type=file`, { method: "POST", body: form, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000), cache: "no-store" });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.errcode !== 0 || typeof payload.media_id !== "string" || !payload.media_id) throw new DataZoneError("DATAZONE_KNOWLEDGE_UPLOAD_FAILED");
    await assertKnowledgeCurrent(enterpriseId, snapshot.revision);
    assertOpen();
    result = await callDataZoneProgram(corpId, DATAZONE_ABILITIES.knowledge, { ...input, file_media_id: payload.media_id }, "", undefined, signal);
  }
  await assertKnowledgeCurrent(enterpriseId, snapshot.revision);
  if (result.knowledge_revision !== snapshot.revision) throw new DataZoneError("DATAZONE_KNOWLEDGE_REVISION_CHANGED");
  if (result.status === "KNOWLEDGE_EMPTY") throw new DataZoneError("DATAZONE_KNOWLEDGE_EMPTY");
  if (result.status === "KNOWLEDGE_PENDING") throw new DataZoneError("DATAZONE_KNOWLEDGE_PENDING");
  if (result.status !== "KNOWLEDGE_READY" || typeof result.kb_id !== "string" || !result.kb_id) throw new DataZoneError("DATAZONE_KNOWLEDGE_NOT_READY");
  return { revision: snapshot.revision, kbId: result.kb_id, sources: snapshot.rows };
}

// Source/version matching is not evidence that the reply's claims are supported.
export function resolveDataZoneCitations(sources: KnowledgeSnapshot["rows"], refs: Array<{ source_id: string; content_hash: string }>, enterpriseId: string) {
  return refs.map(ref => {
    const row = sources.find(source => source.id === ref.source_id && source.enterpriseId === enterpriseId);
    if (!row || row.contentHash !== ref.content_hash || hash(row.normalizedText) !== row.contentHash) throw new DataZoneError("DATAZONE_KNOWLEDGE_SOURCE_INVALID");
    return { source_id: row.id, content_hash: row.contentHash };
  });
}
