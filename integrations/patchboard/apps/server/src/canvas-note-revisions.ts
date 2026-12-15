import {retireHistoricalImports} from "./historical-note-revision-retention.ts";
import { createHash } from "node:crypto";
import {PersistedWriteRejectedError,WriteWaitTimeoutError,type Db} from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { uuidFromHash,CanvasPatchCommitUnknown } from "./canvas-commit-identity.ts";
import {
  checkAccess, canvasEntityIdPattern, isCanvasFolder, jazzCanvasStorageId, projectCanvasEntity, validateCanvasPayload,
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
/** Only explicitly deleted, ordinary empty folders enter this slice.
 * Keep folder edits, grouped folders and asset/runtime state outside it. */
function isEmptyFolderRevision(entity:CanvasEntity):boolean{
  const p=entity.payload,style=p.style;
  return entity.kind==="node"&&p.type==="note"&&!!style&&typeof style==="object"&&!Array.isArray(style)&&style.type==="folder"&&
    (p.parentId==null||(typeof p.parentId==="string"&&canvasEntityIdPattern.test(p.parentId)))&&!Object.hasOwn(p,"sheetParentId")&&
    (style.groupIds===undefined||(Array.isArray(style.groupIds)&&style.groupIds.length===0))&&
    Number.isSafeInteger(entity.version)&&entity.version>0&&entity.version<Number.MAX_SAFE_INTEGER-1&&
    !/(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(JSON.stringify(p));
}
/** No surviving child, connector, or incompatible sidecar may depend on the
 * deleted folder. Recheck inside the same transaction before retaining or restoring. */
async function assertEmptyFolderReferences(tx:RevisionTx,entity:CanvasEntity){
  const key=jazzCanvasStorageId(entity.id);
  const matches=(value:unknown)=>typeof value==="string"&&canvasEntityIdPattern.test(value)&&jazzCanvasStorageId(value)===key;
  for(const row of await tx.all(app.canvasEntities.where({boardId:entity.boardId,deleted:false}))){
    if(row.id===key)continue;
    const other=projectCanvasEntity(row),p=other.payload;
    if(matches(p.parentId)||matches(p.sheetParentId)||(other.kind==="link"&&(matches(p.source)||matches(p.target))))throw new CanvasConflict();
  }
  if(await tx.one(app.canvasDocumentTexts.where({id:key}))||await tx.one(app.appletStates.where({id:key})))throw new CanvasConflict();
}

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
type LinkedDeletion={link:RevisionPeer;peer:RevisionPeer};
type LinkedDeletionSnapshot=LinkedDeletion|{links:LinkedDeletion[]};
const ordinaryTypes=new Set(["rectangle","text","ellipse","diamond","soft-diamond","tag","layered-circle","layered-rectangle","thought-cloud","capsule","layered-diamond"]);
const ordinaryRoot=(entity:CanvasEntity)=>isRevisionNote(entity)&&entity.payload.parentId==null&&
  ordinaryTypes.has(String((entity.payload.style as {type?:unknown})?.type))&&Number.isSafeInteger(entity.version)&&
  entity.version>0&&entity.version<Number.MAX_SAFE_INTEGER-1;
const referenceOf=(entity:CanvasEntity):RevisionPeer=>({id:entity.id,version:entity.version,updatedBy:entity.updatedBy,digest:revisionDigest(entity.payload)});

/** Resolve the exact root parent. A child note restores no folder state,
 * so only a nested folder restore needs the stricter retention checks. */
async function nestedFolderParent(tx:RevisionTx,entity:CanvasEntity,childNote=false):Promise<CanvasEntity|null>{
  const id=entity.payload.parentId;
  if(typeof id!=="string"||!canvasEntityIdPattern.test(id))return null;
  const row=await tx.one(app.canvasEntities.where({id:jazzCanvasStorageId(id),deleted:false}));
  if(!row||row.boardId!==entity.boardId)return null;
  const parent=projectCanvasEntity(row);
  if(parent.id!==id||parent.payload.parentId!=null)return null;
  const eligible=childNote?isCanvasFolder(parent.kind,parent.payload):isEmptyFolderRevision(parent);
  return eligible?parent:null;
}
/** Return the durable folder generation. Edits advance lastVersion, not
 * nextSequence. A deletion advances nextSequence, even without retention;
 * re-creation preserves that fence. The anchor changes no visible state. */
async function checkNestedFolderParentHead(tx:RevisionTx,parent:CanvasEntity,anchor:boolean){
  const entityId=jazzCanvasStorageId(parent.id);
  const head=await tx.one(app.canvasNoteRevisionHeads.where({id:entityId}));
  if(head){
    if(head.boardId!==parent.boardId||head.entityId!==entityId||head.deleted||head.lastVersion!==parent.version)throw new CanvasConflict();
    if(!Number.isSafeInteger(head.nextSequence)||head.nextSequence<1)throw new CanvasConflict();
    return head.nextSequence;
  }
  if(!anchor)throw new CanvasConflict();
  tx.insert(app.canvasNoteRevisionHeads,{boardId:parent.boardId,entityId,lastVersion:parent.version,nextSequence:1,deleted:false},{id:entityId});
  return 1;
}
function otherEndpoint(note:CanvasEntity,link:CanvasEntity):string{
  const {source,target}=link.payload;
  if(link.kind!=="link"||link.boardId!==note.boardId||link.payload.parentId!=null||
    typeof source!=="string"||typeof target!=="string"||source===target||
    !Number.isSafeInteger(link.version)||link.version<1||link.version>Number.MAX_SAFE_INTEGER-1)
    throw new CanvasInvalid("Linked revision requires an ordinary root note and one fully attached connector");
  validateCanvasPayload(note.boardId,"link",link.payload);
  if(source===note.id)return target;
  if(target===note.id)return source;
  throw new CanvasConflict();
}
/** The explicitly approved connector is already matched to the live incident
 * set by deleteCanvasEntity. Capture its exact version/payload and the other
 * endpoint, before hiding either row. Only ordinary ungrouped root notes. */
export async function captureLinkedDeletion(tx:RevisionTx,note:CanvasEntity,link:CanvasEntity):Promise<LinkedDeletion>{
  if(!ordinaryRoot(note)||link.version>=Number.MAX_SAFE_INTEGER-1)throw new CanvasInvalid("Unsupported linked note revision");
  const peerId=otherEndpoint(note,link);
  const row=await tx.one(app.canvasEntities.where({id:jazzCanvasStorageId(peerId),deleted:false}));
  if(!row||row.boardId!==note.boardId)throw new CanvasConflict();
  const peer=projectCanvasEntity(row);
  if(peer.id!==peerId||!ordinaryRoot(peer))throw new CanvasInvalid("Unsupported linked revision endpoint");
  return {link:referenceOf(link),peer:referenceOf(peer)};
}
function readRevisionReference(value:unknown):RevisionPeer{
  if(!value||typeof value!=="object"||Array.isArray(value))throw new CanvasConflict();
  const ref=value as Partial<RevisionPeer>;
  if(typeof ref.id!=="string"||typeof ref.version!=="number"||!Number.isSafeInteger(ref.version)||ref.version<1||
    ref.version>=Number.MAX_SAFE_INTEGER-1||typeof ref.updatedBy!=="string"||typeof ref.digest!=="string"||!/^[a-f0-9]{64}$/.test(ref.digest))
    throw new CanvasConflict();
  return {id:ref.id,version:ref.version,updatedBy:ref.updatedBy,digest:ref.digest};
}
/** A retained connector row is a private tombstone, not an available link.
 * Revalidate the surviving endpoint and tombstone before ANY restore writes. */
async function linkedRestore(tx:RevisionTx,note:CanvasEntity,saved:CanvasPayload,savedBy:string):Promise<CanvasEntity>{
  if(!ordinaryRoot(note))throw new CanvasConflict();
  const linkRef=readRevisionReference(saved.link),peerRef=readRevisionReference(saved.peer);
  const row=await tx.one(app.canvasEntities.where({id:jazzCanvasStorageId(linkRef.id)}));
  if(!row||!row.deleted||row.boardId!==note.boardId||row.kind!=="link"||
    row.version!==linkRef.version+1||row.updatedBy!==savedBy)throw new CanvasConflict();
  const link=projectCanvasEntity(row);
  if(link.id!==linkRef.id||revisionDigest(link.payload)!==linkRef.digest||otherEndpoint(note,link)!==peerRef.id)throw new CanvasConflict();
  const peerRow=await tx.one(app.canvasEntities.where({id:jazzCanvasStorageId(peerRef.id),deleted:false}));
  if(!peerRow||peerRow.boardId!==note.boardId)throw new CanvasConflict();
  const peer=projectCanvasEntity(peerRow);
  if(!ordinaryRoot(peer)||revisionDigest(referenceOf(peer))!==revisionDigest(peerRef))throw new CanvasConflict();
  return link;
}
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
  await retireHistoricalImports(tx,{boardId,entityId},"cleared");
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
  tx:RevisionTx, entity:CanvasEntity, actorId:string, deleted:boolean,nextPayload?:CanvasPayload,linked?:LinkedDeletionSnapshot,allowEmptyFolderDeletion=false,
):Promise<boolean>{
  const entityId=jazzCanvasStorageId(entity.id);
  const head=await tx.one(app.canvasNoteRevisionHeads.where({id:entityId}));
  if(head&&(head.boardId!==entity.boardId||head.deleted))throw new CanvasPermissionDenied();
  if(head&&head.lastVersion!==entity.version)throw new CanvasConflict();
  if(linked&&(!deleted||!ordinaryRoot(entity)))throw new CanvasInvalid("Unsupported linked note revision");
  const eligibleFolder=deleted&&allowEmptyFolderDeletion&&!linked&&isEmptyFolderRevision(entity);
  const childNote=deleted&&!linked&&isRevisionNote(entity)&&entity.payload.parentId!=null;
  const parent=(eligibleFolder||childNote)&&entity.payload.parentId!=null?await nestedFolderParent(tx,entity,childNote):null;
  const emptyFolder=eligibleFolder&&(entity.payload.parentId==null||parent!==null);
  if(emptyFolder)await assertEmptyFolderReferences(tx,entity);
  const parentGeneration=parent?await checkNestedFolderParentHead(tx,parent,true):null;
  const groupedPeers=deleted&&!emptyFolder&&!isRevisionNote(entity)?await groupedDeletionPeers(tx,entity):null;
  const supported=isRevisionNote(entity)||groupedPeers!==null||emptyFolder;
  const compatible=deleted||!nextPayload||(isRevisionNote({...entity,payload:nextPayload})&&
    (entity.payload.parentId??null)===(nextPayload.parentId??null));
  if(!supported&&!head)return false;
  const sequence=head?.nextSequence??1;
  if(supported&&compatible){
    if(groupedPeers||emptyFolder)await clearHistory(tx,entity.boardId,entityId);
    else if(deleted)await retireHistoricalImports(tx,{boardId:entity.boardId,entityId},"deleted");
    const snapshot=linked?{kind:"links" in linked?"linked-deletion-v2":"linked-deletion-v1",payload:entity.payload,...linked}:
      groupedPeers?{kind:"grouped-deletion-v1",payload:entity.payload,peers:groupedPeers}:
      childNote&&parent?{kind:"folder-child-deletion-v1",payload:entity.payload,parentGeneration}:
      emptyFolder?(parent?{kind:"empty-nested-folder-deletion-v1",payload:entity.payload,parent:referenceOf(parent)}:
        {kind:"empty-folder-deletion-v1",payload:entity.payload}):entity.payload;
    tx.insert(app.canvasNoteRevisions,{boardId:entity.boardId,entityId,sequence,snapshotVersion:entity.version,
      snapshot,previousWriter:entity.updatedBy,savedBy:actorId,consumed:false},
      {id:uuidFromHash("dim0:note-revision:v1",entity.boardId,entityId,String(sequence))});
    const expired=new Set<string>();
    for(const row of await tx.all(app.canvasNoteRevisions.where({boardId:entity.boardId,entityId})))
      if(row.sequence<=sequence-HISTORY_LIMIT){
        tx.delete(app.canvasNoteRevisions,row.id);
        expired.add(row.id);
      }
    if(!deleted&&expired.size)await retireHistoricalImports(tx,{boardId:entity.boardId,entityId},expired);
  }else if(head)await clearHistory(tx,entity.boardId,entityId);
  // A folder may have become ineligible for a retained deletion since a
  // child was removed. Its private generation must still fence ID reuse.
  const advance=(supported&&compatible)||(deleted&&isCanvasFolder(entity.kind,entity.payload));
  const next={boardId:entity.boardId,entityId,lastVersion:entity.version+1,
    nextSequence:advance?sequence+1:sequence,deleted};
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

/** Restore the latest admitted note or empty-folder deletion snapshot under current editor access. */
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
    const linkedV2=!!saved&&!Object.hasOwn(saved,"id")&&saved.kind==="linked-deletion-v2";
    const linked=linkedV2||!!saved&&!Object.hasOwn(saved,"id")&&saved.kind==="linked-deletion-v1";
    const nestedFolder=!!saved&&!Object.hasOwn(saved,"id")&&saved.kind==="empty-nested-folder-deletion-v1";
    const emptyFolder=nestedFolder||!!saved&&!Object.hasOwn(saved,"id")&&saved.kind==="empty-folder-deletion-v1";
    const childNote=!!saved&&!Object.hasOwn(saved,"id")&&saved.kind==="folder-child-deletion-v1";
    const payload = structuredClone(grouped||linked||emptyFolder||childNote?saved.payload:saved) as CanvasPayload;
    validateCanvasPayload(input.boardId, "node", payload);
    const savedEntity:CanvasEntity={id:input.id,boardId:input.boardId,kind:"node",payload,version:revision.snapshotVersion,updatedBy:revision.previousWriter};
    if(payload.id!==input.id||payload.type!=="note")throw new CanvasInvalid("Incompatible note revision");
    const retainedLinks:CanvasEntity[]=[];
    if(linked){
      if(live||!head.deleted||row.updatedBy!==revision.savedBy||revisionDigest(row.payload)!==revisionDigest(payload))throw new CanvasConflict();
      if(linkedV2){
        if(!Array.isArray(saved.links)||saved.links.length<2||saved.links.length>3)throw new CanvasConflict();
        const linkIds=new Set<string>(),peerIds=new Set<string>();
        for(const item of saved.links){
          if(!item||typeof item!=="object"||Array.isArray(item))throw new CanvasConflict();
          const linkRef=readRevisionReference(item.link),peerRef=readRevisionReference(item.peer);
          linkIds.add(jazzCanvasStorageId(linkRef.id));peerIds.add(jazzCanvasStorageId(peerRef.id));
          retainedLinks.push(await linkedRestore(tx,savedEntity,item,revision.savedBy));
        }
        if(linkIds.size!==saved.links.length||peerIds.size!==saved.links.length)throw new CanvasConflict();
      }else retainedLinks.push(await linkedRestore(tx,savedEntity,saved,revision.savedBy));
    }else if(emptyFolder||childNote){
      const nested=nestedFolder||childNote;
      if(live||!head.deleted||currentVersion!==revision.snapshotVersion+1||
        (childNote?!isRevisionNote(savedEntity):!isEmptyFolderRevision(savedEntity))||
        row.updatedBy!==revision.savedBy||revisionDigest(row.payload)!==revisionDigest(payload)||
        (nested?payload.parentId==null:payload.parentId!=null))throw new CanvasConflict();
      if(emptyFolder)await assertEmptyFolderReferences(tx,savedEntity);
      if(nested){
        const parent=await nestedFolderParent(tx,savedEntity,childNote);
        if(!parent)throw new CanvasConflict();
        const generation=await checkNestedFolderParentHead(tx,parent,false);
        if(childNote){
          if(generation!==saved.parentGeneration)throw new CanvasConflict();
        }else if(revisionDigest(referenceOf(parent))!==revisionDigest(readRevisionReference(saved.parent)))throw new CanvasConflict();
      }
    }else if(grouped){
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
    for(const retainedLink of retainedLinks){
      const linkVersion=retainedLink.version+1;
      tx.update(app.canvasEntities,jazzCanvasStorageId(retainedLink.id),{payload:{...retainedLink.payload,version:linkVersion},
        version:linkVersion,updatedBy:input.actorId,deleted:false});
    }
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
