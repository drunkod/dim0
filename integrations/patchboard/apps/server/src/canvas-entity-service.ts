import {retirePageLifetimes, type PageLifetimeRetirementStore} from "./page-lifetime-retirement.ts";
import {assertNewNodeWithinQuota} from "./jazz-document-quota.ts";
import {jazzQuotaNodeType} from "../../../packages/jazz-schema/document-plan-limit.ts";
import type { Db, JsonValue } from "jazz-tools";
import { createHash } from "node:crypto";
import { z } from "zod";
import { app } from "@patchboard/jazz-schema";
import { captureLinkedDeletion,recordNoteRevision,reserveRecreatedCanvasId } from "./canvas-note-revisions.ts";
import {ordinarySchedulePayload} from "./community-view/schedule-supplement-policy.ts";
import folderLimits from "@patchboard/jazz-schema/canvas-folder-limits.json" with { type: "json" };

/** Transport-safe, unmodified Dim0 canvas records (notes, documents and links). */
export type CanvasEntityKind = "node" | "link";
export type CanvasPayload = Record<string, JsonValue>;
export type CanvasEntity = {
  id: string;
  boardId: string;
  kind: CanvasEntityKind;
  payload: CanvasPayload;
  version: number;
  updatedBy: string;
};

export class CanvasPermissionDenied extends Error {
  constructor() { super("Board membership or editor permission required"); this.name = "CanvasPermissionDenied"; }
}

export class CanvasConflict extends Error {
  constructor() { super("Entity already exists or expected version does not match"); this.name = "CanvasConflict"; }
}

export class CanvasInvalid extends Error {
  constructor(message: string) { super(message); this.name = "CanvasInvalid"; }
}

/** Stable, caller-actionable hierarchy denials, identical across adapters. */
export class CanvasHierarchyConflict extends Error {
  constructor(readonly code: "USE_MOVE_CANVAS_ENTITIES" | "FOLDER_NOT_EMPTY" | "FOLDER_TYPE_IMMUTABLE" | "ENTITY_HAS_LINKS" | "SHEET_ANCESTRY_CHANGED") {
    super(code); this.name = "CanvasHierarchyConflict";
  }
}

/** Dim0 emits 32-character UUIDs; Jazz requires canonical 36-character keys. */
export const canvasEntityIdPattern =
  /^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i;

/** Explicit approval of one connector or a complete bounded two- or three-connector set. */
export const linkedDeletionTarget=z.object({
  entity_id:z.string().regex(canvasEntityIdPattern),
  expected_version:z.number().int().positive().max(Number.MAX_SAFE_INTEGER-2),
}).strict();
export const linkedDeletionTargets=z.array(linkedDeletionTarget).min(2).max(3);

/** Query options shared by transport adapters for legacy and scoped pages. */
export const canvasPageQuery = z.object({
  offset: z.number().int().nonnegative().safe().optional(),
  limit: z.number().int().min(1).max(500).optional(),
  parent_id: z.union([z.string().regex(canvasEntityIdPattern), z.null()]).optional(),
  kind: z.enum(["node", "link"]).optional(),
  node_type: z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/).optional(),
  projection: z.enum(["full", "metadata"]).optional(),
  cursor: z.union([z.string().regex(/^[A-Za-z0-9_.-]{1,160}$/), z.null()]).optional(),
}).strict();
export type CanvasPageQuery = z.infer<typeof canvasPageQuery>;

/** Map an original Dim0 entity ID to the deterministic Jazz row ID. */
export function jazzCanvasStorageId(id: string): string {
  if (!canvasEntityIdPattern.test(id)) throw new CanvasInvalid("Canvas entity must have a UUID");
  const hex = id.replace(/-/g, "").toLowerCase();
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/** Reject mismatched graph IDs and malformed payloads before touching Jazz. */
export function validateCanvasPayload(
  boardId: string, kind: CanvasEntityKind, payload: unknown,
): asserts payload is CanvasPayload {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new CanvasInvalid("Canvas payload must be a JSON object");
  }
  const obj = payload as Record<string, unknown>;
  if (typeof obj.id !== "string" || !canvasEntityIdPattern.test(obj.id)) {
    throw new CanvasInvalid("Canvas entity must have a UUID");
  }
  if (obj.graphUid !== boardId) {
    throw new CanvasInvalid("Cannot write an entity to another board");
  }
  if ((kind === "link" && obj.type !== "link") ||
      (kind === "node" && obj.type !== "note" && obj.type !== "document")) {
    throw new CanvasInvalid("Canvas entity kind/type mismatch");
  }
  if (kind === "link" && (typeof obj.source !== "string" || typeof obj.target !== "string")) {
    throw new CanvasInvalid("Link must have source and target IDs");
  }
  if(Object.hasOwn(obj,"sheetParentId")&&(typeof obj.sheetParentId!=="string"||
      !canvasEntityIdPattern.test(obj.sheetParentId)||kind!=="node"||obj.type!=="note"||
      !obj.style||typeof obj.style!=="object"||Array.isArray(obj.style)||!("type" in obj.style)||obj.style.type!=="sheet"||
      Object.hasOwn(obj,"parentId")))
    throw new CanvasInvalid("Invalid Sheet parent");
  const serialized = JSON.stringify(obj);
  if (!serialized || serialized.length > 128_000 ||
      JSON.parse(serialized) === null) {
    throw new CanvasInvalid("Canvas payload must be JSON smaller than 128 kB");
  }
}

/** Legacy full writes can echo or omit server-owned presentation data; only the dedicated writer may change it. */
export function ordinaryCanvasWritePayload(previous:CanvasPayload|null,incoming:CanvasPayload):CanvasPayload {
  const merged=ordinarySchedulePayload(previous,incoming);
  if(!merged)throw new CanvasInvalid("The schedule supplement requires its dedicated board editor");
  return merged;
}

/** Performs the permission check within the same Jazz transaction as a mutation. */
export async function checkAccess(
  reader: Pick<Db, "one">, boardId: string, actorId: string, write: boolean,
) {
  const board = await reader.one(app.boards.where({ id: boardId }));
  if (!board) throw new CanvasPermissionDenied();
  if (board.ownerId === actorId) return;
  const member = await reader.one(app.boardMembers.where({ boardId, userId: actorId }));
  if (!member || (write && member.role !== "editor" && member.role !== "admin")) {
    throw new CanvasPermissionDenied();
  }
}

/** Expose the original Dim0 entity ID, never the canonical Jazz storage key. */
export function projectCanvasEntity(row: {
  id: string; boardId: string; kind: CanvasEntityKind; payload: unknown;
  version: number; updatedBy: string;
}): CanvasEntity {
  const payload = row.payload as CanvasPayload;
  const originalId = payload?.id;
  if (typeof originalId !== "string" || jazzCanvasStorageId(originalId) !== row.id.toLowerCase()) {
    throw new CanvasInvalid("Stored Jazz entity ID mismatch");
  }
  return { id: originalId, boardId: row.boardId, kind: row.kind, payload, version: row.version, updatedBy: row.updatedBy };
}

/** Derive a Dim0 edit role from Jazz membership, never from a client claim. */
export async function canvasBoardRole(
  db: Db, boardId: string, actorId: string,
): Promise<"owner" | "member" | "viewer"> {
  const board = await db.one(app.boards.where({ id: boardId }));
  if (!board) throw new CanvasPermissionDenied();
  if (board.ownerId === actorId) return "owner";
  const member = await db.one(app.boardMembers.where({ boardId, userId: actorId }));
  if (!member) throw new CanvasPermissionDenied();
  return member.role === "editor" || member.role === "admin" ? "member" : "viewer";
}

/** Single-board discovery, bound to either verified session or approved OAuth grant. */
export async function describeCanvasBoard(db:Db,boardId:string,actorId:string){
  await checkAccess(db,boardId,actorId,false);
  const board=await db.one(app.boards.where({id:boardId}));
  if(!board)throw new CanvasPermissionDenied();
  return {board_id:board.id,title:board.title};
}

/** Read the complete canonical snapshot; canvas hydration must never truncate the board. */
export async function listCanvasEntities(
  db: Db, boardId: string, actorId: string,
): Promise<CanvasEntity[]> {
  await checkAccess(db, boardId, actorId, false);
  const rows = await db.all(app.canvasEntities.where({ boardId,deleted:false }));
  return rows.map(projectCanvasEntity);
}

/** Bounded, deterministic entity pages for external and native assistant callers.
 * Concurrent writes may shift offsets; the canvas uses the complete snapshot instead.
 */
export async function listCanvasEntityPage(db: Db, boardId: string, actorId: string,
  offset = 0, limit = 100) {
  await checkAccess(db, boardId, actorId, false);
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 500)
    throw new CanvasInvalid("Invalid canvas page");
  const rows = await db.all(app.canvasEntities.where({ boardId,deleted:false }).orderBy("id", "asc").offset(offset).limit(limit+1));
  return { board_id: boardId, entities: rows.slice(0,limit).map(projectCanvasEntity),
    next_offset: rows.length > limit ? offset+limit : null };
}

type CanvasMetadata = {
  id: string; boardId: string; kind: CanvasEntityKind; version: number; updatedBy: string;
  parent_id: string | null; sheet_parent_id: string | null; node_type: string | null; title: string | null;
};

function canvasNodeType(entity: CanvasEntity): string | null {
  if (entity.kind !== "node") return null;
  if (entity.payload.type === "document") return "document";
  const style = entity.payload.style;
  return style && typeof style === "object" && !Array.isArray(style) && typeof style.type === "string" && /^[a-z][a-z0-9_-]{0,63}$/.test(style.type)
    ? style.type : null;
}

function canvasMetadata(entity: CanvasEntity): CanvasMetadata {
  const label = entity.payload.label;
  const rawTitle = label && typeof label === "object" && !Array.isArray(label) &&
    typeof label.markdown === "string" ? label.markdown : null;
  let title = rawTitle?.slice(0, 160) ?? null;
  if (title && /[\uD800-\uDBFF]$/.test(title)) title = title.slice(0, -1);
  const parent = entity.payload.parentId;
  const sheet = entity.payload.sheetParentId;
  return {
    id: entity.id, boardId: entity.boardId, kind: entity.kind, version: entity.version,
    updatedBy: entity.updatedBy,
    parent_id: typeof parent === "string" && canvasEntityIdPattern.test(parent) ? parent : null,
    sheet_parent_id: typeof sheet === "string" && canvasEntityIdPattern.test(sheet) ? sheet : null,
    node_type: canvasNodeType(entity), title,
  };
}

/** Read a live keyset page; pages are not snapshots, so inserts or moves at/before
 * the cursor may be missed while current rows after it resume without repeats.
 */
async function scopedCanvasEntityPage(db: Db, boardId: string, actorId: string, input: CanvasPageQuery) {
  const limit = input.limit ?? 100;
  const projection = input.projection ?? "full";
  const parentScope = input.parent_id === undefined ? "all" : input.parent_id === null ? null : jazzCanvasStorageId(input.parent_id);
  const fingerprint = createHash("sha256").update(JSON.stringify([
    boardId.toLowerCase(), parentScope, input.kind ?? null, input.node_type ?? null, projection,
  ])).digest("base64url");
  let after: string | null = null;
  if (input.cursor != null) {
    const parts = input.cursor.split(".");
    if (parts.length !== 3 || parts[0] !== "v1" || parts[1] !== fingerprint ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(parts[2]!))
      throw new CanvasInvalid("Invalid canvas cursor");
    after = parts[2]!;
  }
  let folderId: string | null = null;
  if (typeof input.parent_id === "string") {
    const path = await resolveCanvasFolderPath(db, boardId, input.parent_id);
    folderId = jazzCanvasStorageId(path.at(-1)!.id);
  }

  const idRows = await db.all(app.canvasEntities.where({
    boardId, deleted: false, ...(input.kind ? { kind: input.kind } : {}),
  }).select("id").orderBy("id", "asc"));
  const ids = [...new Set(idRows.map(row => row.id.toLowerCase()))].filter(id => after === null || id > after).sort();
  const entities: (CanvasEntity | CanvasMetadata)[] = [];
  const itemBudget = projection === "metadata" ? 7000 : 192000;
  let used = 0, truncated = false, hasMore = false;
  let last: string | null = null;
  for (let start = 0; start < ids.length; start += 64) {
    const batch = ids.slice(start, start + 64);
    const rows = await db.all(app.canvasEntities.where({
      boardId, deleted: false, ...(input.kind ? { kind: input.kind } : {}), id: { in: batch },
    }));
    const ordered = rows.slice().sort((a, b) => a.id.toLowerCase() < b.id.toLowerCase() ? -1 : a.id.toLowerCase() > b.id.toLowerCase() ? 1 : 0);
    for (const row of ordered) {
      const key = row.id.toLowerCase();
      if (after !== null && key <= after) continue;
      const entity = projectCanvasEntity(row);
      const payload = entity.payload;
      if (parentScope !== "all") {
        if (Object.hasOwn(payload, "sheetParentId")) continue;
        const parent = payload.parentId;
        if (parent != null && (typeof parent !== "string" || !canvasEntityIdPattern.test(parent))) continue;
        const actualParent = typeof parent === "string" ? jazzCanvasStorageId(parent) : null;
        if (actualParent !== folderId) continue;
      }
      const nodeType = canvasNodeType(entity);
      if (input.node_type !== undefined && nodeType !== input.node_type) continue;
      if (entities.length >= limit) { hasMore = true; break; }
      const projected = projection === "metadata" ? canvasMetadata(entity) : entity;
      const serialized = JSON.stringify(projected);
      const added = serialized.length + (entities.length ? 1 : 0);
      if (used + added > itemBudget && entities.length > 0) { truncated = true; hasMore = true; break; }
      entities.push(projected);
      used += added;
      last = key;
    }
    if (hasMore) break;
  }
  await checkAccess(db, boardId, actorId, false);
  const next_cursor = hasMore && last !== null ? `v1.${fingerprint}.${last}` : null;
  return { board_id: boardId, entities, next_offset: null, projection, next_cursor, has_more: hasMore, truncated };
}

/** Dispatch legacy offset requests unchanged and scoped requests to keyset paging. */
export async function queryCanvasEntityPage(db: Db, boardId: string, actorId: string, input: CanvasPageQuery) {
  await checkAccess(db, boardId, actorId, false);
  const parsed = canvasPageQuery.safeParse(input);
  if (!parsed.success) throw new CanvasInvalid("Invalid canvas page query");
  const query = parsed.data;
  const scoped = query.parent_id !== undefined || query.kind !== undefined || query.node_type !== undefined ||
    query.projection !== undefined || query.cursor !== undefined;
  if (!scoped) {
    const result = await listCanvasEntityPage(db, boardId, actorId, query.offset ?? 0, query.limit ?? 100);
    await checkAccess(db, boardId, actorId, false);
    return result;
  }
  if (query.offset !== undefined) throw new CanvasInvalid("Offset is unavailable for scoped canvas pages");
  return scopedCanvasEntityPage(db, boardId, actorId, query);
}

/** Read one entity without exposing another board's IDs. */
export async function getCanvasEntity(
  db: Db, boardId: string, actorId: string, id: string,
): Promise<CanvasEntity | null> {
  await checkAccess(db, boardId, actorId, false);
  const row = await db.one(app.canvasEntities.where({ id: jazzCanvasStorageId(id),deleted:false }));
  return row?.boardId === boardId ? projectCanvasEntity(row) : null;
}

/** Folder type and ancestry use the canonical canvas payload, not a second tree. */
export function isCanvasFolder(kind: CanvasEntityKind, payload: CanvasPayload): boolean {
  const style = payload.style;
  return kind === "node" && payload.type === "note" && !!style &&
    typeof style === "object" && !Array.isArray(style) && style.type === "folder";
}

/** Identify canonical sheet notes, which are pages rather than canvas folders. */
export function isCanvasSheet(kind: CanvasEntityKind, payload: CanvasPayload): boolean {
  const style = payload.style;
  return kind === "node" && payload.type === "note" && !!style &&
    typeof style === "object" && !Array.isArray(style) && style.type === "sheet";
}

/** Resolve a root-to-folder path under a caller's already-checked board access. */
export async function resolveCanvasFolderPath(reader: Pick<Db, "one">, boardId: string, target: string | null) {
  const path: CanvasEntity[] = [];
  const seen = new Set<string>();
  let id = target;
  while (id !== null) {
    const key = jazzCanvasStorageId(id);
    if (seen.has(key) || path.length >= folderLimits.maxDepth)
      throw new CanvasInvalid("Invalid folder depth or cycle");
    seen.add(key);
    const row = await reader.one(app.canvasEntities.where({ id: key,deleted:false }));
    if (!row || row.boardId !== boardId) throw new CanvasPermissionDenied();
    const folder = projectCanvasEntity(row);
    if (!isCanvasFolder(folder.kind, folder.payload)) throw new CanvasInvalid("Parent must be a folder");
    path.unshift(folder);
    const parent = folder.payload.parentId;
    if (parent != null && typeof parent !== "string") throw new CanvasInvalid("Invalid folder parent");
    id = parent ?? null;
  }
  return path;
}

/** Validate new parent and folder count inside the same insert transaction. */
export async function validateCanvasCreatePlacement(reader: Pick<Db, "one" | "all">, boardId: string,
  kind: CanvasEntityKind, payload: CanvasPayload) {
  if (Object.hasOwn(payload, "sheetParentId")) {
    const sheetParent = payload.sheetParentId;
    if (typeof sheetParent !== "string" || !canvasEntityIdPattern.test(sheetParent) ||
        !isCanvasSheet(kind, payload) || Object.hasOwn(payload, "parentId") || sheetParent === payload.id)
      throw new CanvasInvalid("Invalid Sheet parent");
    const seen = new Set([jazzCanvasStorageId(payload.id as string)]);
    let cursor: string | null = sheetParent;
    let depth = 1;
    while (cursor !== null) {
      const key = jazzCanvasStorageId(cursor);
      if (seen.has(key) || depth > 16) throw new CanvasInvalid("Invalid Sheet depth or cycle");
      seen.add(key);
      const row = await reader.one(app.canvasEntities.where({ id: key,deleted:false }));
      if (!row || row.boardId !== boardId) throw new CanvasInvalid("Sheet parent must belong to this board");
      const parent = projectCanvasEntity(row);
      if (!isCanvasSheet(parent.kind, parent.payload)) throw new CanvasInvalid("Sheet parent must be a Sheet");
      if(depth===1)payload.sheetParentId=parent.id;
      const next = parent.payload.sheetParentId;
      if (next != null && (typeof next !== "string" || !canvasEntityIdPattern.test(next)))
        throw new CanvasInvalid("Invalid Sheet parent");
      cursor = typeof next === "string" ? next : null;
      depth++;
    }
    return;
  }
  const parent = payload.parentId;
  if (parent != null && typeof parent !== "string") throw new CanvasInvalid("Invalid folder parent");
  const path = await resolveCanvasFolderPath(reader, boardId, parent ?? null);
  const parentId = path.at(-1)?.id ?? null;
  if (parentId) payload.parentId = parentId;
  if (!isCanvasFolder(kind, payload)) return;
  if (path.length >= folderLimits.maxDepth) throw new CanvasInvalid("Maximum folder depth reached");
  const rows = await reader.all(app.canvasEntities.where({ boardId, kind: "node",deleted:false }));
  const count = rows.filter(row => {
    const entity = projectCanvasEntity(row);
    const parent = entity.payload.parentId;
    return isCanvasFolder(entity.kind, entity.payload) &&
      (parentId === null ? parent == null : typeof parent === "string" &&
        canvasEntityIdPattern.test(parent) && jazzCanvasStorageId(parent) === jazzCanvasStorageId(parentId));
  }).length;
  if (count >= folderLimits.maxFoldersPerLayer) throw new CanvasInvalid("Maximum folders per layer reached");
}

/** Resolve attached endpoints in the same transaction as link creation/update.
 * Legacy free endpoints retain their empty-string sentinel. Typed links require both.
 */
async function validateCanvasLinkEndpoints(reader: Pick<Db, "one">, boardId: string,
  payload: CanvasPayload, inferParent: boolean) {
  const endpoints: CanvasEntity[] = [];
  for (const field of ["source", "target"] as const) {
    const id = payload[field];
    if (id === "") {
      if(inferParent){
        const props=payload.properties;
        const key=field==="source"?"startPoint":"endPoint";
        const point=props&&typeof props==="object"&&!Array.isArray(props)?props[key]:null;
        const value=point&&typeof point==="object"&&!Array.isArray(point)?point.position:null;
        if(!point||typeof point!=="object"||Array.isArray(point)||point.isLocalOffset!==false||
          !value||typeof value!=="object"||Array.isArray(value)||typeof value.x!=="number"||
          typeof value.y!=="number"||!Number.isFinite(value.x)||!Number.isFinite(value.y))
          throw new CanvasInvalid("Free connector end requires a world point");
      }
      continue;
    }
    if (typeof id !== "string" || !canvasEntityIdPattern.test(id)) throw new CanvasInvalid("Invalid link endpoint");
    const row = await reader.one(app.canvasEntities.where({ id: jazzCanvasStorageId(id),deleted:false }));
    if (!row || row.boardId !== boardId) throw new CanvasPermissionDenied();
    if (row.kind !== "node") throw new CanvasInvalid("Link endpoint must be a node");
    const node = projectCanvasEntity(row);
    if (isCanvasSheet(node.kind, node.payload) && Object.hasOwn(node.payload, "sheetParentId"))
      throw new CanvasInvalid("Nested Sheets cannot be link endpoints");
    payload[field] = node.id;
    endpoints.push(node);
  }
  if (inferParent && endpoints.length) {
    const parent = endpoints[0]!.payload.parentId ?? null;
    if (endpoints.some(node=>(node.payload.parentId??null)!==parent))
      throw new CanvasInvalid("Link endpoints must be in the same folder");
    if(Object.hasOwn(payload,"parentId")){
      const explicit=payload.parentId??null;
      if(explicit!==parent&&(typeof explicit!=="string"||typeof parent!=="string"||
        jazzCanvasStorageId(explicit)!==jazzCanvasStorageId(parent)))
        throw new CanvasInvalid("Link parent must match attached endpoint folder");
    }
    if (parent === null) delete payload.parentId;
    else payload.parentId = parent;
  }
  for (const node of endpoints)
    if ((node.payload.parentId ?? null) !== (payload.parentId ?? null))
      throw new CanvasInvalid("Link and endpoints must be in the same folder");
}

/** Optional trusted process-local observer; never part of a client payload. */
function notifyPreparedWrite(prepared?:()=>void):void{
  try{prepared?.()}catch{/* observational telemetry cannot change the domain result */}
}

type CanvasCreateInput={ boardId: string; actorId: string; kind: CanvasEntityKind; payload: CanvasPayload; inferLinkParent?: boolean; beforeWriteSubmit?:()=>void };
type CanvasCreateTx=Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];
/** Shared insert body for typed/raw and receipt-backed compatibility create. */
export async function createCanvasEntityInTransaction(tx:CanvasCreateTx,input:CanvasCreateInput,prepared?:()=>void):Promise<CanvasEntity>{
  validateCanvasPayload(input.boardId,input.kind,input.payload);
  const payload={...ordinaryCanvasWritePayload(null,input.payload)};
  const storageId=jazzCanvasStorageId(payload.id as string);
  await checkAccess(tx, input.boardId, input.actorId, true);
  input.beforeWriteSubmit?.();
  const existing = await tx.one(app.canvasEntities.where({ id: storageId }));
  if(existing && existing.boardId!==input.boardId)throw new CanvasPermissionDenied();
  if(existing && !existing.deleted)throw new CanvasConflict();
  if (input.kind === "link") await validateCanvasLinkEndpoints(tx, input.boardId, payload, input.inferLinkParent === true);
  if (Object.hasOwn(payload, "sheetParentId") || payload.parentId != null || isCanvasFolder(input.kind, payload))
    await validateCanvasCreatePlacement(tx, input.boardId, input.kind, payload);
  const quotaType=jazzQuotaNodeType(input.kind,payload);
  if(quotaType)await assertNewNodeWithinQuota(tx,input.boardId,input.actorId,quotaType);
  const version=await reserveRecreatedCanvasId(tx,input.boardId,input.kind,payload);
  if(version!==1)payload.version=version;
  input.beforeWriteSubmit?.();
  if(existing){
    if(!existing.deleted||version===1||existing.kind!==input.kind)throw new CanvasConflict();
    notifyPreparedWrite(prepared);
    tx.update(app.canvasEntities,storageId,{payload,version,updatedBy:input.actorId,deleted:false});
  }else{
    notifyPreparedWrite(prepared);
    tx.insert(app.canvasEntities, {
      boardId: input.boardId, kind: input.kind, payload,
      version, updatedBy: input.actorId,
    }, { id: storageId });
  }
  return { id: payload.id as string, boardId: input.boardId, kind: input.kind,
    payload, version, updatedBy: input.actorId };
}

/** Atomically create a complete node/link with its original Dim0 ID. */
export async function createCanvasEntity(db:Db,input:CanvasCreateInput,prepared?:()=>void):Promise<CanvasEntity>{
  validateCanvasPayload(input.boardId,input.kind,input.payload);
  input.beforeWriteSubmit?.();
  const result=await db.serializableTransaction(tx=>createCanvasEntityInTransaction(tx,input,prepared));
  await result.wait({timeoutMs:10_000});
  return result.value;
}

/** Compare-and-swap update, preserving immutable identity, scope and entity kind. */
export async function updateCanvasEntity(
  db: Db,
  input: { boardId: string; actorId: string; id: string; expectedVersion: number; payload: CanvasPayload },
  prepared?:()=>void,
): Promise<CanvasEntity> {
  const result = await db.serializableTransaction(async (tx) => {
    await checkAccess(tx, input.boardId, input.actorId, true);
    const entity = await tx.one(app.canvasEntities.where({ id: jazzCanvasStorageId(input.id),deleted:false }));
    if (!entity || entity.boardId !== input.boardId) throw new CanvasPermissionDenied();
    if (entity.version !== input.expectedVersion) throw new CanvasConflict();
    validateCanvasPayload(input.boardId, entity.kind, input.payload);
    if (input.payload.id !== input.id) throw new CanvasInvalid("Cannot change entity ID");
    const previous = projectCanvasEntity(entity).payload;
    if ((previous.type === "document") !== (input.payload.type === "document"))
      throw new CanvasInvalid("Document identity is immutable");
    // The generic replacement contract cannot bypass the atomic, receipt-backed
    // move command. Require a separate move even when the caller edits content.
    if ((previous.parentId ?? null) !== (input.payload.parentId ?? null))
      throw new CanvasHierarchyConflict("USE_MOVE_CANVAS_ENTITIES");
    if (isCanvasFolder(entity.kind, previous) !== isCanvasFolder(entity.kind, input.payload))
      throw new CanvasHierarchyConflict("FOLDER_TYPE_IMMUTABLE");
    if (previous.sheetParentId !== input.payload.sheetParentId)
      throw new CanvasInvalid("Sheet parent is immutable");
    if (Object.hasOwn(previous, "sheetParentId") && !isCanvasSheet(entity.kind, input.payload))
      throw new CanvasInvalid("Nested Sheet type is immutable");
    if (isCanvasSheet(entity.kind, previous) && !isCanvasSheet(entity.kind, input.payload)) {
      const children = await tx.all(app.canvasEntities.where({ boardId: input.boardId, kind: "node",deleted:false }));
      if (children.some(row => typeof projectCanvasEntity(row).payload.sheetParentId==="string" && jazzCanvasStorageId(projectCanvasEntity(row).payload.sheetParentId as string) === jazzCanvasStorageId(input.id)))
        throw new CanvasHierarchyConflict("FOLDER_TYPE_IMMUTABLE");
    }
    const payload = { ...ordinaryCanvasWritePayload(previous,input.payload) };
    validateCanvasPayload(input.boardId,entity.kind,payload);
    // Same-type updates consume no additional slot. A generic style change
    // into a capped type is an allocation too, never a quota bypass.
    const quotaType=jazzQuotaNodeType(entity.kind,payload);
    if(quotaType&&quotaType!==jazzQuotaNodeType(entity.kind,previous))await assertNewNodeWithinQuota(tx,input.boardId,input.actorId,quotaType);
    await recordNoteRevision(tx, projectCanvasEntity(entity), input.actorId, false,payload);
    if (entity.kind === "link") await validateCanvasLinkEndpoints(tx, input.boardId, payload, false);
    const version = entity.version + 1;
    notifyPreparedWrite(prepared);
    tx.update(app.canvasEntities, jazzCanvasStorageId(input.id), {
      payload, version, updatedBy: input.actorId,
    });
    return { id: input.id, boardId: input.boardId, kind: entity.kind,
      payload, version, updatedBy: input.actorId };
  });
  await result.wait({ timeoutMs: 10_000 });
  return result.value;
}

/** Remove only an existing in-scope node/link under the current write grant. */
export async function deleteCanvasEntity(
  db: Db,
  input: { boardId: string; actorId: string; id: string; expectedVersion: number; incidentLink?:z.infer<typeof linkedDeletionTarget>;incidentLinks?:z.infer<typeof linkedDeletionTargets>;beforeWriteSubmit?:()=>void },
  lifetimes?: PageLifetimeRetirementStore,
): Promise<{ id: string; deleted: true }> {
  if((input.incidentLink&&input.incidentLinks)||
    (input.incidentLink&&!linkedDeletionTarget.safeParse(input.incidentLink).success)||
    (input.incidentLinks&&!linkedDeletionTargets.safeParse(input.incidentLinks).success))throw new CanvasInvalid("Invalid incident connector approval");
  const approvals=input.incidentLinks??(input.incidentLink?[input.incidentLink]:[]);
  const approved=new Map(approvals.map(item=>[jazzCanvasStorageId(item.entity_id),item.expected_version]));
  if(approved.size!==approvals.length)throw new CanvasInvalid("Invalid incident connector approval");
  input.beforeWriteSubmit?.();
  const result = await db.serializableTransaction(async (tx) => {
    await checkAccess(tx, input.boardId, input.actorId, true);
    const entity = await tx.one(app.canvasEntities.where({ id: jazzCanvasStorageId(input.id),deleted:false }));
    if (!entity || entity.boardId !== input.boardId) throw new CanvasPermissionDenied();
    if (entity.version !== input.expectedVersion) throw new CanvasConflict();
    if (isCanvasFolder(entity.kind, projectCanvasEntity(entity).payload)) {
      const rows = await tx.all(app.canvasEntities.where({ boardId: input.boardId,deleted:false }));
      const key = jazzCanvasStorageId(input.id);
      if (rows.some(row => {
        const parent = projectCanvasEntity(row).payload.parentId;
        return typeof parent === "string" && canvasEntityIdPattern.test(parent) &&
          jazzCanvasStorageId(parent) === key;
      })) throw new CanvasHierarchyConflict("FOLDER_NOT_EMPTY");
    }
    if (isCanvasSheet(entity.kind, projectCanvasEntity(entity).payload)) {
      const rows = await tx.all(app.canvasEntities.where({ boardId: input.boardId, kind: "node",deleted:false }));
      if (rows.some(row => typeof projectCanvasEntity(row).payload.sheetParentId==="string" && jazzCanvasStorageId(projectCanvasEntity(row).payload.sheetParentId as string) === jazzCanvasStorageId(input.id)))
        throw new CanvasHierarchyConflict("FOLDER_NOT_EMPTY");
    }
    let linked:Parameters<typeof recordNoteRevision>[5];
    const retainedLinks:CanvasEntity[]=[];
    if (entity.kind === "node") {
      const links = await tx.all(app.canvasEntities.where({ boardId: input.boardId, kind: "link",deleted:false }));
      const key = jazzCanvasStorageId(input.id);
      const incident=links.map(projectCanvasEntity).filter(row => [row.payload.source,row.payload.target].some(end =>
        typeof end==="string"&&canvasEntityIdPattern.test(end)&&jazzCanvasStorageId(end)===key));
      if(approvals.length){
        if(incident.length!==approvals.length||incident.some(link=>approved.get(jazzCanvasStorageId(link.id))!==link.version))throw new CanvasConflict();
        retainedLinks.push(...incident.sort((a,b)=>a.id.localeCompare(b.id)));
        const captures:Awaited<ReturnType<typeof captureLinkedDeletion>>[]=[];
        for(const link of retainedLinks)captures.push(await captureLinkedDeletion(tx,projectCanvasEntity(entity),link));
        if(new Set(captures.map(item=>jazzCanvasStorageId(item.peer.id))).size!==captures.length)
          throw new CanvasInvalid("Linked revision connectors require distinct peers");
        linked=captures.length===1?captures[0]:{links:captures};
      }else if(incident.length)throw new CanvasHierarchyConflict("ENTITY_HAS_LINKS");
    }else if(approvals.length)throw new CanvasInvalid("Incident approval requires a note");
    input.beforeWriteSubmit?.();
    // Only the explicit single-entity deletion path opts into eligible empty folder
    // retention. Existing nonempty and incident-connector guards run first.
    const retained=await recordNoteRevision(tx, projectCanvasEntity(entity), input.actorId, true,undefined,linked,isCanvasFolder(entity.kind,projectCanvasEntity(entity).payload));
    input.beforeWriteSubmit?.();
    if(retainedLinks.length&&!retained)throw new CanvasConflict();
    // Independent of whether note history retained this entity.
    if (lifetimes && entity.kind === "node") {
      await retirePageLifetimes(tx, lifetimes, {kind:"config", boardId:entity.boardId, configEntityId:entity.id});
      input.beforeWriteSubmit?.();
    }
    for(const link of retainedLinks)
      tx.update(app.canvasEntities,jazzCanvasStorageId(link.id),{deleted:true,version:link.version+1,updatedBy:input.actorId});
    if(retained)tx.update(app.canvasEntities,jazzCanvasStorageId(input.id),{deleted:true,version:entity.version+1,updatedBy:input.actorId});
    else tx.delete(app.canvasEntities, jazzCanvasStorageId(input.id));
    const document = await tx.one(app.canvasDocumentTexts.where({ id: jazzCanvasStorageId(input.id) }));
    if (document && document.boardId === input.boardId) tx.delete(app.canvasDocumentTexts, document.id);
    // A deleted applet must not leak runtime state into a later node with the
    // same ID. This cleanup is atomic with its authoritative Canvas deletion.
    const state = await tx.one(app.appletStates.where({ id: jazzCanvasStorageId(input.id) }));
    if (state && state.boardId === input.boardId) tx.delete(app.appletStates, state.id);
    input.beforeWriteSubmit?.();
    return { id: input.id, deleted: true as const };
  });
  await result.wait({ timeoutMs: 10_000 });
  return result.value;
}
