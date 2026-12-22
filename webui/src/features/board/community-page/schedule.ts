import type { ViewReadPort } from "../view-data/fields"
import type { ViewBlock } from "./view-registry"

export type ScheduleBlock = ViewBlock & { readonly timing: Readonly<{ start: string; end?: string; timeZone: string }> }
const iso = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})$/
const cmp = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

export function parseCommunityInstant(value: string): string | null {
  const match = iso.exec(value.trim())
  if (!match) return null
  const wall = match[1] + ":" + (match[2] ?? "00")
  const local = new Date(wall + "Z")
  if (!Number.isFinite(local.getTime()) || local.toISOString().slice(0, 19) !== wall) return null
  const instant = new Date(wall + match[3])
  if (!Number.isFinite(instant.getTime()) || instant.getUTCFullYear() < 0 || instant.getUTCFullYear() > 9999) return null
  return instant.toISOString()
}

export function isScheduleTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(value)) return false
  try { new Intl.DateTimeFormat("en", { timeZone: value }); return true } catch { return false }
}

/** A read-only view over saved notes and explicit instants; the zone only affects display. */
export function projectSchedule(config: Record<string, unknown>, data: ViewReadPort): readonly ScheduleBlock[] | null {
  const { template, frameId, timeZone } = config
  if (template !== "schedule" || typeof frameId !== "string" || !isScheduleTimeZone(timeZone) ||
      !Object.keys(config).every(key => key === "template" || key === "frameId" || key === "timeZone")) return null
  const frame = data.get(frameId)
  if (frame?.type !== "frame" || !frame.bounds) return null
  const { x, y, w, h } = frame.bounds
  const result: ScheduleBlock[] = []
  for (const row of data.rows()) {
    if (row.type !== "note" || !row.bounds) continue
    const cx = row.bounds.x + row.bounds.w / 2, cy = row.bounds.y + row.bounds.h / 2
    if (!(cx >= x && cx < x + w && cy >= y && cy < y + h)) continue
    const fields = row.fields(["title", "text"])
    const lines = (fields.find(field => field.name === "text")?.value ?? "").split(/\r?\n/)
    const first = lines.shift() ?? ""
    const start = first.startsWith("Начало:") ? parseCommunityInstant(first.slice("Начало:".length)) : null
    if (!start) continue
    let end: string | null = null
    if (lines[0]?.startsWith("Конец:")) {
      end = parseCommunityInstant(lines.shift()!.slice("Конец:".length))
      if (!end || end < start) continue
    }
    const description = lines.join("\n").trim()
    result.push({ blockId: row.id, entityId: row.id, version: row.version,
      fields: [...fields.map(field => field.name === "text" ? { ...field, value: description } : field),
        ...(row.optionalScheduleDescription === undefined ? [] : [
          { name: "optionalDescription" as const, value: row.optionalScheduleDescription },
        ])],
      timing: { start, ...(end ? { end } : {}), timeZone },
    })
  }
  return result.sort((a, b) => cmp(a.timing.start, b.timing.start) || cmp(a.entityId, b.entityId))
}
