/** Read-only capabilities passed to registered views; no access to the editor or network. */
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { readScheduleSupplement } from "./schedule-supplement-field.ts"

export type AllowedField = "title" | "text"
export type ProjectedField = Readonly<{ name: AllowedField; value: string }>
export type Bounds = Readonly<{ x: number; y: number; w: number; h: number }>
export type ViewRow = Readonly<{
  id: string; version: number; type: "frame" | "note"
  bounds: Bounds | null
  readonly optionalScheduleDescription?: string
  fields(names: readonly AllowedField[]): readonly ProjectedField[]
}>
export type ViewReadPort = Readonly<{
  rows(): Iterable<ViewRow>
  get(id: string): ViewRow | undefined
}>

export function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null
}
export function markdown(value: unknown): string {
  const text = object(value)?.markdown
  return typeof text === "string" ? text : ""
}
export function kindOf(record: JazzCanvasRecord): unknown {
  return record.kind === "node" && record.payload.type === "note" ? object(record.payload.style)?.type : null
}
export function isPageNote(record: JazzCanvasRecord): boolean {
  const type = kindOf(record)
  return type === "rectangle" || type === "text"
}
function boundsOf(record: JazzCanvasRecord): Bounds | null {
  const props = object(record.payload.properties)
  const pos = object(object(props?.nodePosition)?.position), size = object(object(props?.nodeSize)?.size)
  const x = pos?.x, y = pos?.y, w = size?.width, h = size?.height
  if (typeof x !== "number" || typeof y !== "number" || typeof w !== "number" || typeof h !== "number" ||
      ![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null
  return { x, y, w, h }
}
/** Scope and permission have already been checked by the host. This is projection, not an ACL. */
export function createViewReadPort(records: readonly JazzCanvasRecord[], exclude?: string, allowScheduleSupplement = false): ViewReadPort {
  const rows = new Map<string, ViewRow>()
  for (const record of records) {
    const frame = kindOf(record) === "slide"
    if (record.id === exclude || (!frame && !isPageNote(record))) continue
    const extra = allowScheduleSupplement && !frame ? readScheduleSupplement(record.payload.communityScheduleV1) : undefined
    rows.set(record.id, {
      ...(extra === undefined ? {} : { optionalScheduleDescription: extra }),
      id: record.id, version: record.version, type: frame ? "frame" : "note", bounds: boundsOf(record),
      fields: names => names.flatMap<ProjectedField>(name => {
        if (name === "title") return [{ name, value: markdown(record.payload.label).trim().slice(0, 240) }]
        if (name === "text") return [{ name, value: markdown(record.payload.content).trim().slice(0, 2_000) }]
        return []
      }),
    })
  }
  return { rows: () => rows.values(), get: id => rows.get(id) }
}
