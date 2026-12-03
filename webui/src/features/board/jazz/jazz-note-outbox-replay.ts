import type { JazzNoteOutboxRecord } from "../persist/local/idb"
import { formatJazzCanvasEntity, patchJazzCanvasMarkdown, type JazzCanvasPatchReceipt } from "./jazz-canvas-api"

/** Submit one immutable outbox entry through its matching Jazz operation. */
export async function submitJazzNoteOutboxEntry(entry: JazzNoteOutboxRecord): Promise<
  | { kind: "markdown"; record: JazzCanvasPatchReceipt; receipt: JazzCanvasPatchReceipt }
  | { kind: "position"; receipt: { receiptId: string; entities: { id: string; version: number; updatedBy: string }[]; replayed: boolean } }
  | { kind: "size"; receipt: { receiptId: string; entities: { id: string; version: number; updatedBy: string }[]; replayed: boolean } }
> {
  if ("content_markdown" in entry.patch) {
    const record = await patchJazzCanvasMarkdown(entry.boardId, entry.entityId, entry.expectedVersion,
      entry.requestId, entry.patch)
    return { kind: "markdown", record, receipt: record }
  }
  const receipt = await formatJazzCanvasEntity(entry.boardId, { entity_id: entry.entityId, expected_version: entry.expectedVersion,
    request_id: entry.requestId, patch: entry.patch })
  const entity = Array.isArray(receipt.entities) && receipt.entities.length === 1 ? receipt.entities[0] : undefined
  if (typeof receipt.receiptId !== "string" || !receipt.receiptId || typeof receipt.replayed !== "boolean" || !entity ||
      entity.id !== entry.entityId || entity.version !== entry.expectedVersion + 1 ||
      entity.updatedBy !== entry.accountId) throw new Error("Jazz geometry receipt does not match the journal entry")
  return "position" in entry.patch ? { kind: "position", receipt } : { kind: "size", receipt }
}
