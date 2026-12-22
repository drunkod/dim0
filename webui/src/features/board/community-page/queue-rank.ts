import type { Bounds, ViewRow } from "../view-data/fields"

/** The editor can assign a first rank to any ordinary note whose centre is in this frame. */
export function inQueueFrame(row: ViewRow, frame: Bounds): boolean {
  if (row.type !== "note" || !row.bounds) return false
  const x = row.bounds.x + row.bounds.w / 2, y = row.bounds.y + row.bounds.h / 2
  return x >= frame.x && x < frame.x + frame.w && y >= frame.y && y < frame.y + frame.h
}

export function parseQueueRank(input: string): number | null {
  return /^\d{1,6}$/.test(input) && Number(input) > 0 ? Number(input) : null
}

const header = /^(Порядок:[ \t]*)(\d{1,6})[ \t]*(?:\r?\n|$)/i

/** Shared with the participant projection. The projection passes its already-trimmed display text. */
export function readQueueHeader(text: string) {
  const match = header.exec(text)
  if (!match) return null
  const rank = parseQueueRank(match[2])
  return rank === null ? null : { rank, length: match[0].length }
}

/** Update only the digits of a recognized header; otherwise prepend one without replacing any prose. */
export function writeQueueRank(source: string, input: string): string | null {
  const rank = parseQueueRank(input)
  if (rank === null) return null
  const normalized = source.trimStart()
  const match = header.exec(normalized)
  // Zero is not displayed but is still a syntactically numeric legacy header we can repair.
  if (match) {
    const start = source.length - normalized.length + match[1].length
    return source.slice(0, start) + String(rank) + source.slice(start + match[2].length)
  }
  const newline = source.match(/\r?\n/)?.[0] ?? "\n"
  return "Порядок: " + rank + (source ? newline + source : "")
}
