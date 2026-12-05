import type { JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { supportedJazzNotePatchShape,strictTextDraft,isReviewedTextDraft,validReviewedTextDraft } from "./jazz-note-outbox"
import { JazzCanvasApiError,loadJazzCanvas,formatJazzCanvasEntity, patchJazzCanvasMarkdown, type JazzCanvasPatchReceipt } from "./jazz-canvas-api"

/** Submit one immutable outbox entry through its matching Jazz operation. */
export async function submitJazzNoteOutboxEntry(entry: JazzNoteOutboxRecord): Promise<
  | { kind: "markdown"; record: JazzCanvasPatchReceipt; receipt: JazzCanvasPatchReceipt }
  | { kind: "strict-text"; record: JazzCanvasPatchReceipt; receipt: JazzCanvasPatchReceipt }
  | { kind: "position"; receipt: { receiptId: string; entities: { id: string; version: number; updatedBy: string }[]; replayed: boolean } }
  | { kind: "size"; receipt: { receiptId: string; entities: { id: string; version: number; updatedBy: string }[]; replayed: boolean } }
> {
  if (!supportedJazzNotePatchShape(entry.patch)||isReviewedTextDraft(entry)&&!validReviewedTextDraft(entry)) throw new Error("Invalid Jazz note patch")
  // The title-bearing branch also owns the atomic pair. Never dispatch it as
  // a legacy body-only draft, which has different identity/receipt semantics.
  if ("content_markdown" in entry.patch && !strictTextDraft(entry)) {
    const record = await patchJazzCanvasMarkdown(entry.boardId, entry.entityId, entry.expectedVersion,
      entry.requestId, entry.patch)
    return { kind: "markdown", record, receipt: record }
  }
  if (("label_markdown" in entry.patch || "content_markdown" in entry.patch) && strictTextDraft(entry)) {
    const verify = async () => {
      const identity = await currentJazzIdentity()
      if (!entry.subjectId || identity?.id !== entry.subjectId || identity.accountId !== entry.accountId)
        throw new Error("Jazz title draft identity changed")
    }
    await verify()
    // An explicitly reviewed replacement may replay after another downgrade.
    // Re-check the current board and identity, without changing its reviewed
    // expectedVersion (the original successful acknowledgement may be lost).
    if(isReviewedTextDraft(entry)){
      if(!navigator.onLine)throw new Error("Reviewed draft is offline")
      const board=await loadJazzCanvas(entry.boardId,entry.accountId)
      await verify()
      if(!navigator.onLine)throw new Error("Reviewed draft is offline")
      if(board.board_id!==entry.boardId||board.public_read===true||!(board.role==="owner"||board.role==="member"))
        throw new JazzCanvasApiError(403,"reviewed draft replay")
    }
    const record = await patchJazzCanvasMarkdown(entry.boardId, entry.entityId, entry.expectedVersion,
      entry.requestId, entry.patch, entry.accountId)
    await verify()
    if (record.boardId !== entry.boardId || record.kind !== "node" || record.id !== entry.entityId ||
        record.version !== entry.expectedVersion + 1 || record.previousVersion !== entry.expectedVersion ||
        record.updatedBy !== entry.accountId || record.payload.id !== entry.entityId ||
        record.payload.graphUid !== entry.boardId || record.payload.version !== record.version ||
        ("label_markdown" in entry.patch && (record.payload.label as {markdown?:unknown}|undefined)?.markdown !== entry.patch.label_markdown) ||
        ("content_markdown" in entry.patch && (record.payload.content as {markdown?:unknown}|undefined)?.markdown !== entry.patch.content_markdown) ||
        typeof record.receiptId !== "string" || !record.receiptId || typeof record.eventId !== "string" || !record.eventId ||
        typeof record.replayed !== "boolean") throw new Error("Jazz title receipt does not match the journal entry")
    return { kind: "strict-text", record, receipt: record }
  }
  const receipt = await formatJazzCanvasEntity(entry.boardId, { entity_id: entry.entityId, expected_version: entry.expectedVersion,
    request_id: entry.requestId, patch: entry.patch })
  const entity = Array.isArray(receipt.entities) && receipt.entities.length === 1 ? receipt.entities[0] : undefined
  if (typeof receipt.receiptId !== "string" || !receipt.receiptId || typeof receipt.replayed !== "boolean" || !entity ||
      entity.id !== entry.entityId || entity.version !== entry.expectedVersion + 1 ||
      entity.updatedBy !== entry.accountId) throw new Error("Jazz geometry receipt does not match the journal entry")
  return "position" in entry.patch ? { kind: "position", receipt } : { kind: "size", receipt }
}
