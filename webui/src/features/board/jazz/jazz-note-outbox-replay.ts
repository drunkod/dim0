import type { JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { isSheetBodyDraft,validSheetBodyDraft,supportedJazzNotePatchShape,strictTextDraft,isReviewedDraft,isReviewedGeometryDraft,isBoundGeometryDraft,validBoundGeometryDraft,validBoundBodyDraft,validReviewedDraft,reviewedGeometryReceiptId,isFolderGeometryDraft,validFolderGeometryDraft,folderBodyReceiptIds } from "./jazz-note-outbox"
import { readOfflineIdentity,sameOfflineIdentity } from "./jazz-offline-identity"
import { eligibleOfflineSheetMarkdown,matchesOfflineSheetAncestry } from "./jazz-offline-sheet-page"
import { eligibleOfflinePosition,eligibleOfflineSize,eligibleOfflineTitle,offlineGeometryParent } from "./jazz-offline-markdown"
import { JazzCanvasApiError,loadJazzCanvas,formatJazzCanvasEntity, patchJazzCanvasMarkdown, type JazzCanvasPatchReceipt } from "./jazz-canvas-api"

/** Submit one immutable outbox entry through its matching Jazz operation. */
export async function submitJazzNoteOutboxEntry(entry: JazzNoteOutboxRecord): Promise<
  | { kind: "markdown"; record: JazzCanvasPatchReceipt; receipt: JazzCanvasPatchReceipt }
  | { kind: "strict-text"; record: JazzCanvasPatchReceipt; receipt: JazzCanvasPatchReceipt }
  | { kind: "position"; receipt: { receiptId: string; entities: { id: string; version: number; updatedBy: string }[]; replayed: boolean } }
  | { kind: "size"; receipt: { receiptId: string; entities: { id: string; version: number; updatedBy: string }[]; replayed: boolean } }
> {
  if (isSheetBodyDraft(entry)&&!validSheetBodyDraft(entry)||isFolderGeometryDraft(entry)&&!validFolderGeometryDraft(entry)||!supportedJazzNotePatchShape(entry.patch)||isReviewedDraft(entry)&&!validReviewedDraft(entry)||isBoundGeometryDraft(entry)&&!validBoundGeometryDraft(entry)||entry.boundBody!==undefined&&!validBoundBodyDraft(entry)) throw new Error("Invalid Jazz note patch")
  // The title-bearing branch also owns the atomic pair. Never dispatch it as
  // a legacy body-only draft, which has different identity/receipt semantics.
  if ("content_markdown" in entry.patch && !strictTextDraft(entry)) {
    const record = await patchJazzCanvasMarkdown(entry.boardId, entry.entityId, entry.expectedVersion,
      entry.requestId, entry.patch)
    return { kind: "markdown", record, receipt: record }
  }
  if (("label_markdown" in entry.patch || "content_markdown" in entry.patch) && strictTextDraft(entry)) {
    // A folder text successor can carry mixedSize from an acknowledged
    // resize. That marker is journal provenance, not a second geometry write.
    const folderText=isFolderGeometryDraft(entry),sheetText=isSheetBodyDraft(entry)
    const verify = async () => {
      const bound=()=>!(folderText||sheetText)||navigator.onLine&&sameOfflineIdentity({subjectId:entry.subjectId??"",accountId:entry.accountId},readOfflineIdentity())
      if(!bound())throw new Error("Jazz folder text identity or network changed")
      const identity = await currentJazzIdentity()
      if (!bound()||!entry.subjectId || identity?.id !== entry.subjectId || identity.accountId !== entry.accountId)
        throw new Error("Jazz title draft identity changed")
    }
    await verify()
    // Every strict text request, including the second ordered save, must
    // independently recheck the current role and identity. Do not compare
    // canonical version to expectedVersion here: lost-ack receipt replay
    // must use the exact original request even if the row has advanced.
    if(!navigator.onLine)throw new Error("Title draft is offline")
    const board=await loadJazzCanvas(entry.boardId,entry.accountId)
    await verify()
    if(!navigator.onLine)throw new Error("Title draft is offline")
    if(board.board_id!==entry.boardId||board.public_read===true||!(board.role==="owner"||board.role==="member"))
      throw new JazzCanvasApiError(403,"title draft replay")
    if(sheetText){
      const matches=board.entities.filter(row=>row.id===entry.entityId),row=matches[0]
      // A newer page with the same original relationship can have an
      // already committed receipt. Never rebase; a changed/missing Sheet
      // relationship is outside this standalone page draft.
      if(matches.length!==1||!row||!matchesOfflineSheetAncestry(row,board,entry.sheetParentId,entry.sheetAncestry)||
        row.version<entry.expectedVersion||row.version===entry.expectedVersion&&!eligibleOfflineSheetMarkdown(row,board))
        throw new JazzCanvasApiError(409,"offline Sheet relationship changed")
    }
    if(folderText){
      const matches=board.entities.filter(row=>row.id===entry.entityId),row=matches[0]
      if(matches.length>1)throw new Error("Jazz folder text scope mismatch")
      // A newer row may have already committed the original request. Preserve
      // receipt-first replay; at the exact base version validate original scope.
      if(row&&row.version===entry.expectedVersion&&
        (row.boardId!==entry.boardId||row.payload.id!==entry.entityId||row.payload.graphUid!==entry.boardId||
          row.payload.version!==row.version||offlineGeometryParent(row,board)!==entry.geometryParentId||
          !eligibleOfflineTitle(row)||!eligibleOfflinePosition(row,board)))
        throw new JazzCanvasApiError(409,"folder text changed")
    }
    const record = entry.sheetAncestryGuard===true
      ? await patchJazzCanvasMarkdown(entry.boardId,entry.entityId,entry.expectedVersion,entry.requestId,entry.patch,entry.accountId,entry.sheetAncestry!)
      : await patchJazzCanvasMarkdown(entry.boardId, entry.entityId, entry.expectedVersion, entry.requestId, entry.patch, entry.accountId)
    await verify()
    if (record.boardId !== entry.boardId || record.kind !== "node" || record.id !== entry.entityId ||
        record.version !== entry.expectedVersion + 1 || record.previousVersion !== entry.expectedVersion ||
        record.updatedBy !== entry.accountId || record.payload.id !== entry.entityId ||
        record.payload.graphUid !== entry.boardId || record.payload.version !== record.version ||
        ("label_markdown" in entry.patch && (record.payload.label as {markdown?:unknown}|undefined)?.markdown !== entry.patch.label_markdown) ||
        ("content_markdown" in entry.patch && (record.payload.content as {markdown?:unknown}|undefined)?.markdown !== entry.patch.content_markdown) ||
        typeof record.receiptId !== "string" || !record.receiptId || typeof record.eventId !== "string" || !record.eventId ||
        typeof record.replayed !== "boolean") throw new Error("Jazz title receipt does not match the journal entry")
    if(sheetText){
      const ids=await folderBodyReceiptIds(entry)
      await verify()
      if(record.receiptId!==ids.receiptId||record.eventId!==ids.eventId||record.payload.sheetParentId!==entry.sheetParentId||
        Object.hasOwn(record.payload,"parentId")||(record.payload.style as {type?:unknown}|undefined)?.type!=="sheet")
        throw new Error("Jazz Sheet receipt does not match the journal entry")
      if(entry.sheetAncestry!==undefined){
        const fresh=await loadJazzCanvas(entry.boardId,entry.accountId)
        await verify()
        const matches=fresh.entities.filter(row=>row.id===entry.entityId)
        if(fresh.board_id!==entry.boardId||fresh.public_read===true||!(fresh.role==="owner"||fresh.role==="member")||
          matches.length!==1||!matchesOfflineSheetAncestry(matches[0],fresh,entry.sheetParentId,entry.sheetAncestry))
          throw new Error("Jazz Sheet ancestry changed before acknowledgement")
      }
    }
    if(folderText){
      const ids=await folderBodyReceiptIds(entry)
      await verify()
      if(record.receiptId!==ids.receiptId||record.eventId!==ids.eventId||record.payload.parentId!==entry.geometryParentId)
        throw new Error("Jazz folder text receipt does not match the journal entry")
    }
    return { kind: "strict-text", record, receipt: record }
  }
  const input={entity_id:entry.entityId,expected_version:entry.expectedVersion,request_id:entry.requestId,patch:entry.patch}
  // A folder pair, triple or remaining suffix uses the same immutable receipt
  // transport as a standalone folder save. Never send or rewrite its parent.
  const folder=isFolderGeometryDraft(entry)
  const reviewed=folder||isReviewedGeometryDraft(entry)||isBoundGeometryDraft(entry)
  const verifyGeometry=async()=>{
    const scope={subjectId:entry.subjectId??"",accountId:entry.accountId}
    const bound=()=>navigator.onLine&&sameOfflineIdentity(scope,readOfflineIdentity())
    if(!bound())throw new Error("Reviewed geometry identity or network changed")
    const identity=await currentJazzIdentity()
    if(!bound()||!identity||identity.id!==entry.subjectId||identity.accountId!==entry.accountId)
      throw new Error("Reviewed geometry identity or network changed")
  }
  let expectedReceipt:string|undefined
  if(reviewed){
    await verifyGeometry()
    const board=await loadJazzCanvas(entry.boardId,entry.accountId)
    await verifyGeometry()
    if(board.board_id!==entry.boardId||board.public_read===true||!(board.role==="owner"||board.role==="member"))
      throw new JazzCanvasApiError(403,"reviewed geometry replay")
    const matches=board.entities.filter(row=>row.id===entry.entityId),row=matches[0]
    if(matches.length>1)throw new Error("Reviewed geometry scope mismatch")
    // Only revalidate eligibility if this is still the exact reviewed
    // canonical version. A later version (or missing row) may have a durable
    // matching receipt; never change the request or require current geometry
    // to equal a lost acknowledgement.
    if(row&&row.version===entry.expectedVersion){
      if(row.boardId!==entry.boardId||row.payload.id!==entry.entityId||row.payload.graphUid!==entry.boardId||
        row.payload.version!==row.version||folder&&offlineGeometryParent(row,board)!==entry.geometryParentId||("position" in entry.patch?!eligibleOfflinePosition(row,folder?board:undefined):
          !("size" in entry.patch)||!eligibleOfflineSize(row,folder?board:undefined)||
          entry.patch.size.width<Math.max(1,Number(row.payload.minWidth??1))||
          entry.patch.size.height<Math.max(1,Number(row.payload.minHeight??1))))
        throw new JazzCanvasApiError(409,"reviewed geometry changed")
    }
    expectedReceipt=await reviewedGeometryReceiptId(entry)
    await verifyGeometry()
  }
  const receipt=reviewed?await formatJazzCanvasEntity(entry.boardId,input,entry.accountId):await formatJazzCanvasEntity(entry.boardId,input)
  if(reviewed)await verifyGeometry()
  const entity = Array.isArray(receipt.entities) && receipt.entities.length === 1 ? receipt.entities[0] : undefined
  if (typeof receipt.receiptId !== "string" || !receipt.receiptId || typeof receipt.replayed !== "boolean" || !entity ||
      entity.id !== entry.entityId || entity.version !== entry.expectedVersion + 1 ||
      entity.updatedBy !== entry.accountId || (reviewed&&receipt.receiptId!==expectedReceipt)) throw new Error("Jazz geometry receipt does not match the journal entry")
  return "position" in entry.patch ? { kind: "position", receipt } : { kind: "size", receipt }
}
