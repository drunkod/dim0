import { createHash } from "node:crypto";
import { z } from "zod";
import { PersistedWriteRejectedError, WriteWaitTimeoutError, type Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import folderLimits from "@patchboard/jazz-schema/canvas-folder-limits.json" with {type:"json"};
import {
  CanvasConflict, CanvasInvalid, CanvasPermissionDenied, canvasEntityIdPattern,
  isCanvasFolder, isCanvasSheet, jazzCanvasStorageId, validateCanvasPayload,
  type CanvasEntity, type CanvasPayload,
} from "./canvas-entity-service.ts";
import { CanvasPatchCommitUnknown } from "./canvas-versioned-patch.ts";
import { assertAppletSource } from "./canvas-applet-source.ts";

const adoptionChunkSchema=z.object({index:z.number().int().nonnegative(),text:z.string().min(1).max(1352).refine(t=>!!t.trim())}).strict();
export const adoptionDocumentsSchema=z.array(z.object({
  id:z.string().regex(canvasEntityIdPattern),title:z.string().min(1).max(2000).refine(t=>t===t.trim()&&/\.(md|markdown|txt)$/i.test(t)),
  pages:z.literal(1),chunks:z.array(adoptionChunkSchema).min(1).max(300),
}).strict()).min(1).max(500);
export type BoardAdoptionInput = {
  boardId: string; actorId: string; title: string; requestId: string; capturedSeq: number;
  entities: Array<{ kind: "node" | "link"; payload: CanvasPayload }>;
  documents?: z.infer<typeof adoptionDocumentsSchema> | undefined;
};

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const requestIdPattern = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;

export class BoardAdoptionConflict extends Error {
  constructor() { super("Board adoption request conflicts with an existing receipt"); this.name = "BoardAdoptionConflict"; }
}

/** Validate a complete immutable capture before opening a Jazz write transaction. */
export function prepareBoardAdoptionSnapshot(input: BoardAdoptionInput) {
  if (!uuid.test(input.boardId) || !uuid.test(input.actorId)) throw new CanvasInvalid("Board and actor IDs must be canonical UUIDs");
  const title = typeof input.title==="string"?input.title.trim():"";
  if (!title || title.length > 80) throw new CanvasInvalid("Board title must contain 1 to 80 characters");
  if (!requestIdPattern.test(input.requestId)) throw new CanvasInvalid("Invalid request ID");
  if (!Number.isSafeInteger(input.capturedSeq) || input.capturedSeq < 0) throw new CanvasInvalid("Invalid captured sequence");
  if (!Array.isArray(input.entities) || input.entities.length > 500) throw new CanvasInvalid("Board snapshot exceeds 500 entities");
  const parsed=input.documents===undefined?undefined:adoptionDocumentsSchema.safeParse(input.documents);
  if(parsed&&!parsed.success)throw new CanvasInvalid("Invalid adoption document text");
  const documents=parsed?.data?.sort((a,b)=>a.id.localeCompare(b.id))??[];
  const byDoc=new Map<string,(typeof documents)[number]>();
  const titles=new Set<string>();
  let chunkCount=0;
  for(const doc of documents){
    const storageId=jazzCanvasStorageId(doc.id);
    if(byDoc.has(storageId)||titles.has(doc.title)||doc.chunks.some((chunk,index)=>chunk.index!==index))
      throw new CanvasInvalid("Duplicate document or noncontiguous chunks");
    byDoc.set(storageId,doc);titles.add(doc.title);chunkCount+=doc.chunks.length;
  }
  if(chunkCount>10000)throw new CanvasInvalid("Too many document chunks");
  const json = JSON.stringify(input.documents===undefined?input.entities:{entities:input.entities,documents});
  if (new TextEncoder().encode(json).byteLength > MAX_SNAPSHOT_BYTES) throw new CanvasInvalid("Board snapshot exceeds 2 MiB");

  const ids = new Set<string>();
  const entities = input.entities.map(({ kind, payload }) => {
    if(kind!=="node"&&kind!=="link")throw new CanvasInvalid("Invalid canvas entity kind");
    validateCanvasPayload(input.boardId, kind, payload);
    const rawId = String(payload.id);
    const storageId = jazzCanvasStorageId(rawId);
    if (ids.has(storageId)) throw new CanvasInvalid("Duplicate canonical canvas entity ID");
    ids.add(storageId);
    if (kind === "node" && /(?:file:\/\/|blob:|asset:|data:image\/)/i.test(JSON.stringify(payload.properties??{})))throw new CanvasInvalid("Local asset references require a separate transfer");
    if (kind === "node" && payload.type === "document") {
      const doc=byDoc.get(storageId);
      const style=payload.style as CanvasPayload|undefined;
      const label=payload.label as CanvasPayload|undefined;
      const properties=payload.properties as CanvasPayload|undefined;
      const status=properties?.status as CanvasPayload|undefined;
      if(!doc||doc.id!==rawId||payload.parentId!=null||Object.hasOwn(payload,"sheetParentId")||
        style?.type!=="rectangle"||label?.markdown!==doc.title||status?.value!=="completed"||
        (Array.isArray(style.groupIds)&&style.groupIds.length))
        throw new CanvasInvalid("Document metadata and captured text must match");
      byDoc.delete(storageId);
    }
    if (kind === "node" && payload.style && typeof payload.style === "object" && !Array.isArray(payload.style) &&
        (payload.style as Record<string, unknown>).type === "applet") {
      const source = payload.content;
      const markdown = source && typeof source === "object" && !Array.isArray(source)
        ? (source as Record<string, unknown>).markdown : undefined;
      if (typeof markdown !== "string") throw new CanvasInvalid("Applet source is missing");
      assertAppletSource(markdown);
    }
    if (kind === "node" && payload.style && typeof payload.style === "object" && !Array.isArray(payload.style) &&
        (payload.style as Record<string, unknown>).type === "image")
      throw new CanvasInvalid("Asset-backed image nodes cannot be adopted until assets are supported");
    return { kind, payload: { ...payload }, storageId };
  });
  if(byDoc.size)throw new CanvasInvalid("Captured text is missing its document node");
  const fingerprint = createHash("sha256").update(JSON.stringify({ title, capturedSeq: input.capturedSeq,
    entities: entities.map(({ kind, payload }) => ({ kind, payload })), ...(input.documents===undefined?{}:{documents}) })).digest("hex");
  return { title, entities, documents, fingerprint };
}

/** Commit the final local snapshot and its immutable receipt atomically. */
export async function adoptCapturedBoard(db: Db, input: BoardAdoptionInput): Promise<{
  boardId: string; adopted: boolean; replayed: boolean; capturedSeq: number; entityCount: number;
}> {
  const prepared = prepareBoardAdoptionSnapshot(input);
  const receiptId = input.boardId;
  const replay = (prior: { boardId: string; actorId: string; requestId: string; fingerprint: string; capturedSeq: number; entityCount: number }) => {
    if (prior.boardId !== input.boardId || prior.actorId !== input.actorId || prior.requestId !== input.requestId ||
        prior.fingerprint !== prepared.fingerprint || prior.capturedSeq !== input.capturedSeq)
      throw new BoardAdoptionConflict();
    return { boardId: input.boardId, adopted: true, replayed: true,
      capturedSeq: prior.capturedSeq, entityCount: prior.entityCount };
  };

  const result = await db.serializableTransaction(async tx => {
    if(await tx.one(app.boardDeletionReceipts.where({id:input.boardId})))throw new BoardAdoptionConflict();
    const existing = await tx.one(app.boards.where({ id: input.boardId }));
    if (existing) {
      if (existing.ownerId !== input.actorId) throw new CanvasPermissionDenied();
      const prior = await tx.one(app.boardAdoptionReceipts.where({ id: receiptId }));
      if (prior) return replay(prior);
      throw new CanvasConflict();
    }
    const prior = await tx.one(app.boardAdoptionReceipts.where({ id: receiptId }));
    if (prior) throw new CanvasConflict();

    // Validate the hierarchy against a pure in-memory reader, then stage parents
    // before descendants and defer links until all nodes are known.
    const byId = new Map(prepared.entities.map(entity => [entity.storageId, entity]));
    const staged = new Map<string, CanvasEntity>();
    const orderedNodes: typeof prepared.entities = [];
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const folderCounts=new Map<string,number>();
    const depths=new Map<string,number>();
    const visit = (entry: typeof prepared.entities[number]): void => {
      if(entry.kind!=="node")throw new CanvasInvalid("Parent must be a node");
      if (visited.has(entry.storageId)) return;
      if (visiting.has(entry.storageId)) throw new CanvasInvalid("Canvas hierarchy contains a cycle");
      visiting.add(entry.storageId);
      const payload = entry.payload;
      const parentField = Object.hasOwn(payload, "sheetParentId") ? "sheetParentId" : "parentId";
      const parent = payload[parentField];
      let depth=0;
      if (parent != null) {
        if (typeof parent !== "string" || !canvasEntityIdPattern.test(parent)) throw new CanvasInvalid("Invalid canvas parent ID");
        const key = jazzCanvasStorageId(parent);
        const parentEntry = byId.get(key);
        const parentEntity = staged.get(key);
        if (!parentEntry && !parentEntity) throw new CanvasInvalid("Canvas parent is missing from this snapshot");
        if(parentEntry?.kind!=="node")throw new CanvasInvalid("Parent must be a node");
        if (parentEntry) visit(parentEntry);
        const resolved = staged.get(key);
        depth=(depths.get(key)??0)+1;
        if(parentField==="sheetParentId"&&depth>16)throw new CanvasInvalid("Invalid Sheet depth");
        if(parentField==="parentId"&&depth>folderLimits.maxDepth)throw new CanvasInvalid("Maximum folder depth reached");
        if (parentField === "sheetParentId") {
          if (!isCanvasSheet("node", (resolved?.payload ?? parentEntry?.payload)!)) throw new CanvasInvalid("Sheet parent must be a Sheet");
          payload.sheetParentId = String((resolved?.payload ?? parentEntry?.payload)!.id);
        } else {
          if (!isCanvasFolder("node", (resolved?.payload ?? parentEntry?.payload)!)) throw new CanvasInvalid("Parent must be a folder");
          payload.parentId = String((resolved?.payload ?? parentEntry?.payload)!.id);
        }
      }
      if (entry.kind === "node") {
        depths.set(entry.storageId,Object.hasOwn(payload,"sheetParentId") ? (typeof parent==="string"&&Object.hasOwn(staged.get(jazzCanvasStorageId(parent))!.payload,"sheetParentId")?depth:1):depth);
        if(isCanvasFolder(entry.kind,payload)){
          if(depth>=folderLimits.maxDepth)throw new CanvasInvalid("Maximum folder depth reached");
          const layer=typeof parent==="string"?jazzCanvasStorageId(parent):"root";
          const count=folderCounts.get(layer)??0;
          if(count>=folderLimits.maxFoldersPerLayer)throw new CanvasInvalid("Maximum folders per layer reached");
          folderCounts.set(layer,count+1);
        }
        const row = { id: entry.storageId, boardId: input.boardId, kind: entry.kind,
          payload: { ...payload, version: 1 }, version: 1, updatedBy: input.actorId } satisfies CanvasEntity;
        staged.set(entry.storageId, row); orderedNodes.push(entry);
      }
      visiting.delete(entry.storageId); visited.add(entry.storageId);
    };
    for (const entity of prepared.entities) if (entity.kind === "node") visit(entity);

    const folders = new Map<string, string | null>();
    for (const [key, row] of staged) folders.set(key, typeof row.payload.parentId === "string" ? jazzCanvasStorageId(row.payload.parentId) : null);
    for (const entry of prepared.entities) if (entry.kind === "link") {
      const p = entry.payload;
      const explicitParent=typeof p.parentId==="string"?jazzCanvasStorageId(p.parentId):null;
      if(p.parentId!=null&&typeof p.parentId!=="string")throw new CanvasInvalid("Invalid link folder");
      if(explicitParent){
        const parent=staged.get(explicitParent);
        if(!parent||!isCanvasFolder(parent.kind,parent.payload))throw new CanvasInvalid("Invalid link folder");
        p.parentId=String(parent.payload.id);
      }
      for (const field of ["source","target"] as const) {
        const endpoint=p[field];
        if (typeof endpoint !== "string" || endpoint === "") continue;
        if (!canvasEntityIdPattern.test(endpoint)) throw new CanvasInvalid("Invalid link endpoint");
        const endpointKey = jazzCanvasStorageId(endpoint);
        const node = staged.get(endpointKey);
        if (!node || node.kind !== "node") throw new CanvasInvalid("Link endpoint must be a node in this snapshot");
        p[field]=String(node.payload.id);
        if (Object.hasOwn(node.payload, "sheetParentId")) throw new CanvasInvalid("Nested Sheets cannot be link endpoints");
        if (folders.get(endpointKey) !== (typeof p.parentId === "string" ? jazzCanvasStorageId(p.parentId) : null))
          throw new CanvasInvalid("Link and endpoints must be in the same folder");
      }
      const attached = [p.source, p.target].filter((id): id is string => typeof id === "string" && id !== "");
      const endpointParents = attached.map(id => folders.get(jazzCanvasStorageId(id)));
      if (endpointParents.some(parent => parent !== endpointParents[0])) throw new CanvasInvalid("Link endpoints must be in the same folder");
      const inferredParent = attached.length ? endpointParents[0] : explicitParent;
      if (attached.length && explicitParent !== inferredParent) throw new CanvasInvalid("Link and endpoints must be in the same folder");
      if (inferredParent) p.parentId = String(staged.get(inferredParent)!.payload.id);
      else delete p.parentId;
    }

    // Deterministic Jazz IDs are global keys, so a foreign-board row is a hard
    // collision even when this board's local snapshot otherwise validates.
    for(const entry of prepared.entities){
      if(await tx.one(app.canvasEntities.where({id:entry.storageId}))||
        await tx.one(app.canvasNoteRevisionHeads.where({id:entry.storageId})))throw new CanvasConflict();
    }
    for(const doc of prepared.documents){
      if(await tx.one(app.canvasDocumentTexts.where({id:jazzCanvasStorageId(doc.id)})))throw new CanvasConflict();
    }
    tx.insert(app.boards, { title: prepared.title, ownerId: input.actorId, titleOrigin: "user" }, { id: input.boardId });
    for (const entry of orderedNodes) {
      const row = staged.get(entry.storageId)!;
      tx.insert(app.canvasEntities, { boardId: input.boardId, kind: "node", payload: row.payload,
        version: 1, updatedBy: input.actorId }, { id: entry.storageId });
    }
    for (const entry of prepared.entities) if (entry.kind === "link") {
      const payload = { ...entry.payload, version: 1 };
      tx.insert(app.canvasEntities, { boardId: input.boardId, kind: "link", payload,
        version: 1, updatedBy: input.actorId }, { id: entry.storageId });
    }
    for(const doc of prepared.documents){
      tx.insert(app.canvasDocumentTexts,{boardId:input.boardId,version:1,pages:1,chunks:doc.chunks,updatedBy:input.actorId},{id:jazzCanvasStorageId(doc.id)});
    }
    tx.insert(app.boardAdoptionReceipts, { boardId: input.boardId, actorId: input.actorId,
      requestId: input.requestId, fingerprint: prepared.fingerprint,
      capturedSeq: input.capturedSeq, entityCount: prepared.entities.length }, { id: receiptId });
    return { boardId: input.boardId, adopted: true, replayed: false,
      capturedSeq: input.capturedSeq, entityCount: prepared.entities.length };
  });
  try { if(!result.value.replayed)await result.wait({ timeoutMs: 10_000 }); return result.value; }
  catch (error) {
    if (error instanceof WriteWaitTimeoutError) throw new CanvasPatchCommitUnknown(input.requestId, receiptId);
    if ((error instanceof PersistedWriteRejectedError || (error instanceof Error && error.name === "PersistedWriteRejectedError")) &&
        ["serialization_conflict", "transaction_conflict"].includes((error as PersistedWriteRejectedError).code)) {
      const owner = await db.one(app.boards.where({ id: input.boardId }), { tier: "remote" });
      if (owner && owner.ownerId !== input.actorId) throw new CanvasPermissionDenied();
      if(!owner)throw new CanvasConflict();
      const prior = await db.one(app.boardAdoptionReceipts.where({ id: receiptId }), { tier: "remote" });
      if (prior) return replay(prior);
      throw new CanvasConflict();
    }
    throw error;
  }
}
