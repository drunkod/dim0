import { useCopy } from "@/i18n"

type Timing = { start: string; end?: string; timeZone: string }

const timestamp = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/

function parseInstant(value: string) {
  const match = typeof value === "string" && timestamp.exec(value)
  if (!match) return null
  const day = new Date(match[1] + "-" + match[2] + "-" + match[3] + "T00:00:00Z")
  if (day.getUTCMonth() + 1 !== Number(match[2]) || day.getUTCDate() !== Number(match[3])) return null
  const instant = new Date(value)
  if (!Number.isFinite(instant.getTime()) || Number(value.slice(11, 13)) >= 24) return null
  return instant
}

export function ScheduleDisplay({ timing, compact }: { timing: Timing; compact: boolean }) {
  const { language, t } = useCopy()
  if (!timing || typeof timing.timeZone !== "string" || !timing.timeZone || /^[+-]/.test(timing.timeZone)) return null
  const start = parseInstant(timing.start)
  const end = timing.end === undefined ? undefined : parseInstant(timing.end)
  if (!start || end === null || (end && end < start)) return null
  try {
    const calendar = new Intl.DateTimeFormat(language, {
      timeZone: timing.timeZone, year: "numeric", month: "long", day: "numeric",
    })
    const clock = new Intl.DateTimeFormat(language, {
      timeZone: timing.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    })
    // A civil-time range can repeat (or appear reversed) when its offset changes.
    // Keep ordinary labels unchanged and fall back to them on older Intl engines.
    let visibleClock = clock
    if (end) {
      try {
        const withOffset = new Intl.DateTimeFormat(language, {
          timeZone: timing.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "shortOffset",
        })
        const offset = (date: Date) => withOffset.formatToParts(date)
          .find(part => part.type === "timeZoneName")?.value
        const firstOffset = offset(start)
        const lastOffset = offset(end)
        if (firstOffset && lastOffset && firstOffset !== lastOffset) visibleClock = withOffset
      } catch {
        // Offset names are supplemental, not a prerequisite for showing the schedule.
      }
    }
    const firstDate = calendar.format(start)
    const lastDate = end ? calendar.format(end) : undefined
    return <div role="group" className={compact ? "text-xs tabular-nums" : "text-sm tabular-nums"} aria-label={t("Schedule time")}>
      <time dateTime={timing.start}>{firstDate}, {visibleClock.format(start)}</time>
      {end && <>{" – "}<time dateTime={timing.end}>{lastDate !== firstDate && lastDate + ", "}{visibleClock.format(end)}</time></>}
    </div>
  } catch {
    return null
  }
}
