import { createHash } from "node:crypto";
import {PersistedWriteRejectedError,WriteWaitTimeoutError,type Db} from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { uuidFromHash,CanvasPatchCommitUnknown } from "./canvas-commit-identity.ts";
import {
  checkAccess, jazzCanvasStorageId, projectCanvasEntity, validateCanvasPayload,
  CanvasConflict, CanvasInvalid, CanvasPermissionDenied,
  validateCanvasCreatePlacement,type CanvasEntity,type CanvasPayload,
} from "./canvas-entity-service.ts";

const HISTORY_LIMIT = 20;

/** Ordinary notes can be restored without fabricating runtime or document state. */
function isRevisionNote(entity: CanvasEntity): boolean {
  if (entity.kind !== "node" || entity.payload.type !== "note") return false;
  const style = entity.payload.style;
  if (!style || typeof style !== "object" || Array.isArray(style)) return false;
  // This first slice restores ordinary Markdown/shape notes only. Stateful
  // runtimes, nested pages and grouped notes need a multi-entity restoration.
  return !["folder","sheet","applet","mini-app","document","widget","image","ink","icon","code-sandbox","slide"].includes(String(style.type)) &&
    !Object.hasOwn(entity.payload, "sheetParentId") &&
    (!Array.isArray(style.groupIds)||style.groupIds.length===0);
}
type RevisionTx=Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];
// No schema change: ordinary history keeps its original raw payload shape.
// Only a deleted ordinary note in exactly one group uses the private tagged
// snapshot envelope. Capture all live peer identities and their exact records
// in the deletion transaction; never synthesize or modify a peer on restore.
function restorableGroupId(entity:CanvasEntity):string|null{
  const style=entity.payload.style;
  if(!style||typeof style!=="object"||Array.isArray(style)||!Array.isArray(style.groupIds)||style.groupIds.length!==1)return null;
  const groupId=style.groupIds[0];
  if(typeof groupId!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(groupId))return null;
  if(!isRevisionNote({...entity,payload:{...entity.payload,style:{...style,groupIds:[]}}}))return null;
  return groupId;
}
const stableRevisionValue=(value:unknown):unknown=>Array.isArray(value)?value.map(stableRevisionValue):
  value!==null&&typeof value==="object"?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stableRevisionValue(v)])):value;
const revisionDigest=(value:unknown)=>createHash("sha256").update(JSON.stringify(stableRevisionValue(value))).digest("hex");
type RevisionPeer={id:string;version:number;updatedBy:string;digest:string};
async function groupedDeletionPeers(tx:RevisionTx,entity:CanvasEntity):Promise<RevisionPeer[]|null>{
  const groupId=restorableGroupId(entity);
  if(!groupId)return null;
  const rows=await tx.all(app.canvasEntities.where({boardId:entity.boardId,deleted:false}));
  const peers:RevisionPeer[]=[];
  for(const row of rows){
    if(row.id===jazzCanvasStorageId(entity.id))continue;
    const peer=projectCanvasEntity(row),style=peer.payload.style;
    if(!style||typeof style!=="object"||Array.isArray(style)||!Array.isArray(style.groupIds)||!style.groupIds.includes(groupId))continue;
    if(restorableGroupId(peer)!==groupId||(peer.payload.parentId??null)!==(entity.payload.parentId??null)||
      !Number.isSafeInteger(peer.version)||peer.version<1||peer.payload.version!==peer.version)return null;
    peers.push({id:peer.id,version:peer.version,updatedBy:peer.updatedBy,digest:revisionDigest(peer.payload)});
    if(peers.length>99)return null;
  }
  return peers.length?peers.sort((a,b)=>a.id.localeCompare(b.id)):null;
}

async function clearHistory(tx:RevisionTx,boardId:string,entityId:string){
  for(const row of await tx.all(app.canvasNoteRevisions.where({boardId,entityId})))tx.delete(app.canvasNoteRevisions,row.id);
}
/** Direct insertion paths must not reuse a retired note identity. */
export async function assertUnreservedCanvasId(tx:Pick<Db,"one">,id:string){
  if(await tx.one(app.canvasNoteRevisionHeads.where({id:jazzCanvasStorageId(id)})))throw new CanvasConflict();
}
/** The normal same-board undo/recreate path preserves the version fence. */
export async function reserveRecreatedCanvasId(tx:RevisionTx,boardId:string,kind:CanvasEntity["kind"],payload:CanvasPayload):Promise<number>{
  const id=jazzCanvasStorageId(String(payload.id));
  const head=await tx.one(app.canvasNoteRevisionHeads.where({id}));
  if(!head)return 1;
  if(head.boardId!==boardId)throw new CanvasPermissionDenied();
  if(!head.deleted||kind!=="node"||payload.type!=="note")throw new CanvasConflict();
  const version=head.lastVersion+1;
  await clearHistory(tx,boardId,id);
  // Never reuse a snapshot sequence or old restore receipt after an incarnation.
  tx.update(app.canvasNoteRevisionHeads,id,{lastVersion:version,deleted:false});
  return version;
}
/** Append a pre-mutation snapshot in the same transaction, or fence a type or
 * hierarchy transition which cannot be restored by a single-note operation. */
export async function recordNoteRevision(
  tx:RevisionTx, entity:CanvasEntity, actorId:string, deleted:boolean,nextPayload?:CanvasPayload,
):Promise<boolean>{
  const entityId=jazzCanvasStorageId(entity.id);
  const head=await tx.one(app.canvasNoteRevisionHeads.where({id:entityId}));
  if(head&&(head.boardId!==entity.boardId||head.deleted))throw new CanvasPermissionDenied();
  if(head&&head.lastVersion!==entity.version)throw new CanvasConflict();
  const groupedPeers=deleted&&!isRevisionNote(entity)?await groupedDeletionPeers(tx,entity):null;
  const supported=isRevisionNote(entity)||groupedPeers!==null;
  const compatible=deleted||!nextPayload||(isRevisionNote({...entity,payload:nextPayload})&&
    (entity.payload.parentId??null)===(nextPayload.parentId??null));
  if(!supported&&!head)return false;
  const sequence=head?.nextSequence??1;
  if(supported&&compatible){
    if(groupedPeers)await clearHistory(tx,entity.boardId,entityId);
    const snapshot=groupedPeers?{kind:"grouped-deletion-v1",payload:entity.payload,peers:groupedPeers}:entity.payload;
    tx.insert(app.canvasNoteRevisions,{boardId:entity.boardId,entityId,sequence,snapshotVersion:entity.version,
      snapshot,previousWriter:entity.updatedBy,savedBy:actorId,consumed:false},
      {id:uuidFromHash("dim0:note-revision:v1",entity.boardId,entityId,String(sequence))});
    for(const row of await tx.all(app.canvasNoteRevisions.where({boardId:entity.boardId,entityId})))
      if(row.sequence<=sequence-HISTORY_LIMIT)tx.delete(app.canvasNoteRevisions,row.id);
  }else if(head)await clearHistory(tx,entity.boardId,entityId);
  const next={boardId:entity.boardId,entityId,lastVersion:entity.version+1,
    nextSequence:supported&&compatible?sequence+1:sequence,deleted};
  if(head)tx.update(app.canvasNoteRevisionHeads,entityId,next);
  else tx.insert(app.canvasNoteRevisionHeads,next,{id:entityId});
  return true;
}

export class CanvasRevisionNotFound extends Error {
  constructor() { super("NOTE_REVISION_NOT_FOUND"); this.name = "CanvasRevisionNotFound"; }
}

/** Durable server-only correlation shared by HTTP, MCP and lease recovery. */
export function noteRestoreOperationIdentity(input: {
  boardId: string; actorId: string; id: string; expectedVersion: number; requestId: string;
}) {
  const entityId = jazzCanvasStorageId(input.id);
  return {
    tool: "restore_latest_note_revision" as const,
    boardId: input.boardId, actorId: input.actorId, entityId,
    requestId: input.requestId, expectedVersion: input.expectedVersion,
    receiptId: uuidFromHash("dim0:note-restore:receipt:v1", input.boardId, entityId, input.actorId, input.requestId),
    fingerprint: createHash("sha256").update(JSON.stringify({ boardId: input.boardId, entityId,
      expectedVersion: input.expectedVersion })).digest("hex"),
  };
}

/** Restore the latest unconsumed ordinary-note snapshot under current editor access. */
export async function restoreLatestNoteRevision(db: Db, input: {
  boardId: string; actorId: string; id: string; expectedVersion: number; requestId: string;
}, options: { beforeWriteSubmit?: () => void } = {}) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(input.requestId) || !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1 || input.expectedVersion>=Number.MAX_SAFE_INTEGER)
    throw new CanvasInvalid("Invalid note restore request");
  const { entityId, receiptId, fingerprint } = noteRestoreOperationIdentity(input);
  options.beforeWriteSubmit?.();
  const write = await db.serializableTransaction(async tx => {
    await checkAccess(tx, input.boardId, input.actorId, true);
    // Replayed receipts are writes too: recheck current admission immediately
    // before receipt lookup, then never let a stale snapshot bypass CAS.
    options.beforeWriteSubmit?.();
    const receipt = await tx.one(app.canvasNoteRestoreReceipts.where({ id: receiptId }));
    const row = await tx.one(app.canvasEntities.where({ id: entityId }));
    const live=row&&!row.deleted?row:null;
    const head = await tx.one(app.canvasNoteRevisionHeads.where({ id: entityId }));
    if (receipt) {
      if (receipt.fingerprint !== fingerprint || receipt.actorId !== input.actorId || receipt.boardId !== input.boardId || receipt.entityId !== entityId)
        throw new CanvasConflict();
      if (live?.boardId !== input.boardId || live.version !== receipt.committedVersion)
        throw new CanvasConflict();
      options.beforeWriteSubmit?.();
      return { entity: projectCanvasEntity(live), replayed: true };
    }
    if (live && live.boardId !== input.boardId || head && head.boardId !== input.boardId) throw new CanvasPermissionDenied();
    if (!head) throw new CanvasRevisionNotFound();
    if(!row||row.boardId!==input.boardId||row.kind!=="node"||row.deleted!==head.deleted||row.version!==head.lastVersion)throw new CanvasConflict();
    const currentVersion = live?.version ?? (head.deleted ? head.lastVersion : -1);
    if (currentVersion !== input.expectedVersion || head.lastVersion !== input.expectedVersion) throw new CanvasConflict();
    const revisions = await tx.all(app.canvasNoteRevisions.where({ boardId: input.boardId, entityId }));
    const revision = revisions.filter(row => !row.consumed).sort((a, b) => b.sequence - a.sequence)[0];
    if (!revision) throw new CanvasRevisionNotFound();
    const saved=revision.snapshot as CanvasPayload;
    const grouped=!!saved&&!Object.hasOwn(saved,"id")&&saved.kind==="grouped-deletion-v1";
    const payload = structuredClone(grouped?saved.payload:saved) as CanvasPayload;
    validateCanvasPayload(input.boardId, "node", payload);
    const savedEntity:CanvasEntity={id:input.id,boardId:input.boardId,kind:"node",payload,version:revision.snapshotVersion,updatedBy:revision.previousWriter};
    if(payload.id!==input.id||payload.type!=="note")throw new CanvasInvalid("Incompatible note revision");
    if(grouped){
      if(live||!head.deleted||payload.version!==revision.snapshotVersion||
        !Array.isArray(saved.peers)||!restorableGroupId(savedEntity))throw new CanvasRevisionNotFound();
      const peers=await groupedDeletionPeers(tx,savedEntity);
      if(!peers||revisionDigest(peers)!==revisionDigest(saved.peers))throw new CanvasRevisionNotFound();
    }else if(!isRevisionNote(savedEntity))throw new CanvasInvalid("Incompatible note revision");
    if (live) {
      const current = projectCanvasEntity(live);
      if (!isRevisionNote(current)||current.id!==input.id||(current.payload.parentId ?? null) !== (payload.parentId ?? null) ||
          current.payload.sheetParentId !== payload.sheetParentId) throw new CanvasConflict();
    }
    await validateCanvasCreatePlacement(tx,input.boardId,"node",payload);
    const version = head.lastVersion + 1;
    const restored = { ...payload, version };
    const entity = { id: input.id, boardId: input.boardId, kind: "node" as const, payload: restored, version, updatedBy: input.actorId };
    options.beforeWriteSubmit?.();
    tx.update(app.canvasEntities,entityId,{payload:restored,version,updatedBy:input.actorId,deleted:false});
    tx.update(app.canvasNoteRevisions, revision.id, { consumed: true });
    tx.update(app.canvasNoteRevisionHeads, entityId, { lastVersion: version, deleted: false });
    tx.insert(app.canvasNoteRestoreReceipts, {
      boardId: input.boardId, entityId, actorId: input.actorId, requestId: input.requestId,
      fingerprint, committedVersion: version,
    }, { id: receiptId });
    return { entity, replayed: false };
  });
  try{if(!write.value.replayed)await write.wait({timeoutMs:10000});return write.value;}
  catch(error){
    if(error instanceof WriteWaitTimeoutError)throw new CanvasPatchCommitUnknown(input.requestId,receiptId);
    if(error instanceof PersistedWriteRejectedError&&["transaction_conflict","serialization_conflict"].includes(error.code))throw new CanvasConflict();
    throw error;
  }
}
