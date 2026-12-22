import type { ProjectedField } from "../view-data/fields"
import type { ViewBlock } from "./view-registry"
import { isScheduleTimeZone, parseCommunityInstant } from "./schedule"

export type ChroniclePhase = "planned" | "live" | "archived"
export type ChronicleTiming = Readonly<{ start: string; end?: string; scheduledStart: string; timeZone: string }>
export type ChronicleBlock = ViewBlock & { readonly phase: ChroniclePhase; readonly timing: ChronicleTiming }
type ChronicleResponse = Readonly<{ timeZone: string; rows: readonly Readonly<{
  id: string; version: number; fields: readonly ProjectedField[]
}>[] }>
const order = { live: 0, planned: 1, archived: 2 }
const cmp = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const instant = (line: string | undefined, prefix: string) =>
  line?.startsWith(prefix) ? parseCommunityInstant(line.slice(prefix.length)) : null

/** Ignore leading blank lines before the metadata block, but keep the authored body. */
export function splitChronicleNote(text: string): string[] {
  return text.replace(/^(?:[^\S\r\n]*\r?\n)+/, "").split(/\r?\n/)
}

/** Project only the approved DTO: never consult raw canvas rows or device time. */
export function projectChronicle({ timeZone, rows }: ChronicleResponse): readonly ChronicleBlock[] {
  if (!isScheduleTimeZone(timeZone)) return []
  const result: ChronicleBlock[] = []
  for (const row of rows) {
    if (!row.id || !Number.isSafeInteger(row.version) || row.version < 1) continue
    const text = row.fields.find(field => field.name === "text")?.value
    if (!text) continue
    const lines = splitChronicleNote(text)
    const phase = /^Фаза:[ \t]*(planned|live|archived)[ \t]*$/.exec(lines.shift() ?? "")?.[1]
    if (phase !== "planned" && phase !== "live" && phase !== "archived") continue
    const scheduledStart = instant(lines.shift(), "Начало:")
    if (!scheduledStart) continue
    const start = phase === "planned" ? scheduledStart : instant(lines.shift(), "Старт:")
    if (!start) continue
    const end = phase === "archived" ? instant(lines.shift(), "Финиш:") : null
    if (phase === "archived" && (!end || end < start)) continue
    const description = lines.filter(line => !/^(?:Фаза|Начало|Старт|Финиш):/.test(line)).join("\n").trim()
    const fields = row.fields.flatMap<ProjectedField>(field => field.name === "text"
      ? [{ name: "text", value: description }] : field.name === "title" ? [{ name: "title", value: field.value }] : [])
    result.push({ blockId: row.id, entityId: row.id, version: row.version, fields, phase,
      timing: { start, scheduledStart, ...(end ? { end } : {}), timeZone } })
  }
  return result.sort((a, b) => order[a.phase] - order[b.phase] ||
    (a.phase === "archived" ? cmp(b.timing.end!, a.timing.end!) : cmp(a.timing.start, b.timing.start)) ||
    cmp(a.entityId, b.entityId))
}
