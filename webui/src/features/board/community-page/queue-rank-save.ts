import { useCallback, useRef, useState } from "react"
import type { JazzCanvasPatchReceipt } from "../jazz/jazz-canvas-api"
import { markdown } from "../view-data/fields"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { prepareRankPatch, readQueueSource, type RankEditBase, type RankScope } from "./queue-rank-source"

type RankRequest = Readonly<RankScope & {
  base: RankEditBase; id: string; version: number; requestId: string
  originalMarkdown: string; patch: Readonly<{ content_markdown: string }>; input: string; label: string
}>
type RankAcknowledgement = Readonly<RankRequest & { kind: "acknowledged"; originalRetry: boolean }>
export type QueueRankAttempt = RankAcknowledgement | Readonly<RankRequest & (
  { kind: "pending" | "unknown" | "blocked" } |
  { kind: "rejected"; priorAcknowledged: RankAcknowledgement | null }
)>

/** The previous verified write is history, not proof about a later rejected command. */
export function rankAcknowledgement(attempt: QueueRankAttempt | null): RankAcknowledgement | null {
  return attempt?.kind === "acknowledged" ? attempt : attempt?.kind === "rejected" ? attempt.priorAcknowledged : null
}

/** Scope-owned in-memory hold, independent of the selected performer and open form.
 * The owning AuthoringSheet already keys its lifetime to account/Board/layer.
 * This does not claim a cross-reload journal or a client-side write lock. */
export function useQueueRankAttemptOwner() {
  const ref = useRef<QueueRankAttempt | null>(null)
  const [attempt, setAttempt] = useState<QueueRankAttempt | null>(null)
  const read = useCallback(() => ref.current, [])
  const change = useCallback((expected: QueueRankAttempt | null, next: QueueRankAttempt | null) => {
    if (ref.current !== expected) return false
    ref.current = next
    setAttempt(next)
    return true
  }, [])
  return { attempt, read, change }
}
export type QueueRankAttemptOwner = ReturnType<typeof useQueueRankAttemptOwner>

export function sameRankScope(attempt: RankScope, snapshot: RankScope | null): boolean {
  return !!snapshot && attempt.accountId === snapshot.accountId && attempt.boardId === snapshot.boardId && attempt.rootId === snapshot.rootId
}

/** Once the original outcome is unconfirmed, changing a form is not resolution.
 * When a receipt was verified, await a newer confirmed row before a fresh write
 * to that same performer. Never treat a newer row alone as a receipt. */
export function blocksRankWrite(attempt: QueueRankAttempt | null, current: ConfirmedBoardProjection | null, id?: string): boolean {
  if (!attempt) return false
  if (!sameRankScope(attempt, current)) return true
  if (attempt.kind === "rejected") return blocksRankWrite(attempt.priorAcknowledged, current, id)
  if (attempt.kind !== "acknowledged") return true
  if (id !== attempt.id) return false
  return awaitsRankProjection(attempt, current)
}

/** A matching receipt confirms the write, separately from the current Board.
 * An absent card may have left this scope; don't infer delivery from absence.
 * A later revision can supersede the result, without proving exact delivery. */
export function awaitsRankProjection(attempt: QueueRankAttempt | null, current: ConfirmedBoardProjection | null): boolean {
  if (attempt?.kind !== "acknowledged" || !sameRankScope(attempt, current)) return false
  const live = current?.records.find(row => row.id === attempt.id)
  return !!live && (live.version <= attempt.version ||
    (live.version === attempt.version + 1 && markdown(live.payload.content) !== attempt.patch.content_markdown))
}

/** Existing /canvas/patch checks actor/Board/target and exact fingerprint before
 * replaying a prior receipt. Only retry the same command, while still in the
 * same admitted queue. At a later version, replay (not a fresh write) may work. */
export function canRetryRankAttempt(attempt: QueueRankAttempt | null, snapshot: ConfirmedBoardProjection | null,
  state: Parameters<typeof prepareRankPatch>[5]): boolean {
  if (attempt?.kind !== "unknown" || !snapshot || !sameRankScope(attempt, snapshot)) return false
  const selected = readQueueSource(snapshot)?.choices.find(row => row.id === attempt.id)
  if (!selected || selected.version < attempt.version) return false
  const live = prepareRankPatch(attempt, attempt.base, selected, attempt.input, snapshot, state)
  return !!live && (selected.version > attempt.version || (live.originalMarkdown === attempt.originalMarkdown &&
    live.patch.content_markdown === attempt.patch.content_markdown))
}

// The ordinary canvas-versioned-patch contract derives these same UUIDs and
// persists the receipt payload atomically; the HTTP result is not delivery.
async function rankReceiptUuid(...parts: string[]) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("\0")))).slice(0, 16)
  bytes[6] = (bytes[6] & 15) | 80; bytes[8] = (bytes[8] & 63) | 128
  const h = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("")
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-")
}
export async function matchesRankReceipt(receipt: JazzCanvasPatchReceipt, attempt: RankRequest) {
  const receiptId = await rankReceiptUuid("dim0:canvas-patch:receipt:v1", attempt.boardId, attempt.accountId, attempt.requestId)
  const eventId = await rankReceiptUuid("dim0:canvas-patch:event:v1", receiptId)
  return !!receipt && receipt.receiptId === receiptId && receipt.eventId === eventId &&
    receipt.kind === "node" && typeof receipt.replayed === "boolean" && receipt.id === attempt.id &&
    receipt.boardId === attempt.boardId && receipt.updatedBy === attempt.accountId &&
    receipt.previousVersion === attempt.version && receipt.version === attempt.version + 1 &&
    Number.isSafeInteger(receipt.version) && receipt.payload?.id === attempt.id && receipt.payload.graphUid === attempt.boardId &&
    receipt.payload.version === receipt.version && (receipt.payload.parentId ?? null) === attempt.rootId &&
    !Object.hasOwn(receipt.payload, "sheetParentId") && markdown(receipt.payload.content) === attempt.patch.content_markdown
}
