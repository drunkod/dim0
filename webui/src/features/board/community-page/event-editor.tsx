import { useCopy } from "@/i18n"
import { useId, useMemo, useRef, useState, type FormEvent } from "react"
import { readEventDraft, serializeEventDraft, type EventDraft } from "./event-editor-codec"
import { scheduleSupplementLimit } from "../view-data/schedule-supplement-field"
import { scheduleSupplementChange } from "./schedule-supplement"

type Choice = { id: string; title: string; version: number; markdown: string; optionalDescription?: string }
type Props = {
  template: "schedule" | "chronicle"
  timeZone: string
  choices: readonly Choice[]
  allowSupplement?: boolean
  contextStale?: boolean
  /** A submitted ordinary event is retained by the keyed sheet owner, not the form. */
  retainedAttempt?: { choice: Choice; markdown: string; template: "schedule" | "chronicle"; timeZone: string }
  saveBlocked?: boolean
  holdMessage?: string
  onRetryOriginalSave?: () => Promise<void>
  onSave: (id: string, version: number, markdown: string, supplement?: string | null) => Promise<void>
  onClose: () => void
}

// Only the caption is presentation data. Selection and optimistic concurrency always
// use the original choice ID/version, never the displayed time or list position.
const optionKey = (text: string) => text.trim().replace(/\s+/g, " ").normalize("NFC")

function repeatedOptionKeys(labels: readonly string[]) {
  const seen = new Set<string>(), repeated = new Set<string>()
  for (const label of labels) {
    const key = optionKey(label)
    if (seen.has(key)) repeated.add(key)
    seen.add(key)
  }
  return repeated
}

function eventOptionLabels(choices: readonly Choice[], template: Props["template"], timeZone: string,
  untitled: string, placeholder: string, unavailable: string) {
  const titles = choices.map(choice => choice.title.trim() ? choice.title : untitled)
  const reserved = [placeholder, unavailable]
  const duplicates = repeatedOptionKeys([...reserved, ...titles])
  if (!duplicates.size) return titles
  const labels = titles.map((title, i) => {
    if (!duplicates.has(optionKey(title))) return title
    const { planned } = readEventDraft(template, timeZone, choices[i].markdown)
    return planned ? planned.replace("T", " ").replace(/:00$/, "") + " · " + title : title
  })
  // Simultaneous events, notes without a scheduled time, or a note literally named
  // like a generated caption: ordinal prefixes give every option a distinct name.
  return repeatedOptionKeys([...reserved, ...labels]).size
    ? labels.map((label, i) => (i + 1) + ". " + label) : labels
}

export function CommunityEventEditor({ template, timeZone, choices, allowSupplement = false, contextStale = false, retainedAttempt, saveBlocked = false, holdMessage, onRetryOriginalSave, onSave, onClose }: Props) {
  const { t } = useCopy()
  const hint = useId()
  const saveHint = useId()
  const untitled = t("Untitled"), placeholder = t("Choose an event"), unavailable = t("Event unavailable")
  const labels = useMemo(() => eventOptionLabels(choices, template, timeZone, untitled, placeholder, unavailable),
    [choices, template, timeZone, untitled, placeholder, unavailable])
  const capture = (choice: Choice) => ({ choice: { ...choice },
    draft: readEventDraft(template, timeZone, choice.markdown), timeZone, template,
    extra: choice.optionalDescription ?? "", removeExtra: false })
  const [selected, setSelected] = useState<ReturnType<typeof capture> | null>(() =>
    retainedAttempt ? { ...capture(retainedAttempt.choice), template: retainedAttempt.template, timeZone: retainedAttempt.timeZone,
      draft: readEventDraft(retainedAttempt.template, retainedAttempt.timeZone, retainedAttempt.markdown) }
      : choices.length === 1 ? capture(choices[0]) : null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const busy = useRef(false)
  const current = choices.find(choice => choice.id === selected?.choice.id)
  const contextChanged = selected && (selected.template !== template || selected.timeZone !== timeZone)
  const changed = selected && current && current.version !== selected.choice.version
  const staleDraft = !!(contextChanged || changed)
  const saveUnavailable = saveBlocked || !selected || !current || staleDraft || contextStale

  function select(id: string) {
    if (contextStale || saveBlocked) return
    const choice = choices.find(item => item.id === id)
    setSelected(choice ? capture(choice) : null)
    setError("")
  }

  function change<K extends keyof EventDraft>(field: K, value: EventDraft[K]) {
    if (saveBlocked) return
    setSelected(old => old && { ...old, draft: { ...old.draft, [field]: value } })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || busy.current || saveBlocked) return
    // The disabled Save and its live status already describe the relevant recovery.
    // Keep this check even when submission did not go through the button.
    if (!current || contextChanged || changed || contextStale) return
    const extra = allowSupplement && template === "schedule"
      ? scheduleSupplementChange(selected.choice.optionalDescription, selected.extra, selected.removeExtra)
      : { kind: "unchanged" } as const
    if (extra.kind === "invalid") {
      setError(t("Enter 1 to 512 characters, or explicitly remove the saved additional description."))
      return
    }
    // When only a supplement changes, the full original bytes are not a write:
    // serializing again would normalize an unchanged offset or CRLF line breaks.
    const initial = extra.kind === "set" ? readEventDraft(template, timeZone, selected.choice.markdown) : null
    const sameOrdinary = initial && !!initial.planned &&
      (Object.keys(initial) as (keyof EventDraft)[]).every(k => initial[k] === selected.draft[k])
    const result = sameOrdinary ? { ok: true as const, markdown: selected.choice.markdown }
      : serializeEventDraft(template, timeZone, selected.draft, selected.choice.markdown, t)
    if (!result.ok) {
      setError(result.error)
      return
    }
    busy.current = true
    setSaving(true)
    setError("")
    try {
      if (extra.kind === "set") await onSave(selected.choice.id, selected.choice.version, result.markdown, extra.value)
      else await onSave(selected.choice.id, selected.choice.version, result.markdown)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error && reason.message ? reason.message : t("Could not save the event. Your input is still in the form."))
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  async function retryOriginal() {
    if (busy.current || !onRetryOriginalSave) return
    busy.current = true
    setSaving(true)
    setError("")
    try { await onRetryOriginalSave() }
    catch (reason) { setError(reason instanceof Error && reason.message ? reason.message : t("Save not confirmed. Copy your changes and reload the board to check the saved event before trying again.")) }
    finally { busy.current = false; setSaving(false) }
  }

  function time(label: string, key: "planned" | "end" | "started" | "finished", required: boolean) {
    return <label className="block">{label}
      <input className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1" type="datetime-local" step={1} required={required} readOnly={saveBlocked}
        aria-describedby={hint} value={selected?.draft[key] ?? ""} onChange={event => change(key, event.target.value)} />
    </label>
  }

  return <form aria-label={t("Event editor")} onSubmit={submit} className="w-full min-w-0 max-w-full space-y-3 rounded-lg border bg-background p-4">
    <h2 className="text-lg font-semibold">{t("Event editor")}</h2>
    <p id={hint}>{t("Time zone: {{zone}}", { zone: selected?.timeZone ?? timeZone })}</p>
    <fieldset disabled={saving} className="min-w-0 space-y-3">
      <label className="block">{t("Event")}
        <select className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1" value={staleDraft && current && !contextStale ? "" : selected?.choice.id ?? ""}
          disabled={contextStale || saveBlocked} onChange={event => select(event.target.value)}>
          <option value="">{placeholder}</option>
          {selected && !current && <option value={selected.choice.id}>{unavailable}</option>}
          {choices.map((choice, i) => <option key={choice.id} value={choice.id}>{labels[i]}</option>)}
        </select>
      </label>
      {selected && <>
        {time(t("Scheduled start"), "planned", true)}
        {selected.template === "schedule" ? time(t("Scheduled end"), "end", false) : <>
          <label className="block">{t("Phase")}
            <select className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1" value={selected.draft.phase} disabled={saveBlocked}
              onChange={event => change("phase", event.target.value as EventDraft["phase"])}>
              <option value="planned">{t("Preparation")}</option>
              <option value="live">{t("Live now")}</option>
              <option value="archived">{t("Archive")}</option>
            </select>
          </label>
          {selected.draft.phase !== "planned" && time(t("Actual start"), "started", true)}
          {selected.draft.phase === "archived" && time(t("Actual end"), "finished", true)}
        </>}
        <label className="block">{t("Description")}
          <textarea className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1"
            value={selected.draft.description} readOnly={saveBlocked} onChange={event => change("description", event.target.value)} />
        </label>
        {allowSupplement && template === "schedule" && selected.template === "schedule" && <>
          <label className="block">{t("Additional description (optional)")}
            <textarea className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1" maxLength={scheduleSupplementLimit}
              disabled={selected.removeExtra} readOnly={saveBlocked} value={selected.extra}
              onChange={event => { if (saveBlocked) return; const extra = event.target.value; setSelected(old => old && { ...old, extra }); setError("") }} />
          </label>
          {selected.choice.optionalDescription !== undefined && <label className="block">
            <input type="checkbox" checked={selected.removeExtra} disabled={saveBlocked} onChange={event => {
              if (saveBlocked) return
              const removeExtra = event.target.checked
              setSelected(old => old && { ...old, removeExtra })
              setError("")
            }} /> {t("Remove saved additional description")}
          </label>}
        </>}
      </>}
      {holdMessage && <p id={saveBlocked ? saveHint : undefined} role="status">{holdMessage}</p>}
      {saveUnavailable && !saveBlocked && <p id={saveHint} role="status" className="text-sm text-muted-foreground">
        {contextStale ? <>{selected && <>{t("Your input is still in the form. Copy your draft before closing.")} </>}{t("The frame or view settings changed. Close the form and open it again.")}</>
          : selected ? !current ? t("This event is no longer available. Your draft is still here.")
          : t("The event or view settings changed. Your input is still in the form. Copy your draft before selecting the event again to load its latest version.")
          : choices.length ? t("Select an event to enable saving.")
            : t("No events are available to edit.")}
      </p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="rounded border px-3 py-1 font-medium" disabled={saveUnavailable} aria-describedby={saveUnavailable ? saveHint : undefined}>
          {saving ? t("Saving…") : t("Save event")}
        </button>
        {onRetryOriginalSave && <button type="button" className="rounded border px-3 py-1" onClick={retryOriginal}>
          {t("Retry original event save")}</button>}
        <button type="button" onClick={onClose}>{t("Cancel")}</button>
      </div>
    </fieldset>
    {error && !saveUnavailable && <p role="alert">{error}</p>}
  </form>
}
