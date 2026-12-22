import { isScheduleTimeZone } from "./schedule"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { createViewReadPort, isPageNote, markdown, object } from "../view-data/fields"
import { parseBlocks, resolveTemplate } from "./view-registry"
import { scheduleSupplementEnabled } from "./schedule-supplement-flag"

export const configurationTitle = "DIM0 Community Page"
export function configurationRows(snapshot: ConfirmedBoardProjection) {
  return snapshot.records.filter(record => record.boardId === snapshot.boardId &&
    record.payload.id === record.id && record.payload.graphUid === snapshot.boardId &&
    (record.payload.parentId ?? null) === snapshot.rootId && !Object.hasOwn(record.payload, "sheetParentId"))
}
export function readAuthoring(snapshot: ConfirmedBoardProjection) {
  const rows = configurationRows(snapshot)
  const configs = rows.filter(row => isPageNote(row) && markdown(row.payload.label).trim() === configurationTitle)
  const current = configs.length === 1 ? configs[0] : null
  let value: unknown = null
  if (current) {
    try { value = JSON.parse(markdown(current.payload.content)) } catch { value = false }
  }
  return {
    conflict: configs.length > 1, current, value,
    data: createViewReadPort(rows, current?.id, scheduleSupplementEnabled && snapshot.rootId === null && !snapshot.publicRead),
  }
}
export type AuthoringState = ReturnType<typeof readAuthoring>
export function validatedBody(config: unknown, authoring: AuthoringState): string | null {
  const input = object(config)
  if (!input || authoring.conflict) return null
  const type = Object.hasOwn(input, "template") ? input.template : "cards"
  const blocks = resolveTemplate(type)?.project(input, authoring.data)
  if (!blocks) return null
  if (type === "cards" && parseBlocks(input.blocks)?.length !== blocks.length) return null
  return JSON.stringify(input, null, 2)
}
export function sameConfiguration(a: AuthoringState, b: AuthoringState): boolean {
  return !a.conflict && !b.conflict &&
    a.current?.id === b.current?.id && a.current?.version === b.current?.version
}

/** Two editors creating the first UI configuration target one ID, without a new server route. */
export async function configurationId(boardId: string, rootId: string | null): Promise<string> {
  const key = new TextEncoder().encode(JSON.stringify(["DIM0 Community Page v1", boardId, rootId]))
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", key))
  return Array.from(digest.slice(0, 16), octet => octet.toString(16).padStart(2, "0")).join("")
}

/** Editor-only source controls; do not pass note body to the participant renderer. */
export function readEventEditor(snapshot: ConfirmedBoardProjection, authoring: AuthoringState) {
  const view = object(authoring.value)
  if (authoring.conflict || !authoring.current || !view ||
      (view.template !== "schedule" && view.template !== "chronicle") ||
      typeof view.frameId !== "string" || !isScheduleTimeZone(view.timeZone)) return null
  const frame = authoring.data.get(view.frameId)
  if (!frame?.bounds || frame.type !== "frame") return null
  const { x, y, w, h } = frame.bounds
  const source = new Map(configurationRows(snapshot).map(record => [record.id, record]))
  const choices = Array.from(authoring.data.rows()).flatMap(row => {
    if (row.type !== "note" || !row.bounds) return []
    const cx = row.bounds.x + row.bounds.w / 2, cy = row.bounds.y + row.bounds.h / 2
    const record = source.get(row.id)
    if (!record || cx < x || cx >= x + w || cy < y || cy >= y + h) return []
    return [{ id: row.id, version: row.version, title: row.fields(["title"])[0]?.value || "Без названия",
      ...(view.template === "schedule" && row.optionalScheduleDescription !== undefined
        ? { optionalDescription: row.optionalScheduleDescription } : {}),
      markdown: markdown(record.payload.content) }]
  })
  return { template: view.template as "schedule" | "chronicle", timeZone: view.timeZone, choices }
}
