import { getLocalStores } from "@/features/local-stores"
import type { JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { loadJazzCanvas } from "./jazz-canvas-api"
import { JazzNoteOutbox,sameTextConflict,strictTextDraft,validConflictTextPatch,isReviewedTextDraft,validReviewedTextDraft } from "./jazz-note-outbox"
import { readOfflineIdentity,sameOfflineIdentity } from "./jazz-offline-identity"
import { eligibleOfflineTitle,readOfflineNoteTitle,readOfflineNoteBody } from "./jazz-offline-markdown"
import type { ReplicaScope } from "./jazz-offline-replica"

type TextValues={title:string;body:string}
type ReviewedVersion=TextValues&{version:number;updatedBy:string}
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
  if(entry.state!=="conflict"||entry.boardId!==scope.boardId||entry.accountId!==scope.accountId||
    (strictTextDraft(entry)?entry.subjectId!==scope.subjectId:entry.subjectId!==undefined&&entry.subjectId!==scope.subjectId)||
    !validConflictTextPatch(entry.patch)||isReviewedTextDraft(entry)&&!validReviewedTextDraft(entry))throw unavailable()
  await verified(scope,active)
  const {engine}=await getLocalStores()
  localGuard(scope,active)
  const rows=(await new JazzNoteOutbox(engine).list(scope)).filter(row=>row.entityId===entry.entityId)
  localGuard(scope,active)
  if(rows.length!==1||!sameTextConflict(rows[0],entry))throw unavailable()
  const board=await loadJazzCanvas(scope.boardId,scope.accountId)
  await verified(scope,active)
  if(board.board_id!==scope.boardId||board.public_read===true||!(board.role==="owner"||board.role==="member"))throw unavailable()
  const matches=board.entities.filter(row=>row.id===entry.entityId),row=matches[0]
  if(matches.length!==1||!row||row.boardId!==scope.boardId||row.payload.id!==entry.entityId||
    row.payload.graphUid!==scope.boardId||row.payload.version!==row.version||row.version<entry.expectedVersion||
    typeof row.updatedBy!=="string"||!row.updatedBy||!eligibleOfflineTitle(row))throw unavailable()
  const title=readOfflineNoteTitle(row.payload),body=readOfflineNoteBody(row.payload)
  if(title===null||body.length>16000)throw unavailable()
  const current={version:row.version,updatedBy:row.updatedBy,title,body}
  const proposed={title:"label_markdown" in entry.patch?entry.patch.label_markdown:title,
    body:"content_markdown" in entry.patch?entry.patch.content_markdown:body}
  return {scope:{...scope},entry:structuredClone(entry),current,proposed,canApply:proposed.title!==title||proposed.body!==body}
}

/** An explicit decision replaces or clears one exact conflict, not a pending request.
 * Re-read canonical values before the local transaction. Subsequent server races
 * are handled by the existing expected-version patch and a new conflict review. */
export async function resolveOfflineTextConflict(scope:ReplicaScope,review:OfflineTextConflictReview,decision:"keep-current"|"apply-draft",
    active:()=>boolean=()=>true):Promise<JazzNoteOutboxRecord|null>{
  if(!sameScope(scope,review.scope)||decision!=="keep-current"&&decision!=="apply-draft")throw unavailable()
  const fresh=await reviewOfflineTextConflict(scope,review.entry,active)
  if(fresh.current.version!==review.current.version||fresh.current.title!==review.current.title||
    fresh.current.body!==review.current.body||fresh.current.updatedBy!==review.current.updatedBy||
    fresh.proposed.title!==review.proposed.title||fresh.proposed.body!==review.proposed.body||
    decision==="apply-draft"&&!fresh.canApply)throw unavailable()
  const {engine}=await getLocalStores()
  await verified(scope,active)
  return new JazzNoteOutbox(engine).resolveTextConflict(scope,fresh.entry,fresh.current.version,decision,
    decision==="apply-draft"?crypto.randomUUID():undefined,()=>localGuard(scope,active))
}
