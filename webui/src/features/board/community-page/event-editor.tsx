import { useCopy } from "@/i18n"
import { useId, useRef, useState, type FormEvent } from "react"
import { readEventDraft, serializeEventDraft, type EventDraft } from "./event-editor-codec"

type Choice = { id: string; title: string; version: number; markdown: string }
type Props = {
  template: "schedule" | "chronicle"
  timeZone: string
  choices: readonly Choice[]
  onSave: (id: string, version: number, markdown: string) => Promise<void>
  onClose: () => void
}

export function CommunityEventEditor({ template, timeZone, choices, onSave, onClose }: Props) {
  const { t } = useCopy()
  const hint = useId()
  const saveHint = useId()
  const capture = (choice: Choice) => ({ choice: { ...choice },
    draft: readEventDraft(template, timeZone, choice.markdown), timeZone, template })
  const [selected, setSelected] = useState<{ choice: Choice; draft: EventDraft; timeZone: string; template: Props["template"] } | null>(() =>
    choices.length === 1 ? capture(choices[0]) : null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const busy = useRef(false)
  const current = choices.find(choice => choice.id === selected?.choice.id)
  const contextChanged = selected && (selected.template !== template || selected.timeZone !== timeZone)
  const changed = selected && current && current.version !== selected.choice.version

  function select(id: string) {
    const choice = choices.find(item => item.id === id)
    setSelected(choice ? capture(choice) : null)
    setError("")
  }

  function change<K extends keyof EventDraft>(field: K, value: EventDraft[K]) {
    setSelected(old => old && { ...old, draft: { ...old.draft, [field]: value } })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || busy.current) return
    if (!current || contextChanged || changed) {
      setError(t("The event or view settings changed. Your input is still in the form; copy it before selecting again."))
      return
    }
    const result = serializeEventDraft(template, timeZone, selected.draft, selected.choice.markdown, t)
    if (!result.ok) {
      setError(result.error)
      return
    }
    busy.current = true
    setSaving(true)
    setError("")
    try {
      await onSave(selected.choice.id, selected.choice.version, result.markdown)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error && reason.message ? reason.message : t("Could not save the event. Your input is still in the form."))
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  function time(label: string, key: "planned" | "end" | "started" | "finished", required: boolean) {
    return <label className="block">{label}
      <input className="ml-2 rounded border bg-background p-1" type="datetime-local" step={1} required={required}
        aria-describedby={hint} value={selected?.draft[key] ?? ""} onChange={event => change(key, event.target.value)} />
    </label>
  }

  return <form aria-label={t("Event editor")} onSubmit={submit} className="space-y-3 rounded-lg border bg-background p-4">
    <h2 className="text-lg font-semibold">{t("Event editor")}</h2>
    <p id={hint}>{t("Time zone: {{zone}}", { zone: selected?.timeZone ?? timeZone })}</p>
    <fieldset disabled={saving} className="space-y-3">
      <label className="block">{t("Event")}
        <select className="ml-2 max-w-full rounded border bg-background p-1" value={selected?.choice.id ?? ""}
          onChange={event => select(event.target.value)}>
          <option value="">{t("Choose an event")}</option>
          {selected && !current && <option value={selected.choice.id}>{t("Event unavailable")}</option>}
          {choices.map(choice => <option key={choice.id} value={choice.id}>{choice.title || t("Untitled")}</option>)}
        </select>
      </label>
      {selected && <>
        {time(t("Scheduled start"), "planned", true)}
        {selected.template === "schedule" ? time(t("Scheduled end"), "end", false) : <>
          <label className="block">{t("Phase")}
            <select className="ml-2 rounded border bg-background p-1" value={selected.draft.phase}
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
          <textarea className="mt-1 block w-full rounded border bg-background p-1"
            value={selected.draft.description} onChange={event => change("description", event.target.value)} />
        </label>
      </>}
      {(!selected || !current) && <p id={saveHint} role="status" className="text-sm text-muted-foreground">
        {selected ? t("This event is no longer available. Your draft is still here.")
          : choices.length ? t("Select an event to enable saving.")
            : t("No events are available to edit.")}
      </p>}
      <div className="flex gap-3">
        <button type="submit" className="rounded border px-3 py-1 font-medium" disabled={!selected || !current} aria-describedby={!selected || !current ? saveHint : undefined}>
          {saving ? t("Saving…") : t("Save event")}
        </button>
        <button type="button" onClick={onClose}>{t("Cancel")}</button>
      </div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </form>
}
