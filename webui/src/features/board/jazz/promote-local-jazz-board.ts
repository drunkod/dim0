import { getLocalStores } from "@/features/local-stores"
import { isTauri } from "@/platform"
import { BoardPersistence } from "../persist/local/board-persistence"
import { withExclusiveLocalBoardWriter } from "../persist/local/local-writer-fence"
import { currentJazzIdentity, type JazzIdentity } from "./jazz-auth-client"
import { adoptionCommandImages, assertAdoptionSnapshotSize, jazzAdoptionPayload, serializeCapturedImages, validateProtectedAdoptionTail, reconcileCapturedJazzBoardTail, type AdoptionImage, type JazzAdoptionCommand,
  type JazzAdoptionReceipt, type JazzAdoptionReconcileJournal, type JazzAdoptionReconcileCommand } from "./jazz-board-adoption"
import type { AdoptionDocument } from "../persist/local/adoption-documents"
import {stableAdoptionTranscript,adoptionTranscriptVerification,type AdoptionTranscriptCapture} from "../persist/local/adoption-transcript"
import { loadJazzCanvas } from "./jazz-canvas-api"
import {assertFrozenDirectFolderImageCapture,isDirectFolderImageCapture,folderNestedAdoptionTailIds,isFolderDocumentCapture,hasSheetSubpageCapture,sheetSubpageAdoptionTailIds,hasLinkedAdoptionCapture,linkedAdoptionWithFrozenImagesTailIds} from "../../../../../integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail"

type Entry = JazzAdoptionReconcileCommand["previous"][number]
type PromotionJournal = {
  initial: JazzAdoptionCommand
  acknowledgedSeq: number
  baseline: Entry[]
  pending?: JazzAdoptionReconcileJournal
}
type SyncMeta = { boardId:string; syncedSeq:number; jazzAdoption?:PromotionJournal }
const ordinaryNote = ({kind,payload:p}:JazzAdoptionCommand["entities"][number]) => {
  const style=p.style
  return kind==="node" && p.type==="note" && p.parentId==null && !Object.hasOwn(p,"sheetParentId") &&
    !!style && typeof style==="object" && !Array.isArray(style) &&
    ["rectangle","ellipse","diamond","text","sticky","note","sheet"].includes(String((style as Record<string,unknown>).type)) &&
    !(Array.isArray((style as Record<string,unknown>).groupIds)&&(style as {groupIds:unknown[]}).groupIds.length) &&
    !/(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(JSON.stringify(p))
}
const canonical = (value:unknown):unknown => Array.isArray(value)?value.map(canonical):
  value!==null&&typeof value==="object"?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])):value
const stable = (value:unknown) => JSON.stringify(canonical(value))
const normalize = (rows:Entry[]) => rows.slice().sort((a,b)=>String(a.payload.id).localeCompare(String(b.payload.id)))
export async function adoptionSnapshotHash(rows:Entry[]):Promise<string>{
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(stable(normalize(rows))))
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("")
}
export function expectedAdoptionTail(previous:Entry[],desired:JazzAdoptionCommand["entities"]):Entry[]{
  const byId=new Map(previous.map(row=>[String(row.payload.id),row]))
  const ids=new Set(desired.map(row=>String(row.payload.id)))
  if(ids.size!==desired.length||previous.some(row=>!ids.has(String(row.payload.id))))throw new Error("Deleted local notes cannot be reconciled yet. Your board is still local.")
  return desired.map(row=>{
    const old=byId.get(String(row.payload.id))
    const payload={...row.payload,version:old?.version??1}
    const version=old?old.version+(stable(old.payload)===stable(payload)?0:1):1
    return {kind:row.kind,version,payload:{...payload,version}}
  })
}
async function assertAccount(identity:JazzIdentity){
  const current=await currentJazzIdentity()
  if(!current||current.id!==identity.id||current.accountId!==identity.accountId)throw new Error("Account changed during adoption. Sign in to the original account to retry.")
}
async function post<T>(path:string,command:unknown,headers:Record<string,string>={}):Promise<T>{
  const response=await fetch("/patchboard-private/api/boards/adopt"+path,{method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"content-type":"application/json",...headers},body:JSON.stringify(command)})
  if(!response.ok){
    if(response.status===402)throw new Error("Synced-board limit reached. Your local board and pending sync are retained.")
    if(response.status===403||response.status===409)
      throw new Error("The server rejected this pending sync (HTTP "+response.status+"). Your local board and journal are retained; do not delete or rename it. Check account access or board status before resuming.")
    throw new Error("Sync not confirmed (HTTP "+response.status+"). Your local data and pending request are retained. Resume sync with the same account.")
  }
  return response.json() as Promise<T>
}
/** Admit a captured canvas only after its complete graph and sidecars agree. */
export function captureEntities(content:Awaited<ReturnType<BoardPersistence["capture"]>>["content"],id:string,documents:AdoptionDocument[]=[],images:readonly AdoptionImage[]=[],legacyImage=false,transcript?:AdoptionTranscriptCapture){
  const entities=jazzAdoptionPayload(content,id,documents,images)
  const imageIds=new Set(images.map(image=>image.entityId))
  if(hasLinkedAdoptionCapture(entities)){
    if(documents.length)throw new Error("Linked promotion cannot contain document sidecars. Your board is still local.")
    linkedAdoptionWithFrozenImagesTailIds(entities,entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}})),entities,id,images)
  }else if(hasSheetSubpageCapture(entities)){
    if(documents.length||images.length)throw new Error("Sheet subpage promotion must be asset-free. Your board is still local.")
    sheetSubpageAdoptionTailIds(entities,entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}})),entities,id)
  }else if(isDirectFolderImageCapture(entities,id,images)){
    if(documents.length||legacyImage)throw new Error("Direct folder images require one or two distinct image sidecars and no documents.")
    assertFrozenDirectFolderImageCapture(entities,entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}})),entities,id,images)
  }else if(!isFolderDocumentCapture(entities,documents)&&entities.some(entry=>!ordinaryNote(entry)&&!(entry.kind==="node"&&entry.payload.type==="document"&&documents.some(doc=>doc.id===entry.payload.id))&&!(entry.kind==="node"&&entry.payload.type==="note"&&imageIds.has(String(entry.payload.id))))){
    if(documents.length||images.length)throw new Error("Only ordinary root notes can be synced in this version. Your board is still local.")
    // Validation is the admission result, not a nonempty writable-child list.
    // An immutable empty folder is valid and must keep its own identity.
    folderNestedAdoptionTailIds(entities,entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}})),entities,true)
  }
  assertAdoptionSnapshotSize(entities,documents,images,legacyImage,transcript)
  return entities
}
export const canPromoteLocalJazzBoard=()=>!isTauri()&&typeof navigator!=="undefined"&&!!navigator.locks&&!!globalThis.crypto?.subtle

/** Two independent locks: one serializes promotion attempts; the second fences
 * active local canvas writers only during final reconciliation and registry CAS.
 * The initial snapshot is atomic but not a freeze, so another tab can keep saving.
 */
export async function promoteLocalJazzBoard(boardId:string,identity:JazzIdentity){
  if(!canPromoteLocalJazzBoard())throw new Error("Safe sync is unavailable in this browser.")
  return navigator.locks.request("dim0-jazz-adoption:"+boardId,{mode:"exclusive",ifAvailable:true},async promotion=>{
    if(!promotion)throw new Error("Another sync attempt is in progress.")
    await assertAccount(identity)
    const stores=await getLocalStores(),persistence=new BoardPersistence(boardId,{engine:stores.engine})
    try{
    const meta=await stores.boards.getBoard(boardId)
    if(!meta||meta.kind!=="local-only")throw new Error("Local board unavailable.")
    const read=()=>stores.engine.get<SyncMeta>("sync_meta",boardId)
    const save=async (journal:PromotionJournal)=>{
      await stores.engine.tx(["boards","sync_meta"],async tx=>{
        const current=await tx.get<typeof meta>("boards",boardId)
        if(!current||current.kind!=="local-only"||current.title!==journal.initial.title)throw new Error("Local board metadata changed. Your board is still local.")
        const old=await tx.get<SyncMeta>("sync_meta",boardId)
        await tx.put<SyncMeta>("sync_meta",{...old,boardId,syncedSeq:old?.syncedSeq??0,jazzAdoption:structuredClone(journal)})
      })
    }
    let journal=(await read())?.jazzAdoption
    if(!journal){
      const capture=await persistence.captureForAdoption(),images=await serializeCapturedImages(capture.content,boardId),entities=captureEntities(capture.content,boardId,capture.documents,images,false,capture.transcript)
      const initial:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title.trim(),requestId:crypto.randomUUID(),capturedSeq:capture.seq,entities,...(capture.documents.length?{documents:capture.documents}:{}),...(images.length?{images}:{}),...(capture.transcript?{transcript:capture.transcript}:{})}
      journal={initial,acknowledgedSeq:capture.seq,baseline:entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))}
      await save(journal)
    }
    if(journal.initial.boardId!==boardId||journal.initial.actorId!==identity.accountId||journal.initial.title!==meta.title)
      throw new Error("The pending sync belongs to another account or title. Your board is still local.")
    const initialImages=adoptionCommandImages(journal.initial)
    // Select before validation: invalid sidecar order in a resumed journal must
    // not skip recapture and allow a stale POST, even with a pending tail.
    const directFolderImage = initialImages.length > 0 && !hasLinkedAdoptionCapture(journal.initial.entities) &&
      journal.initial.entities.some(row => row.payload.parentId != null)
    if(journal.initial.image!==undefined&&journal.initial.documents!==undefined)throw new Error("Legacy image adoption commands cannot contain documents")
    // Even the first POST can race a local edit during the account check.
    // Recheck the frozen folder (including Text) after that await and again
    // under the final writer fence; the registry CAS compares raw content.
    const recapture=async(active:PromotionJournal)=>{
      const capture=await persistence.captureForAdoption()
      const images=await serializeCapturedImages(capture.content,boardId)
      const desired=captureEntities(capture.content,boardId,capture.documents,images,active.initial.image!==undefined,capture.transcript)
      if(stableAdoptionTranscript(capture.transcript)!==stableAdoptionTranscript(active.initial.transcript))
        throw new Error("Local conversations changed during promotion. Your board stays local; the original transcript is retained.")
      if(stable(capture.documents)!==stable(active.initial.documents??[])||stable(images)!==stable(initialImages))
        throw new Error("Document or image-bearing board changed; your board stays local.")
      if(!active.pending||directFolderImage)validateProtectedAdoptionTail(active.initial,active.baseline,desired)
      return {capture,desired}
    }
    await assertAccount(identity)
    if(directFolderImage)await recapture(journal)
    const receipt=await post<JazzAdoptionReceipt>("",journal.initial)
    if(receipt.adopted!==true||receipt.boardId!==boardId||receipt.capturedSeq!==journal.initial.capturedSeq||
      receipt.entityCount!==journal.initial.entities.length)throw new Error("Unexpected adoption receipt.")
    await assertAccount(identity)
    // Only the final phase blocks new local writers. A currently open local
    // board must be closed before cutover, allowing its asynchronous flush to finish.
    return await withExclusiveLocalBoardWriter(boardId,async()=>{
      let held=true
      try{
        await assertAccount(identity)
        let active=journal
        if(!active)throw new Error("Missing adoption journal")
        const {capture,desired}=await recapture(active)
        // Replay an already frozen tail first, then reconcile any newer saved
        // changes. The journal's baseline advances only after its digest matches.
        for(let i=0;i<2&&(active.pending||capture.seq>active.acknowledgedSeq);i++){
          const base=active
          const outcome=await reconcileCapturedJazzBoardTail({
            boardId,actorId:identity.accountId,hasExclusiveWriterFence:()=>held,
            withWriterFence:async run=>run(),flushPersistence:()=>persistence.flush(),
            capture:async()=>capture,requestId:()=>crypto.randomUUID(),initial:base.initial,
            previousCapturedSeq:base.acknowledgedSeq,previous:base.baseline,
            loadReconcileJournal:async()=>active?.pending,
            saveReconcileJournal:async pending=>{active={...base,pending};await save(active)},
            sendReconcile:async command=>{await assertAccount(identity);return post("/reconcile",command)}
          })
          if(outcome.status!=="reconciled"){if(outcome.status==="failed")throw outcome.error;throw new Error("Local writer fence unavailable.")}
          const pending=active.pending
          if(!pending)throw new Error("Missing reconciliation command.")
          const baseline=expectedAdoptionTail(base.baseline,pending.command.entities)
          if(await adoptionSnapshotHash(baseline)!==outcome.receipt.snapshotHash)throw new Error("Reconciliation receipt does not match the canonical snapshot.")
          active={initial:base.initial,acknowledgedSeq:pending.command.capturedSeq,baseline}
          await save(active)
        }
        if(active.pending||active.acknowledgedSeq!==capture.seq)throw new Error("New local edits need another sync attempt.")
        validateProtectedAdoptionTail(active.initial,active.baseline,desired)
        if(stable(normalize(expectedAdoptionTail(active.baseline,desired)))!==stable(normalize(active.baseline)))
          throw new Error("Local content changed outside the acknowledged sequence.")
        // An immutable adoption receipt can be replayed after an independent
        // document edit. Compare exact canonical sidecars even without a tail;
        // never switch local authority merely because the old receipt matches.
        const sheetCapture=hasSheetSubpageCapture(active.initial.entities),linkedCapture=hasLinkedAdoptionCapture(active.initial.entities)
        const verifyCapture=active.initial.transcript||sheetCapture||linkedCapture||directFolderImage
        if(active.initial.documents?.length||verifyCapture){
          // A folder PDF tail has an authenticated canonical baseline different
          // from its initial receipt. Bind the read-only verifier to the exact
          // acknowledged sequence/hash; no-tail and existing root PDF wire
          // requests remain byte-for-byte unchanged.
          const tailHeaders:Record<string,string>=(sheetCapture||linkedCapture||directFolderImage||isFolderDocumentCapture(active.initial.entities,active.initial.documents??[]))&&active.acknowledgedSeq>active.initial.capturedSeq?
            {"x-adoption-captured-seq":String(active.acknowledgedSeq),"x-adoption-snapshot-hash":await adoptionSnapshotHash(active.baseline)}:{}
          const verified=await post<{boardId:string;verified:boolean;documentCount:number;threadId?:string;threadIds?:string[]}>(verifyCapture?"/verify-capture":"/verify-documents",active.initial,tailHeaders)
          const expected=adoptionTranscriptVerification(active.initial.transcript)
          if(verified.boardId!==boardId||verified.verified!==true||verified.documentCount!==(active.initial.documents?.length??0)||verified.threadId!==expected.threadId||
            stableAdoptionTranscript(verified.threadIds)!==stableAdoptionTranscript(expected.threadIds))
            throw new Error(directFolderImage?"The Jazz folder, image or Text note changed independently. Local data was not switched.":linkedCapture?"The Jazz linked board changed independently. Local data was not switched.":sheetCapture?"The Jazz Sheet hierarchy changed independently. Local data was not switched.":"The Jazz documents or conversation changed independently. Local data was not switched.")
          await assertAccount(identity)
        }
        const canonicalSnapshot=await loadJazzCanvas(boardId)
        const rows=canonicalSnapshot.entities.map(({kind,version,payload})=>({kind,version,payload}))
        if(canonicalSnapshot.board_id!==boardId||canonicalSnapshot.role!=="owner"||
          stable(normalize(rows))!==stable(normalize(active.baseline)))throw new Error("The Jazz board changed independently. Local data was not switched.")
        await assertAccount(identity)
        await stores.boards.markJazzAdopted(boardId, {
          actorId: identity.accountId,
          title: active.initial.title,
          expectedSeq: active.acknowledgedSeq,
          expectedContent: capture.content,
          expectedDocuments: capture.documents,
          expectedTranscript: active.initial.transcript,
        })
        return {boardId,capturedSeq:active.acknowledgedSeq}
      }finally{held=false}
    })
    }finally{persistence.close()}
  })
}
