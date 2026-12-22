import { splitChronicleNote } from "./chronicle"
import { isScheduleTimeZone, parseCommunityInstant } from "./schedule"

export type EventTemplate = "schedule" | "chronicle"
export type EventDraft = {
  phase: "planned" | "live" | "archived"
  planned: string
  end: string
  started: string
  finished: string
  description: string
}
type Dates = Pick<EventDraft, "planned" | "end" | "started" | "finished">

function parse(template: EventTemplate, body: string): EventDraft {
  const ordinary: EventDraft = { phase: "planned", planned: "", end: "", started: "", finished: "", description: body }
  const lines = template === "chronicle" ? splitChronicleNote(body) : body.split(/\r?\n/)
  const consume = (prefix: string) => lines[0]?.startsWith(prefix)
    ? parseCommunityInstant(lines.shift()!.slice(prefix.length)) ?? "" : ""
  let phase: EventDraft["phase"] = "planned"
  if (template === "chronicle") {
    const value = /^Фаза:[ \t]*(planned|live|archived)[ \t]*$/.exec(lines.shift() ?? "")?.[1]
    if (value !== "planned" && value !== "live" && value !== "archived") return ordinary
    phase = value
  }
  const planned = consume("Начало:")
  if (!planned) return ordinary
  const hasEnd = template === "schedule" && lines[0]?.startsWith("Конец:")
  const end = hasEnd ? consume("Конец:") : ""
  if (hasEnd && (!end || end < planned)) return ordinary
  const started = phase !== "planned" ? consume("Старт:") : ""
  if (phase !== "planned" && !started) return ordinary
  const finished = phase === "archived" ? consume("Финиш:") : ""
  if (phase === "archived" && (!finished || finished < started)) return ordinary
  return { phase, planned, end, started, finished, description: lines.join("\n") }
}

function formatter(timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone, calendar: "iso8601", numberingSystem: "latn",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    second: "2-digit", hourCycle: "h23" })
}

function wall(format: Intl.DateTimeFormat, instant: number | string): string {
  const parts = Object.fromEntries(format.formatToParts(new Date(instant)).map(part => [part.type, part.value]))
  return parts.year.padStart(4, "0") + "-" + parts.month + "-" + parts.day +
    "T" + parts.hour + ":" + parts.minute + ":" + parts.second
}

export function readEventDraft(template: EventTemplate, timeZone: string, body: string): EventDraft {
  const draft = parse(template, body)
  if (!isScheduleTimeZone(timeZone)) return { ...draft, planned: "", end: "", started: "", finished: "" }
  const fmt = formatter(timeZone)
  const local = (value: string) => value ? wall(fmt, value) : ""
  return { ...draft, planned: local(draft.planned), end: local(draft.end),
    started: local(draft.started), finished: local(draft.finished) }
}

function candidates(fmt: Intl.DateTimeFormat, local: string): readonly string[] {
  const tentative = parseCommunityInstant(local + "Z")
  if (!tentative || tentative.slice(0, local.length) !== local) return []
  const millis = Date.parse(tentative)
  const match = new Set<string>()
  // Look on both sides of zone transitions, including non-hour offsets and date-line jumps.
  for (let hour = -48; hour <= 48; hour += 6) {
    const sample = millis + hour * 3600000
    const observed = parseCommunityInstant(wall(fmt, sample) + "Z")
    if (!observed) continue
    const candidate = millis - (Date.parse(observed) - sample)
    if (wall(fmt, candidate) === tentative.slice(0, 19)) match.add(new Date(candidate).toISOString())
  }
  return [...match]
}

type Output = { ok: true; markdown: string } | { ok: false; error: string }
export function serializeEventDraft(template: EventTemplate, timeZone: string, draft: EventDraft,
  previousBody?: string, copy: (key: string, values?: Record<string, string>) => string = (key, values) => key.replace("{{field}}", values?.field ?? "")): Output {
  if (!isScheduleTimeZone(timeZone)) return { ok: false, error: copy("Choose a valid time zone.") }
  if (template === "chronicle" && draft.phase !== "planned" && draft.phase !== "live" && draft.phase !== "archived")
    return { ok: false, error: copy("Choose an event phase.") }
  const fmt = formatter(timeZone)
  const previous = parse(template, previousBody ?? "")
  function date(key: keyof Dates, label: string) {
    const raw = draft[key]
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(raw))
      throw new Error(copy("{{field}}: enter a date and time.", { field: copy(label) }))
    const local = raw.length === 16 ? raw + ":00" : raw
    const same = previous[key] && wall(fmt, previous[key]) === local
    const choices = same ? [previous[key]] : candidates(fmt, local)
    if (choices.length !== 1) throw new Error(copy("{{field}}: this time does not exist or is ambiguous in the selected time zone.", { field: copy(label) }))
    return choices[0]
  }
  const stored = (value: string) => value.replace(/\.000Z$/, "Z")
  try {
    const planned = date("planned", "Scheduled start")
    const lines = template === "chronicle" ? ["Фаза: " + draft.phase] : []
    lines.push("Начало: " + stored(planned))
    if (template === "schedule" && draft.end) {
      const end = date("end", "Scheduled end")
      if (end < planned) return { ok: false, error: copy("End cannot be earlier than start.") }
      lines.push("Конец: " + stored(end))
    }
    if (template === "chronicle" && draft.phase !== "planned") {
      const started = date("started", "Actual start")
      lines.push("Старт: " + stored(started))
      if (draft.phase === "archived") {
        const finished = date("finished", "Actual end")
        if (finished < started) return { ok: false, error: copy("Finish cannot be earlier than the actual start.") }
        lines.push("Финиш: " + stored(finished))
      }
    }
    const markdown = lines.concat(draft.description ? [draft.description] : []).join("\n")
    return markdown.length <= 16000 ? { ok: true, markdown } :
      { ok: false, error: copy("The note cannot exceed 16,000 characters.") }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : copy("Check the event time.") }
  }
}
