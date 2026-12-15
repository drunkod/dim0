/** Offline dry plan only. The caller must independently verify operator ownership,
 * both identity mappings, the absence of history and this exact plan in the write transaction.
 * Nothing from the manifest grants current board access. */
import { createHash } from "node:crypto";
import { z } from "zod";
import { decodeHistoricalMembershipJson } from "./historical-membership-preflight.ts";
import { uuidFromHash } from "./canvas-commit-identity.ts";
import {
  CanvasInvalid, canvasEntityIdPattern, jazzCanvasStorageId, validateCanvasPayload, type CanvasEntity,
} from "./canvas-entity-service.ts";

export type HistoricalNoteRevisionRequest = {
  manifest: unknown;
  sourceHash: string;
  actorId: string;
  boardId: string;
  noteId: string;
  expectedVersion: number;
  targetHash: string;
  // graph.py snapshots BEFORE an edit. user_uid identifies who triggered
  // capture, not who wrote the previous text. Both mappings are mandatory.
  authors: Record<string, string>;         // legacy user_uid -> Jazz savedBy
  previousWriters: Record<string, string>; // legacy revision ID -> Jazz previousWriter
};

const invalid = (reason: string): never => { throw new CanvasInvalid("Historical note: " + reason); };
const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

/** Hash JSON by key, not insertion order. snapshotJson is an opaque string
 * here; its inner digest below always covers the exact pre-zstd UTF-8 bytes. */
export function historicalRevisionHash(value: unknown): string {
  return sha256(JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]])) : v));
}

/** Stable across plan/apply and replay. Intentionally omit CLI mode/review flags. */
export function historicalRevisionRequestHash(input: HistoricalNoteRevisionRequest): string {
  const { manifest, sourceHash, actorId, boardId, noteId, expectedVersion, targetHash, authors, previousWriters } = input;
  return historicalRevisionHash({ manifest, sourceHash, actorId, boardId, noteId, expectedVersion, targetHash, authors, previousWriters });
}

const opaqueId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/);
const uuid = z.string().regex(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/);
const noteIdSchema = z.string().regex(canvasEntityIdPattern);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const version = z.number().int().positive().safe();
const validDay = (s: string) => {
  const d = new Date(s.slice(0, 19) + "Z");
  return !s.startsWith("0000") && Number.isFinite(d.getTime()) && d.toISOString().slice(0, 19) === s.slice(0, 19);
};
const capturedAt = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/).refine(validDay);
const noteTime = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z?$/).refine(validDay);
const revision = z.object({
  id: opaqueId, userUid: opaqueId, createdAt: capturedAt, snapshotHash: digest,
  snapshotJson: z.string().max(65536).refine(s => Buffer.byteLength(s) <= 65536 && !/[\uD800-\uDFFF]/u.test(s)),
}).strict();
const manifestSchema = z.object({
  format: z.literal("dim0.legacy-note-revisions.v1"), graphId: uuid, noteId: noteIdSchema,
  revisions: z.tuple([revision, revision]),
}).strict();

// Intentionally narrow, shared by the projected live note and both historical
// payloads. No parent, sidecar, links, asset data, runtime fields or groups.
const number = z.number().finite();
const coordinate = number.min(-1_000_000).max(1_000_000);
const dimension = number.positive().max(1_000_000);
const color = z.string().regex(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i);
const richText = (limit: number) => z.object({
  markdown: z.string().max(limit).refine(text =>
    !/[\uD800-\uDFFF]/u.test(text) &&
    !/(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets|!\[)/i.test(text)),
  searchable: z.boolean().optional(),
}).strict();
const style = z.object({
  type: z.literal("text"), groupIds: z.tuple([]).optional(),
  angle: number.optional(), strokeColor: color.optional(), backgroundColor: color.optional(), textColor: color.optional(),
  strokeWidth: number.min(0).max(64).optional(), strokeStyle: z.enum(["solid", "dashed", "dotted"]).optional(),
  fillStyle: z.enum(["solid", "hachure", "cross-hatch", "zigzag", "dots"]).optional(),
  opacity: number.min(0).max(100).optional(), roughness: number.min(0).max(2).optional(),
  roundness: number.min(0).max(3).optional(), fontSize: z.enum(["S", "M", "L", "XL"]).optional(),
  fontFamily: z.enum(["handwriting", "sans-serif", "serif", "monospace", "informal"]).optional(),
  textAlign: z.enum(["left", "center", "right"]).optional(),
  textStyle: z.enum(["normal", "bold", "italic", "underline", "strikethrough"]).optional(),
}).strict();
const prop = <T extends string>(type: T) => z.object({ id: opaqueId.optional(), type: z.literal(type) }).strict();
const properties = z.object({
  nodePosition: prop("position").extend({
    isLocalOffset: z.literal(false).optional(),
    position: z.object({ x: coordinate, y: coordinate }).strict(),
  }),
  nodeSize: prop("size").extend({ size: z.object({ width: dimension, height: dimension }).strict() }),
  nodeZIndex: prop("number").extend({ number: number.int().safe() }).optional(),
  pinned: prop("boolean").extend({ boolean: z.boolean() }).optional(),
  listOrder: prop("number").extend({ number }).optional(),
  // Empty fields emitted by both NoteProperties and the native Text template.
  emoji: prop("icon").extend({ icon: z.object({ type: z.literal("emoji"), emoji: z.literal("") }).strict() }).optional(),
  iconData: prop("icon").optional(), imageUrl: prop("image").optional(), url: prop("url").optional(),
  slideName: prop("text").optional(), slideNumber: prop("number").optional(),
  programmingLanguage: prop("text").extend({ text: z.literal("python") }).optional(),
}).strict();
const textNote = z.object({
  type: z.literal("note"), graphUid: uuid, id: noteIdSchema, version,
  content: richText(16000), label: richText(2000).optional(), style, properties,
  createdAt: noteTime.optional(), updatedAt: noteTime.optional(),
  minWidth: dimension.optional(), minHeight: dimension.optional(), roughSeed: number.int().safe().optional(),
  parentId: z.null().optional(),
}).strict();

/** Preserve all admitted fields and values; only change Python wire keys.
 * No merge with live text, geometry or unrelated template defaults. */
function readSnapshot(row: z.infer<typeof revision>, boardId: string, noteId: string) {
  if (sha256(row.snapshotJson) !== row.snapshotHash) return invalid("snapshot digest mismatch");
  let value: unknown;
  try {
    const camel = (v: unknown): unknown => {
      if (!v || typeof v !== "object" || Array.isArray(v)) return v;
      return Object.fromEntries(Object.entries(v).map(([key, item]) => {
        if (!/^[a-z]+(?:_[a-z]+)*$/.test(key)) return invalid("invalid legacy key");
        return [key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()), camel(item)];
      }));
    };
    value = camel(decodeHistoricalMembershipJson(Buffer.from(row.snapshotJson), "INVALID_SOURCE"));
  } catch {
    return invalid("malformed legacy snapshot");
  }
  validateCanvasPayload(boardId, "node", value);
  if (!textNote.safeParse(value).success || value.id !== noteId || !value.createdAt || Object.hasOwn(value, "parentId"))
    return invalid("expected an ordinary root Text snapshot");
  return value;
}

function exactMapping(table: Record<string, string>, keys: string[]) {
  const required = new Set(keys);
  if (!table || typeof table !== "object" || Array.isArray(table) || Object.keys(table).length !== required.size ||
      keys.some(key => !Object.hasOwn(table, key) || !uuid.safeParse(table[key]).success))
    return invalid("missing or ambiguous identity mapping");
}

/** Derive reviewed rows from a recorded writer on exact receipt replay ONLY.
 * A fresh import must instead pass the current entity to planHistoricalNoteRevisions. */
export function reviewedHistoricalNoteRevisions(input: HistoricalNoteRevisionRequest, targetWriter: string) {
  const { actorId, boardId, noteId, sourceHash, targetHash, expectedVersion, authors, previousWriters } = input;
  const parsed = manifestSchema.safeParse(input.manifest);
  if (!parsed.success || parsed.data.graphId !== boardId || parsed.data.noteId !== noteId ||
      !uuid.safeParse(actorId).success || !uuid.safeParse(targetWriter).success ||
      !version.safeParse(expectedVersion).success || expectedVersion > Number.MAX_SAFE_INTEGER - 2 ||
      !digest.safeParse(targetHash).success || historicalRevisionHash(input.manifest) !== sourceHash)
    return invalid("invalid source or digest");
  const { revisions } = parsed.data;
  const [first, second] = revisions;
  // Compare fixed-width UTC strings, never Date's millisecond-truncated value.
  if (first.id === second.id || first.createdAt >= second.createdAt || first.snapshotHash === second.snapshotHash)
    return invalid("expected two distinct ordered revisions");

  exactMapping(authors, revisions.map(r => r.userUid));
  exactMapping(previousWriters, revisions.map(r => r.id));
  if (first.userUid !== second.userUid && authors[first.userUid] === authors[second.userUid])
    return invalid("ambiguous capture actor");

  const entityId = jazzCanvasStorageId(noteId);
  const snapshots = revisions.map(r => readSnapshot(r, boardId, noteId));
  const rows = revisions.map((revision, index) => {
    const sequence = index + 1;
    // A legacy counter is not a Jazz CAS version. Both snapshots attach at
    // the same target version. Their native sequence alone controls order.
    const snapshot = { ...snapshots[index]!, version: expectedVersion };
    return {
      id: uuidFromHash("dim0:note-revision:v1", boardId, entityId, String(sequence)),
      boardId, entityId, sequence, snapshot, snapshotVersion: expectedVersion,
      previousWriter: previousWriters[revision.id]!, savedBy: authors[revision.userUid]!, consumed: false as const,
    };
  });
  const provenance = revisions.map(({ id, userUid, createdAt, snapshotHash }, index) => ({
    id, userUid, createdAt, snapshotHash, sourceVersion: snapshots[index]!.version as number,
    authorId: authors[userUid]!, previousWriter: previousWriters[id]!,
  }));
  const head = { id: entityId, boardId, entityId, lastVersion: expectedVersion, nextSequence: 3, deleted: false as const };
  const plan = { sourceHash, boardId, noteId, expectedVersion, targetHash, targetWriter, actorId, rows, head, provenance };
  return { ...plan, planHash: historicalRevisionHash(plan) };
}

export function planHistoricalNoteRevisions(input: HistoricalNoteRevisionRequest, target: CanvasEntity) {
  const { boardId, noteId, expectedVersion, targetHash } = input;
  if (!target || target.kind !== "node" || target.boardId !== boardId || target.id !== noteId ||
      target.version !== expectedVersion || !textNote.safeParse(target.payload).success ||
      target.payload.id !== noteId || target.payload.graphUid !== boardId || target.payload.version !== expectedVersion ||
      historicalRevisionHash(target.payload) !== targetHash)
    return invalid("unexpected live Text target or version");
  validateCanvasPayload(boardId, "node", target.payload);
  return reviewedHistoricalNoteRevisions(input, target.updatedBy);
}

export type HistoricalNoteRevisionPlan = ReturnType<typeof planHistoricalNoteRevisions>;
