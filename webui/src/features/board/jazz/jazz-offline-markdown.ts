import { getLocalStores } from "@/features/local-stores"
import type { JazzBoardReplicaRecord, JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError, loadJazzCanvas, patchJazzCanvasMarkdown, type JazzCanvasRecord } from "./jazz-canvas-api"
import { readOfflineIdentity, sameOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReplica, type ReplicaScope } from "./jazz-offline-replica"
import { JazzNoteOutbox } from "./jazz-note-outbox"

// This increment deliberately excludes applets, documents, image-bearing notes,
// nested sheet pages, executable artifacts, and geometry/metadata edits.
const markdownTypes = new Set(["rectangle","ellipse","diamond","sheet","text","layered-rectangle","thought-cloud","capsule","layered-diamond","soft-diamond","layered-circle","tag"])
const assetRef = /(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i
const bound = (scope:ReplicaScope) => sameOfflineIdentity(scope,readOfflineIdentity())
const scopeKey = (scope:ReplicaScope) => JSON.stringify([scope.subjectId,scope.accountId,scope.boardId])
const validScope = (record:JazzBoardReplicaRecord,scope:ReplicaScope) => record.id===scopeKey(scope)&&
  record.subjectId===scope.subjectId&&record.accountId===scope.accountId&&record.boardId===scope.boardId&&record.snapshot.board_id===scope.boardId
const editableRole = (role:unknown) => role==="owner"||role==="member"
const empty = () => ({entries:[] as JazzNoteOutboxRecord[],synced:false})
const running = new Map<string,Promise<{entries:JazzNoteOutboxRecord[];synced:boolean}>>()

async function verifiedOnline(scope:ReplicaScope):Promise<boolean>{
  if(!navigator.onLine||!bound(scope))return false
  try{
    const identity=await currentJazzIdentity()
    return navigator.onLine&&!!identity&&identity.id===scope.subjectId&&identity.accountId===scope.accountId&&bound(scope)
  }catch{return false}
}

export function eligibleOfflineMarkdown(row:JazzCanvasRecord):boolean {
  const p=row.payload,style=p.style,content=p.content
  return row.kind==="node"&&p.type==="note"&&!Object.hasOwn(p,"sheetParentId")&&
    Number.isSafeInteger(row.version)&&row.version>0&&row.version<Number.MAX_SAFE_INTEGER&&
    !!style&&typeof style==="object"&&!Array.isArray(style)&&markdownTypes.has(String((style as Record<string,unknown>).type))&&
    !assetRef.test(JSON.stringify(p))&&
    (content===undefined||!!content&&typeof content==="object"&&!Array.isArray(content)&&
      (typeof (content as Record<string,unknown>).markdown==="string"||Object.keys(content).length===0))
}

export async function listOfflineMarkdown(scope:ReplicaScope):Promise<JazzNoteOutboxRecord[]> {
  if(!bound(scope))return []
  const {engine}=await getLocalStores()
  if(!bound(scope))return []
  const entries=await new JazzNoteOutbox(engine).list(scope)
  return bound(scope)?entries:[]
}

export async function saveOfflineMarkdown(record:JazzBoardReplicaRecord,scope:ReplicaScope,entityId:string,markdown:string):Promise<JazzNoteOutboxRecord>{
  // No network access at save time. The saved role is a historical permission
  // hint, not an online authorization. Jazz checks the actual role at replay.
  const check=()=>{
    if(navigator.onLine||!bound(scope))throw new Error("Offline identity or network state changed")
  }
  check()
  if(!validScope(record,scope)||!editableRole(record.snapshot.role)||typeof markdown!=="string"||
    markdown.length>16000||assetRef.test(markdown))throw new Error("Offline Markdown draft is not eligible")
  const {engine}=await getLocalStores()
  check()
  const saved=await new JazzOfflineReplica(engine).read(scope)
  check()
  if(!saved||!editableRole(saved.snapshot.role)||saved.downloadedAt!==record.downloadedAt)
    throw new Error("Offline copy changed; reopen the note")
  const entity=saved.snapshot.entities.find(candidate=>candidate.id===entityId)
  const displayed=record.snapshot.entities.find(candidate=>candidate.id===entityId)
  if(!entity||!displayed||entity.version!==displayed.version||!eligibleOfflineMarkdown(entity)||
    markdown===((entity.payload.content as {markdown?:unknown}|undefined)?.markdown??""))
    throw new Error("Offline Markdown draft is not eligible")
  return new JazzNoteOutbox(engine).enqueue({accountId:scope.accountId,boardId:scope.boardId,entityId,
    baseVersion:entity.version,requestId:crypto.randomUUID(),patch:{content_markdown:markdown},requireEmpty:true,beforeCommit:check})
}

export async function replayOfflineMarkdown(scope:ReplicaScope):Promise<{entries:JazzNoteOutboxRecord[];synced:boolean}>{
  if(!navigator.onLine||!bound(scope))return empty()
  const key=scopeKey(scope),existing=running.get(key)
  if(existing)return existing
  const run=()=>replay(scope)
  const task=(navigator.locks?navigator.locks.request("dim0-offline-markdown:"+key,{mode:"exclusive"},run):run()).finally(()=>running.delete(key))
  running.set(key,task)
  return task
}

async function replay(scope:ReplicaScope):Promise<{entries:JazzNoteOutboxRecord[];synced:boolean}>{
  if(!await verifiedOnline(scope))return empty()
  const {engine}=await getLocalStores(),outbox=new JazzNoteOutbox(engine)
  if(!bound(scope)||!navigator.onLine)return empty()
  const entries=await outbox.list(scope)
  const result=async(synced=false)=>({entries:await listOfflineMarkdown(scope),synced:bound(scope)&&synced})
  const pending=entries.filter(entry=>entry.state==="pending")
  if(!pending.length)return result()
  let board
  const deny=async()=>{
    if(!await verifiedOnline(scope))return empty()
    for(const entry of pending){
      if(!bound(scope)||!navigator.onLine)return empty()
      await outbox.markConflict(entry)
    }
    return result()
  }
  try{board=await loadJazzCanvas(scope.boardId)}
  catch(error){
    if(error instanceof JazzCanvasApiError&&[403,404].includes(error.status))return deny()
    return result()
  }
  if(!await verifiedOnline(scope)||board.board_id!==scope.boardId)return empty()
  if(board.role==="viewer")return deny()
  if(!editableRole(board.role))return result()
  const blocked=new Set<string>()
  let synced=false
  for(const entry of entries){
    if(entry.state==="conflict"){blocked.add(entry.entityId);continue}
    if(blocked.has(entry.entityId))continue
    if(!await verifiedOnline(scope))break
    // Avoid replaying an entry already settled in another tab. Never change its
    // expectedVersion merely because the live snapshot is newer: the receipt
    // might already have committed and been lost.
    const liveEntries=await outbox.list(scope)
    const head=liveEntries.find(candidate=>candidate.entityId===entry.entityId)
    if(!head)continue
    if(head.id!==entry.id||head.state!=="pending"){blocked.add(entry.entityId);continue}
    if(!bound(scope)||!navigator.onLine)break
    try{
      const receipt=await patchJazzCanvasMarkdown(scope.boardId,entry.entityId,entry.expectedVersion,entry.requestId,entry.patch)
      if(!bound(scope))break
      if(receipt.boardId!==scope.boardId||receipt.kind!=="node"||
        (receipt.payload.content as {markdown?:unknown}|undefined)?.markdown!==entry.patch.content_markdown)
        throw new Error("Jazz receipt body or scope mismatch")
      await outbox.acknowledge(entry,receipt)
      synced=true
    }catch(error){
      if(!bound(scope))break
      if(error instanceof JazzCanvasApiError&&[403,404,409].includes(error.status)){
        if(!await verifiedOnline(scope))break
        await outbox.markConflict(entry);blocked.add(entry.entityId);continue
      }
      // A transport/identity error or unknown outcome retains the exact request.
      break
    }
  }
  return result(synced)
}
