import { getLocalStores } from "@/features/local-stores"
import type { JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { loadJazzCanvas } from "./jazz-canvas-api"
import { eligibleOfflineSheetMarkdown,offlineSheetAncestry,matchesOfflineSheetAncestry,sameOfflineSheetAncestry,type OfflineSheetAncestor } from "./jazz-offline-sheet-page"
import { JazzNoteOutbox,isSheetBodyDraft,validSheetBodyDraft,sameTextConflict,strictTextDraft,validConflictTextPatch,isReviewedTextDraft,validReviewedTextDraft,validConflictGeometryPatch,isReviewedDraft,validReviewedDraft,sameGeometryConflict,canReplaceMixedConflict,composeTitleConflictChain,isFolderGeometryDraft,validFolderGeometryDraft,type TitleConflictChain,type JazzConflictTextPatch } from "./jazz-note-outbox"
import { readOfflineIdentity,sameOfflineIdentity } from "./jazz-offline-identity"
import { eligibleOfflineTitle,readOfflineNoteTitle,readOfflineNoteBody,eligibleOfflinePosition,eligibleOfflineSize,offlineGeometryParent,readOfflineNotePosition,readOfflineNoteSize } from "./jazz-offline-markdown"
import type { ReplicaScope } from "./jazz-offline-replica"

type TextValues={title:string;body:string}
type ReviewedVersion=TextValues&{version:number;updatedBy:string;parentId?:string|null;sheetParentId?:string|null;sheetAncestry?:OfflineSheetAncestor[]}
export type OfflineTextConflictReview={
  scope:ReplicaScope
  entry:JazzNoteOutboxRecord
  current:ReviewedVersion
  proposed:TextValues
  canApply:boolean
}
const unavailable=()=>new Error("Offline conflict unavailable or changed; review again")
const sameScope=(a:ReplicaScope,b:ReplicaScope)=>sameOfflineIdentity(a,b)&&a.boardId===b.boardId
const localGuard=(scope:ReplicaScope,active:()=>boolean)=>{
  if(!active()||!navigator.onLine||!sameOfflineIdentity(scope,readOfflineIdentity()))throw unavailable()
}
async function verified(scope:ReplicaScope,active:()=>boolean):Promise<void>{
  localGuard(scope,active)
  const identity=await currentJazzIdentity()
  localGuard(scope,active)
  if(!identity||identity.id!==scope.subjectId||identity.accountId!==scope.accountId)throw unavailable()
}

/** Review only the current authenticated canonical version. Never use the downloaded snapshot. */
export async function reviewOfflineTextConflict(scope:ReplicaScope,entry:JazzNoteOutboxRecord,active:()=>boolean=()=>true):Promise<OfflineTextConflictReview>{
  const folder=isFolderGeometryDraft(entry),sheet=isSheetBodyDraft(entry)
  if(sheet&&!validSheetBodyDraft(entry)||folder&&!validFolderGeometryDraft(entry)||entry.state!=="conflict"||entry.mixedAfter!==undefined||entry.boardId!==scope.boardId||entry.accountId!==scope.accountId||
    (strictTextDraft(entry)?entry.subjectId!==scope.subjectId:entry.subjectId!==undefined&&entry.subjectId!==scope.subjectId)||
    !validConflictTextPatch(entry.patch)||isReviewedTextDraft(entry)&&!validReviewedTextDraft(entry))throw unavailable()
  await verified(scope,active)
  const {engine}=await getLocalStores()
  localGuard(scope,active)
  const outbox=new JazzNoteOutbox(engine)
  const rows=sheet?[await outbox.readSheetConflict(scope,entry)]:(await outbox.list(scope)).filter(row=>row.entityId===entry.entityId)
  localGuard(scope,active)
  if(rows.length!==1||!sameTextConflict(rows[0],entry))throw unavailable()
  const board=await loadJazzCanvas(scope.boardId,scope.accountId)
  await verified(scope,active)
  if(board.board_id!==scope.boardId||board.public_read===true||!(board.role==="owner"||board.role==="member"))throw unavailable()
  const matches=board.entities.filter(row=>row.id===entry.entityId),row=matches[0]
  if(matches.length!==1||!row||row.boardId!==scope.boardId||row.payload.id!==entry.entityId||
    row.payload.graphUid!==scope.boardId||row.payload.version!==row.version||row.version<entry.expectedVersion||
    typeof row.updatedBy!=="string"||!row.updatedBy||!Number.isSafeInteger(row.version)||row.version>=Number.MAX_SAFE_INTEGER||
    (sheet?row.kind!=="node"||row.payload.type!=="note"||(row.payload.style as {type?:unknown}|undefined)?.type!=="sheet":!eligibleOfflineTitle(row)))throw unavailable()
  const title=readOfflineNoteTitle(row.payload),body=readOfflineNoteBody(row.payload)
  if(title===null||title.length>2000||body.length>16000)throw unavailable()
  const currentParent=folder?offlineGeometryParent(row,board):undefined
  if(folder&&(currentParent===undefined||!eligibleOfflinePosition(row,board)))throw unavailable()
  const path=sheet?offlineSheetAncestry(row,board):undefined
  const sheetParent=sheet?path?.[0]?.id??null:undefined
  if(sheet){await outbox.readSheetConflict(scope,entry);localGuard(scope,active)}
  const current={version:row.version,updatedBy:row.updatedBy,title,body,...(folder?{parentId:currentParent}:{}),...(sheet?{sheetParentId:sheetParent,...(path?.length===2?{sheetAncestry:path}:{})}:{})}
  const proposed={title:"label_markdown" in entry.patch?entry.patch.label_markdown:title,
    body:"content_markdown" in entry.patch?entry.patch.content_markdown:body}
  return {scope:{...scope},entry:structuredClone(entry),current,proposed,canApply:(proposed.title!==title||proposed.body!==body)&&(!folder||currentParent===entry.geometryParentId&&entry.geometryStale===true)&&
      (!sheet||entry.sheetStale===true&&row.version>entry.expectedVersion&&matchesOfflineSheetAncestry(row,board,entry.sheetParentId,entry.sheetAncestry)&&eligibleOfflineSheetMarkdown(row,board))}
}

/** An explicit decision replaces or clears one exact conflict, not a pending request.
 * Re-read canonical values before the local transaction. Subsequent server races
 * are handled by the existing expected-version patch and a new conflict review. */
export async function resolveOfflineTextConflict(scope:ReplicaScope,review:OfflineTextConflictReview,decision:"keep-current"|"apply-draft",
    active:()=>boolean=()=>true):Promise<JazzNoteOutboxRecord|null>{
  if(!sameScope(scope,review.scope)||decision!=="keep-current"&&decision!=="apply-draft")throw unavailable()
  const fresh=await reviewOfflineTextConflict(scope,review.entry,active)
  if(fresh.current.version!==review.current.version||fresh.current.title!==review.current.title||
    fresh.current.body!==review.current.body||fresh.current.updatedBy!==review.current.updatedBy||fresh.current.parentId!==review.current.parentId||fresh.current.sheetParentId!==review.current.sheetParentId||!sameOfflineSheetAncestry(fresh.current.sheetAncestry,review.current.sheetAncestry)||
    fresh.proposed.title!==review.proposed.title||fresh.proposed.body!==review.proposed.body||
    decision==="apply-draft"&&!fresh.canApply)throw unavailable()
  const {engine}=await getLocalStores()
  await verified(scope,active)
  return new JazzNoteOutbox(engine).resolveTextConflict(scope,fresh.entry,fresh.current.version,decision,
    decision==="apply-draft"?crypto.randomUUID():undefined,()=>localGuard(scope,active),fresh.current.sheetParentId,fresh.current.sheetAncestry)
}

/** Review the bounded sequence of ordinary title-bearing saves. The original single-entry path stays fail-closed. */
export type OfflineTextConflictChainReview={
  scope:ReplicaScope
  entries:TitleConflictChain
  current:ReviewedVersion
  firstProposed:TextValues
  proposed:TextValues
  patch:JazzConflictTextPatch
  canApply:boolean
}
function applyTextPatch(current:TextValues,patch:JazzConflictTextPatch):TextValues{
  return {title:"label_markdown" in patch?patch.label_markdown:current.title,
    body:"content_markdown" in patch?patch.content_markdown:current.body}
}
export async function reviewOfflineTextConflictChain(scope:ReplicaScope,entries:readonly JazzNoteOutboxRecord[],
  active:()=>boolean=()=>true):Promise<OfflineTextConflictChainReview>{
  await verified(scope,active)
  const {engine}=await getLocalStores(),outbox=new JazzNoteOutbox(engine)
  localGuard(scope,active)
  const saved=await outbox.readTextConflictChain(scope,entries)
  localGuard(scope,active)
  const first=saved[0],board=await loadJazzCanvas(scope.boardId,scope.accountId)
  await verified(scope,active)
  if(board.board_id!==scope.boardId||board.public_read===true||!(board.role==="owner"||board.role==="member"))throw unavailable()
  const matches=board.entities.filter(row=>row.id===first.entityId),row=matches[0]
  if(matches.length!==1||!row||row.boardId!==scope.boardId||row.payload.id!==first.entityId||
    row.payload.graphUid!==scope.boardId||row.payload.version!==row.version||row.version<first.expectedVersion||
    typeof row.updatedBy!=="string"||!row.updatedBy||!eligibleOfflineTitle(row))throw unavailable()
  const title=readOfflineNoteTitle(row.payload),body=readOfflineNoteBody(row.payload)
  if(title===null||body.length>16000)throw unavailable()
  const exact=await outbox.readTextConflictChain(scope,saved)
  localGuard(scope,active)
  const current={version:row.version,updatedBy:row.updatedBy,title,body}
  // Shape was checked atomically by readTextConflictChain. Only fields that
  // a saved edit explicitly contained are included in the replacement.
  if(!validConflictTextPatch(exact[0].patch)||!validConflictTextPatch(exact[1].patch))throw unavailable()
  const firstProposed=applyTextPatch(current,exact[0].patch)
  const patch=composeTitleConflictChain(scope,exact)
  // The composed union represents the ordered last value of each saved field.
  const proposed=applyTextPatch(current,patch)
  return {scope:{...scope},entries:structuredClone(exact),current,firstProposed,proposed,patch,
    canApply:proposed.title!==title||proposed.body!==body}
}
export async function resolveOfflineTextConflictChain(scope:ReplicaScope,review:OfflineTextConflictChainReview,
  decision:"keep-current"|"apply-draft",active:()=>boolean=()=>true):Promise<JazzNoteOutboxRecord|null>{
  if(!sameScope(scope,review.scope)||decision!=="keep-current"&&decision!=="apply-draft")throw unavailable()
  const fresh=await reviewOfflineTextConflictChain(scope,review.entries,active)
  if(JSON.stringify(fresh.current)!==JSON.stringify(review.current)||
    JSON.stringify(fresh.firstProposed)!==JSON.stringify(review.firstProposed)||
    JSON.stringify(fresh.proposed)!==JSON.stringify(review.proposed)||
    JSON.stringify(fresh.patch)!==JSON.stringify(review.patch)||
    decision==="apply-draft"&&!fresh.canApply)throw unavailable()
  const {engine}=await getLocalStores()
  await verified(scope,active)
  return new JazzNoteOutbox(engine).resolveTextConflictChain(scope,fresh.entries,fresh.current.version,decision,
    decision==="apply-draft"?crypto.randomUUID():undefined,()=>localGuard(scope,active))
}

type GeometryValues={kind:"position";x:number;y:number}|{kind:"size";width:number;height:number}
export type OfflineGeometryConflictReview={
  scope:ReplicaScope
  entry:JazzNoteOutboxRecord
  current:GeometryValues&{version:number;updatedBy:string;parentId?:string|null}
  proposed:GeometryValues
  canApply:boolean
}

/** Review standalone geometry only against the authenticated current board.
 * Folder-relative drafts may be discarded, but not applied in a different coordinate space. */
export async function reviewOfflineGeometryConflict(scope:ReplicaScope,entry:JazzNoteOutboxRecord,active:()=>boolean=()=>true):Promise<OfflineGeometryConflictReview>{
  const folder=isFolderGeometryDraft(entry)
  if(isSheetBodyDraft(entry)||folder&&!validFolderGeometryDraft(entry)||entry.state!=="conflict"||entry.mixedAfter!==undefined||entry.boardId!==scope.boardId||entry.accountId!==scope.accountId||
    (folder||isReviewedDraft(entry)?entry.subjectId!==scope.subjectId:entry.subjectId!==undefined&&entry.subjectId!==scope.subjectId)||
    !validConflictGeometryPatch(entry.patch)||isReviewedDraft(entry)&&!validReviewedDraft(entry))throw unavailable()
  await verified(scope,active)
  const {engine}=await getLocalStores()
  localGuard(scope,active)
  const rows=(await new JazzNoteOutbox(engine).list(scope)).filter(row=>row.entityId===entry.entityId)
  localGuard(scope,active)
  if(rows.length!==1||!sameGeometryConflict(rows[0],entry))throw unavailable()
  const board=await loadJazzCanvas(scope.boardId,scope.accountId)
  await verified(scope,active)
  if(board.board_id!==scope.boardId||board.public_read===true||!(board.role==="owner"||board.role==="member"))throw unavailable()
  const matches=board.entities.filter(row=>row.id===entry.entityId),row=matches[0]
  if(matches.length!==1||!row||row.boardId!==scope.boardId||row.payload.id!==entry.entityId||
    row.payload.graphUid!==scope.boardId||row.payload.version!==row.version||row.version<entry.expectedVersion||
    typeof row.updatedBy!=="string"||!row.updatedBy)throw unavailable()
  const currentParent=offlineGeometryParent(row,folder?board:undefined)
  if(currentParent===undefined)throw unavailable()
  let current:GeometryValues,proposed:GeometryValues
  if("position" in entry.patch){
    const value=readOfflineNotePosition(row.payload)
    if(!eligibleOfflinePosition(row,folder?board:undefined)||!value)throw unavailable()
    current={kind:"position",...value};proposed={kind:"position",...entry.patch.position}
  }else{
    const value=readOfflineNoteSize(row.payload)
    if(!eligibleOfflineSize(row,folder?board:undefined)||!value||
      entry.patch.size.width<Math.max(1,Number(row.payload.minWidth??1))||
      entry.patch.size.height<Math.max(1,Number(row.payload.minHeight??1)))throw unavailable()
    current={kind:"size",...value};proposed={kind:"size",...entry.patch.size}
  }
  const canApply=current.kind==="position"&&proposed.kind==="position"
    ?current.x!==proposed.x||current.y!==proposed.y
    :current.kind==="size"&&proposed.kind==="size"&&(current.width!==proposed.width||current.height!==proposed.height)
  return {scope:{...scope},entry:structuredClone(entry),current:{...current,version:row.version,updatedBy:row.updatedBy,...(folder?{parentId:currentParent}:{})},proposed,
    canApply:canApply&&(!folder||currentParent===entry.geometryParentId&&entry.geometryStale===true)}
}

export async function resolveOfflineGeometryConflict(scope:ReplicaScope,review:OfflineGeometryConflictReview,decision:"keep-current"|"apply-draft",
    active:()=>boolean=()=>true):Promise<JazzNoteOutboxRecord|null>{
  if(!sameScope(scope,review.scope)||decision!=="keep-current"&&decision!=="apply-draft")throw unavailable()
  const fresh=await reviewOfflineGeometryConflict(scope,review.entry,active)
  if(JSON.stringify(fresh.current)!==JSON.stringify(review.current)||
    JSON.stringify(fresh.proposed)!==JSON.stringify(review.proposed)||
    decision==="apply-draft"&&(!review.canApply||!fresh.canApply))throw unavailable()
  const {engine}=await getLocalStores()
  await verified(scope,active)
  return new JazzNoteOutbox(engine).resolveGeometryConflict(scope,fresh.entry,fresh.current.version,decision,
    decision==="apply-draft"?crypto.randomUUID():undefined,()=>localGuard(scope,active))
}


/** Review only the unacknowledged mixed pair or its remaining suffix.
 * Current Jazz values are read after role/identity verification; a committed
 * predecessor is never reconstructed or silently reapplied. */
type MixedValues=TextValues&{position?:{x:number;y:number};size?:{width:number;height:number}}
export type OfflineMixedConflictReview={
  scope:ReplicaScope
  entries:JazzNoteOutboxRecord[]
  current:MixedValues&{version:number;updatedBy:string;parentId?:string|null}
  proposed:MixedValues
  canApply:boolean
}
export async function reviewOfflineMixedConflict(scope:ReplicaScope,entries:readonly JazzNoteOutboxRecord[],
  active:()=>boolean=()=>true):Promise<OfflineMixedConflictReview>{
  await verified(scope,active)
  const {engine}=await getLocalStores(),outbox=new JazzNoteOutbox(engine)
  localGuard(scope,active)
  const saved=await outbox.readMixedConflict(scope,entries)
  localGuard(scope,active)
  const first=saved[0],board=await loadJazzCanvas(scope.boardId,scope.accountId)
  const folder=isFolderGeometryDraft(first)
  await verified(scope,active)
  if(board.board_id!==scope.boardId||board.public_read===true||!(board.role==="owner"||board.role==="member"))throw unavailable()
  const matches=board.entities.filter(row=>row.id===first.entityId),row=matches[0]
  if(matches.length!==1||!row||row.boardId!==scope.boardId||row.payload.id!==first.entityId||
    row.payload.graphUid!==scope.boardId||row.payload.version!==row.version||row.version<first.expectedVersion||
    typeof row.updatedBy!=="string"||!row.updatedBy||!folder&&!eligibleOfflineTitle(row)||!eligibleOfflinePosition(row,folder?board:undefined))throw unavailable()
  const currentParent=folder?offlineGeometryParent(row,board):undefined
  if(folder&&currentParent===undefined)throw unavailable()
  const title=readOfflineNoteTitle(row.payload),body=readOfflineNoteBody(row.payload),position=readOfflineNotePosition(row.payload),size=readOfflineNoteSize(row.payload)
  const hasMove=saved.some(entry=>"position" in entry.patch),hasText=saved.some(entry=>validConflictTextPatch(entry.patch))
  // mixedSize on a surviving folder body records its committed predecessor,
  // not a pending resize. Parent fencing still applies to that body suffix.
  // Show exactly the pending fields of a folder pair/triple/suffix. In particular,
  // a body-only suffix must not suggest reapplying its acknowledged move.
  // Keep the older root pair/triple review context unchanged.
  const triple=saved.some(entry=>entry.mixedThird===true)
  const resize=saved.some(entry=>"size" in entry.patch)||!folder&&!triple&&!hasMove&&saved.some(entry=>entry.mixedSize===true)
  const move=hasMove||!folder&&!triple&&!resize
  if((!folder||hasText)&&(title===null||body.length>16000||!eligibleOfflineTitle(row))||!position||
    resize&&(!size||!eligibleOfflineSize(row,folder?board:undefined)))throw unavailable()
  const exact=await outbox.readMixedConflict(scope,saved)
  localGuard(scope,active)
  const values:MixedValues={title:title??"",body,...(move?{position}:{}),...(resize?{size:size!}:{})}
  const current={version:row.version,updatedBy:row.updatedBy,...values,...(folder?{parentId:currentParent}:{})}
  let proposed:MixedValues=structuredClone(values)
  for(const entry of exact){
    if("position" in entry.patch&&move)proposed={...proposed,position:{...entry.patch.position}}
    else if("size" in entry.patch&&resize){
      if(entry.patch.size.width<Math.max(1,Number(row.payload.minWidth??1))||entry.patch.size.height<Math.max(1,Number(row.payload.minHeight??1)))throw unavailable()
      proposed={...proposed,size:{...entry.patch.size}}
    }
    else if(validConflictTextPatch(entry.patch))proposed={...proposed,...applyTextPatch(proposed,entry.patch)}
    else throw unavailable()
  }
  return {scope:{...scope},entries:structuredClone(exact),current,proposed,
    canApply:canReplaceMixedConflict(scope,exact,row.version)&&(!folder||currentParent===first.geometryParentId)}
}
/** Re-read canonical values and the exact durable suffix before either
 * decision. Apply creates only known-uncommitted immutable replacements;
 * subsequent races are handled by ordinary CAS and receipt replay. */
export async function resolveOfflineMixedConflict(scope:ReplicaScope,review:OfflineMixedConflictReview,
  decision:"keep-current"|"apply-draft",active:()=>boolean=()=>true):Promise<JazzNoteOutboxRecord[]|null>{
  if(!sameScope(scope,review.scope)||decision!=="keep-current"&&decision!=="apply-draft")throw unavailable()
  const fresh=await reviewOfflineMixedConflict(scope,review.entries,active)
  if(JSON.stringify(fresh.current)!==JSON.stringify(review.current)||
    JSON.stringify(fresh.proposed)!==JSON.stringify(review.proposed)||
    decision==="apply-draft"&&(!review.canApply||!fresh.canApply))throw unavailable()
  const {engine}=await getLocalStores()
  await verified(scope,active)
  return new JazzNoteOutbox(engine).resolveMixedConflict(scope,fresh.entries,fresh.current.version,decision,
    decision==="apply-draft"?fresh.entries.map(()=>crypto.randomUUID()):[],()=>localGuard(scope,active))
}
