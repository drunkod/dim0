import type { StorageEngine } from "@/features/board/persist/local/engine"
import { eligibleOfflineSheetMarkdown,matchesOfflineSheetAncestry,validNestedSheetAncestry,sameOfflineSheetAncestry,validOfflineSheetBody,type OfflineSheetAncestor } from "./jazz-offline-sheet-page"
import type { JazzBoardReplicaRecord,JazzNoteOutboxRecord } from "@/features/board/persist/local/idb"


export type JazzNotePatch = JazzNoteOutboxRecord["patch"]
export type JazzTitleBodyPatch = { label_markdown: string; content_markdown: string }

const assetRef=/(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i
const patchKeys=(patch:unknown):string[]=>patch!==null&&typeof patch==="object"&&!Array.isArray(patch)?Object.keys(patch).sort():[]
/** Exact pair, independent of property order. Empty body is valid. */
export function validJazzTitleBodyPatch(patch:unknown):patch is JazzTitleBodyPatch {
  if(patchKeys(patch).join(",")!=="content_markdown,label_markdown")return false
  const {label_markdown:title,content_markdown:body}=patch as Record<string,unknown>
  return typeof title==="string"&&!!title.trim()&&title.length<=2000&&!assetRef.test(title)&&
    typeof body==="string"&&body.length<=16000&&!assetRef.test(body)
}
/** Retain all established single-field forms; unknown multi-field shapes never dispatch. */
export function supportedJazzNotePatchShape(patch:unknown):boolean {
  const keys=patchKeys(patch)
  return keys.length===1&&["content_markdown","label_markdown","position","size"].includes(keys[0])||validJazzTitleBodyPatch(patch)
}

export type JazzConflictTextPatch = {label_markdown:string}|{content_markdown:string}|JazzTitleBodyPatch
/** Only safe ordinary text patches may use the text review path. */
export function validConflictTextPatch(patch:unknown):patch is JazzConflictTextPatch {
  if(validJazzTitleBodyPatch(patch))return true
  const keys=patchKeys(patch)
  if(keys.length!==1)return false
  const value=(patch as Record<string,unknown>)[keys[0]]
  return typeof value==="string"&&!assetRef.test(value)&&(
    keys[0]==="label_markdown"&&!!value.trim()&&value.length<=2000||
    keys[0]==="content_markdown"&&value.length<=16000)
}
export type JazzConflictGeometryPatch={position:{x:number;y:number}}|{size:{width:number;height:number}}
export function validConflictGeometryPatch(patch:unknown):patch is JazzConflictGeometryPatch {
  const keys=patchKeys(patch)
  if(keys.length!==1)return false
  const p=patch as Record<string,unknown>,value=p[keys[0]]
  if(value===null||typeof value!=="object"||Array.isArray(value))return false
  const v=value as Record<string,unknown>
  if(keys[0]==="position"&&patchKeys(v).join(",")==="x,y")
    return typeof v.x==="number"&&typeof v.y==="number"&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Math.abs(v.x)<=1e6&&Math.abs(v.y)<=1e6
  if(keys[0]==="size"&&patchKeys(v).join(",")==="height,width")
    return typeof v.width==="number"&&typeof v.height==="number"&&Number.isFinite(v.width)&&Number.isFinite(v.height)&&v.width>=1&&v.width<=10000&&v.height>=1&&v.height<=10000
  return false
}
export const isSheetBodyDraft=(entry:JazzNoteOutboxRecord):boolean=>entry.sheetParentId!==undefined||entry.sheetAncestry!==undefined||entry.sheetAncestryGuard!==undefined||entry.sheetStale!==undefined
export const isFolderGeometryDraft=(entry:JazzNoteOutboxRecord):boolean=>entry.geometryParentId!==undefined||entry.geometryStale!==undefined
/** geometryParentId binds the original direct folder for either geometry
 * or an explicitly bound text edit. Existing move/resize/body records stay readable. */
type FolderDraftKind="body"|"position"|"size"|"title"|"title-body"
function folderPatchKind(patch:JazzNotePatch):FolderDraftKind|null{
  return validConflictGeometryPatch(patch)?("position" in patch?"position":"size"):
    validConflictTextPatch(patch)?(patchKeys(patch).join(",")==="content_markdown"?"body":patchKeys(patch).join(",")==="label_markdown"?"title":validJazzTitleBodyPatch(patch)?"title-body":null):null
}
function compatibleFolderKinds(a:FolderDraftKind|null,b:FolderDraftKind|null):boolean{
  return a!==null&&b!==null&&a!==b&&(a==="position"||b==="position"||a==="size"||b==="size")
}
/** A triple is exactly one logical text operation (body OR caption OR
 * atomic title/body), one move and one resize. Two text operations never
 * compose, even if they touch different fields. */
function validFolderTripleKinds(kinds:readonly (FolderDraftKind|null)[]):boolean{
  return kinds.length===3&&kinds.includes("position")&&kinds.includes("size")&&
    (kinds.includes("title")||kinds.includes("body")||kinds.includes("title-body"))
}
export function validFolderGeometryDraft(entry:JazzNoteOutboxRecord):boolean{
  const kind=folderPatchKind(entry.patch)
  return !isSheetBodyDraft(entry)&&kind!==null&&typeof entry.geometryParentId==="string"&&!!entry.geometryParentId&&entry.geometryParentId.length<=256&&
    entry.geometryParentId!==entry.entityId&&boundDraftIdentity(entry,entry.entityId,entry.expectedVersion,entry)&&
    (entry.geometryStale===undefined||entry.geometryStale===true&&entry.state==="conflict")&&
    entry.boundPosition===undefined&&entry.boundSize===undefined&&(kind==="body"?entry.boundBody===true:entry.boundBody===undefined)&&
    (entry.mixedThird===undefined||entry.mixedThird===true&&entry.mixedSize===true&&typeof entry.mixedAfter==="string")&&
    (entry.mixedAfter===undefined?entry.mixedSize===undefined:
      typeof entry.mixedAfter==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(entry.mixedAfter)&&entry.mixedAfter!==entry.requestId&&
      (kind==="size"?entry.mixedSize===true:entry.mixedSize===undefined||entry.mixedSize===true))&&
    (entry.mixedStale===undefined||entry.mixedStale===true&&entry.geometryStale===true)&&
    (entry.reviewedFrom===undefined||typeof entry.reviewedFrom==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(entry.reviewedFrom)&&entry.reviewedFrom!==entry.requestId)
}
export const isReviewedDraft=(entry:JazzNoteOutboxRecord):boolean=>entry.reviewedFrom!==undefined
export const isReviewedTextDraft=(entry:JazzNoteOutboxRecord):boolean=>isReviewedDraft(entry)&&validConflictTextPatch(entry.patch)
export const isReviewedGeometryDraft=(entry:JazzNoteOutboxRecord):boolean=>isReviewedDraft(entry)&&validConflictGeometryPatch(entry.patch)
export const strictTextDraft=(entry:JazzNoteOutboxRecord):boolean=>isSheetBodyDraft(entry)||"label_markdown" in entry.patch||entry.boundBody!==undefined||isReviewedDraft(entry)&&"content_markdown" in entry.patch
export const validReviewedDraft=(entry:JazzNoteOutboxRecord):boolean=>
  isSheetBodyDraft(entry)?entry.reviewedFrom!==undefined&&validSheetBodyDraft(entry):typeof entry.reviewedFrom==="string"&&!!entry.reviewedFrom&&entry.reviewedFrom!==entry.requestId&&
  typeof entry.subjectId==="string"&&!!entry.subjectId&&entry.subjectId.length<=256&&
  (validConflictTextPatch(entry.patch)||validConflictGeometryPatch(entry.patch))
export const validReviewedTextDraft=(entry:JazzNoteOutboxRecord):boolean=>validReviewedDraft(entry)&&validConflictTextPatch(entry.patch)

/** The server's existing format batch receipt identity, scoped to the exact
 * immutable request (canvas-batch-command.ts / canvas-commit-identity.ts). */
async function receiptUuid(...parts:string[]):Promise<string>{
  const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(parts.join("\0")))).slice(0,16)
  bytes[6]=(bytes[6]&0x0f)|0x50
  bytes[8]=(bytes[8]&0x3f)|0x80
  const h=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("")
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-")
}

export function reviewedGeometryReceiptId(entry:JazzNoteOutboxRecord):Promise<string>{
  return receiptUuid("dim0:canvas-batch:receipt:v1",entry.boardId,entry.accountId,entry.requestId)
}
/** Match canvas-versioned-patch.ts receipt and event IDs for folder text. */
export async function folderBodyReceiptIds(entry:JazzNoteOutboxRecord):Promise<{receiptId:string;eventId:string}>{
  const receiptId=await receiptUuid("dim0:canvas-patch:receipt:v1",entry.boardId,entry.accountId,entry.requestId)
  return {receiptId,eventId:await receiptUuid("dim0:canvas-patch:event:v1",receiptId)}
}

/** Compare every persisted field relevant to the reviewed conflict. */
function sameConflictIdentity(a:JazzNoteOutboxRecord,b:JazzNoteOutboxRecord):boolean {
  return a.state==="conflict"&&b.state==="conflict"&&a.id===b.id&&a.accountBoard===b.accountBoard&&
    a.accountId===b.accountId&&a.subjectId===b.subjectId&&a.boardId===b.boardId&&a.entityId===b.entityId&&
    a.requestId===b.requestId&&a.expectedVersion===b.expectedVersion&&a.createdAt===b.createdAt&&a.reviewedFrom===b.reviewedFrom&&a.mixedAfter===b.mixedAfter&&a.boundPosition===b.boundPosition&&a.boundBody===b.boundBody&&a.boundSize===b.boundSize&&a.mixedSize===b.mixedSize&&a.mixedThird===b.mixedThird&&a.mixedStale===b.mixedStale&&a.geometryParentId===b.geometryParentId&&a.geometryStale===b.geometryStale&&a.sheetParentId===b.sheetParentId&&a.sheetStale===b.sheetStale&&sameOfflineSheetAncestry(a.sheetAncestry,b.sheetAncestry)&&a.sheetAncestryGuard===b.sheetAncestryGuard
}
export function sameTextConflict(a:JazzNoteOutboxRecord,b:JazzNoteOutboxRecord):boolean {
  return sameConflictIdentity(a,b)&&validConflictTextPatch(a.patch)&&validConflictTextPatch(b.patch)&&patchKeys(a.patch).join(",")===patchKeys(b.patch).join(",")&&
    (!("label_markdown" in a.patch)||"label_markdown" in b.patch&&a.patch.label_markdown===b.patch.label_markdown)&&
    (!("content_markdown" in a.patch)||"content_markdown" in b.patch&&a.patch.content_markdown===b.patch.content_markdown)
}
export function sameGeometryConflict(a:JazzNoteOutboxRecord,b:JazzNoteOutboxRecord):boolean {
  return sameConflictIdentity(a,b)&&validConflictGeometryPatch(a.patch)&&validConflictGeometryPatch(b.patch)&&(
    "position" in a.patch&&"position" in b.patch&&a.patch.position.x===b.patch.position.x&&a.patch.position.y===b.patch.position.y||
    "size" in a.patch&&"size" in b.patch&&a.patch.size.width===b.patch.size.width&&a.patch.size.height===b.patch.size.height)
}

export type JazzNoteOutboxScope = {
  accountId: string
  boardId: string
  subjectId?: string
}


const accountBoardKey = ({ accountId, boardId }: JazzNoteOutboxScope) =>
  JSON.stringify([accountId, boardId])


const compareEntries = (a: JazzNoteOutboxRecord, b: JazzNoteOutboxRecord): number =>
  a.entityId.localeCompare(b.entityId) ||
  a.expectedVersion - b.expectedVersion ||
  a.createdAt - b.createdAt ||
  a.requestId.localeCompare(b.requestId)


/** Bound the per-note offline text history without fixing its length to
 * a particular number of saves. Each request remains independently durable. */
export const MAX_PENDING_TITLE_DRAFTS=32
export type TitleDraftPredecessors=JazzNoteOutboxRecord|readonly JazzNoteOutboxRecord[]
export function titleDraftPredecessors(value:TitleDraftPredecessors|undefined):readonly JazzNoteOutboxRecord[]{
  return value===undefined?[]:Array.isArray(value)?value:[value as JazzNoteOutboxRecord]
}
function boundDraftIdentity(scope:JazzNoteOutboxScope,entityId:string,version:number,entry:JazzNoteOutboxRecord):boolean {
  return typeof scope.subjectId==="string"&&!!scope.subjectId&&scope.subjectId.length<=256&&
    Number.isSafeInteger(version)&&version>=1&&version<Number.MAX_SAFE_INTEGER&&
    entry.subjectId===scope.subjectId&&
    entry.accountId===scope.accountId&&entry.boardId===scope.boardId&&entry.entityId===entityId&&
    entry.accountBoard===accountBoardKey(scope)&&
    entry.id===JSON.stringify([scope.accountId,scope.boardId,entityId,entry.requestId])&&
    typeof entry.requestId==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(entry.requestId)&&entry.expectedVersion===version&&
    Number.isSafeInteger(entry.createdAt)&&entry.createdAt>=0&&
    (entry.mixedStale===undefined||entry.mixedStale===true&&entry.state==="conflict")&&
    (entry.mixedSize===undefined||entry.mixedSize===true&&typeof entry.mixedAfter==="string")&&
    (entry.mixedThird===undefined||entry.mixedThird===true&&entry.mixedSize===true&&typeof entry.mixedAfter==="string")
}
function ordinaryBoundDraft(scope:JazzNoteOutboxScope,entityId:string,version:number,entry:JazzNoteOutboxRecord):boolean{
  return !isSheetBodyDraft(entry)&&!isFolderGeometryDraft(entry)&&!isReviewedDraft(entry)&&boundDraftIdentity(scope,entityId,version,entry)
}
function mixedDraftIdentity(scope:JazzNoteOutboxScope,entityId:string,version:number,entry:JazzNoteOutboxRecord):boolean{
  return !isSheetBodyDraft(entry)&&!isFolderGeometryDraft(entry)&&boundDraftIdentity(scope,entityId,version,entry)&&(!isReviewedDraft(entry)||validReviewedDraft(entry)&&/^[A-Za-z0-9_-]{1,128}$/.test(entry.reviewedFrom!))
}
function titlePatch(entry:JazzNoteOutboxRecord):boolean{
  return entry.boundPosition===undefined&&entry.boundBody===undefined&&entry.boundSize===undefined&&validConflictTextPatch(entry.patch)&&"label_markdown" in entry.patch
}
function positionPatch(entry:JazzNoteOutboxRecord):boolean{
  return validConflictGeometryPatch(entry.patch)&&"position" in entry.patch
}
function ordinaryTitleDraft(scope:JazzNoteOutboxScope,entityId:string,version:number,entry:JazzNoteOutboxRecord):boolean{
  return ordinaryBoundDraft(scope,entityId,version,entry)&&entry.mixedAfter===undefined&&titlePatch(entry)
}
export function validSheetBodyDraft(entry:JazzNoteOutboxRecord):boolean{
  return typeof entry.sheetParentId==="string"&&!!entry.sheetParentId&&entry.sheetParentId.length<=256&&entry.sheetParentId!==entry.entityId&&
    (entry.sheetAncestry===undefined||validNestedSheetAncestry(entry.sheetAncestry,entry.entityId,entry.sheetParentId))&&
    (entry.sheetAncestryGuard===undefined||entry.sheetAncestryGuard===true&&entry.sheetAncestry!==undefined)&&
    entry.boundBody===true&&entry.boundPosition===undefined&&entry.boundSize===undefined&&!isFolderGeometryDraft(entry)&&
    entry.mixedAfter===undefined&&entry.mixedSize===undefined&&entry.mixedThird===undefined&&entry.mixedStale===undefined&&
    (entry.sheetStale===undefined||entry.sheetStale===true&&entry.state==="conflict")&&
    (entry.reviewedFrom===undefined||typeof entry.reviewedFrom==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(entry.reviewedFrom)&&entry.reviewedFrom!==entry.requestId)&&
    patchKeys(entry.patch).join(",")==="content_markdown"&&"content_markdown" in entry.patch&&validOfflineSheetBody(entry.patch.content_markdown)&&
    boundDraftIdentity(entry,entry.entityId,entry.expectedVersion,entry)
}
export function validBoundBodyDraft(entry:JazzNoteOutboxRecord):boolean{
  if(isSheetBodyDraft(entry))return validSheetBodyDraft(entry)
  if(isFolderGeometryDraft(entry))return folderPatchKind(entry.patch)==="body"&&validFolderGeometryDraft(entry)
  return entry.boundBody===true&&entry.boundPosition===undefined&&entry.boundSize===undefined&&
    (entry.mixedSize===undefined||entry.mixedSize===true&&typeof entry.mixedAfter==="string"&&
      /^[A-Za-z0-9_-]{1,128}$/.test(entry.mixedAfter)&&entry.mixedAfter!==entry.requestId)&&
    validConflictTextPatch(entry.patch)&&patchKeys(entry.patch).join(",")==="content_markdown"&&mixedDraftIdentity(entry,entry.entityId,entry.expectedVersion,entry)
}
function ordinaryBodyDraft(scope:JazzNoteOutboxScope,entityId:string,version:number,entry:JazzNoteOutboxRecord):boolean{
  return ordinaryBoundDraft(scope,entityId,version,entry)&&entry.mixedAfter===undefined&&validBoundBodyDraft(entry)
}
export function isBoundPositionDraft(entry:JazzNoteOutboxRecord):boolean{
  return entry.boundPosition!==undefined
}
export function validBoundPositionDraft(entry:JazzNoteOutboxRecord):boolean{
  return entry.boundPosition===true&&entry.boundBody===undefined&&entry.boundSize===undefined&&
    (entry.mixedSize===undefined||entry.mixedSize===true&&typeof entry.mixedAfter==="string"&&
      /^[A-Za-z0-9_-]{1,128}$/.test(entry.mixedAfter)&&entry.mixedAfter!==entry.requestId)&&positionPatch(entry)&&mixedDraftIdentity(entry,entry.entityId,entry.expectedVersion,entry)
}
export function isBoundGeometryDraft(entry:JazzNoteOutboxRecord):boolean{
  return isBoundPositionDraft(entry)||entry.boundSize!==undefined
}
export function validBoundSizeDraft(entry:JazzNoteOutboxRecord):boolean{
  return entry.boundSize===true&&entry.boundBody===undefined&&entry.boundPosition===undefined&&validConflictGeometryPatch(entry.patch)&&"size" in entry.patch&&
    mixedDraftIdentity(entry,entry.entityId,entry.expectedVersion,entry)
}
export function validBoundGeometryDraft(entry:JazzNoteOutboxRecord):boolean{
  return validBoundPositionDraft(entry)||validBoundSizeDraft(entry)
}
/** Admit one compatible successor from the unchanged downloaded base.
 * A pair may append the missing field of a body/geometry or caption/geometry
 * triple, never another text field. Exact predecessor CAS is transactional. */
export function canAppendFolderGeometry(scope:JazzNoteOutboxScope,entityId:string,baseVersion:number,parentId:string,
  rows:readonly JazzNoteOutboxRecord[],kind:FolderDraftKind):boolean{
  const row=rows[0]
  if(!row||!Number.isSafeInteger(baseVersion+rows.length+1)||row.expectedVersion!==baseVersion||
    rows.some(entry=>entry.state!=="pending"||isReviewedDraft(entry)||entry.geometryParentId!==parentId||
      !boundDraftIdentity(scope,entityId,entry.expectedVersion,entry)))return false
  if(rows.length===1)return row.mixedAfter===undefined&&validFolderGeometryDraft(row)&&
    compatibleFolderKinds(folderPatchKind(row.patch),kind)
  return rows.length===2&&validFolderGeometryPair(scope,rows)&&validFolderTripleKinds([...rows.map(entry=>folderPatchKind(entry.patch)),kind])
}
function validFolderGeometryPair(scope:JazzNoteOutboxScope,rows:readonly JazzNoteOutboxRecord[]):boolean{
  if(rows.length!==2)return false
  const [a,b]=rows
  return validFolderGeometryDraft(a)&&validFolderGeometryDraft(b)&&a.geometryParentId===b.geometryParentId&&
    a.mixedThird===undefined&&b.mixedThird===undefined&&
    a.mixedAfter===undefined&&b.mixedAfter===a.requestId&&a.requestId!==b.requestId&&
    boundDraftIdentity(scope,a.entityId,a.expectedVersion,a)&&boundDraftIdentity(scope,a.entityId,a.expectedVersion+1,b)&&
    compatibleFolderKinds(folderPatchKind(a.patch),folderPatchKind(b.patch))&&
    (b.mixedSize===true)===("size" in a.patch||"size" in b.patch)&&isReviewedDraft(a)===isReviewedDraft(b)&&
    (!isReviewedDraft(a)||a.reviewedFrom!==b.reviewedFrom)&&
    rows.every(row=>row.reviewedFrom===undefined||rows.every(other=>other.requestId!==row.reviewedFrom))
}
/** A folder sequence is either a valid original pair, a full three-kind
 * sequence, or the two-entry suffix of an acknowledged triple. The remaining
 * records retain their immutable parent, scope, request and predecessor IDs. */
function validFolderGeometrySequence(scope:JazzNoteOutboxScope,rows:readonly JazzNoteOutboxRecord[]):boolean{
  if(validFolderGeometryPair(scope,rows))return true
  if(rows.length!==2&&rows.length!==3)return false
  const head=rows[0],last=rows[rows.length-1],prev=rows[rows.length-2]
  if(last.mixedThird!==true||last.mixedSize!==true||last.mixedAfter!==prev.requestId||
    !rows.every((row,i)=>validFolderGeometryDraft(row)&&row.geometryParentId===head.geometryParentId&&
      boundDraftIdentity(scope,head.entityId,head.expectedVersion+i,row)&&isReviewedDraft(row)===isReviewedDraft(head))||
    new Set(rows.map(row=>row.requestId)).size!==rows.length||
    isReviewedDraft(head)&&new Set(rows.map(row=>row.reviewedFrom)).size!==rows.length||
    rows.some(row=>row.reviewedFrom!==undefined&&rows.some(other=>other.requestId===row.reviewedFrom))||
    new Set(rows.map(row=>folderPatchKind(row.patch))).size!==rows.length)return false
  const kinds=rows.map(row=>folderPatchKind(row.patch))
  if(rows.length===3)return validFolderTripleKinds(kinds)&&validFolderGeometryPair(scope,rows.slice(0,2))
  // For an acknowledged-prefix suffix, retain the original predecessor
  // link and size provenance. Both remaining fields must be compatible;
  // never infer that a caption and body may belong to one triple.
  return compatibleFolderKinds(kinds[0],kinds[1])&&head.mixedThird===undefined&&
    head.mixedAfter!==undefined&&head.mixedAfter!==last.requestId&&
    (head.mixedSize===true)===("size" in head.patch||!("size" in last.patch))
}
/** Exactly one text/geometry pair or one move and one resize. Only the successor
 * carries pair provenance; an acknowledged predecessor is never rewritten. */
function validMixedPair(scope:JazzNoteOutboxScope,rows:readonly JazzNoteOutboxRecord[]):boolean{
  if(rows.length!==2)return false
  const [a,b]=rows
  if(rows.some(isFolderGeometryDraft))return validFolderGeometryPair(scope,rows)
  return a.mixedThird===undefined&&b.mixedThird===undefined&&a.mixedAfter===undefined&&a.mixedSize===undefined&&b.mixedAfter===a.requestId&&a.requestId!==b.requestId&&
    (b.mixedSize===true)===(validBoundSizeDraft(a)||validBoundSizeDraft(b))&&
    isReviewedDraft(a)===isReviewedDraft(b)&&(!isReviewedDraft(a)||a.reviewedFrom!==b.reviewedFrom)&&
    mixedDraftIdentity(scope,a.entityId,a.expectedVersion,a)&&mixedDraftIdentity(scope,a.entityId,a.expectedVersion+1,b)&&
    (titlePatch(a)&&validBoundGeometryDraft(b)||validBoundGeometryDraft(a)&&titlePatch(b)||
      validBoundBodyDraft(a)&&validBoundGeometryDraft(b)||validBoundGeometryDraft(a)&&validBoundBodyDraft(b)||
      validBoundPositionDraft(a)&&validBoundSizeDraft(b)||validBoundSizeDraft(a)&&validBoundPositionDraft(b))
}
function validMixedSuffix(scope:JazzNoteOutboxScope,row:JazzNoteOutboxRecord):boolean{
  if(isFolderGeometryDraft(row))return row.mixedAfter!==undefined&&validFolderGeometryDraft(row)&&boundDraftIdentity(scope,row.entityId,row.expectedVersion,row)
  return typeof row.mixedAfter==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(row.mixedAfter)&&row.mixedAfter!==row.requestId&&
    mixedDraftIdentity(scope,row.entityId,row.expectedVersion,row)&&(titlePatch(row)||validBoundBodyDraft(row)||
      row.mixedSize===true&&validBoundSizeDraft(row)||validBoundPositionDraft(row))
}
type MixedKind="text"|"position"|"size"
function mixedKind(row:JazzNoteOutboxRecord):MixedKind|null{
  return titlePatch(row)||validBoundBodyDraft(row)?"text":validBoundPositionDraft(row)?"position":validBoundSizeDraft(row)?"size":null
}
/** The first two operations use the existing pair contract unchanged. Only
 * the third carries explicit triple provenance, so an acknowledged head is
 * never rewritten and old two-entry journals remain readable. */
function validMixedSequence(scope:JazzNoteOutboxScope,rows:readonly JazzNoteOutboxRecord[]):boolean{
  if(validMixedPair(scope,rows))return true
  if(rows.some(isFolderGeometryDraft))return validFolderGeometrySequence(scope,rows)
  if(rows.length!==2&&rows.length!==3)return false
  const head=rows[0],last=rows[rows.length-1],prev=rows[rows.length-2]
  if(last.mixedThird!==true||last.mixedSize!==true||last.mixedAfter!==prev.requestId||
    !validMixedSuffix(scope,last)||last.entityId!==head.entityId||
    last.expectedVersion!==prev.expectedVersion+1||
    rows.some(row=>row.entityId!==head.entityId||isReviewedDraft(row)!==isReviewedDraft(head))||
    new Set(rows.map(row=>row.requestId)).size!==rows.length||
    isReviewedDraft(head)&&new Set(rows.map(row=>row.reviewedFrom)).size!==rows.length||
    rows.some(row=>row.reviewedFrom!==undefined&&rows.some(other=>other.requestId===row.reviewedFrom)))return false
  const kinds=rows.map(mixedKind)
  if(kinds.includes(null)||new Set(kinds).size!==rows.length)return false
  if(rows.length===3)return validMixedPair(scope,rows.slice(0,2))
  // Only an acknowledged-prefix suffix may begin with a predecessor link.
  return head.mixedThird===undefined&&validMixedSuffix(scope,head)&&head.mixedAfter!==last.requestId
}
function canAppendMixedThird(scope:JazzNoteOutboxScope,entityId:string,baseVersion:number,
  rows:readonly JazzNoteOutboxRecord[],kind:MixedKind):boolean{
  return rows.length===2&&!rows.some(isFolderGeometryDraft)&&Number.isSafeInteger(baseVersion+3)&&rows[0].entityId===entityId&&
    rows[0].expectedVersion===baseVersion&&rows.every(row=>row.state==="pending"&&!isReviewedDraft(row))&&
    validMixedPair(scope,rows)&&rows.every(row=>mixedKind(row)!==kind)
}
export function canAppendPositionDraft(scope:JazzNoteOutboxScope,entityId:string,baseVersion:number,rows:readonly JazzNoteOutboxRecord[]):boolean{
  return rows.length===1&&Number.isSafeInteger(baseVersion+2)&&rows[0].state==="pending"&&(ordinaryTitleDraft(scope,entityId,baseVersion,rows[0])||ordinaryBodyDraft(scope,entityId,baseVersion,rows[0]))||rows.length===1&&canAppendTitleAfterSize(scope,entityId,baseVersion,rows)||canAppendMixedThird(scope,entityId,baseVersion,rows,"position")
}
export function canAppendTitleAfterPosition(scope:JazzNoteOutboxScope,entityId:string,baseVersion:number,rows:readonly JazzNoteOutboxRecord[]):boolean{
  return rows.length===1&&Number.isSafeInteger(baseVersion+2)&&rows[0].state==="pending"&&rows[0].mixedAfter===undefined&&
    ordinaryBoundDraft(scope,entityId,baseVersion,rows[0])&&validBoundPositionDraft(rows[0])||canAppendMixedThird(scope,entityId,baseVersion,rows,"text")
}
export function canAppendBodyAfterPosition(scope:JazzNoteOutboxScope,entityId:string,baseVersion:number,rows:readonly JazzNoteOutboxRecord[]):boolean{
  return canAppendTitleAfterPosition(scope,entityId,baseVersion,rows)
}
export function canAppendSizeDraft(scope:JazzNoteOutboxScope,entityId:string,baseVersion:number,rows:readonly JazzNoteOutboxRecord[]):boolean{
  return rows.length===1&&Number.isSafeInteger(baseVersion+2)&&rows[0].state==="pending"&&(ordinaryTitleDraft(scope,entityId,baseVersion,rows[0])||ordinaryBodyDraft(scope,entityId,baseVersion,rows[0]))||rows.length===1&&canAppendTitleAfterPosition(scope,entityId,baseVersion,rows)||canAppendMixedThird(scope,entityId,baseVersion,rows,"size")
}
export function canAppendTitleAfterSize(scope:JazzNoteOutboxScope,entityId:string,baseVersion:number,rows:readonly JazzNoteOutboxRecord[]):boolean{
  return rows.length===1&&Number.isSafeInteger(baseVersion+2)&&rows[0].state==="pending"&&rows[0].mixedAfter===undefined&&
    ordinaryBoundDraft(scope,entityId,baseVersion,rows[0])&&validBoundSizeDraft(rows[0])||canAppendMixedThird(scope,entityId,baseVersion,rows,"text")
}
export function canAppendBodyAfterSize(scope:JazzNoteOutboxScope,entityId:string,baseVersion:number,rows:readonly JazzNoteOutboxRecord[]):boolean{
  return canAppendTitleAfterSize(scope,entityId,baseVersion,rows)
}
export function isMixedConflictSuffix(scope:JazzNoteOutboxScope,rows:readonly JazzNoteOutboxRecord[]):boolean{
  return rows.length===1?rows[0].state==="conflict"&&validMixedSuffix(scope,rows[0]):
    validMixedSequence(scope,rows)&&rows[0].state==="conflict"&&rows.slice(1).every(row=>["pending","conflict"].includes(row.state))
}
export function canReplaceMixedConflict(scope:JazzNoteOutboxScope,rows:readonly JazzNoteOutboxRecord[],version:number):boolean{
  return isMixedConflictSuffix(scope,rows)&&rows[0].mixedStale===true&&rows.slice(1).every(row=>row.state==="pending")&&Number.isSafeInteger(version)&&
    version>=rows[0].expectedVersion&&Number.isSafeInteger(version+rows.length)
}
function exactMixedConflict(scope:JazzNoteOutboxScope,rows:JazzNoteOutboxRecord[],reviewed:readonly JazzNoteOutboxRecord[]):JazzNoteOutboxRecord[]{
  if(!isMixedConflictSuffix(scope,rows)||!isMixedConflictSuffix(scope,reviewed)||rows.length!==reviewed.length||
    !rows.every((row,i)=>row.state===reviewed[i].state&&sameConflictIdentity({...row,state:"conflict"},{...reviewed[i],state:"conflict"})&&
      JSON.stringify(row.patch)===JSON.stringify(reviewed[i].patch)))throw new Error("Offline mixed conflict changed; review again")
  return rows
}
function validTitleSequence(scope:JazzNoteOutboxScope,entityId:string,baseVersion:number,rows:readonly JazzNoteOutboxRecord[]):boolean{
  return rows.length>0&&rows.length<=MAX_PENDING_TITLE_DRAFTS&&
    Number.isSafeInteger(baseVersion+rows.length)&&
    new Set(rows.map(row=>row.id)).size===rows.length&&
    new Set(rows.map(row=>row.requestId)).size===rows.length&&
    rows.every((row,index)=>ordinaryTitleDraft(scope,entityId,baseVersion+index,row))
}
/** Append only to the whole, exact pending sequence starting at the
 * downloaded base. A partially drained queue requires a refreshed copy. */
export function canAppendTitleDrafts(scope:JazzNoteOutboxScope,entityId:string,baseVersion:number,rows:readonly JazzNoteOutboxRecord[]):boolean{
  return rows.length<MAX_PENDING_TITLE_DRAFTS&&Number.isSafeInteger(baseVersion+rows.length+1)&&
    validTitleSequence(scope,entityId,baseVersion,rows)&&rows.every(row=>row.state==="pending")
}
/** Compatibility for the original one-predecessor caller. */
export function canAppendTitleDraft(scope:JazzNoteOutboxScope,entityId:string,baseVersion:number,entry:JazzNoteOutboxRecord):boolean{
  return canAppendTitleDrafts(scope,entityId,baseVersion,[entry])
}
function samePendingEntry(a:JazzNoteOutboxRecord,b:JazzNoteOutboxRecord):boolean {
  return a.state==="pending"&&b.state==="pending"&&
    sameConflictIdentity({...a,state:"conflict"},{...b,state:"conflict"})&&
    JSON.stringify(a.patch)===JSON.stringify(b.patch)
}

export type TitleConflictChain=[JazzNoteOutboxRecord,JazzNoteOutboxRecord,...JazzNoteOutboxRecord[]]
/** A conflicted head fences every successor. Only an ordinary, consecutive,
 * same-subject text sequence may be explicitly reviewed and replaced. */
export function isTitleConflictChain(scope:JazzNoteOutboxScope,rows:readonly JazzNoteOutboxRecord[]):rows is TitleConflictChain{
  return rows.length>=2&&rows[0].state==="conflict"&&
    validTitleSequence(scope,rows[0].entityId,rows[0].expectedVersion,rows)&&
    rows.slice(1).every(row=>row.state==="pending"||row.state==="conflict")
}
export function composeTitleConflictChain(scope:JazzNoteOutboxScope,rows:readonly JazzNoteOutboxRecord[]):JazzConflictTextPatch{
  if(!isTitleConflictChain(scope,rows))throw new Error("Offline text conflict chain is not eligible")
  let title="",body:string|undefined
  for(const entry of rows){
    if(!("label_markdown" in entry.patch))throw new Error("Invalid successor")
    title=entry.patch.label_markdown
    if("content_markdown" in entry.patch)body=entry.patch.content_markdown
  }
  const patch=body===undefined?{label_markdown:title}:{label_markdown:title,content_markdown:body}
  if(!validConflictTextPatch(patch))throw new Error("Invalid composed text patch")
  return patch
}
function sameChainEntry(a:JazzNoteOutboxRecord,b:JazzNoteOutboxRecord):boolean {
  return a.state===b.state&&sameTextConflict({...a,state:"conflict"},{...b,state:"conflict"})
}
function exactTitleChain(scope:JazzNoteOutboxScope,rows:JazzNoteOutboxRecord[],reviewed:readonly JazzNoteOutboxRecord[]):TitleConflictChain{
  if(!isTitleConflictChain(scope,rows)||!isTitleConflictChain(scope,reviewed)||
    rows.length!==reviewed.length||!rows.every((row,i)=>sameChainEntry(row,reviewed[i])))throw new Error("Offline conflict chain changed; review again")
  return rows
}

/** Persist immutable, account-scoped Markdown patches until Jazz confirms or conflicts. */
export class JazzNoteOutbox {
  private readonly engine: StorageEngine


  constructor(engine: StorageEngine) {
    this.engine = engine
  }


  /** Journal a body edit before the caller starts its network debounce. */
  async enqueue(input: JazzNoteOutboxScope & {
    entityId: string
    baseVersion: number
    requestId: string
    patch: JazzNotePatch
    requireEmpty?: boolean
    geometryParentId?: string
    /** Exact downloaded record for a standalone Sheet body save. Checked in the journal transaction. */
    sheetCapture?: {parentId:string;ancestry?:OfflineSheetAncestor[];record:JazzBoardReplicaRecord}
    /** Exact displayed sequence captured before opening the editor. */
    appendAfter?: TitleDraftPredecessors
    beforeCommit?: () => void
  }): Promise<JazzNoteOutboxRecord> {
    const keys = patchKeys(input.patch)
    if (!supportedJazzNotePatchShape(input.patch)) {
      throw new Error("Invalid Jazz note patch")
    }
    if (keys[0] === "position") {
      const position = (input.patch as { position: unknown }).position
      if (!position || typeof position !== "object" || Array.isArray(position) ||
          Object.keys(position).sort().join(",") !== "x,y" ||
          !Number.isFinite((position as { x: unknown }).x) || !Number.isFinite((position as { y: unknown }).y)) {
        throw new Error("Invalid Jazz note position")
      }
    }
    if (keys[0] === "size") {
      const size = (input.patch as { size: unknown }).size
      if (!size || typeof size !== "object" || Array.isArray(size) ||
          Object.keys(size).sort().join(",") !== "height,width" ||
          !Number.isFinite((size as { width: unknown }).width) || !Number.isFinite((size as { height: unknown }).height) ||
          (size as { width: number }).width < 1 || (size as { width: number }).width > 10000 ||
          (size as { height: number }).height < 1 || (size as { height: number }).height > 10000) {
        throw new Error("Invalid Jazz note size")
      }
    }
    if (keys[0] === "content_markdown" && typeof (input.patch as {content_markdown:unknown}).content_markdown !== "string") {
      throw new Error("Invalid Jazz Markdown patch")
    }
    const sheet=input.sheetCapture
    if(sheet&&(input.geometryParentId!==undefined||input.appendAfter!==undefined||input.requireEmpty!==true||
      keys.join(",")!=="content_markdown"||!("content_markdown" in input.patch)||!validOfflineSheetBody(input.patch.content_markdown)||
      typeof input.subjectId!=="string"||!input.subjectId||input.subjectId.length>256||
      !Number.isSafeInteger(input.baseVersion)||input.baseVersion<1||!Number.isSafeInteger(input.baseVersion+1)||
      !/^[A-Za-z0-9_-]{1,128}$/.test(input.requestId)))throw new Error("Invalid offline Sheet draft")
    const folderGeometry=input.geometryParentId!==undefined
    const folderKind=folderGeometry?folderPatchKind(input.patch):null
    if(folderGeometry&&(folderKind===null||typeof input.geometryParentId!=="string"||
      !input.geometryParentId||input.geometryParentId.length>256||input.geometryParentId===input.entityId||
      typeof input.subjectId!=="string"||!input.subjectId||input.subjectId.length>256||
      !Number.isSafeInteger(input.baseVersion)||input.baseVersion<1||!Number.isSafeInteger(input.baseVersion+1)||
      !/^[A-Za-z0-9_-]{1,128}$/.test(input.requestId)||input.requireEmpty!==true))
      throw new Error("Invalid folder geometry draft")
    const title = keys.includes("label_markdown")
    const boundBody = keys[0]==="content_markdown"&&!title&&(!!sheet||folderGeometry||input.appendAfter!==undefined)
    if (title) {
      const markdown = (input.patch as {label_markdown:unknown}).label_markdown
      if (typeof input.subjectId !== "string" || !input.subjectId || input.subjectId.length > 256 ||
          typeof markdown !== "string" || !markdown.trim() || markdown.length > 2000 ||
          /(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(markdown)) {
        throw new Error("Invalid Jazz note title")
      }
    }
    const accountBoard = accountBoardKey(input)
    const id = JSON.stringify([input.accountId, input.boardId, input.entityId, input.requestId])
    const stores = ["jazz_note_outbox", "jazz_reparent_journal"] as const
    return this.engine.tx(sheet ? [...stores, "jazz_board_replicas"] : [...stores], async (tx) => {
      // Serialize even legacy subject-less edits against an offline folder move.
      if (await tx.get("jazz_reparent_journal", accountBoard) !== undefined)
        throw new Error("Complete the offline folder move before editing this board")
      if(sheet){
        const record=await tx.get<JazzBoardReplicaRecord>("jazz_board_replicas",JSON.stringify([input.subjectId,input.accountId,input.boardId]))
        const row=record?.snapshot.entities.find(candidate=>candidate.id===input.entityId)
        if(!record||record.subjectId!==input.subjectId||record.accountId!==input.accountId||record.boardId!==input.boardId||
          record.snapshot.board_id!==input.boardId||record.snapshot.public_read===true||!(record.snapshot.role==="owner"||record.snapshot.role==="member")||
          JSON.stringify(record)!==JSON.stringify(sheet.record)||!row||row.version!==input.baseVersion||
          !eligibleOfflineSheetMarkdown(row,record.snapshot)||!matchesOfflineSheetAncestry(row,record.snapshot,sheet.parentId,sheet.ancestry)||
          !("content_markdown" in input.patch)||input.patch.content_markdown===((row.payload.content as {markdown?:unknown}|undefined)?.markdown??""))
          throw new Error("Offline Sheet copy changed; reopen the page")
      }
      if (await tx.get<JazzNoteOutboxRecord>("jazz_note_outbox", id)) {
        throw new Error("Jazz note journal entry already exists")
      }
      const entries = await tx.list<JazzNoteOutboxRecord>("jazz_note_outbox", {
        index: "by-account-board",
        range: { lower: accountBoard, upper: accountBoard },
      })
      const entityEntries = entries.filter((entry) => entry.entityId === input.entityId).sort(compareEntries)
      const exclusive = title || boundBody || keys[0] === "position" || keys[0] === "size"
      let mixedAfter:string|undefined,mixedSize=false,mixedThird=false
      if(sheet){
        if(entityEntries.length)throw new Error("Jazz Sheet draft already exists")
      }else if(folderGeometry){
        const reviewed=titleDraftPredecessors(input.appendAfter)
        if(entityEntries.length!==reviewed.length||!entityEntries.every((row,index)=>samePendingEntry(row,reviewed[index]))||
          entityEntries.some(row=>row.requestId===input.requestId)||
          entityEntries.length>0&&!canAppendFolderGeometry(input,input.entityId,input.baseVersion,input.geometryParentId!,entityEntries,folderKind!))
          throw new Error("Jazz folder geometry draft already exists or changed; reopen the note")
        if(entityEntries.length){
          mixedAfter=entityEntries[entityEntries.length-1].requestId
          mixedSize=folderKind==="size"||entityEntries.some(row=>"size" in row.patch)
          mixedThird=entityEntries.length===2
        }
      }else if(input.appendAfter!==undefined){
        const reviewed=titleDraftPredecessors(input.appendAfter)
        const validGeometry=(keys[0]==="position"||keys[0]==="size")&&validConflictGeometryPatch(input.patch)&&
          typeof input.subjectId==="string"&&!!input.subjectId&&input.subjectId.length<=256
        const titleSequence=title&&validConflictTextPatch(input.patch)&&canAppendTitleDrafts(input,input.entityId,input.baseVersion,entityEntries)
        const validBody=boundBody&&validConflictTextPatch(input.patch)&&typeof input.subjectId==="string"&&!!input.subjectId&&input.subjectId.length<=256
        const mixed=validGeometry&&(keys[0]==="size"?canAppendSizeDraft(input,input.entityId,input.baseVersion,entityEntries):canAppendPositionDraft(input,input.entityId,input.baseVersion,entityEntries))||
          validBody&&(canAppendBodyAfterPosition(input,input.entityId,input.baseVersion,entityEntries)||
            canAppendBodyAfterSize(input,input.entityId,input.baseVersion,entityEntries))||
          title&&validConflictTextPatch(input.patch)&&(canAppendTitleAfterPosition(input,input.entityId,input.baseVersion,entityEntries)||
            canAppendTitleAfterSize(input,input.entityId,input.baseVersion,entityEntries))
        const firstBoundGeometry=(validGeometry||validBody)&&entityEntries.length===0&&Number.isSafeInteger(input.baseVersion)&&input.baseVersion>=1&&
          Number.isSafeInteger(input.baseVersion+1)
        if(!(titleSequence||mixed||firstBoundGeometry)||
          entityEntries.length!==reviewed.length||!entityEntries.every((row,index)=>samePendingEntry(row,reviewed[index]))||
          entityEntries.some(row=>row.requestId===input.requestId)||
          !/^[A-Za-z0-9_-]{1,128}$/.test(input.requestId))
          throw new Error("Jazz note draft already exists or changed; reopen the note")
        if(mixed){
          mixedAfter=entityEntries[entityEntries.length-1].requestId
          mixedSize=keys[0]==="size"||entityEntries.some(validBoundSizeDraft)
          mixedThird=entityEntries.length===2
        }
      }else if ((input.requireEmpty || exclusive || entityEntries.some((entry) => "position" in entry.patch || "size" in entry.patch || strictTextDraft(entry))) && entityEntries.length) {
        throw new Error("Jazz note draft already exists")
      }
      const expectedVersion = entityEntries.length
        ? Math.max(...entityEntries.map((entry) => entry.expectedVersion)) + 1
        : input.baseVersion
      const entry: JazzNoteOutboxRecord = {
        id,
        accountBoard,
        accountId: input.accountId,
        ...(folderGeometry || title || boundBody || (keys[0]==="position"||keys[0]==="size")&&input.appendAfter!==undefined ? {subjectId: input.subjectId!} : {}),
        ...(folderGeometry?{geometryParentId:input.geometryParentId}:{}),
        ...(sheet?{sheetParentId:sheet.parentId,...(sheet.ancestry===undefined?{}:{sheetAncestry:structuredClone(sheet.ancestry),sheetAncestryGuard:true as const})}:{}),
        ...(mixedAfter===undefined?{}:{mixedAfter}),
        ...(mixedSize?{mixedSize:true as const}:{}),
        ...(mixedThird?{mixedThird:true as const}:{}),
        ...(!folderGeometry&&keys[0]==="position"&&input.appendAfter!==undefined?{boundPosition:true as const}:{}),
        ...(boundBody?{boundBody:true as const}:{}),
        ...(!folderGeometry&&keys[0]==="size"&&input.appendAfter!==undefined?{boundSize:true as const}:{}),
        boardId: input.boardId,
        entityId: input.entityId,
        expectedVersion,
        requestId: input.requestId,
        patch: structuredClone(input.patch),
        state: "pending",
        createdAt: Date.now(),
      }
      if(sheet&&!validSheetBodyDraft(entry))throw new Error("Invalid offline Sheet draft")
      input.beforeCommit?.()
      await tx.put("jazz_note_outbox", entry)
      return entry
    })
  }


  /** Return durable drafts and pending operations in deterministic per-note order. */
  async list(scope: JazzNoteOutboxScope): Promise<JazzNoteOutboxRecord[]> {
    const key = accountBoardKey(scope)
    const entries = await this.engine.list<JazzNoteOutboxRecord>("jazz_note_outbox", {
      index: "by-account-board",
      range: { lower: key, upper: key },
    })
    return entries.filter(entry => isFolderGeometryDraft(entry)||strictTextDraft(entry)||isReviewedDraft(entry)||isBoundGeometryDraft(entry)
      ? typeof entry.subjectId === "string" && entry.subjectId.length > 0 && entry.subjectId === scope.subjectId
      : entry.subjectId === undefined || entry.subjectId === scope.subjectId).sort(compareEntries)
  }


  /** Check the unfiltered entity queue, including other-subject rows that
   * list(scope) intentionally hides. A stale snapshot cannot dispatch a
   * later request until the exact earlier head is durably acknowledged. */
  async isPendingHead(entry:JazzNoteOutboxRecord):Promise<boolean>{
    const accountBoard=accountBoardKey(entry)
    const rows=(await this.engine.list<JazzNoteOutboxRecord>("jazz_note_outbox",{
      index:"by-account-board",range:{lower:accountBoard,upper:accountBoard},
    })).filter(row=>row.entityId===entry.entityId).sort(compareEntries)
    if(!rows[0]||!samePendingEntry(rows[0],entry))return false
    if(rows.some(isSheetBodyDraft))return rows.length===1&&validSheetBodyDraft(entry)
    if(rows.some(isFolderGeometryDraft))return rows.every(row=>row.state==="pending")&&
      (rows.length===1?validFolderGeometryDraft(entry):validFolderGeometrySequence(entry,rows))
    // A strict text suffix may begin after an acknowledged predecessor.
    // Never dispatch through a malformed, mixed, hidden or conflicted chain.
    if(rows.length>1&&rows.some(row=>strictTextDraft(row)||isBoundGeometryDraft(row)||row.mixedAfter!==undefined||row.mixedSize!==undefined||row.mixedThird!==undefined))
      return (validTitleSequence(entry,entry.entityId,entry.expectedVersion,rows)||validMixedSequence(entry,rows))&&rows.every(row=>row.state==="pending")
    if(entry.mixedAfter!==undefined)return validMixedSuffix(entry,entry)
    if(entry.mixedThird!==undefined)return false
    if(isBoundGeometryDraft(entry))return validBoundGeometryDraft(entry)
    if(entry.boundBody!==undefined)return validBoundBodyDraft(entry)
    if(entry.mixedSize!==undefined)return false
    return true
  }

  /** Review the exact mixed conflict pair or its remaining suffix. Hidden
   * rows must fence resolution even when the visible list hides them. */
  async readMixedConflict(scope:JazzNoteOutboxScope,reviewed:readonly JazzNoteOutboxRecord[]):Promise<JazzNoteOutboxRecord[]>{
    if(!isMixedConflictSuffix(scope,reviewed))throw new Error("Offline mixed conflict is not eligible")
    const key=accountBoardKey(scope)
    const rows=(await this.engine.list<JazzNoteOutboxRecord>("jazz_note_outbox",{
      index:"by-account-board",range:{lower:key,upper:key},
    })).filter(row=>row.entityId===reviewed[0].entityId).sort(compareEntries)
    return exactMixedConflict(scope,rows,reviewed)
  }
  /** Replace the exact known-uncommitted suffix with new immutable requests,
   * never resurrect an acknowledged predecessor. Unknown-outcome conflicts
   * remain reviewable but cannot be explicitly reapplied. */
  async resolveMixedConflict(scope:JazzNoteOutboxScope,reviewed:readonly JazzNoteOutboxRecord[],version:number,
    decision:"keep-current"|"apply-draft",requestIds:readonly string[],beforeCommit:()=>void):Promise<JazzNoteOutboxRecord[]|null>{
    if(!isMixedConflictSuffix(scope,reviewed)||!Number.isSafeInteger(version)||version<reviewed[0].expectedVersion||
      decision!=="keep-current"&&decision!=="apply-draft"||
      decision==="keep-current"&&requestIds.length!==0||
      decision==="apply-draft"&&(!canReplaceMixedConflict(scope,reviewed,version)||requestIds.length!==reviewed.length||
        new Set(requestIds).size!==requestIds.length||requestIds.some(id=>! /^[A-Za-z0-9_-]{1,128}$/.test(id)||
          reviewed.some(row=>[row.requestId,row.reviewedFrom,row.mixedAfter].includes(id)))))
      throw new Error("Offline mixed conflict is not eligible")
    const key=accountBoardKey(scope)
    return this.engine.tx(["jazz_note_outbox"],async tx=>{
      const rows=(await tx.list<JazzNoteOutboxRecord>("jazz_note_outbox",{
        index:"by-account-board",range:{lower:key,upper:key},
      })).filter(row=>row.entityId===reviewed[0].entityId).sort(compareEntries)
      const exact=exactMixedConflict(scope,rows,reviewed)
      if(decision==="keep-current"){
        beforeCommit()
        for(const row of exact)await tx.delete("jazz_note_outbox",row.id)
        return null
      }
      const replacements:JazzNoteOutboxRecord[]=exact.map((row,index)=>{
        const requestId=requestIds[index]!
        const after=index===0?row.mixedAfter:requestIds[index-1]
        return {id:JSON.stringify([scope.accountId,scope.boardId,row.entityId,requestId]),accountBoard:key,
          accountId:scope.accountId,subjectId:scope.subjectId!,boardId:scope.boardId,entityId:row.entityId,
          requestId,expectedVersion:version+index,patch:structuredClone(row.patch),state:"pending",createdAt:Date.now(),
          reviewedFrom:row.requestId,...(after===undefined?{}:{mixedAfter:after}),...(row.geometryParentId===undefined?{}:{geometryParentId:row.geometryParentId}),
          ...(row.boundPosition===true?{boundPosition:true as const}:{}),...(row.boundBody===true?{boundBody:true as const}:{}),
          ...(row.boundSize===true?{boundSize:true as const}:{}),...(row.mixedSize===true?{mixedSize:true as const}:{}),...(row.mixedThird===true?{mixedThird:true as const}:{})}
      })
      if(!(replacements.length===1?validMixedSuffix(scope,replacements[0]):validMixedSequence(scope,replacements)))
        throw new Error("Invalid mixed replacement")
      for(const row of replacements)if(await tx.get("jazz_note_outbox",row.id))throw new Error("Offline resolution request already exists")
      beforeCommit()
      for(const row of replacements)await tx.put("jazz_note_outbox",row)
      for(const row of exact)await tx.delete("jazz_note_outbox",row.id)
      return replacements
    })
  }
  async keepMixedConflict(scope:JazzNoteOutboxScope,reviewed:readonly JazzNoteOutboxRecord[],version:number,beforeCommit:()=>void):Promise<null>{
    await this.resolveMixedConflict(scope,reviewed,version,"keep-current",[],beforeCommit)
    return null
  }

  /** Never filter by subject before validating a conflict chain. A hidden
   * predecessor or extra row must fence both review and resolution. */
  async readTextConflictChain(scope:JazzNoteOutboxScope,reviewed:readonly JazzNoteOutboxRecord[]):Promise<TitleConflictChain>{
    if(!isTitleConflictChain(scope,reviewed))throw new Error("Offline conflict chain is not eligible")
    const key=accountBoardKey(scope)
    const rows=(await this.engine.list<JazzNoteOutboxRecord>("jazz_note_outbox",{
      index:"by-account-board",range:{lower:key,upper:key},
    })).filter(row=>row.entityId===reviewed[0].entityId).sort(compareEntries)
    return exactTitleChain(scope,rows,reviewed)
  }

  /** Explicit sequence resolution, in one transaction. No original
   * request is rebased or overwritten. A replacement keeps the existing
   * reviewedFrom provenance pointing to the conflicted head. */
  async resolveTextConflictChain(scope:JazzNoteOutboxScope,reviewed:readonly JazzNoteOutboxRecord[],version:number,
    decision:"keep-current"|"apply-draft",requestId:string|undefined,beforeCommit:()=>void):Promise<JazzNoteOutboxRecord|null>{
    if(!isTitleConflictChain(scope,reviewed)||!Number.isSafeInteger(version)||version<reviewed[0].expectedVersion||version>=Number.MAX_SAFE_INTEGER||
      decision!=="keep-current"&&decision!=="apply-draft"||
      decision==="keep-current"&&requestId!==undefined||
      decision==="apply-draft"&&(typeof requestId!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(requestId)||reviewed.some(row=>row.requestId===requestId)))
      throw new Error("Offline conflict chain is not eligible")
    const accountBoard=accountBoardKey(scope)
    return this.engine.tx(["jazz_note_outbox"],async tx=>{
      const rows=(await tx.list<JazzNoteOutboxRecord>("jazz_note_outbox",{
        index:"by-account-board",range:{lower:accountBoard,upper:accountBoard},
      })).filter(row=>row.entityId===reviewed[0].entityId).sort(compareEntries)
      const exact=exactTitleChain(scope,rows,reviewed)
      if(decision==="keep-current"){
        beforeCommit()
        for(const row of exact)await tx.delete("jazz_note_outbox",row.id)
        return null
      }
      const id=JSON.stringify([scope.accountId,scope.boardId,exact[0].entityId,requestId])
      if(await tx.get<JazzNoteOutboxRecord>("jazz_note_outbox",id))throw new Error("Offline resolution request already exists")
      const replacement:JazzNoteOutboxRecord={
        id,accountBoard,accountId:scope.accountId,subjectId:scope.subjectId!,boardId:scope.boardId,entityId:exact[0].entityId,
        expectedVersion:version,requestId:requestId!,patch:composeTitleConflictChain(scope,exact),state:"pending",createdAt:Date.now(),
        reviewedFrom:exact[0].requestId,
      }
      beforeCommit()
      await tx.put("jazz_note_outbox",replacement)
      for(const row of exact)await tx.delete("jazz_note_outbox",row.id)
      return replacement
    })
  }

  /**
   * Resolve precisely one previously reviewed conflict in one IDB transaction.
   * For Apply, the new immutable request and removal of the old row commit
   * together. Never modify/rebase a pending request, or discard a chain.
   * Caller must have freshly verified online identity, role and canonical version.
   */
  /** Read an exact standalone Sheet conflict, including hidden other-subject heads. */
  async readSheetConflict(scope:JazzNoteOutboxScope,conflict:JazzNoteOutboxRecord):Promise<JazzNoteOutboxRecord>{
    if(!validSheetBodyDraft(conflict)||conflict.state!=="conflict"||!boundDraftIdentity(scope,conflict.entityId,conflict.expectedVersion,conflict))
      throw new Error("Offline Sheet conflict unavailable")
    const key=accountBoardKey(scope)
    return this.engine.tx(["jazz_note_outbox"],async tx=>{
      const rows=(await tx.list<JazzNoteOutboxRecord>("jazz_note_outbox",{index:"by-account-board",range:{lower:key,upper:key}})).filter(row=>row.entityId===conflict.entityId)
      if(rows.length!==1||!sameTextConflict(rows[0],conflict)||!validSheetBodyDraft(rows[0]))throw new Error("Offline Sheet conflict changed; review again")
      return rows[0]
    })
  }

  resolveTextConflict(scope:JazzNoteOutboxScope,conflict:JazzNoteOutboxRecord,version:number,
    decision:"keep-current"|"apply-draft",requestId:string|undefined,beforeCommit:()=>void,sheetParentId?:string|null,sheetAncestry?:OfflineSheetAncestor[]):Promise<JazzNoteOutboxRecord|null>{
    return this.resolveConflict("text",scope,conflict,version,decision,requestId,beforeCommit,sheetParentId,sheetAncestry)
  }

  resolveGeometryConflict(scope:JazzNoteOutboxScope,conflict:JazzNoteOutboxRecord,version:number,
    decision:"keep-current"|"apply-draft",requestId:string|undefined,beforeCommit:()=>void):Promise<JazzNoteOutboxRecord|null>{
    return this.resolveConflict("geometry",scope,conflict,version,decision,requestId,beforeCommit)
  }

  private async resolveConflict(kind:"text"|"geometry",scope:JazzNoteOutboxScope,conflict:JazzNoteOutboxRecord,version:number,
    decision:"keep-current"|"apply-draft",requestId:string|undefined,beforeCommit:()=>void,sheetParentId?:string|null,sheetAncestry?:OfflineSheetAncestor[]):Promise<JazzNoteOutboxRecord|null>{
    const accountBoard=accountBoardKey(scope)
    if(typeof scope.subjectId!=="string"||!scope.subjectId||scope.subjectId.length>256||
       conflict.accountBoard!==accountBoard||conflict.accountId!==scope.accountId||conflict.boardId!==scope.boardId||
       conflict.id!==JSON.stringify([scope.accountId,scope.boardId,conflict.entityId,conflict.requestId])||
       ((strictTextDraft(conflict)||isReviewedDraft(conflict))?conflict.subjectId!==scope.subjectId:conflict.subjectId!==undefined&&conflict.subjectId!==scope.subjectId)||
       (isSheetBodyDraft(conflict)&&(kind!=="text"||!validSheetBodyDraft(conflict)||!boundDraftIdentity(scope,conflict.entityId,conflict.expectedVersion,conflict)||
         decision==="apply-draft"&&(conflict.sheetStale!==true||sheetParentId!==conflict.sheetParentId||!sameOfflineSheetAncestry(conflict.sheetAncestry,sheetAncestry)||version<=conflict.expectedVersion)))||!(kind==="text"?validConflictTextPatch(conflict.patch):validConflictGeometryPatch(conflict.patch))||conflict.state!=="conflict"||conflict.mixedAfter!==undefined||
       (isReviewedDraft(conflict)&&!validReviewedDraft(conflict))||
       (isFolderGeometryDraft(conflict)&&(!validFolderGeometryDraft(conflict)||conflict.subjectId!==scope.subjectId||decision==="apply-draft"&&conflict.geometryStale!==true))||
       !Number.isSafeInteger(version)||version<1||version<conflict.expectedVersion||version>=Number.MAX_SAFE_INTEGER||
       (decision!=="keep-current"&&decision!=="apply-draft")||
       (decision==="apply-draft"&&(typeof requestId!=="string"||!requestId||requestId===conflict.requestId||requestId===conflict.reviewedFrom))||
       (decision==="keep-current"&&requestId!==undefined))
      throw new Error("Offline conflict is no longer eligible")
    return this.engine.tx(["jazz_note_outbox"],async tx=>{
      const saved=await tx.get<JazzNoteOutboxRecord>("jazz_note_outbox",conflict.id)
      const rows=(await tx.list<JazzNoteOutboxRecord>("jazz_note_outbox",{
        index:"by-account-board",range:{lower:accountBoard,upper:accountBoard},
      })).filter(row=>row.entityId===conflict.entityId)
      if(!saved||!(kind==="text"?sameTextConflict(saved,conflict):sameGeometryConflict(saved,conflict))||rows.length!==1||rows[0].id!==saved.id)
        throw new Error("Offline conflict changed; review again")
      if(decision==="keep-current"){
        beforeCommit()
        await tx.delete("jazz_note_outbox",saved.id)
        return null
      }
      const id=JSON.stringify([scope.accountId,scope.boardId,saved.entityId,requestId])
      if(await tx.get<JazzNoteOutboxRecord>("jazz_note_outbox",id))throw new Error("Offline resolution request already exists")
      const replacement:JazzNoteOutboxRecord={
        id,accountBoard,accountId:scope.accountId,subjectId:scope.subjectId,boardId:scope.boardId,entityId:saved.entityId,
        expectedVersion:version,requestId:requestId!,patch:structuredClone(saved.patch),state:"pending",createdAt:Date.now(),
        reviewedFrom:saved.requestId,...(saved.geometryParentId===undefined?{}:{geometryParentId:saved.geometryParentId}),
        ...(isFolderGeometryDraft(saved)&&saved.boundBody===true?{boundBody:true as const}:{}),
        ...(isSheetBodyDraft(saved)?{sheetParentId:saved.sheetParentId,boundBody:true as const,...(saved.sheetAncestry===undefined?{}:{sheetAncestry:structuredClone(saved.sheetAncestry),sheetAncestryGuard:true as const})}:{}),
      }
      if(isFolderGeometryDraft(replacement)&&!validFolderGeometryDraft(replacement))throw new Error("Invalid folder replacement")
      if(isSheetBodyDraft(replacement)&&!validSheetBodyDraft(replacement))throw new Error("Invalid Sheet replacement")
      beforeCommit()
      await tx.put("jazz_note_outbox",replacement)
      await tx.delete("jazz_note_outbox",saved.id)
      return replacement
    })
  }

  /** Remove an entry only after a confirmed matching Jazz receipt. */
  async acknowledge(entry: JazzNoteOutboxRecord, receipt: {
    id: string
    version: number
    requestId?: string
    previousVersion?: number
    updatedBy?: string
    boardId?: string
    kind?: string
    payload?: Record<string,unknown>
    receiptId?:string
    eventId?:string
    replayed?:boolean
  }): Promise<void> {
    if(isReviewedDraft(entry)&&!validReviewedDraft(entry))throw new Error("Invalid reviewed draft")
    if(isFolderGeometryDraft(entry)&&!validFolderGeometryDraft(entry))throw new Error("Invalid folder geometry draft")
    const sheetText=isSheetBodyDraft(entry)
    if(sheetText&&!validSheetBodyDraft(entry))throw new Error("Invalid offline Sheet draft")
    const folderText=isFolderGeometryDraft(entry)&&validConflictTextPatch(entry.patch)
    if(sheetText){
      const ids=await folderBodyReceiptIds(entry)
      if(receipt.receiptId!==ids.receiptId||receipt.eventId!==ids.eventId||receipt.payload?.sheetParentId!==entry.sheetParentId||
        Object.hasOwn(receipt.payload??{},"parentId")||(receipt.payload?.style as {type?:unknown}|undefined)?.type!=="sheet")
        throw new Error("Jazz Sheet receipt does not match the journal entry")
    }
    if(folderText){
      const ids=await folderBodyReceiptIds(entry)
      if(receipt.receiptId!==ids.receiptId||receipt.eventId!==ids.eventId||receipt.payload?.parentId!==entry.geometryParentId)
        throw new Error("Jazz folder text receipt does not match the journal entry")
    }
    if((isFolderGeometryDraft(entry)&&!folderText||isReviewedGeometryDraft(entry)||isBoundGeometryDraft(entry))&&(receipt.receiptId!==await reviewedGeometryReceiptId(entry)||
      typeof receipt.replayed!=="boolean"||receipt.updatedBy!==entry.accountId))
      throw new Error("Jazz geometry receipt does not match the reviewed journal entry")
    if((folderText||isReviewedTextDraft(entry)||entry.boundBody!==undefined)&&(!(folderText?validFolderGeometryDraft(entry):isReviewedTextDraft(entry)?validReviewedTextDraft(entry):validBoundBodyDraft(entry))||receipt.boardId!==entry.boardId||receipt.kind!=="node"||
      receipt.payload?.id!==entry.entityId||receipt.payload.graphUid!==entry.boardId||receipt.payload.version!==receipt.version||
      ("label_markdown" in entry.patch&&(receipt.payload.label as {markdown?:unknown}|undefined)?.markdown!==entry.patch.label_markdown)||
      ("content_markdown" in entry.patch&&(receipt.payload.content as {markdown?:unknown}|undefined)?.markdown!==entry.patch.content_markdown)||
      typeof receipt.receiptId!=="string"||!receipt.receiptId||typeof receipt.eventId!=="string"||!receipt.eventId||typeof receipt.replayed!=="boolean"))
      throw new Error("Jazz note patch receipt does not match the journal entry")
    if ("label_markdown" in entry.patch && "content_markdown" in entry.patch &&
        (!validJazzTitleBodyPatch(entry.patch) || receipt.boardId!==entry.boardId || receipt.kind!=="node" ||
         receipt.payload?.id!==entry.entityId || receipt.payload.graphUid!==entry.boardId || receipt.payload.version!==receipt.version ||
         (receipt.payload.label as {markdown?:unknown}|undefined)?.markdown!==entry.patch.label_markdown ||
         (receipt.payload.content as {markdown?:unknown}|undefined)?.markdown!==entry.patch.content_markdown)) {
      throw new Error("Jazz note patch receipt does not match the journal entry")
    }
    if (receipt.id !== entry.entityId || receipt.version !== entry.expectedVersion + 1 ||
        (strictTextDraft(entry) && (receipt.previousVersion !== entry.expectedVersion || receipt.updatedBy !== entry.accountId)) ||
        (receipt.requestId !== undefined && receipt.requestId !== entry.requestId) ||
        (receipt.previousVersion !== undefined && receipt.previousVersion !== entry.expectedVersion) ||
        (receipt.updatedBy !== undefined && receipt.updatedBy !== entry.accountId)) {
      throw new Error("Jazz note patch receipt does not match the journal entry")
    }
    await this.engine.tx(["jazz_note_outbox"], async (tx) => {
      const saved = await tx.get<JazzNoteOutboxRecord>("jazz_note_outbox", entry.id)
      if (!saved) return
      const key = accountBoardKey(saved)
      const entries = (await tx.list<JazzNoteOutboxRecord>("jazz_note_outbox", {
        index: "by-account-board",
        range: { lower: key, upper: key },
      })).filter((candidate) => candidate.entityId === saved.entityId).sort(compareEntries)
      const sameKeys=patchKeys(saved.patch).join(",")===patchKeys(entry.patch).join(",")
      const samePayload = sameKeys && (
        "label_markdown" in saved.patch && "content_markdown" in saved.patch
          ? validJazzTitleBodyPatch(saved.patch) && validJazzTitleBodyPatch(entry.patch) &&
            saved.patch.label_markdown===entry.patch.label_markdown && saved.patch.content_markdown===entry.patch.content_markdown
          : "content_markdown" in saved.patch && "content_markdown" in entry.patch
            ? saved.patch.content_markdown === entry.patch.content_markdown
            : "label_markdown" in saved.patch && "label_markdown" in entry.patch
              ? saved.patch.label_markdown === entry.patch.label_markdown
              : "position" in saved.patch && "position" in entry.patch ?
                saved.patch.position.x === entry.patch.position.x && saved.patch.position.y === entry.patch.position.y
                : "size" in saved.patch && "size" in entry.patch &&
                  saved.patch.size.width === entry.patch.size.width && saved.patch.size.height === entry.patch.size.height)
      const sameEntry = saved.expectedVersion === entry.expectedVersion &&
        saved.requestId === entry.requestId &&
        saved.accountId === entry.accountId && saved.boardId === entry.boardId && saved.entityId === entry.entityId &&
        saved.subjectId === entry.subjectId && saved.reviewedFrom === entry.reviewedFrom && saved.mixedAfter===entry.mixedAfter && saved.boundPosition===entry.boundPosition && saved.boundBody===entry.boundBody && saved.boundSize===entry.boundSize && saved.mixedSize===entry.mixedSize && saved.mixedThird===entry.mixedThird && saved.mixedStale===entry.mixedStale && saved.geometryParentId===entry.geometryParentId && saved.geometryStale===entry.geometryStale && saved.sheetParentId===entry.sheetParentId && saved.sheetStale===entry.sheetStale && sameOfflineSheetAncestry(saved.sheetAncestry,entry.sheetAncestry) && saved.sheetAncestryGuard===entry.sheetAncestryGuard &&
        (!isReviewedDraft(saved)||validReviewedDraft(saved)) &&
        samePayload
      if (saved.state !== "pending" || entries[0]?.id !== saved.id || !sameEntry||
          entries.some(isSheetBodyDraft)&&!(entries.length===1&&validSheetBodyDraft(saved))||
          entries.some(isFolderGeometryDraft)&&!(entries.every(row=>row.state==="pending")&&
            (entries.length===1?validFolderGeometryDraft(saved):validFolderGeometrySequence(saved,entries)))) {
        throw new Error("Jazz note patch receipt does not match the journal entry")
      }
      await tx.delete("jazz_note_outbox", saved.id)
    })
  }


  /** Keep a stale draft available for recovery instead of rebasing over another writer. */
  async markConflict(entry: JazzNoteOutboxRecord, confirmedStale=false): Promise<void> {
    await this.engine.tx(["jazz_note_outbox"], async (tx) => {
      const saved = await tx.get<JazzNoteOutboxRecord>("jazz_note_outbox", entry.id)
      if (!saved||!samePendingEntry(saved,entry)) return
      let mixedStale=false
      if(confirmedStale){
        const key=accountBoardKey(entry)
        const rows=(await tx.list<JazzNoteOutboxRecord>("jazz_note_outbox",{
          index:"by-account-board",range:{lower:key,upper:key},
        })).filter(row=>row.entityId===entry.entityId).sort(compareEntries)
        mixedStale=rows[0]?.id===entry.id&&rows.every(row=>row.state==="pending")&&
          (rows.length===1?validMixedSuffix(entry,saved):validMixedSequence(entry,rows))
      }
      await tx.put("jazz_note_outbox", { ...saved, state: "conflict", ...(mixedStale?{mixedStale:true as const}:{}), ...(confirmedStale&&validFolderGeometryDraft(saved)?{geometryStale:true as const}:{}), ...(confirmedStale&&validSheetBodyDraft(saved)?{sheetStale:true as const}:{}) })
    })
  }
}
